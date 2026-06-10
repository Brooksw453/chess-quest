/* Chess Quest — Play vs Bot: picker, game loop, hints/undo, end detection. */

(function () {
  const $ = (id) => document.getElementById(id);
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9 };

  let board = null, game = null;
  let cfg = null;            // { level, color, aids }
  let gen = 0;               // bumped on exit/new game — stale bot replies ignored
  let thinking = false, over = false;
  let hints = 0, undos = 0;
  let flags = { castled: false, enPassant: false, promoted: false, lostQueen: false };
  let startedAt = 0;
  let setupLevel = null, setupColor = 'w', setupAids = true;

  /* ---------- picker ---------- */
  function renderPicker() {
    const list = $('bot-list');
    list.innerHTML = '';
    for (let lv = 1; lv <= 6; lv++) {
      const b = BOTS[lv];
      const unlocked = Progress.botUnlocked(lv);
      const rec = Store.p.bots[lv] || { w: 0, l: 0, d: 0 };
      const card = document.createElement('button');
      card.className = 'bot-card' + (unlocked ? '' : ' locked');
      card.innerHTML =
        '<span class="bc-face">' + b.face + '</span>' +
        '<span class="bc-info"><b>' + b.name + '</b><small>' +
        (unlocked ? b.blurb : '🔒 Beat ' + BOTS[lv - 1].name + ' (no hints) to unlock') +
        '</small></span>' +
        '<span class="bc-rec">~' + b.elo + '<br>' + rec.w + 'W ' + rec.l + 'L ' + rec.d + 'D</span>';
      card.onclick = () => {
        if (!unlocked) {
          Sound.sfx('wrong');
          App.toast('<span class="t-emoji">🔒</span><span class="t-text"><b>Locked!</b>Beat ' +
            BOTS[lv - 1].name + ' without learning aids first</span>');
          return;
        }
        Sound.sfx('tap');
        openSetup(lv);
      };
      list.appendChild(card);
    }
    $('bot-setup').style.display = 'none';
  }

  function openSetup(lv) {
    setupLevel = lv;
    const b = BOTS[lv];
    $('setup-face').textContent = b.face;
    $('setup-name').textContent = b.name + ' (~' + b.elo + ')';
    $('setup-blurb').textContent = b.blurb;
    $('bot-setup').style.display = '';
    renderSetup();
    $('bot-setup').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderSetup() {
    $('setup-white').classList.toggle('sel', setupColor === 'w');
    $('setup-random').classList.toggle('sel', setupColor === 'r');
    $('setup-black').classList.toggle('sel', setupColor === 'b');
    $('setup-aids').classList.toggle('on', setupAids);
    $('setup-aids-note').textContent = setupAids
      ? 'Hints and undo are on — XP is halved and wins don\'t unlock the next bot.'
      : 'No safety net — full XP, and wins count toward unlocks!';
  }

  /* ---------- game ---------- */
  function start(level, colorPick, aids) {
    const color = colorPick === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : colorPick;
    cfg = { level, color, aids };
    gen++;
    Bot.cancel();
    over = false; thinking = false;
    hints = 0; undos = 0;
    flags = { castled: false, enPassant: false, promoted: false, lostQueen: false };
    startedAt = Date.now();

    game = Rules.newGame();
    board = Board.create($('game-board'), {
      orientation: color,
      onMove: onPlayerMove,
    });
    board.setPosition(game.fen());

    const b = BOTS[level];
    $('game-title').textContent = 'You vs ' + b.name;
    $('np-top-avatar').textContent = b.face;
    $('np-top-name').textContent = b.name;
    $('np-bottom-avatar').textContent = Store.p.avatar;
    $('np-bottom-name').textContent = Store.p.name;
    $('game-hint').style.display = aids ? '' : 'none';
    $('game-undo').style.display = aids ? '' : 'none';

    App.show('screen-game');
    Sound.music(level >= 6 ? 'tense' : 'battle');
    renderAux();

    if (game.turn() === color) playerTurn();
    else botTurn();
  }

  function playerTurn() {
    if (over) return;
    board.setDests(game.dests());
    setThinking(false);
  }

  function setThinking(v) {
    thinking = v;
    $('np-think').style.display = v ? '' : 'none';
    $('game-hint').disabled = v || !cfg.aids;
    $('game-undo').disabled = v || game.historyVerbose().length < 2;
  }

  function historyUci() {
    return game.historyVerbose().map((m) => m.from + m.to + (m.promotion || ''));
  }

  function moveSfx(mv, st) {
    if (st.over && st.reason === 'checkmate') return;   // end sound handles it
    if (st.check) Sound.sfx('check');
    else if (mv.flags.indexOf('k') !== -1 || mv.flags.indexOf('q') !== -1) Sound.sfx('castle');
    else if (mv.promotion) Sound.sfx('promote');
    else if (mv.captured) Sound.sfx('capture');
    else Sound.sfx('move');
  }

  function afterMove(mv, animate) {
    board.setPosition(game.fen(), { animate });
    const st = game.status();
    board.highlight({
      lastMove: [mv.from, mv.to],
      check: st.check ? game.kingSquare(st.turn) : null,
    });
    board.clearArrows();
    board.clearMarks();
    renderAux();
    moveSfx(mv, st);

    // milestone flags (player's own moves only)
    if (mv.color === cfg.color) {
      Store.p.totals.movesPlayed++;
      if (mv.flags.indexOf('k') !== -1 || mv.flags.indexOf('q') !== -1) { flags.castled = true; Store.p.totals.castled++; }
      if (mv.flags.indexOf('e') !== -1) { flags.enPassant = true; Store.p.totals.enPassants++; }
      if (mv.promotion) { flags.promoted = true; Store.p.totals.promotions++; }
      Store.save();
    }
    if (mv.captured === 'q' && mv.color !== cfg.color) flags.lostQueen = true;

    if (st.over) { end(st); return true; }
    return false;
  }

  function onPlayerMove(from, to) {
    if (over || thinking || game.turn() !== cfg.color) return;
    if (game.isPromotion(from, to)) {
      if (Store.p.settings.autoQueen) {
        applyPlayerMove(from, to, 'q');
      } else {
        board.lock();
        board.askPromotion(cfg.color).then((p) => {
          board.unlock();
          applyPlayerMove(from, to, p);
        });
      }
    } else {
      applyPlayerMove(from, to);
    }
  }

  function applyPlayerMove(from, to, promo) {
    const mv = game.move(from, to, promo);
    if (!mv) { board.setPosition(game.fen()); return; }
    board.setDests({});
    if (!afterMove(mv, true)) botTurn();
  }

  function botTurn() {
    if (over) return;
    setThinking(true);
    board.setDests({});
    const myGen = gen;
    Bot.think(game.fen(), cfg.level, historyUci()).then((res) => {
      if (myGen !== gen || over) return;
      let mv = null;
      if (res && res.uci) mv = game.moveUci(res.uci);
      if (!mv) {
        // engine unavailable or returned junk — play any legal move
        const dests = game.dests();
        const froms = Object.keys(dests);
        if (froms.length) {
          const f = froms[(Math.random() * froms.length) | 0];
          const t = dests[f][(Math.random() * dests[f].length) | 0];
          mv = game.move(f, t);
        }
      }
      if (!mv) return;
      if (!afterMove(mv, true)) playerTurn();
    });
  }

  /* ---------- trays + move strip ---------- */
  function renderAux() {
    const hist = game.historyVerbose();
    const capturedBy = { w: [], b: [] };
    hist.forEach((m) => {
      if (m.captured) capturedBy[m.color].push(m.captured);
    });
    const order = ['q', 'r', 'b', 'n', 'p'];
    const score = (arr) => arr.reduce((a, t) => a + VAL[t], 0);
    const my = cfg.color, their = my === 'w' ? 'b' : 'w';
    const diff = score(capturedBy[my]) - score(capturedBy[their]);

    const render = (arr, color) => order
      .flatMap((t) => arr.filter((x) => x === t))
      .map((t) => Pieces.html(t, color)).join('');

    // bottom = player: shows pieces the player captured (opponent's color)
    $('np-bottom-tray').innerHTML = render(capturedBy[my], their);
    $('np-top-tray').innerHTML = render(capturedBy[their], my);
    $('np-bottom-diff').textContent = diff > 0 ? '+' + diff : '';
    $('np-top-diff').textContent = diff < 0 ? '+' + (-diff) : '';

    const sans = game.history();
    let h = '';
    sans.forEach((san, i) => {
      if (i % 2 === 0) h += '<span>' + (i / 2 + 1) + '.</span>';
      h += '<span class="mv">' + san + '</span>';
    });
    const strip = $('move-strip');
    strip.innerHTML = h || '<span>Game start — good luck!</span>';
    strip.scrollLeft = strip.scrollWidth;
  }

  /* ---------- end ---------- */
  const REASON_TEXT = {
    checkmate: 'Checkmate!',
    stalemate: 'Stalemate — no legal moves. It\'s a draw!',
    material: 'Draw — not enough pieces left to checkmate.',
    threefold: 'Draw — the same position appeared three times.',
    fifty: 'Draw — fifty moves with no captures or pawn moves.',
    resign: 'You resigned.',
  };

  function end(st, resigned) {
    if (over) return;
    over = true;
    gen++;
    Bot.cancel();
    board.setDests({});
    setThinking(false);
    Store.p.totals.timeMs += Date.now() - startedAt;
    Store.save();

    let outcome;
    if (resigned) outcome = 'loss';
    else if (st.result === '½-½') outcome = 'draw';
    else outcome = (st.result === '1-0') === (cfg.color === 'w') ? 'win' : 'loss';

    const b = BOTS[cfg.level];
    const xp = Progress.botGameResult(cfg.level, outcome, {
      usedAids: hints > 0 || undos > 0,
      color: cfg.color,
      castled: flags.castled,
      enPassant: flags.enPassant,
      promoted: flags.promoted,
      lostQueen: flags.lostQueen,
    });

    Sound.sfx(outcome === 'win' ? 'win' : outcome === 'draw' ? 'draw' : 'lose');

    const lines = [REASON_TEXT[resigned ? 'resign' : st.reason] || ''];
    if (outcome === 'win' && (hints > 0 || undos > 0)) {
      lines.push('Win without hints or undo to unlock the next bot!');
    } else if (outcome === 'win' && cfg.level < 6 && !Progress.botUnlocked(cfg.level + 1)) {
      lines.push('Keep going — beat ' + b.name + ' to climb higher!');
    } else if (outcome === 'win' && cfg.level < 6) {
      lines.push(BOTS[cfg.level + 1].name + ' awaits you…');
    }
    if (outcome === 'loss' && !resigned) lines.push('Every loss is a lesson. Rematch?');

    setTimeout(() => {
      App.results({
        emoji: outcome === 'win' ? '🏆' : outcome === 'draw' ? '🤝' : '💪',
        title: outcome === 'win' ? 'You beat ' + b.name + '!'
          : outcome === 'draw' ? 'Draw vs ' + b.name
          : b.name + ' wins this one',
        lines,
        xp,
        confetti: outcome === 'win',
        again: () => start(cfg.level, cfg.color, cfg.aids),
      });
    }, resigned ? 100 : 900);
  }

  /* ---------- exit / controls ---------- */
  function exitGame() {
    if (!over && game && game.historyVerbose().length >= 2) {
      if (!confirm('Leave the game? It will count as a resignation.')) return;
      end(game.status(), true);
      return;
    }
    gen++;
    Bot.cancel();
    App.goMenu();
  }

  function init() {
    $('bots-back').onclick = () => { Sound.sfx('tap'); App.goMenu(); };
    $('setup-white').onclick = () => { Sound.sfx('tap'); setupColor = 'w'; renderSetup(); };
    $('setup-random').onclick = () => { Sound.sfx('tap'); setupColor = 'r'; renderSetup(); };
    $('setup-black').onclick = () => { Sound.sfx('tap'); setupColor = 'b'; renderSetup(); };
    $('setup-aids').onclick = () => { Sound.sfx('tap'); setupAids = !setupAids; renderSetup(); };
    $('setup-start').onclick = () => {
      Sound.sfx('tap');
      Bot.warmUp();
      start(setupLevel, setupColor, setupAids);
    };

    $('game-exit').onclick = exitGame;
    $('game-flip').onclick = () => { Sound.sfx('tap'); board.flip(); };
    $('game-resign').onclick = () => {
      if (over) return;
      if (confirm('Resign this game?')) end(game.status(), true);
    };
    $('game-undo').onclick = () => {
      if (over || thinking || game.turn() !== cfg.color) return;
      const hist = game.historyVerbose();
      if (hist.length < 2) return;
      Sound.sfx('tap');
      game.undo(); game.undo();
      undos++;
      board.setPosition(game.fen(), { animate: true });
      const last = game.historyVerbose();
      const st = game.status();
      board.highlight({
        lastMove: last.length ? [last[last.length - 1].from, last[last.length - 1].to] : null,
        check: st.check ? game.kingSquare(st.turn) : null,
      });
      renderAux();
      playerTurn();
    };
    $('game-hint').onclick = () => {
      if (over || thinking || !cfg.aids || game.turn() !== cfg.color) return;
      Sound.sfx('tap');
      hints++;
      Store.p.totals.hintsUsed++;
      Store.save();
      const myGen = gen;
      Bot.hint(game.fen()).then((res) => {
        if (myGen !== gen || over || !res || !res.uci) return;
        board.clearArrows();
        board.arrow(res.uci.slice(0, 2), res.uci.slice(2, 4), '#f0b43c');
      });
    };
  }

  window.Play = {
    openPicker() { renderPicker(); App.show('screen-bots'); },
    init,
    exitGame,
  };
})();

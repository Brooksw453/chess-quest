/* Chess Quest — puzzle mode: themed tactics with an Elo-style puzzle rating.
   The solver is always the side to move in the FEN; opponent replies
   auto-play from the solution line. Any immediate checkmate is accepted. */

(function () {
  const $ = (id) => document.getElementById(id);

  let board = null, game = null, puzzle = null, theme = null;
  let lineIdx = 0, clean = true, rated = false, solved = false;
  let gen = 0, startedAt = 0;

  function themeUnlocked(t) {
    if (!Progress.puzzlesUnlocked()) return false;
    if (t.id === 'mixed') {
      return PUZZLE_THEMES.filter((x) => x.id !== 'mixed' && themeUnlocked(x)).length >= 3;
    }
    return !t.lessonReq || Progress.lessonStars(t.lessonReq) > 0;
  }

  function openThemes() {
    $('puzzles-rating').textContent = '🧩 ' + Store.p.puzzles.rating;
    const list = $('puzzle-themes');
    list.innerHTML = '';
    PUZZLE_THEMES.forEach((t) => {
      const unlocked = themeUnlocked(t);
      const st = Store.p.puzzles.themes[t.id] || { right: 0, wrong: 0 };
      const tot = st.right + st.wrong;
      const card = document.createElement('button');
      card.className = 'qcard' + (unlocked ? '' : ' locked');
      card.innerHTML =
        '<span class="qc-emoji">' + t.emoji + '</span>' +
        '<span class="qc-text"><b>' + t.name + '</b><small>' +
        (unlocked ? t.blurb : '🔒 ' + t.lockText) + '</small></span>' +
        '<span class="qc-right">' + (unlocked && tot ? Math.round(st.right / tot * 100) + '%' : '') + '</span>';
      card.onclick = () => {
        if (!unlocked) { Sound.sfx('wrong'); return; }
        Sound.sfx('tap');
        startTheme(t);
      };
      list.appendChild(card);
    });
    App.show('screen-puzzles');
  }

  function pickPuzzle(t) {
    const p = Store.p.puzzles;
    let pool;
    if (t.id === 'mixed') {
      const ok = PUZZLE_THEMES.filter((x) => x.id !== 'mixed' && themeUnlocked(x)).map((x) => x.id);
      pool = PUZZLES.filter((z) => ok.includes(z.theme));
    } else {
      pool = PUZZLES.filter((z) => z.theme === t.id);
    }
    const unseen = pool.filter((z) => !p.seen[z.id]);
    for (const band of [150, 300, 600, 9999]) {
      const c = unseen.filter((z) => Math.abs(z.rating - p.rating) <= band);
      if (c.length) return c[(Math.random() * c.length) | 0];
    }
    // everything seen — replay practice (unrated), prefer ones never solved
    const failed = pool.filter((z) => p.seen[z.id] && !p.seen[z.id].s);
    const c = failed.length ? failed : pool;
    return c.length ? c[(Math.random() * c.length) | 0] : null;
  }

  function startTheme(t) {
    theme = t;
    const z = pickPuzzle(t);
    if (!z) {
      App.toast('<span class="t-emoji">🎉</span><span class="t-text"><b>All done!</b>No puzzles left in this set right now</span>');
      return;
    }
    present(z);
  }

  function present(z) {
    gen++;
    puzzle = z;
    lineIdx = 0;
    clean = true;
    rated = !!Store.p.puzzles.seen[z.id];   // replays are never rated
    solved = false;
    startedAt = Date.now();

    game = Rules.newGame(z.fen);
    const solverColor = game.turn();

    board = Board.create($('puzzle-board'), {
      orientation: solverColor,
      onMove: onSolverMove,
    });
    board.setPosition(z.fen);
    board.setDests(game.dests());

    const tdef = PUZZLE_THEMES.find((x) => x.id === z.theme);
    $('puzzle-title').textContent = (tdef ? tdef.emoji + ' ' + tdef.name : 'Puzzle');
    $('puzzle-streak').textContent = '🔥 ' + Store.p.puzzles.streak;
    $('puzzle-next').style.display = 'none';
    $('puzzle-hint-btn').style.display = '';
    $('puzzle-skip').style.display = '';
    caption((solverColor === 'w' ? '⚪ White' : '⚫ Black') + ' to move — ' + (tdef ? tdef.goal : 'find the best move!'));

    App.show('screen-puzzle');
    Sound.music('tense');
  }

  function caption(text, mood) {
    const c = $('puzzle-caption');
    c.textContent = text;
    c.className = 'caption-bar' + (mood ? ' ' + mood : '');
  }

  function registerFail() {
    if (rated) { clean = false; return; }
    rated = true;
    clean = false;
    Progress.puzzleResult(puzzle, false, false);
    $('puzzle-streak').textContent = '🔥 ' + Store.p.puzzles.streak;
    $('puzzles-rating').textContent = '🧩 ' + Store.p.puzzles.rating;
  }

  function onSolverMove(from, to) {
    if (solved) return;
    const expected = puzzle.line[lineIdx];
    const finishMove = (promo) => {
      const mv = game.move(from, to, promo);
      if (!mv) { board.setPosition(game.fen()); return; }
      const uci = from + to + (mv.promotion || '');
      const isMate = game.status().reason === 'checkmate';
      if (uci === expected || isMate) {
        lineIdx++;
        board.setPosition(game.fen(), { animate: true });
        board.highlight({ lastMove: [from, to], check: game.inCheck() ? game.kingSquare(game.turn()) : null });
        Sound.sfx(isMate ? 'check' : mv.captured ? 'capture' : 'move');
        board.setDests({});
        if (isMate || lineIdx >= puzzle.line.length) { onSolved(); return; }
        autoReply();
      } else {
        game.undo();
        board.setPosition(game.fen());
        board.setDests(game.dests());
        board.shake();
        Sound.sfx('wrong');
        registerFail();
        caption('Not quite — there\'s something stronger. Try again!', 'bad');
      }
    };
    if (game.isPromotion(from, to)) {
      // if the solution promotes here with from/to matching, use its piece
      if (expected && expected.slice(0, 4) === from + to && expected[4]) finishMove(expected[4]);
      else board.askPromotion(game.turn()).then(finishMove);
    } else finishMove();
  }

  function autoReply() {
    const myGen = gen;
    setTimeout(() => {
      if (myGen !== gen) return;
      const reply = puzzle.line[lineIdx];
      const mv = game.moveUci(reply);
      lineIdx++;
      if (mv) {
        board.setPosition(game.fen(), { animate: true });
        board.highlight({ lastMove: [mv.from, mv.to], check: game.inCheck() ? game.kingSquare(game.turn()) : null });
        Sound.sfx(mv.captured ? 'capture' : 'move');
      }
      if (lineIdx >= puzzle.line.length) { onSolved(); return; }
      board.setDests(game.dests());
      caption('Keep going — find the follow-up!');
    }, 550);
  }

  function onSolved() {
    solved = true;
    board.setDests({});
    Store.p.totals.timeMs += Date.now() - startedAt;

    let xp;
    if (!rated) {
      rated = true;
      xp = Progress.puzzleResult(puzzle, true, clean);
    } else {
      xp = Progress.puzzleResult(puzzle, true, false);
    }
    $('puzzle-streak').textContent = '🔥 ' + Store.p.puzzles.streak;
    $('puzzles-rating').textContent = '🧩 ' + Store.p.puzzles.rating;

    Sound.sfx(clean ? 'win' : 'correct');
    caption(clean ? 'Solved — first try! 🌟 +' + xp + ' XP' : 'Solved! +' + xp + ' XP', 'good');
    App.floatPts($('puzzle-caption'), '+' + xp + ' XP');
    $('puzzle-hint-btn').style.display = 'none';
    $('puzzle-skip').style.display = 'none';
    $('puzzle-next').style.display = '';
  }

  function hint() {
    if (solved) return;
    Sound.sfx('tap');
    registerFail();
    const m = puzzle.line[lineIdx];
    if (m) board.mark([m.slice(0, 2)]);
    caption('Hint: the marked piece wants to move…');
  }

  function skip() {
    if (solved) return;
    Sound.sfx('tap');
    registerFail();
    // play out the rest of the solution so it teaches something
    solved = true;
    board.setDests({});
    const myGen = gen;
    const playNext = () => {
      if (myGen !== gen) return;
      const m = puzzle.line[lineIdx];
      if (!m) {
        caption('That was the idea — on to the next one!');
        $('puzzle-hint-btn').style.display = 'none';
        $('puzzle-skip').style.display = 'none';
        $('puzzle-next').style.display = '';
        return;
      }
      const mv = game.moveUci(m);
      lineIdx++;
      if (mv) {
        board.setPosition(game.fen(), { animate: true });
        board.highlight({ lastMove: [mv.from, mv.to], check: game.inCheck() ? game.kingSquare(game.turn()) : null });
        Sound.sfx(mv.captured ? 'capture' : 'move');
      }
      setTimeout(playNext, 700);
    };
    caption('Watch the solution…');
    playNext();
  }

  function init() {
    $('puzzles-back').onclick = () => { Sound.sfx('tap'); App.goMenu(); };
    $('puzzle-exit').onclick = () => { Sound.sfx('tap'); gen++; openThemes(); };
    $('puzzle-hint-btn').onclick = hint;
    $('puzzle-skip').onclick = skip;
    $('puzzle-next').onclick = () => { Sound.sfx('tap'); startTheme(theme); };
  }

  window.Puzzles = { openThemes, init };
})();

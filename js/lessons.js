/* Chess Quest — lesson player. Runs the curriculum's step types on a Board:
   intro, tapSquare, moveTargets, captureAll, bestMove, sequence, quiz, playOut.
   Piece-movement drills (moveTargets/captureAll) use a tiny standalone move
   generator so boards don't need kings and one side can move repeatedly. */

(function () {
  const $ = (id) => document.getElementById(id);
  const FILES = 'abcdefgh';

  let board = null, lesson = null, stepIdx = 0;
  let mistakes = 0, hintUsed = false;
  let startedAt = 0, gen = 0;
  // per-step state
  let drillPos = null, drillMoves = 0, stars = [], enemiesLeft = 0;
  let game = null, seqIdx = 0, playerMoves = 0, quizDone = false;

  /* ---------- tiny drill move generator (no kings, no check rules) ---------- */
  function parseFen(fen) {
    const pos = {};
    const rows = fen.split(' ')[0].split('/');
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') { f += +ch; continue; }
        pos[FILES[f] + (8 - r)] = { type: ch.toLowerCase(), color: ch === ch.toUpperCase() ? 'w' : 'b' };
        f++;
      }
    }
    return pos;
  }

  function posToFen(pos, turn) {
    let out = [];
    for (let r = 8; r >= 1; r--) {
      let row = '', empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = pos[FILES[f] + r];
        if (!p) { empty++; continue; }
        if (empty) { row += empty; empty = 0; }
        row += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
      if (empty) row += empty;
      out.push(row || '8');
    }
    return out.join('/') + ' ' + (turn || 'w') + ' - - 0 1';
  }

  const RAYS = {
    r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
    b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
    q: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]],
  };
  const JUMPS = {
    n: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]],
    k: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]],
  };

  function drillDests(pos, sq) {
    const p = pos[sq];
    if (!p) return [];
    const f = FILES.indexOf(sq[0]), r = +sq[1];
    const out = [];
    const on = (ff, rr) => ff >= 0 && ff <= 7 && rr >= 1 && rr <= 8;
    const name = (ff, rr) => FILES[ff] + rr;

    if (p.type === 'p') {
      const d = p.color === 'w' ? 1 : -1;
      const start = p.color === 'w' ? 2 : 7;
      if (on(f, r + d) && !pos[name(f, r + d)]) {
        out.push(name(f, r + d));
        if (r === start && on(f, r + 2 * d) && !pos[name(f, r + 2 * d)]) out.push(name(f, r + 2 * d));
      }
      [[f - 1, r + d], [f + 1, r + d]].forEach(([ff, rr]) => {
        if (!on(ff, rr)) return;
        const t = pos[name(ff, rr)];
        if (t && t.color !== p.color) out.push(name(ff, rr));
      });
    } else if (RAYS[p.type]) {
      for (const [df, dr] of RAYS[p.type]) {
        let ff = f + df, rr = r + dr;
        while (ff >= 0 && ff <= 7 && rr >= 1 && rr <= 8) {
          const t = pos[FILES[ff] + rr];
          if (!t) out.push(name(ff, rr));
          else { if (t.color !== p.color) out.push(name(ff, rr)); break; }
          ff += df; rr += dr;
        }
      }
    } else if (JUMPS[p.type]) {
      for (const [df, dr] of JUMPS[p.type]) {
        const ff = f + df, rr = r + dr;
        if (ff < 0 || ff > 7 || rr < 1 || rr > 8) continue;
        const t = pos[FILES[ff] + rr];
        if (!t || t.color !== p.color) out.push(name(ff, rr));
      }
    }
    return out;
  }

  function drillDestMap(pos, color) {
    const map = {};
    for (const sq in pos) {
      if (pos[sq].color !== color) continue;
      const d = drillDests(pos, sq);
      if (d.length) map[sq] = d;
    }
    return map;
  }

  /* ---------- player chrome ---------- */
  function caption(text, mood) {
    const c = $('lesson-caption');
    c.textContent = text;
    c.className = 'caption-bar' + (mood ? ' ' + mood : '');
  }

  function renderDots() {
    const wrap = $('lesson-dots');
    wrap.innerHTML = '';
    lesson.steps.forEach((s, i) => {
      const d = document.createElement('i');
      if (i < stepIdx) d.className = 'done';
      else if (i === stepIdx) d.className = 'now';
      wrap.appendChild(d);
    });
  }

  function extra(html) {
    $('lesson-extra').innerHTML = html || '';
  }

  function nextButton(label) {
    extra('<div style="text-align:center"><button class="btn primary" id="step-next">' +
      (label || 'Next →') + '</button></div>');
    $('step-next').onclick = () => { Sound.sfx('tap'); advance(); };
  }

  function mistake(msg) {
    mistakes++;
    Sound.sfx('wrong');
    board.shake();
    if (msg) caption(msg, 'bad');
    if (lesson.missLimit != null && mistakes > lesson.missLimit) {
      setTimeout(() => bossFail(), 700);
    }
  }

  function advance() {
    stepIdx++;
    if (stepIdx >= lesson.steps.length) { finish(); return; }
    runStep();
  }

  /* ---------- step runners ---------- */
  function runStep() {
    gen++;
    tapHandler = null;
    renderDots();
    extra('');
    board.clearArrows();
    board.clearMarks();
    board.setStars([]);
    board.unlock();
    const step = lesson.steps[stepIdx];
    caption(step.text || '');

    switch (step.type) {
      case 'intro': return runIntro(step);
      case 'tapSquare': return runTapSquare(step);
      case 'moveTargets': return runMoveTargets(step);
      case 'captureAll': return runCaptureAll(step);
      case 'bestMove': return runBestMove(step);
      case 'sequence': return runSequence(step);
      case 'quiz': return runQuiz(step);
      case 'playOut': return runPlayOut(step);
    }
  }

  function showFen(step) {
    board.setOrientation(step.orient || 'w');
    if (step.fen) board.setPosition(step.fen);
    (step.arrows || []).forEach((a) => board.arrow(a[0], a[1], a[2]));
    if (step.marks) board.mark(step.marks);
  }

  function runIntro(step) {
    board.setDests({});
    board.setInteractive(false);
    showFen(step);
    nextButton(step.next);
  }

  function runTapSquare(step) {
    board.setInteractive(true);
    board.setDests({});
    board.setOrientation(step.orient || 'w');
    if (step.fen) board.setPosition(step.fen);
    (step.arrows || []).forEach((a) => board.arrow(a[0], a[1], a[2]));
    boardOnTap((sq) => {
      if (step.targets.includes(sq)) {
        Sound.sfx('correct');
        board.mark([sq]);
        board.lock();
        setTimeout(advance, 600);
      } else {
        mistake(step.explain || 'Not quite — try again!');
        setTimeout(() => caption(step.text), 1400);
      }
    });
  }

  // board.onTap isn't part of the api — swap the option via a wrapper
  let tapHandler = null;
  function boardOnTap(fn) { tapHandler = fn; }

  function runMoveTargets(step) {
    board.setInteractive(true);
    drillPos = parseFen(step.fen);
    drillMoves = 0;
    stars = step.targets.slice();
    board.setPosition(step.fen);
    board.setStars(stars);
    board.setDests(drillDestMap(drillPos, 'w'));
  }

  function runCaptureAll(step) {
    board.setInteractive(true);
    drillPos = parseFen(step.fen);
    drillMoves = 0;
    enemiesLeft = Object.keys(drillPos).filter((s) => drillPos[s].color === 'b').length;
    board.setPosition(step.fen);
    board.setDests(drillDestMap(drillPos, 'w'));
  }

  function drillMove(step, from, to) {
    const isCapture = !!drillPos[to];
    drillPos[to] = drillPos[from];
    delete drillPos[from];
    drillMoves++;
    board.setPosition(posToFen(drillPos), { animate: true });
    board.setDests(drillDestMap(drillPos, 'w'));
    Sound.sfx(isCapture ? 'capture' : 'move');

    if (step.type === 'moveTargets') {
      const i = stars.indexOf(to);
      if (i !== -1) {
        stars.splice(i, 1);
        Sound.sfx('star');
      }
      board.setStars(stars);
      if (!stars.length) { stepWin(); return; }
    } else {
      if (isCapture) enemiesLeft--;
      if (!enemiesLeft) { stepWin(); return; }
    }

    if (step.maxMoves && drillMoves >= step.maxMoves) {
      mistake('Out of moves! Let\'s try that again.');
      setTimeout(() => runStep(), 1200);
    }
  }

  function stepWin(msg) {
    Sound.sfx('correct');
    caption(msg || 'Perfect! ⭐', 'good');
    board.lock();
    setTimeout(advance, 800);
  }

  function runBestMove(step) {
    board.setInteractive(true);
    game = Rules.newGame(step.fen);
    board.setOrientation(step.orient || game.turn());
    board.setPosition(step.fen);
    board.setDests(game.dests());
    (step.arrows || []).forEach((a) => board.arrow(a[0], a[1], a[2]));
    if (step.marks) board.mark(step.marks);
  }

  function tryBestMove(step, from, to) {
    const finishMove = (promo) => {
      const mv = game.move(from, to, promo);
      if (!mv) { board.setPosition(game.fen()); return; }
      const uci = from + to + (mv.promotion || '');
      const accepted = (step.moves || []).includes(uci) ||
        (step.mate && game.status().reason === 'checkmate') ||
        (step.anyCheck && game.inCheck());
      if (accepted) {
        board.setPosition(game.fen(), { animate: true });
        board.highlight({ lastMove: [from, to], check: game.inCheck() ? game.kingSquare(game.turn()) : null });
        board.setDests({});
        stepWin(step.praise);
      } else {
        game.undo();
        board.setPosition(game.fen());
        board.setDests(game.dests());
        mistake(step.explain || 'There\'s a better move — look again!');
        setTimeout(() => caption(step.text), 1600);
      }
    };
    if (game.isPromotion(from, to)) board.askPromotion(game.turn()).then(finishMove);
    else finishMove();
  }

  function runSequence(step) {
    board.setInteractive(true);
    game = Rules.newGame(step.fen);
    seqIdx = 0;
    board.setOrientation(step.orient || game.turn());
    board.setPosition(step.fen);
    board.setDests(game.dests());
    (step.arrows || []).forEach((a) => board.arrow(a[0], a[1], a[2]));
  }

  function trySequence(step, from, to) {
    const expected = step.line[seqIdx];
    const expFrom = expected.slice(0, 2), expTo = expected.slice(2, 4);
    if (from !== expFrom || to !== expTo) {
      mistake(step.explain || 'Not that one — follow the plan!');
      setTimeout(() => caption(step.text), 1600);
      return;
    }
    const mv = game.move(from, to, expected[4] || undefined);
    if (!mv) { board.setPosition(game.fen()); return; }
    seqIdx++;
    board.setPosition(game.fen(), { animate: true });
    board.highlight({ lastMove: [from, to], check: game.inCheck() ? game.kingSquare(game.turn()) : null });
    Sound.sfx(mv.captured ? 'capture' : 'move');
    board.setDests({});

    if (seqIdx >= step.line.length) { stepWin(step.praise); return; }

    // opponent's scripted reply
    const myGen = gen;
    setTimeout(() => {
      if (myGen !== gen) return;
      const reply = step.line[seqIdx];
      const rmv = game.moveUci(reply);
      seqIdx++;
      if (rmv) {
        board.setPosition(game.fen(), { animate: true });
        board.highlight({ lastMove: [reply.slice(0, 2), reply.slice(2, 4)], check: game.inCheck() ? game.kingSquare(game.turn()) : null });
        Sound.sfx(rmv.captured ? 'capture' : 'move');
      }
      if (seqIdx >= step.line.length) { stepWin(step.praise); return; }
      board.setDests(game.dests());
      if (step.texts && step.texts[seqIdx]) caption(step.texts[seqIdx]);
    }, 550);
  }

  function runQuiz(step) {
    board.setInteractive(false);
    board.setDests({});
    quizDone = false;
    if (step.fen) board.setPosition(step.fen);
    if (step.marks) board.mark(step.marks);
    (step.arrows || []).forEach((a) => board.arrow(a[0], a[1], a[2]));
    const wrap = document.createElement('div');
    wrap.className = 'choice-list';
    step.choices.forEach((c) => {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = c.t;
      b.onclick = () => {
        if (quizDone) return;
        if (c.ok) {
          quizDone = true;
          b.classList.add('right');
          Sound.sfx('correct');
          caption(c.why || 'Right!', 'good');
          setTimeout(advance, 1300);
        } else {
          b.classList.add('wrong');
          b.disabled = true;
          mistake(c.why || 'Not quite…');
        }
      };
      wrap.appendChild(b);
    });
    extra('');
    $('lesson-extra').appendChild(wrap);
  }

  function runPlayOut(step) {
    board.setInteractive(true);
    game = Rules.newGame(step.fen);
    playerMoves = 0;
    const color = step.color || 'w';
    board.setOrientation(color);
    board.setPosition(step.fen);
    if (game.turn() === color) board.setDests(game.dests());
    else playOutBot(step);
  }

  function playOutCheck(step, mv) {
    const color = step.color || 'w';
    const st = game.status();

    if (step.goal === 'promote' && mv && mv.color === color && mv.promotion) {
      stepWin('Promoted! Your pawn became a ' + (mv.promotion === 'q' ? 'queen' : 'new piece') + '! 👑');
      return true;
    }
    if (st.over) {
      if (st.reason === 'checkmate' && ((st.result === '1-0') === (color === 'w'))) {
        if (step.goal === 'mate' || step.goal === 'promote') { stepWin('Checkmate — beautifully done! 🏆'); return true; }
      }
      if (st.reason === 'stalemate') {
        mistakes++;
        Sound.sfx('draw');
        caption('So close — but that\'s STALEMATE! The enemy king has no moves but isn\'t in check, so it\'s a draw. Let\'s try again.', 'bad');
        board.lock();
        setTimeout(() => runStep(), 2600);
        return true;
      }
      mistakes++;
      caption(step.fail || 'The game ended without reaching the goal. Try again!', 'bad');
      board.lock();
      setTimeout(() => runStep(), 2000);
      return true;
    }
    if (step.maxMoves && playerMoves >= step.maxMoves && game.turn() === color) {
      if (step.goal === 'opening') {
        const mine = game.historyVerbose().filter((m) => m.color === color);
        const castled = mine.some((m) => m.flags.indexOf('k') !== -1 || m.flags.indexOf('q') !== -1);
        const centerPawn = mine.some((m) => m.piece === 'p' && (m.from[0] === 'd' || m.from[0] === 'e'));
        const homes = color === 'w' ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8'];
        const minors = new Set(mine.filter((m) =>
          (m.piece === 'n' || m.piece === 'b') && homes.includes(m.from)).map((m) => m.from)).size;
        const score = (castled ? 1 : 0) + (centerPawn ? 1 : 0) + (minors >= 2 ? 1 : 0);
        if (score >= 3) {
          stepWin('A pro opening: center ✓ development ✓ castled ✓');
        } else {
          mistakes++;
          caption('Checklist: center pawn ' + (centerPawn ? '✓' : '✗') +
            ' · 2 minor pieces out ' + (minors >= 2 ? '✓' : '✗') +
            ' · castled ' + (castled ? '✓' : '✗') + ' — try again!', 'bad');
          board.lock();
          setTimeout(() => runStep(), 3200);
        }
        return true;
      }
      mistakes++;
      caption('Out of moves! ' + (step.fail || 'Let\'s start over.'), 'bad');
      board.lock();
      setTimeout(() => runStep(), 2000);
      return true;
    }
    return false;
  }

  function playOutBot(step) {
    const myGen = gen;
    board.setDests({});
    Bot.think(game.fen(), step.botLevel || 1, []).then((res) => {
      if (myGen !== gen) return;
      let mv = null;
      if (res && res.uci) mv = game.moveUci(res.uci);
      if (!mv) {
        const dests = game.dests();
        const froms = Object.keys(dests);
        if (!froms.length) { playOutCheck(step, null); return; }
        const f = froms[(Math.random() * froms.length) | 0];
        mv = game.move(f, dests[f][(Math.random() * dests[f].length) | 0]);
      }
      board.setPosition(game.fen(), { animate: true });
      board.highlight({ lastMove: [mv.from, mv.to], check: game.inCheck() ? game.kingSquare(game.turn()) : null });
      Sound.sfx(mv.captured ? 'capture' : 'move');
      if (!playOutCheck(step, mv)) board.setDests(game.dests());
    });
  }

  function tryPlayOut(step, from, to) {
    const color = step.color || 'w';
    if (game.turn() !== color) return;
    const finishMove = (promo) => {
      const mv = game.move(from, to, promo);
      if (!mv) { board.setPosition(game.fen()); return; }
      playerMoves++;
      board.setPosition(game.fen(), { animate: true });
      board.highlight({ lastMove: [from, to], check: game.inCheck() ? game.kingSquare(game.turn()) : null });
      Sound.sfx(mv.promotion ? 'promote' : mv.captured ? 'capture' : 'move');
      if (!playOutCheck(step, mv)) playOutBot(step);
    };
    if (game.isPromotion(from, to)) board.askPromotion(color).then(finishMove);
    else finishMove();
  }

  /* ---------- hints ---------- */
  function hint() {
    const step = lesson.steps[stepIdx];
    if (!step || step.type === 'intro') return;
    hintUsed = true;
    Sound.sfx('tap');
    switch (step.type) {
      case 'tapSquare': board.mark(step.targets); break;
      case 'moveTargets': board.setStars(stars); board.mark(stars); break;
      case 'captureAll': board.mark(Object.keys(drillPos).filter((s) => drillPos[s].color === 'b')); break;
      case 'bestMove': {
        const m = (step.moves || [])[0];
        if (m) board.arrow(m.slice(0, 2), m.slice(2, 4), '#f0b43c');
        break;
      }
      case 'sequence': {
        const m = step.line[seqIdx];
        if (m && seqIdx % 2 === 0) board.arrow(m.slice(0, 2), m.slice(2, 4), '#f0b43c');
        break;
      }
      case 'quiz': caption('Look closely at the board, then pick the best answer!'); break;
      case 'playOut': {
        const myGen = gen;
        Bot.hint(game.fen()).then((res) => {
          if (myGen !== gen || !res || !res.uci) return;
          board.arrow(res.uci.slice(0, 2), res.uci.slice(2, 4), '#f0b43c');
        });
        break;
      }
    }
  }

  /* ---------- finish / fail ---------- */
  function starsEarned() {
    if (mistakes === 0 && !hintUsed) return 3;
    if (mistakes <= 2) return 2;
    return 1;
  }

  function finish() {
    gen++;
    Store.p.totals.timeMs += Date.now() - startedAt;
    Store.save();

    if (lesson.boss) {
      const xp = Progress.bossDone(lesson.ch);
      Sound.sfx('win');
      App.results({
        emoji: '👑',
        title: 'Boss defeated!',
        lines: ['You conquered ' + lesson.name + '!',
          lesson.ch < 7 ? 'Chapter ' + (lesson.ch + 1) + ' is now open.' : 'You finished every chapter — incredible!'],
        xp,
        confetti: true,
        againLabel: 'Back to chapters',
        again: () => Lessons.openChapters(),
      });
    } else {
      const s = starsEarned();
      const xp = Progress.lessonDone(lesson, s, mistakes);
      Sound.sfx(s === 3 ? 'win' : 'correct');
      App.results({
        emoji: s === 3 ? '🌟' : s === 2 ? '✨' : '✅',
        title: '★'.repeat(s) + '☆'.repeat(3 - s),
        lines: [lesson.name + ' complete!',
          s === 3 ? 'Flawless — not a single slip!' :
          s === 2 ? 'Great work. Replay it mistake-free for 3 stars!' :
          'You got through it — practice makes perfect!'],
        xp,
        confetti: s === 3,
        againLabel: 'Continue',
        again: () => Lessons.openLessons(lesson.ch),
      });
    }
  }

  function bossFail() {
    gen++;
    Sound.sfx('lose');
    App.results({
      emoji: '🛡️',
      title: 'The boss held you off!',
      lines: ['Too many misses this time.', 'Sharpen up and challenge ' + lesson.name + ' again!'],
      xp: 0,
      againLabel: 'Retry the boss',
      again: () => Lessons.startLesson(lesson),
    });
  }

  /* ---------- screens ---------- */
  function openChapters() {
    const list = $('chapter-list');
    list.innerHTML = '';
    CURRICULUM.forEach((ch, i) => {
      const n = i + 1;
      const unlocked = Progress.chapterUnlocked(n);
      const total = ch.lessons.length;
      const done = ch.lessons.filter((l) => Progress.lessonStars(l.id) > 0).length;
      const bossDone = !!Store.p.bosses['ch' + n];
      const card = document.createElement('button');
      card.className = 'qcard' + (unlocked ? '' : ' locked') + (bossDone ? ' done' : '');
      card.innerHTML =
        '<span class="qc-emoji">' + ch.emoji + '</span>' +
        '<span class="qc-text"><b>' + n + '. ' + ch.name + '</b><small>' +
        (unlocked ? ch.tagline : '🔒 Beat the Chapter ' + (n - 1) + ' boss to unlock') +
        '</small><span class="progressbar"><div style="width:' + Math.round(done / total * 100) + '%"></div></span></span>' +
        '<span class="qc-right">' + (bossDone ? '👑' : done + '/' + total) + '</span>';
      if (unlocked) {
        card.onclick = () => { Sound.sfx('tap'); openLessons(n); };
      } else {
        card.onclick = () => { Sound.sfx('wrong'); };
      }
      list.appendChild(card);
    });
    App.show('screen-chapters');
  }

  function openLessons(chNum) {
    const ch = CURRICULUM[chNum - 1];
    $('lessons-title').textContent = ch.emoji + ' ' + ch.name;
    const list = $('lesson-list');
    list.innerHTML = '';
    ch.lessons.forEach((l) => {
      const s = Progress.lessonStars(l.id);
      const card = document.createElement('button');
      card.className = 'qcard' + (s > 0 ? ' done' : '');
      card.innerHTML =
        '<span class="qc-emoji">' + l.icon + '</span>' +
        '<span class="qc-text"><b>' + l.name + '</b><small>' + (l.blurb || '') + '</small></span>' +
        '<span class="qc-right stars">' + '★'.repeat(s) + '☆'.repeat(3 - s) + '</span>';
      card.onclick = () => { Sound.sfx('tap'); startLesson(l); };
      list.appendChild(card);
    });

    const bossOpen = Progress.bossUnlocked(chNum);
    const bossDone = !!Store.p.bosses['ch' + chNum];
    const card = document.createElement('button');
    card.className = 'qcard boss' + (bossOpen ? '' : ' locked') + (bossDone ? ' done' : '');
    card.innerHTML =
      '<span class="qc-emoji">👑</span>' +
      '<span class="qc-text"><b>BOSS: ' + ch.boss.name + '</b><small>' +
      (bossOpen ? ch.boss.blurb || 'Prove you\'ve mastered this chapter!' : '🔒 Earn a star on every lesson first') +
      '</small></span>' +
      '<span class="qc-right">' + (bossDone ? '✅' : '⚔️') + '</span>';
    card.onclick = () => {
      if (!bossOpen) { Sound.sfx('wrong'); return; }
      Sound.sfx('tap');
      startLesson(ch.boss);
    };
    list.appendChild(card);

    App.show('screen-lessons');
  }

  function startLesson(l) {
    lesson = l;
    stepIdx = 0;
    mistakes = 0;
    hintUsed = false;
    startedAt = Date.now();
    $('lesson-name').textContent = l.boss ? '👑 ' + l.name : l.name;

    board = Board.create($('lesson-board'), {
      orientation: 'w',
      onMove: (from, to) => {
        const step = lesson.steps[stepIdx];
        if (!step) return;
        if (step.type === 'moveTargets' || step.type === 'captureAll') drillMove(step, from, to);
        else if (step.type === 'bestMove') tryBestMove(step, from, to);
        else if (step.type === 'sequence') trySequence(step, from, to);
        else if (step.type === 'playOut') tryPlayOut(step, from, to);
      },
      onTap: (sq) => { if (tapHandler) tapHandler(sq); },
    });

    App.show('screen-lesson');
    Sound.music(l.boss ? 'tense' : 'lesson');
    runStep();
  }

  function init() {
    $('chapters-back').onclick = () => { Sound.sfx('tap'); App.goMenu(); };
    $('lessons-back').onclick = () => { Sound.sfx('tap'); openChapters(); };
    $('lesson-exit').onclick = () => {
      Sound.sfx('tap');
      gen++;
      openLessons(lesson.ch);
    };
    $('lesson-hint').onclick = hint;
  }

  window.Lessons = { openChapters, openLessons, startLesson, init };
})();

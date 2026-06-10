/* Chess Quest — app shell: screens, profiles, menu, toasts, confetti, init. */

(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  // Which music plays on which screen (modes may override after show()).
  const MUSIC = {
    'screen-profiles': 'menu', 'screen-new-profile': 'menu', 'screen-menu': 'menu',
    'screen-chapters': 'menu', 'screen-lessons': 'menu', 'screen-lesson': 'lesson',
    'screen-puzzles': 'menu', 'screen-puzzle': 'tense',
    'screen-bots': 'menu', 'screen-game': 'battle',
    'screen-results': 'menu', 'screen-stats': 'menu', 'screen-rewards': 'menu',
  };

  /* ---------- toasts ---------- */
  const toastQ = [];
  let toastBusy = false;
  function toast(html) {
    toastQ.push(html);
    pumpToast();
  }
  function pumpToast() {
    if (toastBusy || !toastQ.length) return;
    toastBusy = true;
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = toastQ.shift();
    $('toast-wrap').appendChild(el);
    requestAnimationFrame(() => el.classList.add('in'));
    setTimeout(() => {
      el.classList.remove('in');
      setTimeout(() => { el.remove(); toastBusy = false; pumpToast(); }, 320);
    }, 2200);
  }

  /* ---------- confetti ---------- */
  function confetti() {
    const cv = $('confetti');
    const c2 = cv.getContext('2d');
    cv.width = window.innerWidth;
    cv.height = window.innerHeight;
    cv.style.display = 'block';
    const colors = ['#f0b43c', '#ff6b8a', '#6be3ff', '#9dff6b', '#c89bff'];
    const ps = Array.from({ length: 130 }, () => ({
      x: Math.random() * cv.width,
      y: -20 - Math.random() * cv.height * 0.4,
      vx: (Math.random() - 0.5) * 2.4,
      vy: 2 + Math.random() * 3.2,
      s: 5 + Math.random() * 6,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.25,
      c: colors[(Math.random() * colors.length) | 0],
    }));
    let frames = 0;
    (function loop() {
      c2.clearRect(0, 0, cv.width, cv.height);
      ps.forEach((p) => {
        p.x += p.vx; p.y += p.vy; p.r += p.vr;
        c2.save();
        c2.translate(p.x, p.y);
        c2.rotate(p.r);
        c2.fillStyle = p.c;
        c2.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6);
        c2.restore();
      });
      if (++frames < 220) requestAnimationFrame(loop);
      else cv.style.display = 'none';
    })();
  }

  /* ---------- App ---------- */
  let resultsCfg = null;

  window.App = {
    toast,

    show(id) {
      document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
      window.scrollTo(0, 0);
      Sound.music(MUSIC[id] || 'menu');
    },

    goMenu() {
      if (!Store.p) { this.renderProfiles(); return; }
      this.renderMenu();
      this.show('screen-menu');
    },

    renderProfiles() {
      const list = $('profile-list');
      list.innerHTML = '';
      Store.profiles().forEach(({ id, p }) => {
        const lv = Progress.level(p.xp);
        const card = document.createElement('button');
        card.className = 'profile-card';
        card.innerHTML =
          '<span class="pc-avatar">' + p.avatar + '</span>' +
          '<span class="pc-info"><b>' + esc(p.name) + '</b>' +
          '<small>Lv ' + lv.n + ' · ' + lv.title + ' · 🧩 ' + p.puzzles.rating + '</small></span>' +
          '<span class="pc-del" data-id="' + id + '">🗑️</span>';
        card.onclick = (e) => {
          if (e.target.classList.contains('pc-del')) {
            if (confirm('Delete ' + p.name + ' and all their progress?')) {
              Store.deleteProfile(id);
              App.renderProfiles();
            }
            return;
          }
          Sound.sfx('tap');
          Store.setActive(id);
          Progress.checkDaily();
          App.goMenu();
        };
        list.appendChild(card);
      });
      if (Store.canCreate()) {
        const add = document.createElement('button');
        add.className = 'profile-card new';
        add.innerHTML = '<span class="pc-avatar">➕</span><b>New player</b>';
        add.onclick = () => { Sound.sfx('tap'); App.show('screen-new-profile'); renderAvatars(); };
        list.appendChild(add);
      }
      this.show('screen-profiles');
    },

    renderMenu() {
      const p = Store.p;
      $('menu-greet').textContent = p.avatar + ' Hi, ' + p.name + '!';
      const lv = Progress.level(p.xp);
      $('menu-level').textContent = 'Lv ' + lv.n + ' · ' + lv.title;
      $('menu-xp-fill').style.width = lv.pct + '%';
      $('menu-xp-text').textContent = lv.next ? lv.into + ' / ' + lv.span + ' XP to next level' : 'MAX LEVEL!';
      $('menu-streak').textContent = p.daily.streak > 1 ? '🔥 ' + p.daily.streak + '-day streak' : '📅 Day 1';
      $('menu-rating').textContent = '🧩 ' + p.puzzles.rating;

      const totalLessons = CURRICULUM.reduce((a, c) => a + c.lessons.length, 0);
      const done = CURRICULUM.reduce((a, c) =>
        a + c.lessons.filter((l) => Progress.lessonStars(l.id) > 0).length, 0);
      $('learn-note').textContent = done
        ? done + '/' + totalLessons + ' lessons · ' + Object.keys(p.bosses).length + '/7 bosses'
        : 'From first moves to checkmates';

      const pzOpen = Progress.puzzlesUnlocked();
      $('btn-puzzles').classList.toggle('locked', !pzOpen);
      $('puzzles-note').textContent = pzOpen
        ? 'Sharpen your tactics · rating ' + p.puzzles.rating
        : '🔒 Beat the Chapter 3 boss to unlock';

      $('rewards-note').textContent = p.themesOwned.length + '/' + THEME_REWARDS.length + ' themes earned';
      renderSoundButtons();
    },

    results(cfg) {
      resultsCfg = cfg;
      $('results-emoji').textContent = cfg.emoji || '🎉';
      $('results-title').textContent = cfg.title;
      $('results-lines').innerHTML = (cfg.lines || []).map((l) => '<p>' + esc(l) + '</p>').join('');
      $('results-xp').textContent = '+' + cfg.xp + ' XP';
      $('results-again').textContent = cfg.againLabel || 'Play again';
      this.show('screen-results');
      if (cfg.confetti) confetti();
    },

    badgeToast(id) {
      const b = BADGES.find((x) => x.id === id);
      if (!b) return;
      Sound.sfx('fanfare');
      toast('<span class="t-emoji">' + b.emoji + '</span><span class="t-text"><b>Badge unlocked!</b>' + esc(b.name) + '</span>');
    },

    levelToast(lv) {
      Sound.sfx('fanfare');
      toast('<span class="t-emoji">⬆️</span><span class="t-text"><b>Level ' + lv.n + '!</b>' + esc(lv.title) + '</span>');
    },

    floatPts(el, text, plain) {
      const r = el.getBoundingClientRect();
      const d = document.createElement('div');
      d.className = 'floatpts' + (plain ? ' plain' : '');
      d.textContent = text;
      d.style.left = Math.min(Math.max(r.left + r.width / 2, 60), window.innerWidth - 60) + 'px';
      d.style.top = Math.max(r.top, 70) + 'px';
      document.body.appendChild(d);
      setTimeout(() => d.remove(), 1100);
    },
  };

  /* ---------- sound toggles ---------- */
  function renderSoundButtons() {
    $('btn-music').classList.toggle('off', !Store.musicOn());
    $('btn-sfx').classList.toggle('off', !Store.sfxOn());
    $('btn-music').textContent = Store.musicOn() ? '🎵' : '🔇';
    $('btn-sfx').textContent = Store.sfxOn() ? '🔊' : '🔈';
  }

  /* ---------- new profile ---------- */
  let chosenAvatar = AVATARS[0];
  function renderAvatars() {
    const row = $('avatar-row');
    row.innerHTML = '';
    AVATARS.forEach((a) => {
      const b = document.createElement('button');
      b.className = 'avatar' + (a === chosenAvatar ? ' sel' : '');
      b.textContent = a;
      b.onclick = () => { chosenAvatar = a; Sound.sfx('tap'); renderAvatars(); };
      row.appendChild(b);
    });
  }

  function startQuest() {
    const name = $('name-input').value.trim() || 'Player';
    if (!Store.createProfile(name.slice(0, 14), chosenAvatar)) return;
    $('name-input').value = '';
    Sound.sfx('win');
    Progress.checkDaily();
    App.goMenu();
  }

  /* ---------- debug helpers ---------- */
  function debugBoard() {
    const params = new URLSearchParams(location.search);
    const fen = params.get('fen') || undefined;
    const game = Rules.newGame(fen);
    let board;
    const refresh = () => {
      const st = game.status();
      board.setDests(st.over ? {} : game.dests());
      const last = game.historyVerbose();
      board.highlight({
        lastMove: last.length ? [last[last.length - 1].from, last[last.length - 1].to] : null,
        check: st.check ? game.kingSquare(st.turn) : null,
      });
      document.getElementById('lesson-caption').textContent = st.over
        ? 'Game over: ' + st.result + ' (' + st.reason + ')'
        : (st.turn === 'w' ? 'White' : 'Black') + ' to move' + (st.check ? ' — CHECK' : '');
    };
    board = Board.create($('lesson-board'), {
      onMove: (from, to) => {
        const go = (promo) => {
          const mv = game.move(from, to, promo);
          if (!mv) { board.setPosition(game.fen()); return; }
          Sound.sfx(mv.captured ? 'capture' : 'move');
          board.setPosition(game.fen(), { animate: true });
          refresh();
        };
        if (game.isPromotion(from, to)) board.askPromotion(game.turn()).then(go);
        else go();
      },
    });
    $('lesson-name').textContent = 'Board sandbox';
    board.setPosition(game.fen());
    refresh();
    App.show('screen-lesson');
  }

  function debugPuzzles() {
    const errs = [];
    const seen = {};
    PUZZLES.forEach((z) => {
      if (seen[z.id]) errs.push(z.id + ': duplicate id');
      seen[z.id] = 1;
      let g;
      try { g = Rules.newGame(z.fen); } catch (e) { errs.push(z.id + ': bad FEN'); return; }
      if (g.fen().split(' ')[0] !== z.fen.split(' ')[0]) errs.push(z.id + ': FEN mismatch after load');
      if (z.line.length % 2 === 0) errs.push(z.id + ': line should end on a solver move');
      for (let i = 0; i < z.line.length; i++) {
        if (!g.moveUci(z.line[i])) { errs.push(z.id + ': illegal move #' + (i + 1) + ' (' + z.line[i] + ')'); return; }
      }
      const st = g.status();
      if (['mate1', 'mate2', 'backrank'].includes(z.theme) && st.reason !== 'checkmate') {
        errs.push(z.id + ': should end in checkmate but ends ' + (st.reason || 'in play'));
      }
    });
    CURRICULUM.forEach((ch) => {
      ch.lessons.concat([ch.boss]).forEach((l) => {
        l.steps.forEach((s, i) => {
          const tag = l.id + ' step ' + (i + 1);
          try {
            if (s.type === 'bestMove') {
              (s.moves || []).forEach((u) => {
                const g = Rules.newGame(s.fen);
                if (!g.moveUci(u)) errs.push(tag + ': illegal answer ' + u);
                else if (s.mate && g.status().reason !== 'checkmate') errs.push(tag + ': ' + u + ' is not mate');
              });
            } else if (s.type === 'sequence') {
              const g = Rules.newGame(s.fen);
              s.line.forEach((u, j) => {
                if (!g.moveUci(u)) errs.push(tag + ': illegal line move #' + (j + 1) + ' (' + u + ')');
              });
            } else if (s.type === 'quiz') {
              if (s.choices.filter((c) => c.ok).length !== 1) errs.push(tag + ': needs exactly 1 correct choice');
            } else if (s.type === 'playOut') {
              Rules.newGame(s.fen);
            }
          } catch (e) { errs.push(tag + ': ' + e.message); }
        });
      });
    });
    document.body.innerHTML = '<pre style="white-space:pre-wrap;padding:20px;color:#fff">' +
      'Puzzle + curriculum validation\n' +
      'Puzzles: ' + PUZZLES.length + '\nErrors: ' + errs.length + '\n\n' +
      errs.join('\n') + (errs.length ? '' : '✅ all clean') + '</pre>';
  }

  /* ---------- wiring ---------- */
  function init() {
    ['pointerdown', 'touchend', 'mousedown', 'keydown'].forEach((ev) =>
      document.addEventListener(ev, () => Sound.unlock(), { passive: true }));
    document.addEventListener('visibilitychange', () => Sound.setHidden(document.hidden));

    const params = new URLSearchParams(location.search);
    if (params.get('debug') === 'puzzles') { debugPuzzles(); return; }

    $('name-start').onclick = startQuest;
    $('name-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') startQuest(); });
    $('name-back').onclick = () => { Sound.sfx('tap'); App.renderProfiles(); };

    $('btn-learn').onclick = () => { Sound.sfx('tap'); Lessons.openChapters(); };
    $('btn-puzzles').onclick = () => {
      if (Progress.puzzlesUnlocked()) { Sound.sfx('tap'); Puzzles.openThemes(); }
      else {
        Sound.sfx('wrong');
        toast('<span class="t-emoji">🔒</span><span class="t-text"><b>Locked!</b>Beat the Chapter 3 boss in Learn to open Puzzles</span>');
      }
    };
    $('btn-play').onclick = () => { Sound.sfx('tap'); Play.openPicker(); };
    $('btn-stats').onclick = () => { Sound.sfx('tap'); StatsUI.render(); };
    $('btn-rewards').onclick = () => { Sound.sfx('tap'); StatsUI.renderRewards(); };
    $('btn-switch').onclick = () => { Sound.sfx('tap'); Store.clearActive(); App.renderProfiles(); };

    $('btn-music').onclick = () => { Sound.setMusic(!Store.musicOn()); renderSoundButtons(); };
    $('btn-sfx').onclick = () => { Sound.setSfx(!Store.sfxOn()); Sound.sfx('tap'); renderSoundButtons(); };

    $('results-again').onclick = () => {
      Sound.sfx('tap');
      if (resultsCfg && resultsCfg.again) resultsCfg.again();
    };
    $('results-menu').onclick = () => { Sound.sfx('tap'); App.goMenu(); };

    Lessons.init();
    Puzzles.init();
    Play.init();
    StatsUI.init();

    if (params.get('debug') === 'board') { debugBoard(); return; }

    if (Store.p) {
      Progress.checkDaily();
      App.goMenu();
    } else {
      App.renderProfiles();
    }
  }

  init();
})();

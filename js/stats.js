/* Chess Quest — stats screen (ratings, records, badge case) and the
   Rewards screen (board/piece theme gallery + a couple of options). */

(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function fmtTime(ms) {
    const m = Math.round(ms / 60000);
    if (m < 60) return m + 'm';
    return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
  }

  function sparkline(history) {
    if (history.length < 2) {
      return '<p class="muted" style="text-align:center;padding:12px">Solve puzzles on a few different days to grow your rating graph 📈</p>';
    }
    const W = 300, H = 80, pad = 6;
    const days = history.map((h) => h[0]);
    const ratings = history.map((h) => h[1]);
    const dMin = Math.min(...days), dMax = Math.max(...days);
    const rMin = Math.min(...ratings) - 20, rMax = Math.max(...ratings) + 20;
    const x = (d) => pad + (dMax === dMin ? 0 : (d - dMin) / (dMax - dMin) * (W - 2 * pad));
    const y = (r) => H - pad - (r - rMin) / (rMax - rMin) * (H - 2 * pad);
    const pts = history.map((h) => x(h[0]).toFixed(1) + ',' + y(h[1]).toFixed(1)).join(' ');
    const area = pad + ',' + (H - pad) + ' ' + pts + ' ' + x(dMax).toFixed(1) + ',' + (H - pad);
    return '<svg class="sparkline" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      '<polygon class="area" points="' + area + '"/>' +
      '<polyline points="' + pts + '"/></svg>';
  }

  function render() {
    const p = Store.p;
    const lv = Progress.level(p.xp);
    let right = 0, wrong = 0;
    for (const t in p.puzzles.themes) {
      right += p.puzzles.themes[t].right;
      wrong += p.puzzles.themes[t].wrong;
    }
    const acc = (right + wrong) ? Math.round(right / (right + wrong) * 100) : 0;
    const totalLessons = CURRICULUM.reduce((a, c) => a + c.lessons.length, 0);
    const lessonsDone = CURRICULUM.reduce((a, c) =>
      a + c.lessons.filter((l) => Progress.lessonStars(l.id) > 0).length, 0);
    const totalStars = CURRICULUM.reduce((a, c) =>
      a + c.lessons.reduce((b, l) => b + Progress.lessonStars(l.id), 0), 0);
    const bossesDone = Object.keys(p.bosses).length;

    let h = '';

    h += '<div class="panel"><div class="stats-head"><span class="big-emoji">' + p.avatar + '</span>' +
      '<div><b>' + esc(p.name) + '</b><br><span class="muted">Lv ' + lv.n + ' · ' + lv.title + '</span></div></div>' +
      '<div class="xpbar"><div style="width:' + lv.pct + '%"></div></div>' +
      '<div class="stat-grid">' +
      '<div><b>' + p.puzzles.rating + '</b><span>🧩 puzzle rating</span></div>' +
      '<div><b>' + acc + '%</b><span>puzzle accuracy</span></div>' +
      '<div><b>' + p.daily.streak + '</b><span>day streak 🔥 (best ' + p.daily.best + ')</span></div>' +
      '<div><b>' + fmtTime(p.totals.timeMs) + '</b><span>time on quest</span></div>' +
      '</div></div>';

    h += '<div class="panel"><h3>🧩 Puzzle rating</h3>' + sparkline(p.puzzles.history) +
      '<p class="muted" style="text-align:center">best solve streak: ' + p.puzzles.bestStreak + '</p></div>';

    h += '<div class="panel"><h3>⚔️ Bot battles</h3><table class="rec">';
    for (let i = 1; i <= 6; i++) {
      const b = BOTS[i];
      const r = p.bots[i] || { w: 0, l: 0, d: 0 };
      const beaten = p.bots.maxBeaten >= i;
      h += '<tr><td>' + b.face + ' ' + b.name + (beaten ? ' ✅' : '') + '</td>' +
        '<td>' + r.w + 'W · ' + r.l + 'L · ' + r.d + 'D</td></tr>';
    }
    h += '</table></div>';

    h += '<div class="panel"><h3>🎓 Learning</h3><div class="stat-grid">' +
      '<div><b>' + lessonsDone + '/' + totalLessons + '</b><span>lessons done</span></div>' +
      '<div><b>' + bossesDone + '/7</b><span>bosses beaten 👑</span></div>' +
      '<div><b>' + totalStars + '/' + totalLessons * 3 + '</b><span>lesson stars ⭐</span></div>' +
      '<div><b>' + Object.keys(p.puzzles.seen).filter((id) => p.puzzles.seen[id].s).length + '</b><span>puzzles solved</span></div>' +
      '</div></div>';

    h += '<div class="panel"><h3>🏁 Milestones</h3><div class="stat-grid">' +
      '<div><b>' + p.totals.gamesPlayed + '</b><span>bot games</span></div>' +
      '<div><b>' + p.totals.movesPlayed + '</b><span>moves played</span></div>' +
      '<div><b>' + p.totals.castled + '</b><span>castles 🏰</span></div>' +
      '<div><b>' + p.totals.promotions + '</b><span>promotions 👑</span></div>' +
      '<div><b>' + p.totals.enPassants + '</b><span>en passants 🥖</span></div>' +
      '<div><b>' + p.totals.hintsUsed + '</b><span>hints used 💡</span></div>' +
      '</div></div>';

    h += '<div class="panel"><h3>🎖️ Badge case <span class="muted">' + p.badges.length + '/' + BADGES.length + '</span></h3>' +
      '<div class="badge-grid">' + BADGES.map((b) =>
        '<div class="badge' + (p.badges.includes(b.id) ? '' : ' off') + '">' +
        '<span>' + b.emoji + '</span><b>' + b.name + '</b><small>' + b.desc + '</small></div>'
      ).join('') + '</div></div>';

    $('stats-body').innerHTML = h;
    App.show('screen-stats');
  }

  /* ---------- rewards ---------- */
  function miniBoard(themeId) {
    let cells = '';
    for (let i = 0; i < 25; i++) cells += '<i></i>';
    return '<span class="mini-board bt-' + themeId + '">' + cells + '</span>';
  }

  function renderRewards() {
    const p = Store.p;
    Progress.syncRewards();
    let h = '';

    ['board', 'piece'].forEach((kind) => {
      h += '<div class="panel"><h3>' + (kind === 'board' ? '🟩 Board themes' : '♞ Piece styles') + '</h3>' +
        '<div class="reward-grid" style="margin-top:10px">';
      THEME_REWARDS.filter((r) => r.kind === kind).forEach((r) => {
        const owned = p.themesOwned.includes(r.id);
        const sel = (kind === 'board' ? p.settings.boardTheme : p.settings.pieceTheme) === r.id;
        const preview = kind === 'board'
          ? miniBoard(r.id)
          : '<span class="mini-piece"><span class="board pt-' + r.id + '" style="background:none;box-shadow:none;position:static;display:block;width:60px;height:60px">' +
            '<svg viewBox="0 0 45 45" class="pc-b" style="width:100%;height:100%"><use href="#cq-n"/></svg></span></span>';
        h += '<button class="reward-tile' + (sel ? ' sel' : '') + (owned ? '' : ' locked') +
          '" data-kind="' + kind + '" data-id="' + r.id + '">' +
          preview + '<b>' + r.name + '</b>' +
          '<small>' + (owned ? (sel ? '✓ in use' : 'tap to use') : '🔒 ' + r.reqText) + '</small></button>';
      });
      h += '</div></div>';
    });

    h += '<div class="panel"><h3>⚙️ Options</h3>' +
      '<div class="toggle-row"><span>Show board coordinates</span>' +
      '<button class="switch' + (p.settings.showCoords ? ' on' : '') + '" id="opt-coords"></button></div>' +
      '<div class="toggle-row"><span>Always promote to queen</span>' +
      '<button class="switch' + (p.settings.autoQueen ? ' on' : '') + '" id="opt-autoq"></button></div></div>';

    $('rewards-body').innerHTML = h;

    $('rewards-body').querySelectorAll('.reward-tile').forEach((tile) => {
      tile.onclick = () => {
        const id = tile.dataset.id, kind = tile.dataset.kind;
        const r = THEME_REWARDS.find((x) => x.id === id);
        if (!p.themesOwned.includes(id)) {
          Sound.sfx('wrong');
          App.toast('<span class="t-emoji">🔒</span><span class="t-text"><b>Locked!</b>' + r.reqText + '</span>');
          return;
        }
        Sound.sfx('tap');
        if (kind === 'board') p.settings.boardTheme = id;
        else p.settings.pieceTheme = id;
        Store.save();
        renderRewards();
      };
    });
    $('opt-coords').onclick = () => {
      Sound.sfx('tap');
      p.settings.showCoords = !p.settings.showCoords;
      Store.save();
      renderRewards();
    };
    $('opt-autoq').onclick = () => {
      Sound.sfx('tap');
      p.settings.autoQueen = !p.settings.autoQueen;
      Store.save();
      renderRewards();
    };

    App.show('screen-rewards');
  }

  function init() {
    $('stats-back').onclick = () => { Sound.sfx('tap'); App.goMenu(); };
    $('rewards-back').onclick = () => { Sound.sfx('tap'); App.goMenu(); };
    $('stats-reset').onclick = () => {
      if (confirm('Erase ALL progress for ' + Store.p.name + ' and start over?')) {
        Store.profiles().forEach((x) => { if (x.p === Store.p) Store.reset(x.id); });
        location.reload();
      }
    };
  }

  window.StatsUI = { render, renderRewards, init };
})();

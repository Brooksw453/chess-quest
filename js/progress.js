/* Chess Quest — XP, levels, badges, streaks, ratings and the unlock graph. */

(function () {
  function level(xp) {
    let n = 1;
    for (let i = 0; i < LEVEL_XP.length; i++) {
      if (xp >= LEVEL_XP[i]) n = i + 1;
    }
    const cur = LEVEL_XP[n - 1];
    const next = LEVEL_XP[n] !== undefined ? LEVEL_XP[n] : null;
    return {
      n,
      title: LEVEL_TITLES[n - 1],
      next,
      into: next ? xp - cur : 0,
      span: next ? next - cur : 0,
      pct: next ? Math.min(100, Math.round((xp - cur) / (next - cur) * 100)) : 100,
    };
  }

  function addXp(n, el) {
    const p = Store.p;
    if (!p || n <= 0) return;
    const before = level(p.xp).n;
    p.xp += n;
    Store.save();
    if (el) App.floatPts(el, '+' + n + ' XP');
    const after = level(p.xp);
    if (after.n > before) App.levelToast(after);
  }

  function earnBadge(id) {
    const p = Store.p;
    if (!p || p.badges.includes(id)) return false;
    p.badges.push(id);
    Store.save();
    App.badgeToast(id);
    return true;
  }

  /* ---------- daily streak ---------- */
  function checkDaily() {
    const p = Store.p;
    if (!p) return;
    const today = new Date();
    const todayStr = today.getFullYear() + '-' +
      String(today.getMonth() + 1).padStart(2, '0') + '-' +
      String(today.getDate()).padStart(2, '0');
    const isNewDay = p.daily.last !== todayStr;
    const streak = Store.touchDaily();
    if (isNewDay) {
      const bonus = 10 * Math.min(streak, 7);
      addXp(bonus);
      if (streak > 1) {
        App.toast('<span class="t-emoji">🔥</span><span class="t-text"><b>' + streak +
          '-day streak!</b>+' + bonus + ' XP daily bonus</span>');
      }
    }
    if (streak >= 3) earnBadge('habit-hero');
    if (streak >= 7) earnBadge('week-warrior');
  }

  /* ---------- unlock graph ---------- */
  function chapterUnlocked(ch) {
    return ch === 1 || !!Store.p.bosses['ch' + (ch - 1)];
  }
  function lessonStars(id) {
    const l = Store.p.lessons[id];
    return l ? l.stars : 0;
  }
  function bossUnlocked(ch) {
    return CURRICULUM[ch - 1].lessons.every((l) => lessonStars(l.id) > 0);
  }
  function puzzlesUnlocked() {
    return !!Store.p.bosses.ch3;
  }
  function botUnlocked(lv) {
    return lv <= 3 || Store.p.bots.maxBeaten >= lv - 1;
  }
  function rewardUnlocked(rw) {
    const p = Store.p;
    switch (rw.req.type) {
      case 'free': return true;
      case 'level': return level(p.xp).n >= rw.req.n;
      case 'boss': return !!p.bosses['ch' + rw.req.ch];
      case 'rating': return p.puzzles.rating >= rw.req.n;
      case 'streak': return p.daily.best >= rw.req.n;
      case 'maxBeaten': return p.bots.maxBeaten >= rw.req.n;
      case 'badge': return p.badges.includes(rw.req.id);
      default: return false;
    }
  }
  // called after anything that might unlock a cosmetic — toasts newly owned ones
  function syncRewards() {
    const p = Store.p;
    THEME_REWARDS.forEach((rw) => {
      if (!p.themesOwned.includes(rw.id) && rewardUnlocked(rw)) {
        p.themesOwned.push(rw.id);
        Store.save();
        App.toast('<span class="t-emoji">🎨</span><span class="t-text"><b>Theme unlocked!</b>' +
          rw.name + ' — find it in Rewards</span>');
        Sound.sfx('fanfare');
      }
    });
  }

  /* ---------- lessons ---------- */
  function lessonDone(lesson, stars, mistakes, el) {
    const p = Store.p;
    const rec = p.lessons[lesson.id] || (p.lessons[lesson.id] = { stars: 0, attempts: 0 });
    rec.attempts++;
    const firstTime = rec.stars === 0;
    const firstThree = stars === 3 && rec.stars < 3;
    rec.stars = Math.max(rec.stars, stars);
    if (firstTime) p.totals.lessonsDone++;
    Store.save();

    let xp = firstTime ? 25 : 5;
    if (firstThree) xp += 15;
    addXp(xp, el);

    earnBadge('first-steps');
    if (CURRICULUM[0].lessons.every((l) => lessonStars(l.id) === 3)) earnBadge('piece-parade');
    syncRewards();
    return xp;
  }

  function bossDone(ch, el) {
    const p = Store.p;
    const firstTime = !p.bosses['ch' + ch];
    p.bosses['ch' + ch] = true;
    Store.save();
    const xp = firstTime ? 50 : 10;
    addXp(xp, el);
    if (ch === 1) earnBadge('board-scholar');
    if (CURRICULUM.every((c, i) => p.bosses['ch' + (i + 1)])) earnBadge('graduate');
    syncRewards();
    return xp;
  }

  /* ---------- puzzles ---------- */
  function puzzleResult(puzzle, success, clean) {
    const p = Store.p;
    const pz = p.puzzles;
    const seen = pz.seen[puzzle.id];
    const firstAttempt = !seen;

    if (firstAttempt) {
      pz.seen[puzzle.id] = { s: success ? 1 : 0, tries: 1 };
      pz.attempts++;
      p.totals.puzzlesTried++;

      // Elo update — only the first attempt at a puzzle is rated
      const K = pz.attempts <= 25 ? 32 : 20;
      const E = 1 / (1 + Math.pow(10, (puzzle.rating - pz.rating) / 400));
      const S = (success && clean) ? 1 : 0;
      pz.rating = Math.max(100, Math.round(pz.rating + K * (S - E)));

      const day = Math.floor(Date.now() / 864e5);
      const hist = pz.history;
      if (hist.length && hist[hist.length - 1][0] === day) hist[hist.length - 1][1] = pz.rating;
      else hist.push([day, pz.rating]);
      if (hist.length > 365) hist.splice(0, hist.length - 365);
    } else {
      seen.tries++;
      if (success) seen.s = 1;
    }

    const th = pz.themes[puzzle.theme] || (pz.themes[puzzle.theme] = { right: 0, wrong: 0 });
    if (success) th.right++; else th.wrong++;

    if (success && clean) {
      pz.streak++;
      pz.bestStreak = Math.max(pz.bestStreak, pz.streak);
    } else {
      pz.streak = 0;
    }
    Store.save();

    // badges
    const solved = Object.keys(pz.seen).filter((id) => pz.seen[id].s).length;
    if (solved >= 10) earnBadge('puzzle-apprentice');
    if (solved >= 100) earnBadge('puzzle-wizard');
    if (pz.bestStreak >= 10) earnBadge('sharp-eye');
    if (pz.rating >= 800) earnBadge('climbing-800');
    if (pz.rating >= 1200) earnBadge('soaring-1200');
    if (pz.rating >= 1500) earnBadge('tactician-1500');
    if ((pz.themes.fork || {}).right >= 15) earnBadge('fork-master');
    if ((pz.themes.pin || {}).right >= 15) earnBadge('pin-pro');
    const mates = ((pz.themes.mate1 || {}).right || 0) + ((pz.themes.mate2 || {}).right || 0) +
      ((pz.themes.backrank || {}).right || 0);
    if (mates >= 25) earnBadge('mate-detective');
    syncRewards();

    return success ? (clean ? 15 : 5) : 0;
  }

  /* ---------- bot games ---------- */
  function botGameResult(lv, outcome, opts) {
    const p = Store.p;
    const rec = Store.botRec(lv);
    const clean = !opts.usedAids;
    if (outcome === 'win') rec.w++;
    else if (outcome === 'loss') rec.l++;
    else rec.d++;
    p.totals.gamesPlayed++;

    let xp = 0;
    if (outcome === 'win') xp = 30 + 15 * lv;
    else if (outcome === 'draw') xp = 10 + 5 * lv;
    else xp = 10;
    if (!clean) xp = Math.ceil(xp / 2);

    if (outcome === 'win') {
      if (clean) p.bots.maxBeaten = Math.max(p.bots.maxBeaten, lv);
      earnBadge('first-victory');
      if (opts.color === 'b') earnBadge('underdog');
      if (lv >= 5) earnBadge('giant-slayer');
      if (clean && !opts.lostQueen) earnBadge('flawless');
      if ([1, 2, 3, 4, 5, 6].every((l) => (p.bots[l] || {}).w > 0)) earnBadge('bot-buster');
    }
    if (opts.castled) earnBadge('castle-builder');
    if (opts.enPassant) earnBadge('en-garde');
    if (opts.promoted) earnBadge('promotion-party');

    Store.save();
    addXp(xp);
    syncRewards();
    return xp;
  }

  window.Progress = {
    level, addXp, earnBadge, checkDaily,
    chapterUnlocked, lessonStars, bossUnlocked, puzzlesUnlocked,
    botUnlocked, rewardUnlocked, syncRewards,
    lessonDone, bossDone, puzzleResult, botGameResult,
  };
})();

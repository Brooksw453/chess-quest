/* Chess Quest — persistent progress via localStorage.
   One key holds every local profile; each profile has independent
   settings, XP, badges, lesson stars, puzzle rating and bot records. */

(function () {
  const KEY = 'chessQuest.v1';
  const MAX_PROFILES = 6;

  const PROFILE_DEFAULT = () => ({
    name: '',
    avatar: '🦊',
    created: '',
    settings: {
      musicOn: true, sfxOn: true,
      boardTheme: 'classic', pieceTheme: 'quest',
      showCoords: true, autoQueen: false,
    },
    xp: 0,
    badges: [],
    daily: { last: '', streak: 0, best: 0 },
    lessons: {},     // lessonId -> { stars, attempts }
    bosses: {},      // 'ch1' -> true
    puzzles: {
      rating: 500, attempts: 0,
      history: [],   // [epochDay, rating] — one point per day, capped
      seen: {},      // puzzleId -> { s: 0|1, tries }
      themes: {},    // theme -> { right, wrong }
      streak: 0, bestStreak: 0,
    },
    bots: { maxBeaten: 0 },   // plus '1'..'6' -> { w, l, d }
    totals: {
      gamesPlayed: 0, movesPlayed: 0, timeMs: 0,
      lessonsDone: 0, puzzlesTried: 0, hintsUsed: 0,
      castled: 0, enPassants: 0, promotions: 0,
    },
    themesOwned: ['classic', 'quest'],
  });

  const DEFAULT = () => ({ v: 1, activeProfile: null, profiles: {} });

  function merge(base, saved) {
    for (const k in saved) {
      if (saved[k] && typeof saved[k] === 'object' && !Array.isArray(saved[k]) &&
          base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
        merge(base[k], saved[k]);
      } else {
        base[k] = saved[k];
      }
    }
    return base;
  }

  let data = DEFAULT();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      data.activeProfile = saved.activeProfile || null;
      for (const id in (saved.profiles || {})) {
        data.profiles[id] = merge(PROFILE_DEFAULT(), saved.profiles[id]);
      }
      if (data.activeProfile && !data.profiles[data.activeProfile]) data.activeProfile = null;
    }
  } catch (e) { /* private mode or corrupt save — start fresh */ }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
  }

  function localDate(d) {
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  window.Store = {
    get p() { return data.activeProfile ? data.profiles[data.activeProfile] : null; },
    save,

    profiles() {
      return Object.keys(data.profiles).map((id) => ({ id, p: data.profiles[id] }));
    },
    canCreate() { return Object.keys(data.profiles).length < MAX_PROFILES; },

    createProfile(name, avatar) {
      let id = null;
      for (let i = 1; i <= MAX_PROFILES; i++) {
        if (!data.profiles['p' + i]) { id = 'p' + i; break; }
      }
      if (!id) return null;
      const p = PROFILE_DEFAULT();
      p.name = name;
      p.avatar = avatar;
      p.created = localDate(new Date());
      data.profiles[id] = p;
      data.activeProfile = id;
      save();
      return id;
    },

    deleteProfile(id) {
      delete data.profiles[id];
      if (data.activeProfile === id) data.activeProfile = null;
      save();
    },

    setActive(id) {
      if (data.profiles[id]) { data.activeProfile = id; save(); }
    },
    clearActive() { data.activeProfile = null; save(); },

    // Sound helpers that work even before a profile is chosen.
    musicOn() { const p = this.p; return p ? p.settings.musicOn : true; },
    sfxOn() { const p = this.p; return p ? p.settings.sfxOn : true; },

    // Counts today as a play day; returns the current daily streak.
    touchDaily() {
      const p = this.p;
      if (!p) return 0;
      const now = new Date();
      const today = localDate(now);
      if (p.daily.last === today) return p.daily.streak;
      const yesterday = localDate(new Date(now.getTime() - 864e5));
      p.daily.streak = (p.daily.last === yesterday) ? p.daily.streak + 1 : 1;
      p.daily.last = today;
      p.daily.best = Math.max(p.daily.best, p.daily.streak);
      save();
      return p.daily.streak;
    },

    botRec(level) {
      const p = this.p;
      if (!p.bots[level]) p.bots[level] = { w: 0, l: 0, d: 0 };
      return p.bots[level];
    },

    reset(id) {
      const old = data.profiles[id];
      if (!old) return;
      const fresh = PROFILE_DEFAULT();
      fresh.name = old.name;
      fresh.avatar = old.avatar;
      fresh.created = old.created;
      data.profiles[id] = fresh;
      save();
    },
  };
})();

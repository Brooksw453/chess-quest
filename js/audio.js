/* Chess Quest — chiptune music + SFX, all generated with the Web Audio API.
   No audio files needed. Music starts after the first user tap (mobile autoplay rules).
   Ported from Capital Quest — the unlock/silent-loop code is battle-tested on iOS. */

(function () {
  let ctx = null, master = null, musicBus = null, sfxBus = null, noiseBuf = null;
  let track = null, evIdx = 0, loopN = 0, loopStart = 0, schedTimer = null;
  let want = null; // which track the app wants playing right now
  let silentEl = null, unlocked = false;

  // iOS routes Web Audio through the "ambient" session, which the ringer/silent
  // switch mutes. A playing HTML5 <audio> element switches the session to
  // "playback", so the game stays audible even with the switch on silent.
  // We generate a 1-second silent WAV in memory and loop it.
  function silentLoop() {
    if (silentEl) return silentEl;
    const sr = 8000, n = sr;
    const buf = new ArrayBuffer(44 + n);
    const v = new DataView(buf);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); v.setUint32(4, 36 + n, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
    ws(36, 'data'); v.setUint32(40, n, true);
    new Uint8Array(buf, 44).fill(128); // 8-bit PCM silence
    silentEl = document.createElement('audio');
    silentEl.src = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
    silentEl.loop = true;
    silentEl.setAttribute('playsinline', '');
    silentEl.preload = 'auto';
    return silentEl;
  }

  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const halfBeats = (total) => Array.from({ length: total * 2 }, (_, i) => i * 0.5);
  const beats = (total) => Array.from({ length: total }, (_, i) => i);

  // Calm, regal waltz feel — C major.
  const MENU = {
    name: 'menu', tempo: 100, beats: 16,
    mel: [
      [0, 67, 1], [1, 72, 1], [2, 76, 1.5], [3.5, 74, .5], [4, 72, 1], [5, 69, 1], [6, 67, 2],
      [8, 65, 1], [9, 69, 1], [10, 72, 1.5], [11.5, 71, .5], [12, 72, 1], [13, 74, 1], [14, 76, 2],
    ],
    bass: [
      [0, 48, 1.5], [2, 52, 1], [3, 55, 1], [4, 45, 1.5], [6, 52, 1], [7, 55, 1],
      [8, 41, 1.5], [10, 48, 1], [11, 53, 1], [12, 43, 1.5], [14, 48, 1], [15, 50, 1],
    ],
    hats: beats(16),
  };

  // Light and curious — for lessons.
  const LESSON = {
    name: 'lesson', tempo: 120, beats: 8,
    mel: [
      [0, 72, .5], [1, 76, .5], [1.5, 79, .5], [2, 76, .5], [3, 72, 1],
      [4, 74, .5], [5, 77, .5], [5.5, 81, .5], [6, 79, .5], [7, 76, 1],
    ],
    bass: [
      [0, 48, 1], [1, 55, 1], [2, 48, 1], [3, 55, 1],
      [4, 50, 1], [5, 57, 1], [6, 55, 1], [7, 55, 1],
    ],
    hats: halfBeats(8),
  };

  // Driving A-minor — battles vs bots.
  const BATTLE = {
    name: 'battle', tempo: 140, beats: 8,
    mel: [
      [0, 69, .5], [.5, 72, .5], [1, 76, .5], [1.5, 72, .5], [2, 77, 1], [3, 76, 1],
      [4, 74, .5], [4.5, 72, .5], [5, 71, .5], [5.5, 74, .5], [6, 72, 1], [7, 69, 1],
    ],
    bass: [
      [0, 45, .5], [.5, 45, .5], [1, 52, 1], [2, 45, .5], [2.5, 45, .5], [3, 52, 1],
      [4, 41, .5], [4.5, 41, .5], [5, 48, 1], [6, 43, .5], [6.5, 43, .5], [7, 50, 1],
    ],
    hats: halfBeats(8),
  };

  // Sparse and tense — puzzles and boss fights.
  const TENSE = {
    name: 'tense', tempo: 116, beats: 16,
    mel: [
      [0, 69, 1], [2, 71, 1], [4, 72, 2], [7, 71, .5], [7.5, 69, .5],
      [8, 68, 1], [10, 69, 1], [12, 64, 3],
    ],
    bass: [
      [0, 45, 2], [2, 45, 1], [4, 44, 2], [6, 44, 1], [8, 41, 2], [10, 41, 1], [12, 40, 2], [14, 43, 1],
    ],
    hats: beats(16),
  };

  const TRACKS = { menu: MENU, lesson: LESSON, battle: BATTLE, tense: TENSE };

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    musicBus = ctx.createGain();
    musicBus.connect(master);
    sfxBus = ctx.createGain();
    sfxBus.connect(master);
    applyVols();
    noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.1), ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  function applyVols() {
    if (!ctx) return;
    musicBus.gain.value = Store.musicOn() ? 0.45 : 0;
    sfxBus.gain.value = Store.sfxOn() ? 0.6 : 0;
  }

  function tone(bus, o) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    const t = o.t, d = o.d || 0.1, v = o.v || 0.2;
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    osc.connect(g); g.connect(bus);
    osc.start(t); osc.stop(t + d + 0.02);
  }

  function hat(t) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.045, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    s.connect(f); f.connect(g); g.connect(musicBus);
    s.start(t); s.stop(t + 0.05);
  }

  function compile(tr) {
    const evs = [];
    tr.mel.forEach(([t, n, d]) => evs.push({
      t, fn: (at, spb) => tone(musicBus, { type: 'triangle', f: midi(n), t: at, d: Math.max(0.06, d * spb * 0.85), v: 0.13 }),
    }));
    tr.bass.forEach(([t, n, d]) => evs.push({
      t, fn: (at, spb) => tone(musicBus, { type: 'triangle', f: midi(n), t: at, d: Math.max(0.08, d * spb * 0.9), v: 0.15 }),
    }));
    (tr.hats || []).forEach((t) => evs.push({ t, fn: (at) => hat(at) }));
    evs.sort((a, b) => a.t - b.t);
    tr.evs = evs;
  }

  function startTrack(name) {
    const tr = TRACKS[name];
    if (!tr) return;
    if (!tr.evs) compile(tr);
    track = tr; evIdx = 0; loopN = 0;
    loopStart = ctx.currentTime + 0.06;
    schedTimer = setInterval(() => {
      const spb = 60 / tr.tempo;
      const ahead = ctx.currentTime + 0.18;
      let guard = 0;
      while (guard++ < 300) {
        const ev = tr.evs[evIdx];
        const at = loopStart + (loopN * tr.beats + ev.t) * spb;
        if (at > ahead) break;
        if (at >= ctx.currentTime - 0.05) ev.fn(at, spb);
        evIdx++;
        if (evIdx >= tr.evs.length) { evIdx = 0; loopN++; }
      }
    }, 40);
  }

  function stopMusic() {
    if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
    track = null;
  }

  window.Sound = {
    // Call from any user gesture: creates/resumes the context and starts pending music.
    // Safe to call repeatedly — keeps retrying until audio is actually running.
    unlock() {
      if (!ensure()) return;
      const el = silentLoop();
      if (el.paused) el.play().catch(() => {});
      if (ctx.state === 'suspended') ctx.resume();
      if (!unlocked && ctx.state !== 'closed') {
        // classic WebKit unlock: play one silent sample from inside the gesture
        try {
          const s = ctx.createBufferSource();
          s.buffer = ctx.createBuffer(1, 1, 22050);
          s.connect(ctx.destination);
          s.start(0);
          unlocked = true;
        } catch (e) { /* ignore */ }
      }
      if (want && !schedTimer && Store.musicOn()) startTrack(want);
    },

    music(name) {
      want = name || null;
      if (!ctx) return;
      if (track && track.name === name) return;
      stopMusic();
      if (name && Store.musicOn()) startTrack(name);
    },

    setMusic(on) {
      if (Store.p) { Store.p.settings.musicOn = on; Store.save(); }
      if (!ctx) return;
      applyVols();
      if (on) { if (want && !schedTimer) startTrack(want); }
      else stopMusic();
    },

    setSfx(on) {
      if (Store.p) { Store.p.settings.sfxOn = on; Store.save(); }
      applyVols();
    },

    applyVols,

    setHidden(hidden) {
      if (silentEl) {
        if (hidden) silentEl.pause();
        else if (unlocked) silentEl.play().catch(() => {});
      }
      if (!ctx) return;
      if (hidden) ctx.suspend(); else ctx.resume();
    },

    sfx(name) {
      if (!ctx || !Store.sfxOn()) return;
      const t = ctx.currentTime;
      switch (name) {
        case 'tap': tone(sfxBus, { f: 520, t, d: 0.05, v: 0.15 }); break;
        case 'move': tone(sfxBus, { type: 'triangle', f: 240, f2: 160, t, d: 0.07, v: 0.3 }); break;
        case 'capture':
          tone(sfxBus, { type: 'triangle', f: 200, f2: 120, t, d: 0.07, v: 0.32 });
          tone(sfxBus, { type: 'square', f: 130, f2: 90, t: t + 0.05, d: 0.09, v: 0.2 });
          break;
        case 'castle':
          tone(sfxBus, { type: 'triangle', f: 240, f2: 170, t, d: 0.06, v: 0.28 });
          tone(sfxBus, { type: 'triangle', f: 220, f2: 150, t: t + 0.09, d: 0.06, v: 0.28 });
          break;
        case 'check':
          tone(sfxBus, { f: 880, t, d: 0.07, v: 0.16 });
          tone(sfxBus, { f: 1100, t: t + 0.08, d: 0.1, v: 0.16 });
          break;
        case 'promote':
          [60, 64, 67, 72].forEach((n, i) =>
            tone(sfxBus, { type: 'triangle', f: midi(n + 12), t: t + i * 0.06, d: 0.12, v: 0.18 }));
          break;
        case 'correct':
          tone(sfxBus, { f: 660, t, d: 0.07, v: 0.18 });
          tone(sfxBus, { f: 880, t: t + 0.07, d: 0.07, v: 0.18 });
          tone(sfxBus, { f: 1320, t: t + 0.14, d: 0.1, v: 0.16 });
          break;
        case 'wrong': tone(sfxBus, { f: 200, f2: 130, t, d: 0.28, v: 0.2 }); break;
        case 'star': tone(sfxBus, { type: 'triangle', f: 700, f2: 1400, t, d: 0.14, v: 0.22 }); break;
        case 'tick': tone(sfxBus, { f: 1100, t, d: 0.04, v: 0.12 }); break;
        case 'win':
          [72, 76, 79, 84, 88].forEach((n, i) =>
            tone(sfxBus, { type: 'triangle', f: midi(n), t: t + i * 0.09, d: 0.22, v: 0.2 }));
          break;
        case 'lose':
          [64, 62, 59, 55].forEach((n, i) =>
            tone(sfxBus, { type: 'triangle', f: midi(n), t: t + i * 0.14, d: 0.2, v: 0.18 }));
          break;
        case 'draw':
          tone(sfxBus, { type: 'triangle', f: midi(67), t, d: 0.18, v: 0.18 });
          tone(sfxBus, { type: 'triangle', f: midi(67), t: t + 0.2, d: 0.22, v: 0.16 });
          break;
        case 'fanfare':
          [72, 76, 79, 84].forEach((n, i) =>
            tone(sfxBus, { type: 'square', f: midi(n), t: t + i * 0.11, d: 0.18, v: 0.15 }));
          break;
      }
    },
  };
})();

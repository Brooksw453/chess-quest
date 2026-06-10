/* Chess Quest — main-thread proxy for the bot worker.
   Request ids + a generation counter make stale replies (user resigned,
   left the screen) harmless. If workers are unavailable (file://), the
   engine scripts are loaded into the page and run inline as a fallback. */

(function () {
  let worker = null, workerFailed = false, started = false;
  let reqId = 0, gen = 0;
  const pending = {};   // id -> { resolve, msg, gen }

  function startWorker() {
    if (started) return;
    started = true;
    try {
      worker = new Worker('js/bot-worker.js');
      worker.onmessage = (e) => {
        const p = pending[e.data.id];
        if (!p) return;
        delete pending[e.data.id];
        p.resolve(p.gen === gen ? e.data : null);
      };
      worker.onerror = () => {
        worker = null;
        workerFailed = true;
        // replay anything in flight through the fallback
        const stuck = Object.keys(pending);
        stuck.forEach((id) => {
          const p = pending[id];
          delete pending[id];
          fallbackRun(p.msg).then((data) => p.resolve(p.gen === gen ? data : null));
        });
      };
    } catch (e) {
      worker = null;
      workerFailed = true;
    }
  }

  /* ---------- main-thread fallback (dev / file:// only) ---------- */
  let fallbackLoading = null;
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = rej;
      document.head.appendChild(s);
    });
  }
  function ensureFallback() {
    if (window.Search) return Promise.resolve();
    if (!fallbackLoading) {
      fallbackLoading = loadScript('js/engine/eval.js').then(() => loadScript('js/engine/search.js'));
    }
    return fallbackLoading;
  }
  function fallbackRun(msg) {
    return ensureFallback().then(() => new Promise((resolve) => {
      setTimeout(() => {
        try {
          const c = new Chess(msg.fen);
          if (msg.type === 'search') {
            const r = Search.botMove(c, BOTS[msg.level] || BOTS[1]);
            resolve(r ? { uci: r.uci, san: r.san, evalCp: r.evalCp, depth: r.depth } : { uci: null });
          } else {
            const r = Search.run(c, { depth: 3, timeMs: 1500, quiesce: true });
            resolve({ uci: r && r.best ? r.best.from + r.best.to + (r.best.promotion || '') : null });
          }
        } catch (e) { resolve({ uci: null }); }
      }, 30);
    })).catch(() => null);
  }

  function request(msg) {
    startWorker();
    if (!worker || workerFailed) {
      const myGen = gen;
      return fallbackRun(msg).then((data) => (myGen === gen ? data : null));
    }
    return new Promise((resolve) => {
      msg.id = ++reqId;
      pending[msg.id] = { resolve, msg, gen };
      worker.postMessage(msg);
    });
  }

  function bookMove(historyUci) {
    const prefix = historyUci.join(' ');
    const candidates = [];
    for (const line of BOOK) {
      if (!line.startsWith(prefix)) continue;
      const moves = line.split(' ');
      if (moves.length > historyUci.length) candidates.push(moves[historyUci.length]);
    }
    if (!candidates.length) return null;
    return candidates[(Math.random() * candidates.length) | 0];
  }

  window.Bot = {
    warmUp: startWorker,

    // -> Promise<{uci, san?, evalCp?, depth?} | null>  (null = cancelled)
    think(fen, level, historyUci) {
      const cfg = BOTS[level] || BOTS[1];
      const delay = new Promise((r) => setTimeout(r, 600 + Math.random() * 400));
      let result;
      if (cfg.book && historyUci && historyUci.length < 9 && Math.random() < 0.9) {
        const bm = bookMove(historyUci);
        if (bm) result = Promise.resolve({ uci: bm, book: true });
      }
      if (!result) result = request({ type: 'search', fen, level });
      return Promise.all([result, delay]).then(([r]) => r);
    },

    hint(fen) {
      return request({ type: 'hint', fen });
    },

    // forget all in-flight replies (resign, leave screen, new game)
    cancel() { gen++; },
  };
})();

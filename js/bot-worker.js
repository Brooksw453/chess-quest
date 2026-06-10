/* Chess Quest — bot Web Worker. Keeps the search off the UI thread.
   Paths resolve relative to this file (js/). */

importScripts('lib/chess.js', 'engine/eval.js', 'engine/search.js', 'data/bots.js');

self.onmessage = function (e) {
  const msg = e.data;
  try {
    if (msg.type === 'search') {
      const cfg = BOTS[msg.level] || BOTS[1];
      const c = new Chess(msg.fen);
      const r = Search.botMove(c, cfg);
      postMessage({ id: msg.id, uci: r ? r.uci : null, san: r ? r.san : null, evalCp: r ? r.evalCp : 0, depth: r ? r.depth : 0 });
    } else if (msg.type === 'hint') {
      const c = new Chess(msg.fen);
      const r = Search.run(c, { depth: 3, timeMs: 1500, quiesce: true });
      postMessage({ id: msg.id, uci: r && r.best ? r.best.from + r.best.to + (r.best.promotion || '') : null });
    }
  } catch (err) {
    postMessage({ id: msg.id, uci: null, error: String(err && err.message || err) });
  }
};

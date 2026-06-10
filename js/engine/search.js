/* Chess Quest — bot search (worker-side, no DOM).
   Iterative-deepening negamax with alpha-beta, MVV-LVA move ordering and an
   optional capture/promotion quiescence search. Time budgets keep weak phones
   safe: when the clock runs out we return the best move from the last fully
   completed depth. */

(function (g) {
  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
  const MATE = 100000;
  const TIMEUP = {};

  function run(c, cfg) {
    const deadline = Date.now() + (cfg.timeMs || 1000);
    let nodes = 0;

    function tick() {
      if ((++nodes & 511) === 0 && Date.now() > deadline) throw TIMEUP;
    }

    function order(moves, pv) {
      for (const m of moves) {
        let s = 0;
        if (m.captured) s = 10 * VAL[m.captured] - VAL[m.piece];
        if (m.promotion) s += 800 + VAL[m.promotion];
        if (pv && m.from === pv.from && m.to === pv.to && m.promotion === pv.promotion) s = 1e9;
        m._s = s;
      }
      moves.sort((a, b) => b._s - a._s);
      return moves;
    }

    function quiesce(alpha, beta, ply) {
      tick();
      const stand = Eval.evaluate(c);
      if (stand >= beta) return beta;
      if (stand > alpha) alpha = stand;
      const moves = order(c.moves({ verbose: true, nosan: true }).filter((m) => m.captured || m.promotion), null);
      for (const m of moves) {
        c.move(m);
        const score = -quiesce(-beta, -alpha, ply + 1);
        c.undo();
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }
      return alpha;
    }

    function negamax(depth, alpha, beta, ply) {
      tick();
      if (depth === 0) return cfg.quiesce ? quiesce(alpha, beta, ply) : Eval.evaluate(c);
      const moves = c.moves({ verbose: true, nosan: true });
      if (!moves.length) return c.in_check() ? -(MATE - ply) : 0;
      order(moves, null);
      let best = -Infinity;
      for (const m of moves) {
        c.move(m);
        const score = -negamax(depth - 1, -beta, -alpha, ply + 1);
        c.undo();
        if (score > best) best = score;
        if (score > alpha) alpha = score;
        if (alpha >= beta) break;
      }
      return best;
    }

    const rootMoves = c.moves({ verbose: true, nosan: true });
    if (!rootMoves.length) return null;
    if (rootMoves.length === 1) {
      return { best: rootMoves[0], bestScore: 0, scores: [{ m: rootMoves[0], s: 0 }], depth: 0, nodes };
    }

    let best = null, bestScore = -Infinity, lastScores = null, completedDepth = 0;
    try {
      for (let d = 1; d <= (cfg.depth || 2); d++) {
        order(rootMoves, best);
        let alpha = -Infinity;
        let dBest = null, dBestScore = -Infinity;
        const scores = [];
        for (const m of rootMoves) {
          c.move(m);
          const s = -negamax(d - 1, -Infinity, -alpha, 1);
          c.undo();
          scores.push({ m, s });
          if (s > dBestScore) { dBestScore = s; dBest = m; }
          if (s > alpha && !cfg.exactRoot) alpha = s;
        }
        best = dBest; bestScore = dBestScore; lastScores = scores; completedDepth = d;
        if (bestScore >= MATE - 100) break;   // mate found — no need to look deeper
      }
    } catch (e) {
      if (e !== TIMEUP) throw e;
    }

    if (!best) {
      // even depth 1 timed out (ancient phone) — take the best-ordered move
      best = rootMoves[0];
      lastScores = rootMoves.map((m) => ({ m, s: 0 }));
    }
    return { best, bestScore, scores: lastScores, depth: completedDepth, nodes };
  }

  /* Full bot move choice for a level config: search + root noise + blunders.
     Used by both the worker and the main-thread fallback. */
  function botMove(c, cfg) {
    const r = run(c, cfg);
    if (!r) return null;
    let chosen = r.best, score = r.bestScore;

    if (cfg.noise && r.scores && r.scores.length > 1) {
      let top = null;
      for (const e of r.scores) {
        const s = e.s + (Math.random() * 2 - 1) * cfg.noise;
        if (!top || s > top.noisy) top = { m: e.m, noisy: s, s: e.s };
      }
      chosen = top.m; score = top.s;
    }

    if (cfg.blunder && r.scores && r.scores.length > 1 && Math.random() < cfg.blunder) {
      const pool = cfg.blunderWindow >= 9999
        ? r.scores
        : r.scores.filter((e) => r.bestScore - e.s <= cfg.blunderWindow);
      if (pool.length) {
        const pick = pool[(Math.random() * pool.length) | 0];
        chosen = pick.m; score = pick.s;
      }
    }

    return {
      uci: chosen.from + chosen.to + (chosen.promotion || ''),
      san: chosen.san,
      evalCp: score,
      depth: r.depth,
    };
  }

  g.Search = { run, botMove, MATE };
})(typeof self !== 'undefined' ? self : window);

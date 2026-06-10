/* Chess Quest — position evaluation (worker-side, no DOM).
   Material + Michniewski piece-square tables + pawn structure + bishop pair.
   Returns centipawns from the side-to-move's perspective (negamax convention). */

(function (g) {
  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

  const PST = {
    p: [
      0, 0, 0, 0, 0, 0, 0, 0,
      50, 50, 50, 50, 50, 50, 50, 50,
      10, 10, 20, 30, 30, 20, 10, 10,
      5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0,
      5, -5, -10, 0, 0, -10, -5, 5,
      5, 10, 10, -20, -20, 10, 10, 5,
      0, 0, 0, 0, 0, 0, 0, 0,
    ],
    n: [
      -50, -40, -30, -30, -30, -30, -40, -50,
      -40, -20, 0, 0, 0, 0, -20, -40,
      -30, 0, 10, 15, 15, 10, 0, -30,
      -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30,
      -30, 5, 10, 15, 15, 10, 5, -30,
      -40, -20, 0, 5, 5, 0, -20, -40,
      -50, -40, -30, -30, -30, -30, -40, -50,
    ],
    b: [
      -20, -10, -10, -10, -10, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 10, 10, 5, 0, -10,
      -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10,
      -10, 10, 10, 10, 10, 10, 10, -10,
      -10, 5, 0, 0, 0, 0, 5, -10,
      -20, -10, -10, -10, -10, -10, -10, -20,
    ],
    r: [
      0, 0, 0, 0, 0, 0, 0, 0,
      5, 10, 10, 10, 10, 10, 10, 5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      0, 0, 0, 5, 5, 0, 0, 0,
    ],
    q: [
      -20, -10, -10, -5, -5, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 5, 5, 5, 0, -10,
      -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5,
      -10, 5, 5, 5, 5, 5, 0, -10,
      -10, 0, 5, 0, 0, 0, 0, -10,
      -20, -10, -10, -5, -5, -10, -10, -20,
    ],
    k: [
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20,
      -10, -20, -20, -20, -20, -20, -20, -10,
      20, 20, 0, 0, 0, 0, 20, 20,
      20, 30, 10, 0, 0, 10, 30, 20,
    ],
    kEnd: [
      -50, -40, -30, -20, -20, -30, -40, -50,
      -30, -20, -10, 0, 0, -10, -20, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -30, 0, 0, 0, 0, -30, -30,
      -50, -30, -30, -30, -30, -30, -50, -50,
    ],
  };

  // passed pawn bonus, indexed by rank from the pawn's own side (1..7)
  const PASSED = [0, 0, 10, 15, 25, 35, 50, 65];

  function evaluate(c) {
    const board = c.board();
    let score = 0;          // from White's perspective
    let wBishops = 0, bBishops = 0, npm = 0;
    const wCount = [0, 0, 0, 0, 0, 0, 0, 0], bCount = [0, 0, 0, 0, 0, 0, 0, 0];
    const bMaxRank = [0, 0, 0, 0, 0, 0, 0, 0];   // most advanced (toward rank 1) black pawn = highest rank number that blocks white
    const wMinRank = [9, 9, 9, 9, 9, 9, 9, 9];
    const wPawns = [], bPawns = [];

    for (let i = 0; i < 8; i++) {
      const row = board[i];
      for (let j = 0; j < 8; j++) {
        const p = row[j];
        if (!p) continue;
        const v = VAL[p.type];
        if (p.type !== 'p' && p.type !== 'k') npm += v;
        if (p.color === 'w') {
          score += v + (p.type === 'k' ? 0 : PST[p.type][i * 8 + j]);
          if (p.type === 'b') wBishops++;
          if (p.type === 'p') {
            const rank = 8 - i;
            wCount[j]++; wPawns.push([j, rank]);
            if (rank < wMinRank[j]) wMinRank[j] = rank;
          }
        } else {
          score -= v + (p.type === 'k' ? 0 : PST[p.type][(7 - i) * 8 + j]);
          if (p.type === 'b') bBishops++;
          if (p.type === 'p') {
            const rank = 8 - i;
            bCount[j]++; bPawns.push([j, rank]);
            if (rank > bMaxRank[j]) bMaxRank[j] = rank;
          }
        }
      }
    }

    const endgame = npm <= 2600;

    // king PST (needs the phase, so add separately)
    const kpst = endgame ? PST.kEnd : PST.k;
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        const p = board[i][j];
        if (!p || p.type !== 'k') continue;
        if (p.color === 'w') score += kpst[i * 8 + j];
        else score -= kpst[(7 - i) * 8 + j];
      }
    }

    if (wBishops >= 2) score += 30;
    if (bBishops >= 2) score -= 30;

    for (let f = 0; f < 8; f++) {
      if (wCount[f] > 1) score -= 12 * (wCount[f] - 1);
      if (bCount[f] > 1) score += 12 * (bCount[f] - 1);
      if (wCount[f] && !(f > 0 && wCount[f - 1]) && !(f < 7 && wCount[f + 1])) score -= 10 * wCount[f];
      if (bCount[f] && !(f > 0 && bCount[f - 1]) && !(f < 7 && bCount[f + 1])) score += 10 * bCount[f];
    }

    const mult = endgame ? 1.5 : 1;
    for (const [f, r] of wPawns) {
      let passed = true;
      for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++) {
        if (bMaxRank[ff] > r) { passed = false; break; }
      }
      if (passed) score += PASSED[r - 1] * mult;
    }
    for (const [f, r] of bPawns) {
      let passed = true;
      for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++) {
        if (wMinRank[ff] < r) { passed = false; break; }
      }
      if (passed) score -= PASSED[8 - r] * mult;
    }

    // tempo + negamax perspective
    const stm = c.turn() === 'w' ? score : -score;
    return stm + 10;
  }

  g.Eval = { evaluate, VAL };
})(typeof self !== 'undefined' ? self : window);

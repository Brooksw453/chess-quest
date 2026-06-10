/* Puzzle generator: plays engine-vs-engine games, harvests positions, and
   extracts machine-VERIFIED puzzles (exact mate-in-1/2, unique material wins).
   Hand-authored seed puzzles for line themes go through the same verifier.
   Usage: node tools/gen-puzzles.js   → writes js/data/puzzles.js */

global.self = global;
const fs = require('fs');
const path = require('path');
const { Chess } = require('../js/lib/chess.js');
require('../js/engine/eval.js');
require('../js/engine/search.js');

let seed = 555888222;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const uci = (m) => m.from + m.to + (m.promotion || '');
const apply = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });

const QUOTA = {
  mate1: 40, mate2: 30, backrank: 16, fork: 32, hanging: 28,
  pin: 22, skewer: 18, discovered: 18, defender: 12, promotion: 14,
};
const out = {};   // theme -> puzzles
Object.keys(QUOTA).forEach((t) => { out[t] = []; });
const seenFen = new Set();

// merge with a previous run so repeated passes only fill the gaps
try {
  require('../js/data/puzzles.js');
  (global.PUZZLES || []).forEach((z) => {
    if (!out[z.theme]) return;
    seenFen.add(z.fen.split(' ')[0] + ' ' + z.fen.split(' ')[1]);
    out[z.theme].push({ theme: z.theme, fen: z.fen, line: z.line, rating: z.rating });
  });
} catch (e) { /* first run */ }
const need = (t) => out[t].length < QUOTA[t];

function addPuzzle(theme, fen, line, rating) {
  if (!need(theme)) return false;
  const key = fen.split(' ')[0] + ' ' + fen.split(' ')[1];
  if (seenFen.has(key)) return false;
  seenFen.add(key);
  out[theme].push({ theme, fen, line, rating: Math.round(rating / 10) * 10 });
  return true;
}

function pieceCount(c) {
  return c.fen().split(' ')[0].replace(/[^prnbqkPRNBQK]/g, '').length;
}

/* squares attacked by the piece standing on `sq` (uses movegen with turn hack) */
function attacksFrom(fen, sq) {
  const parts = fen.split(' ');
  const c0 = new Chess(fen);
  const p = c0.get(sq);
  if (!p) return [];
  parts[1] = p.color;          // pretend it's that side's turn
  parts[3] = '-';
  let c;
  try { c = new Chess(parts.join(' ')); } catch (e) { return []; }
  // captures show attack squares even when occupied by enemies; for empty
  // squares normal moves suffice (sliders/knights/kings — pawns special-cased)
  const res = new Set();
  c.moves({ verbose: true, square: sq }).forEach((m) => {
    if (p.type === 'p' && m.from[0] === m.to[0]) return;   // pawn pushes don't attack
    res.add(m.to);
  });
  return [...res];
}

function defendersOf(c, sq) {
  // can the side-to-move recapture on sq? (call AFTER the capture was made)
  return c.moves({ verbose: true }).filter((m) => m.to === sq && m.captured).length;
}

/* ---------- exact mate finders ---------- */
function findMate1(c) {
  for (const m of c.moves({ verbose: true })) {
    c.move(m);
    const mate = c.in_checkmate();
    c.undo();
    if (mate) return m;
  }
  return null;
}

function findMate2(c) {
  const moves = c.moves({ verbose: true });
  if (moves.length > 38) return null;
  const cands = moves.filter((m) => {
    c.move(m);
    const chk = c.in_check();
    c.undo();
    return chk || m.captured;
  });
  for (const m1 of cands) {
    c.move(m1);
    if (c.in_checkmate() || c.in_stalemate()) { c.undo(); continue; }
    const replies = c.moves({ verbose: true });
    if (replies.length === 0 || replies.length > 14) { c.undo(); continue; }
    let allMated = true;
    let toughest = null, toughestMates = Infinity;
    for (const r of replies) {
      c.move(r);
      const m2 = findMate1(c);
      if (!m2) { allMated = false; c.undo(); break; }
      let mates = 0;
      for (const x of c.moves({ verbose: true })) {
        c.move(x);
        if (c.in_checkmate()) mates++;
        c.undo();
      }
      if (mates < toughestMates) { toughestMates = mates; toughest = { r, m2 }; }
      c.undo();
    }
    c.undo();
    if (allMated && toughest) return { m1, r: toughest.r, m2: toughest.m2 };
  }
  return null;
}

function isBackrank(c, mateMove) {
  // after mateMove was made: r/q on mated king's home rank, escape blocked by own pawns
  const p = c.get(mateMove.to);
  if (!p || (p.type !== 'r' && p.type !== 'q')) return false;
  const loser = c.turn();
  const rank = loser === 'b' ? '8' : '1';
  if (mateMove.to[1] !== rank) return false;
  const ksq = (() => {
    const b = c.board();
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const x = b[i][j];
      if (x && x.type === 'k' && x.color === loser) return 'abcdefgh'[j] + (8 - i);
    }
  })();
  if (!ksq || ksq[1] !== rank) return false;
  const ahead = loser === 'b' ? '7' : '2';
  let pawns = 0;
  for (const df of [-1, 0, 1]) {
    const f = 'abcdefgh'.indexOf(ksq[0]) + df;
    if (f < 0 || f > 7) continue;
    const q = c.get('abcdefgh'[f] + ahead);
    if (q && q.type === 'p' && q.color === loser) pawns++;
  }
  return pawns >= 2;
}

/* ---------- tactic classification ---------- */
const PVAL = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 9000 };

function classify(c, fenBefore, m) {
  if (m.promotion) return 'promotion';
  // (called AFTER m was made on c)
  const fenAfter = c.fen();
  if (m.captured) {
    if (defendersOf(c, m.to) === 0) return 'hanging';
  }
  const atk = attacksFrom(fenAfter, m.to);
  let targets = 0;
  for (const s of atk) {
    const p = c.get(s);
    if (p && p.color === c.turn() && PVAL[p.type] >= 300) targets++;
  }
  if (targets >= 2) return 'fork';
  // pin / skewer: slider newly attacking piece X with piece Y behind on same ray
  const mover = c.get(m.to);
  if (mover && 'rbq'.includes(mover.type)) {
    const dirs = mover.type === 'r' ? [[1,0],[-1,0],[0,1],[0,-1]]
      : mover.type === 'b' ? [[1,1],[1,-1],[-1,1],[-1,-1]]
      : [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    const f0 = 'abcdefgh'.indexOf(m.to[0]), r0 = +m.to[1];
    for (const [df, dr] of dirs) {
      let f = f0 + df, r = r0 + dr, first = null;
      while (f >= 0 && f <= 7 && r >= 1 && r <= 8) {
        const p = c.get('abcdefgh'[f] + r);
        if (p) {
          if (p.color !== c.turn()) break;   // own piece (we're called when it's opp's turn... colors: c.turn() is OPPONENT now)
          if (!first) { first = p; }
          else {
            if (PVAL[first.type] >= 500 && PVAL[first.type] > PVAL[p.type]) return 'skewer';
            if (PVAL[p.type] > PVAL[first.type]) return 'pin';
            break;
          }
        }
        f += df; r += dr;
      }
    }
  }
  return m.captured ? 'hanging' : null;
}

/* ---------- harvest one game ---------- */
function harvest() {
  const c = new Chess();
  for (let ply = 0; ply < 90 && !c.game_over(); ply++) {
    // analysis (skip opening, sample)
    if (ply >= 10 && pieceCount(c) >= 6) analyze(c);
    if (c.game_over()) break;
    const r = Search.run(c, { depth: 2, timeMs: 30, quiesce: true });
    if (!r || !r.best) break;
    let mv = r.best;
    if (rnd() < 0.22 && r.scores.length > 1) {
      const pool = r.scores.filter((e) => r.bestScore - e.s <= 420);
      mv = pool[(rnd() * pool.length) | 0].m;
    }
    c.move(mv);
  }
}

function analyze(c) {
  const fen = c.fen();
  // exact mates first
  const m1 = findMate1(c);
  if (m1) {
    if (pieceCount(c) < 7) return;
    c.move(m1);
    const br = isBackrank(c, m1);
    c.undo();
    if (br && need('backrank')) addPuzzle('backrank', fen, [uci(m1)], 560 + rnd() * 320);
    else if (need('mate1')) addPuzzle('mate1', fen, [uci(m1)], 450 + rnd() * 320);
    return;
  }
  if ((need('mate2')) && rnd() < 0.85) {
    const m2 = findMate2(c);
    if (m2) {
      addPuzzle('mate2', fen, [uci(m2.m1), uci(m2.r), uci(m2.m2)], 950 + rnd() * 420);
      return;
    }
  }
  // material tactics (sampled — searches are the expensive part)
  if (rnd() > 0.55) return;
  const e0 = Eval.evaluate(c);
  const r = Search.run(c, { depth: 3, timeMs: 260, quiesce: true, exactRoot: true });
  if (!r || !r.best || r.scores.length < 2) return;
  const sorted = r.scores.slice().sort((a, b) => b.s - a.s);
  const gain = r.bestScore - e0;
  const gap = sorted[0].s - sorted[1].s;
  if (r.bestScore >= Search.MATE - 200) return;
  if (gain < 260 || gap < 170) return;
  const m = r.best;
  c.move(m);
  const theme = classify(c, fen, m);
  c.undo();
  if (!theme || !need(theme)) return;
  const base = { hanging: 430, fork: 640, pin: 700, skewer: 720, promotion: 680, discovered: 850 }[theme] || 600;
  addPuzzle(theme, fen, [uci(m)], base + rnd() * 380 + Math.min(200, (gap - 200) / 4));
}

/* ---------- hand-authored seeds (verified below like everything else) ---------- */
const SEEDS = [
  { theme: 'pin', rating: 540, fen: '4k3/8/4q3/8/8/8/3K4/R7 w - - 0 1', line: ['a1e1'] },
  { theme: 'pin', rating: 580, fen: '2k5/8/2q5/8/8/8/4K3/R7 w - - 0 1', line: ['a1c1'] },
  { theme: 'pin', rating: 520, fen: '4k3/p7/2n5/8/8/8/8/4KB2 w - - 0 1', line: ['f1b5'] },
  { theme: 'pin', rating: 620, fen: '2k5/8/4n3/8/8/8/8/2K2B2 w - - 0 1', line: ['f1h3'] },
  { theme: 'pin', rating: 660, fen: 'r3k3/3n4/8/8/8/8/8/1Q2K3 w - - 0 1', line: ['b1b5'] },
  { theme: 'skewer', rating: 560, fen: 'qk6/8/8/8/8/8/8/1K5R w - - 0 1', line: ['h1h8'] },
  { theme: 'skewer', rating: 640, fen: '1r6/8/8/4k3/8/4B1P1/8/4K3 w - - 0 1', line: ['e3f4'] },
  { theme: 'skewer', rating: 660, fen: '6r1/8/8/3k4/8/1P6/4B3/4K3 w - - 0 1', line: ['e2c4'] },
  { theme: 'skewer', rating: 600, fen: '8/8/8/8/3k3r/8/Q7/4K3 w - - 0 1', line: ['a2a4'] },
  { theme: 'skewer', rating: 700, fen: 'q2k4/8/8/8/8/8/8/2K4R w - - 0 1', line: ['h1h8'] },
  { theme: 'discovered', rating: 820, fen: '4k3/8/8/1q6/4N3/8/8/4R1K1 w - - 0 1', line: ['e4d6', 'e8d7', 'd6b5'] },
  { theme: 'discovered', rating: 780, fen: '4k2r/8/2p5/8/3N4/8/1B6/4K3 w - - 0 1', line: ['d4c6'] },
  { theme: 'defender', rating: 760, fen: '3rk3/8/8/3n4/7B/8/8/3RK3 w - - 0 1', line: ['h4d8', 'e8d8', 'd1d5'] },
  { theme: 'defender', rating: 720, fen: '4k3/8/4b3/3n4/5P2/8/8/3R1K2 w - - 0 1', line: ['f4f5', 'e6f5', 'd1d5'] },
  { theme: 'promotion', rating: 420, fen: '4k3/2P5/8/8/8/8/8/4K3 w - - 0 1', line: ['c7c8q'] },
  { theme: 'promotion', rating: 600, fen: '3r4/2P1k3/8/8/8/8/8/4K3 w - - 0 1', line: ['c7d8q'] },
  { theme: 'fork', rating: 620, fen: '3k4/2q5/8/6N1/8/8/8/3K4 w - - 0 1', line: ['g5e6', 'd8d7', 'e6c7'] },
  { theme: 'fork', rating: 560, fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', line: ['d5c7', 'e8d8', 'c7a8'] },
];

/* ---------- verify a puzzle (legality; mates really mate) ---------- */
function verify(z) {
  let c;
  try { c = new Chess(z.fen); } catch (e) { return 'bad fen'; }
  if (z.line.length % 2 === 0) return 'even line';
  for (let i = 0; i < z.line.length; i++) {
    if (!apply(c, z.line[i])) return 'illegal ' + z.line[i];
  }
  if (['mate1', 'mate2', 'backrank'].includes(z.theme) && !c.in_checkmate()) return 'not mate';
  return null;
}

/* ---------- run ---------- */
console.log('Generating puzzles (this takes a few minutes)…');
const t0 = Date.now();
let games = 0;
while (games < 420 && Date.now() - t0 < 8 * 60 * 1000) {
  if (Object.keys(QUOTA).every((t) => !need(t))) break;
  harvest();
  games++;
  if (games % 20 === 0) {
    console.log('  game ' + games + ': ' +
      Object.keys(QUOTA).map((t) => t + ' ' + out[t].length + '/' + QUOTA[t]).join(', '));
  }
}

SEEDS.forEach((z) => {
  const key = z.fen.split(' ')[0] + ' ' + z.fen.split(' ')[1];
  if (seenFen.has(key)) return;
  const err = verify(z);
  if (err) { console.log('SEED DROPPED (' + err + '): ' + z.theme + ' ' + z.fen); return; }
  seenFen.add(key);
  out[z.theme].push(z);
});

const all = [];
Object.keys(QUOTA).forEach((t) => {
  out[t].sort((a, b) => a.rating - b.rating);
  out[t].forEach((z, i) => {
    z.id = t + '-' + String(i + 1).padStart(3, '0');
    const err = verify(z);
    if (err) { console.log('GEN DROPPED (' + err + '): ' + z.id); return; }
    all.push(z);
  });
});

const THEMES = `[
  { id: 'mate1', name: 'Mate in 1', emoji: '☠️', blurb: 'One move to end it all', goal: 'checkmate in ONE move!', lessonReq: null, lockText: 'Beat the Chapter 3 boss' },
  { id: 'backrank', name: 'Back-Rank', emoji: '🧱', blurb: 'Trapped by their own pawns', goal: 'deliver a back-rank mate!', lessonReq: 'backrank', lockText: 'Finish "Back-Rank Mates" (Ch 3)' },
  { id: 'hanging', name: 'Free Pieces', emoji: '🎁', blurb: 'Spot the undefended loot', goal: 'win material!', lessonReq: 'hanging', lockText: 'Finish "Hanging Pieces" (Ch 4)' },
  { id: 'fork', name: 'Forks', emoji: '🍴', blurb: 'Two targets, one attacker', goal: 'find the fork!', lessonReq: 'fork', lockText: 'Finish "The Fork" (Ch 4)' },
  { id: 'pin', name: 'Pins', emoji: '📌', blurb: 'Freeze and conquer', goal: 'use the pin to win!', lessonReq: 'pin', lockText: 'Finish "The Pin" (Ch 4)' },
  { id: 'skewer', name: 'Skewers', emoji: '🍢', blurb: 'Royalty steps aside', goal: 'find the skewer!', lessonReq: 'skewer', lockText: 'Finish "The Skewer" (Ch 4)' },
  { id: 'discovered', name: 'Discovered', emoji: '🎭', blurb: 'Unleash the hidden attacker', goal: 'find the discovered attack!', lessonReq: 'discovered', lockText: 'Finish "Discovered Attacks" (Ch 5)' },
  { id: 'defender', name: 'Remove the Guard', emoji: '🪓', blurb: 'Take out the bodyguard', goal: 'remove the defender!', lessonReq: 'remove-defender', lockText: 'Finish "Remove the Defender" (Ch 5)' },
  { id: 'mate2', name: 'Mate in 2', emoji: '⚡', blurb: 'Set up, then strike', goal: 'force checkmate in TWO!', lessonReq: 'mate-in-two', lockText: 'Finish "Mate in Two" (Ch 5)' },
  { id: 'promotion', name: 'Promotion', emoji: '👑', blurb: 'Pawns become queens', goal: 'promote with tactics!', lessonReq: 'promotion', lockText: 'Finish "Promotion" (Ch 2)' },
  { id: 'mixed', name: 'Mixed Bag', emoji: '🎲', blurb: 'Anything goes!', goal: 'find the best move!', lessonReq: null, lockText: 'Unlock 3 themes first' },
]`;

const body = all.map((z) =>
  '  { id: ' + JSON.stringify(z.id) + ', theme: ' + JSON.stringify(z.theme) +
  ', rating: ' + z.rating + ', fen: ' + JSON.stringify(z.fen) +
  ', line: [' + z.line.map((u) => JSON.stringify(u)).join(', ') + '] },').join('\n');

const file = '/* Chess Quest — tactical puzzles. AUTO-GENERATED by tools/gen-puzzles.js\n' +
  '   (engine-verified: every line is legal; mate themes end in checkmate). */\n\n' +
  '(typeof self !== \'undefined\' ? self : window).PUZZLE_THEMES = ' + THEMES + ';\n\n' +
  '(typeof self !== \'undefined\' ? self : window).PUZZLES = [\n' + body + '\n];\n';

fs.writeFileSync(path.join(__dirname, '../js/data/puzzles.js'), file);
console.log('\nWrote ' + all.length + ' puzzles in ' + Math.round((Date.now() - t0) / 1000) + 's (' + games + ' games):');
Object.keys(QUOTA).forEach((t) => console.log('  ' + t + ': ' + out[t].length));

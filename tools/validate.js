/* Node validator for curriculum + puzzles data.
   Usage: node tools/validate.js
   Checks every bestMove/sequence/playOut FEN and move line with chess.js,
   and every puzzle line (legality + mate themes actually mate). */

global.self = global;
const { Chess } = require('../js/lib/chess.js');
require('../js/data/curriculum.js');
let PUZZLES = [], PUZZLE_THEMES = [];
try {
  require('../js/data/puzzles.js');
  PUZZLES = global.PUZZLES || [];
  PUZZLE_THEMES = global.PUZZLE_THEMES || [];
} catch (e) { console.log('(puzzles.js not present yet — skipping puzzle checks)'); }

const errs = [];
const uciMove = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });
const SQ = /^[a-h][1-8]$/;

function checkRealFen(tag, fen) {
  let c;
  try { c = new Chess(fen); } catch (e) { errs.push(tag + ': invalid FEN ' + fen); return null; }
  if (c.fen().split(' ')[0] !== fen.split(' ')[0]) errs.push(tag + ': FEN normalized differently');
  return c;
}

function checkDrillFen(tag, fen) {
  const rows = fen.split(' ')[0].split('/');
  if (rows.length !== 8) { errs.push(tag + ': drill FEN needs 8 rows'); return; }
  rows.forEach((row) => {
    let n = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') n += +ch;
      else if (/[prnbqkPRNBQK]/.test(ch)) n++;
      else { errs.push(tag + ': bad char in drill FEN: ' + ch); return; }
    }
    if (n !== 8) errs.push(tag + ': drill FEN row width ' + n + ' (' + row + ')');
  });
}

global.CURRICULUM.forEach((ch, ci) => {
  if (!ch.boss) errs.push('ch' + (ci + 1) + ': missing boss');
  ch.lessons.concat(ch.boss ? [ch.boss] : []).forEach((l) => {
    if (l.ch !== ci + 1) errs.push(l.id + ': ch field says ' + l.ch + ' but lives in chapter ' + (ci + 1));
    l.steps.forEach((s, i) => {
      const tag = l.id + ' step' + (i + 1) + ' [' + s.type + ']';
      try {
        switch (s.type) {
          case 'bestMove': {
            if (!s.moves || !s.moves.length) { errs.push(tag + ': no answer moves'); break; }
            s.moves.forEach((u) => {
              const c = checkRealFen(tag, s.fen);
              if (!c) return;
              const mv = uciMove(c, u);
              if (!mv) { errs.push(tag + ': illegal answer ' + u); return; }
              if (s.mate && !c.in_checkmate()) errs.push(tag + ': ' + u + ' is not checkmate');
              if (s.anyCheck && !c.in_check()) errs.push(tag + ': ' + u + ' is not check');
            });
            break;
          }
          case 'sequence': {
            const c = checkRealFen(tag, s.fen);
            if (!c) break;
            s.line.forEach((u, j) => {
              if (!uciMove(c, u)) errs.push(tag + ': illegal line move #' + (j + 1) + ' (' + u + ') at ' + c.fen());
            });
            break;
          }
          case 'playOut': {
            const c = checkRealFen(tag, s.fen);
            if (c && c.game_over()) errs.push(tag + ': position is already game over');
            if (c && s.color && c.turn() !== s.color && !s.botFirst) {
              // fine — bot moves first; just informational
            }
            break;
          }
          case 'quiz': {
            if (s.choices.filter((x) => x.ok).length !== 1) errs.push(tag + ': needs exactly one ok choice');
            break;
          }
          case 'moveTargets':
          case 'captureAll': {
            checkDrillFen(tag, s.fen);
            (s.targets || []).forEach((t) => { if (!SQ.test(t)) errs.push(tag + ': bad target ' + t); });
            break;
          }
          case 'tapSquare': {
            if (!s.targets || !s.targets.length) errs.push(tag + ': no targets');
            (s.targets || []).forEach((t) => { if (!SQ.test(t)) errs.push(tag + ': bad target ' + t); });
            break;
          }
          case 'intro': break;
          default: errs.push(tag + ': unknown step type');
        }
        (s.arrows || []).forEach((a) => {
          if (!SQ.test(a[0]) || !SQ.test(a[1])) errs.push(tag + ': bad arrow ' + a.join('-'));
        });
        (s.marks || []).forEach((m) => { if (!SQ.test(m)) errs.push(tag + ': bad mark ' + m); });
      } catch (e) { errs.push(tag + ': EXCEPTION ' + e.message); }
    });
  });
});

/* ---------- puzzles ---------- */
const ids = new Set();
PUZZLES.forEach((z) => {
  const tag = 'puzzle ' + z.id;
  if (ids.has(z.id)) errs.push(tag + ': duplicate id');
  ids.add(z.id);
  if (!PUZZLE_THEMES.some((t) => t.id === z.theme)) errs.push(tag + ': unknown theme ' + z.theme);
  if (!(z.rating >= 100 && z.rating <= 2500)) errs.push(tag + ': bad rating');
  const c = checkRealFen(tag, z.fen);
  if (!c) return;
  if (z.line.length % 2 === 0) errs.push(tag + ': line must end on a solver move');
  for (let i = 0; i < z.line.length; i++) {
    if (!uciMove(c, z.line[i])) { errs.push(tag + ': illegal move #' + (i + 1) + ' (' + z.line[i] + ')'); return; }
  }
  if (['mate1', 'mate2', 'backrank'].includes(z.theme) && !c.in_checkmate()) {
    errs.push(tag + ': mate-themed puzzle does not end in checkmate');
  }
});

const lessons = global.CURRICULUM.reduce((a, c) => a + c.lessons.length, 0);
console.log('Chapters: ' + global.CURRICULUM.length + '  Lessons: ' + lessons + '  Puzzles: ' + PUZZLES.length);
console.log(errs.length ? errs.length + ' ERRORS:\n' + errs.join('\n') : '✅ all clean');
process.exit(errs.length ? 1 : 0);

/* Chess Quest — bot personas and strength knobs (pure data, easy to tune).
   Loaded on the main thread AND inside the bot worker, hence `self`. */

(function (g) {
  // index by level 1..6
  g.BOTS = [null,
    {
      level: 1, name: 'Penny the Pawn', face: '🐣', elo: 400,
      blurb: 'Just learned the rules and loves grabbing things.',
      depth: 1, quiesce: false, timeMs: 300, noise: 150, blunder: 0.30, blunderWindow: 9999, book: false,
    },
    {
      level: 2, name: 'Nibbles the Knight', face: '🐴', elo: 650,
      blurb: 'Hops first, thinks later.',
      depth: 2, quiesce: false, timeMs: 500, noise: 90, blunder: 0.18, blunderWindow: 300, book: false,
    },
    {
      level: 3, name: 'Bella the Bishop', face: '🦜', elo: 850,
      blurb: 'Sneaky on the diagonals, forgets her king.',
      depth: 2, quiesce: true, timeMs: 800, noise: 60, blunder: 0.10, blunderWindow: 200, book: true,
    },
    {
      level: 4, name: 'Rocco the Rook', face: '🦏', elo: 1100,
      blurb: 'A solid wall. Slow, but he punishes mistakes.',
      depth: 3, quiesce: true, timeMs: 1200, noise: 35, blunder: 0.05, blunderWindow: 120, book: true,
    },
    {
      level: 5, name: 'Quinn the Queen', face: '🦅', elo: 1400,
      blurb: 'A sharp tactician. Hang a piece and she will take it.',
      depth: 4, quiesce: true, timeMs: 1800, noise: 15, blunder: 0.02, blunderWindow: 80, book: true,
    },
    {
      level: 6, name: 'King Maximus', face: '🦁', elo: 1700,
      blurb: 'The final boss. Calm, patient, ruthless.',
      depth: 5, quiesce: true, timeMs: 2500, noise: 0, blunder: 0, blunderWindow: 0, book: true,
    },
  ];

  // micro opening book — UCI move sequences from the start position;
  // bots with book:true follow a matching line for the first few plies.
  g.BOOK = [
    'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6',
    'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6',
    'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4',
    'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6',
    'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4',
    'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6',
    'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6',
    'd2d4 d7d5 g1f3 g8f6 c1f4 e7e6',
    'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4',
    'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7',
    'c2c4 e7e5 b1c3 g8f6 g1f3 b8c6',
    'g1f3 d7d5 g2g3 g8f6 f1g2 e7e6',
  ];
})(typeof self !== 'undefined' ? self : window);

/* Chess Quest — thin wrapper around chess.js so the rest of the app
   never touches its API directly. One game instance per mode. */

(function () {
  const FILES = 'abcdefgh';

  window.Rules = {
    START_FEN: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',

    newGame(fen) {
      const c = fen ? new Chess(fen) : new Chess();

      return {
        raw: c,
        fen: () => c.fen(),
        turn: () => c.turn(),
        get: (sq) => c.get(sq),
        inCheck: () => c.in_check(),
        history: () => c.history(),
        historyVerbose: () => c.history({ verbose: true }),

        // { from: ['e4','e5',...], ... } for the side to move
        dests() {
          const map = {};
          c.moves({ verbose: true }).forEach((v) => {
            (map[v.from] = map[v.from] || []).push(v.to);
          });
          return map;
        },

        isPromotion(from, to) {
          const p = c.get(from);
          return !!p && p.type === 'p' && (to[1] === '8' || to[1] === '1');
        },

        // returns the verbose move object, or null if illegal
        move(from, to, promo) {
          try { return c.move({ from, to, promotion: promo || 'q' }); }
          catch (e) { return null; }
        },
        moveSan(san) {
          try { return c.move(san); } catch (e) { return null; }
        },
        moveUci(uci) {
          return this.move(uci.slice(0, 2), uci.slice(2, 4), uci[4] || undefined);
        },
        undo: () => c.undo(),

        kingSquare(color) {
          const b = c.board();
          for (let i = 0; i < 8; i++) {
            for (let j = 0; j < 8; j++) {
              const p = b[i][j];
              if (p && p.type === 'k' && p.color === color) return FILES[j] + (8 - i);
            }
          }
          return null;
        },

        status() {
          const turn = c.turn(), check = c.in_check();
          if (c.in_checkmate()) {
            return { over: true, result: turn === 'w' ? '0-1' : '1-0', reason: 'checkmate', check, turn };
          }
          if (c.in_stalemate()) return { over: true, result: '½-½', reason: 'stalemate', check, turn };
          if (c.insufficient_material()) return { over: true, result: '½-½', reason: 'material', check, turn };
          if (c.in_threefold_repetition()) return { over: true, result: '½-½', reason: 'threefold', check, turn };
          if (parseInt(c.fen().split(' ')[4], 10) >= 100) {
            return { over: true, result: '½-½', reason: 'fifty', check, turn };
          }
          return { over: false, check, turn };
        },
      };
    },
  };
})();

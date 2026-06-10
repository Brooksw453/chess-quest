/* Chess Quest — reusable interactive chessboard component.
   Tap-to-move and drag-and-drop, legal move dots, highlights, smooth
   animation, flip, lesson markers/arrows/stars, promotion picker.
   All square↔pixel math goes through visXY() so flipping can never
   desync rendering from hit-testing. */

(function () {
  const FILES = 'abcdefgh';

  function parseFen(fen) {
    const pos = {};
    const rows = fen.split(' ')[0].split('/');
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') { f += +ch; continue; }
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        pos[FILES[f] + (8 - r)] = { type: ch.toLowerCase(), color };
        f++;
      }
    }
    return pos;
  }

  function create(containerEl, opts) {
    opts = opts || {};
    let orientation = opts.orientation || 'w';
    let interactive = opts.interactive !== false;
    let locked = false;
    let pos = {};
    let dests = {};
    let selected = null;
    let pieceEls = {};
    let lastHl = [], checkHl = null, markHl = [];
    let promoResolve = null;

    const el = document.createElement('div');
    el.className = 'board';
    containerEl.innerHTML = '';
    containerEl.appendChild(el);

    // squares
    const sqEls = {};
    for (let f = 0; f < 8; f++) {
      for (let r = 1; r <= 8; r++) {
        const sq = FILES[f] + r;
        const d = document.createElement('div');
        d.className = 'sq ' + ((f + r) % 2 === 1 ? 'dark' : 'light');
        d.dataset.sq = sq;
        el.appendChild(d);
        sqEls[sq] = d;
      }
    }

    // arrow overlay
    const arrowSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arrowSvg.setAttribute('class', 'arrows');
    arrowSvg.setAttribute('viewBox', '0 0 8 8');
    el.appendChild(arrowSvg);

    /* visual col/row (0..7 from top-left) for a square, honoring orientation */
    function visXY(sq) {
      const f = FILES.indexOf(sq[0]);
      const r = +sq[1];
      return orientation === 'w'
        ? { x: f, y: 8 - r }
        : { x: 7 - f, y: r - 1 };
    }

    function sqFromPoint(clientX, clientY) {
      const rect = el.getBoundingClientRect();
      const x = Math.floor((clientX - rect.left) / rect.width * 8);
      const y = Math.floor((clientY - rect.top) / rect.height * 8);
      if (x < 0 || x > 7 || y < 0 || y > 7) return null;
      return orientation === 'w'
        ? FILES[x] + (8 - y)
        : FILES[7 - x] + (y + 1);
    }

    function layoutSquares() {
      for (const sq in sqEls) {
        const v = visXY(sq);
        sqEls[sq].style.left = v.x * 12.5 + '%';
        sqEls[sq].style.top = v.y * 12.5 + '%';
      }
      renderCoords();
    }

    function renderCoords() {
      el.querySelectorAll('.coord').forEach((c) => c.remove());
      const show = opts.coords !== false &&
        (!window.Store || !Store.p || Store.p.settings.showCoords);
      if (!show) return;
      for (let i = 0; i < 8; i++) {
        // rank numbers down the visual left edge, file letters along the bottom
        const rankSq = orientation === 'w' ? 'a' + (8 - i) : 'h' + (i + 1);
        const fileSq = (orientation === 'w' ? FILES[i] + '1' : FILES[7 - i] + '8');
        const rc = document.createElement('span');
        rc.className = 'coord rank';
        rc.textContent = rankSq[1];
        sqEls[rankSq].appendChild(rc);
        const fc = document.createElement('span');
        fc.className = 'coord file';
        fc.textContent = fileSq[0];
        sqEls[fileSq].appendChild(fc);
      }
    }

    function setXY(pieceEl, sq) {
      const v = visXY(sq);
      pieceEl.style.transform = 'translate(' + v.x * 100 + '%, ' + v.y * 100 + '%)';
    }

    function makePiece(sq, p) {
      const d = document.createElement('div');
      d.className = 'piece';
      d.innerHTML = Pieces.html(p.type, p.color);
      setXY(d, sq);
      el.appendChild(d);
      return d;
    }

    function applyTheme() {
      const s = (window.Store && Store.p) ? Store.p.settings : null;
      const bt = (opts.boardTheme || (s && s.boardTheme)) || 'classic';
      const pt = (opts.pieceTheme || (s && s.pieceTheme)) || 'quest';
      el.className = 'board bt-' + bt + ' pt-' + pt;
    }

    function setPosition(fen, o) {
      o = o || {};
      const next = parseFen(fen);
      const animate = !!o.animate;

      const removed = [], added = [];
      for (const sq in pos) {
        if (!next[sq] || next[sq].type !== pos[sq].type || next[sq].color !== pos[sq].color) {
          removed.push(sq);
        }
      }
      for (const sq in next) {
        if (!pos[sq] || pos[sq].type !== next[sq].type || pos[sq].color !== next[sq].color) {
          added.push(sq);
        }
      }

      const movedFrom = {};
      if (animate) {
        // pair disappearing pieces with appearing identical pieces → slide
        added.forEach((to) => {
          const i = removed.findIndex((from) =>
            pos[from].type === next[to].type && pos[from].color === next[to].color);
          if (i !== -1) { movedFrom[to] = removed[i]; removed.splice(i, 1); }
        });
      }

      removed.forEach((sq) => {
        const pe = pieceEls[sq];
        if (!pe) return;
        delete pieceEls[sq];
        if (animate) {
          pe.classList.add('fade');
          setTimeout(() => pe.remove(), 180);
        } else pe.remove();
      });

      added.forEach((to) => {
        const from = movedFrom[to];
        if (from && pieceEls[from]) {
          const pe = pieceEls[from];
          delete pieceEls[from];
          // promotion changes the glyph
          if (pos[from].type !== next[to].type) pe.innerHTML = Pieces.html(next[to].type, next[to].color);
          pe.classList.add('anim');
          requestAnimationFrame(() => setXY(pe, to));
          setTimeout(() => pe.classList.remove('anim'), 220);
          pieceEls[to] = pe;
        } else {
          if (pieceEls[to]) pieceEls[to].remove();
          pieceEls[to] = makePiece(to, next[to]);
        }
      });

      pos = next;
      clearSelection();
    }

    /* ---------- highlights ---------- */
    function clearClass(list, cls) {
      list.forEach((sq) => sqEls[sq] && sqEls[sq].classList.remove(cls));
    }

    function highlight(h) {
      clearClass(lastHl, 'hl-last');
      lastHl = (h && h.lastMove) ? h.lastMove.slice() : [];
      lastHl.forEach((sq) => sqEls[sq] && sqEls[sq].classList.add('hl-last'));
      if (checkHl) { sqEls[checkHl].classList.remove('hl-check'); checkHl = null; }
      if (h && h.check) { checkHl = h.check; sqEls[checkHl].classList.add('hl-check'); }
    }

    function mark(squares, kind) {
      clearMarks();
      markHl = (squares || []).map((sq) => ({ sq, cls: kind === 'bad' ? 'hl-bad' : 'hl-mark' }));
      markHl.forEach((m) => sqEls[m.sq].classList.add(m.cls));
    }
    function clearMarks() {
      markHl.forEach((m) => sqEls[m.sq].classList.remove(m.cls));
      markHl = [];
    }

    function setStars(squares) {
      el.querySelectorAll('.star').forEach((s) => s.remove());
      (squares || []).forEach((sq) => {
        const s = document.createElement('span');
        s.className = 'star';
        s.textContent = '⭐';
        sqEls[sq].appendChild(s);
      });
    }

    function showDots(squares) {
      el.querySelectorAll('.dot').forEach((d) => d.remove());
      (squares || []).forEach((sq) => {
        const d = document.createElement('span');
        d.className = 'dot' + (pos[sq] ? ' cap' : '');
        sqEls[sq].appendChild(d);
      });
    }

    function select(sq) {
      clearSelection();
      if (!sq) return;
      selected = sq;
      sqEls[sq].classList.add('hl-sel');
      showDots(dests[sq] || []);
      if (opts.onSelect) opts.onSelect(sq);
    }

    function clearSelection() {
      if (selected && sqEls[selected]) sqEls[selected].classList.remove('hl-sel');
      selected = null;
      showDots([]);
    }

    /* ---------- arrows ---------- */
    function arrow(from, to, color) {
      const a = visXY(from), b = visXY(to);
      const x1 = a.x + 0.5, y1 = a.y + 0.5, x2 = b.x + 0.5, y2 = b.y + 0.5;
      const dx = x2 - x1, dy = y2 - y1;
      const len = Math.sqrt(dx * dx + dy * dy);
      const ux = dx / len, uy = dy / len;
      const headLen = 0.42, headW = 0.30, shaft = 0.16;
      const ex = x2 - ux * headLen, ey = y2 - uy * headLen;
      const ns = 'http://www.w3.org/2000/svg';
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('opacity', '0.85');
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', x1 + ux * 0.3); line.setAttribute('y1', y1 + uy * 0.3);
      line.setAttribute('x2', ex); line.setAttribute('y2', ey);
      line.setAttribute('stroke', color || '#3ed98b');
      line.setAttribute('stroke-width', shaft);
      line.setAttribute('stroke-linecap', 'round');
      const head = document.createElementNS(ns, 'polygon');
      head.setAttribute('points',
        x2 + ',' + y2 + ' ' +
        (ex - uy * headW) + ',' + (ey + ux * headW) + ' ' +
        (ex + uy * headW) + ',' + (ey - ux * headW));
      head.setAttribute('fill', color || '#3ed98b');
      g.appendChild(line); g.appendChild(head);
      arrowSvg.appendChild(g);
    }
    function clearArrows() { arrowSvg.innerHTML = ''; }

    /* ---------- promotion ---------- */
    function askPromotion(color) {
      return new Promise((resolve) => {
        promoResolve = resolve;
        const ov = document.createElement('div');
        ov.className = 'promo-overlay';
        ['q', 'r', 'b', 'n'].forEach((t) => {
          const b = document.createElement('button');
          b.innerHTML = '<svg viewBox="0 0 45 45" class="pc-' + color + '"><use href="#cq-' + t + '"/></svg>';
          b.addEventListener('pointerdown', (e) => e.stopPropagation());
          b.onclick = (e) => {
            e.stopPropagation();
            ov.remove();
            promoResolve = null;
            resolve(t);
          };
          ov.appendChild(b);
        });
        ov.addEventListener('pointerdown', (e) => e.stopPropagation());
        el.appendChild(ov);
      });
    }

    /* ---------- input ---------- */
    let dragPid = null, dragFrom = null, dragEl = null, dragMoved = false;
    let startX = 0, startY = 0;

    function dragTo(clientX, clientY) {
      const rect = el.getBoundingClientRect();
      const px = (clientX - rect.left) / rect.width * 800 - 50;   // % of piece size
      const py = (clientY - rect.top) / rect.height * 800 - 50;
      dragEl.style.transform = 'translate(' + px + '%, ' + py + '%) scale(1.15)';
    }

    function endDrag(snapSq) {
      if (dragEl) {
        dragEl.classList.remove('drag');
        setXY(dragEl, snapSq);
      }
      dragPid = null; dragFrom = null; dragEl = null; dragMoved = false;
    }

    el.addEventListener('pointerdown', (e) => {
      if (!interactive || locked || dragPid !== null) return;
      const sq = sqFromPoint(e.clientX, e.clientY);
      if (!sq) return;

      // tap on a legal destination of the selected piece → move
      if (selected && (dests[selected] || []).includes(sq) && sq !== selected) {
        const from = selected;
        clearSelection();
        commitMove(from, sq);
        return;
      }

      if (pos[sq] && dests[sq] && dests[sq].length) {
        // select + maybe start dragging
        select(sq);
        dragPid = e.pointerId;
        dragFrom = sq;
        dragEl = pieceEls[sq];
        dragMoved = false;
        startX = e.clientX; startY = e.clientY;
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      } else if (selected) {
        clearSelection();
      } else if (opts.onTap) {
        opts.onTap(sq);
      }
    });

    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== dragPid || !dragEl) return;
      if (!dragMoved) {
        const dx = e.clientX - startX, dy = e.clientY - startY;
        if (dx * dx + dy * dy < 36) return;   // <6px: still a tap
        dragMoved = true;
        dragEl.classList.add('drag');
      }
      dragTo(e.clientX, e.clientY);
    });

    el.addEventListener('pointerup', (e) => {
      if (e.pointerId !== dragPid || !dragFrom) return;
      const from = dragFrom;
      if (!dragMoved) {
        // simple tap on own piece: stay selected
        endDrag(from);
        return;
      }
      const to = sqFromPoint(e.clientX, e.clientY);
      if (to && to !== from && (dests[from] || []).includes(to)) {
        const pe = dragEl;
        dragEl = null;            // keep the piece where we drop it
        pe.classList.remove('drag');
        setXY(pe, to);
        endDrag(from);
        clearSelection();
        commitMove(from, to);
      } else {
        endDrag(from);
        if (to === from) return;  // tapped in place — keep selection
        clearSelection();
      }
    });

    el.addEventListener('pointercancel', () => {
      if (dragFrom) { endDrag(dragFrom); clearSelection(); }
    });

    function commitMove(from, to) {
      if (opts.onMove) opts.onMove(from, to);
    }

    /* ---------- public API ---------- */
    const api = {
      el,
      setPosition,
      setDests(map) { dests = map || {}; clearSelection(); },
      getDests() { return dests; },
      select,
      clearSelection,
      highlight,
      mark,
      clearMarks,
      setStars,
      arrow,
      clearArrows,
      askPromotion,
      applyTheme,
      piece(sq) { return pos[sq] || null; },
      lock() { locked = true; clearSelection(); },
      unlock() { locked = false; },
      setInteractive(v) { interactive = v; if (!v) clearSelection(); },
      flip() { this.setOrientation(orientation === 'w' ? 'b' : 'w'); },
      orientation() { return orientation; },
      setOrientation(o) {
        if (o === orientation) return;
        orientation = o;
        layoutSquares();
        for (const sq in pieceEls) setXY(pieceEls[sq], sq);
      },
      shake() {
        el.classList.remove('shake');
        void el.offsetWidth;
        el.classList.add('shake');
      },
      destroy() {
        containerEl.innerHTML = '';
      },
    };

    applyTheme();
    layoutSquares();
    if (opts.fen) setPosition(opts.fen);
    return api;
  }

  window.Board = { create };
})();

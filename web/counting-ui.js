// ════════════════════════════════════════════════════════
//  COUNTING PAGES — interactive renderers for the "Tập đếm" worksheets:
//  count (choose / write / scene), match, fill (missing numbers) and odd (no pair).
//  Each exercise is one page; the page is done when every part on it is answered.
//  Uses the lesson player's helpers (el, setPrompt, shake, speakVi, playDing, showPraise).
// ════════════════════════════════════════════════════════

// Deterministic layout randomness per page, so a scene looks the same every time it opens.
function seededRandom(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

// Places `items` (emoji strings) over a box without overlaps: a jittered grid, shuffled.
function scatter(box, items, rand, size) {
  const n = items.length;
  const cols = Math.ceil(Math.sqrt(n * 1.5)), rows = Math.ceil(n / cols);
  const cells = Array.from({ length: cols * rows }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  return items.map((emoji, i) => {
    const c = cells[i], cx = c % cols, cy = Math.floor(c / cols);
    const node = el('span', 'cnt-thing', emoji);
    node.style.left = ((cx + 0.2 + rand() * 0.6) / cols * 100) + '%';
    node.style.top = ((cy + 0.2 + rand() * 0.6) / rows * 100) + '%';
    node.style.fontSize = size + 'px';
    node.style.transform = `translate(-50%, -50%) rotate(${Math.round((rand() - 0.5) * 24)}deg)`;
    box.append(node);
    return node;
  });
}

// Emoji size so n pictures fit a cell.
const thingSize = n => (n <= 3 ? 84 : n <= 6 ? 66 : n <= 10 ? 52 : 42);

// Runs `onPageDone` once every part of the page is answered.
function pageTracker(total) {
  let left = total;
  return () => {
    if (--left > 0) return;
    lp.group.classList.add('locked');
    playDing();
    setTimeout(() => showPraise(nextExercise), 500);
  };
}

function numberGroup(g) {
  const things = el('div', 'cnt-things');
  for (let i = 0; i < g.n; i++) {
    const t = el('span', 'cnt-thing', g.emoji);
    t.style.fontSize = thingSize(g.n) + 'px';
    things.append(t);
  }
  return things;
}

// ── count ───────────────────────────────────────────────
function renderCount(ex, body) {
  const group = lp.group = el('div', 'lp-group');
  body.append(group);
  setPrompt(group, ex.layout === 'scene' ? 'Đếm từng loại hình trong tranh'
    : ex.ask === 'write' ? 'Đếm rồi điền số vào ô' : 'Đếm rồi chọn số đúng');
  const done = pageTracker(ex.groups.length);

  if (ex.layout === 'scene') {
    const scene = el('div', 'cnt-scene');
    const items = ex.groups.flatMap(g => Array(g.n).fill(g.emoji));
    const rand = seededRandom(JSON.stringify(ex));
    for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; }
    scatter(scene, items, rand, 54);
    const rows = el('div', 'cnt-scene-rows');
    ex.groups.forEach(g => {
      const row = el('div', 'cnt-scene-row');
      row.append(el('span', 'cnt-scene-key', g.emoji), choiceRow(g, done));
      rows.append(row);
    });
    group.append(scene, rows);
    return;
  }

  const grid = el('div', 'cnt-grid' + (ex.groups.length > 2 ? ' two' : ''));
  ex.groups.forEach(g => {
    const cell = el('div', 'cnt-cell');
    cell.append(numberGroup(g), ex.ask === 'write' ? writeBox(g, done, cell) : choiceRow(g, done));
    grid.append(cell);
  });
  group.append(grid);
}

function choiceRow(g, done) {
  const row = el('div', 'cnt-choices');
  g.choices.forEach(n => {
    const b = el('button', 'cnt-choice', String(n));
    b.onclick = () => {
      if (n !== g.n) { shake(b); b.classList.add('wrong'); speakVi(LessonEngine.PHRASES.retry); return; }
      b.classList.add('correct');
      row.querySelectorAll('button').forEach(x => { x.disabled = true; });
      speakVi(String(n));
      done();
    };
    row.append(b);
  });
  return row;
}

// A box the child fills from a number pad (writing by hand would need digit recognition).
function writeBox(g, done, cell) {
  const box = el('button', 'cnt-box', '?');
  box.onclick = () => openPad(cell, n => {
    if (n !== g.n) { shake(box); speakVi(LessonEngine.PHRASES.retry); return false; }
    box.textContent = String(n);
    box.classList.add('correct');
    box.disabled = true;
    speakVi(String(n));
    done();
    return true;
  });
  return box;
}

// A pop-up pad of number keys 0–12 (or the given keys, e.g. > < =) under `anchor`.
function openPad(anchor, onPick, keys) {
  document.querySelectorAll('.cnt-pad').forEach(p => p.remove());
  const pad = el('div', 'cnt-pad' + (keys ? ' keys' : ''));
  (keys || Array.from({ length: 13 }, (_, n) => n)).forEach(k => {
    const b = el('button', 'cnt-pad-key', String(k));
    b.onclick = e => { e.stopPropagation(); if (onPick(k)) pad.remove(); else shake(b); };
    pad.append(b);
  });
  const close = el('button', 'cnt-pad-key close', '✕');
  close.onclick = e => { e.stopPropagation(); pad.remove(); };
  pad.append(close);
  anchor.append(pad);
}

// ── match ───────────────────────────────────────────────
function renderMatch(ex, body) {
  const group = lp.group = el('div', 'lp-group');
  body.append(group);
  setPrompt(group, 'Đếm rồi nối với số đúng');
  const wrap = el('div', 'cnt-match');
  const left = el('div', 'cnt-match-col'), right = el('div', 'cnt-match-col nums');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('cnt-lines');
  const temp = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  temp.classList.add('temp');
  svg.append(temp);
  wrap.append(left, svg, right);
  group.append(wrap);
  const done = pageTracker(ex.groups.length);
  const pairs = []; // [groupNode, numberNode]

  ex.groups.forEach(g => {
    const node = el('div', 'cnt-match-item');
    node.append(numberGroup(g));
    node.dataset.n = g.n;
    left.append(node);
  });
  ex.numbers.forEach(n => {
    const node = el('div', 'cnt-match-num', String(n));
    node.dataset.n = n;
    right.append(node);
  });

  const dot = (node, side) => {
    const r = node.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    return [side === 'left' ? r.right - w.left : r.left - w.left, r.top + r.height / 2 - w.top];
  };
  const setLine = (line, a, b) => {
    line.setAttribute('x1', a[0]); line.setAttribute('y1', a[1]);
    line.setAttribute('x2', b[0]); line.setAttribute('y2', b[1]);
  };
  const redraw = () => pairs.forEach(([g, n, line]) => setLine(line, dot(g, 'left'), dot(n, 'right')));
  lp.relayout = redraw;

  let from = null; // a selected, unmatched node (either side)
  const sideOf = node => (node.classList.contains('cnt-match-num') ? 'right' : 'left');
  const tryPair = (a, b) => {
    if (!a || !b || sideOf(a) === sideOf(b)) return false;
    const [g, n] = sideOf(a) === 'left' ? [a, b] : [b, a];
    if (g.dataset.n !== n.dataset.n) { shake(n); shake(g); speakVi(LessonEngine.PHRASES.retry); return true; }
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    svg.append(line);
    pairs.push([g, n, line]);
    redraw();
    g.classList.add('matched'); n.classList.add('matched');
    speakVi(n.dataset.n);
    done();
    return true;
  };
  const select = node => {
    wrap.querySelectorAll('.selected').forEach(x => x.classList.remove('selected'));
    from = node;
    if (node) node.classList.add('selected');
  };

  // Drag a line from a group to a number (or back), or tap one then the other.
  let drag = null;
  wrap.addEventListener('pointerdown', e => {
    const node = e.target.closest('.cnt-match-item, .cnt-match-num');
    if (!node || node.classList.contains('matched')) return;
    e.preventDefault();
    if (from && from !== node && sideOf(from) !== sideOf(node)) { tryPair(from, node); select(null); return; }
    select(node);
    drag = { id: e.pointerId, start: dot(node, sideOf(node)) };
    try { wrap.setPointerCapture(e.pointerId); } catch (_) {}
  });
  wrap.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const w = wrap.getBoundingClientRect();
    temp.style.display = 'block';
    setLine(temp, drag.start, [e.clientX - w.left, e.clientY - w.top]);
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    temp.style.display = 'none';
    const target = document.elementFromPoint(e.clientX, e.clientY);
    const node = target && target.closest('.cnt-match-item, .cnt-match-num');
    if (node && node !== from && !node.classList.contains('matched') && tryPair(from, node)) select(null);
    // released on the start node: it stays selected for tap-then-tap
  };
  wrap.addEventListener('pointerup', end);
  wrap.addEventListener('pointercancel', end);
  wrap.style.touchAction = 'none';
}

// ── fill (missing numbers) ──────────────────────────────
function renderFill(ex, body) {
  const group = lp.group = el('div', 'lp-group');
  body.append(group);
  const back = ex.sequence[0] > ex.sequence[ex.sequence.length - 1];
  setPrompt(group, back ? 'Điền số còn thiếu (đếm ngược)' : 'Điền số còn thiếu');
  const line = el('div', 'cnt-fill');
  const slots = [];
  ex.sequence.forEach((n, i) => {
    const blank = ex.blanks.includes(i);
    const tile = el('button', 'cnt-fill-tile' + (blank ? ' blank' : ''), blank ? '' : String(n));
    if (ex.emoji && !blank) tile.dataset.emoji = ex.emoji;
    if (blank) {
      slots.push({ tile, n });
      tile.onclick = () => choose(slots.find(s => s.tile === tile));
    } else tile.disabled = true;
    line.append(tile);
  });
  const pool = el('div', 'cnt-pool');
  const rand = seededRandom(JSON.stringify(ex));
  const missing = slots.map(s => s.n).sort(() => rand() - 0.5);
  missing.forEach(n => {
    const b = el('button', 'cnt-choice', String(n));
    b.onclick = () => {
      const slot = slots.find(s => s.tile.classList.contains('active'));
      if (!slot) return;
      if (slot.n !== n) { shake(b); shake(slot.tile); speakVi(LessonEngine.PHRASES.retry); return; }
      slot.tile.textContent = String(n);
      slot.tile.classList.remove('active', 'blank');
      slot.tile.classList.add('correct');
      slot.tile.disabled = true;
      slot.filled = true;
      b.remove();
      speakVi(String(n));
      const next = slots.find(s => !s.filled);
      if (next) choose(next);
      else {
        lp.group.classList.add('locked');
        playDing();
        setTimeout(() => {
          speakVi(LessonEngine.speechFor(ex).done);
          showPraise(nextExercise);
        }, 600);
      }
    };
    pool.append(b);
  });
  function choose(slot) {
    if (!slot || slot.filled) return;
    slots.forEach(s => s.tile.classList.toggle('active', s === slot));
  }
  choose(slots[0]);
  group.append(line, pool);
}

// ── odd one out ─────────────────────────────────────────
function renderOdd(ex, body) {
  const group = lp.group = el('div', 'lp-group');
  body.append(group);
  setPrompt(group, promptTitle(ex));
  const scene = el('div', 'cnt-scene odd');
  const nodes = scatter(scene, ex.items, seededRandom(JSON.stringify(ex)), 64);
  nodes.forEach(node => {
    node.addEventListener('click', () => {
      if (lp.group.classList.contains('locked')) return;
      if (node.textContent !== ex.answer) {
        node.classList.add('nope');
        setTimeout(() => node.classList.remove('nope'), 600);
        speakVi(LessonEngine.PHRASES.retry);
        return;
      }
      node.classList.add('found');
      pageTracker(1)();
    });
  });
  group.append(scene);
}

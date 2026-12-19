// ════════════════════════════════════════════════════════
//  WORKSHEET PAGES — interactive renderers for the math worksheets remade as pages:
//  compare (> < =), calc (fill the box), bond (tách gộp), listen (hear a number, tap it),
//  dots (join numbered dots), pattern (what comes next) and shape (tap every shape of a kind).
//  Shares helpers with counting-ui.js (pageTracker, openPad, seededRandom, scatter).
// ════════════════════════════════════════════════════════

// "Bé tìm số 5 nhé" → "Tìm số 5": the on-screen title is the spoken prompt without the address.
const promptTitle = ex => {
  const t = LessonEngine.speechFor(ex).prompt.replace(/^Bé\s+/, '').replace(/\s+nhé$/, '');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function startPage(ex, body) {
  const group = lp.group = el('div', 'lp-group');
  body.append(group);
  setPrompt(group, promptTitle(ex));
  return group;
}

// "1 + □" → spans, with the box as a button (null when the text has no box).
function mathText(text, box) {
  const span = el('span', 'ws-math');
  text.split(/(□)/).forEach(part => span.append(part === '□' ? box : document.createTextNode(part)));
  return span;
}

function answerBox(onOpen) {
  const b = el('button', 'cnt-box ws-box', '?');
  b.onclick = onOpen;
  return b;
}

function markBox(box, text) {
  box.textContent = text;
  box.classList.add('correct');
  box.disabled = true;
}

// ── compare: fill > < = ─────────────────────────────────
function renderCompare(ex, body) {
  const group = startPage(ex, body);
  const list = el('div', 'ws-rows');
  const done = pageTracker(ex.items.length);
  ex.items.forEach(it => {
    const row = el('div', 'ws-row');
    const box = answerBox(() => openPad(row, sign => {
      if (sign !== it.sign) { shake(box); speakVi(LessonEngine.PHRASES.retry); return false; }
      markBox(box, sign);
      speakVi(LessonEngine.compareSentence(it));
      done();
      return true;
    }, ['>', '<', '=']));
    row.append(el('span', 'ws-math', it.left), box, el('span', 'ws-math', it.right));
    list.append(row);
  });
  group.append(list);
}

// ── calc: "1 + 2 = □" or "1 + □ = 3" ───────────────────
function renderCalc(ex, body) {
  const group = startPage(ex, body);
  const list = el('div', 'ws-rows');
  const done = pageTracker(ex.items.length);
  ex.items.forEach(it => {
    const row = el('div', 'ws-row');
    const box = answerBox(() => openPad(row, n => {
      if (n !== it.answer) { shake(box); speakVi(LessonEngine.PHRASES.retry); return false; }
      markBox(box, String(n));
      speakVi(LessonEngine.calcSentence(it));
      done();
      return true;
    }));
    row.append(mathText(it.left, box), el('span', 'ws-math', ' = '), mathText(it.right, box));
    list.append(row);
  });
  group.append(list);
}

// ── bond: whole on top, two parts below ────────────────
function renderBond(ex, body) {
  const group = startPage(ex, body);
  const grid = el('div', 'ws-bonds');
  const done = pageTracker(ex.items.length);
  ex.items.forEach(it => {
    const card = el('div', 'ws-bond');
    const values = [it.whole, it.parts[0], it.parts[1]];
    const nodes = values.map((v, i) => {
      if (i !== it.hide) return el('div', 'ws-bond-n', String(v));
      const box = answerBox(() => openPad(card, n => {
        if (n !== v) { shake(box); speakVi(LessonEngine.PHRASES.retry); return false; }
        markBox(box, String(n));
        speakVi(LessonEngine.bondSentence(it));
        done();
        return true;
      }));
      box.classList.add('ws-bond-n');
      return box;
    });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 40');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.classList.add('ws-bond-lines');
    svg.innerHTML = '<line x1="50" y1="0" x2="22" y2="40"/><line x1="50" y1="0" x2="78" y2="40"/>';
    const parts = el('div', 'ws-bond-parts');
    parts.append(nodes[1], nodes[2]);
    card.append(nodes[0], svg, parts);
    grid.append(card);
  });
  group.append(grid);
}

// ── listen: hear a number, tap it ───────────────────────
function renderListen(ex, body) {
  const group = startPage(ex, body);
  const again = el('button', 'ws-listen', '🔊');
  again.setAttribute('aria-label', 'Nghe lại');
  again.onclick = () => speakVi(LessonEngine.speechFor(ex).prompt);
  const row = el('div', 'cnt-choices ws-listen-choices');
  ex.choices.forEach(n => {
    const b = el('button', 'cnt-choice', String(n));
    b.onclick = () => {
      if (n !== ex.n) { shake(b); b.classList.add('wrong'); speakVi(LessonEngine.PHRASES.retry); return; }
      b.classList.add('correct');
      row.querySelectorAll('button').forEach(x => { x.disabled = true; });
      speakVi(String(n));
      pageTracker(1)();
    };
    row.append(b);
  });
  group.append(again, row);
}

// ── dots: join 1 → 2 → 3 … with the pen ─────────────────
function renderJoinDots(ex, body) {
  const group = startPage(ex, body);
  const box = el('div', 'ws-dots');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  const NS = 'http://www.w3.org/2000/svg';
  const make = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
  const pts = ex.points.map(([x, y]) => [6 + x * 88, 6 + y * 88]);
  const fill = make('polygon', { class: 'ws-dots-fill', points: pts.map(p => p.join(',')).join(' ') });
  const path = make('polyline', { class: 'ws-dots-path', points: '' });
  const temp = make('line', { class: 'ws-dots-temp' });
  svg.append(fill, path, temp);
  const dots = pts.map(([x, y], i) => {
    const g = make('g', { class: 'ws-dot' + (i === 0 ? ' next' : '') });
    g.append(make('circle', { cx: x, cy: y, r: 1.8 }));
    const label = make('text', { x: x + (x > 50 ? 2.6 : -2.6), y: y - 2.4, 'text-anchor': x > 50 ? 'start' : 'end' });
    label.textContent = String(i + 1);
    g.append(label);
    svg.append(g);
    return g;
  });
  box.append(svg);
  const picture = el('div', 'ws-dots-picture', ex.emoji);
  box.append(picture);
  group.append(box);

  let next = 0; // index of the dot to reach next
  const route = [];
  const toSvg = e => {
    const r = svg.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100];
  };
  const near = (p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]) < 5.5;
  const reach = () => {
    route.push(pts[next]);
    path.setAttribute('points', route.map(p => p.join(',')).join(' '));
    dots[next].classList.remove('next');
    dots[next].classList.add('hit');
    if (next > 0) speakVi(String(next + 1)); // the first dot is where the line starts
    next++;
    if (next < pts.length) { dots[next].classList.add('next'); return; }
    if (ex.closed) { route.push(pts[0]); path.setAttribute('points', route.map(p => p.join(',')).join(' ')); }
    temp.style.display = 'none';
    box.classList.add('done');
    lp.group.classList.add('locked');
    playDing();
    setTimeout(() => { speakVi(LessonEngine.speechFor(ex).done); showPraise(nextExercise); }, 700);
  };
  const usable = e => e.pointerType !== 'touch' || allowFingerInput; // a resting hand must not draw
  let drawing = null;
  svg.addEventListener('pointerdown', e => {
    if (!usable(e) || next >= pts.length) return;
    e.preventDefault();
    const p = toSvg(e);
    if (near(p, next)) reach();
    else if (next === 0 || !route.length) return;
    drawing = e.pointerId;
    try { svg.setPointerCapture(e.pointerId); } catch (_) {}
  });
  svg.addEventListener('pointermove', e => {
    if (drawing !== e.pointerId || next >= pts.length) return;
    const p = toSvg(e);
    if (near(p, next)) reach();
    if (next >= pts.length) return;
    const last = route[route.length - 1];
    temp.style.display = 'block';
    temp.setAttribute('x1', last[0]); temp.setAttribute('y1', last[1]);
    temp.setAttribute('x2', p[0]); temp.setAttribute('y2', p[1]);
  });
  const end = e => { if (drawing === e.pointerId) { drawing = null; temp.style.display = 'none'; } };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.style.touchAction = 'none';
}

// ── pattern: what comes next ────────────────────────────
function renderPattern(ex, body) {
  const group = startPage(ex, body);
  const row = el('div', 'ws-pattern');
  ex.sequence.forEach(s => row.append(el('span', 'ws-pattern-item', s)));
  const slot = el('span', 'ws-pattern-item slot', '?');
  row.append(slot);
  const choices = el('div', 'cnt-choices');
  ex.choices.forEach(c => {
    const b = el('button', 'cnt-choice ws-pattern-choice', c);
    b.onclick = () => {
      if (c !== ex.answer) { shake(b); b.classList.add('wrong'); speakVi(LessonEngine.PHRASES.retry); return; }
      slot.textContent = c;
      slot.classList.add('correct');
      choices.querySelectorAll('button').forEach(x => { x.disabled = true; });
      pageTracker(1)();
    };
    choices.append(b);
  });
  group.append(row, choices);
}

// ── shape: tap every shape of one kind ──────────────────
const SHAPE_SVG = {
  circle: '<circle cx="50" cy="50" r="42"/>',
  square: '<rect x="10" y="10" width="80" height="80" rx="4"/>',
  rect: '<rect x="4" y="24" width="92" height="52" rx="4"/>',
  triangle: '<polygon points="50,8 94,90 6,90"/>',
  star: '<polygon points="50,5 61,38 96,38 68,59 78,93 50,72 22,93 32,59 4,38 39,38"/>',
  heart: '<path d="M50 90 C10 62 4 38 18 22 C30 9 46 14 50 28 C54 14 70 9 82 22 C96 38 90 62 50 90Z"/>',
};

function renderShape(ex, body) {
  const group = startPage(ex, body);
  const scene = el('div', 'cnt-scene ws-shapes');
  const rand = seededRandom(JSON.stringify(ex));
  const nodes = scatter(scene, ex.items.map(() => ''), rand, 16);
  const done = pageTracker(ex.items.filter(it => it.kind === ex.target).length);
  nodes.forEach((node, i) => {
    const it = ex.items[i];
    node.innerHTML = `<svg viewBox="0 0 100 100" fill="${it.color}">${SHAPE_SVG[it.kind]}</svg>`;
    node.classList.add('ws-shape');
    node.addEventListener('click', () => {
      if (node.classList.contains('found') || lp.group.classList.contains('locked')) return;
      if (it.kind !== ex.target) {
        node.classList.add('nope');
        setTimeout(() => node.classList.remove('nope'), 600);
        speakVi(LessonEngine.PHRASES.retry);
        return;
      }
      node.classList.add('found');
      done();
    });
  });
  group.append(scene);
}

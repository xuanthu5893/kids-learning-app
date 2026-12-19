#!/usr/bin/env node
// Builds the math worksheet books remade as interactive pages:
//   vao-lop-1.json  "Hành trang vào lớp 1": number order, number bonds, and the exercises of
//                   part 2 exactly as printed (scripts/data/vao-lop-1-p2.json), plus picture sums
//   noi-so.json     "Nối số": join numbered dots into a picture, to 10 then to 20
//   tu-duy.json     "Tư duy": patterns, the different one, find every shape of a kind
//   lam-quen-so.json "Làm quen với số": hear a number and tap it
// A fixed seed keeps every page the same between runs, like a printed book.
//
// Usage: node scripts/build-worksheet-packs.js && node scripts/generate-lesson-audio.js
'use strict';

const { seeded, writePack, EMOJI, chunk } = require('./pack-builder-utils.js');
const P2 = require('./data/vao-lop-1-p2.json');

const { R, int, shuffle, pickN } = seeded(20261220);
const range = (a, b) => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => (a <= b ? a + i : a - i));

// ── Hành trang vào lớp 1 ────────────────────────────────
function orderPages() {
  const plan = [[0, 9, 3], [0, 9, 4], [0, 9, 5], [0, 9, 6], [9, 0, 3], [9, 0, 4], [9, 0, 5], [9, 0, 6], [0, 10, 6], [10, 0, 6]];
  return plan.map(([a, b, gaps]) => {
    const sequence = range(a, b);
    const blanks = pickN(sequence.map((_, i) => i).slice(1), gaps).sort((x, y) => x - y);
    return { type: 'fill', sequence, blanks };
  });
}

function bondPages() {
  const bonds = [];
  for (let whole = 2; whole <= 10; whole++) {
    // Four splits of each number, the hidden one moving around: whole, first part, second part.
    const firsts = shuffle(range(1, whole - 1)).slice(0, 4);
    firsts.forEach((a, i) => bonds.push({ whole, parts: [a, whole - a], hide: (whole + i) % 3 }));
  }
  return chunk(bonds, 4).map(items => ({ type: 'bond', items }));
}

const sumPages = () => range(1, 10).map(i => {
  const a = int(1, 5), b = int(1, Math.min(5, 10 - a));
  return { type: 'arith', question: `${a} + ${b}`, answer: a + b, emoji: EMOJI[(i * 7) % EMOJI.length] };
});

const comparePages = pairs => chunk(pairs.map(([left, right]) => ({ left, right })), 8).map(items => ({ type: 'compare', items }));
const calcPages = list => chunk(list, 8).map(items => ({ type: 'calc', items }));

// ── Nối số ──────────────────────────────────────────────
const polar = (n, r, turn = 0) => range(0, n - 1).map(i => {
  const t = -Math.PI / 2 + turn + (i / n) * 2 * Math.PI, k = r(t, i);
  return [+(0.5 + k * Math.cos(t)).toFixed(3), +(0.5 + k * Math.sin(t)).toFixed(3)];
});
const DOTS = [
  { name: 'Hình tam giác', emoji: '🔺', points: [[0.5, 0.1], [0.9, 0.85], [0.1, 0.85]] },
  { name: 'Hình vuông', emoji: '🟦', points: [[0.15, 0.15], [0.85, 0.15], [0.85, 0.85], [0.15, 0.85]] },
  { name: 'Cái diều', emoji: '🪁', points: [[0.5, 0.05], [0.85, 0.4], [0.5, 0.95], [0.15, 0.4]] },
  { name: 'Vương miện', emoji: '👑', points: [[0.1, 0.85], [0.1, 0.3], [0.3, 0.55], [0.5, 0.15], [0.7, 0.55], [0.9, 0.3], [0.9, 0.85]] },
  { name: 'Ngôi nhà', emoji: '🏠', points: [[0.5, 0.08], [0.9, 0.44], [0.78, 0.44], [0.78, 0.9], [0.22, 0.9], [0.22, 0.44], [0.1, 0.44]] },
  { name: 'Con thuyền', emoji: '⛵', points: [[0.12, 0.66], [0.47, 0.66], [0.47, 0.08], [0.86, 0.62], [0.54, 0.62], [0.54, 0.66], [0.9, 0.66], [0.74, 0.9], [0.27, 0.9]] },
  { name: 'Ngôi sao', emoji: '⭐', points: polar(10, (t, i) => (i % 2 ? 0.2 : 0.46)) },
  { name: 'Trái tim', emoji: '❤️', points: [[0.5, 0.92], [0.24, 0.68], [0.08, 0.42], [0.12, 0.2], [0.3, 0.1], [0.5, 0.24], [0.7, 0.1], [0.88, 0.2], [0.92, 0.42], [0.76, 0.68]] },
  { name: 'Con cá', emoji: '🐟', points: [[0.05, 0.5], [0.22, 0.3], [0.45, 0.22], [0.66, 0.28], [0.8, 0.42], [0.96, 0.24], [0.96, 0.76], [0.8, 0.58], [0.66, 0.72], [0.45, 0.78], [0.22, 0.7]] },
  { name: 'Tên lửa', emoji: '🚀', points: [[0.5, 0.04], [0.64, 0.24], [0.64, 0.62], [0.8, 0.78], [0.8, 0.94], [0.64, 0.84], [0.36, 0.84], [0.2, 0.94], [0.2, 0.78], [0.36, 0.62], [0.36, 0.24]] },
  { name: 'Quả táo', emoji: '🍎', points: [[0.5, 0.26], [0.56, 0.08], [0.62, 0.1], [0.56, 0.26], [0.78, 0.2], [0.92, 0.38], [0.88, 0.66], [0.72, 0.9], [0.5, 0.84], [0.28, 0.9], [0.12, 0.66], [0.08, 0.38], [0.22, 0.2]] },
  { name: 'Cây thông', emoji: '🎄', points: [[0.5, 0.04], [0.7, 0.3], [0.6, 0.3], [0.8, 0.54], [0.68, 0.54], [0.9, 0.78], [0.56, 0.78], [0.56, 0.95], [0.44, 0.95], [0.44, 0.78], [0.1, 0.78], [0.32, 0.54], [0.2, 0.54], [0.4, 0.3], [0.3, 0.3]] },
  { name: 'Ông mặt trời', emoji: '☀️', points: polar(16, (t, i) => (i % 2 ? 0.3 : 0.46)) },
  // Five petals, four dots each: tip, edge, between petals, edge.
  { name: 'Bông hoa', emoji: '🌸', points: polar(20, (t, i) => [0.46, 0.36, 0.17, 0.36][i % 4]) },
  { name: 'Ngôi sao lớn', emoji: '🌟', points: polar(20, (t, i) => (i % 2 ? 0.3 : 0.47)) },
];
const dotPage = d => ({ type: 'dots', name: d.name, emoji: d.emoji, points: d.points });

// ── Tư duy ──────────────────────────────────────────────
function patternPages() {
  const shapes = [['🔴', '🔵'], ['🍎', '🍌'], ['⭐', '🌙'], ['🐶', '🐱', '🐰'], ['🟥', '🟨', '🟩'], ['🚗', '🚌'], ['🌸', '🍃'], ['☀️', '☁️', '🌧️']];
  const rules = ['AB', 'AAB', 'ABB', 'ABC', 'AABB', 'AB', 'ABC', 'AAB'];
  const pages = rules.map((rule, i) => {
    const set = shapes[i].length >= new Set(rule).size ? shapes[i] : shapes[3];
    const unit = [...rule].map(c => set[c.charCodeAt(0) - 65]);
    const reps = rule.length <= 2 ? 3 : 2;
    const full = Array.from({ length: reps * unit.length + 1 }, (_, k) => unit[k % unit.length]);
    const answer = full.pop();
    // Three choices: the answer first (so it is always kept), the rest of the set, then fillers.
    const pool = [...new Set([answer, ...set, ...pickN(EMOJI.filter(e => !set.includes(e)), 2)])].slice(0, 3);
    return { type: 'pattern', sequence: full, answer, choices: shuffle(pool) };
  });
  // Number patterns: counting on, counting back, steps of two.
  [[1, 1, 5], [3, 1, 5], [10, -1, 5], [2, 2, 4], [1, 2, 4], [5, 5, 3]].forEach(([start, step, n]) => {
    const seq = range(0, n).map(i => String(start + i * step));
    const answer = seq.pop();
    const wrong = [String(+answer + 1), String(+answer - 1), String(+answer + step + 1)].filter(x => x !== answer && +x >= 0);
    pages.push({ type: 'pattern', sequence: seq, answer, choices: shuffle([answer, ...[...new Set(wrong)].slice(0, 2)]) });
  });
  return pages;
}

function differentPages() {
  const pairs = [['🍎', '🍅'], ['🐱', '🐯'], ['🌸', '🌺'], ['🐟', '🐠'], ['🚗', '🚕'], ['🍊', '🍋'], ['🐥', '🐤'], ['⚽', '🏀'], ['🍓', '🍒'], ['🐶', '🐺']];
  return pairs.map(([same, odd], i) => {
    const n = 9 + i;
    return { type: 'odd', items: shuffle([...Array(n).fill(same), odd]) };
  });
}

function shapePages() {
  const kinds = ['circle', 'square', 'triangle', 'rect', 'star', 'heart'];
  const colors = ['#EF4444', '#F59E0B', '#22C55E', '#3B82F6', '#A855F7', '#EC4899'];
  return [...kinds, 'circle', 'triangle'].map((target, i) => {
    const hits = int(3, 5);
    const items = [
      ...range(1, hits).map(() => ({ kind: target, color: colors[int(0, 5)] })),
      ...range(1, 7 + (i % 3)).map(() => ({ kind: pickN(kinds.filter(k => k !== target), 1)[0], color: colors[int(0, 5)] })),
    ];
    return { type: 'shape', target, items: shuffle(items) };
  });
}

// ── Làm quen với số ─────────────────────────────────────
function listenPages(lo, hi, count) {
  return range(1, count).map(() => {
    const n = int(lo, hi);
    // Choices that sound or look alike are kept near the answer.
    const near = range(Math.max(0, n - 3), Math.min(20, n + 3)).filter(x => x !== n);
    return { type: 'listen', n, choices: shuffle([n, ...pickN(near, 3)]) };
  });
}

function main() {
  writePack({
    id: 'vao-lop-1', title: 'Hành trang vào lớp 1', subject: 'toan', lessons: [
      { id: 'so-thu-tu', title: 'Số thứ tự 0–10', icon: '🔢', exercises: orderPages() },
      { id: 'tach-gop', title: 'Tách – gộp số', icon: '🧩', exercises: bondPages() },
      { id: 'cong-hinh', title: 'Cộng bằng hình', icon: '🍎', exercises: sumPages() },
      { id: 'dien-dau', title: 'Điền dấu > < =', icon: '⚖️', exercises: comparePages(P2.compare) },
      { id: 'tinh-cong', title: 'Tính cộng trong phạm vi 10', icon: '➕', exercises: calcPages(P2.add) },
      { id: 'dien-o', title: 'Điền số vào ô trống', icon: '⬜', exercises: calcPages(P2.box) },
      { id: 'so-sanh-tong', title: 'So sánh hai phép cộng', icon: '🆚', exercises: comparePages(P2.compareSums) },
      { id: 'cong-ba-so', title: 'Cộng ba số', icon: '🔺', exercises: calcPages(P2.addThree) },
    ],
  });
  writePack({
    id: 'noi-so', title: 'Nối số', subject: 'toan', lessons: [
      { id: 'noi-den-10', title: 'Nối số đến 10', icon: '✏️', exercises: DOTS.filter(d => d.points.length <= 10).map(dotPage) },
      { id: 'noi-den-20', title: 'Nối số đến 20', icon: '🖍️', exercises: DOTS.filter(d => d.points.length > 10).map(dotPage) },
    ],
  });
  writePack({
    id: 'tu-duy', title: 'Tư duy', subject: 'toan', lessons: [
      { id: 'quy-luat', title: 'Tìm quy luật', icon: '🔁', exercises: patternPages() },
      { id: 'hinh-khac', title: 'Tìm hình khác', icon: '🔍', exercises: differentPages() },
      { id: 'tim-hinh', title: 'Nhận biết hình', icon: '🔷', exercises: shapePages() },
    ],
  });
  writePack({
    id: 'lam-quen-so', title: 'Làm quen với số', subject: 'toan', lessons: [
      { id: 'nghe-so-10', title: 'Nghe và chọn số 0–10', icon: '👂', exercises: listenPages(0, 10, 12) },
      { id: 'nghe-so-20', title: 'Nghe và chọn số 11–20', icon: '🎧', exercises: listenPages(11, 20, 10) },
    ],
  });
}

main();

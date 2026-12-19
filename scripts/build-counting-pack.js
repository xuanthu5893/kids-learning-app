#!/usr/bin/env node
// Builds web/lessons/tap-dem.json: the counting worksheets ("Tập đếm") remade as interactive
// pages, following the exercise kinds and the easy-to-hard order of the printed books
// (count and circle, count and match, count and write, count in a picture, find the odd one,
// missing numbers). A fixed seed keeps every page the same between runs, like a book.
//
// Usage: node scripts/build-counting-pack.js && node scripts/generate-lesson-audio.js
'use strict';

const { seeded, writePack, EMOJI } = require('./pack-builder-utils.js');

const { int, shuffle, pickN } = seeded(20261219);

// Distinct numbers in [lo, hi].
const distinctNs = (k, lo, hi) => pickN(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i), k);

// Three options around n (n included), within [lo, hi].
function nearChoices(n, lo, hi) {
  const opts = new Set([n]);
  for (const d of shuffle([-2, -1, 1, 2, 3])) {
    if (opts.size === 3) break;
    if (n + d >= lo && n + d <= hi) opts.add(n + d);
  }
  return shuffle([...opts]);
}

function countChoosePages() {
  const levels = [[1, 5], [1, 5], [1, 7], [2, 8], [4, 10]];
  const pages = [];
  for (let p = 0; p < 20; p++) {
    const [lo, hi] = levels[Math.floor(p / 4)];
    const run5 = p >= 16; // last pages: a row of five numbers, like "6 7 8 9 10"
    pages.push({ type: 'count', ask: 'choose', groups: pickN(EMOJI, 4).map(emoji => {
      const n = int(run5 ? 6 : lo, hi);
      return { emoji, n, choices: run5 ? [6, 7, 8, 9, 10] : nearChoices(n, Math.max(1, lo - 1), hi + 1) };
    }) });
  }
  return pages;
}

function matchPages() {
  const pages = [];
  for (let p = 0; p < 15; p++) {
    const k = p < 5 ? 3 : p < 10 ? 4 : 5;
    const hi = p < 5 ? 5 : p < 10 ? 8 : 10;
    const ns = distinctNs(k, 1, hi);
    pages.push({ type: 'match', groups: pickN(EMOJI, k).map((emoji, i) => ({ emoji, n: ns[i] })), numbers: shuffle(ns) });
  }
  return pages;
}

function countWritePages() {
  const pages = [];
  for (let p = 0; p < 10; p++) {
    const hi = p < 4 ? 6 : 10;
    pages.push({ type: 'count', ask: 'write', groups: pickN(EMOJI, 4).map(emoji => ({ emoji, n: int(1, hi) })) });
  }
  return pages;
}

function scenePages() {
  const pages = [];
  for (let p = 0; p < 10; p++) {
    const k = p < 5 ? 3 : 4;
    pages.push({ type: 'count', ask: 'choose', layout: 'scene',
      groups: pickN(EMOJI, k).map(emoji => ({ emoji, n: int(1, 5), choices: [1, 2, 3, 4, 5] })) });
  }
  return pages;
}

function oddPages() {
  const pages = [];
  for (let p = 0; p < 8; p++) {
    const pairs = 3 + Math.floor(p / 2); // 3 to 6 pairs
    const kinds = pickN(EMOJI, pairs + 1);
    pages.push({ type: 'odd', items: shuffle([...kinds.slice(0, pairs).flatMap(e => [e, e]), kinds[pairs]]) });
  }
  return pages;
}

function fillPages() {
  const pages = [];
  const span = (a, b) => a <= b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : Array.from({ length: a - b + 1 }, (_, i) => a - i);
  const plan = [
    [1, 10, 3], [1, 10, 4], [1, 10, 5],          // counting on
    [10, 1, 3], [10, 1, 4], [10, 1, 5], [10, 1, 6], // counting back, as in the book
    [11, 20, 4], [20, 11, 4], [20, 11, 5],
    [20, 1, 8], [20, 1, 10],
  ];
  for (const [a, b, gaps] of plan) {
    const sequence = span(a, b);
    // Never blank the first number: it shows the direction to count.
    const blanks = pickN(sequence.map((_, i) => i).slice(1), gaps).sort((x, y) => x - y);
    pages.push({ type: 'fill', sequence, blanks, emoji: pickN(EMOJI, 1)[0] });
  }
  return pages;
}

function main() {
  const lessons = [
    { id: 'dem-khoanh', title: 'Đếm và khoanh số', icon: '🔵', exercises: countChoosePages() },
    { id: 'dem-noi', title: 'Đếm và nối', icon: '🔗', exercises: matchPages() },
    { id: 'dem-viet', title: 'Đếm và điền số', icon: '✍️', exercises: countWritePages() },
    { id: 'dem-tranh', title: 'Đếm hình trong tranh', icon: '🖼️', exercises: scenePages() },
    { id: 'tim-doi', title: 'Tìm hình không có đôi', icon: '👀', exercises: oddPages() },
    { id: 'dien-so', title: 'Điền số còn thiếu', icon: '🔢', exercises: fillPages() },
  ];
  writePack({ id: 'tap-dem', title: 'Tập đếm', subject: 'toan', lessons });
}

main();

// Shared helpers for the scripts that generate lesson packs (build-counting-pack.js,
// build-worksheet-packs.js): a seeded PRNG so a rebuild gives the same book, and writing a
// pack plus its manifest entry, bumping the version only when the pages changed.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const E = require('../web/lessons-engine.js');

const LESSONS_DIR = path.join(__dirname, '..', 'web', 'lessons');

// mulberry32 with list helpers.
function seeded(seed) {
  const R = () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo, hi) => lo + Math.floor(R() * (hi - lo + 1));
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pickN = (list, n) => shuffle(list).slice(0, n);
  return { R, int, shuffle, pickN };
}

// Writes web/lessons/<id>.json and its manifest entry; keeps the recorded audio map.
function writePack({ id, title, subject, lessons }) {
  const file = id + '.json';
  const out = path.join(LESSONS_DIR, file);
  const prev = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
  const pack = { id, title, subject, version: prev ? prev.version : 1, lessons };
  if (prev && prev.audio) pack.audio = prev.audio; // the audio script refreshes it
  const { skipped } = E.validatePack(pack);
  if (skipped) throw new Error(`${id}: ${skipped} page(s) failed validation`);
  if (prev && JSON.stringify(prev.lessons) !== JSON.stringify(lessons)) pack.version += 1;
  fs.writeFileSync(out, JSON.stringify(pack, null, 1) + '\n');

  const manifestPath = path.join(LESSONS_DIR, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const entry = manifest.packs.find(p => p.id === id);
  if (entry) Object.assign(entry, { title, version: pack.version });
  else manifest.packs.push({ id, title, subject, version: pack.version, file });
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n');
  console.log(`${file} v${pack.version}: ` + lessons.map(l => `${l.title} ${l.exercises.length}`).join(', '));
}

// Single-codepoint emoji only (no ZWJ sequences) so they draw the same everywhere.
const EMOJI = [
  '🍎', '🍌', '🍇', '🍓', '🍊', '🍐', '🍉', '🍒', '🥕', '🌽', '🍄', '🥦', '🍋', '🍑',
  '🐶', '🐱', '🐰', '🐻', '🐼', '🐸', '🐥', '🐟', '🐞', '🦋', '🐢', '🐘', '🐝', '🦆',
  '🚗', '🚌', '🚲', '🚀', '⛵', '⚽', '🎈', '⭐', '🌸', '🌻', '🍦', '🧁', '🎁', '🌳', '☂️', '🧸',
];

const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

module.exports = { seeded, writePack, EMOJI, chunk };

#!/usr/bin/env node
// Records every sentence the lesson player can say with the macOS Vietnamese voice
// and links the files into each lesson pack, so iPads play fixed recordings instead of
// their own text-to-speech (whose Vietnamese voice mispronounces words such as "bé").
//
// Usage (macOS only):  node scripts/generate-lesson-audio.js [--prune]
//   --prune  delete audio files no pack references any more
//
// For each pack listed in web/lessons/manifest.json it writes web/lessons/audio/<hash>.m4a
// and an "audio" map { speechKey: "audio/<hash>.m4a" } into the pack. When a pack's map
// changes, the pack version (and its manifest entry) is bumped so devices re-download it.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const E = require('../web/lessons-engine.js');

const VOICE = process.env.LESSON_VOICE || 'Linh';
const RATE = process.env.LESSON_RATE || '150'; // words per minute; slower suits young children
// English lines (packs of subject "anh") use an American voice, plus a slow copy of each
// word/sentence the child repeats after.
const VOICE_EN = process.env.LESSON_VOICE_EN || 'Samantha';
const RATE_EN = process.env.LESSON_RATE_EN || '140';
const RATE_EN_SLOW = process.env.LESSON_RATE_EN_SLOW || '95';
const LESSONS_DIR = path.join(__dirname, '..', 'web', 'lessons');
const AUDIO_DIR = path.join(LESSONS_DIR, 'audio');

const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const writeJson = (f, data) => fs.writeFileSync(f, JSON.stringify(data, null, 1) + '\n');

function checkTools() {
  try {
    const voices = execFileSync('say', ['-v', '?'], { encoding: 'utf8' });
    for (const v of [VOICE, VOICE_EN]) {
      if (!voices.split('\n').some(l => l.startsWith(v + ' '))) {
        throw new Error(`Voice "${v}" is not installed (System Settings → Accessibility → Spoken Content).`);
      }
    }
  } catch (e) {
    console.error('Cannot use macOS "say":', e.message);
    process.exit(2);
  }
}

// File name depends on the text actually spoken (after respelling), voice and rate,
// so changing any of them re-records.
function fileFor(spoken, voice = VOICE, rate = RATE) {
  const hash = crypto.createHash('sha1').update(`${voice}|${rate}|${spoken}`).digest('hex').slice(0, 16);
  return `audio/${hash}.m4a`;
}

function record(spoken, outFile, voice = VOICE, rate = RATE) {
  const tmp = path.join(os.tmpdir(), `lesson-audio-${process.pid}.aiff`);
  execFileSync('say', ['-v', voice, '-r', rate, '-o', tmp, spoken]);
  // Mono AAC at 48 kbps: clear speech, ~6–15 KB per sentence.
  execFileSync('afconvert', [tmp, outFile, '-f', 'm4af', '-d', 'aac', '-b', '48000', '-c', '1']);
  fs.rmSync(tmp, { force: true });
}

function main() {
  checkTools();
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  const manifestFile = path.join(LESSONS_DIR, 'manifest.json');
  const manifest = readJson(manifestFile);
  const used = new Set();
  let recorded = 0;

  for (const entry of manifest.packs) {
    const packFile = path.join(LESSONS_DIR, entry.file);
    const raw = readJson(packFile);
    const { pack } = E.validatePack(raw);
    const audio = {};
    for (const phrase of E.packPhrases(pack).sort()) {
      const key = E.speechKey(phrase);
      const spoken = E.ttsSpell(key);
      const rel = fileFor(spoken);
      const abs = path.join(LESSONS_DIR, rel);
      if (!fs.existsSync(abs)) { record(spoken, abs); recorded++; }
      audio[key] = rel;
      used.add(path.basename(rel));
    }
    // English lines, keyed "en:<text>" (normal speed) and "enslow:<text>" (slow copy).
    const english = [
      ...E.packEnglish(pack).map(t => [E.enKey(t), t, RATE_EN]),
      ...E.packEnglishSlow(pack).map(t => [E.enKey(t, true), t, RATE_EN_SLOW]),
    ];
    for (const [key, text, rate] of english.sort()) {
      const rel = fileFor(text, VOICE_EN, rate);
      const abs = path.join(LESSONS_DIR, rel);
      if (!fs.existsSync(abs)) { record(text, abs, VOICE_EN, rate); recorded++; }
      audio[key] = rel;
      used.add(path.basename(rel));
    }
    const changed = JSON.stringify(raw.audio || {}) !== JSON.stringify(audio);
    if (changed) {
      raw.audio = audio;
      raw.version += 1;
      entry.version = raw.version;
      writeJson(packFile, raw);
    }
    console.log(`${entry.file}: ${Object.keys(audio).length} phrases${changed ? `, updated → v${raw.version}` : ', unchanged'}`);
  }
  writeJson(manifestFile, manifest);

  const orphans = fs.readdirSync(AUDIO_DIR).filter(f => f.endsWith('.m4a') && !used.has(f));
  if (process.argv.includes('--prune')) orphans.forEach(f => fs.rmSync(path.join(AUDIO_DIR, f)));
  console.log(`Recorded ${recorded} new file(s) (Vietnamese: ${VOICE} @ ${RATE} wpm, English: ${VOICE_EN} @ ${RATE_EN}/${RATE_EN_SLOW} wpm).` +
    (orphans.length ? ` ${orphans.length} unused file(s)${process.argv.includes('--prune') ? ' deleted' : ' (run with --prune to delete)'}.` : ''));
}

main();

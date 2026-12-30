// ════════════════════════════════════════════════════════
//  READING ENGINE — checks a child reading Vietnamese aloud, word by word, against
//  what the speech recogniser heard. Pure functions (no DOM), shared by reading-ui.js
//  and the tests.
//
//  A word read right is 'ok'. With easy marking, a word heard with only its tone marks
//  or its first consonant different is 'near' and also counts: a single spoken syllable
//  is where the recogniser slips most (it heard "mà" for "bà" from a clear voice).
// ════════════════════════════════════════════════════════
(function (root) {
  // Lower case, letters and digits only ("Học." → "học").
  const norm = w => String(w).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

  // Without any marks ("chợ" → "cho", "đi" → "di").
  const bare = w => norm(w).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

  // The syllable after its first consonant, tone kept ("bà" → "à", "nghé" → "é").
  const INITIALS = ['ngh', 'ng', 'nh', 'ch', 'gh', 'gi', 'kh', 'ph', 'qu', 'th', 'tr',
    'b', 'c', 'd', 'đ', 'g', 'h', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'x'];
  function rime(w) {
    const n = norm(w);
    const first = INITIALS.find(c => n.startsWith(c) && n.length > c.length);
    return first ? n.slice(first.length) : n;
  }

  // 'ok', 'near' or null for a heard word against the expected one.
  function compare(heard, want) {
    const h = norm(heard), t = norm(want);
    if (!h || !t) return null;
    if (h === t) return 'ok';
    if (bare(h) === bare(t) || rime(h) === rime(t)) return 'near';
    return null;
  }

  // The words of a line to read: { show: as written, key: for matching }; bare punctuation dropped.
  const tokenize = text => String(text).trim().split(/\s+/)
    .map(show => ({ show, key: norm(show) }))
    .filter(t => t.key);

  // How far the child got: walks the heard words in order against the line's words from
  // `start`; words in `skipped` (a Set of indexes) are passed over. A heard word that does
  // not fit is ignored (a slip, a repeat, a noise), so the child can simply read it again.
  // Returns { index, marks: {i: 'ok'|'near'}, nearMiss } — nearMiss: the last heard word was
  // close to the expected one but easy marking is off.
  function advance(words, heardText, start, skipped, easy) {
    let i = start;
    const marks = {};
    let nearMiss = false;
    const skip = () => { while (i < words.length && skipped && skipped.has(i)) i++; };
    skip();
    for (const h of tokenize(heardText)) {
      if (i >= words.length) break;
      const c = compare(h.key, words[i].key);
      nearMiss = false;
      if (c === 'ok' || (c === 'near' && easy)) { marks[i] = c; i++; skip(); }
      else if (c === 'near') nearMiss = true;
    }
    return { index: i, marks, nearMiss };
  }

  // Stars for a finished reading: words read right count 1, near 0.5, skipped 0.
  function grade(ok, near, total) {
    const r = total ? (ok + near / 2) / total : 0;
    return r >= 0.9 ? 3 : r >= 0.7 ? 2 : r >= 0.4 ? 1 : 0;
  }

  // The lines a parent typed: one word or sentence per line, blank lines dropped.
  const parseLines = text => String(text).split(/\r?\n/).map(s => s.trim().replace(/\s+/g, ' ')).filter(s => tokenize(s).length);

  const api = { norm, bare, rime, compare, tokenize, advance, grade, parseLines };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReadingEngine = api;
})(typeof self !== 'undefined' ? self : this);

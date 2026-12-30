// Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../web/reading-engine.js');

const words = text => R.tokenize(text);

test('tokenize keeps the written form and drops bare punctuation', () => {
  assert.deepEqual(words('Mẹ đi chợ - mua cá.').map(w => w.show), ['Mẹ', 'đi', 'chợ', 'mua', 'cá.']);
  assert.deepEqual(words('Mẹ đi chợ - mua cá.').map(w => w.key), ['mẹ', 'đi', 'chợ', 'mua', 'cá']);
});

test('compare: exact, a tone slip, a first-consonant slip, and a different word', () => {
  assert.equal(R.compare('Cá.', 'cá'), 'ok');
  assert.equal(R.compare('ca', 'cá'), 'near');
  assert.equal(R.compare('mà', 'bà'), 'near');
  assert.equal(R.compare('nghé', 'mé'), 'near');
  assert.equal(R.compare('cho', 'chợ'), 'near');
  assert.equal(R.compare('mèo', 'cá'), null);
});

test('advance follows the heard words in order and ignores slips', () => {
  const w = words('Bé đi học');
  assert.deepEqual(R.advance(w, 'bé', 0, null, false), { index: 1, marks: { 0: 'ok' }, nearMiss: false });
  assert.equal(R.advance(w, 'bé ờ đi đi học', 0, null, false).index, 3);
  assert.equal(R.advance(w, 'học', 0, null, false).index, 0); // reading ahead does not count
});

test('advance: easy marking accepts near words, strict marking reports them', () => {
  const w = words('bà ba');
  const easy = R.advance(w, 'mà ba', 0, null, true);
  assert.deepEqual(easy, { index: 2, marks: { 0: 'near', 1: 'ok' }, nearMiss: false });
  const strict = R.advance(w, 'mà', 0, null, false);
  assert.deepEqual(strict, { index: 0, marks: {}, nearMiss: true });
});

test('advance starts from a later word and passes skipped ones', () => {
  const w = words('Mẹ đi chợ mua cá');
  assert.equal(R.advance(w, 'chợ mua', 2, null, false).index, 4);
  const r = R.advance(w, 'mua cá', 2, new Set([2]), false);
  assert.deepEqual(r, { index: 5, marks: { 3: 'ok', 4: 'ok' }, nearMiss: false });
});

test('grade and parseLines', () => {
  assert.equal(R.grade(10, 0, 10), 3);
  assert.equal(R.grade(6, 2, 10), 2);
  assert.equal(R.grade(0, 0, 10), 0);
  assert.deepEqual(R.parseLines('  bé \n\n con   mèo\n...\nBé đi học.'), ['bé', 'con mèo', 'Bé đi học.']);
});

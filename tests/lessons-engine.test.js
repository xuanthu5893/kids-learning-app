// Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../web/lessons-engine.js');

const LESSONS_DIR = path.join(__dirname, '..', 'web', 'lessons');
const readJson = f => JSON.parse(fs.readFileSync(path.join(LESSONS_DIR, f), 'utf8'));

test('evalArith handles + and - with optional "=?"', () => {
  assert.equal(E.evalArith('3 + 2'), 5);
  assert.equal(E.evalArith('7-4=?'), 3);
  assert.equal(E.evalArith('9 − 5'), 4);
  assert.equal(E.evalArith('3 * 2'), null);
  assert.equal(E.evalArith(''), null);
});

test('arith: computes answer, generates choices containing it, rejects wrong answer', () => {
  const ex = E.validateExercise({ type: 'arith', question: '0 + 1' });
  assert.equal(ex.answer, 1);
  assert.ok(ex.choices.includes(1));
  assert.ok(ex.choices.every(c => c >= 0));
  assert.equal(new Set(ex.choices).size, ex.choices.length);
  assert.equal(E.validateExercise({ type: 'arith', question: '2 + 2', answer: 5 }), null);
  assert.equal(E.validateExercise({ type: 'arith', question: '2 + 2', choices: [1, 2, 3] }), null);
  assert.equal(E.validateExercise({ type: 'arith', question: '2 - 5' }), null, 'negative results are out of scope');
  assert.ok(E.checkChoice(ex, 1));
  assert.ok(!E.checkChoice(ex, 2));
});

test('pick: max/min, rejects ties on the answer', () => {
  const max = E.validateExercise({ type: 'pick', mode: 'max', numbers: [3, 7, 5] });
  assert.ok(E.checkChoice(max, 7));
  assert.ok(!E.checkChoice(max, 5));
  const min = E.validateExercise({ type: 'pick', mode: 'min', numbers: [3, 7, 5] });
  assert.ok(E.checkChoice(min, 3));
  assert.equal(E.validateExercise({ type: 'pick', mode: 'max', numbers: [7, 7, 1] }), null);
  assert.equal(E.validateExercise({ type: 'pick', mode: 'avg', numbers: [1, 2] }), null);
});

test('sort: expected sequence asc and desc', () => {
  assert.deepEqual(E.expectedSequence(E.validateExercise({ type: 'sort', numbers: [3, 1, 2] })), ['1', '2', '3']);
  assert.deepEqual(E.expectedSequence(E.validateExercise({ type: 'sort', order: 'desc', numbers: [3, 1, 2] })), ['3', '2', '1']);
});

test('sort: wrongPositions flags only misplaced numbers', () => {
  const asc = E.validateExercise({ type: 'sort', numbers: [3, 1, 2] });
  assert.deepEqual(E.wrongPositions(asc, ['1', '2', '3']), []);
  assert.deepEqual(E.wrongPositions(asc, ['2', '1', '3']), [0, 1]);
  const desc = E.validateExercise({ type: 'sort', order: 'desc', numbers: [5, 9, 7] });
  assert.deepEqual(E.wrongPositions(desc, ['9', '7', '5']), []);
  assert.deepEqual(E.wrongPositions(desc, ['5', '7', '9']), [0, 2]);
  assert.deepEqual(E.wrongPositions(asc, ['1', '2']), [2], 'a missing piece is wrong');
  const w = E.validateExercise({ type: 'word', parts: ['c', 'á'], extra: ['g'] });
  assert.deepEqual(E.wrongPositions(w, ['c', 'á']), []);
  assert.deepEqual(E.wrongPositions(w, ['c', 'á', 'g']), [2], 'an extra distractor is wrong');
  assert.deepEqual(E.wrongPositions(w, ['g', 'á']), [0]);
  assert.deepEqual(E.wrongPositions(w, []), [0, 1]);
});

test('word/sentence: step checks by text so duplicates are interchangeable', () => {
  const s = E.validateExercise({ type: 'sentence', words: ['Con', 'mèo', 'kêu', 'meo', 'meo'] });
  const exp = E.expectedSequence(s);
  assert.ok(E.checkStep(exp, 3, 'meo'));
  assert.ok(E.checkStep(exp, 4, 'meo'));
  assert.ok(!E.checkStep(exp, 0, 'mèo'));
  assert.ok(!E.checkStep(exp, 5, 'meo'), 'no step past the end');
  const w = E.validateExercise({ type: 'word', parts: ['c', 'á'], extra: ['g'] });
  assert.equal(w.word, 'cá');
});

test('buildTiles includes distractors and never starts already solved', () => {
  const w = E.validateExercise({ type: 'word', parts: ['c', 'á'], extra: ['g'] });
  const tiles = E.buildTiles(w);
  assert.deepEqual(tiles.map(t => t.text).sort(), ['c', 'g', 'á'].sort());
  // A rand that would keep identity order: must reshuffle away from the solved order when possible.
  const s = E.validateExercise({ type: 'sort', numbers: [1, 2, 3] });
  let calls = 0;
  const rand = () => (calls++ < 2 ? 0.999 : 0); // first pass = identity, later passes move items
  const t2 = E.buildTiles(s, rand).map(t => t.text);
  assert.notDeepEqual(t2, ['1', '2', '3']);
});

test('validatePack skips bad exercises but keeps good ones', () => {
  const { pack, skipped } = E.validatePack({
    id: 'p', title: 'P', subject: 'toan', version: 1,
    lessons: [{ title: 'L', exercises: [{ type: 'arith', question: '1 + 1' }, { type: 'nope' }, { type: 'pick', mode: 'max', numbers: [1] }] }],
  });
  assert.equal(skipped, 2);
  assert.equal(pack.lessons[0].exercises.length, 1);
  assert.equal(pack.lessons[0].id, 'p-0');
});

test('validatePack throws on unusable packs', () => {
  assert.throws(() => E.validatePack(null));
  assert.throws(() => E.validatePack({ id: 'p', title: 'P', subject: 'art', version: 1, lessons: [] }));
  assert.throws(() => E.validatePack({ id: 'p', title: 'P', subject: 'chu', version: 1, lessons: [{ title: 'x', exercises: [] }] }));
});

test('packsToDownload picks missing and version-changed packs only', () => {
  const local = { a: { version: 1 }, b: { version: 1 } };
  const manifest = { packs: [
    { id: 'a', version: 1, file: 'a.json' },
    { id: 'b', version: 2, file: 'b.json' },
    { id: 'c', version: 1, file: 'c.json' },
    { id: 'd', version: 'x', file: 'd.json' },
  ] };
  assert.deepEqual(E.packsToDownload(local, manifest).map(p => p.id), ['b', 'c']);
  assert.deepEqual(E.packsToDownload(local, null), []);
});

test('shipped lesson packs are fully valid and match the manifest', () => {
  const manifest = readJson('manifest.json');
  assert.ok(manifest.packs.length >= 2);
  for (const entry of manifest.packs) {
    const raw = readJson(entry.file);
    const { pack, skipped } = E.validatePack(raw);
    assert.equal(skipped, 0, `${entry.file} has invalid exercises`);
    assert.equal(pack.id, entry.id);
    assert.equal(pack.version, entry.version);
    assert.equal(pack.subject, entry.subject);
  }
});

test('speechFor covers every exercise type with prompt and success sentence', () => {
  const ar = E.validateExercise({ type: 'arith', question: '7 - 4' });
  assert.deepEqual(E.speechFor(ar), { prompt: '7 trừ 4 bằng mấy?', done: '7 trừ 4 bằng 3' });
  const so = E.validateExercise({ type: 'sort', order: 'desc', numbers: [1, 3, 2] });
  assert.equal(E.speechFor(so).done, '3, 2, 1');
  const pk = E.validateExercise({ type: 'pick', mode: 'min', numbers: [4, 2, 9] });
  assert.deepEqual(E.speechFor(pk), { prompt: 'Chọn số bé nhất', done: '2' });
  const le = E.validateExercise({ type: 'letter', letter: 'b', say: 'bờ' });
  assert.deepEqual(E.speechFor(le), { prompt: 'bờ', done: null });
  assert.equal(E.speechKey('  Bé   Học '), 'bé học');
});

test('validatePack keeps only safe relative audio paths', () => {
  const { pack } = E.validatePack({
    id: 'p', title: 'P', subject: 'toan', version: 1,
    lessons: [{ title: 'L', exercises: [{ type: 'arith', question: '1 + 1' }] }],
    audio: { 'a': 'audio/abc123.m4a', 'b': '../secret.m4a', 'c': 'https://x/y.m4a', 'd': 5 },
  });
  assert.deepEqual(pack.audio, { a: 'audio/abc123.m4a' });
});

test('shipped packs have a recording for every sentence the player can say', () => {
  const manifest = readJson('manifest.json');
  for (const entry of manifest.packs) {
    const { pack } = E.validatePack(readJson(entry.file));
    const keys = [
      ...E.packPhrases(pack).map(p => [E.speechKey(p), p]),
      ...E.packEnglish(pack).map(p => [E.enKey(p), p]),
      ...E.packEnglishSlow(pack).map(p => [E.enKey(p, true), p + ' (slow)']),
    ];
    for (const [key, phrase] of keys) {
      const rel = pack.audio[key];
      assert.ok(rel, `${entry.file}: no recording for "${phrase}" (run scripts/generate-lesson-audio.js)`);
      assert.ok(fs.existsSync(path.join(LESSONS_DIR, rel)), `${entry.file}: missing file ${rel}`);
    }
  }
});

test('ttsSpell respells only the word "bé" for the voice', () => {
  assert.equal(E.ttsSpell('bé học chữ, em bé'), 'be\u0301\u0301 học chữ, em be\u0301\u0301'.normalize('NFC'));
  assert.equal(E.ttsSpell('Bé giỏi'), 'Bé\u0301 giỏi');
  assert.equal(E.ttsSpell('bén, mé, ốc bé'), 'bén, mé, ốc bé\u0301');
  assert.equal(E.ttsSpell('xếp từ bé đến lớn'), 'xếp từ bé\u0301 đến lớn');
});

test('random lessons draw valid, non-repeating exercises within range', () => {
  const add = E.validateRandom({ type: 'arith', op: '+', count: 8, max: 10 });
  const sub = E.validateRandom({ type: 'arith', op: '-', count: 8, max: 10 });
  const sort = E.validateRandom({ type: 'sort', order: 'desc', count: 5, max: 10, size: [3, 5] });
  for (let run = 0; run < 50; run++) {
    const a = E.generateExercises(add);
    assert.equal(a.length, 8);
    assert.equal(new Set(a.map(e => e.question)).size, 8);
    a.forEach(e => assert.ok(e.answer >= 2 && e.answer <= 10 && e.choices.includes(e.answer)));
    E.generateExercises(sub).forEach(e => assert.ok(e.answer >= 0 && e.answer <= 9));
    const s = E.generateExercises(sort);
    assert.equal(s.length, 5);
    s.forEach(e => {
      assert.ok(e.numbers.length >= 3 && e.numbers.length <= 5);
      assert.equal(new Set(e.numbers).size, e.numbers.length);
      e.numbers.forEach(n => assert.ok(n >= 1 && n <= 10));
    });
  }
  assert.equal(E.allArithQuestions(add).length, 45);
  assert.equal(E.allArithQuestions(sub).length, 55);
  assert.equal(E.validateRandom({ type: 'arith', op: '*' }), null);
});

test('a random lesson gets new numbers each time it opens', () => {
  const lesson = { random: E.validateRandom({ type: 'arith', op: '+', count: 8, max: 10 }) };
  const sets = new Set(Array.from({ length: 5 }, () => E.lessonExercises(lesson).map(e => e.question).join('|')));
  assert.ok(sets.size > 1);
  const fixed = { exercises: [{ type: 'arith', question: '1 + 1' }] };
  assert.equal(E.lessonExercises(fixed), fixed.exercises);
});

test('number-list answers split into recordable parts', () => {
  assert.deepEqual(E.sequenceParts('10, 7, 3'), ['10', '7', '3']);
  assert.equal(E.sequenceParts('bé giỏi lắm'), null);
});

test('random pick lessons always have exactly one correct answer', () => {
  for (const mode of ['max', 'min']) {
    const spec = E.validateRandom({ type: 'pick', mode, count: 5, max: 10, size: [3, 4] });
    for (let run = 0; run < 50; run++) {
      const list = E.generateExercises(spec);
      assert.equal(list.length, 5);
      list.forEach(ex => {
        const v = E.validateExercise(ex);
        assert.ok(v, 'valid pick with a unique answer');
        assert.ok(ex.numbers.length >= 3 && ex.numbers.length <= 4);
      });
    }
  }
  assert.equal(E.validateRandom({ type: 'pick', mode: 'avg' }), null);
});

test('counting page types validate their answers', () => {
  const ok = ex => assert.ok(E.validateExercise(ex), JSON.stringify(ex));
  const bad = ex => assert.equal(E.validateExercise(ex), null, JSON.stringify(ex));
  ok({ type: 'count', groups: [{ emoji: '🍎', n: 3, choices: [2, 3, 4] }] });
  bad({ type: 'count', groups: [{ emoji: '🍎', n: 3, choices: [2, 4, 5] }] });      // answer missing
  ok({ type: 'count', ask: 'write', groups: [{ emoji: '🍎', n: 3 }] });
  bad({ type: 'count', layout: 'scene', groups: [{ emoji: '🍎', n: 1, choices: [1, 2] }, { emoji: '🍎', n: 2, choices: [1, 2] }] });
  ok({ type: 'match', groups: [{ emoji: '🍎', n: 3 }, { emoji: '🐶', n: 5 }], numbers: [5, 3] });
  bad({ type: 'match', groups: [{ emoji: '🍎', n: 3 }, { emoji: '🐶', n: 3 }] });   // two partners
  ok({ type: 'fill', sequence: [10, 9, 8, 7], blanks: [1, 2] });
  bad({ type: 'fill', sequence: [1, 2, 3], blanks: [0, 1, 2] });                    // nothing shown
  assert.equal(E.validateExercise({ type: 'odd', items: ['🍎', '🍎', '🐶', '🐶', '⭐'] }).answer, '⭐');
  bad({ type: 'odd', items: ['🍎', '🍎', '🐶', '⭐', '⭐', '🐱'] });                   // two singles
});

test('worksheet page types check their answers', () => {
  const v = ex => E.validateExercise(ex);
  assert.deepEqual(v({ type: 'compare', items: [{ left: '7 + 1', right: '5 + 3' }, { left: '0', right: '9' }] }).items.map(i => i.sign), ['=', '<']);
  assert.deepEqual(v({ type: 'calc', items: ['1 + □ = 3', '□ + 4 = 5', '2 + 1 + 5'] }).items.map(i => i.answer), [2, 1, 8]);
  assert.equal(v({ type: 'calc', items: ['7 + 1 □ 5 + 3'] }), null);                      // a comparison, not a sum
  assert.ok(v({ type: 'bond', items: [{ whole: 5, parts: [2, 3], hide: 0 }] }));
  assert.equal(v({ type: 'bond', items: [{ whole: 5, parts: [2, 2], hide: 0 }] }), null);  // parts must add up
  assert.equal(v({ type: 'listen', n: 4, choices: [1, 2, 3] }), null);                    // answer missing
  assert.equal(v({ type: 'dots', name: 'x', points: [[0, 0], [1, 1]] }), null);           // too few dots
  assert.equal(v({ type: 'pattern', sequence: ['🔴', '🔵', '🔴'], answer: '🔵', choices: ['🔴'] }), null);
  assert.equal(v({ type: 'shape', target: 'star', items: [{ kind: 'circle', color: '#f00' }] }), null); // nothing to find
  assert.equal(v({ type: 'odd', items: ['🍎', '🍎', '🍎', '🍎', '🍅'] }).mode, 'different');
});

test('every shipped page survives being validated twice (stored packs are re-read)', () => {
  const dir = path.join(__dirname, '..', 'web', 'lessons');
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  for (const entry of manifest.packs) {
    const pack = JSON.parse(fs.readFileSync(path.join(dir, entry.file), 'utf8'));
    for (const lesson of pack.lessons) for (const ex of lesson.exercises || []) { // random lessons have none
      const once = E.validateExercise(ex);
      assert.ok(once, `${entry.id}/${lesson.id}: invalid page`);
      assert.deepEqual(E.validateExercise(once), once, `${entry.id}/${lesson.id}: changes on re-read`);
    }
  }
});

test('english pages validate: say, hear (one right picture), chat (replies need match words)', () => {
  assert.deepEqual(E.validateExercise({ type: 'say', en: 'cat', vi: 'con mèo', emoji: '🐱' }),
    { type: 'say', en: 'cat', vi: 'con mèo', emoji: '🐱' });
  assert.equal(E.validateExercise({ type: 'say', en: 'cat' }), null);
  const hear = { type: 'hear', en: 'dog', choices: [{ en: 'cat', emoji: '🐱' }, { en: 'dog', emoji: '🐶' }] };
  assert.ok(E.validateExercise(hear));
  assert.equal(E.validateExercise({ ...hear, en: 'cow' }), null);
  assert.equal(E.validateExercise({ ...hear, choices: [{ en: 'dog', emoji: '🐶' }, { en: 'dog', emoji: '🐕' }] }), null);
  const chat = { type: 'chat', end: 'Bye!', steps: [{ bot: 'Hi?', replies: [{ say: 'Hello!', match: ['hello'], reply: 'Yay!' }] }] };
  assert.ok(E.validateExercise(chat));
  assert.equal(E.validateExercise({ ...chat, steps: [{ bot: 'Hi?', replies: [{ say: 'Hello!', reply: 'Yay!' }] }] }), null);
});

test('chatAnswer matches whole words, prefers more matches, then the general answer or "again"', () => {
  const step = E.validateExercise({ type: 'chat', end: 'Bye', steps: [{ bot: 'Do you like apples?', other: 'Okay!', replies: [
    { say: 'No', match: ['no', 'not', 'dont'], reply: "That's okay!" },
    { say: 'Yes', match: ['yes', 'i do', 'yeah'], reply: 'Yummy!' },
  ] }] }).steps[0];
  assert.equal(E.chatAnswer(step, 'Yes, I do!').text, 'Yummy!');
  assert.equal(E.chatAnswer(step, "No, I don't").text, "That's okay!");
  assert.equal(E.chatAnswer(step, 'I do not').text, "That's okay!");   // tie: earlier reply wins
  assert.equal(E.chatAnswer(step, 'I know').text, 'Okay!');            // "no" inside "know" is not a word
  assert.equal(E.chatAnswer(step, '   ').again, true);
  const noOther = { ...step, other: '' };
  assert.deepEqual(E.chatAnswer(noOther, 'banana'), { text: E.EN_PHRASES.again, matched: -1, again: true });
});

test('english packs list every English line for recording under en: keys', () => {
  const { pack } = E.validatePack(readJson('tieng-anh-noi.json'));
  const lines = E.packEnglish(pack);
  assert.ok(lines.includes(E.EN_PHRASES.again));
  for (const ex of pack.lessons.flatMap(l => l.exercises)) {
    assert.ok(lines.includes(ex.end));
    ex.steps.forEach(st => { assert.ok(lines.includes(st.bot)); st.replies.forEach(r => assert.ok(lines.includes(r.reply))); });
  }
  assert.equal(E.enKey('Hello!'), 'en:hello!');
  assert.equal(E.enKey('Hello!', true), 'enslow:hello!');
});

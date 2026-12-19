// Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../web/quiz-engine.js');

const ALL = Q.TYPES.map(t => t.id);

test('checkConfig rejects missing types, bad range and bad count', () => {
  assert.equal(Q.checkConfig({ types: ['add'], range: 10, count: 10 }), null);
  assert.match(Q.checkConfig({ types: [], range: 10, count: 10 }), /ít nhất 1/);
  assert.match(Q.checkConfig({ types: ['nope'], range: 10, count: 10 }), /không hợp lệ/);
  assert.match(Q.checkConfig({ types: ['add'], range: 15, count: 10 }), /Phạm vi/);
  assert.match(Q.checkConfig({ types: ['add'], range: 10, count: 0 }), /Số câu/);
});

test('buildQuiz is repeatable for a seed and spreads the chosen types evenly', () => {
  const cfg = { types: ['add', 'compare', 'max'], range: 10, count: 9 };
  assert.deepEqual(Q.buildQuiz(cfg, 42), Q.buildQuiz(cfg, 42));
  const qs = Q.buildQuiz(cfg, 7);
  assert.equal(qs.length, 9);
  for (const t of cfg.types) assert.equal(qs.filter(q => q.type === t).length, 3);
});

test('every generated question has a correct answer within the range', () => {
  for (const range of Q.RANGES) {
    for (let seed = 1; seed <= 60; seed++) {
      for (const q of Q.buildQuiz({ types: ALL, range, count: ALL.length }, seed)) {
        switch (q.type) {
          case 'add': assert.equal(q.answer, q.a + q.b); assert.ok(q.answer <= range); break;
          case 'sub': assert.equal(q.answer, q.a - q.b); assert.ok(q.answer >= 0 && q.a <= range); break;
          case 'addPic': assert.equal(q.answer, q.a + q.b); assert.ok(q.answer <= 10); break;
          case 'missing':
            if (q.form === 'sub') assert.equal(q.a - q.answer, q.c);
            else assert.equal(q.a + q.answer, q.c);
            assert.ok(q.answer >= 0 && q.c <= range);
            break;
          case 'compare': {
            const v = s => s.split('+').reduce((a, x) => a + Number(x), 0);
            const l = v(q.left), r = v(q.right);
            assert.equal(q.answer, l > r ? '>' : l < r ? '<' : '=');
            assert.ok(l <= range && r <= range);
            break;
          }
          case 'max': case 'min':
            assert.equal(new Set(q.choices).size, 4);
            assert.equal(q.answer, (q.type === 'max' ? Math.max : Math.min)(...q.choices));
            break;
          case 'count': assert.equal(q.answer, q.n); assert.ok(q.n >= 1 && q.n <= range); break;
          case 'neighbor':
            assert.equal(q.answer, q.dir === 'before' ? q.n - 1 : q.n + 1);
            assert.ok(q.answer >= 0 && q.answer <= range);
            break;
          default: assert.fail('unknown type ' + q.type);
        }
        assert.notEqual(Q.questionText(q), '');
      }
    }
  }
});

test('grade counts right answers, scores out of 10 and treats blanks as wrong', () => {
  const qs = [{ type: 'add', answer: 3 }, { type: 'compare', answer: '>' }, { type: 'max', answer: 9 }, { type: 'add', answer: 0 }];
  const r = Q.grade(qs, [3, '>', 8, null]);
  assert.deepEqual(r.marks, [true, true, false, false]);
  assert.equal(r.correct, 2);
  assert.equal(r.score, 5);
  assert.equal(r.stars, 1);
  assert.equal(Q.grade(qs, [3, '>', 9, 0]).stars, 3);
  assert.equal(Q.grade([{ answer: 1 }, { answer: 1 }, { answer: 1 }], [1, 0, 0]).score, 3.3);
});

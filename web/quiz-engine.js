// ════════════════════════════════════════════════════════
//  QUIZ ENGINE — pure logic, no DOM.
//  Builds a random math test from the question types a parent picks,
//  and grades the child's answers once the test is handed in.
//  Loaded as a classic <script> (global QuizEngine) and by node tests.
// ════════════════════════════════════════════════════════
(function (root) {
  'use strict';

  const EMOJI = ['🍎', '🐟', '⭐', '🌸', '🚗', '🐤', '🍓', '🎈', '🐞', '🍌'];

  // answer kind → how the child answers: 'number' (keypad), 'sign' (> < =), 'choice' (tap a number).
  const TYPES = [
    { id: 'add', label: 'Phép cộng', icon: '➕', kind: 'number', prompt: 'Bé tính rồi điền số nhé' },
    { id: 'sub', label: 'Phép trừ', icon: '➖', kind: 'number', prompt: 'Bé tính rồi điền số nhé' },
    { id: 'addPic', label: 'Cộng bằng hình', icon: '🍎', kind: 'number', prompt: 'Bé đếm tất cả rồi điền số nhé' },
    { id: 'missing', label: 'Điền số vào ô', icon: '🔲', kind: 'number', prompt: 'Bé điền số còn thiếu vào ô nhé' },
    { id: 'compare', label: 'Điền dấu > < =', icon: '⚖️', kind: 'sign', prompt: 'Bé chọn dấu lớn hơn, bé hơn hoặc bằng nhé' },
    { id: 'max', label: 'Chọn số lớn nhất', icon: '🔝', kind: 'choice', prompt: 'Chọn số lớn nhất' },
    { id: 'min', label: 'Chọn số bé nhất', icon: '🔻', kind: 'choice', prompt: 'Chọn số bé nhất' },
    { id: 'count', label: 'Đếm hình', icon: '🔢', kind: 'number', prompt: 'Bé đếm rồi điền số nhé' },
    { id: 'neighbor', label: 'Số liền trước, liền sau', icon: '↔️', kind: 'number', prompt: 'Bé điền số liền trước hoặc liền sau nhé' },
  ];
  const TYPE = Object.fromEntries(TYPES.map(t => [t.id, t]));
  const RANGES = [10, 20];
  const COUNTS = [5, 10, 15, 20];

  // Small seeded generator so a test can be rebuilt from its seed (and tests are repeatable).
  function rng(seed) {
    let a = seed >>> 0;
    const R = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = (lo, hi) => lo + Math.floor(R() * (hi - lo + 1));
    const pick = list => list[Math.floor(R() * list.length)];
    const shuffle = list => {
      const a2 = list.slice();
      for (let i = a2.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a2[i], a2[j]] = [a2[j], a2[i]]; }
      return a2;
    };
    return { R, int, pick, shuffle };
  }

  const sign = (l, r) => (l > r ? '>' : l < r ? '<' : '=');

  // One question of `type` with numbers up to `max`. Every question carries its `answer`.
  function makeQuestion(type, max, g) {
    switch (type) {
      case 'add': {
        const a = g.int(0, max), b = g.int(0, max - a);
        return { type, a, b, op: '+', answer: a + b };
      }
      case 'sub': {
        const a = g.int(1, max), b = g.int(0, a);
        return { type, a, b, op: '-', answer: a - b };
      }
      case 'addPic': {
        const lim = Math.min(max, 10);
        const a = g.int(1, lim - 1), b = g.int(1, lim - a);
        return { type, a, b, emoji: g.pick(EMOJI), answer: a + b };
      }
      case 'missing': {
        // a + □ = c, □ + b = c or a − □ = c: the box is the answer.
        const form = g.pick(['add-right', 'add-left', 'sub']);
        if (form === 'sub') {
          const a = g.int(1, max), x = g.int(0, a);
          return { type, form, a, c: a - x, answer: x };
        }
        const c = g.int(1, max), x = g.int(0, c);
        return { type, form, a: c - x, c, answer: x };
      }
      case 'compare': {
        // Half plain numbers (7 ○ 5), half a sum against a number (3 + 4 ○ 6).
        if (g.R() < 0.5) {
          const l = g.int(0, max), r = g.R() < 0.2 ? l : g.int(0, max);
          return { type, left: String(l), right: String(r), answer: sign(l, r) };
        }
        const a = g.int(0, max), b = g.int(0, max - a), r = g.R() < 0.25 ? a + b : g.int(0, max);
        return { type, left: `${a} + ${b}`, right: String(r), answer: sign(a + b, r) };
      }
      case 'max':
      case 'min': {
        const nums = g.shuffle(Array.from({ length: max + 1 }, (_, i) => i)).slice(0, 4);
        return { type, choices: nums, answer: type === 'max' ? Math.max(...nums) : Math.min(...nums) };
      }
      case 'count': {
        const n = g.int(1, max);
        return { type, n, emoji: g.pick(EMOJI), answer: n };
      }
      case 'neighbor': {
        const dir = g.pick(['before', 'after']);
        const n = dir === 'before' ? g.int(1, max) : g.int(0, max - 1);
        return { type, dir, n, answer: dir === 'before' ? n - 1 : n + 1 };
      }
      default:
        throw new Error('Loại bài không hỗ trợ: ' + type);
    }
  }

  // Validates a parent's settings; returns an error message (Vietnamese) or null.
  function checkConfig(cfg) {
    if (!cfg || !Array.isArray(cfg.types) || !cfg.types.length) return 'Chọn ít nhất 1 loại bài';
    if (cfg.types.some(t => !TYPE[t])) return 'Có loại bài không hợp lệ';
    if (!RANGES.includes(cfg.range)) return 'Phạm vi số không hợp lệ';
    if (!Number.isInteger(cfg.count) || cfg.count < 1 || cfg.count > 30) return 'Số câu phải từ 1 đến 30';
    return null;
  }

  // A whole test: types spread evenly (round-robin), then shuffled. No two identical
  // questions in a row of the same test.
  function buildQuiz(cfg, seed) {
    const err = checkConfig(cfg);
    if (err) throw new Error(err);
    const g = rng(seed);
    const order = g.shuffle(Array.from({ length: cfg.count }, (_, i) => cfg.types[i % cfg.types.length]));
    const seen = new Set();
    return order.map(type => {
      let q;
      for (let tries = 0; tries < 20; tries++) {
        q = makeQuestion(type, cfg.range, g);
        if (!seen.has(JSON.stringify(q))) break;
      }
      seen.add(JSON.stringify(q));
      return q;
    });
  }

  // Answers are compared as given: numbers for 'number'/'choice', '>' '<' '=' for 'sign'.
  const isCorrect = (q, given) => given !== null && given !== undefined && given === q.answer;

  // { correct, total, score (out of 10, one decimal), stars 0–3, marks: [true|false] }
  function grade(questions, answers) {
    const marks = questions.map((q, i) => isCorrect(q, answers[i]));
    const correct = marks.filter(Boolean).length, total = questions.length;
    const ratio = total ? correct / total : 0;
    return {
      correct, total, marks,
      score: Math.round(ratio * 100) / 10,
      stars: ratio >= 0.9 ? 3 : ratio >= 0.7 ? 2 : ratio >= 0.5 ? 1 : 0,
    };
  }

  // Text of a question as shown in the review list, e.g. "3 + □ = 7", "7 ○ 5".
  function questionText(q) {
    switch (q.type) {
      case 'add': case 'sub': return `${q.a} ${q.op === '-' ? '−' : '+'} ${q.b} = ?`;
      case 'addPic': return `${q.emoji}×${q.a} + ${q.emoji}×${q.b} = ?`;
      case 'missing':
        return q.form === 'sub' ? `${q.a} − □ = ${q.c}` : q.form === 'add-left' ? `□ + ${q.a} = ${q.c}` : `${q.a} + □ = ${q.c}`;
      case 'compare': return `${q.left} ○ ${q.right}`;
      case 'max': return 'Số lớn nhất: ' + q.choices.join(', ');
      case 'min': return 'Số bé nhất: ' + q.choices.join(', ');
      case 'count': return `Đếm ${q.emoji}`;
      case 'neighbor': return q.dir === 'before' ? `Số liền trước của ${q.n}` : `Số liền sau của ${q.n}`;
      default: return '';
    }
  }

  const api = { TYPES, TYPE, RANGES, COUNTS, rng, makeQuestion, checkConfig, buildQuiz, isCorrect, grade, questionText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QuizEngine = api;
})(typeof self !== 'undefined' ? self : this);

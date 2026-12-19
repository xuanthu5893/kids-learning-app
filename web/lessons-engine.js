// ════════════════════════════════════════════════════════
//  LESSON ENGINE — pure logic, no DOM.
//  Validates lesson packs downloaded from the server and answers
//  "is this step correct?" for every exercise type.
//  Loaded as a classic <script> (global LessonEngine) and by node tests.
// ════════════════════════════════════════════════════════
(function (root) {
  'use strict';

  const SUBJECTS = ['chu', 'toan', 'anh'];
  const isStr = v => typeof v === 'string' && v.trim() !== '';
  const isInt = v => Number.isInteger(v);
  const strList = v => Array.isArray(v) && v.length > 0 && v.every(isStr);
  const intList = v => Array.isArray(v) && v.length > 1 && v.every(isInt);

  // Parses "3 + 2" or "7 - 4" (also "3+2=?") and returns the result, or null.
  function evalArith(question) {
    if (!isStr(question)) return null;
    const m = question.replace(/=\s*\?$/, '').match(/^\s*(\d+)\s*([+\-−])\s*(\d+)\s*$/);
    if (!m) return null;
    const a = Number(m[1]), b = Number(m[3]);
    return m[2] === '+' ? a + b : a - b;
  }

  // Value of "7", "3 + 2" or "6 - 1 + 2" (whole numbers, + and − only), or null.
  function evalExpr(text) {
    if (!isStr(text)) return null;
    const t = text.replace(/−/g, '-').trim();
    if (!/^\d+(\s*[+\-]\s*\d+)*$/.test(t)) return null;
    const parts = t.match(/[+\-]|\d+/g);
    let v = Number(parts[0]);
    for (let i = 1; i < parts.length; i += 2) v = parts[i] === '+' ? v + Number(parts[i + 1]) : v - Number(parts[i + 1]);
    return v;
  }

  // A calculation row: "1 + 2" (answer after =), "2 + 1 + 5", or "1 + □ = 3" (answer in the box).
  // Returns { left, right, answer } where the box is shown in place of the answer, or null.
  function parseCalc(text) {
    if (!isStr(text)) return null;
    const t = text.replace(/=\s*\??\s*$/, '').trim();
    if (!t.includes('□')) {
      const v = evalExpr(t);
      return v === null || v < 0 ? null : { left: t, right: '□', answer: v };
    }
    const m = t.match(/^(.*)=(.*)$/);
    if (!m || (t.match(/□/g) || []).length !== 1) return null;
    const [lhs, rhs] = [m[1].trim(), m[2].trim()];
    const side = lhs.includes('□') ? lhs : rhs, other = side === lhs ? rhs : lhs;
    const total = evalExpr(other);
    if (total === null) return null;
    for (let x = 0; x <= 20; x++) { // small numbers only: try each value in the box
      if (evalExpr(side.replace('□', String(x))) === total) return { left: lhs, right: rhs, answer: x };
    }
    return null;
  }

  const SHAPES = { circle: 'hình tròn', square: 'hình vuông', triangle: 'hình tam giác', rect: 'hình chữ nhật', star: 'ngôi sao', heart: 'trái tim' };

  // Each validator returns a normalized exercise, or null when the data is unusable.
  const VALIDATORS = {
    letter(ex) {
      if (!isStr(ex.letter)) return null;
      return { type: 'letter', letter: ex.letter, say: isStr(ex.say) ? ex.say : ex.letter };
    },
    word(ex) {
      if (!strList(ex.parts)) return null;
      const word = isStr(ex.word) ? ex.word : ex.parts.join('');
      const extra = strList(ex.extra) ? ex.extra : [];
      return { type: 'word', word, parts: ex.parts.slice(), extra, emoji: isStr(ex.emoji) ? ex.emoji : '' };
    },
    sentence(ex) {
      if (!strList(ex.words) || ex.words.length < 2) return null;
      return { type: 'sentence', words: ex.words.slice(), emoji: isStr(ex.emoji) ? ex.emoji : '' };
    },
    sort(ex) {
      if (!intList(ex.numbers)) return null;
      return { type: 'sort', numbers: ex.numbers.slice(), order: ex.order === 'desc' ? 'desc' : 'asc' };
    },
    pick(ex) {
      if (!intList(ex.numbers) || (ex.mode !== 'max' && ex.mode !== 'min')) return null;
      const target = ex.mode === 'max' ? Math.max(...ex.numbers) : Math.min(...ex.numbers);
      // The answer must be unique, otherwise two buttons would both be "correct".
      if (ex.numbers.filter(n => n === target).length !== 1) return null;
      return { type: 'pick', numbers: ex.numbers.slice(), mode: ex.mode };
    },
    arith(ex) {
      const computed = evalArith(ex.question);
      if (computed === null || computed < 0) return null;
      if (ex.answer !== undefined && ex.answer !== computed) return null;
      let choices = Array.isArray(ex.choices) && ex.choices.every(isInt) ? [...new Set(ex.choices)] : null;
      if (choices && !choices.includes(computed)) return null;
      const out = {
        type: 'arith',
        question: ex.question.replace(/=\s*\?$/, '').trim(),
        answer: computed,
        choices: choices || makeChoices(computed),
      };
      if (isStr(ex.emoji)) out.emoji = ex.emoji; // show the numbers as pictures too
      return out;
    },
  };

  // ── Counting worksheets (one exercise = one page) ──────
  const isCount = v => isInt(v) && v >= 0 && v <= 20;
  const groupList = (v, lo, hi) => Array.isArray(v) && v.length >= lo && v.length <= hi &&
    v.every(g => g && isStr(g.emoji) && isCount(g.n) && g.n > 0);
  Object.assign(VALIDATORS, {
    // Count each group of pictures. ask "choose": tap the right number among `choices`;
    // ask "write": put the number in a box (number pad). layout "scene": all groups scattered
    // in one picture instead of one cell per group.
    count(ex) {
      if (!groupList(ex.groups, 1, 6)) return null;
      const ask = ex.ask === 'write' ? 'write' : 'choose';
      const groups = [];
      for (const g of ex.groups) {
        let choices = null;
        if (ask === 'choose') {
          if (!Array.isArray(g.choices) || !g.choices.every(isCount)) return null;
          choices = [...new Set(g.choices)];
          if (!choices.includes(g.n) || choices.length < 2) return null;
        }
        groups.push({ emoji: g.emoji, n: g.n, choices });
      }
      if (ex.layout === 'scene' && new Set(groups.map(g => g.emoji)).size !== groups.length) return null;
      return { type: 'count', ask, layout: ex.layout === 'scene' ? 'scene' : 'cells', groups };
    },
    // Match each group of pictures with its number; numbers must differ so each has one partner.
    match(ex) {
      if (!groupList(ex.groups, 2, 6)) return null;
      const ns = ex.groups.map(g => g.n);
      if (new Set(ns).size !== ns.length) return null;
      const numbers = Array.isArray(ex.numbers) ? ex.numbers : ns.slice().sort((a, b) => a - b);
      if (numbers.length !== ns.length || !ns.every(n => numbers.includes(n))) return null;
      return { type: 'match', groups: ex.groups.map(g => ({ emoji: g.emoji, n: g.n })), numbers: numbers.slice() };
    },
    // A number line with gaps to fill (counting on or back).
    fill(ex) {
      if (!Array.isArray(ex.sequence) || ex.sequence.length < 3 || !ex.sequence.every(isCount)) return null;
      if (!Array.isArray(ex.blanks) || !ex.blanks.length) return null;
      const blanks = [...new Set(ex.blanks)].sort((a, b) => a - b);
      if (!blanks.every(i => isInt(i) && i >= 0 && i < ex.sequence.length) || blanks.length >= ex.sequence.length) return null;
      return { type: 'fill', sequence: ex.sequence.slice(), blanks, emoji: isStr(ex.emoji) ? ex.emoji : '' };
    },
    // Find the picture without a pair: exactly one item appears once, every other twice.
    odd(ex) {
      if (!Array.isArray(ex.items) || ex.items.length < 5 || !ex.items.every(isStr)) return null;
      const freq = {};
      ex.items.forEach(e => { freq[e] = (freq[e] || 0) + 1; });
      const singles = Object.keys(freq).filter(e => freq[e] === 1);
      // Others come in pairs ("no pair" pages) or are all the same ("the different one").
      const kinds = Object.keys(freq).length;
      if (singles.length !== 1 || !(kinds === 2 || Object.values(freq).every(c => c === 1 || c === 2))) return null;
      return { type: 'odd', items: ex.items.slice(), answer: singles[0], mode: kinds === 2 ? 'different' : 'pairs' };
    },
    // A page of comparisons: fill > < = between two numbers or sums.
    compare(ex) {
      if (!Array.isArray(ex.items) || !ex.items.length || ex.items.length > 10) return null;
      const items = [];
      for (const it of ex.items) {
        const a = it && evalExpr(it.left), b = it && evalExpr(it.right);
        if (a === null || b === null || a < 0 || b < 0) return null;
        items.push({ left: it.left.trim(), right: it.right.trim(), sign: a > b ? '>' : a < b ? '<' : '=' });
      }
      return { type: 'compare', items };
    },
    // A page of calculations, each answered with the number pad.
    calc(ex) {
      if (!Array.isArray(ex.items) || !ex.items.length || ex.items.length > 10) return null;
      // Rows are text as printed, or the stored form { left, right, answer } read back.
      const items = ex.items.map(it => (typeof it === 'string' ? parseCalc(it)
        : it && isStr(it.left) && isStr(it.right) ? parseCalc(`${it.left} = ${it.right}`) : null));
      if (items.some(x => !x)) return null;
      return { type: 'calc', items };
    },
    // Number bonds: whole = a + b, one of the three hidden (0 whole, 1 first part, 2 second part).
    bond(ex) {
      if (!Array.isArray(ex.items) || !ex.items.length || ex.items.length > 4) return null;
      const items = [];
      for (const it of ex.items) {
        if (!it || !isCount(it.whole) || !Array.isArray(it.parts) || it.parts.length !== 2 || !it.parts.every(isCount)) return null;
        if (it.parts[0] + it.parts[1] !== it.whole || ![0, 1, 2].includes(it.hide)) return null;
        items.push({ whole: it.whole, parts: it.parts.slice(), hide: it.hide });
      }
      return { type: 'bond', items };
    },
    // Hear a number, tap it.
    listen(ex) {
      if (!isCount(ex.n) || !Array.isArray(ex.choices) || !ex.choices.every(isCount) || !ex.choices.includes(ex.n)) return null;
      return { type: 'listen', n: ex.n, choices: [...new Set(ex.choices)] };
    },
    // Join numbered dots in order to make a picture (points in 0–1 page fractions).
    dots(ex) {
      const ok = Array.isArray(ex.points) && ex.points.length >= 3 && ex.points.length <= 30 &&
        ex.points.every(p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && v >= 0 && v <= 1));
      if (!ok || !isStr(ex.name)) return null;
      return { type: 'dots', name: ex.name, emoji: isStr(ex.emoji) ? ex.emoji : '', points: ex.points.map(p => p.slice()), closed: ex.closed !== false };
    },
    // What comes next in the row.
    pattern(ex) {
      if (!Array.isArray(ex.sequence) || ex.sequence.length < 3 || !ex.sequence.every(isStr)) return null;
      if (!isStr(ex.answer) || !Array.isArray(ex.choices) || !ex.choices.includes(ex.answer) || ex.choices.length < 2) return null;
      return { type: 'pattern', sequence: ex.sequence.slice(), answer: ex.answer, choices: ex.choices.slice() };
    },
    // Tap every shape of one kind.
    shape(ex) {
      if (!SHAPES[ex.target] || !Array.isArray(ex.items) || !ex.items.every(it => it && SHAPES[it.kind] && isStr(it.color))) return null;
      if (!ex.items.some(it => it.kind === ex.target)) return null;
      return { type: 'shape', target: ex.target, items: ex.items.map(it => ({ kind: it.kind, color: it.color })) };
    },
    // English: hear a word or sentence and say it after the recording (no microphone).
    say(ex) {
      if (!isStr(ex.en) || !isStr(ex.emoji)) return null;
      return { type: 'say', en: ex.en.trim(), vi: isStr(ex.vi) ? ex.vi.trim() : '', emoji: ex.emoji };
    },
    // English: hear a word or sentence, tap its picture.
    hear(ex) {
      const ok = isStr(ex.en) && Array.isArray(ex.choices) && ex.choices.length >= 2 && ex.choices.length <= 4 &&
        ex.choices.every(c => c && isStr(c.en) && isStr(c.emoji)) &&
        ex.choices.filter(c => c.en === ex.en).length === 1 &&
        new Set(ex.choices.map(c => c.emoji)).size === ex.choices.length;
      if (!ok) return null;
      return { type: 'hear', en: ex.en, choices: ex.choices.map(c => ({ en: c.en, emoji: c.emoji })) };
    },
    // English: a scripted talk with a friendly bot. Each step: the bot asks, the child answers
    // by voice or by tapping a suggested reply; the bot answers the reply it recognised.
    chat(ex) {
      const reply = r => r && isStr(r.say) && isStr(r.reply) && strList(r.match);
      const step = st => st && isStr(st.bot) && Array.isArray(st.replies) && st.replies.length > 0 && st.replies.every(reply);
      if (!isStr(ex.end) || !Array.isArray(ex.steps) || !ex.steps.length || !ex.steps.every(step)) return null;
      return {
        type: 'chat', bot: isStr(ex.bot) ? ex.bot : '🐻', name: isStr(ex.name) ? ex.name : 'Teddy', end: ex.end,
        steps: ex.steps.map(st => ({
          bot: st.bot, vi: isStr(st.vi) ? st.vi : '', other: isStr(st.other) ? st.other : '',
          replies: st.replies.map(r => ({ say: r.say, emoji: isStr(r.emoji) ? r.emoji : '', match: r.match.map(m => m.toLowerCase()), reply: r.reply })),
        })),
      };
    },
  });

  // ── English talk ─────────────────────────────────────────
  const EN_PHRASES = { again: 'Sorry, can you say it again?' };
  const normEn = t => ' ' + String(t).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';

  // Which suggested reply the child's words match: the one with the most matched keywords
  // (whole words or phrases), earlier replies winning ties. -1 if none matches.
  function chatMatch(step, said) {
    const text = normEn(said);
    let best = -1, bestHits = 0;
    step.replies.forEach((r, i) => {
      const hits = r.match.filter(m => text.includes(normEn(m))).length;
      if (hits > bestHits) { best = i; bestHits = hits; }
    });
    return best;
  }

  // The bot's answer to what the child said: { text, matched, again }.
  // Unrecognised words get the step's general answer, or a request to say it again.
  function chatAnswer(step, said) {
    const i = chatMatch(step, said);
    if (i >= 0) return { text: step.replies[i].reply, matched: i, again: false };
    if (step.other && normEn(said).trim()) return { text: step.other, matched: -1, again: false };
    return { text: EN_PHRASES.again, matched: -1, again: true };
  }

  // Three to four nearby, non-negative, distinct options that include the answer.
  function makeChoices(answer) {
    const set = new Set([answer]);
    for (const d of [1, -1, 2, -2, 3]) {
      if (set.size >= 4) break;
      if (answer + d >= 0) set.add(answer + d);
    }
    return [...set].sort((a, b) => a - b);
  }

  function validateExercise(ex) {
    if (!ex || typeof ex !== 'object' || !VALIDATORS[ex.type]) return null;
    return VALIDATORS[ex.type](ex);
  }

  // ── Random lessons ─────────────────────────────────────
  // A lesson may give `random` instead of fixed `exercises`; new numbers are drawn every
  // time the lesson opens:
  //   { "type": "sort",  "order": "asc"|"desc", "count": 5, "max": 10, "size": [3, 5] }
  //   { "type": "pick",  "mode": "max"|"min",   "count": 5, "max": 10, "size": [3, 4] }
  //   { "type": "arith", "op": "+"|"-",         "count": 8, "max": 10 }
  // sort, pick: `size` distinct numbers from 1..max (distinct, so a pick answer is unique). arith "+": a, b ≥ 1 and a + b ≤ max;
  // arith "-": 1 ≤ b ≤ a ≤ max (results never negative).
  const clampInt = (v, lo, hi, dflt) => (isInt(v) ? Math.min(hi, Math.max(lo, v)) : dflt);

  function validateRandom(r) {
    if (!r || typeof r !== 'object') return null;
    const count = clampInt(r.count, 1, 20, 5);
    if (r.type === 'sort' || (r.type === 'pick' && (r.mode === 'max' || r.mode === 'min'))) {
      const max = clampInt(r.max, 3, 20, 10);
      const size = Array.isArray(r.size) ? r.size : [3, 4];
      const lo = clampInt(size[0], 2, max, 3), hi = clampInt(size[1], lo, max, lo);
      const kind = r.type === 'sort' ? { order: r.order === 'desc' ? 'desc' : 'asc' } : { mode: r.mode };
      return { type: r.type, ...kind, count, max, size: [lo, hi] };
    }
    if (r.type === 'arith' && (r.op === '+' || r.op === '-')) {
      return { type: 'arith', op: r.op, count, max: clampInt(r.max, 2, 20, 10) };
    }
    return null;
  }

  // Every question a random arithmetic lesson can ask.
  function allArithQuestions(spec) {
    const out = [];
    for (let a = 1; a <= spec.max; a++) {
      for (let b = 1; b <= spec.max; b++) {
        if (spec.op === '+' ? a + b <= spec.max : b <= a) out.push(`${a} ${spec.op} ${b}`);
      }
    }
    return out;
  }

  function shuffled(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // A fresh set of exercises for a random lesson (no question repeated within one set).
  function generateExercises(spec, rng = Math.random) {
    if (spec.type === 'arith') {
      return shuffled(allArithQuestions(spec), rng).slice(0, spec.count)
        .map(question => validateExercise({ type: 'arith', question }));
    }
    const pool = Array.from({ length: spec.max }, (_, i) => i + 1);
    const out = [], seen = new Set();
    for (let tries = 0; out.length < spec.count && tries < spec.count * 20; tries++) {
      const size = spec.size[0] + Math.floor(rng() * (spec.size[1] - spec.size[0] + 1));
      const numbers = shuffled(pool, rng).slice(0, size);
      const key = numbers.slice().sort((a, b) => a - b).join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(spec.type === 'sort' ? { type: 'sort', order: spec.order, numbers } : { type: 'pick', mode: spec.mode, numbers });
    }
    return out;
  }

  // The exercises to play for a lesson: drawn anew for random lessons.
  function lessonExercises(lesson, rng) {
    return lesson.random ? generateExercises(lesson.random, rng) : lesson.exercises;
  }

  // Returns { pack, skipped } or throws when the pack itself is unusable.
  // Bad exercises are skipped (a typo in one item must not break the whole pack).
  function validatePack(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('Gói bài không hợp lệ');
    if (!isStr(raw.id) || !isStr(raw.title)) throw new Error('Gói bài thiếu id hoặc tên');
    if (!SUBJECTS.includes(raw.subject)) throw new Error('Môn học không hợp lệ: ' + raw.subject);
    if (!isInt(raw.version)) throw new Error('Gói bài thiếu version');
    let skipped = 0;
    const lessons = (Array.isArray(raw.lessons) ? raw.lessons : []).map((l, i) => {
      if (!l || !isStr(l.title)) { skipped++; return null; }
      const id = isStr(l.id) ? l.id : raw.id + '-' + i, icon = isStr(l.icon) ? l.icon : '📘';
      if (l.random !== undefined) {
        const random = validateRandom(l.random);
        if (!random) { skipped++; return null; }
        // `exercises` holds one sample set so lists can show how many questions there are.
        return { id, title: l.title, icon, random, exercises: generateExercises(random) };
      }
      const exercises = (Array.isArray(l.exercises) ? l.exercises : []).map(ex => {
        const v = validateExercise(ex);
        if (!v) skipped++;
        return v;
      }).filter(Boolean);
      if (!exercises.length) return null;
      return { id, title: l.title, icon, exercises };
    }).filter(Boolean);
    if (!lessons.length) throw new Error('Gói bài không có bài học nào dùng được');
    // Recorded audio: { speechKey: "audio/<name>.m4a" }. Only plain relative paths are kept.
    const audio = {};
    if (raw.audio && typeof raw.audio === 'object') {
      for (const [k, v] of Object.entries(raw.audio)) {
        if (isStr(k) && typeof v === 'string' && /^audio\/[a-z0-9-]+\.m4a$/.test(v)) audio[k] = v;
      }
    }
    return { pack: { id: raw.id, title: raw.title, subject: raw.subject, version: raw.version, lessons, audio }, skipped };
  }

  // Which packs from the server manifest are missing locally or have a different version.
  function packsToDownload(localPacks, manifest) {
    const list = manifest && Array.isArray(manifest.packs) ? manifest.packs : [];
    return list.filter(p => isStr(p.id) && isStr(p.file) && isInt(p.version))
      .filter(p => !localPacks[p.id] || localPacks[p.id].version !== p.version);
  }

  // The order in which tiles must be tapped for sequence exercises.
  function expectedSequence(ex) {
    if (ex.type === 'word') return ex.parts.slice();
    if (ex.type === 'sentence') return ex.words.slice();
    if (ex.type === 'sort') {
      const s = ex.numbers.slice().sort((a, b) => a - b);
      return (ex.order === 'desc' ? s.reverse() : s).map(String);
    }
    return [];
  }

  // Tiles shown to the child: correct pieces (+ distractors for words), shuffled.
  function buildTiles(ex, rand) {
    const texts = ex.type === 'word' ? ex.parts.concat(ex.extra)
      : ex.type === 'sentence' ? ex.words
      : ex.type === 'sort' ? ex.numbers.map(String) : [];
    return shuffleUnsolved(texts.map((text, id) => ({ id, text })), expectedSequence(ex), rand);
  }

  // Fisher–Yates; reshuffles (bounded) when the result is already the solved order.
  function shuffleUnsolved(items, solved, rand) {
    rand = rand || Math.random;
    let out = items;
    for (let tries = 0; tries < 10; tries++) {
      out = items.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      const prefix = out.slice(0, solved.length).map(t => t.text);
      if (solved.length < 2 || prefix.join('\u0000') !== solved.join('\u0000')) break;
    }
    return out;
  }

  // Step check for sequence exercises: is `text` the piece expected at position `pos`?
  // Compares text, so duplicate pieces (e.g. two "a") are interchangeable.
  function checkStep(expected, pos, text) {
    return pos < expected.length && expected[pos] === text;
  }

  // Whole-answer check for drag exercises (sort, word, sentence): returns every position
  // whose piece is wrong or missing, including extra pieces past the end
  // (empty array = solved). Compares text, so equal pieces are interchangeable.
  function wrongPositions(ex, texts) {
    const expected = expectedSequence(ex);
    const out = [];
    for (let i = 0; i < Math.max(texts.length, expected.length); i++) {
      if (texts[i] !== expected[i]) out.push(i);
    }
    return out;
  }

  function pickAnswer(ex) {
    return ex.mode === 'max' ? Math.max(...ex.numbers) : Math.min(...ex.numbers);
  }

  function checkChoice(ex, value) {
    if (ex.type === 'pick') return value === pickAnswer(ex);
    if (ex.type === 'arith') return value === ex.answer;
    return false;
  }

  // ── Speech ─────────────────────────────────────────────
  // Every sentence the lesson player says, in one place, so the audio generator
  // (scripts/generate-lesson-audio.js) records exactly what the app will ask for.
  const PHRASES = {
    retry: 'Chưa đúng rồi, bé thử lại nhé',
    finish: 'Hoàn thành! Bé giỏi lắm!',
    trayWord: 'Kéo chữ vào đây nhé',
    traySentence: 'Kéo từ vào đây nhé',
    voiceTest: 'Bé học chữ. Bé giỏi lắm!',
  };

  const sayMath = text => text.replace(/\+/g, ' cộng ').replace(/[-−]/g, ' trừ ').replace(/=/g, ' bằng ')
    .replace(/\s+/g, ' ').trim();

  // { prompt, done }: what is said when the exercise opens and when it is solved.
  function speechFor(ex) {
    switch (ex.type) {
      case 'letter': return { prompt: ex.say, done: null };
      case 'word': return { prompt: 'Bé kéo chữ để ghép thành: ' + ex.word + ', rồi bấm kiểm tra nhé', done: ex.word };
      case 'sentence': return { prompt: 'Bé kéo các từ để ghép thành câu: ' + ex.words.join(' ') + ', rồi bấm kiểm tra nhé', done: ex.words.join(' ') };
      case 'sort': return {
        prompt: 'Bé kéo các số để xếp từ ' + (ex.order === 'desc' ? 'lớn đến bé' : 'bé đến lớn') + ', rồi bấm kiểm tra nhé',
        done: expectedSequence(ex).join(', '),
      };
      case 'pick': return { prompt: ex.mode === 'max' ? 'Chọn số lớn nhất' : 'Chọn số bé nhất', done: String(pickAnswer(ex)) };
      case 'arith': return { prompt: sayMath(ex.question) + ' bằng mấy?', done: sayMath(ex.question + ' = ' + ex.answer) };
      case 'count': return {
        prompt: ex.layout === 'scene' ? 'Bé đếm từng loại hình trong tranh nhé'
          : ex.ask === 'write' ? 'Bé đếm rồi điền số vào ô nhé' : 'Bé đếm rồi chọn số đúng nhé',
        done: null,
      };
      case 'match': return { prompt: 'Bé đếm rồi nối với số đúng nhé', done: null };
      case 'fill': return { prompt: 'Bé điền số còn thiếu nhé', done: ex.sequence.join(', ') };
      case 'odd': return { prompt: ex.mode === 'different' ? 'Bé tìm hình khác nhé' : 'Bé tìm hình không có đôi nhé', done: null };
      case 'compare': return { prompt: 'Bé điền dấu lớn hơn, bé hơn hoặc bằng nhé', done: null };
      case 'calc': return { prompt: 'Bé tính rồi điền số vào ô nhé', done: null };
      case 'bond': return { prompt: 'Bé điền số còn thiếu vào sơ đồ tách gộp nhé', done: null };
      case 'listen': return { prompt: 'Bé tìm số ' + ex.n, done: String(ex.n) };
      case 'dots': return { prompt: 'Bé nối các số theo thứ tự, bắt đầu từ số 1 nhé', done: ex.name };
      case 'pattern': return { prompt: 'Bé tìm hình tiếp theo nhé', done: null };
      case 'shape': return { prompt: 'Bé tìm tất cả ' + SHAPES[ex.target] + ' nhé', done: null };
      case 'say': return { prompt: 'Bé nghe rồi nói theo nhé', done: null, en: ex.en };
      case 'hear': return { prompt: 'Bé nghe rồi chọn hình đúng nhé', done: null, en: ex.en };
      case 'chat': return { prompt: 'Bé trò chuyện với bạn ' + ex.name + ' nhé', done: null };
      default: return { prompt: null, done: null };
    }
  }

  // Lookup key for recorded audio: the spoken text, lower-cased and whitespace-normalised.
  function speechKey(text) {
    return String(text).normalize('NFC').toLocaleLowerCase('vi').replace(/\s+/g, ' ').trim();
  }

  // Apple's Vietnamese voice (Linh, on Mac and iPad) has a bad entry for the word "bé":
  // it says "bớ" (measured: same formants and pitch as "bớ"), while "mé", "vé", "bè" are fine.
  // An extra combining acute makes it read the word letter by letter, which sounds like "mé"
  // with b. Only the text sent to the voice changes; the screen still shows "bé".
  const TTS_RESPELL = [[/(^|[^\p{L}])(b)(é)(?![\p{L}])/giu, '$1$2$3\u0301']];
  function ttsSpell(text) {
    let out = String(text).normalize('NFC');
    for (const [re, to] of TTS_RESPELL) out = out.replace(re, to);
    return out;
  }

  // A list sentence such as "1, 3, 5" split into its parts, to be spoken one recording
  // after another when the whole sentence has no recording.
  function sequenceParts(text) {
    const parts = String(text).split(/\s*,\s*/);
    return parts.length > 1 && parts.every(isStr) ? parts : null;
  }

  // Numbers said one by one while doing a counting page (each correct answer is read out).
  // Also the sentence read when each row of a worksheet page is answered.
  const SIGN_WORDS = { '>': 'lớn hơn', '<': 'bé hơn', '=': 'bằng' };
  const compareSentence = it => sayMath(it.left) + ' ' + SIGN_WORDS[it.sign] + ' ' + sayMath(it.right);
  const calcSentence = it => sayMath((it.right === '□' ? it.left + ' = □' : it.left + ' = ' + it.right).replace('□', String(it.answer)));
  const bondSentence = it => `${it.parts[0]} và ${it.parts[1]} gộp lại được ${it.whole}`;
  function spokenNumbers(ex) {
    if (ex.type === 'count' || ex.type === 'match') return ex.groups.map(g => String(g.n));
    if (ex.type === 'fill') return ex.sequence.map(String);
    if (ex.type === 'compare') return ex.items.map(compareSentence);
    if (ex.type === 'calc') return ex.items.map(calcSentence);
    if (ex.type === 'bond') return ex.items.map(bondSentence);
    if (ex.type === 'dots') return ex.points.map((_, i) => String(i + 1));
    return [];
  }

  // Every distinct sentence a pack can make the player say.
  function packPhrases(pack) {
    const set = new Set(Object.values(PHRASES));
    const addEx = ex => {
      const sp = speechFor(ex);
      if (sp.prompt) set.add(sp.prompt);
      // Number lists ("10, 9, 8") are chained from single-number recordings instead.
      if (sp.done && ex.type !== 'fill') set.add(sp.done);
      spokenNumbers(ex).forEach(n => set.add(n));
    };
    pack.lessons.forEach(l => {
      if (!l.random) {
        l.exercises.forEach(ex => {
          if (ex.type === 'say' && ex.vi) set.add(ex.vi);
          if (ex.type === 'chat') ex.steps.forEach(st => st.vi && set.add(st.vi));
        });
        return l.exercises.forEach(addEx);
      }
      if (l.random.type === 'arith') {
        allArithQuestions(l.random).forEach(question => addEx(validateExercise({ type: 'arith', question })));
      } else {
        // Sort answers ("1, 3, 5") are too many to record whole; the player chains the
        // single-number recordings instead (see sequenceParts). Pick answers are one number.
        const { order, mode } = l.random;
        set.add(speechFor({ type: l.random.type, order, mode, numbers: [1, 2] }).prompt);
        for (let n = 1; n <= l.random.max; n++) set.add(String(n));
      }
    });
    return [...set];
  }

  // Every English line a pack can say: recorded with an English voice under "en:" keys.
  function packEnglish(pack) {
    const set = new Set();
    pack.lessons.forEach(l => (l.random ? [] : l.exercises).forEach(ex => {
      if (ex.type === 'say' || ex.type === 'hear') set.add(ex.en);
      if (ex.type === 'hear') ex.choices.forEach(c => set.add(c.en));
      if (ex.type === 'chat') {
        set.add(ex.end); set.add(EN_PHRASES.again);
        ex.steps.forEach(st => { set.add(st.bot); if (st.other) set.add(st.other); st.replies.forEach(r => { set.add(r.say); set.add(r.reply); }); });
      }
    }));
    return [...set];
  }
  // Slow recordings (for repeating after) exist for the say pages only.
  const packEnglishSlow = pack => [...new Set(pack.lessons.flatMap(l => (l.random ? [] : l.exercises).filter(ex => ex.type === 'say').map(ex => ex.en)))];
  const enKey = (text, slow) => (slow ? 'enslow:' : 'en:') + speechKey(text);

  const api = {
    EN_PHRASES, chatMatch, chatAnswer, packEnglish, packEnglishSlow, enKey,
    PHRASES, speechFor, speechKey, packPhrases, ttsSpell, sequenceParts, spokenNumbers,
    evalExpr, parseCalc, compareSentence, calcSentence, bondSentence, SHAPES,
    validateRandom, allArithQuestions, generateExercises, lessonExercises,
    SUBJECTS, evalArith, makeChoices, validateExercise, validatePack, packsToDownload,
    expectedSequence, buildTiles, checkStep, wrongPositions, pickAnswer, checkChoice,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LessonEngine = api;
})(typeof self !== 'undefined' ? self : this);

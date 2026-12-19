// ════════════════════════════════════════════════════════
//  MATH TESTS — a parent builds a test from chosen question types (Phụ huynh →
//  Đề toán), the child takes it under Học toán → Đề của bé, and it is graded only
//  when handed in. Tests, unfinished answers and every attempt stay on this iPad.
//  Uses QuizEngine and the lesson helpers (el, speakVi, playDing, showToast).
// ════════════════════════════════════════════════════════
const QUIZ_KEY = 'bequizzes'; // [{ id, title, created, range, types, questions, draft, attempts }]

const loadQuizzes = () => { try { return JSON.parse(localStorage.getItem(QUIZ_KEY)) || []; } catch (_) { return []; } };
const saveQuizzes = list => localStorage.setItem(QUIZ_KEY, JSON.stringify(list));
const findQuiz = id => loadQuizzes().find(q => q.id === id);
function updateQuiz(id, change) {
  const list = loadQuizzes();
  const q = list.find(x => x.id === id);
  if (q) { change(q); saveQuizzes(list); }
  return q;
}
const fmtScore = s => String(s).replace('.', ',');
const fmtDate = t => new Date(t).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const stars = n => '⭐'.repeat(n) + '☆'.repeat(3 - n);

// ── Parent: make a test ─────────────────────────────────
let qm = null; // form state { types:Set, range, count }

function openQuizMaker() {
  qm = { types: new Set(['add', 'sub']), range: 10, count: 10 };
  document.getElementById('qm-title').value = 'Đề số ' + (loadQuizzes().length + 1);
  document.getElementById('qm-error').textContent = '';
  renderQuizMaker();
  showScreen('quiz-make');
}

function renderQuizMaker() {
  const types = document.getElementById('qm-types');
  types.innerHTML = '';
  QuizEngine.TYPES.forEach(t => {
    const b = el('button', 'qm-chip' + (qm.types.has(t.id) ? ' on' : ''), `${t.icon} ${t.label}`);
    b.onclick = () => { qm.types.has(t.id) ? qm.types.delete(t.id) : qm.types.add(t.id); renderQuizMaker(); };
    types.append(b);
  });
  const all = el('button', 'qm-chip all', qm.types.size === QuizEngine.TYPES.length ? '✕ Bỏ chọn hết' : '✔ Chọn tất cả');
  all.onclick = () => {
    qm.types = qm.types.size === QuizEngine.TYPES.length ? new Set() : new Set(QuizEngine.TYPES.map(t => t.id));
    renderQuizMaker();
  };
  types.append(all);
  const seg = (id, values, key, label) => {
    const box = document.getElementById(id);
    box.innerHTML = '';
    values.forEach(v => {
      const b = el('button', 'qm-seg-btn' + (qm[key] === v ? ' on' : ''), label(v));
      b.onclick = () => { qm[key] = v; renderQuizMaker(); };
      box.append(b);
    });
  };
  seg('qm-range', QuizEngine.RANGES, 'range', v => 'Đến ' + v);
  seg('qm-count', QuizEngine.COUNTS, 'count', v => v + ' câu');
}

function createQuiz() {
  const cfg = { types: QuizEngine.TYPES.map(t => t.id).filter(id => qm.types.has(id)), range: qm.range, count: qm.count };
  const err = QuizEngine.checkConfig(cfg);
  if (err) { document.getElementById('qm-error').textContent = '⚠️ ' + err; return; }
  const title = document.getElementById('qm-title').value.trim() || 'Đề toán';
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  const quiz = {
    id: 'q' + Date.now().toString(36), title, created: Date.now(), ...cfg,
    questions: QuizEngine.buildQuiz(cfg, seed), draft: null, attempts: [],
  };
  saveQuizzes([quiz, ...loadQuizzes()]);
  showToast('✅ Đã tạo "' + title + '" – bé vào Học toán để làm');
  openParent();
}

// Parent card: every test with its results, review and delete.
function renderQuizAdmin() {
  const box = document.getElementById('quiz-admin');
  box.innerHTML = '';
  const list = loadQuizzes();
  if (!list.length) { box.append(el('div', 'pack-row', 'Chưa có đề nào')); return; }
  list.forEach(q => {
    const row = el('div', 'qa-row');
    const types = q.types.map(t => QuizEngine.TYPE[t].icon).join(' ');
    row.append(el('div', 'qa-title', q.title),
      el('div', 'qa-meta', `${q.questions.length} câu · đến ${q.range} · ${types}`));
    const last = q.attempts[q.attempts.length - 1];
    const best = q.attempts.reduce((m, a) => Math.max(m, a.score), 0);
    row.append(el('div', 'qa-meta', last
      ? `Đã làm ${q.attempts.length} lần · gần nhất ${fmtScore(last.score)} điểm (${fmtDate(last.at)}) · cao nhất ${fmtScore(best)}`
      : q.draft ? 'Bé đang làm dở' : 'Bé chưa làm'));
    const actions = el('div', 'qa-actions');
    if (last) {
      const view = el('button', 'nav-btn btn-prev', '👀 Xem bài làm');
      view.onclick = () => openQuizReview(q.id, q.attempts.length - 1, 'parent');
      actions.append(view);
    }
    const del = el('button', 'nav-btn btn-prev', '🗑 Xoá');
    del.onclick = () => {
      // Two taps instead of a browser confirm dialog.
      if (!del.classList.contains('armed')) {
        del.classList.add('armed'); del.textContent = 'Bấm lần nữa để xoá';
        setTimeout(() => { del.classList.remove('armed'); del.textContent = '🗑 Xoá'; }, 3000);
        return;
      }
      saveQuizzes(loadQuizzes().filter(x => x.id !== q.id));
      renderQuizAdmin();
    };
    actions.append(del);
    row.append(actions);
    box.append(row);
  });
}

// ── Child: list under Học toán ──────────────────────────
function renderQuizCards(list) {
  const quizzes = loadQuizzes();
  if (!quizzes.length) return;
  list.append(el('h2', 'sheets-h lessons-pack-h', '📝 Đề của bé'));
  quizzes.forEach(q => {
    const last = q.attempts[q.attempts.length - 1];
    const answered = q.draft ? q.draft.filter(a => a !== null).length : 0;
    const card = el('button', 'lesson-card quiz-card' + (last ? ' done' : ''));
    card.append(el('span', 'lesson-icon', '📝'), el('span', 'lesson-name', q.title),
      el('span', 'lesson-meta', q.draft ? `✏️ Đang làm ${answered}/${q.questions.length}`
        : last ? `${stars(last.stars)} ${fmtScore(last.score)} điểm` : `${q.questions.length} câu`));
    card.addEventListener('click', () => startQuiz(q.id));
    list.append(card);
  });
}

// ── Child: take the test ────────────────────────────────
let qz = null; // { id, quiz, answers, idx, mode: 'take' | 'review', from, attempt }

function startQuiz(id) {
  const quiz = findQuiz(id);
  if (!quiz) return;
  qz = { id, quiz, answers: quiz.draft ? quiz.draft.slice() : quiz.questions.map(() => null), idx: 0, mode: 'take' };
  const first = qz.answers.findIndex(a => a === null);
  qz.idx = first < 0 ? 0 : first;
  showScreen('quiz');
  renderQuizQuestion(true);
}

function exitQuiz() {
  if (window.speechSynthesis) speechSynthesis.cancel();
  if (typeof LessonAudio !== 'undefined') LessonAudio.stop();
  const from = qz && qz.from;
  qz = null;
  if (from === 'parent') openParent(); else openSubject('toan');
}

function saveDraft() {
  updateQuiz(qz.id, q => { q.draft = qz.answers.some(a => a !== null) ? qz.answers.slice() : null; });
}

function quizSay(q) {
  if (q.type === 'add' || q.type === 'sub') return `${q.a} ${q.type === 'add' ? 'cộng' : 'trừ'} ${q.b} bằng mấy?`;
  if (q.type === 'neighbor') return QuizEngine.questionText(q) + ' là số mấy?';
  return QuizEngine.TYPE[q.type].prompt;
}
function quizSpeak() { if (qz && qz.mode === 'take') speakVi(quizSay(qz.quiz.questions[qz.idx])); }

function renderQuizNums() {
  const nums = document.getElementById('qz-nums');
  nums.innerHTML = '';
  qz.quiz.questions.forEach((_, i) => {
    const b = el('button', 'qz-num' + (qz.answers[i] !== null ? ' answered' : '') + (i === qz.idx ? ' current' : ''), String(i + 1));
    b.onclick = () => { qz.idx = i; renderQuizQuestion(true); };
    nums.append(b);
  });
}

function setAnswer(v) {
  qz.answers[qz.idx] = v;
  saveDraft();
  renderQuizQuestion(false);
}

// An answer box: shows the typed number, a sign, or is empty.
const ansBox = v => el('span', 'qz-box' + (v === null ? '' : ' filled'), v === null ? '' : String(v));
const emojiRow = (emoji, n) => el('span', 'qz-pics', emoji.repeat(n));

function renderQuizQuestion(speakIt) {
  const body = document.getElementById('qz-body');
  body.innerHTML = '';
  body.classList.remove('centered');
  document.getElementById('qz-submit').hidden = false;
  renderQuizNums();
  const q = qz.quiz.questions[qz.idx], type = QuizEngine.TYPE[q.type], v = qz.answers[qz.idx];
  body.append(el('div', 'qz-head', `Câu ${qz.idx + 1}/${qz.quiz.questions.length} · ${type.prompt}`));
  const stage = el('div', 'qz-stage');
  const line = el('div', 'qz-line');
  const t = (s, cls) => el('span', cls || 'qz-t', s);
  switch (q.type) {
    case 'add': case 'sub': line.append(t(String(q.a)), t(q.type === 'add' ? '+' : '−'), t(String(q.b)), t('='), ansBox(v)); break;
    case 'addPic': line.append(emojiRow(q.emoji, q.a), t('+'), emojiRow(q.emoji, q.b), t('='), ansBox(v)); break;
    case 'missing':
      if (q.form === 'sub') line.append(t(String(q.a)), t('−'), ansBox(v), t('='), t(String(q.c)));
      else if (q.form === 'add-left') line.append(ansBox(v), t('+'), t(String(q.a)), t('='), t(String(q.c)));
      else line.append(t(String(q.a)), t('+'), ansBox(v), t('='), t(String(q.c)));
      break;
    case 'compare': line.append(t(q.left.replace('+', ' + ')), ansBox(v), t(q.right)); break;
    case 'count': {
      const pics = el('div', 'qz-count');
      for (let i = 0; i < q.n; i++) pics.append(el('span', '', q.emoji));
      stage.append(pics);
      line.append(t('Có'), ansBox(v), t(q.emoji));
      break;
    }
    case 'neighbor':
      line.append(t(q.dir === 'before' ? 'Số liền trước của' : 'Số liền sau của', 'qz-t small'), t(String(q.n)), t('là', 'qz-t small'), ansBox(v));
      break;
    case 'max': case 'min': {
      const row = el('div', 'qz-choices');
      q.choices.forEach(n => {
        const b = el('button', 'qz-choice' + (v === n ? ' on' : ''), String(n));
        b.onclick = () => setAnswer(v === n ? null : n);
        row.append(b);
      });
      stage.append(row);
      break;
    }
  }
  if (line.children.length) stage.append(line);
  body.append(stage);

  // Answer input under the question.
  if (type.kind === 'number') {
    const pad = el('div', 'qz-pad');
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].forEach(d => {
      const b = el('button', 'qz-key', String(d));
      b.onclick = () => {
        const s = (v === null ? '' : String(v)) + d;
        setAnswer(Number(s.length > 2 ? String(d) : s)); // two digits at most (answers stay ≤ 20)
      };
      pad.append(b);
    });
    const back = el('button', 'qz-key erase', '⌫');
    back.onclick = () => { const s = v === null ? '' : String(v).slice(0, -1); setAnswer(s === '' ? null : Number(s)); };
    pad.append(back);
    body.append(pad);
  } else if (type.kind === 'sign') {
    const row = el('div', 'qz-signs');
    ['>', '<', '='].forEach(s => {
      const b = el('button', 'qz-key sign' + (v === s ? ' on' : ''), s);
      b.onclick = () => setAnswer(v === s ? null : s);
      row.append(b);
    });
    body.append(row);
  }

  const nav = el('div', 'lp-actions qz-nav');
  const prev = el('button', 'lp-btn ghost', '◀ Câu trước');
  prev.disabled = qz.idx === 0;
  prev.onclick = () => { qz.idx--; renderQuizQuestion(true); };
  nav.append(prev);
  if (qz.idx < qz.quiz.questions.length - 1) {
    const next = el('button', 'lp-btn primary', 'Câu sau ▶');
    next.onclick = () => { qz.idx++; renderQuizQuestion(true); };
    nav.append(next);
  } else {
    const send = el('button', 'lp-btn primary', '📨 Nộp bài');
    send.onclick = askSubmitQuiz;
    nav.append(send);
  }
  body.append(nav);
  if (speakIt) quizSpeak();
}

// Hand in: warn (in the page, no browser dialog) when some questions are still blank.
function askSubmitQuiz() {
  const blank = qz.answers.filter(a => a === null).length;
  if (!blank) { submitQuiz(); return; }
  document.querySelectorAll('.qz-confirm').forEach(n => n.remove());
  const box = el('div', 'qz-confirm');
  const card = el('div', 'qz-confirm-card');
  card.append(el('div', 'qz-confirm-title', `Còn ${blank} câu chưa làm`));
  const row = el('div', 'lp-actions');
  const go = el('button', 'lp-btn ghost', '✏️ Làm tiếp');
  go.onclick = () => {
    box.remove();
    qz.idx = qz.answers.findIndex(a => a === null);
    renderQuizQuestion(true);
  };
  const send = el('button', 'lp-btn primary', '📨 Nộp luôn');
  send.onclick = () => { box.remove(); submitQuiz(); };
  row.append(go, send);
  card.append(row);
  box.append(card);
  document.getElementById('quiz').append(box);
  speakVi(`Còn ${blank} câu chưa làm`);
}

function submitQuiz() {
  const r = QuizEngine.grade(qz.quiz.questions, qz.answers);
  const attempt = { at: Date.now(), answers: qz.answers.slice(), correct: r.correct, total: r.total, score: r.score, stars: r.stars };
  const quiz = updateQuiz(qz.id, q => { q.attempts.push(attempt); q.draft = null; });
  qz.quiz = quiz;
  playDing();
  speakVi(`Bé được ${fmtScore(r.score)} điểm. ` + (r.stars >= 2 ? 'Bé giỏi lắm!' : 'Bé cố gắng thêm nhé!'));
  showQuizResult(quiz.attempts.length - 1);
}

// ── Result and review ───────────────────────────────────
function openQuizReview(id, attemptIdx, from) {
  const quiz = findQuiz(id);
  if (!quiz) return;
  qz = { id, quiz, answers: quiz.attempts[attemptIdx].answers, idx: 0, mode: 'review', from };
  showScreen('quiz');
  showQuizResult(attemptIdx);
}

function showQuizResult(attemptIdx) {
  qz.mode = 'review';
  const a = qz.quiz.attempts[attemptIdx];
  const r = QuizEngine.grade(qz.quiz.questions, a.answers);
  document.getElementById('qz-nums').innerHTML = '';
  document.getElementById('qz-submit').hidden = true;
  const body = document.getElementById('qz-body');
  body.innerHTML = '';
  const top = el('div', 'qz-result');
  top.append(el('div', 'qz-stars', stars(r.stars)),
    el('div', 'qz-score', `${fmtScore(r.score)} điểm`),
    el('div', 'qz-sub', `${qz.quiz.title} · đúng ${r.correct}/${r.total} câu · ${fmtDate(a.at)}`));
  body.append(top);
  const list = el('div', 'qz-review');
  qz.quiz.questions.forEach((q, i) => {
    const ok = r.marks[i], given = a.answers[i];
    const row = el('div', 'qz-rev' + (ok ? ' ok' : ' bad'));
    row.append(el('span', 'qz-rev-n', String(i + 1)), el('span', 'qz-rev-q', QuizEngine.questionText(q)),
      el('span', 'qz-rev-a', ok ? `✅ ${given}` : `❌ ${given === null ? 'bỏ trống' : given} → ${q.answer}`));
    list.append(row);
  });
  body.append(list);
  const row = el('div', 'lp-actions');
  if (qz.from !== 'parent') {
    const again = el('button', 'lp-btn ghost', '🔄 Làm lại');
    again.onclick = () => startQuiz(qz.id);
    row.append(again);
  }
  const done = el('button', 'lp-btn primary', qz.from === 'parent' ? '‹ Phụ huynh' : 'Xong ›');
  done.onclick = exitQuiz;
  row.append(done);
  body.append(row);
}

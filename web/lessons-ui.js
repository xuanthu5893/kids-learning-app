// ════════════════════════════════════════════════════════
//  LESSONS — packs downloaded from the server, stored for offline use,
//  lesson list, exercise player, and the parent screen.
//  Depends on app.js helpers (showScreen, setupCanvas, drawGrid,
//  makePenHandlers, freshCanvas, speak, playDing, showPraise, showToast,
//  trackCompletion, allowFingerInput, setAllowFinger) and LessonEngine.
// ════════════════════════════════════════════════════════
const LESSON_BASE = 'lessons/';            // served next to the app (Vercel static)
const PACKS_KEY   = 'belessonpacks';       // { packId: validatedPack }
const SYNC_KEY    = 'belessonsync';        // ISO time of the last successful sync
const DONE_KEY    = 'belessondone';        // { "packId/lessonId": true }

const SUBJECT_INFO = {
  chu:  { title: '📚 Học chữ',  color: '#3B6CF6', track: 'hocchu'  },
  toan: { title: '🧮 Học toán', color: '#9B3FE0', track: 'hoctoan' },
  anh:  { title: '🔤 Học tiếng Anh', color: '#0E9F6E', track: 'hocanh' },
};

// ── Storage ──────────────────────────────────────────────
function readJsonKey(key) {
  try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (_) { return {}; }
}

// Stored packs are re-validated so data saved by an older app version cannot break the player.
function loadPacks() {
  const raw = readJsonKey(PACKS_KEY), out = {};
  for (const id in raw) {
    try { out[id] = LessonEngine.validatePack(raw[id]).pack; } catch (_) { /* drop unusable pack */ }
  }
  return out;
}

// ── Sync with server ────────────────────────────────────
// Downloads only packs that are new or have a new version; packs the server
// no longer lists are removed. A failed pack keeps its previous local copy.
async function syncLessons() {
  const res = await fetch(LESSON_BASE + 'manifest.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('Không tải được danh sách bài (' + res.status + ')');
  const manifest = await res.json();
  const local = loadPacks();
  const listed = new Set((manifest.packs || []).map(p => p.id));
  const next = {};
  for (const id in local) if (listed.has(id)) next[id] = local[id];

  const errors = [];
  let updated = 0;
  for (const entry of LessonEngine.packsToDownload(local, manifest)) {
    try {
      const r = await fetch(LESSON_BASE + encodeURI(entry.file), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const { pack } = LessonEngine.validatePack(await r.json());
      next[pack.id] = pack;
      updated++;
    } catch (e) {
      errors.push((entry.title || entry.id) + ': ' + e.message);
    }
  }
  // Keep the manifest's order: it is the order the books appear in the lesson list.
  const ordered = {};
  for (const p of manifest.packs || []) if (next[p.id]) ordered[p.id] = next[p.id];
  localStorage.setItem(PACKS_KEY, JSON.stringify(ordered));
  localStorage.setItem(SYNC_KEY, new Date().toISOString());
  audioIndex = null;
  const audio = await ensureLessonAudio();
  if (audio.failed) errors.push(audio.failed + ' file ghi âm chưa tải được');
  const removed = Object.keys(local).filter(id => !listed.has(id)).length;
  return { updated, removed, errors, total: Object.keys(next).length, audioAdded: audio.added };
}

// First launch: fetch lessons once while online so the app works offline afterwards.
async function ensureLessons() {
  if (!navigator.onLine) return;
  try {
    const packs = Object.values(loadPacks());
    // No packs yet, or packs saved before recordings existed: fetch the current ones.
    if (!packs.length || packs.some(p => !Object.keys(p.audio).length)) await syncLessons();
    else await ensureLessonAudio(); // recordings missing locally, e.g. site data cleared
  } catch (_) { /* parent can retry from the parent screen */ }
}

// ── Small DOM helper (text only, never innerHTML with pack data) ──
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// Recorded audio first (made on a Mac, see scripts/generate-lesson-audio.js);
// the device's text-to-speech only for sentences without a recording.
let audioIndex = null; // speechKey → audio path, rebuilt when packs change
function audioPathFor(text) {
  if (!audioIndex) {
    audioIndex = {};
    Object.values(loadPacks()).forEach(p => Object.assign(audioIndex, p.audio));
  }
  return audioIndex[LessonEngine.speechKey(text)];
}

function speakVi(text) {
  if (!ttsEnabled || !text) return;
  if (window.speechSynthesis) speechSynthesis.cancel();
  let paths = [audioPathFor(text)];
  if (!paths[0]) {
    // A list like "1, 3, 5" (random sort answers) is spoken one recorded number at a time.
    const parts = LessonEngine.sequenceParts(text);
    paths = parts ? parts.map(audioPathFor) : [];
  }
  if (!paths.length || !paths.every(Boolean)) { LessonAudio.stop(); speak(text, 'vi-VN'); return; }
  LessonAudio.play(paths).then(ok => { if (!ok) speak(text, 'vi-VN'); });
}

// Says several lines in a row, Vietnamese and English mixed: parts are
// { text, en: true|false, slow: true|false }. Recordings are chained when every line has one,
// otherwise the device voices read them. Resolves when the last line has been said.
async function speakSeq(parts) {
  if (!ttsEnabled || !parts.length) return;
  if (window.speechSynthesis) speechSynthesis.cancel();
  const paths = parts.map(p => audioPathFor(p.en ? LessonEngine.enKey(p.text, p.slow) : p.text));
  if (paths.every(Boolean) && await LessonAudio.play(paths)) { await waitSpeechEnd(); return; }
  LessonAudio.stop();
  if (!window.speechSynthesis) return;
  await new Promise(resolve => {
    const timer = setTimeout(resolve, 12000);
    parts.forEach((p, i) => {
      const lang = p.en ? 'en-US' : 'vi-VN';
      let text = p.text;
      if (!p.en) text = LessonEngine.ttsSpell(text.toLocaleLowerCase('vi'));
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      const voice = pickVoice(lang);
      if (voice) u.voice = voice;
      u.rate = p.slow ? 0.5 : 0.8;
      if (i === parts.length - 1) u.onend = u.onerror = () => { clearTimeout(timer); resolve(); };
      speechSynthesis.speak(u);
    });
  });
}
const speakEn = (text, slow) => speakSeq([{ text, en: true, slow }]);

// Download any recordings the stored packs reference but this device does not have yet.
function ensureLessonAudio() {
  const paths = Object.values(loadPacks()).flatMap(p => Object.values(p.audio));
  return LessonAudio.ensure(paths, LESSON_BASE);
}

// ── Lesson list ─────────────────────────────────────────
let lessonSubject = 'chu';

async function openSubject(subject) {
  lessonSubject = subject;
  // Subject colour theme for the list and the player (CSS reads data-subject).
  document.getElementById('lessons').dataset.subject = subject;
  document.getElementById('lesson-player').dataset.subject = subject;
  document.getElementById('lessons-title').textContent = SUBJECT_INFO[subject].title;
  showScreen('lessons');
  if (!Object.keys(loadPacks()).length) {
    renderLessonList(true);
    await ensureLessons();
  }
  renderLessonList(false);
}

function renderLessonList(loading) {
  const list = document.getElementById('lessons-list');
  const empty = document.getElementById('lessons-empty');
  list.innerHTML = '';
  const done = readJsonKey(DONE_KEY);
  const packs = Object.values(loadPacks()).filter(p => p.subject === lessonSubject);
  if (lessonSubject === 'toan') renderQuizCards(list);
  if (lessonSubject === 'chu') renderReadingCards(list);
  let n = 0;
  packs.forEach(pack => pack.lessons.forEach((lesson, i) => {
    if (i === 0 && (packs.length > 1 || list.children.length)) list.append(el('h2', 'sheets-h lessons-pack-h', pack.title));
    const key = pack.id + '/' + lesson.id;
    const card = el('button', 'lesson-card' + (done[key] ? ' done' : ''));
    card.append(el('span', 'lesson-num', String(++n)), el('span', 'lesson-icon', lesson.icon),
      el('span', 'lesson-name', lesson.title),
      el('span', 'lesson-meta', (done[key] ? '⭐ Đã xong' : lesson.exercises.length + ' câu') + (lesson.random ? ' · 🎲 số mới mỗi lần' : '')));
    card.addEventListener('click', () => startLesson(pack, lesson));
    list.append(card);
  }));
  renderWorksheetSections(lessonSubject);
  empty.style.display = list.children.length ? 'none' : 'block';
  empty.textContent = loading ? '⏳ Đang tải bài học...'
    : 'Chưa có bài học 📭\nNhờ bố mẹ vào ⚙️ Phụ huynh → Cập nhật bài';
}

// ── Lesson player ───────────────────────────────────────
let lp = null; // { pack, lesson, idx }

function startLesson(pack, lesson) {
  lp = { pack, lesson, idx: 0, exercises: LessonEngine.lessonExercises(lesson) };
  showScreen('lesson-player');
  renderExercise();
}

function exitLesson() {
  if (lp && lp.stopMic) { lp.stopMic(); lp.stopMic = null; }
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  LessonAudio.stop();
  openSubject(lessonSubject);
}

function currentExercise() { return lp.exercises[lp.idx]; }

function nextExercise() {
  trackCompletion(SUBJECT_INFO[lp.pack.subject].track);
  lp.idx++;
  if (lp.idx >= lp.exercises.length) finishLesson();
  else renderExercise();
}

function finishLesson() {
  const done = readJsonKey(DONE_KEY);
  done[lp.pack.id + '/' + lp.lesson.id] = true;
  localStorage.setItem(DONE_KEY, JSON.stringify(done));
  const body = document.getElementById('lp-body');
  body.innerHTML = '';
  body.classList.add('centered');
  renderDots(lp.exercises.length);
  const box = el('div', 'lp-finish');
  box.append(el('div', 'lp-finish-stars', '⭐⭐⭐'), el('div', 'lp-finish-title', 'Hoàn thành!'),
    el('div', 'lp-finish-sub', lp.lesson.title));
  const row = el('div', 'lp-actions');
  const again = el('button', 'lp-btn ghost', '🔄 Làm lại');
  again.onclick = () => startLesson(lp.pack, lp.lesson);
  const other = el('button', 'lp-btn primary', 'Bài khác ›');
  other.onclick = exitLesson;
  row.append(again, other);
  box.append(row);
  body.append(box);
  playDing();
  speakVi(LessonEngine.PHRASES.finish);
}

function replayPrompt() {
  if (!lp) return;
  if (lp.promptSeq) speakSeq(lp.promptSeq);
  else if (lp.prompt) speakVi(lp.prompt);
}

function renderExercise() {
  const ex = currentExercise();
  const body = document.getElementById('lp-body');
  body.innerHTML = '';
  body.classList.toggle('centered', ex.type !== 'letter');
  body.classList.toggle('letter-mode', ex.type === 'letter');
  renderDots(lp.idx);
  lp.relayout = null;
  lp.promptSeq = null; // English pages set a mixed Vietnamese + English prompt
  if (lp.stopMic) { lp.stopMic(); lp.stopMic = null; }
  ({ letter: renderLetter, word: renderSequence, sentence: renderSequence, sort: renderSort,
     pick: renderChoice, arith: renderChoice, count: renderCount, match: renderMatch,
     fill: renderFill, odd: renderOdd, compare: renderCompare, calc: renderCalc, bond: renderBond,
     listen: renderListen, dots: renderJoinDots, pattern: renderPattern, shape: renderShape,
     say: renderSay, hear: renderHear, chat: renderChat })[ex.type](ex, body);
  lp.prompt = LessonEngine.speechFor(ex).prompt;
  replayPrompt();
}

// Progress as a row of dots (pre-readers cannot read "3 / 12"): done, current, upcoming.
function renderDots(doneCount) {
  const box = document.getElementById('lp-progress');
  box.innerHTML = '';
  lp.exercises.forEach((_, i) => {
    box.append(el('span', 'lp-dot' + (i < doneCount ? ' done' : i === doneCount ? ' current' : '')));
  });
  box.setAttribute('aria-label', 'Câu ' + Math.min(doneCount + 1, lp.exercises.length) + ' trên ' + lp.exercises.length);
}

function setPrompt(body, text) {
  body.append(el('div', 'lp-prompt', text));
}

// Âm đơn: show the letter, child writes it with the pencil on a grid.
function renderLetter(ex, body) {
  // Side panel (prompt, model letter, actions) + writing pad; side-by-side in landscape.
  const side = el('div', 'lp-side');
  setPrompt(side, 'Bé viết chữ');
  side.append(el('div', 'lp-letter', ex.letter));
  const row = el('div', 'lp-actions');
  const clear = el('button', 'lp-btn ghost', '🧽 Xóa');
  const ok = el('button', 'lp-btn primary', '✓ Xong');
  row.append(clear, ok);
  side.append(row);
  const wrap = el('div', 'canvas-wrapper lp-pad');
  const canvas = el('canvas', 'draw-canvas');
  canvas.id = 'lp-canvas';
  wrap.append(canvas);
  body.append(side, wrap);

  let ctx = null, px = 0, py = 0;
  const paint = () => {
    drawGrid(ctx, canvas.clientWidth, canvas.clientHeight);
    // Faint guide letter to trace over.
    ctx.save();
    ctx.fillStyle = SUBJECT_INFO[lp.pack.subject].color;
    ctx.globalAlpha = 0.14;
    const size = Math.min(canvas.clientHeight * 0.7, canvas.clientWidth * 0.8 / Math.max(1, ex.letter.length * 0.6));
    ctx.font = `800 ${size}px 'Baloo 2', sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(ex.letter, canvas.clientWidth / 2, canvas.clientHeight / 2);
    ctx.restore();
  };
  requestAnimationFrame(() => {
    ctx = setupCanvas(canvas);
    paint();
    makePenHandlers(canvas,
      (x, y) => { px = x; py = y; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fillStyle = '#1c1c1e'; ctx.fill(); },
      (x, y) => {
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y);
        ctx.strokeStyle = '#1c1c1e'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.stroke(); px = x; py = y;
      },
      () => {});
  });
  clear.onclick = () => ctx && paint();
  ok.onclick = () => { ok.disabled = true; playDing(); showPraise(nextExercise); };
}

// Ghép tiếng / từ / câu: drag pieces from the pool into the answer tray, then "Kiểm tra".
function renderSequence(ex, body) {
  const isWord = ex.type === 'word';
  if (isWord) setPrompt(body, 'Kéo chữ để ghép: ' + ex.word);
  else setPrompt(body, 'Kéo các từ để ghép thành câu');
  if (ex.emoji) body.append(el('div', 'lp-emoji', ex.emoji));

  // Single-syllable words sit tight so "b" + "à" reads as "bà".
  const tray = el('div', 'lp-tray' + (isWord && !ex.word.includes(' ') ? ' joined' : ''));
  tray.dataset.hint = isWord ? 'Kéo chữ vào đây' : 'Kéo từ vào đây';
  const pool = el('div', 'lp-pool');
  LessonEngine.buildTiles(ex).forEach(t => pool.append(el('div', 'lp-tile lp-card', t.text)));
  const check = el('button', 'lp-btn primary', '✓ Kiểm tra');
  const actions = el('div', 'lp-actions');
  actions.append(check);
  // A fresh group per exercise holds the drag listeners and the "locked" state,
  // so nothing carries over to the next exercise (lp-body itself is reused).
  const group = el('div', 'lp-group');
  group.append(tray, pool, actions);
  body.append(group);

  const clearMarks = () => tray.querySelectorAll('.lp-card').forEach(c => c.classList.remove('wrong'));
  // Tapping a piece also moves it (pool → end of tray, tray → back to pool) for kids who find dragging hard.
  makeDragZones(group, [tray, pool], clearMarks, card => (card.parentElement === pool ? tray : pool).append(card));

  check.onclick = () => {
    const cards = [...tray.querySelectorAll('.lp-card')];
    if (!cards.length) { shake(tray); speakVi(isWord ? LessonEngine.PHRASES.trayWord : LessonEngine.PHRASES.traySentence); return; }
    const wrong = LessonEngine.wrongPositions(ex, cards.map(c => c.textContent));
    if (!wrong.length) {
      check.disabled = true;
      tray.classList.add('solved');
      group.classList.add('locked');
      playDing();
      speakVi(LessonEngine.speechFor(ex).done);
      showPraise(nextExercise);
      return;
    }
    const marked = wrong.filter(i => i < cards.length);
    marked.forEach(i => { cards[i].classList.add('wrong'); shake(cards[i]); });
    if (!marked.length) shake(tray); // pieces right so far, but some are still missing
    speakVi(LessonEngine.PHRASES.retry);
  };
}

// Sắp xếp số: drag cards into order, then press "Kiểm tra".
function renderSort(ex, body) {
  const desc = ex.order === 'desc';
  setPrompt(body, desc ? 'Kéo các số: từ lớn đến bé' : 'Kéo các số: từ bé đến lớn');
  const row = el('div', 'lp-sortrow');
  LessonEngine.buildTiles(ex).forEach(t => row.append(el('div', 'lp-tile lp-card', t.text)));
  // Picture cue for pre-readers: ant = small, elephant = big.
  const cue = el('div', 'lp-sortcue');
  cue.append(el('span', '', desc ? '🐘 lớn' : '🐜 bé'), el('span', 'lp-sortcue-line'), el('span', '', desc ? 'bé 🐜' : 'lớn 🐘'));
  const actions = el('div', 'lp-actions');
  const check = el('button', 'lp-btn primary', '✓ Kiểm tra');
  actions.append(check);
  const group = el('div', 'lp-group'); // fresh per exercise, see renderSequence
  group.append(row, cue, actions);
  body.append(group);

  const clearMarks = () => row.querySelectorAll('.lp-card').forEach(c => c.classList.remove('wrong'));
  makeDragZones(group, [row], clearMarks);

  check.onclick = () => {
    const cards = [...row.querySelectorAll('.lp-card')];
    const wrong = LessonEngine.wrongPositions(ex, cards.map(c => c.textContent));
    if (!wrong.length) {
      check.disabled = true;
      row.classList.add('solved');
      group.classList.add('locked');
      playDing();
      speakVi(LessonEngine.speechFor(ex).done);
      showPraise(nextExercise);
      return;
    }
    wrong.forEach(i => { cards[i].classList.add('wrong'); shake(cards[i]); });
    speakVi(LessonEngine.PHRASES.retry);
  };
}

// Pointer-based drag of `.lp-card` elements within and between `zones` (works with finger,
// pencil and mouse; HTML5 drag-and-drop is unreliable on iPad Safari). One card at a time.
// Listeners sit on `root` because a card may change zones mid-drag.
// `onTap(card)` (optional) runs when a card is pressed and released without moving.
function makeDragZones(root, zones, onStart, onTap) {
  let drag = null; // { card, id, grabX, grabY, startX, startY, moved }
  const cards = () => zones.flatMap(z => [...z.children]);

  // Run `change` and slide every other card from its old to its new place (FLIP).
  const animate = (skip, change) => {
    const others = cards().filter(c => c !== skip);
    const before = new Map(others.map(c => [c, c.getBoundingClientRect()]));
    change();
    others.forEach(c => {
      const a = before.get(c), b = c.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (!dx && !dy) return;
      c.style.transition = 'none';
      c.style.transform = `translate(${dx}px, ${dy}px)`;
      requestAnimationFrame(() => { c.style.transition = ''; c.style.transform = ''; });
    });
  };

  // Zone under the pointer (with a margin so small zones are easy to hit), else the current one.
  const zoneAt = (x, y, card) => zones.find(z => {
    const r = z.getBoundingClientRect();
    return x > r.left - 30 && x < r.right + 30 && y > r.top - 30 && y < r.bottom + 30;
  }) || card.parentElement;

  // Place `card` before/after the card nearest to the pointer in the target zone.
  const place = (card, x, y) => {
    const zone = zoneAt(x, y, card);
    const others = [...zone.children].filter(c => c !== card);
    let ref = null;
    if (others.length) {
      let best = null, bestD = Infinity;
      others.forEach(c => {
        const r = c.getBoundingClientRect();
        const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
        if (d < bestD) { bestD = d; best = c; }
      });
      const r = best.getBoundingClientRect();
      ref = x < r.left + r.width / 2 ? best : best.nextSibling;
    }
    if (card.parentElement === zone && (ref === card || ref === card.nextSibling)) return; // already there
    animate(card, () => zone.insertBefore(card, ref));
  };

  // Keep the dragged card under the pointer regardless of its DOM position.
  const follow = (x, y) => {
    const c = drag.card;
    c.style.transform = '';
    const r = c.getBoundingClientRect();
    c.style.transform = `translate(${x - drag.grabX - r.left}px, ${y - drag.grabY - r.top}px) scale(1.08)`;
  };

  root.addEventListener('pointerdown', e => {
    const card = e.target.closest('.lp-card');
    if (!card || drag || root.classList.contains('locked')) return;
    e.preventDefault();
    const r = card.getBoundingClientRect();
    drag = { card, id: e.pointerId, grabX: e.clientX - r.left, grabY: e.clientY - r.top,
             startX: e.clientX, startY: e.clientY, moved: false };
    try { card.setPointerCapture(e.pointerId); } catch (_) {}
    card.classList.add('dragging');
    onStart();
  });
  root.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 8) return;
    drag.moved = true;
    place(drag.card, e.clientX, e.clientY);
    follow(e.clientX, e.clientY);
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { card, moved } = drag;
    drag = null;
    card.classList.remove('dragging'); // transition snaps it into its slot
    card.style.transform = '';
    if (!moved && onTap && e.type === 'pointerup') animate(null, () => onTap(card));
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
  // Stop Safari from turning a drag into a scroll or Scribble (which cancels the pointer).
  root.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });
}

// Chọn số lớn nhất / bé nhất, phép tính: tap the right answer.
function renderChoice(ex, body) {
  let q = null, options;
  if (ex.type === 'pick') {
    setPrompt(body, ex.mode === 'max' ? 'Chọn số lớn nhất' : 'Chọn số bé nhất');
    options = ex.numbers;
  } else {
    setPrompt(body, 'Bé tính nhé');
    q = el('div', 'lp-question', ex.question + ' = ?');
    if (ex.emoji) body.append(arithPictures(ex));
    body.append(q);
    options = ex.choices;
  }
  const box = el('div', 'lp-choices' + (ex.type === 'pick' ? ' big' : ''));
  options.forEach(n => {
    const b = el('button', 'lp-choice', String(n));
    b.onclick = () => {
      if (!LessonEngine.checkChoice(ex, n)) { shake(b); b.classList.add('wrong'); return; }
      b.classList.add('correct');
      box.querySelectorAll('button').forEach(x => { x.disabled = true; });
      if (q) q.textContent = ex.question + ' = ' + ex.answer;
      playDing();
      speakVi(LessonEngine.speechFor(ex).done);
      showPraise(nextExercise);
    };
    box.append(b);
  });
  body.append(box);
}

// "2 + 3" drawn as 🍎🍎 + 🍎🍎🍎, for the picture sums.
function arithPictures(ex) {
  const row = el('div', 'lp-arith-pics');
  ex.question.match(/\d+|[+\-−]/g).forEach(tok => {
    if (/\d/.test(tok)) row.append(el('span', 'lp-arith-group', ex.emoji.repeat(Number(tok)) || '·'));
    else row.append(el('span', 'lp-arith-op', tok));
  });
  return row;
}

function shake(node) {
  node.classList.remove('shake');
  void node.offsetWidth; // restart the animation
  node.classList.add('shake');
}

// ── Parent screen ───────────────────────────────────────
function openParent() {
  showScreen('parent');
  document.getElementById('allow-finger').checked = allowFingerInput;
  renderParent();
  renderQuizAdmin();
  renderReadingAdmin();
  LocalStt.check().then(renderSttCard);
  renderVoiceStatus();
  if (window.speechSynthesis) speechSynthesis.onvoiceschanged = renderVoiceStatus;
  requestAnimationFrame(initPenTest);
}

function renderVoiceStatus() {
  const v = pickVoice('vi-VN');
  document.getElementById('voice-status').textContent = v
    ? '✅ Đang dùng giọng: ' + v.name + ' (' + v.lang + ')\n' + v.voiceURI +
      '\nCác giọng tiếng Việt trên máy: ' + speechSynthesis.getVoices()
        .filter(x => x.lang.toLowerCase().startsWith('vi')).map(x => x.voiceURI).join(', ')
    : '⚠️ iPad chưa có giọng tiếng Việt nên app có thể đọc sai (ví dụ "bé" thành "bớ").\n' +
      'Cài đặt → Trợ năng → Nội dung được đọc → Giọng nói → Tiếng Việt → tải giọng Linh (Nâng cao), rồi mở lại app.';
}

// `raw` bypasses speak()'s lower-casing so a parent can hear exactly how the voice reads a form.
function testVoice(text, raw) {
  if (!window.speechSynthesis) return;
  if (!raw) {
    const was = ttsEnabled;
    ttsEnabled = true; // the test must speak even if sound is muted in a lesson
    speakVi(text);
    ttsEnabled = was;
    return;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'vi-VN';
  const v = pickVoice('vi-VN');
  if (v) u.voice = v;
  u.rate = 0.8;
  speechSynthesis.speak(u);
}

// Pen diagnostics: draws with the same handler as the lessons and counts the raw
// events Safari delivers, so a parent can report exactly what the device sends.
function initPenTest() {
  const canvas = freshCanvas('pen-test');
  const ctx = setupCanvas(canvas);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  drawGrid(ctx, w, h);
  let px = 0, py = 0, strokes = 0;
  makePenHandlers(canvas,
    (x, y) => { px = x; py = y; strokes++; },
    (x, y) => {
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y);
      ctx.strokeStyle = '#1c1c1e'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.stroke();
      px = x; py = y;
    },
    () => show());
  const count = {};
  const bump = k => { count[k] = (count[k] || 0) + 1; show(); };
  const show = () => {
    document.getElementById('pen-test-log').textContent =
      'Nét đã vẽ: ' + strokes + '\n' +
      Object.entries(count).map(([k, v]) => k + ': ' + v).join(' · ');
  };
  ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(t =>
    canvas.addEventListener(t, e => bump(t + '(' + (e.pointerType || '?') + ')')));
  ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(t =>
    canvas.addEventListener(t, e => [...e.changedTouches].forEach(x => bump(t + '(' + (x.touchType || '?') + ')'))));
  show();
}

function renderParent(message) {
  const last = localStorage.getItem(SYNC_KEY);
  document.getElementById('sync-status').textContent = message ||
    (last ? 'Cập nhật lần cuối: ' + new Date(last).toLocaleString('vi-VN') : 'Chưa tải bài lần nào');
  const list = document.getElementById('pack-list');
  list.innerHTML = '';
  const packs = Object.values(loadPacks());
  if (!packs.length) list.append(el('div', 'pack-row', 'Chưa có gói bài nào trên máy'));
  packs.forEach(p => {
    const n = p.lessons.reduce((a, l) => a + l.exercises.length, 0);
    const rec = Object.keys(p.audio).length;
    list.append(el('div', 'pack-row', `${p.subject === 'chu' ? '📚' : '🧮'} ${p.title} · v${p.version} · ${p.lessons.length} bài học, ${n} câu` +
      (rec ? ` · 🔊 ${rec} câu ghi âm` : ' · chưa có ghi âm')));
  });
}

async function runSync() {
  const btn = document.getElementById('sync-btn');
  btn.disabled = true;
  renderParent('⏳ Đang tải bài từ máy chủ...');
  try {
    const r = await syncLessons();
    let msg = r.updated || r.removed
      ? `✅ Đã cập nhật ${r.updated} gói bài` + (r.removed ? `, gỡ ${r.removed} gói` : '')
      : '✅ Bài học đã mới nhất';
    if (r.audioAdded) msg += ` · tải thêm ${r.audioAdded} file ghi âm`;
    if (r.errors.length) msg += '\n⚠️ Lỗi: ' + r.errors.join('; ');
    renderParent(msg);
  } catch (e) {
    // fetch() rejects with TypeError when the server is unreachable (no Wi-Fi, server down).
    const offline = !navigator.onLine || e instanceof TypeError;
    renderParent('❌ ' + (offline ? 'Không kết nối được máy chủ. Bài đã tải vẫn dùng được offline.' : e.message));
  } finally {
    btn.disabled = false;
  }
}

function onAllowFingerChange(input) {
  setAllowFinger(input.checked);
  showToast(input.checked ? '✋ Cho phép vẽ bằng tay/chuột' : '✏️ Chỉ vẽ bằng bút');
}

ensureLessons();

// ── Parent screen: download the on-device recognisers (one card row per language) and try them ──
const STT_INFO = {
  vi: { use: 'Bé đọc trong Tập đọc là máy nghe được, không cần mạng.', none: 'Khi chưa tải, Tập đọc cần bố mẹ nghe và bấm ✅.', test: 'Hãy đọc một câu tiếng Việt...' },
  en: { use: 'Bé bấm 🎤 trong bài Nói chuyện là máy nghe được, không cần mạng.', none: 'Khi chưa tải, micro dùng nhận giọng của Safari, cần có mạng.', test: 'Hãy nói một câu tiếng Anh...' },
};
let sttTest = null;
const sttRow = lang => document.querySelector('.stt-lang[data-lang="' + lang + '"]');

function renderSttCard() {
  Object.keys(STT_INFO).forEach(lang => {
    const row = sttRow(lang);
    if (!row) return;
    const has = LocalStt.isInstalled(lang), ok = LocalStt.supported();
    row.querySelector('.stt-status').textContent = has
      ? (ok ? '✅ Đã tải. ' + STT_INFO[lang].use : '✅ Đã tải, nhưng micro chỉ dùng được khi mở app bằng link https (link Vercel).')
      : '⬜ Chưa tải (khoảng ' + LocalStt.sizeMb(lang) + ' MB). ' + STT_INFO[lang].none;
    const install = row.querySelector('.stt-install'), test = row.querySelector('.stt-test');
    install.hidden = has;
    install.disabled = false;
    test.hidden = !(ok && has);
    test.textContent = '🎤 Thử nói';
  });
}

async function installStt(lang) {
  const row = sttRow(lang), status = row.querySelector('.stt-status'), install = row.querySelector('.stt-install');
  install.disabled = true;
  try {
    await LocalStt.install(lang, f => { status.textContent = '⬇️ Đang tải... ' + Math.round(f * 100) + '%'; });
    renderSttCard();
  } catch (err) {
    install.disabled = false;
    status.textContent = '⚠️ Tải chưa xong (' + err.message + '). Kiểm tra mạng rồi bấm tải lại.';
  }
}

function testStt(lang) {
  const row = sttRow(lang), status = row.querySelector('.stt-status'), test = row.querySelector('.stt-test');
  if (sttTest) { sttTest.finish(); return; }
  LessonAudio.stop();
  status.textContent = '⏳ Đang chuẩn bị...';
  test.textContent = '⏹ Nói xong';
  const end = text => { sttTest = null; test.textContent = '🎤 Thử nói'; status.textContent = text; };
  sttTest = LocalStt.listen({
    lang,
    onText: t => { status.textContent = '👂 ' + (t || STT_INFO[lang].test); },
    onDone: t => end(t ? '✅ Máy nghe được: “' + t + '”' : 'Chưa nghe thấy gì. Thử nói to và gần iPad hơn nhé.'),
    onError: code => end('⚠️ ' + (code === 'not-allowed'
      ? 'Chưa cho phép dùng micro. Bố mẹ bật micro cho trang này trong Cài đặt Safari nhé.'
      : 'Micro chưa dùng được: ' + code)),
  });
}

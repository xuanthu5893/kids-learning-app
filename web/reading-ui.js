// ════════════════════════════════════════════════════════
//  READING PRACTICE (tập đọc) — a parent types the words and sentences of a day; the
//  child reads them aloud one line at a time. The on-device recogniser (LocalStt, 'vi')
//  listens; each word lights up in turn as it is read (ReadingEngine). Without the
//  recogniser a parent listens and taps ✅ for each word read right.
//  Stored in localStorage `bereading`: [{ id, date:'YYYY-MM-DD', items:[line], results:[{at, ok, near, skip, total, stars}] }]
//  and the marking setting in `bereading-easy` ('0' = strict; anything else = easy).
// ════════════════════════════════════════════════════════
const READ_KEY = 'bereading', READ_EASY_KEY = 'bereading-easy';

const loadReadings = () => { try { return JSON.parse(localStorage.getItem(READ_KEY)) || []; } catch (_) { return []; } };
const saveReadings = list => localStorage.setItem(READ_KEY, JSON.stringify(list));
const readingEasy = () => localStorage.getItem(READ_EASY_KEY) !== '0';
const findReading = id => loadReadings().find(r => r.id === id);

function todayIso() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const dayLabel = iso => iso === todayIso() ? 'Hôm nay' : 'Ngày ' + iso.slice(8, 10) + '/' + iso.slice(5, 7);
const readStars = n => '⭐'.repeat(n) + '☆'.repeat(3 - n);
// Newest day first.
const sortedReadings = () => loadReadings().sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

// ── Parent: add, edit, delete ───────────────────────────
let readEditId = null;

function renderReadingAdmin() {
  const date = document.getElementById('rd-date');
  if (!date.value) date.value = todayIso();
  document.getElementById('rd-easy').checked = readingEasy();
  const box = document.getElementById('reading-admin');
  box.innerHTML = '';
  const list = sortedReadings();
  if (!list.length) { box.append(el('div', 'pack-row', 'Chưa có bài đọc nào')); return; }
  list.forEach(r => {
    const row = el('div', 'qa-row');
    row.append(el('div', 'qa-title', 'Bài đọc ' + dayLabel(r.date).toLowerCase() + ' · ' + r.items.length + ' dòng'),
      el('div', 'qa-meta', r.items.join(' · ')));
    const last = r.results[r.results.length - 1];
    row.append(el('div', 'qa-meta', last
      ? `Đã đọc ${r.results.length} lần · gần nhất ${readStars(last.stars)} (${last.ok} đúng, ${last.near} gần đúng, ${last.skip} bỏ qua / ${last.total} chữ)`
      : 'Bé chưa đọc'));
    const actions = el('div', 'qa-actions');
    const edit = el('button', 'nav-btn btn-prev', '✏️ Sửa');
    edit.onclick = () => {
      readEditId = r.id;
      document.getElementById('rd-date').value = r.date;
      document.getElementById('rd-text').value = r.items.join('\n');
      document.getElementById('rd-save').textContent = '💾 Lưu thay đổi';
      document.getElementById('rd-text').focus();
    };
    const del = el('button', 'nav-btn btn-prev', '🗑 Xoá');
    del.onclick = () => {
      // Two taps instead of a browser confirm dialog.
      if (!del.classList.contains('armed')) {
        del.classList.add('armed'); del.textContent = 'Bấm lần nữa để xoá';
        setTimeout(() => { del.classList.remove('armed'); del.textContent = '🗑 Xoá'; }, 3000);
        return;
      }
      saveReadings(loadReadings().filter(x => x.id !== r.id));
      if (readEditId === r.id) resetReadingForm();
      renderReadingAdmin();
    };
    actions.append(edit, del);
    row.append(actions);
    box.append(row);
  });
}

function resetReadingForm() {
  readEditId = null;
  document.getElementById('rd-text').value = '';
  document.getElementById('rd-date').value = todayIso();
  document.getElementById('rd-save').textContent = '💾 Lưu bài đọc';
}

function saveReadingForm() {
  const msg = document.getElementById('rd-msg');
  const items = ReadingEngine.parseLines(document.getElementById('rd-text').value);
  const date = document.getElementById('rd-date').value || todayIso();
  if (!items.length) { msg.textContent = 'Nhập ít nhất một từ hoặc một câu (mỗi dòng một mục).'; return; }
  const list = loadReadings();
  const old = readEditId && list.find(r => r.id === readEditId);
  if (old) { old.items = items; old.date = date; }
  else list.push({ id: 'r' + Date.now().toString(36), date, items, results: [] });
  saveReadings(list);
  msg.textContent = '✅ Đã lưu ' + items.length + ' dòng cho ' + dayLabel(date).toLowerCase() + '.';
  resetReadingForm();
  renderReadingAdmin();
}

function onReadingEasyChange(box) {
  localStorage.setItem(READ_EASY_KEY, box.checked ? '1' : '0');
}

// ── Child: the day's cards under Học chữ ────────────────
function renderReadingCards(list) {
  const all = sortedReadings();
  if (!all.length) return;
  list.append(el('h2', 'sheets-h lessons-pack-h', '📖 Tập đọc'));
  all.forEach(r => {
    const last = r.results[r.results.length - 1];
    const card = el('button', 'lesson-card read-card' + (last ? ' done' : '') + (r.date === todayIso() ? ' today' : ''));
    card.append(el('span', 'lesson-icon', '📖'), el('span', 'lesson-name', dayLabel(r.date)),
      el('span', 'lesson-meta', last ? readStars(last.stars) : r.items.length + ' dòng'));
    card.addEventListener('click', () => startReading(r.id));
    list.append(card);
  });
}

// ── Child: read ─────────────────────────────────────────
// rd: { id, items, line, words, index, marks:{i:'ok'|'near'|'skip'}, base, skipped:Set, micOn, turn, tally }
let rd = null;

const readMicReady = () => LocalStt.usable('vi');

function startReading(id) {
  const r = findReading(id);
  if (!r) return;
  rd = { id, items: r.items, line: 0, micOn: false, turn: null, tally: { ok: 0, near: 0, skip: 0, total: 0 } };
  showScreen('reading');
  renderReadingLine();
}

function stopReadingMic() {
  if (rd && rd.turn) { rd.turn.cancel(); rd.turn = null; }
  const mic = document.getElementById('rd-mic');
  if (mic) mic.classList.remove('on');
}

function exitReading() {
  stopReadingMic();
  if (window.speechSynthesis) speechSynthesis.cancel();
  LessonAudio.stop();
  rd = null;
  openSubject('chu');
}

function renderReadingLine() {
  stopReadingMic();
  rd.words = ReadingEngine.tokenize(rd.items[rd.line]);
  rd.index = 0;
  rd.marks = {};
  rd.skipped = new Set();
  document.getElementById('rd-count').textContent = (rd.line + 1) + ' / ' + rd.items.length;
  const text = document.getElementById('rd-text-show');
  text.innerHTML = '';
  text.classList.toggle('single', rd.words.length === 1);
  rd.words.forEach((w, i) => {
    const b = el('button', 'rd-word', w.show);
    b.onclick = () => sayReadingWord(i);
    text.append(b);
  });
  const mic = document.getElementById('rd-mic');
  mic.hidden = !readMicReady();
  document.getElementById('rd-ok').hidden = readMicReady();
  paintReading();
  if (!readMicReady()) {
    setReadingStatus(LocalStt.supported()
      ? 'Bé đọc to chữ đang sáng. Bố mẹ nghe và bấm ✅ khi bé đọc đúng. (Tải bộ nghe tiếng Việt trong Phụ huynh để máy tự nghe.)'
      : 'Bé đọc to chữ đang sáng. Bố mẹ nghe và bấm ✅ khi bé đọc đúng.');
  } else if (rd.micOn) {
    listenReading();
  } else {
    setReadingStatus('Bấm 🎤 rồi đọc to từng chữ nhé');
  }
}

function setReadingStatus(t) { document.getElementById('rd-status').textContent = t; }

function paintReading() {
  [...document.getElementById('rd-text-show').children].forEach((b, i) => {
    b.className = 'rd-word' + (rd.marks[i] ? ' ' + rd.marks[i] : '') + (i === rd.index ? ' current' : '');
  });
}

// Hearing a word: listening pauses so the voice is not taken for the child's.
async function sayReadingWord(i) {
  const listening = !!rd.turn;
  stopReadingMic();
  speakVi(rd.words[i].show);
  if (listening) {
    await waitSpeechEnd();
    if (rd && rd.micOn && !rd.turn) listenReading();
  }
}

async function sayReadingLine() {
  const listening = !!rd.turn;
  stopReadingMic();
  speakVi(rd.items[rd.line]);
  if (listening) {
    await waitSpeechEnd();
    if (rd && rd.micOn && !rd.turn) listenReading();
  }
}

function toggleReadingMic() {
  if (!rd) return;
  if (rd.turn) { rd.micOn = false; stopReadingMic(); setReadingStatus('Bấm 🎤 để đọc tiếp'); return; }
  rd.micOn = true;
  LessonAudio.stop();
  if (window.speechSynthesis) speechSynthesis.cancel();
  listenReading();
}

// One listening session from the current word; the words heard move the light along.
function listenReading() {
  const mic = document.getElementById('rd-mic');
  rd.base = rd.index;
  const line = rd.line;
  setReadingStatus('⏳ Tớ chuẩn bị nghe...');
  mic.classList.add('on');
  rd.turn = LocalStt.listen({
    lang: 'vi',
    hints: rd.items[rd.line],
    quietMs: 0, nothingMs: 12000, maxMs: 45000,
    onText: heard => {
      if (!rd || rd.line !== line) return;
      if (!heard) { setReadingStatus('👂 Tớ đang nghe, bé đọc chữ đang sáng nhé'); return; }
      const r = ReadingEngine.advance(rd.words, heard, rd.base, rd.skipped, readingEasy());
      if (r.index > rd.index) {
        Object.assign(rd.marks, r.marks);
        rd.index = r.index;
        paintReading();
      }
      setReadingStatus(r.nearMiss ? 'Gần đúng rồi! Bé đọc lại chữ này nhé 💪' : '👂 ' + heard);
      if (rd.index >= rd.words.length) lineDone();
    },
    onDone: () => {
      if (!rd || rd.line !== line) return;
      rd.turn = null;
      mic.classList.remove('on');
      if (rd.index < rd.words.length) setReadingStatus('Bấm 🎤 để đọc tiếp nhé');
    },
    onError: code => {
      if (!rd) return;
      rd.turn = null;
      rd.micOn = false;
      mic.classList.remove('on');
      setReadingStatus(code === 'not-allowed'
        ? 'Chưa cho phép dùng micro. Bố mẹ bật micro cho trang này trong Cài đặt Safari nhé.'
        : 'Micro chưa dùng được. Bố mẹ bấm ✅ khi bé đọc đúng nhé.');
      document.getElementById('rd-ok').hidden = false;
    },
  });
}

// ⏭ passes the lit word; ✅ (a parent listening) marks it read right.
function markReadingWord(mark) {
  if (!rd || rd.index >= rd.words.length) return;
  rd.marks[rd.index] = mark;
  if (mark === 'skip') rd.skipped.add(rd.index);
  rd.index++;
  // A word read right by hand also moves the listening start past it.
  if (mark === 'ok') rd.base = rd.index;
  paintReading();
  if (rd.index >= rd.words.length) lineDone();
}

function lineDone() {
  stopReadingMic();
  const marks = Object.values(rd.marks);
  rd.tally.ok += marks.filter(m => m === 'ok').length;
  rd.tally.near += marks.filter(m => m === 'near').length;
  rd.tally.skip += marks.filter(m => m === 'skip').length;
  rd.tally.total += rd.words.length;
  playDing();
  setReadingStatus('🎉 Giỏi lắm!');
  const id = rd.id;
  setTimeout(() => {
    if (!rd || rd.id !== id) return;
    if (rd.line + 1 < rd.items.length) { rd.line++; renderReadingLine(); return; }
    finishReading();
  }, 900);
}

function finishReading() {
  const t = rd.tally;
  const stars = ReadingEngine.grade(t.ok, t.near, t.total);
  const list = loadReadings();
  const r = list.find(x => x.id === rd.id);
  if (r) {
    r.results.push({ at: Date.now(), ok: t.ok, near: t.near, skip: t.skip, total: t.total, stars });
    saveReadings(list);
  }
  showPraise(() => exitReading());
}

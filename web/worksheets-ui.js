// ════════════════════════════════════════════════════════
//  WORKSHEETS — printable worksheet books (rendered to page images by
//  scripts/build-worksheets.js) shown under each subject, page by page, with the
//  child writing on the page with Apple Pencil (same pen-only input as everywhere).
//  Pages are kept offline in OfflineFiles once viewed, or a whole book on request.
// ════════════════════════════════════════════════════════
const WS_BASE = 'tailieu/';
const WS_CATALOG_KEY = 'beworksheets';   // last catalog fetched, for offline use
const WS_POS_KEY = 'besheetpos';         // { bookId: last page opened }
const WS_COLORS = ['#1c1c1e', '#2563EB', '#DC2626', '#16A34A', '#F59E0B'];

let wsCatalog = null;

async function loadWorksheetCatalog() {
  try {
    const res = await fetch(WS_BASE + 'catalog.json', { cache: 'no-store' });
    if (res.ok) {
      wsCatalog = await res.json();
      localStorage.setItem(WS_CATALOG_KEY, JSON.stringify(wsCatalog));
      return wsCatalog;
    }
  } catch (_) { /* offline: fall back to the stored catalog */ }
  wsCatalog = readJsonKey(WS_CATALOG_KEY);
  return wsCatalog.sections ? wsCatalog : null;
}

const wsPagePath = (book, page) => `${book.id}/${String(page).padStart(3, '0')}.webp`;
const wsBookPaths = book => Array.from({ length: book.pages }, (_, i) => wsPagePath(book, i + 1));

// Object URL for a page: from offline storage, else downloaded (and then kept offline).
async function wsPageUrl(path) {
  let blob = await OfflineFiles.get(path).catch(() => null);
  if (!blob) {
    const res = await fetch(WS_BASE + path);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    blob = await res.blob();
    OfflineFiles.put(path, blob).catch(() => {});
  }
  return URL.createObjectURL(blob);
}

// ── Sections under the subject's lesson list ────────────
async function renderWorksheetSections(subject) {
  const host = document.getElementById('sheets-list');
  host.innerHTML = '';
  const catalog = wsCatalog || await loadWorksheetCatalog();
  if (!catalog || lessonSubject !== subject) return;
  const pos = readJsonKey(WS_POS_KEY);
  catalog.sections.filter(s => s.subject === subject).forEach(sec => {
    host.append(el('h2', 'sheets-h', sec.icon + ' ' + sec.title));
    const grid = el('div', 'sheets-grid');
    sec.books.forEach(book => {
      const card = el('button', 'sheet-card');
      const thumb = el('div', 'sheet-thumb');
      const img = el('img');
      img.alt = '';
      img.loading = 'lazy';
      thumb.append(img);
      wsPageUrl(wsPagePath(book, 1)).then(u => { img.src = u; }).catch(() => {});
      const at = pos[book.id];
      card.append(thumb, el('span', 'sheet-name', book.title),
        el('span', 'sheet-meta', at ? `Đang ở trang ${at}/${book.pages}` : book.pages + ' trang'));
      card.addEventListener('click', () => openSheet(book, at || 1));
      grid.append(card);
    });
    host.append(grid);
  });
}

// ── Viewer ──────────────────────────────────────────────
let ws = null; // { book, page, color, erase, ink: Map(page → strokes), url }

function openSheet(book, page) {
  ws = { book, page, color: WS_COLORS[0], erase: false, ink: new Map(), url: null };
  document.getElementById('sheet').dataset.subject = lessonSubject;
  document.getElementById('sheet-title').textContent = book.title;
  renderSheetTools();
  showScreen('sheet');
  showSheetPage();
  updateSaveButton();
}

function closeSheet() {
  closeSheetJump();
  if (ws && ws.url) URL.revokeObjectURL(ws.url);
  ws = null;
  openSubject(lessonSubject);
}

function sheetGo(delta) {
  if (!ws) return;
  const next = ws.page + delta;
  if (next < 1 || next > ws.book.pages) return;
  ws.page = next;
  showSheetPage();
}

async function showSheetPage() {
  const { book, page } = ws;
  const pos = readJsonKey(WS_POS_KEY);
  pos[book.id] = page;
  localStorage.setItem(WS_POS_KEY, JSON.stringify(pos));
  document.getElementById('sheet-page').textContent = `📑 ${page} / ${book.pages}`;
  document.getElementById('sheet-prev').disabled = page <= 1;
  document.getElementById('sheet-next').disabled = page >= book.pages;
  const img = document.getElementById('sheet-img');
  const loading = document.getElementById('sheet-loading');
  loading.textContent = '⏳';
  loading.style.display = 'flex';
  img.style.visibility = 'hidden';
  try {
    const url = await wsPageUrl(wsPagePath(book, page));
    if (!ws || ws.book !== book || ws.page !== page) { URL.revokeObjectURL(url); return; } // turned again meanwhile
    if (ws.url) URL.revokeObjectURL(ws.url);
    ws.url = url;
    img.onload = () => { loading.style.display = 'none'; img.style.visibility = ''; layoutSheet(); };
    img.src = url;
  } catch (_) {
    loading.textContent = 'Chưa tải được trang này 📭\nCần mở app khi Mac đang bật máy chủ tài liệu.';
  }
}

// Fit the page inside the stage, then size the ink canvas exactly over it.
function layoutSheet() {
  if (!ws) return;
  const img = document.getElementById('sheet-img');
  const stage = document.getElementById('sheet-stage');
  const paper = document.getElementById('sheet-paper');
  if (!img.naturalWidth) return;
  const aspect = img.naturalWidth / img.naturalHeight;
  const sw = stage.clientWidth, sh = stage.clientHeight;
  const w = Math.min(sw, sh * aspect), h = w / aspect;
  paper.style.width = Math.floor(w) + 'px';
  paper.style.height = Math.floor(h) + 'px';
  setupInk();
}

function setupInk() {
  const canvas = freshCanvas('sheet-canvas');
  const ctx = setupCanvas(canvas);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const strokes = ws.ink.get(ws.page) || [];
  ws.ink.set(ws.page, strokes);
  // Strokes are stored in page fractions (0–1) so they survive rotation and resizing.
  const drawSeg = (s, a, b) => {
    ctx.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over';
    ctx.strokeStyle = s.color;
    ctx.lineWidth = (s.erase ? 28 : 4) * (w / 800);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(a[0] * w, a[1] * h); ctx.lineTo(b[0] * w, b[1] * h); ctx.stroke();
  };
  strokes.forEach(s => s.pts.forEach((p, i) => drawSeg(s, s.pts[Math.max(0, i - 1)], p)));
  let cur = null;
  makePenHandlers(canvas,
    (x, y) => {
      cur = { color: ws.color, erase: ws.erase, pts: [[x / w, y / h]] };
      strokes.push(cur);
      drawSeg(cur, cur.pts[0], cur.pts[0]);
    },
    (x, y) => {
      if (!cur) return;
      const p = [x / w, y / h];
      drawSeg(cur, cur.pts[cur.pts.length - 1], p);
      cur.pts.push(p);
    },
    () => { cur = null; });
}

function clearSheetPage() {
  if (!ws) return;
  ws.ink.set(ws.page, []);
  setupInk();
}

function renderSheetTools() {
  const box = document.getElementById('sheet-colors');
  box.innerHTML = '';
  WS_COLORS.forEach(c => {
    const b = el('button', 'sheet-color' + (!ws.erase && ws.color === c ? ' on' : ''));
    b.style.background = c;
    b.setAttribute('aria-label', 'Màu bút');
    b.addEventListener('click', () => { ws.color = c; ws.erase = false; renderSheetTools(); });
    box.append(b);
  });
  document.getElementById('sheet-eraser').classList.toggle('on', ws.erase);
}

function toggleSheetEraser() {
  if (!ws) return;
  ws.erase = !ws.erase;
  renderSheetTools();
}

// ── Quick jump: a grid of every page number ─────────────
function openSheetJump() {
  if (!ws) return;
  const grid = document.getElementById('sheet-jump-grid');
  grid.innerHTML = '';
  for (let p = 1; p <= ws.book.pages; p++) {
    const inked = (ws.ink.get(p) || []).length > 0;
    const b = el('button', 'sheet-jump-n' + (p === ws.page ? ' on' : '') + (inked ? ' inked' : ''), String(p));
    b.addEventListener('click', () => { closeSheetJump(); sheetGo(p - ws.page); });
    grid.append(b);
  }
  document.getElementById('sheet-jump').hidden = false;
  const cur = grid.querySelector('.on');
  if (cur) cur.scrollIntoView({ block: 'center' });
}

function closeSheetJump() {
  document.getElementById('sheet-jump').hidden = true;
}

// ── Finger swipe turns the page ─────────────────────────
// Only a finger swipes (the pen writes). While fingers draw ("cho phép ngón tay"
// in Phụ huynh) swiping is off. A resting palm must not turn pages, so the swipe
// ignores wide contacts, multi-touch, and touches right after the pen was used.
(function initSheetSwipe() {
  const stage = document.getElementById('sheet-stage');
  const paper = document.getElementById('sheet-paper');
  const MIN_DX = 70, MAX_MS = 800, PEN_QUIET_MS = 600, PALM_SIZE = 45;
  let sw = null, touches = 0, lastPen = 0;

  const reset = animate => {
    paper.style.transition = animate ? 'transform .2s ease-out' : '';
    paper.style.transform = '';
  };
  stage.addEventListener('pointerdown', e => {
    if (e.pointerType === 'pen') { lastPen = Date.now(); sw = null; reset(true); return; }
    if (e.pointerType !== 'touch') return;
    touches++;
    if (touches > 1 || sw) { sw = null; reset(true); return; } // two fingers or a palm: not a swipe
    if (!ws || allowFingerInput || Date.now() - lastPen < PEN_QUIET_MS) return;
    if (Math.max(e.width || 0, e.height || 0) > PALM_SIZE) return;
    sw = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now() };
  });
  stage.addEventListener('pointermove', e => {
    if (e.pointerType === 'pen') lastPen = Date.now();
    if (!sw || e.pointerId !== sw.id) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx)) { sw = null; reset(true); return; }
    // The page follows the finger a little; it resists at the first and last page.
    const edge = (dx > 0 && ws.page <= 1) || (dx < 0 && ws.page >= ws.book.pages);
    paper.style.transition = '';
    paper.style.transform = `translateX(${dx * (edge ? 0.15 : 0.5)}px)`;
  });
  const end = e => {
    if (e.pointerType === 'touch') touches = Math.max(0, touches - 1);
    if (!sw || e.pointerId !== sw.id) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y, quick = Date.now() - sw.t <= MAX_MS;
    sw = null;
    reset(true);
    if (e.type !== 'pointerup' || !quick || Math.abs(dx) < MIN_DX || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    sheetGo(dx < 0 ? 1 : -1);
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
})();

// ── Keep a whole book offline ───────────────────────────
async function updateSaveButton() {
  if (!ws) return;
  const btn = document.getElementById('sheet-save');
  const paths = wsBookPaths(ws.book);
  const have = await OfflineFiles.countStored(paths).catch(() => 0);
  btn.disabled = have === paths.length;
  btn.textContent = have === paths.length ? '✅ Đã lưu cả quyển' : '📥 Lưu cả quyển';
}

async function saveSheetBook() {
  if (!ws) return;
  const book = ws.book;
  const btn = document.getElementById('sheet-save');
  btn.disabled = true;
  const r = await OfflineFiles.ensure(wsBookPaths(book), WS_BASE, (done, total) => {
    if (ws && ws.book === book) btn.textContent = `📥 ${done}/${total}`;
  });
  if (!ws || ws.book !== book) return;
  if (r.failed) { btn.disabled = false; btn.textContent = `⚠️ Thiếu ${r.failed} trang – thử lại`; }
  else updateSaveButton();
}

// Re-fit the page whenever the stage itself changes size (rotating the iPad, entering
// full screen). On iPad, window "resize" can fire before the rotated layout is done, so
// it measured the old size; a ResizeObserver fires after layout with the new size.
const relayoutSheet = () => {
  if (ws && document.getElementById('sheet').classList.contains('active')) layoutSheet();
};
if (window.ResizeObserver) new ResizeObserver(relayoutSheet).observe(document.getElementById('sheet-stage'));
else window.addEventListener('resize', relayoutSheet);
window.addEventListener('orientationchange', () => setTimeout(relayoutSheet, 300));

// ════════════════════════════════════════════════════════
//  ENGLISH PAGES — listen and say (no microphone), listen and pick a picture,
//  and scripted talks with a friendly bot. Talks use the microphone through the on-device
//  recogniser (LocalStt, once a parent downloaded it) or else Safari's speech recognition
//  (https page, network); otherwise the child answers by tapping a suggested reply, which
//  is then read aloud for them to copy.
//  Uses the lesson player's helpers (el, setPrompt, shake, speakVi, speakSeq, speakEn,
//  playDing, showPraise, nextExercise, waitSpeechEnd).
// ════════════════════════════════════════════════════════

// The Vietnamese instruction is said on the first page of a kind, the English line every time.
function englishPrompt(ex, withEnglish) {
  const prev = lp.exercises[lp.idx - 1];
  const parts = [];
  if (!prev || prev.type !== ex.type) parts.push({ text: LessonEngine.speechFor(ex).prompt });
  if (withEnglish) parts.push({ text: ex.en, en: true });
  return parts;
}

// ── Listen and say ──────────────────────────────────────
function renderSay(ex, body) {
  const group = el('div', 'lp-group en-say');
  body.append(group);
  setPrompt(group, '👂 Nghe rồi nói theo 🗣️');
  const card = el('div', 'en-card');
  const pic = el('button', 'en-pic', ex.emoji);
  pic.onclick = () => speakEn(ex.en);
  const word = el('div', 'en-word' + (ex.en.length > 14 ? ' long' : ''), ex.en);
  card.append(pic, word);
  if (ex.vi) {
    const vi = el('button', 'en-vi', '🇻🇳 ' + ex.vi);
    vi.onclick = () => speakVi(ex.vi);
    card.append(vi);
  }
  group.append(card);
  const row = el('div', 'lp-actions');
  const again = el('button', 'lp-btn ghost', '🔊 Nghe');
  again.onclick = () => speakEn(ex.en);
  const slow = el('button', 'lp-btn ghost', '🐢 Nghe chậm');
  slow.onclick = () => speakEn(ex.en, true);
  const done = el('button', 'lp-btn primary', '✅ Con nói rồi');
  done.onclick = () => { done.disabled = true; playDing(); showPraise(nextExercise); };
  row.append(again, slow, done);
  group.append(row);
  lp.promptSeq = englishPrompt(ex, true);
}

// ── Listen and pick ─────────────────────────────────────
function renderHear(ex, body) {
  const group = el('div', 'lp-group en-hear');
  body.append(group);
  setPrompt(group, '👂 Nghe rồi chọn hình đúng');
  const ear = el('button', 'en-listen', '🔊');
  ear.setAttribute('aria-label', 'Nghe lại');
  ear.onclick = () => speakEn(ex.en);
  group.append(ear);
  const grid = el('div', 'en-choices');
  let solved = false;
  ex.choices.forEach(c => {
    const b = el('button', 'en-choice', c.emoji);
    b.onclick = () => {
      if (solved || b.classList.contains('wrong')) return;
      if (c.en !== ex.en) {
        shake(b); b.classList.add('wrong');
        speakSeq([{ text: LessonEngine.PHRASES.retry }, { text: ex.en, en: true }]);
        return;
      }
      solved = true;
      b.classList.add('right');
      b.append(el('span', 'en-choice-word', ex.en));
      playDing();
      speakEn(ex.en);
      showPraise(nextExercise);
    };
    grid.append(b);
  });
  group.append(grid);
  lp.promptSeq = englishPrompt(ex, true);
}

// ── Talk with a bot ─────────────────────────────────────
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
// Safari only opens the microphone on https (or localhost) pages.
const micAvailable = () => LocalStt.usable() || (!!SpeechRec && window.isSecureContext);
const MIC_ERRORS = {
  'not-allowed': 'Chưa cho phép dùng micro. Bố mẹ bật micro cho trang này trong Cài đặt Safari nhé.',
  'service-not-allowed': 'iPad chưa bật Đọc chính tả (Cài đặt → Chung → Bàn phím → Bật Đọc chính tả).',
  network: 'Cần có mạng để nghe giọng bé. Bé chạm câu gợi ý nhé.',
  'no-speech': 'Tớ chưa nghe thấy. Bé bấm 🎤 nói lại nhé.',
};

function renderChat(ex, body) {
  body.classList.remove('centered');
  const wrap = el('div', 'en-chat');
  const log = el('div', 'en-log');
  const bar = el('div', 'en-bar');
  const chips = el('div', 'en-chips');
  const mic = el('button', 'en-mic', '🎤');
  mic.setAttribute('aria-label', 'Bấm để nói');
  const status = el('div', 'en-status');
  bar.append(chips, el('div', 'en-mic-col'));
  bar.lastChild.append(mic, status);
  wrap.append(log, bar);
  body.append(wrap);

  let step = 0, misses = 0, busy = true, rec = null;
  const hasMic = micAvailable();
  if (!hasMic) mic.hidden = true;
  const idleText = hasMic ? 'Bấm 🎤 rồi nói, hoặc chạm câu gợi ý' : 'Chạm vào câu trả lời nhé';

  const scroll = () => { log.scrollTop = log.scrollHeight; };
  const bubble = (who, text, vi) => {
    const row = el('div', 'en-msg ' + who);
    if (who === 'bot') row.append(el('span', 'en-avatar', ex.bot));
    const b = el('button', 'en-bubble');
    b.append(el('span', 'en-bubble-en', text));
    if (vi) b.append(el('span', 'en-bubble-vi', vi));
    b.onclick = () => (who === 'bot' && vi ? speakSeq([{ text, en: true }, { text: vi }]) : speakEn(text));
    row.append(b);
    log.append(row);
    scroll();
  };
  const setBusy = on => {
    busy = on;
    wrap.classList.toggle('busy', on);
    status.textContent = on ? '' : idleText;
  };
  const showChips = () => {
    chips.innerHTML = '';
    ex.steps[step].replies.forEach(r => {
      const c = el('button', 'en-chip' + (misses >= 2 ? ' hint' : ''));
      c.append(el('span', 'en-chip-emoji', r.emoji || '💬'), el('span', '', r.say));
      c.onclick = () => { if (!busy) answer(r.say, true); };
      chips.append(c);
    });
  };
  const botSay = async (text, vi) => {
    bubble('bot', text, vi);
    await speakSeq([{ text, en: true }]);
  };
  const ask = async () => {
    setBusy(true);
    chips.innerHTML = '';
    const st = ex.steps[step];
    await botSay(st.bot, st.vi);
    if (!lp || lp.chatToken !== token) return;
    showChips();
    setBusy(false);
  };
  const answer = async (text, tapped) => {
    stopRec();
    setBusy(true);
    bubble('kid', text);
    if (tapped) await speakEn(text); // the child hears the model answer to copy
    const res = LessonEngine.chatAnswer(ex.steps[step], text);
    await botSay(res.text);
    if (!lp || lp.chatToken !== token) return;
    if (res.again) {
      misses++;
      showChips(); // after two misses the suggestions glow
      setBusy(false);
      if (misses >= 2) status.textContent = 'Bé chạm vào câu gợi ý nhé 👇';
      return;
    }
    misses = 0;
    step++;
    if (step < ex.steps.length) { ask(); return; }
    await botSay(ex.end);
    if (!lp || lp.chatToken !== token) return;
    status.textContent = '🎉';
    playDing();
    showPraise(nextExercise);
  };

  // Microphone: one listening turn per tap. `rec` is { finish(), cancel() } while listening.
  const stopRec = () => { if (rec) { rec.cancel(); rec = null; } mic.classList.remove('on'); };
  const heardNothing = () => { if (!busy) status.textContent = MIC_ERRORS['no-speech']; };
  const micFailed = code => { stopRec(); status.textContent = MIC_ERRORS[code] || 'Micro chưa nghe được. Bé chạm câu gợi ý nhé.'; };

  // On the iPad itself (no network): the words show while the child talks; the turn ends
  // when they stop, or when they tap 🎤 again.
  const listenLocal = () => {
    const st = ex.steps[step];
    const hints = st.replies.map(r => r.say + ' ' + r.match.join(' ')).join(' ');
    rec = LocalStt.listen({
      hints,
      onText: t => { status.textContent = t ? '👂 ' + t : '👂 Tớ đang nghe... Nói xong bấm 🎤'; },
      onDone: t => {
        rec = null;
        mic.classList.remove('on');
        if (t) answer(t, false); else heardNothing();
      },
      onError: code => { rec = null; micFailed(code); },
    });
  };

  // Safari's recognition (needs a network): the best of a few guesses is matched.
  const listenWeb = () => {
    const sr = new SpeechRec();
    sr.lang = 'en-US';
    sr.interimResults = false;
    sr.maxAlternatives = 3;
    let heard = false;
    rec = { finish: () => sr.stop(), cancel: () => { try { sr.abort(); } catch (_) {} } };
    sr.onresult = e => {
      heard = true;
      const alts = [...e.results[0]].map(a => a.transcript);
      const best = alts.find(t => LessonEngine.chatMatch(ex.steps[step], t) >= 0) || alts[0] || '';
      stopRec();
      if (best.trim()) answer(best.trim(), false);
    };
    sr.onerror = e => { if (e.error !== 'aborted') micFailed(e.error); else stopRec(); };
    sr.onend = () => { if (rec && !heard) { stopRec(); heardNothing(); } };
    sr.start();
    status.textContent = '👂 Tớ đang nghe...';
  };

  mic.onclick = () => {
    if (busy) return;
    if (rec) { rec.finish(); return; } // second tap: done talking
    LessonAudio.stop();
    if (window.speechSynthesis) speechSynthesis.cancel();
    try {
      if (LocalStt.usable()) listenLocal(); else listenWeb();
      mic.classList.add('on');
    } catch (_) {
      micFailed();
    }
  };

  // A newer page (or leaving the lesson) stops this talk's microphone and pending turns.
  const token = lp.chatToken = {};
  lp.stopMic = () => { stopRec(); lp.chatToken = null; };
  lp.promptSeq = [{ text: LessonEngine.speechFor(ex).prompt }];
  // The player says the Vietnamese instruction first; the bot starts once it is done.
  setTimeout(async () => { await waitSpeechEnd(); if (lp && lp.chatToken === token) ask(); }, 300);
}

// ── Parent screen: download the on-device recogniser and try it ─────
let sttTest = null;
function renderSttCard() {
  const status = document.getElementById('stt-status');
  const install = document.getElementById('stt-install');
  const test = document.getElementById('stt-test');
  if (!status) return;
  const ok = LocalStt.supported();
  if (LocalStt.isInstalled()) {
    status.textContent = ok
      ? '✅ Đã tải. Bé bấm 🎤 trong bài Nói chuyện là máy nghe được, không cần mạng.'
      : '✅ Đã tải, nhưng micro chỉ dùng được khi mở app bằng link https (link Vercel).';
  } else {
    status.textContent = '⬜ Chưa tải (khoảng ' + LocalStt.sizeMb() + ' MB). Khi chưa tải, micro dùng nhận giọng của Safari, cần có mạng.';
  }
  install.hidden = LocalStt.isInstalled();
  install.disabled = false;
  test.hidden = !(ok && LocalStt.isInstalled());
  test.textContent = '🎤 Thử nói';
}

async function installStt() {
  const status = document.getElementById('stt-status');
  const install = document.getElementById('stt-install');
  install.disabled = true;
  try {
    await LocalStt.install(f => { status.textContent = '⬇️ Đang tải... ' + Math.round(f * 100) + '%'; });
    renderSttCard();
  } catch (err) {
    install.disabled = false;
    status.textContent = '⚠️ Tải chưa xong (' + err.message + '). Kiểm tra mạng rồi bấm tải lại.';
  }
}

function testStt() {
  const status = document.getElementById('stt-status');
  const test = document.getElementById('stt-test');
  if (sttTest) { sttTest.finish(); return; }
  LessonAudio.stop();
  status.textContent = '⏳ Đang chuẩn bị...';
  test.textContent = '⏹ Nói xong';
  sttTest = LocalStt.listen({
    onText: t => { status.textContent = '👂 ' + (t || 'Đang nghe, hãy nói một câu tiếng Anh...'); },
    onDone: t => {
      sttTest = null;
      test.textContent = '🎤 Thử nói';
      status.textContent = t ? '✅ Máy nghe được: “' + t + '”' : 'Chưa nghe thấy gì. Thử nói to và gần iPad hơn nhé.';
    },
    onError: code => {
      sttTest = null;
      test.textContent = '🎤 Thử nói';
      status.textContent = '⚠️ ' + (MIC_ERRORS[code] || 'Micro chưa dùng được: ' + code);
    },
  });
}

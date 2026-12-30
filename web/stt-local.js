// ════════════════════════════════════════════════════════
//  LOCAL SPEECH-TO-TEXT — English and Vietnamese speech recognition that runs on the
//  iPad itself (tinyasr in stt-worker.js). A parent downloads the engine and a language's
//  model once (~36 MB each, kept in IndexedDB by OfflineFiles); after that the child's
//  voice is recognised without a network, and the audio never leaves the device.
//  One model is loaded at a time: switching language restarts the worker.
//
//  LocalStt.listen() opens the microphone, streams the words heard so far to onText,
//  and ends by itself once the child stops talking (or on finish()), calling onDone
//  with the final text.
// ════════════════════════════════════════════════════════
const LocalStt = (() => {
  // Engine and voice detector first, then the language's model (the order engine() reads them).
  const COMMON = [
    { path: 'stt/tinyasr.wasm', mb: 0.9 },
    { path: 'stt/silero_vad.onnx.gz', mb: 1.9 },
  ];
  const MODELS = {
    en: { path: 'stt/en-ru-uk.tzf.gz', mb: 33.4 },
    vi: { path: 'stt/vi.tzf.gz', mb: 36.8 },
  };
  const filesFor = lang => COMMON.concat(MODELS[lang]);
  const totalMb = lang => filesFor(lang).reduce((s, f) => s + f.mb, 0);
  const QUIET_MS = 1300;   // after words were heard, this much without new ones ends the turn
  const NOTHING_MS = 7000; // no words at all by then: stop listening
  const MAX_MS = 12000;    // a turn never runs longer

  const installed = { en: false, vi: false };
  let worker = null, enginePromise = null, engineLang = null;
  let current = null; // the listening turn, if any
  let turnCount = 0;

  // Safari needs https for the microphone; the rest is in every recent iPad Safari.
  const supported = () => !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia &&
    window.AudioWorkletNode && window.Worker && typeof DecompressionStream === 'function' && typeof WebAssembly === 'object');

  async function check() {
    for (const lang of Object.keys(MODELS)) {
      const files = filesFor(lang).map(f => f.path);
      try { installed[lang] = (await OfflineFiles.countStored(files)) === files.length; } catch (_) { installed[lang] = false; }
    }
    return installed;
  }

  // Downloads a language's files not stored yet. onProgress(fraction 0..1).
  async function install(lang, onProgress) {
    const TOTAL_MB = totalMb(lang);
    let doneMb = 0;
    for (const f of filesFor(lang)) {
      if (await OfflineFiles.get(f.path)) { doneMb += f.mb; continue; }
      const res = await fetch(f.path, { cache: 'no-store' });
      if (!res.ok) throw new Error(f.path + ': HTTP ' + res.status);
      const total = +res.headers.get('content-length') || f.mb * 1e6;
      const reader = res.body.getReader(), parts = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        if (onProgress) onProgress(Math.min(1, (doneMb + f.mb * Math.min(1, got / total)) / TOTAL_MB));
      }
      await OfflineFiles.put(f.path, new Blob(parts));
      doneMb += f.mb;
    }
    if (onProgress) onProgress(1);
    return check();
  }

  // Starts the worker with the language's model (about a second on an iPad); kept until
  // another language is needed.
  function engine(lang) {
    if (enginePromise && engineLang === lang) return enginePromise;
    if (worker) { worker.terminate(); worker = null; }
    engineLang = lang;
    enginePromise = (async () => {
      const [wasm, vad, model] = await Promise.all(filesFor(lang).map(async f => {
        const blob = await OfflineFiles.get(f.path);
        if (!blob) throw new Error('missing ' + f.path);
        return blob.arrayBuffer();
      }));
      worker = new Worker('stt-worker.js');
      await new Promise((resolve, reject) => {
        worker.onmessage = e => {
          if (e.data.type === 'ready') resolve();
          else if (e.data.type === 'error') reject(new Error(e.data.text));
        };
        worker.onerror = e => { e.preventDefault(); reject(new Error(e.message || 'worker failed')); };
        worker.postMessage({ type: 'init', wasm, model, vad }, [wasm, model, vad]);
      });
      // Only the current turn's answers count: a turn that was replaced may still be finishing.
      worker.onmessage = e => { if (current && current.id === e.data.id) current.onWorker(e.data); };
    })();
    enginePromise.catch(() => {
      if (worker) worker.terminate();
      worker = null;
      enginePromise = null; // a later tap tries again
      engineLang = null;
    });
    return enginePromise;
  }

  // Resamples the microphone to 16 kHz mono in 40 ms chunks (the rate tinyasr hears).
  const WORKLET = `class P extends AudioWorkletProcessor{constructor(){super();this.r=sampleRate/16000;this.t=0;this.p=0;this.q=0;this.o=[]}
process(i){const c=i[0][0];if(!c)return true;const r=this.r,n=c.length,x=new Float32Array(n);
for(let j=0;j<n;j++){const a=j>0?c[j-1]:this.p,b=c[j],d=j+1<n?c[j+1]:c[j];x[j]=r>=2?(a+b+d)/3:b}
let t=this.t;while(t<n-1){const k=Math.floor(t),f=t-k,a=k<0?this.q:x[k];this.o.push(a+(x[k+1]-a)*f);t+=r}
this.t=t-n;this.p=c[n-1];this.q=x[n-1];
if(this.o.length>=640){const o=Float32Array.from(this.o);this.o=[];this.port.postMessage(o,[o.buffer])}return true}}
registerProcessor("stt-16k",P)`;

  const wordsText = ws => ws.map(w => w.text).join(' ');

  // One listening turn. opts: { lang ('en' | 'vi', default 'en'), hints, onText(text), onDone(text),
  // onError(message), quietMs, nothingMs, maxMs } (0 turns that limit off).
  // Returns { finish(), cancel() }: finish ends the turn now and keeps what was heard.
  function listen(opts) {
    if (current) current.cancel();
    // Created inside the tap, so Safari lets it run.
    const ctx = new AudioContext();
    ctx.resume().catch(() => {});
    let stream = null, timer = null, ended = false, stopping = false, live = false;
    let committed = [], partial = [], lastText = '', lastChange = 0;
    const started = performance.now();
    const lang = opts.lang || 'en';
    const quietMs = opts.quietMs ?? QUIET_MS, nothingMs = opts.nothingMs ?? NOTHING_MS, maxMs = opts.maxMs ?? MAX_MS;

    const closeMic = () => {
      clearInterval(timer);
      if (stream) stream.getTracks().forEach(t => t.stop());
      ctx.close().catch(() => {});
    };
    const text = () => wordsText(committed.concat(partial)).trim();

    const turn = {
      id: ++turnCount,
      onWorker(m) {
        if (ended) return;
        if (m.type === 'events') {
          for (const e of m.ev) {
            if (e.type === 'commit') { committed = committed.concat(e.words); partial = []; }
            else if (e.type === 'replace') { committed = e.words.slice(); partial = []; }
            else if (e.type === 'partial') partial = e.open.concat(e.tail);
            else if (e.type === 'eou' && e.p > 0.5 && text()) turn.finish();
          }
          const t = text();
          if (t !== lastText) { lastText = t; lastChange = performance.now(); if (opts.onText) opts.onText(t); }
        } else if (m.type === 'done') {
          ended = true;
          current = null;
          if (opts.onDone) opts.onDone(wordsText(committed.concat(partial)).replace(/\.\.\.$/, '').trim());
        } else if (m.type === 'error') {
          turn.fail(m.text);
        }
      },
      finish() {
        if (ended || stopping) return;
        stopping = true;
        closeMic();
        if (live) { worker.postMessage({ type: 'stop' }); return; }
        // Stopped before the microphone was open: nothing was heard.
        ended = true;
        if (current === turn) current = null;
        if (opts.onDone) opts.onDone('');
      },
      cancel() {
        if (ended) return;
        ended = true;
        closeMic();
        if (worker) worker.postMessage({ type: 'cancel' });
        if (current === turn) current = null;
      },
      fail(message) {
        if (ended) return;
        turn.cancel();
        if (opts.onError) opts.onError(message);
      },
    };
    current = turn;

    (async () => {
      try {
        await engine(lang);
        if (ended) return;
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        if (ended) { stream.getTracks().forEach(t => t.stop()); return; }
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
        await ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        if (ended) return closeMic();
        worker.postMessage({ type: 'start', id: turn.id, lang, hints: opts.hints || '' });
        live = true;
        const node = new AudioWorkletNode(ctx, 'stt-16k');
        node.port.onmessage = e => {
          if (!ended && !stopping) worker.postMessage({ type: 'audio', x: e.data }, [e.data.buffer]);
        };
        ctx.createMediaStreamSource(stream).connect(node);
        // Not awaited: a context Safari keeps suspended would hang here; the timer below still ends the turn.
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        lastChange = performance.now();
        if (opts.onText) opts.onText('');
        timer = setInterval(() => {
          const now = performance.now();
          if ((quietMs && lastText && now - lastChange > quietMs) || (nothingMs && !lastText && now - started > nothingMs) ||
            (maxMs && now - started > maxMs)) {
            turn.finish();
          }
        }, 200);
      } catch (err) {
        const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
        turn.fail(denied ? 'not-allowed' : String((err && err.message) || err));
      }
    })();

    return { finish: () => turn.finish(), cancel: () => turn.cancel() };
  }

  return {
    supported,
    check,
    install,
    listen,
    usable: (lang = 'en') => installed[lang] && supported(),
    isInstalled: (lang = 'en') => installed[lang],
    sizeMb: lang => Math.round(totalMb(lang)),
  };
})();

LocalStt.check();

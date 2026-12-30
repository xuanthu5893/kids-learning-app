// ════════════════════════════════════════════════════════
//  LOCAL SPEECH-TO-TEXT — English speech recognition that runs on the iPad itself
//  (tinyasr in stt-worker.js). A parent downloads the engine and model once (~36 MB,
//  kept in IndexedDB by OfflineFiles); after that the child's voice is recognised
//  without a network, and the audio never leaves the device.
//
//  LocalStt.listen() opens the microphone, streams the words heard so far to onText,
//  and ends by itself once the child stops talking (or on finish()), calling onDone
//  with the final text.
// ════════════════════════════════════════════════════════
const LocalStt = (() => {
  const FILES = [
    { path: 'stt/tinyasr.wasm', mb: 0.9 },
    { path: 'stt/silero_vad.onnx.gz', mb: 1.9 },
    { path: 'stt/en-ru-uk.tzf.gz', mb: 33.4 },
  ];
  const TOTAL_MB = FILES.reduce((s, f) => s + f.mb, 0);
  const QUIET_MS = 1300;   // after words were heard, this much without new ones ends the turn
  const NOTHING_MS = 7000; // no words at all by then: stop listening
  const MAX_MS = 12000;    // a turn never runs longer

  let installed = false;
  let worker = null, enginePromise = null;
  let current = null; // the listening turn, if any
  let turnCount = 0;

  // Safari needs https for the microphone; the rest is in every recent iPad Safari.
  const supported = () => !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia &&
    window.AudioWorkletNode && window.Worker && typeof DecompressionStream === 'function' && typeof WebAssembly === 'object');

  async function check() {
    try { installed = (await OfflineFiles.countStored(FILES.map(f => f.path))) === FILES.length; } catch (_) { installed = false; }
    return installed;
  }

  // Downloads the files not stored yet. onProgress(fraction 0..1).
  async function install(onProgress) {
    let doneMb = 0;
    for (const f of FILES) {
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

  // Starts the worker and loads the model once (about a second on an iPad).
  function engine() {
    if (enginePromise) return enginePromise;
    enginePromise = (async () => {
      const [wasm, vad, model] = await Promise.all(FILES.map(async f => {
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

  // One listening turn. opts: { hints, onText(text), onDone(text), onError(message) }.
  // Returns { finish(), cancel() }: finish ends the turn now and keeps what was heard.
  function listen(opts) {
    if (current) current.cancel();
    // Created inside the tap, so Safari lets it run.
    const ctx = new AudioContext();
    ctx.resume().catch(() => {});
    let stream = null, timer = null, ended = false, stopping = false, live = false;
    let committed = [], partial = [], lastText = '', lastChange = 0;
    const started = performance.now();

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
        await engine();
        if (ended) return;
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        if (ended) { stream.getTracks().forEach(t => t.stop()); return; }
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
        await ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        if (ended) return closeMic();
        worker.postMessage({ type: 'start', id: turn.id, hints: opts.hints || '' });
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
          if ((lastText && now - lastChange > QUIET_MS) || (!lastText && now - started > NOTHING_MS) || now - started > MAX_MS) {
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
    usable: () => installed && supported(),
    isInstalled: () => installed,
    sizeMb: () => Math.round(TOTAL_MB),
  };
})();

LocalStt.check();

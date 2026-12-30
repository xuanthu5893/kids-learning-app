// ════════════════════════════════════════════════════════
//  SPEECH-TO-TEXT WORKER — runs tinyasr (WebAssembly, Apache-2.0, see stt/SOURCE.txt)
//  off the page's thread. The page sends 16 kHz mono float audio; tinyasr does the
//  streaming recognition, voice detection and the final full-context pass. Messages:
//    {type:'init', wasm, model, vad}  → {type:'ready'} | {type:'error', text}
//    {type:'start', id, lang, hints}  new recording in `lang` (one the model has), biased toward `hints`
//    {type:'audio', x}                → {type:'events', id, ev:[...]} (commit / partial / eou)
//    {type:'stop'}                    → {type:'events', id, ev} then {type:'done', id}
//    {type:'cancel'}                  drops the recording, no answer
// ════════════════════════════════════════════════════════
let x = null, M = 0, S = 0, id = 0; // id: the page's number for the current recording, echoed back
const BEAM = 1; // greedy final pass: the fastest, and the answers are short

const mem = () => new Uint8Array(x.memory.buffer);
function str(p) {
  if (!p) return null;
  const m = mem();
  let e = p;
  while (m[e]) e++;
  return new TextDecoder().decode(m.slice(p, e));
}
function put(bytes) {
  const p = x.tinyasr_alloc(bytes.length);
  mem().set(bytes, p);
  return [p, bytes.length];
}
const cstr = s => put(new TextEncoder().encode(s + '\0'));
const free = ([p, n]) => x.tinyasr_dealloc(p, n);

// Gzip data unpacked; anything else as it is (a server may already have unpacked it).
async function gunzip(buf) {
  const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

function events(json) {
  return json ? JSON.parse(json) : [];
}

function endSession() {
  if (S) { x.tinyasr_session_free(S); S = 0; }
}

onmessage = async ev => {
  const m = ev.data;
  try {
    if (m.type === 'init') {
      const [model, vad] = await Promise.all([gunzip(m.model), gunzip(m.vad)]);
      const mod = await WebAssembly.compile(m.wasm);
      x = (await WebAssembly.instantiate(mod, { env: { now: () => performance.now() / 1000 } })).exports;
      const a = put(new Uint8Array(model)), v = put(new Uint8Array(vad)), err = x.tinyasr_alloc(256);
      mem()[err] = 0;
      M = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
      free(a); free(v);
      const why = str(err);
      x.tinyasr_dealloc(err, 256);
      if (!M) throw new Error(why || 'could not load the speech model');
      postMessage({ type: 'ready' });
    } else if (m.type === 'start') {
      endSession();
      id = m.id;
      const lang = cstr(m.lang || 'en'), err = x.tinyasr_alloc(256);
      mem()[err] = 0;
      S = x.tinyasr_session_new(M, lang[0], x.tinyasr_clock(), BEAM, 0, err, 256);
      const why = str(err);
      free(lang); x.tinyasr_dealloc(err, 256);
      if (!S) throw new Error(why || 'could not start listening');
      // The replies the bot is waiting for: those words win over sound-alikes.
      if (m.hints) {
        const h = cstr(m.hints);
        x.tinyasr_session_set_context(S, 0, h[0], 0, 0);
        free(h);
      }
    } else if (m.type === 'audio') {
      if (!S) return;
      const n = m.x.length, p = x.tinyasr_alloc(n * 4);
      new Float32Array(x.memory.buffer, p, n).set(m.x);
      const out = str(x.tinyasr_session_push(S, p, n));
      x.tinyasr_dealloc(p, n * 4);
      const list = events(out);
      if (list.length) postMessage({ type: 'events', id, ev: list });
    } else if (m.type === 'stop') {
      if (S) postMessage({ type: 'events', id, ev: events(str(x.tinyasr_session_finish(S))) });
      endSession();
      postMessage({ type: 'done', id });
    } else if (m.type === 'cancel') {
      endSession();
    }
  } catch (err) {
    endSession();
    postMessage({ type: 'error', id, text: String((err && err.message) || err) });
  }
};

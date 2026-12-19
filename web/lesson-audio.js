// ════════════════════════════════════════════════════════
//  LESSON AUDIO — recorded sentences (made on a Mac by scripts/generate-lesson-audio.js),
//  stored offline by OfflineFiles and played through Web Audio.
// ════════════════════════════════════════════════════════
const LessonAudio = (() => {
  let ctx = null, current = [], endsAt = 0; // sources playing or scheduled
  const decoded = new Map(); // path → AudioBuffer
  const ensure = (paths, baseUrl) => OfflineFiles.ensure(paths, baseUrl);

  // iPad only lets audio start from a user gesture; resuming the context on the first
  // touch unlocks it for the rest of the session (later plays can then be programmatic).
  function context() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    return ctx;
  }
  const unlock = () => { try { context().resume(); } catch (_) {} };
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('touchend', unlock, { capture: true });

  function stop() {
    current.forEach(src => { try { src.stop(); } catch (_) {} });
    current = [];
    endsAt = 0;
  }

  // True while a recording is still playing (or scheduled to play).
  const busy = () => !!ctx && current.length > 0 && ctx.currentTime < endsAt;

  async function decode(path) {
    let buf = decoded.get(path);
    if (!buf) {
      const blob = await OfflineFiles.get(path);
      if (!blob) return null;
      const data = await blob.arrayBuffer();
      buf = await new Promise((res, rej) => context().decodeAudioData(data, res, rej));
      decoded.set(path, buf);
    }
    return buf;
  }

  // Plays the stored file at `path`, or several files one after another (an array).
  // Resolves true if it played, false if any file is unavailable.
  async function play(paths) {
    stop();
    try {
      const bufs = await Promise.all([].concat(paths).map(decode));
      if (!bufs.length || bufs.some(b => !b)) return false;
      const ac = context();
      if (ac.state !== 'running') {
        // Without a prior user gesture resume() never settles; give up quickly so the
        // caller can fall back to text-to-speech instead of staying silent.
        await Promise.race([ac.resume(), new Promise(r => setTimeout(r, 800))]);
        if (ac.state !== 'running') return false;
      }
      stop(); // another play may have started while this one was decoding
      const GAP = 0.12; // seconds between chained clips, like the pause after a comma
      let at = ac.currentTime;
      current = bufs.map(buf => {
        const src = ac.createBufferSource();
        src.buffer = buf;
        src.connect(ac.destination);
        src.start(at);
        at += buf.duration + GAP;
        return src;
      });
      endsAt = at;
      return true;
    } catch (_) {
      return false;
    }
  }

  return { ensure, play, stop, busy };
})();

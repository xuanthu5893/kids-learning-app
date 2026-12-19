// ════════════════════════════════════════════════════════
//  APP SHELL — child-locked full screen and "add to Home Screen" help.
//  On iPad the reliable full screen is opening the app from its Home Screen icon
//  (manifest display: standalone, no Safari bars); the Fullscreen API is a quick
//  alternative inside Safari. Both buttons hide once the app runs from its icon.
// ════════════════════════════════════════════════════════
const AppShell = (() => {
  let installPrompt = null; // Chrome/Android only: the browser's own install dialog
  // Child lock: once full screen is entered, leaving it (e.g. Safari's swipe-down) shows a
  // cover that re-enters full screen on the next tap. Only the grown-up gesture unlocks:
  // hold a finger still for 3 s outside drawing areas, then drag the 🔓 icon into the ring.
  let locked = false, unlocking = false;
  const HOLD_MS = 3000, HOLD_SLOP = 14;

  const isStandalone = () =>
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
  const fsEnabled = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);

  function refresh() {
    // No exit button while in full screen: leaving is only through the hold-and-drag gesture.
    document.getElementById('shell-actions').hidden = isStandalone() || !!fsElement();
  }

  async function enterFullscreen() {
    const root = document.documentElement;
    await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
  }

  async function toggleFullscreen() {
    if (!fsEnabled()) { openInstallHelp(true); return; } // e.g. iPhone Safari: only the icon gives full screen
    try {
      await enterFullscreen();
      locked = true;
    } catch (_) { openInstallHelp(true); }
    refresh();
  }

  function onFullscreenChange() {
    if (!fsElement() && locked) {
      if (unlocking) { locked = false; unlocking = false; }
      else document.getElementById('fs-guard').hidden = false; // left by swipe: cover until next tap
    }
    if (fsElement()) document.getElementById('fs-guard').hidden = true;
    refresh();
  }

  // Tap on the cover: back to full screen (the tap is the user gesture the browser requires).
  async function resumeFullscreen() {
    try { await enterFullscreen(); } catch (_) { locked = false; }
    document.getElementById('fs-guard').hidden = true;
  }

  // ── Grown-up unlock: hold 3 s, then drag 🔓 into the ring ──
  let hold = null; // { id, x, y, timer, ring }
  function cancelHold() {
    if (!hold) return;
    clearTimeout(hold.timer);
    hold.ring.remove();
    hold = null;
  }
  document.addEventListener('pointerdown', e => {
    if (!locked || !fsElement() || e.pointerType === 'pen' || hold) return;
    if (e.target.closest('canvas, #fs-exit')) return; // a palm resting on a drawing must not count
    const ring = document.createElement('div');
    ring.className = 'hold-ring';
    ring.style.left = e.clientX + 'px';
    ring.style.top = e.clientY + 'px';
    ring.style.animationDuration = HOLD_MS + 'ms';
    document.body.append(ring);
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, ring,
      timer: setTimeout(() => { cancelHold(); showExit(); }, HOLD_MS) };
  }, true);
  document.addEventListener('pointermove', e => {
    if (hold && e.pointerId === hold.id && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > HOLD_SLOP) cancelHold();
  }, true);
  ['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, e => {
    if (hold && e.pointerId === hold.id) cancelHold();
  }, true));

  let exitTimer = null;
  function showExit() {
    const box = document.getElementById('fs-exit');
    const icon = document.getElementById('fs-exit-icon');
    icon.style.transform = '';
    box.hidden = false;
    clearTimeout(exitTimer);
    exitTimer = setTimeout(hideExit, 8000); // nobody dragged: put it away again
  }
  function hideExit() {
    clearTimeout(exitTimer);
    document.getElementById('fs-exit').hidden = true;
  }

  function setupExitDrag() {
    const box = document.getElementById('fs-exit');
    const icon = document.getElementById('fs-exit-icon');
    const target = document.getElementById('fs-exit-target');
    let drag = null;
    icon.addEventListener('pointerdown', e => {
      e.preventDefault();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      icon.setPointerCapture(e.pointerId);
      clearTimeout(exitTimer);
    });
    icon.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      icon.style.transform = `translate(${e.clientX - drag.x}px, ${e.clientY - drag.y}px)`;
      const t = target.getBoundingClientRect(), i = icon.getBoundingClientRect();
      target.classList.toggle('over', Math.hypot((i.left + i.right - t.left - t.right) / 2, (i.top + i.bottom - t.top - t.bottom) / 2) < t.width / 2);
    });
    icon.addEventListener('pointerup', async e => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      if (target.classList.contains('over')) {
        target.classList.remove('over');
        hideExit();
        unlocking = true;
        try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
        catch (_) { unlocking = false; }
      } else {
        icon.style.transform = ''; // not far enough: snap back
        exitTimer = setTimeout(hideExit, 8000);
      }
    });
    box.addEventListener('click', e => { if (e.target === box) hideExit(); });
  }

  async function openInstallHelp(fromFullscreen) {
    if (installPrompt) { // the browser can install directly
      installPrompt.prompt();
      installPrompt = null;
      return;
    }
    document.getElementById('install-note').hidden = !fromFullscreen;
    document.getElementById('install-help').hidden = false;
  }

  function closeInstallHelp() { document.getElementById('install-help').hidden = true; }

  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);
  window.addEventListener('DOMContentLoaded', () => { refresh(); setupExitDrag(); });

  return { toggleFullscreen, resumeFullscreen, openInstallHelp, closeInstallHelp };
})();

// ── App height that follows rotation ────────────────────
// iPad Safari (full screen and Home Screen app) can keep the old 100dvh after the
// iPad turns from portrait to landscape, so screens stayed portrait-tall and the
// worksheet page did not shrink. The real window height is written into --app-h
// and re-read a few times after a rotation, because the first events can still
// report the old size.
(function trackAppHeight() {
  const set = () => {
    document.documentElement.style.setProperty('--app-h', window.innerHeight + 'px');
  };
  const settle = () => { set(); [100, 300, 700].forEach(ms => setTimeout(set, ms)); };
  set();
  window.addEventListener('resize', settle);
  window.addEventListener('orientationchange', settle);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', settle);
  document.addEventListener('fullscreenchange', settle);
  document.addEventListener('webkitfullscreenchange', settle);
})();

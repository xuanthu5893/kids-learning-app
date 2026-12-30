// Service worker: keeps the app shell cached so the app opens offline.
// Lesson packs (lessons/) are NOT cached here: they are downloaded on demand
// and stored in localStorage by lessons-ui.js, so "Cập nhật bài" always hits the server.
// Bump CACHE when the list of shell files changes (fetches are network-first, so content updates arrive without a bump).
const CACHE = 'behoc-v1.13.0';
const SHELL = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'app-shell.js',
  'lessons-engine.js',
  'lessons-ui.js',
  'offline-files.js',
  'stt-local.js',
  'stt-worker.js',
  'lesson-audio.js',
  'worksheets-ui.js',
  'counting-ui.js',
  'worksheet-pages-ui.js',
  'quiz-engine.js',
  'quiz-ui.js',
  'english-ui.js',
  'reading-engine.js',
  'reading-ui.js',
  'manifest.webmanifest',
  'lib/tf.min.js',
  'fonts/fonts.css',
  'fonts/baloo-2-600-latin-ext.woff2',
  'fonts/baloo-2-600-latin.woff2',
  'fonts/baloo-2-600-vietnamese.woff2',
  'fonts/baloo-2-700-latin-ext.woff2',
  'fonts/baloo-2-700-latin.woff2',
  'fonts/baloo-2-700-vietnamese.woff2',
  'fonts/baloo-2-800-latin-ext.woff2',
  'fonts/baloo-2-800-latin.woff2',
  'fonts/baloo-2-800-vietnamese.woff2',
  'fonts/comic-neue-400-latin.woff2',
  'fonts/comic-neue-700-latin.woff2',
  'icons/apple-touch-icon.png',
  'icons/favicon-64.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first: online devices always get the latest files (no stale code after a deploy),
// and every fresh response refreshes the cache. Offline, or when the network is too slow
// (3 s), the cached copy is used so the app still opens.
const NETWORK_TIMEOUT_MS = 3000;

function networkFirst(req, fallbackKey) {
  const fromNetwork = fetch(req).then(res => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(fallbackKey || req, copy));
    }
    return res;
  });
  const fromCache = () => caches.match(fallbackKey || req, { ignoreSearch: true });
  const timeout = new Promise(resolve => setTimeout(resolve, NETWORK_TIMEOUT_MS)).then(fromCache);
  return Promise.race([fromNetwork.catch(fromCache), timeout.then(hit => hit || fromNetwork)])
    .then(res => res || fromCache());
}

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.includes('/lessons/')) return; // always network (sync logic owns lessons)
  if (url.pathname.includes('/tailieu/')) return; // worksheet pages: OfflineFiles keeps them
  if (url.pathname.includes('/stt/')) return; // speech models (~36 MB each): OfflineFiles keeps it, not the shell cache
  e.respondWith(networkFirst(req, req.mode === 'navigate' ? 'index.html' : null));
});

// ════════════════════════════════════════════════════════
//  OFFLINE FILES — downloaded files (lesson recordings, worksheet pages) kept in IndexedDB,
//  keyed by their path, so they work without a network. IndexedDB also works over plain
//  http (LAN testing), unlike the service worker's Cache Storage.
// ════════════════════════════════════════════════════════
const OfflineFiles = (() => {
  const DB_NAME = 'behoc-files', STORE = 'files';
  let dbPromise = null;

  function db() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  function tx(mode, fn) {
    return db().then(d => new Promise((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req && req.result);
      t.onerror = () => reject(t.error);
    }));
  }

  const get = key => tx('readonly', s => s.get(key));
  const put = (key, blob) => tx('readwrite', s => s.put(blob, key));
  const keys = () => tx('readonly', s => s.getAllKeys());

  // Download every listed path (relative to baseUrl) not stored yet, a few at a time.
  // onProgress(doneCount, total) is called after each file. Returns { added, failed }.
  async function ensure(paths, baseUrl, onProgress) {
    const have = new Set(await keys());
    const todo = [...new Set(paths)].filter(p => !have.has(p));
    const total = todo.length;
    let added = 0, failed = 0;
    const worker = async () => {
      for (let p = todo.shift(); p; p = todo.shift()) {
        try {
          const res = await fetch(baseUrl + p, { cache: 'no-store' });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          await put(p, await res.blob());
          added++;
        } catch (_) { failed++; }
        if (onProgress) onProgress(added + failed, total);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return { added, failed };
  }

  // How many of the given paths are stored.
  async function countStored(paths) {
    const have = new Set(await keys());
    return paths.filter(p => have.has(p)).length;
  }

  return { get, put, ensure, countStored };
})();

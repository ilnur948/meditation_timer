const DB_NAME = 'meditation-db';
const DB_VERSION = 1;

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('sessions')) {
        const store = db.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true });
        store.createIndex('startedAt', 'startedAt');
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    try { result = fn(s); } catch (e) { reject(e); return; }
    t.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

/* ---------- Sessions ---------- */
export async function addSession(session) {
  return tx('sessions', 'readwrite', (s) => s.add(session));
}

export async function getAllSessions() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction('sessions', 'readonly');
    const req = t.objectStore('sessions').index('startedAt').getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteSession(id) {
  return tx('sessions', 'readwrite', (s) => s.delete(id));
}

export async function clearSessions() {
  return tx('sessions', 'readwrite', (s) => s.clear());
}

/* ---------- Settings ---------- */
const DEFAULT_SETTINGS = {
  sound: true,
  vibration: true,
  interval: 0,        // минуты, 0 = выкл
  theme: 'system',    // system | dark | light
  lastDuration: 10,   // минуты, для восстановления выбора
};

export async function getSettings() {
  const db = await openDB();
  const rows = await new Promise((resolve, reject) => {
    const t = db.transaction('settings', 'readonly');
    const req = t.objectStore('settings').getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function setSetting(key, value) {
  return tx('settings', 'readwrite', (s) => s.put({ key, value }));
}

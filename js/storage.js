const DB_NAME = 'streamvault';
const DB_VER = 2;
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('videos')) {
        const s = db.createObjectStore('videos', { keyPath: 'id' });
        s.createIndex('name', 'name');
        s.createIndex('lastPlayed', 'lastPlayed');
        s.createIndex('dateAdded', 'dateAdded');
      }
      if (!db.objectStoreNames.contains('playlists')) db.createObjectStore('playlists', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('history')) db.createObjectStore('history', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('thumbnails')) db.createObjectStore('thumbnails', { keyPath: 'videoId' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      // File System Access handles, so a video can be re-opened after a reload.
      if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles', { keyPath: 'videoId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode = 'readonly') {
  return openDB().then(db => db.transaction(store, mode).objectStore(store));
}
function reqToPromise(req) {
  return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
}

export const db = {
  async getAllVideos() { return reqToPromise((await tx('videos')).getAll()); },
  async getVideo(id) { return reqToPromise((await tx('videos')).get(id)); },
  async putVideo(v) { return reqToPromise((await tx('videos', 'readwrite')).put(v)); },
  async deleteVideo(id) { return reqToPromise((await tx('videos', 'readwrite')).delete(id)); },

  async getAllPlaylists() { return reqToPromise((await tx('playlists')).getAll()); },
  async putPlaylist(p) { return reqToPromise((await tx('playlists', 'readwrite')).put(p)); },
  async deletePlaylist(id) { return reqToPromise((await tx('playlists', 'readwrite')).delete(id)); },

  async addHistory(entry) {
    entry.id = entry.id || ('h-' + Date.now() + '-' + Math.random().toString(36).slice(2));
    return reqToPromise((await tx('history', 'readwrite')).put(entry));
  },
  async getHistory() { return reqToPromise((await tx('history')).getAll()); },
  async clearHistory() { return reqToPromise((await tx('history', 'readwrite')).clear()); },

  async putHandle(videoId, handle) { return reqToPromise((await tx('handles', 'readwrite')).put({ videoId, handle })); },
  async getHandle(videoId) { const r = await reqToPromise((await tx('handles')).get(videoId)); return r?.handle || null; },
  async deleteHandle(videoId) { return reqToPromise((await tx('handles', 'readwrite')).delete(videoId)); },

  async putThumb(videoId, dataUrl) { return reqToPromise((await tx('thumbnails', 'readwrite')).put({ videoId, dataUrl })); },
  async getThumb(videoId) { return reqToPromise((await tx('thumbnails')).get(videoId)); },
  async getAllThumbs() { return reqToPromise((await tx('thumbnails')).getAll()); },

  async clearAll() {
    const db_ = await openDB();
    return Promise.all(
      ['videos', 'playlists', 'history', 'thumbnails', 'meta', 'handles'].map(s =>
        new Promise((res, rej) => {
          const req = db_.transaction(s, 'readwrite').objectStore(s).clear();
          req.onsuccess = res; req.onerror = () => rej(req.error);
        })
      )
    );
  }
};
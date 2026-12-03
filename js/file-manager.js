import { db } from './storage.js';
import { toast, uid } from './utils.js';

export function isLikelyVideo(file) {
  if (file.type && file.type.startsWith('video/')) return true;
  const ext = file.name.split('.').pop().toLowerCase();
  return ['mp4', 'webm', 'ogg', 'ogv', 'm4v', 'mov', 'mkv'].includes(ext);
}

export function canPlayType(mime) {
  const v = document.createElement('video');
  return v.canPlayType(mime);
}

/**
 * Read duration & basic metadata without keeping whole file in memory.
 */
export function probeVideo(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    let settled = false;
    const done = (info) => {
      if (settled) return;
      settled = true;
      v.removeAttribute('src');
      v.load();
      // Keep URL for playback reuse — caller handles revoke via registry
      resolve({ url, info });
    };
    v.onloadedmetadata = () => {
      done({
        duration: v.duration || 0,
        width: v.videoWidth || 0,
        height: v.videoHeight || 0,
        hasAudio: true,
      });
    };
    v.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ url: null, info: null });
    };
    setTimeout(() => { if (!settled) done({ duration: 0, width: 0, height: 0 }); }, 6000);
    v.src = url;
  });
}

export async function generateThumbnail(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    let done = false;
    const finish = (data) => {
      if (done) return; done = true;
      URL.revokeObjectURL(url);
      resolve(data);
    };
    v.onloadeddata = () => {
      try { v.currentTime = Math.min(1, (v.duration || 2) * 0.1); } catch {}
    };
    v.onseeked = () => {
      try {
        const c = document.createElement('canvas');
        const w = 320;
        const h = Math.max(1, Math.round(w * (v.videoHeight / v.videoWidth || 9 / 16)));
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(v, 0, 0, w, h);
        finish(c.toDataURL('image/jpeg', 0.7));
      } catch { finish(null); }
    };
    v.onerror = () => finish(null);
    setTimeout(() => finish(null), 8000);
    v.src = url;
  });
}

// Folder a file came from, when the browser tells us (webkitdirectory input). '' = opened on its own.
export function folderFromRelativePath(file) {
  const p = file.webkitRelativePath || '';
  const i = p.lastIndexOf('/');
  return i > 0 ? p.slice(0, i) : '';
}

export async function importVideoFiles(files, { onProgress, folders } = {}) {
  const results = [];
  const fileArr = Array.from(files).filter(isLikelyVideo);
  let i = 0;
  for (const file of fileArr) {
    i++;
    onProgress?.(i, fileArr.length, file.name);
    const folder = folders?.get(file) ?? folderFromRelativePath(file);
    const all = await db.getAllVideos();
    const sameFile = v => v.name === file.name && v.size === file.size;
    // Same file in the same folder is a duplicate. A file opened on its own adopts the folder it is found in.
    const existing = all.find(v => sameFile(v) && (v.folder || '') === folder)
      || (folder ? all.find(v => sameFile(v) && !v.folder) : all.find(sameFile));
    if (existing) {
      // The user selected this file again: restore its runtime URL so one-click
      // playback works even when its metadata was already in IndexedDB.
      const existingUrl = URL.createObjectURL(file);
      registerObjectURL(existing.id, existingUrl, file);
      existing.missing = false;
      if (folder && !existing.folder) existing.folder = folder;
      await db.putVideo(existing);
      results.push(existing);
      continue;
    }
    const { url, info } = await probeVideo(file);
    if (!info) { toast(`Cannot read "${file.name}" — unsupported or corrupted.`, 'error'); continue; }
    const thumb = await generateThumbnail(file);
    const meta = {
      id: uid(),
      name: file.name,
      size: file.size,
      mime: file.type || 'video/*',
      duration: info.duration,
      width: info.width,
      height: info.height,
      dateAdded: Date.now(),
      lastPlayed: null,
      lastPosition: 0,
      favorite: false,
      missing: false,
      folder,
    };
    await db.putVideo(meta);
    if (thumb) await db.putThumb(meta.id, thumb);
    // Store object URL in a runtime registry (not persisted)
    if (url) registerObjectURL(meta.id, url, file);
    results.push(meta);
  }
  return results;
}

/* Runtime URL registry — object URLs cannot survive reload */
const urlRegistry = new Map(); // id -> { url, file }

export function registerObjectURL(id, url, file) {
  const prev = urlRegistry.get(id);
  if (prev && prev.url && prev.url !== url) {
    try { URL.revokeObjectURL(prev.url); } catch {}
  }
  urlRegistry.set(id, { url, file });
}
export function getObjectURL(id) {
  return urlRegistry.get(id)?.url || null;
}
export function getFile(id) {
  return urlRegistry.get(id)?.file || null;
}
export function releaseObjectURL(id) {
  const e = urlRegistry.get(id);
  if (e?.url) { try { URL.revokeObjectURL(e.url); } catch {} }
  urlRegistry.delete(id);
}
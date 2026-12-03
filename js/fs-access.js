// File System Access API helpers (Chrome, Edge). Other browsers fall back to <input type="file">.
import { db } from './storage.js';

export const FS_SUPPORTED = typeof window.showOpenFilePicker === 'function';
export const FOLDER_SUPPORTED = typeof window.showDirectoryPicker === 'function';

const VIDEO_EXT = /\.(mp4|webm|ogg|ogv|m4v|mov|mkv|avi)$/i;
const VIDEO_TYPES = [{
  description: 'Videos',
  accept: { 'video/*': ['.mp4', '.webm', '.ogg', '.ogv', '.m4v', '.mov', '.mkv', '.avi'] },
}];

/** Lets the user pick video files. Returns [{ file, handle }]. Throws AbortError on cancel. */
export async function pickVideoFiles() {
  const handles = await window.showOpenFilePicker({ multiple: true, types: VIDEO_TYPES });
  return Promise.all(handles.map(async handle => ({ handle, file: await handle.getFile() })));
}

/**
 * Recursively collects video files under a folder.
 * Returns [{ file, handle, folder }], where folder is the path from the chosen folder down, e.g. "Movies/Action".
 */
export async function collectFolderVideos(dirHandle, depth = 0, maxDepth = 5, prefix = dirHandle.name || '') {
  const out = [];
  for await (const entry of dirHandle.values()) {
    if (entry.kind === 'file' && VIDEO_EXT.test(entry.name)) {
      out.push({ handle: entry, file: await entry.getFile(), folder: prefix });
    } else if (entry.kind === 'directory' && depth < maxDepth) {
      const childPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      out.push(...await collectFolderVideos(entry, depth + 1, maxDepth, childPrefix));
    }
  }
  return out;
}

/**
 * Returns the stored file for a video, asking for read permission if the browser needs it.
 * Must be called from a user click (the permission prompt needs one). Returns null if unavailable.
 */
export async function fileFromHandle(videoId) {
  if (!FS_SUPPORTED) return null;
  const handle = await db.getHandle(videoId);
  if (!handle) return null;
  try {
    let perm = await handle.queryPermission({ mode: 'read' });
    if (perm !== 'granted') perm = await handle.requestPermission({ mode: 'read' });
    if (perm !== 'granted') return null;
    return await handle.getFile();
  } catch {
    return null;   // file was moved or deleted
  }
}

/** Saves handles for the imported videos, matched by name and size. */
export async function rememberHandles(list, pairs) {
  for (const { file, handle } of pairs) {
    const meta = list.find(m => m.name === file.name && m.size === file.size);
    if (meta) await db.putHandle(meta.id, handle);
  }
}

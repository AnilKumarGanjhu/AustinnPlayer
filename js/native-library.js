// Phone video library, available only inside the Android app (window.Android is provided by MainActivity).
import { db } from './storage.js';
import { toast, uid } from './utils.js';
import { refresh } from './media-library.js';

export const isNativeApp = typeof window.Android !== 'undefined' && typeof window.Android.scanVideos === 'function';

let syncing = false;

/**
 * Adds the phone's videos to the library. New videos are added; ones already in the library are kept.
 * askPermission: ask the user for access if it is missing (otherwise just explain).
 */
export async function syncDeviceVideos({ askPermission = true } = {}) {
  if (!isNativeApp || syncing) return;
  if (!window.Android.hasPermission()) {
    if (askPermission) window.Android.requestPermission();
    else toast('Allow access to videos in the app settings to see your phone library.', 'info');
    return;
  }

  syncing = true;
  try {
    const items = JSON.parse(window.Android.scanVideos() || '[]');
    const all = await db.getAllVideos();
    let added = 0;
    for (const item of items) {
      const existing = all.find(v => v.nativeId === item.nativeId);
      if (existing) {
        if (existing.missing) {
          existing.missing = false;
          await db.putVideo(existing);
        }
        continue;
      }
      await db.putVideo({
        id: uid(),
        name: item.name,
        size: item.size,
        mime: item.mime || 'video/mp4',
        duration: item.duration || 0,
        width: item.width || 0,
        height: item.height || 0,
        dateAdded: Date.now(),
        lastPlayed: null,
        lastPosition: 0,
        favorite: false,
        missing: false,
        folder: item.folder || '',
        nativeId: item.nativeId,
      });
      added++;
    }
    if (added) toast(`Added ${added} video(s) from your phone`, 'success');
    else if (!items.length) toast('No videos found on this phone.', 'info');
    await refresh();
  } catch (e) {
    toast('Could not read the phone library: ' + e.message, 'error');
  } finally {
    syncing = false;
  }
}

/** Starts the phone library: asks for access on launch and rescans when the answer arrives. */
export function initNativeLibrary() {
  if (!isNativeApp) return;
  window.svOnNativeLibraryChanged = () => syncDeviceVideos({ askPermission: false });
  syncDeviceVideos({ askPermission: true });
}

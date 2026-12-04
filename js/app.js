import { $, $$, loadPrefs, savePrefs, toast, debounce } from './utils.js';
import { initPlayer, openFilesAsQueue, openVideoById, toggleFullscreen, toggleTheater } from './player.js';
import { initMediaLibrary, refresh, card, renderStats, renderFolders, wireFolderViews } from './media-library.js';
import { initPWA } from './pwa.js';
import { isNativeApp, syncDeviceVideos, initNativeLibrary } from './native-library.js';
import { initPlaylistManager, openModal, closeModal } from './playlist.js';
import { initSettings } from './settings.js';
import { initKeyboardShortcuts } from './keyboard-shortcuts.js';
import { importVideoFiles } from './file-manager.js';
import { FS_SUPPORTED, FOLDER_SUPPORTED, pickVideoFiles, collectFolderVideos, rememberHandles } from './fs-access.js';
import { db } from './storage.js';

/* ============ Theme ============ */
function applyStoredTheme() {
  const p = loadPrefs();
  if (p.theme) document.documentElement.setAttribute('data-theme', p.theme);
  if (p.accent) document.documentElement.style.setProperty('--accent', p.accent);
  if (p.compact) document.body.classList.add('compact');
  if (p.animations === false) document.body.classList.add('no-animations');
}

/* ============ Navigation ============ */
function navigate(view) {
  $$('.view').forEach(v => v.hidden = v.dataset.view !== view);
  $$('.sidebar-nav a').forEach(a => a.classList.toggle('active', a.dataset.nav === view));
  $('#appShell').classList.remove('sidebar-open');

  if (view === 'player') {
    // ensure player visible
  } else if (view === 'settings') {
    initSettings();
  } else if (view === 'library') {
    refresh();
  } else if (view === 'folders') {
    refresh().then(() => renderFolders());
  } else if (view === 'home') {
    renderStats();
  }
}

function initNavigation() {
  $$('[data-nav]').forEach(el => {
    el.addEventListener('click', (e) => {
      const nav = el.dataset.nav;
      if (!nav) return;
      e.preventDefault();
      navigate(nav);
    });
  });

  const toggle = $('#sidebarToggle');
  toggle.onclick = () => {
    if (window.innerWidth <= 768) {
      $('#appShell').classList.toggle('sidebar-open');
    } else {
      $('#appShell').classList.toggle('sidebar-collapsed');
    }
  };

  $('#sidebarBackdrop').onclick = () => $('#appShell').classList.remove('sidebar-open');
}

/* ============ File opening ============ */
function initFileOpeners() {
  const openBtn = $('#openVideoBtn');
  const fileInput = $('#fileInput');
    // In the Android app the phone's library replaces the file picker.
  openBtn.onclick = () => isNativeApp ? syncDeviceVideos() : (FS_SUPPORTED ? openWithPicker() : fileInput.click());

  const folderBtn = $('#importFolderBtn');
  const folderInput = $('#folderInput');
  if (folderBtn) folderBtn.onclick = () => isNativeApp ? syncDeviceVideos() : (FOLDER_SUPPORTED ? importFolderWithPicker() : folderInput.click());
  if (folderInput) folderInput.onchange = async () => {
    const files = Array.from(folderInput.files || []);
    folderInput.value = '';
    if (!files.length) return;
    await importFilesOnly(files);
  };

  fileInput.onchange = async () => {
    const files = Array.from(fileInput.files || []);
    if (!files.length) return;
    fileInput.value = '';
    await openFilesAsQueue(files);
    navigate('player');
    await refresh();
  };

  // Drag & drop on whole app
  ['dragenter', 'dragover'].forEach(ev => {
    document.addEventListener(ev, e => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
    });
  });
  document.addEventListener('drop', async e => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files);
    if (!files.length) return;
    await openFilesAsQueue(files);
    navigate('player');
    await refresh();
  });
}

/* ============ Picker-based opening (File System Access) ============ */
async function openWithPicker() {
  try {
    const pairs = await pickVideoFiles();
    if (!pairs.length) return;
    await openFilesAsQueue(pairs.map(p => p.file), pairs);
    navigate('player');
    await refresh();
  } catch (e) {
    if (e.name !== 'AbortError') toast('Could not open files: ' + e.message, 'error');
  }
}

async function importFolderWithPicker() {
  try {
    const dir = await window.showDirectoryPicker({ mode: 'read' });
    toast('Scanning folder…', 'info', 1500);
    const pairs = await collectFolderVideos(dir);
    if (!pairs.length) return toast('No video files found in that folder.', 'info');
    const folders = new Map(pairs.map(p => [p.file, p.folder]));
    const list = await importVideoFiles(pairs.map(p => p.file), {
      folders,
      onProgress: (i, n, name) => toast(`Importing ${i}/${n}: ${name}`, 'info', 1000),
    });
    await rememberHandles(list, pairs);
    toast(`Imported ${list.length} video(s)`, 'success');
    await refresh();
  } catch (e) {
    if (e.name !== 'AbortError') toast('Folder import failed: ' + e.message, 'error');
  }
}

// Fallback for browsers without the picker APIs (Firefox, Safari).
async function importFilesOnly(files) {
  const list = await importVideoFiles(files, {
    onProgress: (i, n, name) => toast(`Importing ${i}/${n}: ${name}`, 'info', 1000),
  });
  toast(`Imported ${list.length} video(s)`, 'success');
  await refresh();
}

/* ============ Global search ============ */
function initGlobalSearch() {
  const input = $('#globalSearch');
  if (!input) return;
  input.addEventListener('input', debounce(async (e) => {
    const q = e.target.value.trim();
    if (!q) return;
    const all = await db.getAllVideos();
    const matches = all.filter(v => v.name.toLowerCase().includes(q.toLowerCase()));
    if (!matches.length) return;
    navigate('library');
    const lib = $('#librarySearch');
    if (lib) { lib.value = q; lib.dispatchEvent(new Event('input')); }
  }, 350));
}

/* ============ Theme toggle ============ */
function initThemeToggle() {
  $('#themeToggle').onclick = () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    const p = loadPrefs(); p.theme = next; savePrefs(p);
    $('#themeToggle').innerHTML = next === 'dark' ? '<i class="fa-solid fa-moon"></i>' : '<i class="fa-solid fa-sun"></i>';
  };
}

/* ============ Context menu ============ */
function initContextMenu() {
  const menu = $('#contextMenu');
  document.addEventListener('click', () => menu.hidden = true);
  document.addEventListener('scroll', () => menu.hidden = true, true);

  // Click on the video area → player context menu
  const frame = $('#videoFrame');
  if (frame) {
    frame.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      menu.innerHTML = '';
      const items = [
        ['fa-play', 'Play / Pause', () => window.dispatchEvent(new CustomEvent('sv:player-command', { detail: { cmd: 'toggle' } }))],
        ['fa-expand', 'Fullscreen', toggleFullscreen],
        ['fa-window-restore', 'Picture-in-Picture', async () => {
          const v = document.getElementById('video');
          if (document.pictureInPictureElement) await document.exitPictureInPicture();
          else if (v.requestPictureInPicture) await v.requestPictureInPicture().catch(()=>toast('PiP failed','error'));
        }],
        ['fa-gauge-high', 'Speed: 1x', () => window.dispatchEvent(new CustomEvent('sv:player-command', { detail: { cmd: 'speedNormal' } }))],
        ['fa-camera', 'Screenshot', () => document.getElementById('screenshotBtn').click()],
        ['fa-circle-info', 'Video Info', () => window.dispatchEvent(new CustomEvent('sv:player-command', { detail: { cmd: 'info' } }))],
        ['fa-repeat', 'Loop', () => document.getElementById('loopBtn').click()],
      ];
      items.forEach(([icon, label, cb]) => {
        const d = document.createElement('div');
        d.className = 'cm-item';
        d.innerHTML = `<i class="fa-solid ${icon}"></i><span></span>`;
        d.querySelector('span').textContent = label;
        d.onclick = () => { menu.hidden = true; cb(); };
        menu.appendChild(d);
      });
      menu.hidden = false;
      const rect = menu.getBoundingClientRect();
      menu.style.left = Math.min(e.clientX, innerWidth - rect.width - 8) + 'px';
      menu.style.top = Math.min(e.clientY, innerHeight - rect.height - 8) + 'px';
    });
  }
}

/* ============ Boot ============ */
async function boot() {
  applyStoredTheme();
  initNavigation();
  initFileOpeners();
  initGlobalSearch();
  initThemeToggle();
  initContextMenu();
  initKeyboardShortcuts();
  initPlayer();
  initPlaylistManager();
  initSettings();
  await initMediaLibrary();
  wireFolderViews();
  initPWA();
  initNativeLibrary();
  await refresh();
  navigate('home');
  // Icon-only buttons get their tooltip as an accessible name for screen readers.
  $$('button[title]:not([aria-label])').forEach(b => b.setAttribute('aria-label', b.title));
  console.log('%cStreamVault ready', 'color:#ff7a1a;font-weight:bold;');
}

window.addEventListener('DOMContentLoaded', () => {
  boot().catch(e => {
    console.error(e);
    toast('Startup error: ' + e.message, 'error', 6000);
  });
});

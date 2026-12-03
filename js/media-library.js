import { $, fmtTime, fmtBytes, qualityLabel, toast, debounce } from './utils.js';
import { db } from './storage.js';
import { releaseObjectURL } from './file-manager.js';
import { openVideoById } from './player.js';

let cache = [];
let thumbs = new Map();
let search = '';

export async function initMediaLibrary() {
  await refresh();
  const searchEl = $('#librarySearch');
  if (searchEl) searchEl.addEventListener('input', debounce(e => { search = e.target.value.toLowerCase(); render(); }, 200));
  const sortEl = $('#librarySort');
  if (sortEl) sortEl.addEventListener('change', () => render(sortEl.value));

  const relink = $('#relinkAllBtn');
  if (relink) relink.onclick = async () => {
    const input = document.getElementById('relinkInput');
    input.multiple = true;
    input.value = '';
    input.onchange = async () => {
      const files = Array.from(input.files || []);
      if (!files.length) return;
      let relinked = 0;
      for (const file of files) {
        const rec = cache.find(r => r.name === file.name && r.size === file.size && r.missing);
        if (!rec) continue;
        const mod = await import('./file-manager.js');
        const { url } = await mod.probeVideo(file);
        if (url) { mod.registerObjectURL(rec.id, url, file); rec.missing = false; await db.putVideo(rec); relinked++; }
      }
      toast(`Re-linked ${relinked} file(s)`, 'success');
      await refresh();
    };
    input.click();
  };
}

export async function refresh() {
  cache = await db.getAllVideos();
  const allThumbs = await db.getAllThumbs();
  thumbs = new Map(allThumbs.map(t => [t.videoId, t.dataUrl]));
  render();
  renderStats();
}

function render(sortKey = 'dateAdded') {
  const grid = $('#libraryGrid');
  if (!grid) return;
  let list = cache.filter(v => !search || v.name.toLowerCase().includes(search));
  const sorters = {
    dateAdded: (a, b) => b.dateAdded - a.dateAdded,
    name: (a, b) => a.name.localeCompare(b.name),
    duration: (a, b) => (b.duration || 0) - (a.duration || 0),
    lastPlayed: (a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0),
  };
  list.sort(sorters[sortKey] || sorters.dateAdded);
  grid.innerHTML = '';
  if (!list.length) return grid.innerHTML = `<div class="empty-state"><p>No videos yet.</p></div>`;
  list.forEach(v => grid.appendChild(card(v)));
}

export function renderStats() {
  db.getAllPlaylists().then(pls => {
    const el = $('#statPlaylists'); if (el) el.textContent = pls.length;
    const cards = $('#playlistCards');
    if (cards) renderPlaylists(pls);
  });
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('statTotalVideos', cache.length);
  set('statFavorites', cache.filter(v => v.favorite).length);
  set('sidebarVideoCount', cache.length);

  renderMiniGrid('recentGrid', cache.filter(v => v.lastPlayed).slice(0, 8));
  renderMiniGrid('continueGrid', cache.filter(v => (v.lastPosition||0) > 2).slice(0, 8));
  renderMiniGrid('favoritesGrid', cache.filter(v => v.favorite).slice(0, 8));
  renderMiniGrid('allVideosGrid', cache.slice(0, 8));
  renderMiniGrid('allVideosGrid2', cache);
  renderMiniGrid('recentGrid2', cache.filter(v => v.lastPlayed));
  renderMiniGrid('continueGrid2', cache.filter(v => (v.lastPosition||0) > 2));
  renderMiniGrid('favoritesGrid2', cache.filter(v => v.favorite));
}

function renderMiniGrid(id, list) {
  const grid = document.getElementById(id);
  if (!grid) return;
  grid.innerHTML = '';
  if (!list.length) return grid.innerHTML = `<div class="empty-state"><p>Nothing here.</p></div>`;
  list.forEach(v => grid.appendChild(card(v)));
}

export function card(v) {
  const c = document.createElement('article');
  c.className = 'video-card';
  c.setAttribute('role', 'button');
  c.setAttribute('tabindex', '0');
  c.setAttribute('aria-label', `Play ${v.name}`);

  const thumb = document.createElement('div');
  thumb.className = 'video-thumb';

  const data = thumbs.get(v.id);
  if (data) {
    const img = document.createElement('img');
    img.src = data;
    img.alt = '';
    img.loading = 'lazy';
    thumb.appendChild(img);
  } else {
    const placeholder = document.createElement('div');
    placeholder.className = 'thumb-placeholder';
    placeholder.innerHTML = '<i class="fa-solid fa-film"></i>';
    thumb.appendChild(placeholder);
  }

  const playOverlay = document.createElement('div');
  playOverlay.className = 'thumb-play';
  playOverlay.innerHTML = '<i class="fa-solid fa-circle-play"></i>';
  playOverlay.setAttribute('aria-hidden', 'true');
  thumb.appendChild(playOverlay);

  const duration = document.createElement('span');
  duration.className = 'thumb-duration';
  duration.textContent = fmtTime(v.duration || 0);
  thumb.appendChild(duration);

  const fav = document.createElement('button');
  fav.type = 'button';
  fav.className = 'fav-btn' + (v.favorite ? ' active' : '');
  fav.title = v.favorite ? 'Remove from favorites' : 'Add to favorites';
  fav.setAttribute('aria-label', fav.title);
  fav.innerHTML = `<i class="fa-${v.favorite ? 'solid' : 'regular'} fa-heart"></i>`;
  fav.onclick = async (event) => {
    event.stopPropagation();
    v.favorite = !v.favorite;
    await db.putVideo(v);
    await refresh();
  };
  thumb.appendChild(fav);

  const info = document.createElement('div');
  info.className = 'video-info';

  const title = document.createElement('div');
  title.className = 'v-title';
  title.textContent = v.name.replace(/\.[^.]+$/, '');
  title.title = v.name;

  const meta = document.createElement('div');
  meta.className = 'v-meta';
  const resolution = v.width && v.height ? `${v.width}×${v.height}` : 'Video';
  const size = fmtBytes(v.size);
  meta.textContent = `${resolution} · ${size}`;

  info.append(title, meta);
  c.append(thumb, info);

  const play = () => {
    // Navigate and start playback from the same click/keyboard gesture.
    document.querySelector('[data-nav="player"]')?.click();
    openVideoById(v.id, cache.map(x => x.id), cache.findIndex(x => x.id === v.id));
  };
  c.addEventListener('click', play);
  c.addEventListener('keydown', event => {
    if (event.target !== c) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      play();
    }
  });

  c.oncontextmenu = (e) => {
    e.preventDefault();
    showCardContext(e, v);
  };
  return c;
}
function showCardContext(e, v) {
  const menu = $('#contextMenu');
  menu.innerHTML = '';
  const add = (icon, label, cb) => {
    const d = document.createElement('div');
    d.className = 'cm-item';
    d.innerHTML = `<i class="fa-solid ${icon}"></i><span>${label}</span>`;
    d.onclick = (ev) => { ev.stopPropagation(); menu.hidden = true; cb(); };
    menu.appendChild(d);
  };
  
  add('fa-play', 'Play', () => {
    openVideoById(v.id, [v.id], 0);
    document.querySelector('[data-nav="player"]').click();
  });
  
  add('fa-trash', 'Remove from Library', async () => {
    if (!confirm(`Remove "${v.name}"?`)) return;
    await db.deleteVideo(v.id); await db.deleteHandle(v.id); releaseObjectURL(v.id); await refresh();
  });
  menu.hidden = false;
  
  const rect = menu.getBoundingClientRect();
  menu.style.left = Math.min(e.clientX, innerWidth - rect.width - 8) + 'px';
  menu.style.top = Math.min(e.clientY, innerHeight - rect.height - 8) + 'px';
}

function renderPlaylists(pls) {
  const el = $('#playlistCards');
  if (!el) return;
  el.innerHTML = '';
  if (!pls.length) return el.innerHTML = `<div class="empty-state"><p>No playlists yet.</p></div>`;
  pls.forEach(p => {
    const c = document.createElement('div');
    c.className = 'playlist-card';
    c.innerHTML = `<h3>${p.name}</h3><p>${p.videoIds?.length || 0} videos</p>`;
    el.appendChild(c);
  });
}

export function getLibraryCache() { return cache; }

/* ============ Folders view ============ */
let openedFolder = null;   // null = folder list; '' = videos opened on their own; otherwise a folder path

export function renderFolders() {
  const folderGrid = $('#folderGrid');
  const head = $('#folderHead');
  const videosGrid = $('#folderVideosGrid');
  if (!folderGrid || !head || !videosGrid) return;

  if (openedFolder === null) {
    head.hidden = true;
    videosGrid.hidden = true;
    folderGrid.hidden = false;
    folderGrid.innerHTML = '';
    if (!cache.length) {
      folderGrid.innerHTML = `<div class="empty-state"><p>No videos yet. Use Import Folder to add a folder.</p></div>`;
      return;
    }
    const counts = new Map();
    cache.forEach(v => { const k = v.folder || ''; counts.set(k, (counts.get(k) || 0) + 1); });
    [...counts.entries()]
      .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
      .forEach(([path, count]) => folderGrid.appendChild(folderCard(path, count)));
    return;
  }

  folderGrid.hidden = true;
  head.hidden = false;
  videosGrid.hidden = false;
  $('#folderTitle').textContent = openedFolder || 'Opened files';
  $('#removeFolderBtn').hidden = openedFolder === '';
  videosGrid.innerHTML = '';
  const list = cache.filter(v => (v.folder || '') === openedFolder).sort((a, b) => a.name.localeCompare(b.name));
  if (!list.length) {
    videosGrid.innerHTML = `<div class="empty-state"><p>No videos in this folder.</p></div>`;
    return;
  }
  list.forEach(v => videosGrid.appendChild(card(v)));
}

function folderCard(path, count) {
  const c = document.createElement('article');
  c.className = 'folder-card';
  c.setAttribute('role', 'button');
  c.tabIndex = 0;
  const icon = document.createElement('i');
  icon.className = path === '' ? 'fa-solid fa-file-video' : 'fa-solid fa-folder';
  const name = document.createElement('div');
  name.className = 'folder-name';
  name.textContent = path === '' ? 'Opened files' : path.split('/').pop();
  const full = document.createElement('div');
  full.className = 'folder-path muted';
  full.textContent = path === '' ? 'Opened with Open Video' : path;
  const countEl = document.createElement('div');
  countEl.className = 'folder-count';
  countEl.textContent = `${count} video${count === 1 ? '' : 's'}`;
  c.append(icon, name, full, countEl);
  const open = () => { openedFolder = path; renderFolders(); };
  c.onclick = open;
  c.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
  return c;
}

function openFolderList() {
  openedFolder = null;
  renderFolders();
}

async function removeCurrentFolder() {
  if (openedFolder === null || openedFolder === '') return;
  const list = cache.filter(v => (v.folder || '') === openedFolder);
  if (!confirm(`Remove ${list.length} video(s) from "${openedFolder}" in the library? Your files on disk are not deleted.`)) return;
  for (const v of list) {
    await db.deleteVideo(v.id);
    await db.deleteHandle(v.id);
    releaseObjectURL(v.id);
  }
  toast('Folder removed from library', 'info');
  openedFolder = null;
  await refresh();
  renderFolders();
}

export function wireFolderViews() {
  $('#backToFolders')?.addEventListener('click', openFolderList);
  $('#removeFolderBtn')?.addEventListener('click', removeCurrentFolder);
}


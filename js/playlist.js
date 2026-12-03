import { $, toast, uid } from './utils.js';
import { db } from './storage.js';
import { getLibraryCache } from './media-library.js';

export function initPlaylistManager() {
  const btn = $('#createPlaylistBtn');
  if (btn) btn.onclick = () => createPlaylistFlow();

  const addBtn = $('#addToPlaylistBtn');
  if (addBtn) addBtn.onclick = () => addCurrentToPlaylistFlow();
}

function createPlaylistFlow() {
  openModal('New Playlist', `
    <label>Name <input type="text" id="plName" placeholder="My playlist" maxlength="60"></label>
  `, [
    { label: 'Cancel', class: 'btn-ghost', cb: closeModal },
    { label: 'Create', class: 'btn-primary', cb: async () => {
      const name = $('#plName').value.trim();
      if (!name) return toast('Name required', 'error');
      await db.putPlaylist({ id: uid(), name, videoIds: [], createdAt: Date.now() });
      closeModal();
      toast('Playlist created', 'success');
      import('./media-library.js').then(m => m.renderStats());
    }},
  ]);
}

async function addCurrentToPlaylistFlow() {
  const player = await import('./player.js');
  const currentId = player.playerState?.currentId;
  if (!currentId) return toast('Play a video first', 'error');
  const playlists = await db.getAllPlaylists();
  if (!playlists.length) return createPlaylistFlow();
  const body = playlists.map(p => `<label><input type="radio" name="pl" value="${p.id}"> ${p.name}</label>`).join('');
  openModal('Add to Playlist', body, [
    { label: 'Cancel', class: 'btn-ghost', cb: closeModal },
    { label: 'Add', class: 'btn-primary', cb: async () => {
      const sel = document.querySelector('input[name="pl"]:checked');
      if (!sel) return toast('Select a playlist', 'error');
      const p = await db.getAllPlaylists().then(list => list.find(x => x.id === sel.value));
      if (p) { p.videoIds = p.videoIds || []; if (!p.videoIds.includes(currentId)) p.videoIds.push(currentId); await db.putPlaylist(p); }
      closeModal();
      toast('Added to playlist', 'success');
    }},
  ]);
}

/* simple modal helper (shared with other modules) */
export function openModal(title, bodyHtml, buttons = []) {
  const back = $('#modalBackdrop');
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = bodyHtml;
  const foot = $('#modalFoot');
  foot.innerHTML = '';
  buttons.forEach(b => {
    const btn = document.createElement('button');
    btn.className = 'btn ' + b.class;
    btn.textContent = b.label;
    btn.onclick = b.cb;
    foot.appendChild(btn);
  });
  back.hidden = false;
  $('#modalClose').onclick = closeModal;
}
export function closeModal() {
  $('#modalBackdrop').hidden = true;
}
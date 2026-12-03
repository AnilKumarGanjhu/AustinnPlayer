// Lock-screen / notification controls. Commands are dispatched as the player's own
// events, so this module does not need to import the player.
const send = (cmd, value) =>
  window.dispatchEvent(new CustomEvent('sv:player-command', { detail: { cmd, value } }));

export function initMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  const on = (action, fn) => { try { ms.setActionHandler(action, fn); } catch {} };
  on('play', () => send('play'));
  on('pause', () => send('pause'));
  on('previoustrack', () => send('prev'));
  on('nexttrack', () => send('next'));
  on('seekbackward', d => send('seekBack', d?.seekOffset || 10));
  on('seekforward', d => send('seekFwd', d?.seekOffset || 10));
  on('seekto', d => { if (d?.seekTime != null) send('seekTo', d.seekTime); });
}

export function setMediaMetadata(title) {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  navigator.mediaSession.metadata = new MediaMetadata({ title, artist: 'StreamVault', album: 'Media Library' });
}

export function setPlaybackState(playing) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
}

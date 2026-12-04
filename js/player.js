import { $, fmtTime, toast, loadPrefs, savePrefs, qualityLabel, fmtBytes } from './utils.js';
import { db } from './storage.js';
import { getObjectURL, registerObjectURL, probeVideo } from './file-manager.js';
import { applyEqualizer } from './equalizer.js';
import { initAudioManager } from './audio-manager.js';
import { initSubtitles, toggleSubtitles, initSubtitleCleanup } from './subtitles.js';
import { initLanguageMenu } from './language.js';
import { initABLoop } from './ab-loop.js';
import { initSleepTimer } from './sleep-timer.js';
import { setVolumeLevel, getVolumeLevel, setMuted, isMuted } from './equalizer.js';
import { initMediaSession, setMediaMetadata, setPlaybackState } from './media-session.js';
import { fileFromHandle, rememberHandles } from './fs-access.js';
import { bindDropdown, renderMenu } from './dropdown.js';
import { applyVideoTheme } from './dynamic-theme.js';
import { isNativeApp } from './native-library.js';
// Videos from the phone library are streamed by the Android app from this address.
const NATIVE_MEDIA = 'https://appassets.androidplatform.net/media/';
async function nativeUrlFor(id) {
  const rec = await db.getVideo(id);
  return rec?.nativeId ? NATIVE_MEDIA + rec.nativeId : null;
}
import { initGestures, wasRecentTouch } from './gestures.js';
import { initVideoEffects, applyVideoEffects } from './video-effects.js';
import { captureScreenshot } from './screenshot.js';

export const playerState = {
  videoEl: null, currentId: null, queue: [], queueIndex: -1,
  loop: 'off', shuffle: false, theater: false,
  hideTimer: null, rafId: null,
};

let els = {};

export function initPlayer() {
  els = {
    view: $('#view-player'), video: $('#video'), videoFrame: $('#videoFrame'),
    workspace: $('#playerWorkspace'), controlBar: $('#controlBar'),
    playPause: $('#playPauseBtn'), stop: $('#stopBtn'), prev: $('#prevBtn'),
    next: $('#nextBtn'), back5: $('#back5Btn'), fwd5: $('#fwd5Btn'),
    mute: $('#muteBtn'), vol: $('#volumeSlider'), currentTime: $('#currentTime'),
    duration: $('#durationTime'), timeline: $('#timeline'), progress: $('#timelineProgress'),
    buffered: $('#timelineBuffered'), speedBtn: $('#speedBtn'), speedLabel: $('#speedLabel'),
    speedDD: $('#speedDropdown'), fullscreen: $('#fullscreenBtn'), pip: $('#pipBtn'),
    theater: $('#theaterBtn'), screenshot: $('#screenshotBtn'),
    loading: $('#loadingSpinner'), unsupported: $('#unsupportedMsg'),
    unsupportedText: $('#unsupportedText'), relinkFromPlayer: $('#relinkFromPlayer'),
    playlistEl: $('#playerPlaylist'), subtitleBtn: $('#subtitleBtn'),
    infoContent: $('#videoInfoContent'),
  };

  playerState.videoEl = els.video;
  const v = els.video;

  v.addEventListener('loadedmetadata', onLoadedMetadata);
  v.addEventListener('timeupdate', onTimeUpdate);
  v.addEventListener('volumechange', syncVolumeUI);
  window.addEventListener('sv:volume', syncVolumeUI);
  v.addEventListener('progress', onProgress);
  v.addEventListener('play', onPlay);
  v.addEventListener('pause', onPause);
  v.addEventListener('waiting', () => els.loading.hidden = false);
  v.addEventListener('playing', () => els.loading.hidden = true);
  v.addEventListener('canplay', () => els.loading.hidden = true);
  v.addEventListener('ended', onEnded);
  v.addEventListener('error', onError);

  bindControls();
  buildSpeedDropdown();
  initAudioManager();
  initSubtitles();
  initSubtitleCleanup();
  initLanguageMenu();
  initABLoop();
  initSleepTimer();
  initVideoEffects();
  setupAutoHide();
  initMediaSession();
  syncVolumeUI();
  setupKeyboardBridge();
}

function setupKeyboardBridge() {
  window.addEventListener('sv:player-command', (e) => {
    const { cmd, value } = e.detail || {};
    if (!cmd) return;
    handleCommand(cmd, value);
  });
}

export function handleCommand(cmd, value) {
  const v = els.video;
  if (!v) return;
  switch (cmd) {
    case 'toggle':
      if (v.paused) v.play().catch(err => toast('Playback could not start: ' + (err?.message || 'Browser restriction'), 'error'));
      else v.pause();
      break;
    case 'play': v.play().catch(err => toast('Playback could not start: ' + (err?.message || 'Browser restriction'), 'error')); break;
    case 'pause': v.pause(); break;
    case 'stop': stopPlayback(); break;
    case 'seekBack': v.currentTime = Math.max(0, v.currentTime - (value || 5)); break;
    case 'seekFwd': v.currentTime = Math.min(v.duration || 0, v.currentTime + (value || 5)); break;
    case 'volUp': setMuted(false); setVolumeLevel(getVolumeLevel() + 0.05); break;
    case 'volDown': setVolumeLevel(getVolumeLevel() - 0.05); break;
    case 'mute': toggleMute(); break;
    case 'seekTo': v.currentTime = Math.max(0, Math.min(v.duration || 0, value || 0)); break;
    case 'next': playNext(); break;
    case 'prev': playPrev(); break;
    case 'fullscreen': toggleFullscreen(); break;
    case 'theater': toggleTheater(); break;
    case 'speedUp': setSpeed(nextSpeed(v.playbackRate, 1)); break;
    case 'speedDown': setSpeed(nextSpeed(v.playbackRate, -1)); break;
    case 'speedNormal': setSpeed(1); break;
    case 'subtitles': toggleSubtitles(); break;
    case 'info': toggleInfoPanel(); break;
  }
}

function bindControls() {
  const v = els.video;
  els.playPause.onclick = () => v.paused
    ? v.play().catch(err => toast('Playback could not start: ' + (err?.message || 'Browser restriction'), 'error'))
    : v.pause();
  els.stop.onclick = stopPlayback;
  els.prev.onclick = playPrev;
  els.next.onclick = playNext;
  els.back5.onclick = () => v.currentTime = Math.max(0, v.currentTime - 5);
  els.fwd5.onclick = () => v.currentTime = Math.min(v.duration || 0, v.currentTime + 5);
  els.mute.onclick = () => toggleMute();
  // Read the slider value first: changing the mute state fires an event that resets the slider to the current level.
  els.vol.oninput = e => { const level = +e.target.value; setMuted(false); setVolumeLevel(level); };
  els.fullscreen.onclick = toggleFullscreen;
  els.pip.onclick = async () => {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (v.requestPictureInPicture) await v.requestPictureInPicture();
      else toast('PiP not supported in this browser.', 'error');
    } catch (e) { toast('PiP failed: ' + e.message, 'error'); }
  };
  els.theater.onclick = toggleTheater;
  els.screenshot.onclick = async () => {
    const r = await captureScreenshot(els.video);
    if (r) toast('Screenshot saved', 'success'); else toast('Could not capture frame', 'error');
  };

  let dragging = false;
  const seekFromEvent = (clientX) => {
    const rect = els.timeline.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    if (v.duration) v.currentTime = pct * v.duration;
  };
  els.timeline.addEventListener('pointerdown', e => { dragging = true; els.timeline.setPointerCapture(e.pointerId); seekFromEvent(e.clientX); });
  els.timeline.addEventListener('pointermove', e => { if (dragging) seekFromEvent(e.clientX); });
  els.timeline.addEventListener('pointerup', () => dragging = false);

  // Double-click toggles fullscreen on desktop; on touch, double-tap is used for seeking instead.
  els.videoFrame.addEventListener('dblclick', () => { if (!wasRecentTouch()) toggleFullscreen(); });
  initGestures();

  bindDropdown(els.speedBtn, els.speedDD, renderSpeedMenu);

  $('#closeInfoPanel').onclick = () => els.workspace.classList.remove('show-info');
  $('#closePlaylistPanel').onclick = () => els.workspace.classList.remove('show-playlist');

  $('#shuffleBtn').onclick = () => { playerState.shuffle = !playerState.shuffle; $('#shuffleBtn').classList.toggle('active', playerState.shuffle); };
  $('#loopBtn').onclick = () => {
    const next = playerState.loop === 'off' ? 'all' : playerState.loop === 'all' ? 'one' : 'off';
    playerState.loop = next; $('#loopBtn').classList.toggle('active', next !== 'off');
  };

  els.relinkFromPlayer.onclick = () => relinkCurrentVideo();
}

function buildSpeedDropdown() {
  renderSpeedMenu();
}

function renderSpeedMenu() {
  const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
  const cur = els.video.playbackRate || 1;
  renderMenu(els.speedDD, speeds.map(s => ({
    label: s + 'x',
    active: Math.abs(s - cur) < 0.01,
    onPick: () => setSpeed(s),
  })));
}

function nextSpeed(cur, dir) {
  const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
  let i = speeds.findIndex(s => Math.abs(s - cur) < 0.01);
  if (i < 0) i = speeds.indexOf(1);
  i = Math.max(0, Math.min(speeds.length - 1, i + dir));
  return speeds[i];
}

export function setSpeed(s) {
  els.video.playbackRate = s;
  els.speedLabel.textContent = s + 'x';
  renderSpeedMenu();
}

function setupAutoHide() {
  const prefs = loadPrefs();
  const secs = prefs.autoHideSeconds ?? 3;
  const show = () => {
    els.controlBar.classList.remove('hidden');
    clearTimeout(playerState.hideTimer);
    if (!els.video.paused) playerState.hideTimer = setTimeout(() => els.controlBar.classList.add('hidden'), secs * 1000);
  };
  els.videoFrame.addEventListener('mousemove', show);
  els.videoFrame.addEventListener('touchstart', show, { passive: true });
}

async function onLoadedMetadata() {
  els.duration.textContent = fmtTime(els.video.duration);
  els.loading.hidden = true;
  els.unsupported.hidden = true;
  try { await applyVideoEffects(els.video); } catch {}
}

function onTimeUpdate() {
  updateProgressUI();
  savePosition();
}

function updateProgressUI() {
  const v = els.video;
  els.currentTime.textContent = fmtTime(v.currentTime);
  const pct = v.duration ? (v.currentTime / v.duration) * 100 : 0;
  els.progress.style.width = pct + '%';
  const posEl = document.getElementById('infoPositionValue');
  if (posEl) posEl.textContent = fmtTime(v.currentTime);
}

// Saves the position at most once per second of quiet time (debounced).
function savePosition() {
  const v = els.video;
  if (playerState.currentId) {
    const id = playerState.currentId;
    clearTimeout(playerState._saveT);
    playerState._saveT = setTimeout(() => {
      db.getVideo(id).then(rec => { if (rec) { rec.lastPosition = v.currentTime; db.putVideo(rec); } });
    }, 1000);
  }
}

function onProgress() {
  const v = els.video;
  if (!v.buffered.length || !v.duration) return;
  let end = 0;
  for (let i = 0; i < v.buffered.length; i++) end = Math.max(end, v.buffered.end(i));
  els.buffered.style.width = ((end / v.duration) * 100) + '%';
}

function onPlay() {
  els.playPause.innerHTML = '<i class="fa-solid fa-pause"></i>';
  els.loading.hidden = true;
  try { applyEqualizer(); } catch {}
  setPlaybackState(true);
  runUiLoop();
  if (isMuted() || getVolumeLevel() === 0) toast('Volume is at 0%. Raise the volume to hear sound.', 'info', 5000);
  checkAudioOnce();
}

// Browsers that count decoded audio bytes (Chromium) let us spot a file whose audio cannot be decoded.
// Each video has its own blob URL, so the URL identifies the video (currentId can be null when opened from a file).
let audioCheckedFor = null;
function checkAudioOnce() {
  const v = els.video;
  const key = v.src;
  if (!key || audioCheckedFor === key || typeof v.webkitAudioDecodedByteCount !== 'number') return;
  setTimeout(() => {
    if (audioCheckedFor === key || v.paused || v.currentTime < 1) return;
    audioCheckedFor = key;
    if (v.webkitAudioDecodedByteCount === 0) {
      toast('No sound could be decoded from this file. Its audio codec (for example AC-3 or DTS) is probably not supported by this browser. Converting it to MP4 with AAC audio usually fixes it.', 'error', 9000);
    }
  }, 2500);
}
function onPause() {
  els.playPause.innerHTML = '<i class="fa-solid fa-play"></i>';
  els.controlBar.classList.remove('hidden');
  setPlaybackState(false);
  updateProgressUI();
}
function onEnded() {
  if (playerState.currentId) db.getVideo(playerState.currentId).then(rec => { if (rec) { rec.lastPosition = 0; db.putVideo(rec); } });
  if (playerState.loop === 'one') { els.video.currentTime = 0; els.video.play().catch(()=>{}); return; }
  if (loadPrefs().autoPlayNext && playerState.queueIndex < playerState.queue.length - 1) playNext();
}
function onError() {
  els.loading.hidden = true;
  els.unsupported.hidden = false;
  els.unsupportedText.textContent = 'Unsupported format or playback error.';
  if (playerState.currentId) {
    db.getVideo(playerState.currentId).then(rec => { if (rec) { rec.missing = true; db.putVideo(rec); } });
  }
}

function stopPlayback() {
  const v = els.video; v.pause(); v.removeAttribute('src'); v.load();
  playerState.currentId = null;
  els.currentTime.textContent = '0:00'; els.duration.textContent = '0:00'; els.progress.style.width = '0%';
}

// Continue from the saved position, unless it is near the end or the setting is off.
function resumeAt(v, rec) {
  if (loadPrefs().rememberPosition === false) return;
  const pos = rec?.lastPosition || 0;
  if (pos < 3) return;
  const apply = () => {
    if (v.duration && v.duration - pos < 5) return;
    v.currentTime = pos;
    toast(`Resumed at ${fmtTime(pos)}`, 'info', 2000);
  };
  if (v.readyState >= 1) apply(); else v.addEventListener('loadedmetadata', apply, { once: true });
}

export async function openVideoById(id, queue = null, index = -1) {
  const v = els.video;

  // Set queue/state immediately so card clicks stay predictable.
  playerState.currentId = id;
  if (queue) {
    playerState.queue = queue;
    playerState.queueIndex = index;
  }

  // IMPORTANT: no `await` may run before the file picker / play() below.
  // Browsers only allow a file picker or autoplay inside the original click.
    // Only the Android app needs an await here; browsers keep the picker in the click.
  let url = getObjectURL(id) || (isNativeApp ? await nativeUrlFor(id) : null);
  if (!url) {
    // After a reload: use the stored file handle if there is one, otherwise ask for the file.
    const file = await fileFromHandle(id);
    if (file) {
      url = URL.createObjectURL(file);
      registerObjectURL(id, url, file);
    } else {
      url = await promptRelink(id);
      if (!url) return;
    }
  }

  els.unsupported.hidden = true;
  els.loading.hidden = false;
  v.pause();
  v.src = url;
  v.load();
  setVolumeLevel(loadPrefs().volume ?? 1);
  v.playbackRate = loadPrefs().speed ?? 1;
  const playRequest = v.play();
  if (playRequest && typeof playRequest.catch === 'function') {
    playRequest.catch(err => {
      els.loading.hidden = true;
      if (err?.name === 'NotAllowedError') {
        toast('Playback was blocked by the browser. Press Play to start.', 'info');
      } else {
        toast('Unable to start playback: ' + (err?.message || 'Unknown error'), 'error');
      }
    });
  }

  // Metadata bookkeeping happens after playback has been started.
  const rec = await db.getVideo(id);
  if (!rec) return toast('Video metadata could not be loaded.', 'error');
  setMediaMetadata(rec.name.replace(/\.[^.]+$/, ''));
  applyVideoTheme(id);
  resumeAt(v, rec);
  rec.missing = false;
  rec.lastPlayed = Date.now();
  await db.putVideo(rec);
  await db.addHistory({ videoId: id, at: Date.now() });
  renderPlaylist();
  updateInfoPanel(rec);
}

/**
 * Opens the file picker for a video whose file is not in memory (after reload).
 * Must be called synchronously from a user click. Resolves with the object URL, or null.
 */
function promptRelink(id) {
  return new Promise((resolve) => {
    if (navigator.userActivation && !navigator.userActivation.isActive) {
      toast('Click the video to re-select its file.', 'info');
      return resolve(null);
    }
    const input = document.getElementById('relinkInput');
    input.value = '';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);

      const url = URL.createObjectURL(file);
      registerObjectURL(id, url, file);
      try {
        const rec = await db.getVideo(id);
        if (rec) {
          rec.size = file.size;
          rec.mime = file.type || rec.mime || 'video/*';
          rec.missing = false;
          await db.putVideo(rec);
        }
      } catch (err) {
        toast('Could not update video metadata: ' + err.message, 'error');
      }
      resolve(url);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

async function relinkCurrentVideo() {
  if (!playerState.currentId) return;
  const url = await promptRelink(playerState.currentId);
  if (url) openVideoById(playerState.currentId, playerState.queue, playerState.queueIndex);
}

export async function openFilesAsQueue(files, pairs = null) {
  const validFiles = Array.from(files || []).filter(file => {
    if (file.type?.startsWith('video/')) return true;
    return /\.(mp4|webm|ogg|ogv|m4v|mov|mkv|avi)$/i.test(file.name || '');
  });
  if (!validFiles.length) {
    toast('Please select a supported video file.', 'error');
    return;
  }

  const firstFile = validFiles[0];
  const immediateUrl = URL.createObjectURL(firstFile);
  const v = els.video;

  // Begin loading/playing immediately from the user's file-selection action.
  // Importing metadata and thumbnails happens afterward in the background.
  v.pause();
  v.src = immediateUrl;
  v.load();
  setVolumeLevel(loadPrefs().volume ?? 1);
  v.playbackRate = loadPrefs().speed ?? 1;
  els.unsupported.hidden = true;
  els.loading.hidden = false;
  const immediatePlay = v.play();
  if (immediatePlay && typeof immediatePlay.catch === 'function') {
    immediatePlay.catch(err => {
      if (err?.name === 'NotAllowedError') {
        toast('Browser blocked automatic playback. Press Play to start.', 'info');
      }
    });
  }

  try {
    const { importVideoFiles } = await import('./file-manager.js');
    const list = await importVideoFiles(validFiles, {
      onProgress: (i, n, name) => toast(`Adding ${i}/${n}: ${name}`, 'info', 1200)
    });
    if (pairs) await rememberHandles(list, pairs);

    if (!list.length) {
      URL.revokeObjectURL(immediateUrl);
      v.pause();
      v.removeAttribute('src');
      v.load();
      els.loading.hidden = true;
      return;
    }

    // Reuse the already-playing object URL for the first imported item.
    registerObjectURL(list[0].id, immediateUrl, firstFile);
    playerState.currentId = list[0].id;
    playerState.queue = list.map(item => item.id);
    playerState.queueIndex = 0;

    const rec = await db.getVideo(list[0].id);
    if (rec) {
      setMediaMetadata(rec.name.replace(/\.[^.]+$/, ''));
      applyVideoTheme(list[0].id);
      resumeAt(v, rec);
      rec.missing = false;
      rec.lastPlayed = Date.now();
      await db.putVideo(rec);
      await db.addHistory({ videoId: rec.id, at: Date.now() });
      updateInfoPanel(rec);
    }
    renderPlaylist();
  } catch (err) {
    URL.revokeObjectURL(immediateUrl);
    els.loading.hidden = true;
    toast('Could not open video: ' + (err?.message || 'Unknown error'), 'error');
  }
}
export function playNext() {
  if (!playerState.queue.length) return;
  let idx = playerState.queueIndex + 1;
  if (idx >= playerState.queue.length) idx = 0;
  playerState.queueIndex = idx;
  openVideoById(playerState.queue[idx], playerState.queue, idx);
}
export function playPrev() {
  if (!playerState.queue.length) return;
  let idx = playerState.queueIndex - 1;
  if (idx < 0) idx = playerState.queue.length - 1;
  playerState.queueIndex = idx;
  openVideoById(playerState.queue[idx], playerState.queue, idx);
}

export function toggleFullscreen() {
  if (!document.fullscreenElement) els.videoFrame.requestFullscreen?.().catch(() => toast('Fullscreen not permitted', 'error'));
  else document.exitFullscreen?.();
}

export function toggleTheater() { playerState.theater = !playerState.theater; els.view.classList.toggle('theater', playerState.theater); }
export function toggleInfoPanel() { els.workspace.classList.toggle('show-info'); }
export function togglePlaylistPanel() { els.workspace.classList.toggle('show-playlist'); }

function updateInfoPanel(rec) {
  const v = els.video;
  if (!rec) { els.infoContent.innerHTML = '<p class="muted small">No video loaded.</p>'; return; }
  els.infoContent.innerHTML = '';
  const rows = [
    ['Title', rec.name.replace(/\.[^.]+$/, '')],
    ['File Size', fmtBytes(rec.size)],
    ['Duration', fmtTime(v.duration || rec.duration)],
    ['Resolution', v.videoWidth ? `${v.videoWidth}×${v.videoHeight}` : '—'],
    ['Quality', v.videoWidth ? qualityLabel(v.videoWidth, v.videoHeight) : '—'],
    ['Format', (rec.name.split('.').pop() || '').toUpperCase()],
  ];
  rows.forEach(([k, val]) => {
    const d = document.createElement('div'); d.className = 'info-row';
    const a = document.createElement('span'); a.textContent = k;
    const b = document.createElement('span'); b.textContent = val;
    d.appendChild(a); d.appendChild(b); els.infoContent.appendChild(d);
  });
}

function renderPlaylist() {
  const el = els.playlistEl; el.innerHTML = '';
  if (!playerState.queue.length) return el.innerHTML = '<li class="muted small">No playlist.</li>';
  playerState.queue.forEach((id, i) => {
    const li = document.createElement('li');
    if (i === playerState.queueIndex) li.classList.add('current');
    db.getVideo(id).then(rec => { if (rec) li.textContent = `${i+1}. ${rec.name}`; });
    li.onclick = () => { playerState.queueIndex = i; openVideoById(id, playerState.queue, i); };
    el.appendChild(li);
  });
}

// Smooth progress bar while playing. Position saving stays on timeupdate.
function runUiLoop() {
  if (playerState.rafId) return;
  const tick = () => {
    if (els.video.paused) { playerState.rafId = null; return; }
    updateProgressUI();
    playerState.rafId = requestAnimationFrame(tick);
  };
  playerState.rafId = requestAnimationFrame(tick);
}

// Keeps the volume slider and mute icon in step with the real state (keyboard, PiP, etc.).
function syncVolumeUI() {
  const muted = isMuted();
  const level = getVolumeLevel();
  if (els.vol) els.vol.value = level;
  if (els.mute) els.mute.innerHTML = `<i class="fa-solid ${muted || level === 0 ? 'fa-volume-xmark' : 'fa-volume-high'}"></i>`;
}

export function toggleMute() { setMuted(!isMuted()); }

export function getVideoEl() { return els.video; }

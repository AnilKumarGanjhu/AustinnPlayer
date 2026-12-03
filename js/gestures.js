// Touch gestures for phones and tablets. Mouse input is ignored here.
//   Horizontal swipe  -> seek (preview while dragging, applied on release)
//   Vertical swipe, right half -> volume (0..200%)
//   Vertical swipe, left half  -> brightness (in-app dimming)
//   Double tap, left / right side -> back / forward 10 seconds
import { getVideoEl } from './player.js';
import { setVolumeLevel, getVolumeLevel } from './equalizer.js';
import { loadPrefs, savePrefs, fmtTime } from './utils.js';

const MOVE_THRESHOLD = 12;      // px before a gesture is recognised
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 40;
const SEEK_SECONDS_PER_PX = 0.25;
const JUMP_SECONDS = 10;
const MIN_BRIGHTNESS = 0.2;

let lastTouchEnd = 0;
let lastTap = { time: 0, x: 0, y: 0, side: null };
let hudTimer = null;
let brightness = 1;

/** True when the last touch ended a moment ago. Used to ignore synthetic dblclick events. */
export function wasRecentTouch() {
  return Date.now() - lastTouchEnd < 600;
}

export function initGestures() {
  const frame = document.getElementById('videoFrame');
  const hud = document.getElementById('gestureHud');
  const dim = document.getElementById('dimLayer');
  if (!frame || !hud || !dim) return;

  brightness = clampBrightness(loadPrefs().brightness ?? 1);
  applyBrightness();

  let g = null;   // the active touch gesture

  frame.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    if (e.target.closest('#controlBar, .unsupported-msg')) return;
    const r = frame.getBoundingClientRect();
    g = {
      id: e.pointerId,
      x0: e.clientX, y0: e.clientY,
      side: e.clientX < r.left + r.width / 2 ? 'left' : 'right',
      h: r.height,
      mode: null,
      startTime: getVideoEl().currentTime,
      startLevel: getVolumeLevel(),
      startBrightness: brightness,
      target: null,
    };
  });

  frame.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (!g.mode) {
      if (Math.hypot(dx, dy) < MOVE_THRESHOLD) return;
      g.mode = Math.abs(dx) > Math.abs(dy) ? 'seek' : (g.side === 'left' ? 'brightness' : 'volume');
    }
    const v = getVideoEl();
    if (g.mode === 'seek') {
      const delta = Math.round(dx * SEEK_SECONDS_PER_PX);
      g.target = Math.max(0, Math.min(v.duration || 0, g.startTime + delta));
      showHud('fa-forward', `${fmtTime(g.target)}  (${delta >= 0 ? '+' : ''}${delta}s)`);
    } else if (g.mode === 'volume') {
      const level = Math.max(0, Math.min(2, g.startLevel + (-dy / g.h) * 2));
      setVolumeLevel(level);
      showHud('fa-volume-high', `Volume ${Math.round(level * 100)}%`);
    } else if (g.mode === 'brightness') {
      brightness = clampBrightness(g.startBrightness + (-dy / g.h) * 1.2);
      applyBrightness();
      showHud('fa-sun', `Brightness ${Math.round(brightness * 100)}%`);
    }
  });

  const end = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const wasTouchTap = !g.mode;
    const v = getVideoEl();

    if (g.mode === 'seek' && g.target !== null) {
      v.currentTime = g.target;
      hideHudSoon();
    } else if (g.mode === 'volume' || g.mode === 'brightness') {
      if (g.mode === 'brightness') savePrefs({ ...loadPrefs(), brightness });
      hideHudSoon();
    } else if (wasTouchTap && e.type === 'pointerup') {
      handleTap(g, v);
    }

    if (g.mode) lastTap.time = 0;
    lastTouchEnd = Date.now();
    g = null;
  };
  frame.addEventListener('pointerup', end);
  frame.addEventListener('pointercancel', end);
}

function handleTap(g, v) {
  const now = Date.now();
  const isDouble = now - lastTap.time < DOUBLE_TAP_MS
    && Math.hypot(g.x0 - lastTap.x, g.y0 - lastTap.y) < DOUBLE_TAP_PX
    && lastTap.side === g.side;
  if (isDouble) {
    lastTap.time = 0;
    const delta = g.side === 'left' ? -JUMP_SECONDS : JUMP_SECONDS;
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta));
    showHud(delta < 0 ? 'fa-backward' : 'fa-forward', `${delta > 0 ? '+' : ''}${delta}s`);
    hideHudSoon(500);
  } else {
    lastTap = { time: now, x: g.x0, y: g.y0, side: g.side };
  }
}

function clampBrightness(b) {
  return Math.max(MIN_BRIGHTNESS, Math.min(1, b));
}

function applyBrightness() {
  const dim = document.getElementById('dimLayer');
  if (dim) dim.style.opacity = String((1 - brightness) * 0.85);
}

function showHud(icon, text) {
  const hud = document.getElementById('gestureHud');
  clearTimeout(hudTimer);
  hud.innerHTML = `<i class="fa-solid ${icon}"></i><span></span>`;
  hud.querySelector('span').textContent = text;
  hud.hidden = false;
}

function hideHudSoon(ms = 700) {
  clearTimeout(hudTimer);
  hudTimer = setTimeout(() => { document.getElementById('gestureHud').hidden = true; }, ms);
}

import { $, toast } from './utils.js';
import { getVideoEl } from './player.js';

// Cycle: off -> set A -> set B (loop A..B) -> off
let a = null;
let b = null;
let markerA, markerB, btn, label;

export function initABLoop() {
  markerA = $('#abMarkerA');
  markerB = $('#abMarkerB');
  btn = $('#abBtn');
  label = $('#abLabel');
  if (!btn) return;

  btn.onclick = cycle;
  const v = getVideoEl();
  v.addEventListener('timeupdate', enforce);
  v.addEventListener('emptied', clear);   // a new video starts with no loop
  v.addEventListener('loadedmetadata', draw);
  draw();
}

function cycle() {
  const v = getVideoEl();
  if (a === null) {
    if (!v.duration) return toast('Play a video first.', 'info');
    a = v.currentTime;
    toast('A set at ' + fmt(a), 'info');
  } else if (b === null) {
    if (v.currentTime <= a + 0.5) return toast('Choose a point at least 0.5s after A.', 'error');
    b = v.currentTime;
    toast(`Loop ${fmt(a)} → ${fmt(b)}`, 'success');
  } else {
    clear();
    toast('A-B loop off', 'info');
    return;
  }
  draw();
}

// Called on every timeupdate: jump back to A when B is reached.
function enforce() {
  if (a === null || b === null) return;
  const v = getVideoEl();
  if (v.currentTime >= b) v.currentTime = a;
}

export function clear() {
  a = null;
  b = null;
  draw();
}

function draw() {
  const v = getVideoEl();
  const dur = v.duration || 0;
  const pos = t => (dur ? (t / dur) * 100 : 0) + '%';
  if (markerA) { markerA.hidden = a === null; if (a !== null) markerA.style.left = pos(a); }
  if (markerB) { markerB.hidden = b === null; if (b !== null) markerB.style.left = pos(b); }
  if (btn) {
    btn.classList.toggle('active', a !== null);
    btn.title = a === null ? 'A-B Loop: set A' : b === null ? 'A-B Loop: set B' : 'A-B Loop: clear';
  }
  if (label) label.textContent = a === null ? '' : b === null ? 'A' : 'A-B';
}

function fmt(t) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

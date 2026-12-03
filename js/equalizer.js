import { $, toast, loadPrefs, savePrefs } from './utils.js';
import { getVideoEl } from './player.js';

const FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const PRESETS = {
  Normal: [0,0,0,0,0,0,0,0,0,0],
  Classical: [4,3,2,1,0,0,0,1,2,3],
  Dance: [5,4,1,0,0,-1,-2,-2,0,2],
  Rock: [5,3,1,0,-1,0,1,2,3,4],
  Pop: [-1,0,2,4,4,2,0,-1,-1,-1],
  Jazz: [3,2,1,2,-1,-1,0,1,2,3],
  'Bass Boost': [6,5,4,2,0,0,0,0,0,0],
  'Treble Boost': [0,0,0,0,0,1,3,4,5,6],
  Custom: null,
};

// Audio chain: source -> boost (volume above 100%) -> EQ filters -> delay (lip-sync) -> output
let ctx = null, sourceNode = null, boostNode = null, delayNode = null, filters = [];
let enabled = true;
let boost = 1;        // gain above 1.0 (volume up to 200%)
let level = 1;        // master volume 0..2, as shown on the slider
let muted = false;
// The Web Audio chain is only built when the user actually uses EQ, volume boost or audio delay.
// Normal playback stays on the browser's own audio path, which is the most reliable one.
let processingWanted = false;
let audioDelay = 0;   // seconds, 0..2

const MAX_DELAY = 2;

export async function ensureAudioChain() {
  const v = getVideoEl();
  if (!v) return false;
  if (ctx) return true;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    sourceNode = ctx.createMediaElementSource(v);
    boostNode = ctx.createGain();
    boostNode.gain.value = muted ? 0 : boost;
    delayNode = ctx.createDelay(MAX_DELAY);
    delayNode.delayTime.value = audioDelay;
    filters = FREQS.map(f => {
      const bq = ctx.createBiquadFilter();
      bq.type = 'peaking';
      bq.frequency.value = f;
      bq.Q.value = 1.1;
      bq.gain.value = 0;
      return bq;
    });
    wire();
    return true;
  } catch (e) {
    console.warn('WebAudio unavailable:', e);
    ctx = null;
    return false;
  }
}

// (Re)connect the chain. The EQ filters are skipped when the equalizer is disabled.
function wire() {
  if (!ctx) return;
  [sourceNode, boostNode, delayNode, ...filters].forEach(n => n.disconnect());
  let prev = sourceNode;
  prev.connect(boostNode); prev = boostNode;
  if (enabled) filters.forEach(f => { prev.connect(f); prev = f; });
  prev.connect(delayNode);
  delayNode.connect(ctx.destination);
}

export async function applyEqualizer() {
  if (!ctx && !processingWanted) return;
  const ok = await ensureAudioChain();
  if (!ok) return;
  wire();
  if (ctx.state === 'suspended') try { await ctx.resume(); } catch {}
}

export function disconnectEqualizer() {
  enabled = false;
  wire();
}

export function setEqualizerEnabled(on) {
  enabled = on;
  wire();
  const prefs = loadPrefs();
  prefs.eqEnabled = on;
  savePrefs(prefs);
}

/**
 * Master volume from 0 to 2 (0%..200%).
 * Up to 100% uses the video element's own volume; above that the Web Audio gain boosts it.
 */
export function setVolumeLevel(lvl) {
  const v = getVideoEl();
  const l = Math.max(0, Math.min(2, Number(lvl) || 0));
  if (l > 1) requestProcessing();
  level = l;
  v.volume = Math.min(1, l);
  boost = Math.max(1, l);
  if (boostNode) boostNode.gain.value = muted ? 0 : boost;
  // The browser fires no volumechange when the value does not change (e.g. 1 -> 1.2),
  // so tell the UI directly.
  window.dispatchEvent(new Event('sv:volume'));
}

/** Mute goes through the same gain node, so it works with the Web Audio chain too. */
export function setMuted(on) {
  muted = !!on;
  getVideoEl().muted = muted;
  if (boostNode) boostNode.gain.value = muted ? 0 : boost;
  window.dispatchEvent(new Event('sv:volume'));
}

export function isMuted() { return muted; }

export function getVolumeLevel() { return level; }

/** Audio delay in seconds (0..2). Positive values make the sound come later. */
export function setAudioDelay(sec) {
  audioDelay = Math.max(0, Math.min(MAX_DELAY, Number(sec) || 0));
  if (audioDelay > 0) requestProcessing();
  if (delayNode) delayNode.delayTime.value = audioDelay;
  const prefs = loadPrefs();
  prefs.audioDelay = audioDelay;
  savePrefs(prefs);
}

export function getAudioDelay() { return audioDelay; }

/** Called when the user turns on a feature that needs the Web Audio chain. */
export function requestProcessing() {
  if (processingWanted) return;
  processingWanted = true;
  if (!ctx) ensureAudioChain().then(ok => { if (ok) wire(); });
}

export function initEqualizerUI(container) {
  container.innerHTML = '';
  const header = document.createElement('div');
  header.className = 'setting-row';
  header.innerHTML = `<span>Equalizer Preset</span>`;
  const sel = document.createElement('select');
  sel.className = 'select';
  Object.keys(PRESETS).forEach(k => {
    const o = document.createElement('option'); o.value = k; o.textContent = k; sel.appendChild(o);
  });
  header.appendChild(sel);
  container.appendChild(header);

  const bandsWrap = document.createElement('div');
  bandsWrap.className = 'eq-bands';
  FREQS.forEach((f, i) => {
    const band = document.createElement('div');
    band.className = 'eq-band';
    const inp = document.createElement('input');
    inp.type = 'range'; inp.min = '-12'; inp.max = '12'; inp.step = '1'; inp.value = '0';
    inp.dataset.i = i;
    const lab = document.createElement('label');
    lab.textContent = f >= 1000 ? (f/1000) + 'k' : f;
    band.appendChild(inp); band.appendChild(lab);
    bandsWrap.appendChild(band);
    inp.oninput = () => {
      requestProcessing();
      if (filters[i]) filters[i].gain.value = +inp.value;
      sel.value = 'Custom';
    };
  });
  container.appendChild(bandsWrap);

  const reset = document.createElement('button');
  reset.className = 'btn btn-ghost small';
  reset.innerHTML = '<i class="fa-solid fa-rotate-left"></i> Reset EQ';
  reset.onclick = () => {
    container.querySelectorAll('.eq-band input').forEach((el, i) => { el.value = 0; if (filters[i]) filters[i].gain.value = 0; });
    sel.value = 'Normal';
  };
  container.appendChild(reset);

  sel.onchange = () => {
    const preset = PRESETS[sel.value];
    if (!preset) return;
    if (preset.some(g => g !== 0)) requestProcessing();
    container.querySelectorAll('.eq-band input').forEach((el, i) => {
      el.value = preset[i];
      if (filters[i]) filters[i].gain.value = preset[i];
    });
    const prefs = loadPrefs(); prefs.eqPreset = sel.value; savePrefs(prefs);
  };
}

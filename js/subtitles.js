import { $, toast, loadPrefs } from './utils.js';
import { getVideoEl } from './player.js';

let lastSubtitleIndex = 0;

export function initSubtitles() {
  const btn = $('#subtitleBtn');
  btn.onclick = openSubtitleMenu;
}

function openSubtitleMenu() {
  // Button: toggle if subtitles exist, otherwise ask for a file.
  if (getSubtitleTracks().length) { toggleSubtitles(); return; }
  pickSubtitleFile();
}

export function pickSubtitleFile() {
  const input = document.getElementById('subtitleInput');
  input.value = '';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    await loadSubtitleFromFile(file);
  };
  input.click();
}

/** All subtitle/caption tracks of the current video, in a stable order. */
export function getSubtitleTracks() {
  return Array.from(getVideoEl().textTracks)
    .filter(t => t.kind === 'subtitles' || t.kind === 'captions');
}

/** Show the track at `index` and hide the others. Pass -1 to turn subtitles off. */
export function selectSubtitleTrack(index) {
  const list = getSubtitleTracks();
  list.forEach((t, i) => { t.mode = i === index ? 'showing' : 'hidden'; });
  if (index >= 0 && index < list.length) lastSubtitleIndex = index;
  return index >= 0 && index < list.length ? list[index] : null;
}

export async function loadSubtitleFromFile(file) {
  const v = getVideoEl();
  try {
    let text = await file.text();
    if (file.name.toLowerCase().endsWith('.srt')) text = srtToVtt(text);
    const blob = new Blob([text], { type: 'text/vtt' });
    const url = URL.createObjectURL(blob);

    // Each file is its own track, so several languages can be loaded together.
    const trackEl = document.createElement('track');
    trackEl.kind = 'subtitles';
    trackEl.label = file.name.replace(/\.[^.]+$/, '');
    trackEl.src = url;
    trackEl.dataset.custom = '1';
    v.appendChild(trackEl);

    const idx = getSubtitleTracks().findIndex(t => t === trackEl.track);
    selectSubtitleTrack(idx);
    toast('Subtitle loaded: ' + file.name, 'success');
    applySubtitleStyle();
  } catch (e) {
    toast('Failed to load subtitle: ' + e.message, 'error');
  }
}

// Custom subtitle tracks belong to one video; drop them when a new video starts.
export function initSubtitleCleanup() {
  getVideoEl().addEventListener('emptied', () => {
    getVideoEl().querySelectorAll('track[data-custom]').forEach(t => t.remove());
    lastSubtitleIndex = 0;
  });
}

function srtToVtt(srt) {
  // Normalize CRLF
  srt = srt.replace(/\r+/g, '');
  const lines = srt.split('\n');
  let out = ['WEBVTT', ''];
  let i = 0;
  while (i < lines.length) {
    // skip empty
    while (i < lines.length && lines[i].trim() === '') i++;
    if (i >= lines.length) break;
    // optional index
    if (/^\d+$/.test(lines[i].trim())) i++;
    const timeLine = lines[i++];
    const m = timeLine.match(/(\d{2}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,.]\d{3})/);
    if (!m) continue;
    const start = m[1].replace(',', '.');
    const end = m[2].replace(',', '.');
    out.push(`${start} --> ${end}`);
    // collect text lines until blank
    while (i < lines.length && lines[i].trim() !== '') {
      out.push(lines[i]);
      i++;
    }
    out.push('');
  }
  return out.join('\n');
}

export function toggleSubtitles(force) {
  const list = getSubtitleTracks();
  if (!list.length) { toast('No subtitle loaded.', 'info'); return; }
  const anyOn = list.some(t => t.mode === 'showing');
  const on = force !== undefined ? force : !anyOn;
  selectSubtitleTrack(on ? Math.min(lastSubtitleIndex, list.length - 1) : -1);
  toast(on ? 'Subtitles on' : 'Subtitles off');
}

export function setSubtitleDelay(sec) {
  const t = getSubtitleTracks().find(tr => tr.mode === 'showing') || getSubtitleTracks()[0];
  if (!t) return;
  for (let i = 0; i < (t.cues?.length || 0); i++) {
    const c = t.cues[i];
    c.startTime += sec;
    c.endTime += sec;
  }
}

export function applySubtitleStyle() {
  const prefs = loadPrefs();
  const size = prefs.subSize || 22;
  const color = prefs.subColor || '#ffffff';
  const bg = prefs.subBg ?? 0.5;
  const pos = prefs.subPos || 'bottom';
  const overlay = document.getElementById('subtitleOverlay');
  if (!overlay) return;
  overlay.classList.toggle('top', pos === 'top');
  overlay.classList.toggle('middle', pos === 'middle');
  // Custom ::cue styling via injected style (best effort)
  let styleEl = document.getElementById('cueStyle');
  if (!styleEl) { styleEl = document.createElement('style'); styleEl.id = 'cueStyle'; document.head.appendChild(styleEl); }
  styleEl.textContent = `
    video::cue {
      font-size: ${size}px;
      color: ${color};
      background: rgba(0,0,0,${bg});
      font-family: Inter, system-ui, sans-serif;
    }
  `;
}
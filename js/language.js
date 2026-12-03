import { $, toast } from './utils.js';
import { bindDropdown, renderMenu } from './dropdown.js';
import { getVideoEl } from './player.js';
import { getSubtitleTracks, selectSubtitleTrack, pickSubtitleFile } from './subtitles.js';

let menu = null;
let btn = null;

const langNames = (() => {
  try { return new Intl.DisplayNames([navigator.language || 'en', 'en'], { type: 'language' }); }
  catch { return null; }
})();

function langLabel(code) {
  if (!code) return '';
  try { return langNames?.of(code) || code; } catch { return code; }
}

function trackLabel(t, i, fallback) {
  return t.label || langLabel(t.language) || `${fallback} ${i + 1}`;
}

export function initLanguageMenu() {
  btn = $('#langBtn');
  menu = $('#langDropdown');
  if (!btn || !menu) return;

  bindDropdown(btn, menu, render);

  const v = getVideoEl();
  v.addEventListener('loadedmetadata', render);
  v.audioTracks?.addEventListener?.('addtrack', render);
  v.textTracks?.addEventListener?.('addtrack', render);
}

function render() {
  if (!menu) return;
  const v = getVideoEl();
  const entries = [{ header: 'Audio' }];

  if (!v.audioTracks) {
    entries.push({ note: 'Switching audio tracks is not supported in this browser. Try Firefox or Safari.' });
  } else if (v.audioTracks.length <= 1) {
    entries.push({ note: 'This video has only one audio track.' });
  } else {
    Array.from(v.audioTracks).forEach((t, i) => {
      entries.push({ label: trackLabel(t, i, 'Audio'), active: t.enabled, onPick: () => selectAudio(i) });
    });
  }

  entries.push({ header: 'Subtitles' });
  const subs = getSubtitleTracks();
  const anyOn = subs.some(t => t.mode === 'showing');
  entries.push({ label: 'Off', active: !anyOn, onPick: () => selectSubtitleTrack(-1) });
  subs.forEach((t, i) => {
    entries.push({ label: trackLabel(t, i, 'Subtitle'), active: t.mode === 'showing', onPick: () => selectSubtitleTrack(i) });
  });
  entries.push({ label: 'Load subtitle file…', onPick: () => pickSubtitleFile() });

  renderMenu(menu, entries);
}

function selectAudio(index) {
  const tracks = getVideoEl().audioTracks;
  if (!tracks) return;
  Array.from(tracks).forEach((t, i) => { t.enabled = i === index; });
  const picked = tracks[index];
  toast('Audio: ' + trackLabel(picked, index, 'Audio'), 'info');
}

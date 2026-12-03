import { resetTheme } from './dynamic-theme.js';
import { $, loadPrefs, savePrefs, toast } from './utils.js';
import { db } from './storage.js';

export function initSettings() {
  const prefs = loadPrefs();

  // Appearance
  const themeSel = $('#settingTheme');
  themeSel.value = document.documentElement.getAttribute('data-theme') || 'dark';
  themeSel.onchange = () => {
    document.documentElement.setAttribute('data-theme', themeSel.value);
    prefs.theme = themeSel.value; savePrefs(prefs);
  };

  const accent = $('#settingAccent');
  accent.value = prefs.accent || '#ff7a1a';
  accent.oninput = () => {
    document.documentElement.style.setProperty('--accent', accent.value);
    prefs.accent = accent.value; savePrefs(prefs);
  };
  if (prefs.accent) document.documentElement.style.setProperty('--accent', prefs.accent);

  const compact = $('#settingCompact');
  compact.checked = !!prefs.compact;
  compact.onchange = () => { document.body.classList.toggle('compact', compact.checked); prefs.compact = compact.checked; savePrefs(prefs); };
  if (prefs.compact) document.body.classList.add('compact');

  const anim = $('#settingAnimations');
  anim.checked = prefs.animations !== false;
  anim.onchange = () => { document.body.classList.toggle('no-animations', !anim.checked); prefs.animations = anim.checked; savePrefs(prefs); };
  if (prefs.animations === false) document.body.classList.add('no-animations');

  // Playback
  const vol = $('#settingVolume');
  vol.value = prefs.volume ?? 1;
  vol.oninput = () => { prefs.volume = +vol.value; savePrefs(prefs); };

  const speed = $('#settingSpeed');
  speed.value = String(prefs.speed ?? 1);
  speed.onchange = () => { prefs.speed = +speed.value; savePrefs(prefs); };

  const seek = $('#settingSeek');
  seek.value = prefs.seekInterval ?? 5;
  seek.onchange = () => { prefs.seekInterval = +seek.value; savePrefs(prefs); };

  const autoNext = $('#settingAutoNext');
  autoNext.checked = prefs.autoPlayNext !== false;
  autoNext.onchange = () => { prefs.autoPlayNext = autoNext.checked; savePrefs(prefs); };

  const remember = $('#settingRemember');
  remember.checked = prefs.rememberPosition !== false;
  remember.onchange = () => { prefs.rememberPosition = remember.checked; savePrefs(prefs); };

  const dyn = $('#settingDynamic');
  if (dyn) {
    dyn.checked = prefs.dynamicTheme !== false;
    dyn.onchange = () => {
      prefs.dynamicTheme = dyn.checked;
      savePrefs(prefs);
      if (!dyn.checked) resetTheme();
    };
  }

  const autoHide = $('#settingAutoHide');
  autoHide.value = prefs.autoHideSeconds ?? 3;
  autoHide.onchange = () => { prefs.autoHideSeconds = +autoHide.value; savePrefs(prefs); };

  // Subtitles
  const subSize = $('#settingSubSize');
  subSize.value = prefs.subSize ?? 22;
  subSize.oninput = () => { prefs.subSize = +subSize.value; savePrefs(prefs); import('./subtitles.js').then(m => m.applySubtitleStyle()); };
  const subColor = $('#settingSubColor');
  subColor.value = prefs.subColor || '#ffffff';
  subColor.oninput = () => { prefs.subColor = subColor.value; savePrefs(prefs); import('./subtitles.js').then(m => m.applySubtitleStyle()); };
  const subBg = $('#settingSubBg');
  subBg.value = prefs.subBg ?? 0.5;
  subBg.oninput = () => { prefs.subBg = +subBg.value; savePrefs(prefs); import('./subtitles.js').then(m => m.applySubtitleStyle()); };
  const subPos = $('#settingSubPos');
  subPos.value = prefs.subPos || 'bottom';
  subPos.onchange = () => { prefs.subPos = subPos.value; savePrefs(prefs); import('./subtitles.js').then(m => m.applySubtitleStyle()); };

  // Data actions
  $('#clearHistoryBtn').onclick = async () => {
    if (!confirm('Clear playback history?')) return;
    await db.clearHistory();
    toast('History cleared', 'success');
  };
  $('#clearAllBtn').onclick = async () => {
    if (!confirm('This removes all local metadata (videos, playlists, history). Video files remain untouched. Continue?')) return;
    await db.clearAll();
    toast('All data cleared. Reloading…', 'success');
    setTimeout(() => location.reload(), 800);
  };

  // Shortcuts list
  renderShortcutList();
}

function renderShortcutList() {
  const el = $('#shortcutList');
  if (!el) return;
  const defaults = [
    ['Space / K', 'Play / Pause'],
    ['F', 'Fullscreen'],
    ['Esc', 'Exit Fullscreen'],
    ['M', 'Mute'],
    ['← / →', 'Seek ±5s'],
    ['↑ / ↓', 'Volume ±5%'],
    ['J / L', 'Seek ∓10s'],
    ['N / P', 'Next / Previous'],
    ['C', 'Toggle Subtitles'],
    ['S', 'Stop'],
    ['+ / -', 'Speed Up / Down'],
    ['0', 'Normal Speed'],
    ['I', 'Info Panel'],
    ['T', 'Theater Mode'],
  ];
  el.innerHTML = '';
  defaults.forEach(([k, a]) => {
    const row = document.createElement('div');
    row.className = 'shortcut-row';
    const left = document.createElement('span'); left.textContent = a;
    const right = document.createElement('kbd'); right.textContent = k;
    row.appendChild(left); row.appendChild(right);
    el.appendChild(row);
  });
  const restore = $('#restoreDefaultsBtn');
  if (restore) restore.onclick = () => { toast('Shortcuts restored to defaults', 'success'); renderShortcutList(); };
}
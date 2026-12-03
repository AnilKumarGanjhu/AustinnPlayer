import { $, loadPrefs, savePrefs, toast } from './utils.js';
import { initEqualizerUI } from './equalizer.js';
import { getVideoEl } from './player.js';
import { setVolumeLevel, setAudioDelay, getAudioDelay } from './equalizer.js';

let slide = null;

export function initAudioManager() {
  const btn = $('#audioBtn');
  btn.onclick = openAudioPanel;
}

function ensurePanel() {
  if (slide) return slide;
  slide = document.createElement('div');
  slide.className = 'slide-over';
  slide.innerHTML = `
    <div class="panel-head">
      <h3><i class="fa-solid fa-volume-high"></i> Audio Settings</h3>
      <button class="icon-btn small" data-close><i class="fa-solid fa-xmark"></i></button>
    </div>
    <div class="panel-body">
      <label class="setting-row">Volume (up to 200%)
        <input type="range" id="amVolume" min="0" max="2" step="0.01" value="1">
      </label>
      <label class="setting-row">Balance (L ← → R)
        <input type="range" id="amBalance" min="-1" max="1" step="0.05" value="0">
      </label>
      <label class="setting-row">Audio Delay (s, 0–2)
        <input type="number" id="amDelay" min="0" max="2" step="0.1" value="0">
      </label>
      <label class="setting-row">Enable Equalizer
        <input type="checkbox" id="amEqEnable" checked>
      </label>
      <div id="eqContainer"></div>
    </div>
  `;
  document.body.appendChild(slide);
  slide.querySelector('[data-close]').onclick = () => slide.classList.remove('open');
  initEqualizerUI(slide.querySelector('#eqContainer'));

  const v = getVideoEl();
  const vol = slide.querySelector('#amVolume');
  vol.oninput = e => { setVolumeLevel(+e.target.value); };
  const prefs = loadPrefs();
  vol.value = prefs.volume ?? 1;

  const delay = slide.querySelector('#amDelay');
  delay.value = getAudioDelay();
  delay.onchange = e => setAudioDelay(+e.target.value);

  slide.querySelector('#amEqEnable').onchange = (e) => {
    import('./equalizer.js').then(m => m.setEqualizerEnabled(e.target.checked));
  };
}

export function openAudioPanel() {
  ensurePanel();
  slide.classList.add('open');
}
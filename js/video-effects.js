import { $, loadPrefs, savePrefs, toast } from './utils.js';
import { getVideoEl } from './player.js';

const PRESETS = {
  Original: { brightness: 100, contrast: 100, saturate: 100, hue: 0, grayscale: 0, zoom: 1, aspect: 'auto' },
};

export function initVideoEffects() {
  const btn = $('#videoSettingsBtn');
  btn.onclick = openVideoPanel;
}

let slide = null;

function ensurePanel() {
  if (slide) return slide;
  slide = document.createElement('div');
  slide.className = 'slide-over';
  slide.innerHTML = `
    <div class="panel-head">
      <h3><i class="fa-solid fa-wand-magic-sparkles"></i> Video Effects</h3>
      <button class="icon-btn small" data-close><i class="fa-solid fa-xmark"></i></button>
    </div>
    <div class="panel-body">
      <label class="setting-row">Brightness <input type="range" id="veBrightness" min="50" max="150" value="100"></label>
      <label class="setting-row">Contrast <input type="range" id="veContrast" min="50" max="150" value="100"></label>
      <label class="setting-row">Saturation <input type="range" id="veSaturation" min="0" max="200" value="100"></label>
      <label class="setting-row">Hue <input type="range" id="veHue" min="-180" max="180" value="0"></label>
      <label class="setting-row">Grayscale <input type="range" id="veGrayscale" min="0" max="100" value="0"></label>
      <label class="setting-row">Aspect Ratio
        <select id="veAspect" class="select">
          <option value="auto">Original</option>
          <option value="16 / 9">16:9</option>
          <option value="4 / 3">4:3</option>
          <option value="21 / 9">21:9</option>
        </select>
      </label>
      <div style="display:flex; gap:6px; margin-top:8px;">
        <button class="btn btn-ghost small" id="veZoomIn">Zoom In</button>
        <button class="btn btn-ghost small" id="veZoomOut">Zoom Out</button>
        <button class="btn btn-ghost small" id="veReset">Reset</button>
      </div>
    </div>
  `;
  document.body.appendChild(slide);
  slide.querySelector('[data-close]').onclick = () => slide.classList.remove('open');

  const v = getVideoEl();
  const apply = () => {
    const f = [
      `brightness(${+slide.querySelector('#veBrightness').value}%)`,
      `contrast(${+slide.querySelector('#veContrast').value}%)`,
      `saturate(${+slide.querySelector('#veSaturation').value}%)`,
      `hue-rotate(${+slide.querySelector('#veHue').value}deg)`,
      `grayscale(${+slide.querySelector('#veGrayscale').value}%)`,
    ].join(' ');
    v.style.filter = f;
  };
  slide.querySelectorAll('input[type=range]').forEach(i => i.oninput = apply);
  slide.querySelector('#veAspect').onchange = (e) => {
    v.style.aspectRatio = e.target.value === 'auto' ? '' : e.target.value;
  };
  slide.querySelector('#veReset').onclick = () => {
    slide.querySelector('#veBrightness').value = 100;
    slide.querySelector('#veContrast').value = 100;
    slide.querySelector('#veSaturation').value = 100;
    slide.querySelector('#veHue').value = 0;
    slide.querySelector('#veGrayscale').value = 0;
    slide.querySelector('#veAspect').value = 'auto';
    v.style.filter = 'none';
    v.style.aspectRatio = '';
    v.style.transform = '';
  };
  let zoom = 1;
  slide.querySelector('#veZoomIn').onclick = () => { zoom = Math.min(2, zoom + 0.1); v.style.transform = `scale(${zoom})`; };
  slide.querySelector('#veZoomOut').onclick = () => { zoom = Math.max(0.5, zoom - 0.1); v.style.transform = `scale(${zoom})`; };

  return slide;
}

export function openVideoPanel() {
  ensurePanel();
  slide.classList.add('open');
}

export async function applyVideoEffects(v) {
  // Could persist - keep simple
}
// Tints the app accent color with the dominant color of the playing video's thumbnail.
import { db } from './storage.js';
import { loadPrefs } from './utils.js';

const DEFAULT_ACCENT = '#ff7a1a';
const BUCKETS = 12;
let token = 0;   // ignores results of older requests when videos are switched quickly

/** Applies the video's color, or restores the user's own accent when it is not available. */
export async function applyVideoTheme(videoId) {
  const my = ++token;
  if (loadPrefs().dynamicTheme === false) return resetTheme();

  const thumb = await db.getThumb(videoId).catch(() => null);
  if (my !== token) return;
  if (!thumb?.dataUrl) return resetTheme();

  const color = await dominantColor(thumb.dataUrl);
  if (my !== token) return;
  if (!color) return resetTheme();
  setAccent(color);
}

/** Restores the user's accent color from settings (or the stylesheet default). */
export function resetTheme() {
  const root = document.documentElement;
  const saved = loadPrefs().accent;
  if (saved) root.style.setProperty('--accent', saved);
  else root.style.removeProperty('--accent');
  root.style.removeProperty('--accent-hover');
  root.style.removeProperty('--accent-contrast');
}

function setAccent({ h, s, l }) {
  // Keep the color readable on the dark UI: not too dark, not washed out.
  const sat = clamp(s, 0.5, 0.75);
  const light = clamp(l, 0.5, 0.62);
  const accent = hslToHex(h, sat, light);
  const hover = hslToHex(h, sat, clamp(light + 0.07, 0, 0.75));
  const contrast = light > 0.58 ? '#111111' : '#ffffff';
  const root = document.documentElement;
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-hover', hover);
  root.style.setProperty('--accent-contrast', contrast);
}

/** Dominant saturated color of an image, as { h, s, l } (h in 0..1). Null if the image is mostly gray. */
function dominantColor(dataUrl) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 32, 32);
      const { data } = ctx.getImageData(0, 0, 32, 32);

      const weight = new Array(BUCKETS).fill(0);
      const cos = new Array(BUCKETS).fill(0), sin = new Array(BUCKETS).fill(0);
      const sat = new Array(BUCKETS).fill(0), lig = new Array(BUCKETS).fill(0);

      for (let i = 0; i < data.length; i += 4) {
        const { h, s, l } = rgbToHsl(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255);
        if (s < 0.25 || l < 0.15 || l > 0.9) continue;          // skip gray, black, white
        const w = s * (1 - Math.abs(2 * l - 1));                  // favour saturated, mid-lightness pixels
        // Shift by half a bucket so red (hue ~0 and ~1) falls in one bucket.
        const b = Math.floor(((h + 1 / (2 * BUCKETS)) % 1) * BUCKETS);
        weight[b] += w;
        cos[b] += Math.cos(2 * Math.PI * h) * w;
        sin[b] += Math.sin(2 * Math.PI * h) * w;
        sat[b] += s * w;
        lig[b] += l * w;
      }

      let best = -1, bestW = 0;
      weight.forEach((w, i) => { if (w > bestW) { bestW = w; best = i; } });
      if (best < 0 || bestW < 0.5) return resolve(null);

      // Circular mean keeps hues near red averaged correctly.
      const h = ((Math.atan2(sin[best], cos[best]) / (2 * Math.PI)) + 1) % 1;
      resolve({ h, s: sat[best] / bestW, l: lig[best] / bestW });
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function rgbToHsl(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return { h, s, l };
}

function hslToHex(h, s, l) {
  const f = n => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export { DEFAULT_ACCENT };

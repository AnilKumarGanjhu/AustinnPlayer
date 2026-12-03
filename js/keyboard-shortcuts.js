import { toast, loadPrefs, savePrefs } from './utils.js';
import { closeAllDropdowns } from './dropdown.js';

export function initKeyboardShortcuts() {
  document.addEventListener('keydown', onKeyDown);
}

function isEditing() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function dispatch(cmd, value) {
  window.dispatchEvent(new CustomEvent('sv:player-command', { detail: { cmd, value } }));
}

function onKeyDown(e) {
  if (isEditing()) return;
  const key = e.key;
  const prefs = loadPrefs();
  const seek = prefs.seekInterval ?? 5;
  const mod = e.ctrlKey || e.metaKey;

  if (mod) {
    if (key.toLowerCase() === 'o') {
      e.preventDefault();
      document.getElementById('openVideoBtn').click();
      return;
    }
    return;
  }

  switch (key) {
    case ' ': case 'k': case 'K': e.preventDefault(); dispatch('toggle'); break;
    case 'f': case 'F': e.preventDefault(); dispatch('fullscreen'); break;
    case 'Escape':
      closeAllDropdowns();
      if (document.fullscreenElement) document.exitFullscreen?.();
      break;
    case 'm': case 'M': e.preventDefault(); dispatch('mute'); break;
    case 'ArrowLeft': e.preventDefault(); dispatch('seekBack', seek); break;
    case 'ArrowRight': e.preventDefault(); dispatch('seekFwd', seek); break;
    case 'ArrowUp': e.preventDefault(); dispatch('volUp'); break;
    case 'ArrowDown': e.preventDefault(); dispatch('volDown'); break;
    case 'j': case 'J': e.preventDefault(); dispatch('seekBack', 10); break;
    case 'l': case 'L': e.preventDefault(); dispatch('seekFwd', 10); break;
    case 'n': case 'N': e.preventDefault(); dispatch('next'); break;
    case 'p': case 'P': e.preventDefault(); dispatch('prev'); break;
    case 'c': case 'C': e.preventDefault(); dispatch('subtitles'); break;
    case 's': case 'S': e.preventDefault(); dispatch('stop'); break;
    case '+': case '=': e.preventDefault(); dispatch('speedUp'); break;
    case '-': case '_': e.preventDefault(); dispatch('speedDown'); break;
    case '0': e.preventDefault(); dispatch('speedNormal'); break;
    case 'i': case 'I': e.preventDefault(); dispatch('info'); break;
    case 't': case 'T': e.preventDefault(); dispatch('theater'); break;
  }
}
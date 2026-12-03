import { $, toast } from './utils.js';
import { bindDropdown, renderMenu } from './dropdown.js';
import { getVideoEl } from './player.js';

const OPTIONS = [
  { label: 'Off', minutes: 0 },
  { label: '15 min', minutes: 15 },
  { label: '30 min', minutes: 30 },
  { label: '45 min', minutes: 45 },
  { label: '60 min', minutes: 60 },
  { label: 'End of video', minutes: -1 },
];

let timeoutId = null;
let endAt = 0;
let endOfVideo = false;
let tickId = null;
let btn, label, menu;

export function initSleepTimer() {
  btn = $('#sleepBtn');
  label = $('#sleepLabel');
  menu = $('#sleepDropdown');
  if (!btn || !menu) return;

  bindDropdown(btn, menu, render);

  // "End of video": pause just before the last frame, so auto-next does not start.
  getVideoEl().addEventListener('timeupdate', () => {
    if (!endOfVideo) return;
    const v = getVideoEl();
    if (v.duration && v.currentTime >= v.duration - 0.3) finish('Sleep timer: paused at end of video');
  });
  render();
}

function render() {
  const entries = OPTIONS.map(opt => ({
    label: opt.label,
    active:
      (opt.minutes === 0 && !isRunning()) ||
      (opt.minutes === -1 && endOfVideo) ||
      (opt.minutes > 0 && timeoutId !== null && activeMinutes === opt.minutes),
    onPick: () => set(opt),
  }));
  renderMenu(menu, entries);
}

let activeMinutes = 0;

function isRunning() {
  return timeoutId !== null || endOfVideo;
}

function set(opt) {
  stop();
  if (opt.minutes === 0) {
    toast('Sleep timer off', 'info');
    return;
  }
  if (opt.minutes === -1) {
    endOfVideo = true;
    toast('Playback will pause at the end of this video', 'success');
  } else {
    activeMinutes = opt.minutes;
    endAt = Date.now() + opt.minutes * 60000;
    timeoutId = setTimeout(() => finish(`Sleep timer: paused after ${opt.minutes} min`), opt.minutes * 60000);
    tickId = setInterval(updateLabel, 30000);
    toast(`Playback will pause in ${opt.minutes} min`, 'success');
  }
  updateLabel();
}

function finish(message) {
  const v = getVideoEl();
  v.pause();
  stop();
  toast(message, 'info');
}

function stop() {
  if (timeoutId !== null) clearTimeout(timeoutId);
  if (tickId !== null) clearInterval(tickId);
  timeoutId = null;
  tickId = null;
  endOfVideo = false;
  activeMinutes = 0;
  endAt = 0;
  updateLabel();
}

function updateLabel() {
  if (!label) return;
  if (endOfVideo) label.textContent = 'end';
  else if (timeoutId !== null) label.textContent = Math.max(1, Math.ceil((endAt - Date.now()) / 60000)) + 'm';
  else label.textContent = '';
  btn.classList.toggle('active', isRunning());
}

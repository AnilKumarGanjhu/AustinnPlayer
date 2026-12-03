import { toast } from './utils.js';

export async function captureScreenshot(videoEl) {
  try {
    if (!videoEl || !videoEl.videoWidth) { toast('No video frame', 'error'); return null; }
    const c = document.createElement('canvas');
    c.width = videoEl.videoWidth;
    c.height = videoEl.videoHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(videoEl, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    if (!blob) throw new Error('toBlob failed');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `streamvault-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return url;
  } catch (e) {
    toast('Screenshot failed: ' + e.message, 'error');
    return null;
  }
}
# StreamVault — Professional Video Player

A privacy-first, fully local **professional video player** built with HTML5, CSS3, and Vanilla JavaScript. Inspired by VLC & MX Player but with a modern UI.

## Quick Start

```bash
cd professional-video-player
python -m http.server 5500
# or: npx serve .

## One-click playback

- Click any video card once to open the player and start playback.
- If the file is already loaded in this session (you opened it or re-selected it), that single click starts playback immediately.
- After a page refresh, browsers do not keep local files. The first click on a card opens the file picker right away; select the same file and it plays. Future clicks in that session are one-click.
- If the browser blocks playback, use the visible Play button.

## Languages

- Click the **Language** button in the control bar to see the audio tracks and subtitle languages.
- **Audio** tracks can be switched when the browser supports it (Firefox and Safari). Chrome plays the default audio track only.
- **Subtitles**: load one SRT or VTT file per language with "Load subtitle file…". Each file appears as its own choice, and you can switch between them or turn them off.

## Playback tools

- **A-B loop** (control bar): first click sets point A, second click sets point B and the section repeats, third click turns the loop off.
- **Sleep timer** (control bar): pause after 15, 30, 45 or 60 minutes, or at the end of the current video.
- **Volume up to 200%**: drag the volume slider past the middle. Above 100% the sound is boosted with Web Audio.
- **Audio delay** (Audio Settings): delay the sound by 0 to 2 seconds for lip-sync. Sound can only be delayed, not moved earlier.

## Resume and system controls

- Videos resume from where you stopped. Turn this off in Settings with "Remember Position". A video that was watched to the end starts from the beginning next time.
- Lock-screen and notification controls (play, pause, next, previous, seek) work in browsers that support the Media Session API, such as Chrome and Edge on desktop and Android.

## Importing and re-opening files

- **Open Video** and **Import Folder** (Media Library) use the browser's file picker. In Chrome and Edge the app remembers each file, so after a page refresh a click on a video card plays it again. The browser may ask once to allow read access to the file.
- In Firefox and Safari the picker APIs are not available. Open files again after a refresh, and use the Import Folder button to add a whole folder.
- Fonts and icons are stored in the `vendor/` folder, so the player works offline.

## Tests

Automated browser tests (Playwright, Python) live in `tests/smoke_test.py`.

```bash
pip install playwright
python -m playwright install chromium
python -m http.server 5500          # in one terminal
python tests/smoke_test.py          # in another
```

The media tests need `ffmpeg` on your PATH to create a short test video. Without it they are skipped.

## Touch gestures (phones and tablets)

- **Swipe left or right** on the video to seek. The new time shows while you drag and is applied when you lift your finger.
- **Swipe up or down on the right half** to change the volume (0–200%).
- **Swipe up or down on the left half** to change the brightness. This is in-app dimming of the picture, not the phone's screen brightness.
- **Double-tap the left or right side** to go back or forward 10 seconds.

## Colors

- **Match colors to video** (Settings > Appearance): when a video starts, the accent color (buttons, progress bar, highlights) is taken from its thumbnail. Turn it off to keep your own accent color from the Accent setting.

## Folders

- The **Folders** page lists the folders your videos came from, with the number of videos in each. Click a folder to see its videos.
- Folders come from **Import Folder**, which keeps the sub-folder path (for example `Movies/Action`). Videos opened one at a time appear under "Opened files".
- **Remove from library** removes a folder's videos from the app only. Your files on disk are not deleted.
- The list is flat: each sub-folder appears with its full path. A nested tree view is not available yet.

## Install on Android (PWA)

- Open the site in Chrome on your phone, then choose **Install app** (or **Add to Home screen**). It opens full-screen like a normal app.
- After the first visit the app works offline. Your library and videos are kept on the phone.
- Updates: each deploy gets a new build ID. The app shows "A new version is ready" and updates after you close and reopen it.
- The deploy workflow stamps the build ID (`__BUILD_ID__`) into `sw.js` and `index.html`. Locally it stays as the literal placeholder, which is fine for development.

## Run locally

```bash
cd professional-video-player
python -m http.server 5500
```

Open `http://localhost:5500` in a modern browser.
"# AustinnPlayer" 
# AustinnPlayer

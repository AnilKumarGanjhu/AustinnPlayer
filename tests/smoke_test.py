"""
StreamVault smoke tests (Playwright, Python).

Setup (once):
    pip install playwright
    python -m playwright install chromium

Run:
    # terminal 1: serve the app
    python -m http.server 5500
    # terminal 2: run the tests
    python tests/smoke_test.py                 # uses http://127.0.0.1:5500/index.html
    python tests/smoke_test.py http://localhost:8000/index.html

Media tests need ffmpeg on PATH to create a small test video; they are skipped without it.
Exit code is 0 when everything passes, 1 otherwise.
"""
import os
import shutil
import subprocess
import sys
import tempfile
import time

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5500/index.html"
HAS_FFMPEG = shutil.which("ffmpeg") is not None
VIDEO = None
VTT_EN = "WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nHello\n"
VTT_HI = "WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nNamaste\n"


def make_video():
    global VIDEO
    if not HAS_FFMPEG:
        return
    VIDEO = os.path.join(tempfile.mkdtemp(), "smoke.webm")
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "lavfi", "-i", "testsrc=duration=20:size=320x180:rate=25",
        "-f", "lavfi", "-i", "sine=frequency=440:duration=20",
        "-c:v", "libvpx", "-b:v", "200k", "-c:a", "libopus", "-shortest", VIDEO,
    ], check=True)


class Page:
    """Opens a fresh app page and gives each test a clean IndexedDB."""

    def __init__(self, browser):
        self.ctx = browser.new_context(viewport={"width": 1280, "height": 720})
        self.page = self.ctx.new_page()
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.goto(URL)
        self.page.evaluate("indexedDB.deleteDatabase('streamvault')")
        self.page.reload()
        self.page.wait_for_timeout(500)

    def close(self):
        self.ctx.close()

    def video_state(self):
        return self.page.evaluate(
            "(() => { const v = document.getElementById('video');"
            " return {t: v.currentTime, paused: v.paused, muted: v.muted, dur: v.duration}; })()")

    def open_video(self):
        self.page.set_input_files("#fileInput", VIDEO)
        self.page.wait_for_function("document.getElementById('video').readyState >= 2", timeout=10000)
        self.page.wait_for_timeout(300)


def test_loads_without_errors_and_offline(browser):
    p = Page(browser)
    external = []
    p.page.route("**/*", lambda route: (external.append(route.request.url) or route.abort())
                 if not route.request.url.startswith(URL.split("/index")[0]) else route.continue_())
    p.page.reload()
    p.page.wait_for_timeout(800)
    assert not external, f"external requests: {external[:3]}"
    assert p.page.evaluate("document.fonts.check('900 16px \"Font Awesome 6 Free\"')"), "icon font not loaded"
    assert not p.errors, p.errors
    p.close()


def test_open_file_starts_playback(browser):
    if not VIDEO: return "skipped (no ffmpeg)"
    p = Page(browser)
    p.open_video()
    p.page.wait_for_timeout(1200)
    s = p.video_state()
    assert not s["paused"] and s["t"] > 0.5, s
    assert not p.errors, p.errors
    p.close()


def test_space_toggles_play(browser):
    if not VIDEO: return "skipped (no ffmpeg)"
    p = Page(browser)
    p.open_video()
    p.page.click("body", position={"x": 5, "y": 5})
    p.page.keyboard.press("Space")
    p.page.wait_for_timeout(200)
    assert p.video_state()["paused"] is True
    p.page.keyboard.press("Space")
    p.page.wait_for_timeout(200)
    assert p.video_state()["paused"] is False
    p.close()


def test_ab_loop_wraps(browser):
    if not VIDEO: return "skipped (no ffmpeg)"
    p = Page(browser)
    p.open_video()
    pg = p.page
    pg.evaluate("document.getElementById('video').pause(); document.getElementById('video').currentTime = 2")
    pg.wait_for_timeout(200)
    pg.click("#abBtn")                                   # set A
    pg.evaluate("document.getElementById('video').currentTime = 4")
    pg.wait_for_timeout(200)
    pg.click("#abBtn")                                   # set B
    pg.evaluate("document.getElementById('video').currentTime = 3.8; document.getElementById('video').play()")
    pg.wait_for_timeout(1200)
    t = p.video_state()["t"]
    assert 1.8 <= t <= 3.5, f"expected to wrap into the A-B section, got {t}"
    p.close()


def test_sleep_timer_end_of_video(browser):
    if not VIDEO: return "skipped (no ffmpeg)"
    p = Page(browser)
    p.open_video()
    pg = p.page
    pg.click("#sleepBtn")
    pg.click("#sleepDropdown .dd-item:has-text('End of video')")
    pg.evaluate("document.getElementById('video').currentTime = 19.5; document.getElementById('video').play()")
    pg.wait_for_timeout(1200)
    assert p.video_state()["paused"] is True
    p.close()


def test_mute_state_and_icon(browser):
    if not VIDEO: return "skipped (no ffmpeg)"
    p = Page(browser)
    p.open_video()
    p.page.click("#muteBtn")
    p.page.wait_for_timeout(100)
    assert p.video_state()["muted"] is True
    assert "fa-volume-xmark" in p.page.get_attribute("#muteBtn i", "class")
    p.page.click("#muteBtn")
    p.page.wait_for_timeout(100)
    assert p.video_state()["muted"] is False
    p.close()


def test_resume_after_card_click(browser):
    if not VIDEO: return "skipped (no ffmpeg)"
    p = Page(browser)
    p.open_video()
    pg = p.page
    pg.evaluate("document.getElementById('video').currentTime = 8; document.getElementById('video').play()")
    pg.wait_for_timeout(1500)
    pg.evaluate("document.getElementById('video').pause()")
    pg.wait_for_timeout(1500)                            # position is saved after a short debounce
    pg.click("[data-nav='home']")
    pg.wait_for_timeout(300)
    pg.click("#allVideosGrid .video-card")
    pg.wait_for_timeout(1000)
    t = p.video_state()["t"]
    assert t >= 7, f"expected to resume near 8s, got {t}"
    p.close()


def test_language_menu_switches_subtitles(browser):
    if not VIDEO: return "skipped (no ffmpeg)"
    p = Page(browser)
    p.open_video()
    pg = p.page
    pg.evaluate("""([en, hi]) => {
      const v = document.getElementById('video');
      for (const [name, txt] of [['English', en], ['Hindi', hi]]) {
        const t = document.createElement('track');
        t.kind = 'subtitles'; t.label = name; t.dataset.custom = '1';
        t.src = URL.createObjectURL(new Blob([txt], { type: 'text/vtt' }));
        v.appendChild(t);
      }
    }""", [VTT_EN, VTT_HI])
    pg.wait_for_timeout(300)
    pg.click("#langBtn")
    pg.click("#langDropdown .dd-item:has-text('Hindi')")
    modes = pg.evaluate("Array.from(document.getElementById('video').textTracks).map(t => [t.label, t.mode])")
    assert ["Hindi", "showing"] in modes and ["English", "hidden"] in modes, modes
    p.close()


def test_menus_close_on_escape_and_outside_click(browser):
    p = Page(browser)
    pg = p.page
    pg.click("[data-nav='player']")                      # speed button lives in the player view
    pg.wait_for_timeout(300)
    pg.click("#speedBtn")
    assert pg.evaluate("document.getElementById('speedDropdown').classList.contains('open')")
    pg.keyboard.press("Escape")
    assert not pg.evaluate("document.getElementById('speedDropdown').classList.contains('open')")
    pg.click("#speedBtn")
    pg.click("#appHeader", position={"x": 5, "y": 5})
    assert not pg.evaluate("document.getElementById('speedDropdown').classList.contains('open')")
    p.close()


def test_speed_menu_sets_rate(browser):
    if not VIDEO: return "skipped (no ffmpeg)"
    p = Page(browser)
    p.open_video()
    p.page.click("#speedBtn")
    p.page.click("#speedDropdown .dd-item:has-text('1.5x')")
    rate = p.page.evaluate("document.getElementById('video').playbackRate")
    assert abs(rate - 1.5) < 0.01, rate
    p.close()




def test_accent_follows_video_and_restores(browser):
    if not VIDEO: return "skipped (no ffmpeg)"
    p = Page(browser)
    pg = p.page
    acc = "getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()"
    default = pg.evaluate(acc)
    p.open_video()
    pg.wait_for_timeout(800)
    tinted = pg.evaluate(acc)
    assert tinted != default and tinted.startswith("#"), (default, tinted)
    pg.evaluate("document.querySelector('[data-nav=\"settings\"]').click()")
    pg.evaluate("(() => { const c = document.getElementById('settingDynamic'); c.checked = false; c.dispatchEvent(new Event('change')); })()")
    assert pg.evaluate(acc) == default, pg.evaluate(acc)
    p.close()



def test_folder_import_groups_by_folder(browser):
    if not VIDEO: return "skipped (no ffmpeg)"
    # Browsers need a real folder picker; here it is replaced by a private folder in the sandbox.
    ctx = browser.new_context(viewport={"width": 1280, "height": 720})
    ctx.add_init_script("window.showDirectoryPicker = async () => window.__dir;")
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(URL)
    pg.evaluate("indexedDB.deleteDatabase('streamvault')")
    pg.reload()
    pg.wait_for_timeout(500)
    data = list(open(VIDEO, "rb").read())
    pg.evaluate("""async (bytes) => {
      const root = await navigator.storage.getDirectory();
      const movies = await root.getDirectoryHandle('Movies', { create: true });
      const sub = await movies.getDirectoryHandle('sub', { create: true });
      const write = async (dir, name) => {
        const fh = await dir.getFileHandle(name, { create: true });
        const w = await fh.createWritable();
        await w.write(new Uint8Array(bytes));
        await w.close();
      };
      await write(movies, 'clip.webm');
      await write(sub, 'clip2.webm');
      window.__dir = movies;
    }""", data)
    pg.evaluate("document.querySelector('[data-nav=\"library\"]').click()")
    pg.wait_for_timeout(300)
    pg.click("#importFolderBtn")
    pg.wait_for_function("document.querySelectorAll('#libraryGrid .video-card').length === 2", timeout=20000)

    pg.evaluate("document.querySelector('[data-nav=\"folders\"]').click()")
    pg.wait_for_timeout(500)
    paths = pg.evaluate("Array.from(document.querySelectorAll('#folderGrid .folder-path')).map(e => e.textContent)")
    assert sorted(paths) == ["Movies", "Movies/sub"], paths

    pg.click("#folderGrid .folder-card:has-text('sub')")
    pg.wait_for_timeout(300)
    count = pg.evaluate("document.querySelectorAll('#folderVideosGrid .video-card').length")
    assert count == 1, count
    assert not errors, errors
    ctx.close()



def test_works_offline_after_first_visit(browser):
    ctx = browser.new_context(viewport={"width": 1280, "height": 720})
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(URL)
    pg.evaluate("indexedDB.deleteDatabase('streamvault')")
    pg.reload()
    pg.evaluate("navigator.serviceWorker.ready.then(() => true)")
    pg.wait_for_timeout(2000)                      # service worker installs and caches our files
    pg.reload()                                    # this load is controlled by the service worker
    pg.wait_for_timeout(800)
    ctx.set_offline(True)
    pg.reload()
    pg.wait_for_timeout(1000)
    assert pg.evaluate("document.querySelector('[data-nav=\"folders\"]') !== null"), "page did not load offline"
    assert pg.evaluate("document.fonts.check('900 16px \"Font Awesome 6 Free\"')"), "icon font missing offline"
    pg.evaluate("document.querySelector('[data-nav=\"folders\"]').click()")
    assert pg.evaluate("!document.getElementById('view-folders').hidden"), "scripts did not run offline"
    assert not errors, errors
    ctx.close()



def test_warns_when_file_has_no_decodable_audio(browser):
    if not HAS_FFMPEG: return "skipped (no ffmpeg)"
    silent = os.path.join(tempfile.mkdtemp(), "silent.webm")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i",
                    "testsrc=duration=5:size=320x180:rate=25", "-an", "-c:v", "libvpx",
                    "-b:v", "200k", silent], check=True)
    p = Page(browser)
    p.page.set_input_files("#fileInput", silent)
    p.page.wait_for_timeout(3500)
    text = p.page.locator("#toast-container").inner_text()
    assert "No sound could be decoded" in text, text
    p.close()



def test_volume_slider_can_boost_above_100(browser):
    if not VIDEO: return "skipped (no ffmpeg)"
    p = Page(browser)
    p.open_video()
    pg = p.page
    pg.evaluate("const s = document.getElementById('volumeSlider'); s.value = 1.5; s.dispatchEvent(new Event('input'))")
    pg.wait_for_timeout(200)
    value = float(pg.evaluate("document.getElementById('volumeSlider').value"))
    assert abs(value - 1.5) < 0.01, f"slider snapped back to {value}"
    p.close()


ANDROID_UA = ("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")


def test_android_touch_gestures(browser):
    if not VIDEO: return "skipped (no ffmpeg)"
    ctx = browser.new_context(viewport={"width": 412, "height": 860}, is_mobile=True,
                              has_touch=True, user_agent=ANDROID_UA)
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(URL)
    pg.evaluate("indexedDB.deleteDatabase('streamvault')")
    pg.reload()
    pg.wait_for_timeout(500)
    # The sidebar is off-canvas on phones, so navigate with a script click.
    pg.evaluate("document.querySelector('[data-nav=\"player\"]').click()")
    pg.set_input_files("#fileInput", VIDEO)
    pg.wait_for_function("document.getElementById('video').readyState >= 2", timeout=10000)
    pg.evaluate("document.getElementById('video').pause(); document.getElementById('video').currentTime = 2")
    pg.wait_for_timeout(200)

    cdp = ctx.new_cdp_session(pg)
    box = pg.locator("#videoFrame").bounding_box()
    cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2

    def touch(kind, x=None, y=None):
        pts = [] if kind == "touchEnd" else [{"x": x, "y": y}]
        cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": pts})

    def swipe(x0, y0, dx, dy, steps=8):
        touch("touchStart", x0, y0)
        for i in range(1, steps + 1):
            touch("touchMove", x0 + dx * i / steps, y0 + dy * i / steps)
            pg.wait_for_timeout(16)
        touch("touchEnd")

    def tap(x, y):
        touch("touchStart", x, y)
        pg.wait_for_timeout(40)
        touch("touchEnd")

    def t():
        return pg.evaluate("document.getElementById('video').currentTime")

    # horizontal swipe seeks forward
    before = t()
    swipe(cx, cy, 40, 0)
    pg.wait_for_timeout(200)
    assert t() >= before + 5, f"swipe seek did not move: {before} -> {t()}"

    # double tap on the right half jumps forward 10s
    pg.evaluate("document.getElementById('video').currentTime = 2")
    pg.wait_for_timeout(100)
    tap(cx + 80, cy)
    pg.wait_for_timeout(120)
    tap(cx + 80, cy)
    pg.wait_for_timeout(300)
    assert 10 <= t() <= 13, f"double tap should jump ~10s, got {t()}"

    # vertical swipe up on the right half raises volume above 100%
    pg.evaluate("document.getElementById('video').currentTime = 5")
    swipe(cx + 80, cy, 0, -120)
    pg.wait_for_timeout(200)
    level = float(pg.evaluate("document.getElementById('volumeSlider').value"))
    assert level > 1.05, f"volume gesture did not raise level: {level}"

    # vertical swipe down on the left half dims the picture
    swipe(cx - 80, cy, 0, 120)
    pg.wait_for_timeout(200)
    opacity = float(pg.evaluate("parseFloat(document.getElementById('dimLayer').style.opacity || '0')"))
    assert opacity > 0.05, f"brightness gesture did not dim: {opacity}"

    assert not errors, errors
    ctx.close()


TESTS = [v for k, v in list(globals().items()) if k.startswith("test_")]


def main():
    make_video()
    if not HAS_FFMPEG:
        print("note: ffmpeg not found, media tests will be skipped")
    failed = 0
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for fn in TESTS:
            name = fn.__name__.replace("test_", "")
            start = time.time()
            try:
                result = fn(browser)
                if isinstance(result, str):
                    print(f"SKIP  {name}  {result}")
                else:
                    print(f"PASS  {name}  ({time.time() - start:.1f}s)")
            except Exception as e:
                failed += 1
                print(f"FAIL  {name}  {str(e).splitlines()[0][:200]}")
        browser.close()
    print(f"\n{len(TESTS) - failed} passed, {failed} failed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()

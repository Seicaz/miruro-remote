"""Offline smoke test for the built UI, player bridge and TV controls.

Run after npm run build with Playwright, Chromium and ffmpeg installed.
All web requests are fulfilled with local fixtures.
"""
import os
from pathlib import Path
import subprocess
import tempfile
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from catalog import test_catalog
from captions import test_captions
from quality import test_quality
from vidstack import test_vidstack

base = Path(__file__).resolve().parents[1]
home = "https://www.miruro.cx/"
watch = home + "watch/sample/story?ep=2&audio=sub"
front = """<title>Miruro</title><a href="/watch/sample/story?ep=2&audio=sub">Sample</a>
           <input type="search" placeholder="Search Anime">"""
episode = """<title>Sample</title><h1>Evening Express</h1>
<strmcx-embed></strmcx-embed><script>
document.querySelector('strmcx-embed').attachShadow({mode:'open'}).innerHTML=
'<iframe allow="autoplay; fullscreen" src="https://strm.cx/embed" width="960" height="540"></iframe>';
</script>"""
player = """<body style="margin:0;background:black">
<video muted autoplay controls width="960" height="540" src="/sample.webm"></video></body>"""


def serve(route):
    url = urlsplit(route.request.url)
    if url.hostname == "strm.cx" and url.path == "/sample.webm":
        offset = int(route.request.headers.get("range", "bytes=0-").split("=")[1].split("-")[0])
        return route.fulfill(status=206, body=video[offset:], content_type="video/webm",
                             headers={"accept-ranges": "bytes",
                                      "content-range": f"bytes {offset}-{len(video)-1}/{len(video)}"})
    if url.hostname == "strm.cx":
        html = player
    elif url.path.startswith("/watch/"):
        html = episode
    else:
        html = front
    route.fulfill(body=html, content_type="text/html")


def screenshot(name):
    if os.environ.get("TV_SCREENSHOTS"):
        page.screenshot(path=os.path.join(os.environ["TV_SCREENSHOTS"], name + ".png"))


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    movie = Path(tmp, "fixture.webm")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "color=color=teal:size=320x180:rate=10",
                    "-t", "45", "-c:v", "libvpx", "-b:v", "50k", str(movie)], check=True)
    video = movie.read_bytes()
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--autoplay-policy=no-user-gesture-required"])
    page = browser.new_page(viewport={"width":1280, "height":720})
    page.goto((base / "dist/widget/index.html").as_uri())
    page.wait_for_selector("#retry")
    screenshot("boot")
    page.route("**/*", serve)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script(path=base / "dist/remote-test.js")
    page.set_default_timeout(6000)
    press = page.keyboard.press
    page.goto("https://example.org/")
    assert not page.locator("#mr-remote").count()
    page.goto(home)
    page.wait_for_selector("#miruro-tv-home")
    screenshot("home")
    press("ArrowRight")
    press("Enter")
    assert page.locator("input").evaluate("el=>el===document.activeElement")
    page.goto(home)
    press("Enter")
    assert page.locator("a").evaluate("el=>el===document.activeElement")
    press("Enter")

    def ready_player():
        # Replacing the initial frame navigation can delay the outer load
        # event. Wait for the actual cross-origin player and decoded media.
        page.wait_for_url(watch,wait_until="domcontentloaded")
        page.frame_locator('iframe').locator('video').wait_for()
        current=page.frame(url="https://strm.cx/embed")
        assert current, [f.url for f in page.frames]
        current.wait_for_function("document.querySelector('video').readyState>=3")
        return current

    frame = ready_player()
    # A real click gives an unrestrained player permission to navigate
    # the TV window, bypassing ordinary link and window.open listeners.
    frame.evaluate("""() => {
      document.addEventListener('click',()=>{
        try { top.location.href='https://ads.example/takeover' }
        catch(error) { window.denied=error.name }
      },{once:true,capture:true});
    }""")
    frame.click("body", position={"x": 4, "y": 4})
    assert frame.evaluate("window.denied==='SecurityError'") and page.url==watch
    frame.evaluate("document.querySelector('video').play()")
    press("Escape")
    page.get_by_text("Add to favorites",exact=True).click()
    press("Escape")
    page.get_by_text("Full-screen video",exact=True).click()
    page.wait_for_function("document.querySelector('strmcx-embed').shadowRoot.querySelector('iframe').getBoundingClientRect().width >= innerWidth-1")
    press("Enter")
    frame.wait_for_function("document.querySelector('video').paused")
    press("ArrowRight")
    frame.wait_for_function("document.querySelector('video').currentTime>=10")
    page.wait_for_function("JSON.parse(localStorage.getItem('miruroTV.continue.1'))?.[0]?.time>=10")
    press("Escape")
    page.get_by_text("Miruro TV home",exact=True).click()
    page.wait_for_url(home)
    page.get_by_text("Continue watching",exact=True).wait_for()
    page.get_by_text("Favorites",exact=True).wait_for()
    press("ArrowDown")
    screenshot("saved")
    press("Enter")
    frame = ready_player()
    frame.wait_for_function("document.querySelector('video').currentTime>=9.9")
    assert not errors, errors
    print("Passed navigation, search, favorite, embedded video, fullscreen, pause, seek, persistence, resume and origin checks.")
    test_catalog(browser)
    test_captions(browser, video)
    hd=Path(tmp, 'hd.webm')
    subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "color=color=teal:size=1920x1080:rate=2",
                    "-t", "4", "-c:v", "libvpx", "-deadline", "realtime", "-b:v", "140k", str(hd)],check=True)
    sd=Path(tmp, 'sd.webm')
    subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "color=color=teal:size=854x480:rate=5",
                    "-t", "12", "-c:v", "libvpx", "-deadline", "realtime", "-b:v", "60k", str(sd)],check=True)
    test_quality(browser, video, hd.read_bytes(), sd.read_bytes())
    test_vidstack(browser, sd.read_bytes(), hd.read_bytes())
    browser.close()

"""Offline, cue-level checks of native captions and the TV text fallback."""
import os
from pathlib import Path
from urllib.parse import urlsplit

watch = "https://www.miruro.cx/watch/sample/story?ep=2&audio=sub"
frame_src = "https://strm.cx/embed"
fixture = """<body style="margin:0;background:#10203a"><div class="plyr" style="width:100vw;height:100vh">
<video muted autoplay style="width:100%;height:100%;object-fit:contain" src="/sample.webm">
<track src="/data.vtt" kind="metadata" srclang="en" label="Metadata">
<track src="/signs.vtt" kind="subtitles" srclang="en" label="English Signs">
<track src="/english.vtt" kind="subtitles" srclang="en" label="English">
<track src="/other.vtt" kind="captions" srclang="es" label="Spanish">
</video></div></body>"""
overlay = '[data-miruro-tv-captions]'


def test_captions(browser, movie, adapter=None):
    source = adapter or Path(__file__).resolve().parents[1] / "dist/remote-test.js"
    for embedded in [True, False]:
        page = browser.new_page(viewport={"width":1280, "height":720})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(6000)
        page.add_init_script(path=source)

        def serve(route):
            url = urlsplit(route.request.url)
            if url.path == '/sample.webm':
                offset = int(route.request.headers.get("range", "bytes=0-").split("=")[1].split("-")[0])
                return route.fulfill(status=206, body=movie[offset:], content_type="video/webm",
                                     headers={"accept-ranges":"bytes", "content-range":f"bytes {offset}-{len(movie)-1}/{len(movie)}"})
            if url.path.endswith('.vtt'):
                sentence = "Hola" if url.path == '/other.vtt' else "Good evening"
                vtt = "WEBVTT\n\n00:00:00.000 --> 00:00:20.000\n<b>"+sentence+"</b>\n\n00:00:22.000 --> 00:00:44.000\nSecond line\n\n"
                return route.fulfill(body=vtt,content_type="text/vtt")
            if url.path == '/embed' or not embedded:
                body = fixture
            else:
                body = '<body><iframe allow="autoplay; fullscreen" width="840" height="472" src="'+frame_src+'"></iframe></body>'
            route.fulfill(body=body,content_type="text/html")

        page.route("**/*",serve)

        def load():
            page.goto(watch)
            view = page.frame(url=frame_src) if embedded else page.main_frame
            view.wait_for_function("document.querySelector('video')?.readyState>=2")
            view.evaluate("document.querySelector('video').pause()")
            return view

        def menu():
            page.keyboard.press('Escape')
            page.get_by_text('Subtitles',exact=True).wait_for()
            page.keyboard.press('ArrowDown')
            page.keyboard.press('Enter')
            page.get_by_text('Check again',exact=True).wait_for()

        view = load()
        view.wait_for_function("document.querySelector('video').textTracks[2].mode==='showing'")
        assert view.evaluate("Array.from(document.querySelector('video').textTracks,t=>t.mode)") == [
            'disabled','disabled','showing','disabled']
        menu()
        assert page.locator('#items').get_by_text('Metadata').count()==0
        page.get_by_text('TV text • English',exact=True).wait_for()
        if os.getenv('TV_SCREENSHOTS') and embedded:
            page.screenshot(path=os.path.join(os.getenv('TV_SCREENSHOTS'),'cc-menu.png'))
        page.keyboard.press('Enter')
        view.get_by_text('Good evening',exact=True).wait_for()
        assert view.locator(overlay).count()==1
        assert view.evaluate("document.querySelector('video').textTracks[2].mode")== 'hidden'
        page.keyboard.press('Escape')
        page.keyboard.press('Enter')
        page.wait_for_function("document.querySelector('iframe, .plyr').getBoundingClientRect().width>=innerWidth-1")
        view.get_by_text('Good evening',exact=True).wait_for()
        view.evaluate("document.querySelector('video').currentTime=24")
        view.get_by_text('Second line',exact=True).wait_for()
        if os.getenv('TV_SCREENSHOTS') and embedded:
            page.wait_for_timeout(3200)
            page.screenshot(path=os.path.join(os.getenv('TV_SCREENSHOTS'),'cc-full.png'))
        view.evaluate("document.querySelector('video').currentTime=5")
        menu()
        page.get_by_text('Spanish',exact=True).click()
        view.wait_for_function("document.querySelector('video').textTracks[3].mode==='showing'")
        assert view.locator(overlay).count()==0
        menu()
        page.get_by_text('TV text • Spanish',exact=True).click()
        view.get_by_text('Hola',exact=True).wait_for()
        view = load()
        view.get_by_text('Hola',exact=True).wait_for()
        menu()
        page.get_by_text('Subtitles off',exact=True).click()
        view.wait_for_function("Array.from(document.querySelector('video').textTracks).every(t=>t.mode==='disabled')")
        assert view.locator(overlay).count()==0
        view = load()
        menu()
        page.get_by_text('Subtitles off  ✓',exact=True).wait_for()
        assert view.evaluate("Array.from(document.querySelector('video').textTracks).every(t=>t.mode==='disabled')")
        page.keyboard.press('Escape')
        page.keyboard.press('Escape')
        # A player may provide its own toggle before it exposes any text tracks.
        view.evaluate("""() => {
          document.querySelectorAll('track').forEach(el=>el.remove());
          const button=document.createElement('button');
          button.dataset.plyr='captions';
          button.textContent='CC';
          button.onclick=()=>button.setAttribute('aria-pressed','true');
          document.querySelector('.plyr').append(button);
        }""")
        menu()
        page.get_by_text('Player CC button',exact=True).wait_for()
        page.keyboard.press('Enter')
        view.wait_for_function("document.querySelector('[data-plyr=captions]').getAttribute('aria-pressed')==='true'")
        page.get_by_text('Player CC button pressed',exact=True).wait_for()
        view.evaluate("document.querySelector('[data-plyr=captions]').remove()")
        menu()
        page.get_by_text('No subtitle tracks reported.',exact=False).wait_for()
        # A collapsed player menu may list languages without using textTracks.
        view.evaluate("""() => {
          const panel=document.createElement('div');
          panel.hidden=true;
          panel.innerHTML='<button data-plyr="language">English</button><button data-plyr="quality">1080p</button>';
          panel.firstChild.onclick=()=>panel.remove();
          document.querySelector('.plyr').append(panel);
        }""")
        page.get_by_text('Check again',exact=True).click()
        page.get_by_text('Player • English',exact=True).wait_for()
        assert page.get_by_text('Player • 1080p').count()==0
        page.keyboard.press('Enter')
        view.locator('[data-plyr=language]').wait_for(state="detached")
        page.get_by_text('Check again',exact=True).wait_for(state="hidden")
        menu()
        view.evaluate("""() => {
          const t=document.querySelector('video').addTextTrack('subtitles','English','en');
          t.mode='hidden';
          t.addCue(new VTTCue(0,10,'Live text'));
          t.addCue(new VTTCue(20,30,'Later line'));
          Object.defineProperty(t,'activeCues',{get:()=>null});
        }""")
        page.get_by_text('Check again',exact=True).click()
        page.get_by_text('TV text • English',exact=True).wait_for()
        page.keyboard.press('Enter')
        view.get_by_text('Live text',exact=True).wait_for()
        view.evaluate("document.querySelector('video').currentTime=14")
        view.get_by_text('Live text',exact=True).wait_for(state="hidden")
        view.evaluate("document.querySelector('video').currentTime=23")
        view.get_by_text('Later line',exact=True).wait_for()
        if not embedded:
            page.evaluate("history.pushState({}, '', '/info/sample')")
            view.locator(overlay).wait_for(state="detached")
        assert not errors,errors
        page.close()
        print('Passed WebVTT, TV text, seek, fullscreen, saved language, Off, CC toggle and late tracks for',
              'embedded' if embedded else 'direct')

"""Offline resolution changes using real low- and high-resolution video."""
import os
from pathlib import Path
from urllib.parse import urlsplit


WATCH = 'https://www.miruro.cx/watch/sample/story?ep=3&audio=sub'
FRAME = 'https://strm.cx/quality'
PLAYER = """<body style="margin:0"><div class="plyr">
<video width="960" height="540" src="/low.webm" muted autoplay loop>
<track kind="subtitles" srclang="en" label="English" src="/lines.vtt"></video>
<div id="choices" hidden></div>
</div><script>
const v=document.querySelector('video');
window.calls=[];
window.addChoices=()=>{
  const menu=document.querySelector('#choices');
  menu.innerHTML='<button data-plyr="language">2160p</button>'+
    '<button data-plyr="quality" value="0" aria-checked="true">Auto (2160p)</button>'+
    '<button data-plyr="quality" value="1080"><span>1080p<span>HD</span></span></button>'+
    '<button disabled data-plyr="quality" value="4320">8K</button>'+
    '<button data-plyr="quality" value="720">720p</button>';
  menu.onclick=e=>{
    const chosen=e.target.closest('button');
    calls.push(chosen.value);
    for(const b of menu.children)b.setAttribute('aria-checked',String(b===chosen));
    v.src=chosen.value==='1080'?'/hd.webm':'/low.webm';
    v.play();
  };
};
</script></body>"""

# Model a gear menu that mounts each submenu only while it is open.
GEAR = """() => {
    const gear=document.createElement('button');
    const panel=document.createElement('div');
    panel.className='settings-menu';
    gear.setAttribute('aria-label','Settings');
    gear.setAttribute('aria-expanded','false');
    v.parentElement.append(gear,panel);
    window.changes=[];
    window.gearClicks=0;
    window.upscaled=false;
    window.heightChoice=720;
    function row(label,action) {
        const item=document.createElement('button');
        item.innerHTML=label;
        item.onclick=action;
        panel.append(item);
        return item;
    }
    function summary(){return '<span>Anime4K Upscale</span><span>'+(upscaled?'On · WebGPU':'Off')+'</span>'}
    function showHome(){
        panel.replaceChildren();
        row(summary(),showAnime);
        row('Playback speed',()=>{throw Error('Wrong setting')});
        row('Quality<span>'+heightChoice+'p<sup>HD</sup></span>',showQuality);
    }
    function showAnime(){
        panel.replaceChildren();
        row(summary(),showHome);
        const toggle=row('Enable Anime4K Upscale',()=>{
            window.upscaled=!upscaled;
            changes.push(upscaled);
            showAnime();
        });
        toggle.setAttribute('role','switch');
        toggle.setAttribute('aria-checked',String(upscaled));
        row('Auto',()=>{throw Error('Do not change renderer')});
        row('WebGPU',()=>{throw Error('Do not change renderer')});
    }
    function showQuality(){
        panel.replaceChildren();
        row('Quality',showHome);
        for(const n of [720,1080,480]){
            row(n+'p',()=>{changes.push(n);window.heightChoice=n;showHome()})
              .setAttribute('aria-checked',String(n===heightChoice));
        }
    }
    gear.onclick=()=>{
        gearClicks++;
        if(gear.getAttribute('aria-expanded')==='false'){
            gear.setAttribute('aria-expanded','true');
            showHome();
        }else{
            panel.replaceChildren();
            gear.setAttribute('aria-expanded','false');
        }
    };
}"""


def test_quality(browser, low, high, adapter=None):
    source=adapter or Path(__file__).resolve().parents[1] / 'dist/remote-test.js'
    for embedded in [True, False]:
        page=browser.new_page(viewport={'width':1280,'height':720})
        page.set_default_timeout(8500)
        errors=[]
        page.on('pageerror',lambda error: errors.append(str(error)))
        page.add_init_script("""if (window===top) localStorage.setItem('miruroRemote.captions.v1',
                                  JSON.stringify({mode:'tv',lang:'en',label:'English'}));""")
        page.add_init_script(path=source)

        def serve(route):
            url=urlsplit(route.request.url)
            if url.path in ['/low.webm','/hd.webm']:
                video=high if url.path=='/hd.webm' else low
                start=int(route.request.headers.get('range','bytes=0-').split('=')[1].split('-')[0])
                return route.fulfill(status=206,body=video[start:],content_type='video/webm',
                                     headers={'accept-ranges':'bytes',
                                              'content-range':f'bytes {start}-{len(video)-1}/{len(video)}'})
            if url.path=='/lines.vtt':
                return route.fulfill(content_type='text/vtt',
                                     body="WEBVTT\n\n00:00:00.000 --> 00:00:44.000\nStill here\n\n")
            body=PLAYER if not embedded or url.hostname=='strm.cx' else (
                '<body><iframe src="'+FRAME+'" allow="autoplay; fullscreen" width="960" height="540"></iframe></body>')
            route.fulfill(content_type='text/html',body=body)

        def load():
            page.goto(WATCH,wait_until="domcontentloaded")
            if embedded:
                page.frame_locator('iframe').locator('video').wait_for()
            view=page.frame(url=FRAME) if embedded else page.main_frame
            view.wait_for_function('v.videoHeight===180 && !v.paused')
            return view

        def open_quality():
            page.keyboard.press('Escape')
            page.get_by_text('Video quality',exact=True).wait_for()
            page.keyboard.press('ArrowDown')
            page.keyboard.press('ArrowDown')
            page.keyboard.press('Enter')
            page.get_by_text('Check again',exact=True).wait_for()

        page.route('**/*',serve)
        view=load()
        view.get_by_text('Still here',exact=True).wait_for()
        # A click broker can try a blank window, a link targeting the TV
        # window, a form or a script redirect, even from the player frame.
        for context in ([page.main_frame,view] if embedded else [view]):
            assert context.evaluate("""() => {
                const a=document.createElement('a'), form=document.createElement('form');
                a.target=form.target='_top';
                a.href=form.action='https://ads.example/redirect';
                document.body.append(a,form);
                const click=new MouseEvent('click',{bubbles:true,cancelable:true});
                const send=new Event('submit',{bubbles:true,cancelable:true});
                a.dispatchEvent(click);
                form.dispatchEvent(send);
                a.remove();
                form.remove();
                const denied=open('about:blank')===null;
                if(window.navigation)location.replace('https://ads.example/redirect');
                return denied && click.defaultPrevented && send.defaultPrevented;
            }""")
        view.wait_for_function('v.currentTime>0.5')
        assert page.url==WATCH and view.url==(FRAME if embedded else WATCH)
        assert len(page.context.pages)==1
        view.evaluate('addChoices()')
        open_quality()
        page.get_by_text('Playing 180p • Highest offered 1080p',exact=False).wait_for()
        assert view.evaluate('calls')==[]
        page.keyboard.press('Enter')
        view.wait_for_function('v.videoHeight===1080 && !v.paused')
        view.get_by_text('Still here',exact=True).wait_for()
        page.get_by_text('Playing 1080p • Highest offered 1080p',exact=False).wait_for()
        page.get_by_text('Selected 1080p',exact=False).wait_for()
        if os.getenv('TV_SCREENSHOTS') and embedded:
            page.screenshot(path=os.path.join(os.getenv('TV_SCREENSHOTS'),'video-quality.png'))
        assert view.evaluate('calls')==['1080']
        page.keyboard.press('ArrowDown')
        page.keyboard.press('Enter')
        view.wait_for_function('v.videoHeight===180 && calls.length===2')
        assert view.evaluate('calls')==['1080','0']
        page.get_by_text('Selected Auto',exact=False).wait_for()
        view=load()
        view.evaluate('addChoices()')
        open_quality()
        page.get_by_text('Auto ✓',exact=True).wait_for()
        page.get_by_text('Selected Auto',exact=False).wait_for()
        assert view.evaluate('calls')==[]
        page.get_by_text('Highest available',exact=True).click()
        view.wait_for_function('v.videoHeight===1080 && !v.paused')
        assert view.evaluate('calls')==['1080']
        # The same episode can get a replacement player. Its own exposed
        # HLS instance may list resolutions in any order and repeat heights.
        view=load()
        view.evaluate("""() => {
          window.hls={media:document.createElement('video'),manualLevel:-1,
            levels:[{height:4320}],set loadLevel(i){throw Error('Unrelated video')}};
          v.hls={media:v,manualLevel:-1,levels:[{height:2160,bitrate:1000},{height:480},
                 {height:2160,bitrate:4000},{height:1080}],
                 set loadLevel(i){this.manualLevel=i; calls.push(i)}};
        }""")
        view.wait_for_function('v.hls.manualLevel===2')
        open_quality()
        page.get_by_text('Playing 180p • Highest offered 2160p',exact=False).wait_for()
        assert view.evaluate('calls')==[2]
        page.get_by_text('Auto',exact=True).click()
        view.wait_for_function('v.hls.manualLevel===-1')
        assert view.evaluate('calls')==[2,-1]
        view=load()
        open_quality()
        page.get_by_text('No quality selector detected.',exact=False).wait_for()
        page.get_by_text('Switch not detected',exact=False).wait_for()
        assert view.evaluate('calls')==[]
        page.get_by_text('Highest available',exact=True).click()
        view=load()
        view.evaluate(GEAR)
        # Cover a background poll, the settings page and a status refresh.
        view.wait_for_function('v.currentTime>2.5')
        open_quality()
        page.get_by_text('Check again',exact=True).click()
        page.get_by_text('No quality selector detected.',exact=False).wait_for()
        assert view.evaluate('[gearClicks,changes]')==[0,[]]
        page.get_by_text('Highest available ✓',exact=True).click()
        view.wait_for_function("heightChoice===1080 && !document.querySelector('.settings-menu button')")
        assert view.evaluate('changes')==[1080]
        page.locator('#mr-remote').get_by_text('Enable Anime4K Upscale',exact=True).click()
        view.wait_for_function("upscaled && !document.querySelector('.settings-menu button')")
        page.get_by_text('Anime4K • On · WebGPU',exact=False).wait_for()
        assert view.evaluate('changes')==[1080,True]
        page.get_by_text('Disable Anime4K Upscale',exact=True).click()
        view.wait_for_function("!upscaled && !document.querySelector('.settings-menu button')")
        page.get_by_text('Anime4K • Off',exact=False).wait_for()
        assert view.evaluate('changes')==[1080,True,False]
        # Existing player preferences survive checks and repeated enables.
        view=load()
        view.evaluate("""() => {
            const label=document.createElement('label');
            label.innerHTML='Enable Anime4K Upscale<input type="checkbox" checked>';
            label.querySelector('input').onchange=e=>calls.push(e.target.checked);
            v.parentElement.append(label);
        }""")
        open_quality()
        page.get_by_text('Anime4K • On',exact=False).wait_for()
        page.locator('#mr-remote').get_by_text('Enable Anime4K Upscale',exact=True).click()
        page.get_by_text('Check again',exact=True).click()
        page.get_by_text('Anime4K • On',exact=False).wait_for()
        assert view.evaluate('calls')==[]
        assert not errors, errors
        page.close()
        print('Passed quality selection, 180p to 1080p, captions, Auto, HLS, fixed source and Anime4K controls for',
              'embedded' if embedded else 'direct')

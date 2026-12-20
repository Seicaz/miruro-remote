"""Run the TV adapter against Vidstack's actual custom elements, entirely offline."""
from pathlib import Path
from urllib.parse import urlsplit
import subprocess


BASE = Path(__file__).resolve().parents[1]
URL = 'https://www.miruro.cx/watch/sample/story?ep=1&audio=sub'
FRAME = 'https://strm.cx/?embed=1'
HTML = """<!doctype html>
<link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/video.css">
<body style="margin:0">
<strmcx-player><media-player key-disabled muted autoplay playsinline loop style="width:850px;height:480px">
  <media-provider></media-provider>
  <media-video-layout></media-video-layout>
</media-player></strmcx-player>
<script type="module">
import '/player.js';
const p=window.player=document.querySelector('media-player');
window.opens=0;
window.changes=[];
window.hdPolls=0;
window.addEventListener('message',event=>{
    if(event.data?.type==='poll'&&p.querySelector('video')?.videoHeight===1080)hdPolls++;
});
window.variant='default';
window.up=variant==='on';
// An unrelated switch outside the player should never be used.
const decoy=document.createElement('button');
decoy.setAttribute('role','switch');
decoy.setAttribute('aria-label','Enable Anime4K Upscale');
decoy.setAttribute('aria-checked','false');
decoy.onclick=()=>{throw Error('Clicked outside the player')};
document.body.append(decoy);
p.src=[{src:'/sd.webm',type:'video/webm',width:854,height:480,bitrate:1840000},
       {src:'/hd.webm',type:'video/webm',width:1920,height:1080,bitrate:5290000}];
// The two site-specific switches are fixtures. The media player, menus,
// radio buttons, selection events and video decoding are real.
window.toggles=[];
function addUpscale(settings){
    const menu=document.createElement('media-menu');
    menu.className='strmcx-anime4k-menu vds-menu';
    menu.innerHTML='<media-menu-button class="vds-menu-item"><span class="vds-menu-item-label">Anime4K Upscale</span>'+
        '<span class="vds-menu-item-hint"></span></media-menu-button>'+
        '<media-menu-items class="vds-menu-items"><div class="vds-menu-item strmcx-anime4k-enable">'+
        '<span>Enable Anime4K Upscale</span><div class="vds-menu-checkbox" role="menuitemcheckbox" '+
        'aria-label="Enable Anime4K Upscale" tabindex="0"></div></div></media-menu-items>';
    const box=menu.querySelector('[role=menuitemcheckbox]');
    function paint(){
        box.setAttribute('aria-checked',String(window.up===true));
        menu.querySelector('.vds-menu-item-hint').textContent=window.up?'On · WebGL':'Off';
    }
    paint();
    if(variant==='disabled')box.setAttribute('aria-disabled','true');
    box.onclick=()=>{
        if(variant!=='rejected')window.up=!window.up;
        toggles.push(up);
        paint();
    };
    settings.prepend(menu);
}
new MutationObserver(records=>{
    for(const r of records){
        if(r.attributeName==='aria-expanded' && r.target.matches('media-menu-button[aria-label="Settings"][aria-expanded="true"]'))opens++;
    }
    const settings=document.querySelector('media-menu-items.vds-settings-menu-items');
    if(variant!=='missing'&&settings&&!settings.querySelector('.strmcx-anime4k-menu'))addUpscale(settings);
    const group=document.querySelector('media-quality-radio-group');
    if(!group || group.parentElement.querySelector('[data-strmcx-quality-fix]'))return;
    const item=document.createElement('div');
    item.setAttribute('data-strmcx-quality-fix','');
    item.className='vds-menu-item';
    item.innerHTML='<span>Always HD</span><div class="vds-menu-checkbox" role="menuitemcheckbox" aria-label="Always HD"></div>';
    const box=item.lastChild;
    box.setAttribute('aria-checked',String(window.hd===true));
    box.onclick=()=>{window.hd=!window.hd;changes.push(hd);box.setAttribute('aria-checked',String(hd))};
    group.before(item);
}).observe(document.body,{subtree:true,childList:true,attributeFilter:['aria-expanded']});
</script></body>"""


def test_vidstack(browser, sd, high):
    bundle = subprocess.check_output(
        [BASE/'node_modules/.bin/esbuild', '--bundle', '--format=esm'], cwd=BASE,
        input=b"import 'vidstack/player'; import 'vidstack/player/ui'; import 'vidstack/player/layouts/default';")
    css = BASE/'node_modules/vidstack/player/styles/default'

    variant = 'default'

    def serve(route):
        url = urlsplit(route.request.url)
        if url.hostname == 'www.miruro.cx':
            return route.fulfill(content_type='text/html', body=f'<iframe width="960" height="540" src="{FRAME}" allow="autoplay"></iframe>')
        if url.hostname != 'strm.cx':
            return route.abort()
        if url.path == '/':
            return route.fulfill(body=HTML.replace("window.variant='default'",f"window.variant='{variant}'"), content_type='text/html')
        if url.path == '/player.js':
            return route.fulfill(body=bundle, content_type='text/javascript')
        if url.path in ('/theme.css', '/video.css'):
            return route.fulfill(path=css/('theme.css' if url.path=='/theme.css' else 'layouts/video.css'))
        if url.path in ('/hd.webm', '/sd.webm'):
            movie = high if url.path=='/hd.webm' else sd
            start = int(route.request.headers.get('range','bytes=0-').split('=')[1].split('-')[0])
            return route.fulfill(status=206, body=movie[start:], content_type='video/webm',
                                 headers={'accept-ranges':'bytes',
                                          'content-range':f'bytes {start}-{len(movie)-1}/{len(movie)}'})
        return route.abort()

    page = browser.new_page(viewport={'width':1280, 'height':720})
    page.set_default_timeout(9000)
    page.route('**/*', serve)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(path=BASE/'dist/remote-test.js')

    def load(case='default'):
        nonlocal variant
        variant = case
        page.goto(URL)
        page.frame_locator('iframe').locator('video').wait_for()
        view = page.frame(url=FRAME)
        view.wait_for_function('window.player && player.qualities.length===2 && !player.paused')
        return view

    def menu():
        page.keyboard.press('Escape')
        page.get_by_text('Video quality',exact=True).click()
        return page.locator('#mr-remote')

    hd = 'player.querySelector("video").videoHeight===1080 && !player.qualities.auto'
    auto = 'player.querySelector("video").videoHeight===480 && player.qualities.auto'
    closed = 'player.querySelector(\'media-menu-button[aria-label="Settings"]\')?.getAttribute("aria-expanded")==="false"'
    view = load()
    view.wait_for_function(hd)
    view.wait_for_function('window.up===true')
    assert view.evaluate('[opens, changes, toggles]') == [0, [], [True]]
    assert page.url == URL and view.url == FRAME and len(page.context.pages) == 1
    ui = menu()
    ui.get_by_text('Playing 1080p • Highest offered 1080p • 5.29 Mbps', exact=False).wait_for()
    ui.get_by_text('Anime4K • On · WebGL',exact=False).wait_for()
    ui.get_by_text('Inspect player menu', exact=True).click()
    ui.get_by_text('Player menu • Auto / 1080p / 480p', exact=False).wait_for()
    assert view.evaluate('[opens, changes]') == [1, []]
    ui.get_by_role('button',name='Highest available').click()
    ui.get_by_text('Always HD • On',exact=False).wait_for()
    view.wait_for_function(closed)
    ui.get_by_role('button',name='Auto').click()
    view.wait_for_function(auto)
    ui.get_by_text('Always HD • Off',exact=False).wait_for()
    assert view.evaluate('changes') == [True, False]
    assert view.evaluate('toggles') == [True]
    for action, state in [('Enable','On'), ('Enable','On'), ('Disable','Off')]:
        previous = view.evaluate('opens')
        ui.get_by_role('button',name=action+' Anime4K Upscale').click()
        view.wait_for_function('opens>'+str(previous)+' && '+closed)
        ui.get_by_text('Anime4K • '+state,exact=False).wait_for()
    assert view.evaluate('toggles') == [True, False]
    ui.get_by_text('Auto-enable Anime4K • Off',exact=False).wait_for()

    # Simulate an installation without the public list on the element.
    # Vidstack must handle the remote press in the separate menu portal.
    view = load()
    view.wait_for_function(auto)
    view.wait_for_function('player.querySelector("video").currentTime>3')
    assert view.evaluate('[opens,toggles]') == [0, []]
    view.evaluate("""() => {
        window.list=player.qualities;
        Object.defineProperty(player,'qualities',{value:undefined});
    }""")
    ui = menu()
    ui.get_by_role('button',name='Highest available').click()
    view.wait_for_function(hd.replace('player.qualities','list'))
    ui.get_by_text('Playing 1080p • Highest offered 1080p',exact=False).wait_for()
    assert view.evaluate('[opens, changes]') == [1, [True]]
    assert view.evaluate(closed) and not errors, errors
    ui.get_by_role('button',name='Enable Anime4K Upscale').click()
    view.wait_for_function('window.up===true')
    ui.get_by_text('Auto-enable Anime4K • On',exact=False).wait_for()
    for case in ('missing','on','disabled','rejected'):
        view = load(case)
        view.wait_for_function(hd)
        # Give the normal playback polls time to run without opening settings.
        view.wait_for_function('hdPolls>=2')
        if case == 'rejected':
            view.wait_for_function('toggles.length===1')
            view.wait_for_function('hdPolls>=3')
        assert view.evaluate('[opens,changes,toggles]') == [0, [], [False] if case=='rejected' else []], case
        assert view.evaluate(hd) and page.url == URL and view.url == FRAME
    # A new episode can reuse the player and the same media element.
    view.evaluate("window.variant='default'")
    page.evaluate("history.pushState({}, '', '?ep=2&audio=sub')")
    view.wait_for_function('window.up===true')
    assert view.evaluate('[opens,changes,toggles]') == [0, [], [False,True]]
    assert not errors, errors
    page.close()
    print('Passed Vidstack automatic HD, Anime4K, missing/disabled switches, opt-out, inspection and menu selection.')

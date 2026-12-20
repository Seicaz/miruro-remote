// Miruro Remote 0.1.18 • Unofficial, client-side controls.
(() => {
  'use strict';
  const hosts = ['www.miruro.cx','miruro.cx'];
  const menuEvent='miruro-remote-open-menu';
  const backKey=e=>['Esc','Escape','GoBack','BrowserBack','Back'].includes(e.key)||e.keyCode===27||e.keyCode===10009;
  // The player can respond only to the two Miruro origins, in a direct child frame.
  const strm='https://strm.cx', channel='miruro-remote-014';
  const parents=hosts.map(h=>'https://'+h);
  // Install before the first player event, including in the embedded player.
  // Restrict document changes only. Media and caption requests still use CDNs.
  let blocked=0,enabled=true;
  const original=window.open;
  // A player with user activation can replace its parent window without
  // calling window.open. Contain just the known cross-origin video frame.
  const contained=new WeakSet();
  function containPlayer(box){
    if(!box.isConnected||box.tagName!=='IFRAME'||box.hasAttribute('srcdoc')||
        contained.has(box)||!box.src.startsWith(strm+'/'))return;
    contained.add(box);
    const denied=['allow-popups','allow-popups-to-escape-sandbox','allow-top-navigation',
      'allow-top-navigation-by-user-activation','allow-top-navigation-to-custom-protocols'];
    if(box.hasAttribute('sandbox')){
      if(!denied.some(token=>box.sandbox.contains(token)))return;
      box.sandbox.remove(...denied);
    }else{
      box.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation allow-pointer-lock');
    }
    // Sandbox flags apply at navigation start. Restart the pending frame
    // load once, immediately on insertion, without reloading the watch page.
    // Newer engines can coalesce assignments of an unchanged URL.
    const src=box.getAttribute('src');
    box.removeAttribute('src');
    box.setAttribute('src',src);
  }
  function watchPlayers(){
    const observed=new WeakSet();
    const observer=new MutationObserver(records=>{
      for(const record of records){
        if(record.type==='attributes'){
          if(record.target.tagName==='IFRAME')containPlayer(record.target);
          continue;
        }
        for(const node of record.addedNodes){
          if(node.nodeType!==1)continue;
          check(node);
          if(node.childElementCount&&location.pathname.startsWith('/watch/'))
            node.querySelectorAll('iframe,strmcx-embed').forEach(check);
        }
      }
    });
    function check(el){
      if(el.tagName==='IFRAME')containPlayer(el);
      else if(el.tagName==='STRMCX-EMBED'&&el.shadowRoot)observe(el.shadowRoot);
    }
    function observe(scope){
      if(observed.has(scope))return;
      observed.add(scope);
      observer.observe(scope,{childList:true,subtree:true,attributeFilter:['src']});
      scope.querySelectorAll('iframe,strmcx-embed').forEach(check);
    }
    observe(document);
    window.customElements?.whenDefined('strmcx-embed').then(()=>
      document.querySelectorAll('strmcx-embed').forEach(check));
  }
  function guard(...args){
    if(!enabled)return original.apply(this,args);
    blocked++;
    return null;
  }
  function protectWindow(player){
    const allowed=raw=>{
      try{
        const u=new URL(raw,location.href);
        return u.protocol==='https:'&&!u.username&&!u.password&&
          (player?u.origin===strm:parents.includes(u.origin));
      }catch{return false}
    };
    function cancel(e){
      e.preventDefault();
      e.stopImmediatePropagation();
      blocked++;
    }
    function link(e){
      if(!enabled)return;
      const a=e.composedPath().find(n=>n.tagName==='A'&&n.hasAttribute('href'));
      if(!a)return;
      if(!allowed(a.href)||a.hasAttribute('download')||e.type==='auxclick'||
          (player&&a.target&&a.target!=='_self'))return cancel(e);
      if(a.target&&a.target!=='_self')a.target='_self';
    }
    try{window.open=guard}catch{/* Some hosts lock the method. */}
    window.addEventListener('click',link,true);
    window.addEventListener('auxclick',link,true);
    window.addEventListener('submit',e=>{
      if(!enabled)return;
      const button=e.submitter,form=e.target;
      const target=button?.formTarget||form.target;
      const url=button?.hasAttribute('formaction')?button.formAction:form.action;
      if((target&&target!=='_self')||!allowed(url))cancel(e);
    },true);
    // On supporting engines also catch script-driven location changes.
    window.navigation?.addEventListener('navigate',e=>{
      if(enabled&&e.cancelable&&!allowed(e.destination.url))cancel(e);
    });
  }
  const playerKeys={Enter:'toggle',' ':'toggle',ArrowLeft:'back10',ArrowRight:'next10',ArrowUp:'time',ArrowDown:'leave',
    MediaPlayPause:'toggle',MediaPlay:'play',MediaPause:'pause',MediaStop:'stop',MediaFastForward:'next10',MediaRewind:'back10'};
  const tvKeys={13:'toggle',32:'toggle',37:'back10',38:'time',39:'next10',40:'leave',415:'play',19:'pause',10252:'toggle',413:'stop',417:'next10',412:'back10'};
  // Sample decoder counters only while the user is looking at Playback check.
  const waits=new WeakMap();
  function trackWaits(){
    document.addEventListener('waiting',e=>{
      const v=e.target;
      if(v?.tagName==='VIDEO'&&!v.paused&&!v.seeking&&v.played.length)
        waits.set(v,(waits.get(v)||0)+1);
    },true);
    document.addEventListener('emptied',e=>waits.delete(e.target),true);
  }
  function quality(v){
    let q;
    try{q=v.getVideoPlaybackQuality?.()}catch{}
    return {dropped:q?.droppedVideoFrames,total:q?.totalVideoFrames,waits:waits.get(v)||0};
  }
  // Resolution selection stays inside the active player. A decoded height
  // is independent of the menu setting while older segments are buffered.
  const resolutionState=new WeakMap();
  const validHeight=n=>Number.isInteger(n)&&n>=100&&n<=8640;
  function resolutionLabel(label){
    const s=String(label??'').trim();
    if(/^(?:auto(?:matic)?\b|adaptive\b|0$)/i.test(s))return 0;
    const match=s.match(/\d{3,5}\s*[×x]\s*(\d{3,4})\b/i)||
      s.match(/(?:^|\D)(\d{3,4})\s*p/i)||s.match(/^(\d{3,4})$/);
    if(match&&validHeight(+match[1]))return +match[1];
    if(/^4k\b|^uhd\b/i.test(s))return 2160;
    if(/^8k\b/i.test(s))return 4320;
    return -1;
  }
  const settingsScope=v=>v.closest('.plyr,.video-js,.jwplayer,.artplayer-app,[data-media-player],media-player,.shaka-video-container,.vds-player')||
    (location.origin===strm?v.getRootNode():v.parentElement);
  const canPress=el=>el&&!el.disabled&&!el.closest('a[href],form,[inert],[aria-disabled="true"]')&&typeof el.click==='function';
  const settingsLabel=el=>(el.textContent.trim()||el.getAttribute('aria-label')||el.title||'').replace(/\s+/g,' ').trim();
  // strm.cx uses Vidstack. Its live list belongs to the media-player that
  // owns this video. Auto can be on with a rendition already selected.
  function vidstackOptions(v){
    try{
      const player=v.closest('media-player');
      if(!player||player.querySelector('video')!==v)return;
      const list=player.qualities;
      if(!list||list.readonly||typeof list.auto!=='boolean'||typeof list.toArray!=='function')return;
      const choices=list.toArray().filter(q=>validHeight(q.height)).map(q=>({
        height:q.height,bitrate:q.bitrate,selected:!list.auto&&q.selected,
        choose:()=>{q.selected=true}
      }));
      if(!choices.length)return;
      if(typeof list.autoSelect==='function')
        choices.push({height:0,selected:list.auto,choose:()=>list.autoSelect()});
      return choices;
    }catch{/* A custom element can still be initializing. */}
  }
  // Vidstack menu triggers and radios listen for a press, not a click.
  // Prefer the public menu methods. Keep fallback presses on that one
  // control, without a keyboard event that could reach the TV shortcuts.
  function pressSetting(el,open=true){
    if(!el?.isConnected||!canPress(el))return;
    if(el.matches('media-menu-button,media-radio')){
      if(el.matches('media-menu-button')){
        if((el.getAttribute('aria-expanded')==='true')===open)return;
        const menu=el.closest('media-menu'),method=open?'open':'close';
        if(typeof menu?.[method]==='function'){menu[method]();return}
      }
      el.dispatchEvent(new PointerEvent('pointerup',{button:0,cancelable:true}));
    }else el.click();
  }
  // A quality row may have separate spans for the label, HD badge and
  // bitrate. textContent can concatenate them into "1080pHD5.29 Mbps".
  function qualityRow(el,strict){
    const label=settingsLabel(el);
    const rate=label.match(/(\d+(?:[.,]\d+)?)\s*([mk])(?:bps|bit\/s)\s*$/i);
    const name=(rate?label.slice(0,rate.index):label).replace(/^[✓✔•\s]+|[✓✔•\s]+$/g,'');
    if(strict&&!/^(?:auto(?:matic)?(?:\s*\(?\d{3,4}p\)?)?|\d{3,4}\s*p(?:60)?|[48]K)(?:\s*(?:HD|UHD|SD|FHD))?$/i.test(name))return;
    let height=resolutionLabel(name);
    if(!strict&&height<0)height=resolutionLabel(el.value);
    if(height<0)return;
    const selected=el.matches('[aria-checked="true"],[aria-selected="true"],[data-checked]:not([data-checked="false"]),[data-state="checked"],.vjs-selected,.jw-settings-item-active,.art-current')||
      /[✓✔]/.test(label)||!!el.querySelector('.lucide-check,[data-icon="check"],[aria-label="Selected" i]');
    const bitrate=rate?Number(rate[1].replace(',','.'))*(rate[2].toLowerCase()==='m'?1e6:1e3):0;
    return {height,bitrate,selected,manual:true,choose:()=>pressSetting(el)};
  }
  const controlRow='button,[role="menuitemradio"],[role="radio"],[role="menuitem"],[role="option"],[role="button"]';
  const menuItems=controlRow+',li,div,span,label';
  // Prefer the actual button over its wrapper or a nested status badge.
  const rowCandidate=el=>!el.querySelector(controlRow)&&(el.matches(controlRow)||!el.parentElement?.closest(controlRow));
  const available=el=>canPress(el)&&!el.closest('[hidden],[aria-hidden="true"]')&&
    el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
  function findGear(scope){
    const settings=/^(?:(?:video|player|open|toggle) )?settings(?:\s*\(s\))?$/i;
    for(const el of scope.querySelectorAll('button,[role="button"],[data-plyr="settings"],[title],[aria-label],[data-tooltip],[data-title],[data-tooltip-content],.art-control-setting')){
      if(!canPress(el)||el.closest('[hidden]')||!el.getClientRects().length||
         el.getAttribute('aria-expanded')==='true'||el.getAttribute('data-state')==='open'||el.querySelector('video,button'))continue;
      if(el.matches('[data-plyr="settings"],.vds-settings-button,.vjs-setting-button,.art-control-setting')||
         el.querySelector('svg.lucide-settings,svg[data-icon="gear"],svg[data-icon="settings"],use[href="#plyr-settings"]')||
         [el.title,el.getAttribute('aria-label'),el.getAttribute('data-tooltip'),el.getAttribute('data-title'),
          el.getAttribute('data-tooltip-content'),el.textContent].some(t=>settings.test(t?.trim()||'')))return el;
    }
  }
  const qualitySummary=/^quality\s*(?:auto(?:matic)?\s*)?(?:\(?\d{3,4}p(?:\s*(?:SD|HD|FHD|UHD))?\)?)?$/i;
  function findQuality(scope){
    const trigger=scope.querySelector('.vds-quality-menu > media-menu-button');
    if(trigger&&available(trigger))return trigger;
    return Array.from(scope.querySelectorAll(menuItems)).find(el=>
      qualitySummary.test(settingsLabel(el))&&
      available(el)&&rowCandidate(el)&&!el.querySelector('video'));
  }
  function hdControl(scope){
    for(const label of scope.querySelectorAll(menuItems+',[role="switch"],[role="menuitemcheckbox"],input[type="checkbox"]')){
      if(!/^always\s*hd$/i.test(settingsLabel(label))||!available(label))continue;
      let row=label;
      // The label and the actual toggle may be siblings. Never operate a
      // switch belonging to a different setting or infer state from color.
      while(row&&scope.contains(row)&&/^always\s*hd$/i.test(settingsLabel(row))){
        const sw=row.control||row.querySelector(switchSelector)||row.closest(switchSelector);
        if(sw&&scope.contains(sw)&&canPress(sw)&&!sw.querySelector('video')&&switchState(sw)!=null)
          return {label,el:sw,on:switchState(sw)};
        row=row.parentElement;
      }
      return {label,el:null,on:null};
    }
  }
  function qualityPanel(scope,opened=false){
    // A portal can contain other radio groups (speed, captions, renderer).
    for(const group of scope.querySelectorAll('media-quality-radio-group')){
      const options=Array.from(group.querySelectorAll('media-radio')).filter(available)
        .map(el=>qualityRow(el,true)).filter(Boolean);
      if(options.some(c=>c.height>0))
        return {options,hd:hdControl(group.closest('media-menu-items')||scope)};
    }
    const hd=hdControl(scope);
    if(!hd&&!opened)return;
    const rows=[];
    for(const el of scope.querySelectorAll(menuItems)){
      if(el.closest('a,form,[data-plyr="language"],[data-plyr="speed"]'))continue;
      const choice=qualityRow(el,true);
      if(!choice||!available(el)||!rowCandidate(el)||rows.some(r=>r.el.contains(el)))continue;
      // Ignore the current height inside the back button. A list whose
      // first child is the Quality heading can also start with that word.
      if(!el.matches(controlRow)&&el.parentElement&&qualitySummary.test(settingsLabel(el.parentElement)))continue;
      rows.push({el,choice});
    }
    // An isolated "1080p" in the home row is the current setting. Only
    // accept an actual list, scoped to the player and its quality panel.
    const first=rows.find(r=>r.choice.bitrate)||rows.find(r=>r.choice.height>0);
    if(!first)return;
    let panel=first.el.parentElement;
    while(panel&&scope.contains(panel)){
      const group=rows.filter(r=>panel.contains(r.el));
      if(hd?panel.contains(hd.label):new Set(group.map(r=>r.choice.height)).size>1){
        const options=group.map(r=>r.choice);
        if(!options.some(c=>c.height>0))return;
        return {options,hd};
      }
      panel=panel.parentElement;
    }
  }
  function qualityOptions(v){
    const scope=settingsScope(v);
    // Some menus are not mounted until the settings gear is opened.
    // Use an exposed player only when it owns this exact video element.
    const plyr=v.plyr;
    if(plyr?.media===v&&Array.isArray(plyr.options?.quality)&&'quality' in plyr){
      const options=plyr.options.quality.filter(n=>n===0||validHeight(n));
      if(options.some(n=>n>0))
        return options.map(height=>({height,selected:plyr.quality===height,choose:()=>{plyr.quality=height}}));
    }
    const hls=[v.hls,v.ownerDocument.defaultView?.hls].find(h=>h?.media===v&&
      Array.isArray(h.levels)&&'loadLevel' in h&&'manualLevel' in h);
    if(hls){
      const levels=hls.levels.map((level,index)=>({height:level.height,bitrate:level.bitrate,
        selected:hls.manualLevel===index,choose:()=>{hls.loadLevel=index}})).filter(c=>validHeight(c.height));
      if(levels.length){
        levels.push({height:0,selected:hls.manualLevel===-1,choose:()=>{hls.loadLevel=-1}});
        return levels;
      }
    }
    const choices=[];
    if(scope){
      // Include collapsed quality panels, never general page buttons or
      // sibling language, server and playback-speed menus.
      const selector='button[data-plyr="quality"],.vjs-quality-selector .vjs-menu-item,'+
        '.vjs-quality-menu-button .vjs-menu-item,.jw-settings-submenu-quality .jw-settings-content-item,'+
        '.art-control-quality .art-selector-item,.shaka-resolutions button,'+
        'media-quality-radio-group [role="radio"],.vds-quality-radio-group [role="radio"],'+
        '[aria-label="Quality" i] [role="menuitemradio"],[data-quality-menu] [role="menuitemradio"]';
      for(const el of scope.querySelectorAll(selector)){
        if(!canPress(el))continue;
        const choice=qualityRow(el,false);
        if(choice)choices.push(choice);
      }
    }
    return choices;
  }
  const animeName=/^anime\s*4k\s*upscale(?:r)?\s*(?:(on|off)\s*(?:[·•-]?\s*(WebGPU|WebGL2?|Auto))?)?$/i;
  const animeEnable=/^(?:enable\s+)?anime\s*4k\s*upscale(?:r)?$/i;
  const switchSelector='input[type="checkbox"],[role="switch"],[role="menuitemcheckbox"],[aria-checked],[aria-pressed],[data-state],[data-checked],[data-enabled]';
  function switchState(el){
    if(!el)return null;
    if(el.matches('input[type="checkbox"]'))return el.checked;
    for(const attr of ['aria-checked','aria-pressed','data-checked','data-state','data-enabled']){
      const value=el.getAttribute(attr);
      if(/^(true|on|checked)$/i.test(value))return true;
      if(/^(false|off|unchecked)$/i.test(value))return false;
    }
    return null;
  }
  function animeControls(scope){
    let toggle=null,entry=null,on=null,engine='';
    // The home row is a submenu, not the actual enable switch.
    const rows=scope.querySelectorAll('button,label,[role="button"],[role="menuitem"],[role="switch"],[role="menuitemcheckbox"],[class*="setting" i],input[type="checkbox"],span');
    for(const row of rows){
      const text=settingsLabel(row);
      if(!/^(?:enable\s+)?anime\s*4k\s*upscale/i.test(text))continue;
      const match=text.match(animeName);
      if(match&&match[1]){
        on=match[1].toLowerCase()==='on';
        engine=match[2]||'';
      }
      if(animeEnable.test(text)){
        const group=row.matches('span')?row.parentElement:row;
        const sw=row.control||group?.querySelector(switchSelector)||row.closest(switchSelector);
        if(sw&&scope.contains(sw)&&!sw.querySelector('video'))toggle=sw;
        else if(/^enable/i.test(text)&&!toggle)
          toggle=row.closest('button,label,[role="button"]')||group?.querySelector('button,[class*="toggle" i],[class*="switch" i]');
      }
      if(match&&!entry)entry=row.closest('button,[role="button"],[role="menuitem"]')||
        (row.matches('span')?row.parentElement:row);
    }
    if(toggle)on=switchState(toggle)??on;
    return {toggle,entry,on,engine};
  }
  // The strm.cx switch stays mounted in Vidstack's separate settings
  // panel. Never search the page for a gear or open one during playback.
  const upscaleAttempts=new WeakMap();
  let episodeId=0;
  function syncUpscale(v,s,automatic){
    const player=settingsScope(v);
    if(!player?.matches?.('media-player,[data-media-player],.vds-player,.plyr,.video-js,.jwplayer,.artplayer-app,.shaka-video-container')||
       player.querySelector('video')!==v)return;
    const gear=player.querySelector('media-menu-button[aria-label="Settings" i]');
    const portal=gear?.closest('media-menu')?.contentElement;
    const scope=portal?.isConnected?portal:player;
    const switches=scope.querySelectorAll(':is([aria-label="Enable Anime4K Upscale" i],[aria-label="Anime4K Upscale" i]):is([role="menuitemcheckbox"],[role="switch"],input[type="checkbox"])');
    if(switches.length!==1)return;
    const box=switches[0],on=switchState(box);
    if(on==null||!box.isConnected||box.closest('a,form,[contenteditable=true]'))return;
    // Changing resolution can replace currentSrc. Wait for that change
    // and never retry a rejected effect on the same video and episode.
    if(automatic&&v.currentSrc&&!v.paused&&!v.seeking&&v.readyState>=2&&v.played.length&&
       !v.ownerDocument.hidden&&v.currentTime>=1&&upscaleAttempts.get(v)!==episodeId&&
       (!s.tries||performance.now()-s.last>=1200)&&
       (!gear||gear.getAttribute('aria-expanded')==='false'&&canPress(gear))&&canPress(box)&&
       !box.closest('[disabled],[data-disabled]:not([data-disabled="false"])')){
      upscaleAttempts.set(v,episodeId);
      if(!on)box.click();
    }
    if(!box.isConnected)return;
    const engine=box.closest('.strmcx-anime4k-menu')?.querySelector('.vds-menu-item-hint')?.textContent.trim().match(/\b(WebGPU|WebGL2?)\b/i);
    s.info.up=s.up=switchState(box)===true?'On'+(engine?' · '+engine[1]:''):'Off';
  }
  // Only an explicit menu command may click settings. Wait for delayed
  // player panels on the TV without pressing the gear more than once.
  const settleMenu=()=>new Promise(resolve=>setTimeout(resolve,120));
  async function waitMenu(live,read){
    for(let i=0;i<18&&live();i++){
      const item=read();
      if(item)return item;
      await settleMenu();
    }
  }
  async function chooseFromPanel(v,s,scope,live,panel){
    const highest=s.mode==='highest';
    if(!highest&&!panel.options.some(c=>c.height===0)){
      selectResolution(v,s,panel.options,'manual');return;
    }
    if(panel.hd){
      const {el,on}=panel.hd;
      s.hd=on==null?'State unknown':on?'On':'Off';
      if(el&&on!==highest){
        el.click();
        s.hd=highest?'On requested':'Off requested';
        // The switch may rebuild the entire submenu, select HD itself,
        // or close the menu. Never press stale rows or flip it twice.
        await settleMenu();
        if(!live())return;
        const refreshed=await waitMenu(live,()=>{
          const current=qualityPanel(scope);
          if(current?.hd?.on===highest)return current;
        });
        if(!live())return;
        if(refreshed)s.hd=highest?'On':'Off';
        panel=refreshed||qualityPanel(scope);
        if(!panel){s.info.hd=s.hd;s.info.issue='closed';return}
      }
    }
    selectResolution(v,s,panel.options,'manual');
  }
  async function inspectSettings(v,s,action){
    const upscale=action==='enable'||action==='disable',want=action==='enable';
    // Vidstack moves the active settings menu out of the video wrapper.
    // Resolve only this gear's portal, including when playing inline.
    const player=v.closest('media-player');
    let scope=player||(location.origin===strm?v.getRootNode():settingsScope(v));
    if(!scope||s.busy||!v.readyState)return;
    const live=()=>v.isConnected&&resolutionState.get(v)===s&&!v.ownerDocument.hidden;
    const usableToggle=el=>canPress(el)&&(!player||available(el));
    let gear=null,opened=false,submenu=null,backedOut=false;
    s.busy=true;
    s.info.checking=true;
    if(action==='inspect')s.info.menu=s.menu='';
    delete s.info.issue;
    try{
      const read=()=>{
        if(gear?.matches('media-menu-button')){
          if(gear.getAttribute('aria-expanded')!=='true')return;
          const id=gear.getAttribute('aria-controls');
          const portal=gear.closest('media-menu')?.contentElement||
            (id&&gear.getRootNode().getElementById(id));
          if(!portal?.matches?.('media-menu-items')||portal.getAttribute('aria-hidden')==='true')return;
          scope=portal;
          // Closing only the gear can leave a previous submenu expanded.
          // Return to its parent once so the requested row is accessible.
          const active=scope.querySelector('media-menu-button[data-submenu][aria-expanded="true"]');
          const wanted=upscale?'.strmcx-anime4k-menu':'.vds-quality-menu';
          if(active&&!active.closest(wanted)&&!backedOut){
            backedOut=true;
            pressSetting(active,false);
            return;
          }
        }
        if(upscale){
          const c=animeControls(scope);
          return usableToggle(c.toggle)||available(c.entry)?c:null;
        }
        const panel=qualityPanel(scope);
        if(panel)return {panel};
        const row=findQuality(scope);
        if(row)return {row};
      };
      gear=player?.querySelector('media-menu-button[aria-label="Settings" i]');
      let menu=read();
      if(!menu){
        gear=gear||findGear(scope);
        if(!canPress(gear)){s.info.issue='gear';return}
        if(gear.getAttribute('aria-expanded')!=='true'){
          pressSetting(gear);opened=true;
        }
        menu=await waitMenu(live,read);
        if(!live())return;
        if(!menu&&gear.getAttribute('aria-expanded')==='false'){s.info.issue='shut';return}
      }
      if(!upscale){
        if(!menu){s.info.issue='quality';return}
        const anime=animeControls(scope);
        if(anime.on!=null)s.info.up=s.up=anime.on?'On'+(anime.engine?' · '+anime.engine:''):'Off';
        let panel=menu.panel;
        if(!panel){
          submenu=menu.row;
          pressSetting(submenu);
          panel=await waitMenu(live,()=>qualityPanel(scope,true));
        }
        if(!live())return;
        if(!panel){s.info.issue='rows';return}
        // Allow the player to finish mounting the list before ranking it.
        await settleMenu();
        if(!live())return;
        panel=qualityPanel(scope,true);
        if(!panel){s.info.issue='changed';return}
        if(action==='inspect'){
          s.info.menu=s.menu=panel.options.map(c=>c.height?c.height+'p':'Auto').join(' / ');
          if(panel.hd)s.info.hd=s.hd=panel.hd.on==null?'State unknown':panel.hd.on?'On':'Off';
          if(!s.info.top)selectResolution(v,s,panel.options,'inspect');
          return;
        }
        await chooseFromPanel(v,s,scope,live,panel);
        return;
      }
      let controls=menu||animeControls(scope);
      if(!usableToggle(controls.toggle)&&controls.on!==want&&available(controls.entry)){
        submenu=controls.entry;
        pressSetting(submenu);
        const sub=await waitMenu(live,()=>{
          const current=animeControls(scope);
          if(usableToggle(current.toggle))return current;
        });
        if(!live())return;
        if(sub)controls={...sub,on:sub.on??controls.on,engine:sub.engine||controls.engine};
      }
      if(controls.on!=null&&controls.on!==want&&usableToggle(controls.toggle)){
        upscaleAttempts.set(v,episodeId);
        controls.toggle.click();
        await settleMenu();
        if(!live())return;
        controls=animeControls(scope);
      }
      if(controls.on!=null)s.up=controls.on?'On'+(controls.engine?' · '+controls.engine:''):'Off';
      else s.up=controls.toggle?'Unconfirmed':'Switch not detected';
      s.info.up=s.up;
    }catch{s.info.issue='changed'}
    finally{
      if(live()&&submenu?.matches('media-menu-button[aria-expanded="true"]')){
        try{pressSetting(submenu,false)}catch{}
      }
      if(opened&&live()&&gear.isConnected&&gear.getAttribute('aria-expanded')!=='false'&&gear.getAttribute('data-state')!=='closed'&&
          (gear.getAttribute('aria-expanded')==='true'||gear.getAttribute('data-state')==='open'||
           scope.querySelector('[role="menu"],[class*="settings-menu"]')?.getClientRects().length)){
        try{pressSetting(gear,false)}catch{}
      }
      s.info.checking=false;
      s.busy=false;
    }
  }
  function tuneVideo(v,mode,inspect=false,action='',autoUpscale=false){
    if(!v||!v.isConnected||v.error||v.ended||!['highest','auto'].includes(mode))return null;
    const now=performance.now();
    let s=resolutionState.get(v);
    if(s?.busy)return s.info;
    if(!s||s.mode!==mode||action===mode){
      s={mode,next:0,tries:0,last:0,top:0,info:null,started:now,up:s?.up,hd:s?.hd};
      resolutionState.set(v,s);
    }
    if(!inspect&&now<s.next)return s.info;
    s.next=now+(now-s.started<15000?1500:12000);
    try{
      const vidstack=vidstackOptions(v);
      const options=vidstack||qualityOptions(v);
      const trigger=!inspect?'playback':action===mode?'manual':'inspect';
      if(options.length||(!s.info?.top&&!s.info?.issue))selectResolution(v,s,options,trigger);
      // Keep upscaling failures independent of the selected source quality.
      try{syncUpscale(v,s,autoUpscale&&!inspect)}catch{}
      if(inspect){
        const scope=settingsScope(v);
        const controls=scope&&animeControls(scope);
        if(controls?.on!=null)s.info.up=s.up=controls.on?'On'+(controls.engine?' · '+controls.engine:''):'Off';
        // On strm.cx a user-initiated choice also updates Always HD.
        // Only explicit menu commands may open player settings.
        if(action==='enable'||action==='disable'||action==='inspect'||
           (action===mode&&(!s.info.top||(vidstack&&location.origin===strm))))
          inspectSettings(v,s,action).catch(()=>{});
      }
      return s.info;
    }catch{
      s.info={failed:true,up:s.up};
      return s.info;
    }
  }
  function selectResolution(v,s,options,trigger){
    const now=performance.now(),mode=s.mode;
    const highest=options.filter(c=>c.height>0).sort((a,b)=>b.height-a.height||
      (b.bitrate||0)-(a.bitrate||0))[0];
    const auto=options.find(c=>c.height===0);
    const top=highest?.height||0;
    const selected=options.find(c=>c.selected)?.height??-1;
    const target=mode==='highest'?highest:auto;
    if(s.top!==top){s.top=top;s.tries=0}
    const info=s.info={top,selected,auto:!!auto,manual:!!target?.manual,requested:s.tries>0,
      up:s.up,hd:s.hd,menu:s.menu,bitrate:highest?.bitrate,issue:s.info?.issue};
    if(!target||target.selected||!top||!v.readyState)return info;
    if(trigger==='inspect'||(trigger!=='manual'&&(target.manual||v.paused||!v.played.length)))return info;
    if(mode==='highest'&&v.videoHeight>top)return info;
    // A selection can itself trigger a reload. Never click continuously,
    // and only retry an unacknowledged choice if a lower setting is confirmed.
    if(s.tries&&(s.tries>=2||selected<0||now-s.last<6500))return info;
    s.tries++;s.last=now;
    target.choose();
    info.requested=true;
    return info;
  }
  // Keep captions in the player document. Only labels, status and counts
  // cross the frame boundary. Never send the track URL or dialogue.
  const ccText=s=>typeof s==='string'?s.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,70):'';
  function ccPref(p){
    if(['auto','off','player'].includes(p))return p;
    if(p&&['tv','native'].includes(p.mode))
      return {mode:p.mode,lang:ccText(p.lang),label:ccText(p.label)};
    return 'auto';
  }
  const ccEnglish=x=>/^(en|eng)(-|_|$)/i.test(x.lang)||/\b(english|eng)\b/i.test(x.label);
  const ccFull=x=>!/(forced|signs?\b|songs?\b|lyrics|karaoke)/i.test(x.label);
  const ccName=x=>x.label||x.lang||'Subtitles';
  // Plain-text fallback for a selected HTML subtitle file. Do not insert
  // provider HTML, styles or scripts into the page.
  function timedLines(source){
    const cues=[];
    const seconds=value=>{
      if(!/^(?:\d+:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?$/.test(value))return NaN;
      return value.replace(',','.').split(':').reduce((n,part)=>n*60+Number(part),0);
    };
    function add(start,end,body){
      const startTime=seconds(start),endTime=seconds(end);
      if(!(endTime>startTime)||cues.length>=20000)return;
      const text=body.slice(0,3000).replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'')
        .replace(/\{\\[^}]*\}/g,'').replace(/\\[Nn]/g,'\n').replace(/\\h/g,' ')
        .replace(/&(?:amp|lt|gt|nbsp|quot|#39);/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&nbsp;':' ','&quot;':'"','&#39;':"'"}[m])).trim();
      if(text)cues.push({startTime,endTime,text});
    }
    const lines=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n');
    for(let i=0;i<lines.length&&cues.length<20000;i++){
      const line=lines[i].trim();
      if(line.startsWith('Dialogue:')){
        // Standard ASS fields. The last field can contain commas.
        const parts=line.split(',');
        if(parts.length>=10)add(parts[1].trim(),parts[2].trim(),parts.slice(9).join(','));
        continue;
      }
      const span=line.match(/^(\d[\d:.,]*)\s*-->\s*(\d[\d:.,]*)(?:\s|$)/);
      if(!span)continue;
      const first=++i;
      while(i<lines.length&&lines[i].trim())i++;
      add(span[1],span[2],lines.slice(first,i).join('\n'));
    }
    return cues.sort((a,b)=>a.startTime-b.startTime);
  }
  async function readSubtitleFile(element,signal){
    const url=new URL(element.src);
    if(!['https:','blob:','data:'].includes(url.protocol))throw Error('Unsupported file');
    const limit=2*1024*1024;
    const response=await fetch(url.href,{mode:'cors',credentials:'omit',signal});
    if(!response.ok)throw Error('HTTP '+response.status);
    if(Number(response.headers.get('content-length'))>limit)throw Error('File too large');
    const reader=response.body.getReader(),decoder=new TextDecoder();
    let text='',size=0;
    while(true){
      const part=await reader.read();
      if(part.done)break;
      size+=part.value.length;
      if(size>limit){await reader.cancel();throw Error('File too large')}
      text+=decoder.decode(part.value,{stream:true});
    }
    return timedLines(text+decoder.decode());
  }
  function captionController(mount){
    let video=null,pref='player',key='',overlay=null,overlayTrack=null,observer=null,lastCues=[];
    let retryTimer,request=null,backup=[],fileStatus='',lastFile='',repairs=0,priming=false;
    let playerText=null,playerObserver=null,oldOpacity=null,playerSeen=false;
    const tracks=()=>Array.from(video?.textTracks||[]).filter(t=>t.kind==='captions'||t.kind==='subtitles').slice(0,64);
    const identity=t=>({lang:ccText(t.language),label:ccText(t.label)});
    const elementFor=t=>Array.from(video.querySelectorAll('track')).find(el=>el.track===t);
    function cancelFile(){
      clearTimeout(retryTimer);
      if(request)request.abort();
      request=null;backup=[];fileStatus='';lastFile='';priming=false;
    }
    function unbindPlayerText(){
      playerObserver?.disconnect();playerObserver=null;
      if(playerText&&oldOpacity){
        const [value,priority]=oldOpacity;
        if(value)playerText.style.setProperty('opacity',value,priority);
        else playerText.style.removeProperty('opacity');
      }
      oldOpacity=null;playerText=null;
    }
    function bindPlayerText(){
      if(playerText?.isConnected)return;
      unbindPlayerText();
      const scope=playerScope();
      playerText=scope?.querySelector('.plyr__captions,.vjs-text-track-display,.jw-captions,.vds-captions,.shaka-text-container,.art-subtitle');
      if(!playerText||playerText.contains(video)){playerText=null;return}
      playerObserver=new MutationObserver(()=>drawText());
      playerObserver.observe(playerText,{subtree:true,childList:true,characterData:true});
    }
    function clearText(){
      if(!overlay)return;
      cancelFile();unbindPlayerText();playerSeen=false;repairs=0;
      overlayTrack.removeEventListener('cuechange',drawText);
      video.textTracks.removeEventListener('change',restoreMode);
      observer?.disconnect();observer=null;
      const win=video.ownerDocument.defaultView;
      win?.removeEventListener('resize',place);
      win?.removeEventListener('scroll',place,true);
      for(const event of ['seeked','timeupdate','load','error'])video.removeEventListener(event,drawText,true);
      video.removeEventListener('ended',empty);
      overlay.remove();overlay=overlayTrack=null;lastCues=[];
    }
    function empty(){if(overlay){overlay.textContent='';lastCues=[]}}
    function resetSource(){
      if(!overlay)return;
      empty();cancelFile();unbindPlayerText();playerSeen=false;repairs=0;
    }
    function restoreMode(){
      if(!overlayTrack||!tracks().includes(overlayTrack)||repairs>=3)return;
      if(overlayTrack.mode==='disabled'){repairs++;overlayTrack.mode='hidden'}
    }
    async function recover(){
      if(!overlayTrack||overlayTrack.cues?.length||playerSeen)return;
      bindPlayerText();
      const el=elementFor(overlayTrack);
      if(!el?.getAttribute('src')){
        // A script-managed track can wait for a showing selection before
        // delivering any cues. Hand rendering back to TV text once they arrive.
        if(!priming&&overlayTrack.mode==='hidden'&&!matchingOption(overlayTrack)){
          priming=true;overlayTrack.mode='showing';
        }
        return;
      }
      if(el.src===lastFile||request)return;
      lastFile=el.src;
      fileStatus='Reading file';
      const pending=request=new AbortController();
      const timer=setTimeout(()=>pending.abort(),8000);
      try{
        const lines=await readSubtitleFile(el,pending.signal);
        if(request!==pending||el.src!==lastFile||el.track!==overlayTrack)return;
        backup=lines;fileStatus=lines.length?'File reader':'File has no readable lines';
        drawText();
      }catch(error){
        if(request===pending)fileStatus=pending.signal.aborted?'File timed out':
          /^(HTTP \d{3}|File too large|Unsupported file)$/.test(error.message)?error.message:'File unavailable';
      }finally{
        clearTimeout(timer);
        if(request===pending)request=null;
      }
    }
    function scheduleRecovery(){
      clearTimeout(retryTimer);
      retryTimer=setTimeout(recover,1400);
    }
    function place(){
      if(!overlay)return;
      if(!video?.isConnected){clearText();return}
      const r=video.getBoundingClientRect();
      // Keep the last line inside the video even with letterboxing.
      const h=Math.min(r.height,video.videoWidth?r.width*video.videoHeight/video.videoWidth:r.height);
      Object.assign(overlay.style,{left:r.left+r.width*.5+'px',top:r.top+r.height*.5+h*.41+'px',
        width:r.width*.92+'px',fontSize:Math.max(16,Math.min(r.width*.032,h*.057))+'px',
        display:r.width>0&&h>0?'block':'none'});
    }
    function currentCues(){
      const active=overlayTrack.activeCues;
      if(active?.length)return Array.from(active).slice(-6);
      // Some players expose the cues before activating them. Use the sorted
      // start times to find the current lines without walking the whole file.
      const cues=overlayTrack.cues?.length?overlayTrack.cues:backup,now=video.currentTime,found=[];
      let lo=0,hi=cues?.length||0;
      while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(cues[mid].startTime<=now)lo=mid+1;
        else hi=mid;
      }
      for(let i=lo-1;i>=0&&i>=lo-6;i--)if(cues[i].endTime>now)found.unshift(cues[i]);
      return found;
    }
    function drawText(event){
      if(!overlay)return;
      if(video.ended)return empty();
      if(event?.type==='error'&&event.target?.track===overlayTrack)recover();
      if(priming&&(overlayTrack.cues?.length||playerText?.textContent?.trim())){
        priming=false;
        if(overlayTrack.mode==='showing')overlayTrack.mode='hidden';
      }
      const current=currentCues();
      if(event?.type==='timeupdate'&&current.length===lastCues.length&&current.every((c,i)=>c===lastCues[i])&&
         (overlay.textContent||!current.length))return;
      lastCues=current;
      const lines=[];
      for(const cue of current){
        let text=cue.text;
        try{if(typeof cue.getCueAsHTML==='function')text=cue.getCueAsHTML().textContent||text}catch{}
        if(typeof text==='string'&&text.trim())lines.push(text.trim().slice(0,600));
      }
      // Some players have an empty TextTrack for each language and render
      // the actual dialogue in their own caption container.
      const own=playerText?.textContent?.trim().slice(0,1200);
      if(own&&!overlayTrack.cues?.length&&!backup.length){
        playerSeen=true;
        if(!lines.length)lines.push(own);
      }
      const text=lines.join('\n');
      if(text!==overlay.textContent){
        overlay.textContent=text;
        if(text)place();
      }
      // Avoid showing two copies if the provider also paints captions.
      if(text&&own&&playerText&&!oldOpacity){
        oldOpacity=[playerText.style.getPropertyValue('opacity'),playerText.style.getPropertyPriority('opacity')];
        playerText.style.setProperty('opacity','0','important');
      }
    }
    function showText(t){
      if(overlayTrack===t&&overlay?.isConnected){bindPlayerText();drawText();scheduleRecovery();return}
      clearText();
      const doc=video.ownerDocument, win=doc.defaultView;
      overlayTrack=t;
      overlay=doc.createElement('div');
      overlay.setAttribute('data-miruro-tv-captions','');
      // Keep the white fill intact even on TV engines that paint strokes
      // over the letters. Zero-blur offsets give just a thin outer edge.
      overlay.style.cssText='all:initial;position:fixed;inset:auto;margin:0;background:transparent;z-index:2147483647;transform:translate(-50%,-100%);pointer-events:none;text-align:center;white-space:pre-line;overflow-wrap:anywhere;font:700 24px/1.22 Arial,sans-serif;'+
        'color:#fff!important;-webkit-text-fill-color:#fff!important;-webkit-text-stroke:0!important;opacity:1!important;'+
        'text-shadow:-.035em 0 0 #000,.035em 0 0 #000,0 -.035em 0 #000,0 .035em 0 #000,'+
        '-.025em -.025em 0 #000,.025em -.025em 0 #000,-.025em .025em 0 #000,.025em .025em 0 #000!important';
      // The top-level remote is promoted alongside directly expanded videos.
      const parent=mount&&doc===document?mount:doc.documentElement;
      parent.append(overlay);
      if(parent===doc.documentElement&&overlay.showPopover){
        try{overlay.setAttribute('popover','manual');overlay.showPopover()}
        catch{overlay.removeAttribute('popover')}
      }
      t.addEventListener('cuechange',drawText);
      video.textTracks.addEventListener('change',restoreMode);
      for(const event of ['seeked','timeupdate','load','error'])video.addEventListener(event,drawText,true);
      video.addEventListener('ended',empty);
      win.addEventListener('resize',place);
      win.addEventListener('scroll',place,true);
      if(win.ResizeObserver){observer=new win.ResizeObserver(place);observer.observe(video)}
      bindPlayerText();place();drawText();scheduleRecovery();
    }
    function playerScope(){
      if(!video)return null;
      return video.closest('.plyr,.video-js,.jwplayer,.artplayer-app,[data-media-player],.shaka-video-container,.vds-player')||
        (location.origin===strm?video.getRootNode():video.parentElement);
    }
    const usable=el=>el&&!el.disabled&&el.getAttribute('aria-disabled')!=='true'&&!el.closest('a[href],[inert],form');
    function ccOptions(){
      // Some players put languages only in their own settings panel. Offer
      // just their caption choices, including when that panel is collapsed.
      const selector='button[data-plyr="language"],.vjs-subs-caps-button [role="menuitemradio"],.jw-settings-submenu-captions .jw-settings-content-item';
      return Array.from(playerScope()?.querySelectorAll(selector)||[]).filter(usable).slice(0,64)
        .map(el=>({el,name:ccText(el.getAttribute('aria-label')||
          el.querySelector('span')?.firstChild?.nodeValue||el.textContent)})).filter(o=>o.name);
    }
    function matchingOption(t){
      const label=ccName(identity(t)).toLowerCase();
      return ccOptions().find(o=>o.name.toLowerCase()===label);
    }
    function ccButton(){
      const scope=playerScope();
      if(!scope)return null;
      const known='[data-plyr="captions"],.vjs-subs-caps-button button,.jw-icon-cc,.vds-caption-button,.shaka-toggle-captions-button';
      const button=Array.from(scope.querySelectorAll(known)).find(el=>usable(el)&&!el.closest('[hidden]'));
      if(button)return button;
      return Array.from(scope.querySelectorAll('button,[role="button"]')).find(el=>
        usable(el)&&!el.closest('[hidden]')&&[el.title,el.getAttribute('aria-label'),el.textContent].some(s=>
          /^(?:(?:toggle|enable|disable|show|hide) )?(?:cc|closed captions?|captions?|subtitles?)(?:\s*\(c\))?$/i.test(s?.trim()||'')));
    }
    function apply(explicit=false){
      if(!video||pref==='player')return;
      const list=tracks();
      if(!list.length){clearText();return}
      let wanted;
      if(pref==='auto'){
        if(video.readyState<1||list.some(t=>t.mode!=='disabled'||elementFor(t)?.default))return;
        wanted=list.find(t=>ccEnglish(identity(t))&&ccFull(identity(t)));
      }else if(pref!=='off'){
        wanted=list.find(t=>ccText(t.language)===pref.lang&&ccText(t.label)===pref.label)||
          list.find(t=>pref.lang&&t.language===pref.lang&&ccFull(identity(t)))||
          list.find(t=>ccEnglish(pref)&&ccEnglish(identity(t))&&ccFull(identity(t)));
      }
      if(pref!=='off'&&!wanted){clearText();return}
      if(pref.mode!=='tv'||overlayTrack!==wanted)clearText();
      if(wanted&&pref.mode==='tv'&&explicit){
        // Selecting the corresponding language can start a player-managed
        // download. A generic CC toggle could turn the default off.
        const option=matchingOption(wanted);
        if(option&&option.el.getAttribute('aria-checked')!=='true'&&!wanted.cues?.length)
          option.el.click();
        if(!tracks().includes(wanted))return;
      }
      for(const t of list){
        const mode=t===wanted?(pref.mode==='tv'?'hidden':'showing'):'disabled';
        if(t.mode!==mode)t.mode=mode;
      }
      if(pref.mode==='tv'){
        if(explicit&&overlayTrack===wanted&&!wanted.cues?.length&&!backup.length)cancelFile();
        showText(wanted);
      }
    }
    function refresh(){try{apply()}catch{clearText()}}
    function sync(v,p,force=false){
      const next=ccPref(p),id=JSON.stringify(next);
      if(v===video&&id===key&&!force){
        if(overlayTrack){
          if(!overlay.isConnected){clearText();refresh();return}
          if(lastFile&&lastFile!==elementFor(overlayTrack)?.src){resetSource();scheduleRecovery()}
          if(!playerText?.isConnected){bindPlayerText();if(playerText)drawText()}
          // Paused players can add cues without firing timeupdate or cuechange.
          if((video.paused||priming)&&overlayTrack.cues?.length&&!overlay.textContent)drawText();
        }
        return;
      }
      if(v!==video){
        clearText();
        for(const event of ['addtrack','removetrack'])video?.textTracks?.removeEventListener(event,refresh);
        video?.removeEventListener('loadedmetadata',refresh);
        video?.removeEventListener('emptied',resetSource);
        video=v;
        for(const event of ['addtrack','removetrack'])video?.textTracks?.addEventListener(event,refresh);
        video?.addEventListener('loadedmetadata',refresh);
        video?.addEventListener('emptied',resetSource);
      }
      key=id;pref=next;
      if(pref==='player')clearText();
      if(force)apply(true);else refresh();
    }
    function inspect(v,request){
      try{
        sync(v,request.preference,request.apply===true);
        if(!v)return {error:'Start the video, then check again.',tracks:[]};
        if(request.option){
          const choice=ccOptions().find(o=>o.name===request.option);
          if(!choice)return {error:'The player menu changed. Check again.',tracks:[]};
          choice.el.click();
        }else if(request.button===true){
          const button=ccButton();
          if(!button)return {error:'The player CC button is unavailable.',tracks:[]};
          button.click();
        }
        const list=tracks();
        const elements=Array.from(v.querySelectorAll('track'));
        return {tracks:list.map((t,i)=>{
          const el=elements.find(el=>el.track===t),tv=t===overlayTrack;
          const count=t.cues?.length||(tv?backup.length:0);
          const status=tv&&t.mode==='disabled'&&!count?'Player disabled track':
            t.cues?.length?'Browser track':tv&&playerSeen?'Player text':
            tv&&fileStatus?fileStatus:el?.readyState===3?'File load failed':
            el?.readyState===1?'Loading file':!el?.getAttribute('src')?'Player track':'Subtitle file';
          return {...identity(t),index:i,selected:tv||(!overlayTrack&&t.mode==='showing'),
            count,status,active:tv?!!overlay.textContent:!!t.activeCues?.length,
            failed:el?.readyState===3&&!count&&!(tv&&playerSeen)};
        }),options:ccOptions().map(o=>o.name),cc:!!ccButton(),tv:!!overlayTrack};
      }catch{return {error:'This player could not change subtitles.',tracks:[]}}
    }
    return {sync,inspect};
  }
  if(location.origin===strm){
    const cc=captionController(null);
    if(window===top||parent!==top||window.__mrStrm014)return;
    window.__mrStrm014=true;
    protectWindow(true);
    let peer='',expanded=false,selected=null,diagnosing=false;
    trackWaits();
    const send=(type,extra={})=>{if(peer)parent.postMessage({channel,type,...extra},peer)};
    function media(){
      if(selected?.isConnected&&!selected.paused&&!selected.ended&&!selected.error)return selected;
      let pick=null,score=-1;
      function inspect(scope,depth){
        if(depth>6)return;
        const videos=scope.querySelectorAll('video');
        if(depth===0&&videos.length===1){pick=videos[0];return}
        for(const v of videos){
          const r=v.getBoundingClientRect();
          const n=(v.paused?0:1e9)+(v.readyState?1e7:0)+r.width*r.height;
          if(n>score){score=n;pick=v}
        }
        if(!pick)for(const el of scope.querySelectorAll('*'))if(el.shadowRoot)inspect(el.shadowRoot,depth+1);
      }
      inspect(document,0);
      selected=pick;
      return pick;
    }
    function report(action='poll',result='',v=media(),resolution=resolutionState.get(v)?.info){
      send('state',{action,result,video:!!v,paused:v?.paused!==false||!!v?.ended||v?.playbackRate===0,
        position:Math.floor(v?.currentTime||0),width:v?.videoWidth||0,height:v?.videoHeight||0,
        seekable:!!v?.seekable?.length,error:v?.error?.code||0,
        quality:diagnosing&&v?quality(v):undefined,resolution,blocked});
    }
    for(const type of ['playing','pause','ended','emptied','error']){
      document.addEventListener(type,e=>{
        if(e.target?.tagName!=='VIDEO')return;
        if(type==='playing'||selected===e.target)selected=null;
        if(peer)report();
      },true);
    }
    async function control(action){
      const v=media();
      if(!v){report(action,'missing');return}
      try{
        if(action==='pause'||action==='stop'||(action==='toggle'&&!v.paused))v.pause();
        else if(action==='play'||action==='toggle')await v.play();
        else if(action==='next10'||action==='back10'){
          const ranges=v.seekable;
          if(!ranges.length)return report(action,'noseek');
          const t=v.currentTime;
          let i=ranges.length-1;
          while(i>0&&ranges.start(i)>t)i--;
          v.currentTime=Math.min(ranges.end(i),Math.max(ranges.start(i),t+(action==='next10'?10:-10)));
        }
        report(action);
      }catch{report(action,'blocked')}
    }
    window.addEventListener('message',e=>{
      if(e.source!==parent||!parents.includes(e.origin)||e.data?.channel!==channel)return;
      const m=e.data;
      if(m.type==='poll'){
        peer=e.origin;expanded=m.expanded===true;diagnosing=m.diagnosing===true;
        if(Number.isSafeInteger(m.episodeId))episodeId=m.episodeId;
        const v=media();
        try{cc.sync(v,m.captions||'player')}catch{}
        const resolution=tuneVideo(v,m.videoMode,m.checkQuality===true,m.applyQuality,m.autoUpscale===true);
        report('poll','',v,resolution);return;
      }
      if(m.type==='captions'&&peer===e.origin&&Number.isSafeInteger(m.id)&&m.request){
        send('caption-list',{id:m.id,data:cc.inspect(media(),m.request)});
        return;
      }
      if(peer!==e.origin||m.type!=='command'||!expanded)return;
      if(['play','pause','stop','next10','back10','toggle','time'].includes(m.action))control(m.action);
    });
    function handle(e){
      if(!peer||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
      const action=backKey(e)?'menu':tvKeys[e.keyCode]||playerKeys[e.key];
      if(!action||(!expanded&&action!=='menu'))return;
      if(action!=='menu'&&e.target?.closest?.('input,textarea,[contenteditable=true]'))return;
      if(action!=='menu'&&action!=='leave'&&!media())return;
      e.preventDefault();e.stopImmediatePropagation();
      if(e.type!=='keydown'||(e.repeat&&!['next10','back10'].includes(action)))return;
      if(action==='menu'||action==='leave')send(action);
      else control(action);
    }
    window.addEventListener('keydown',handle,true);
    window.addEventListener('keyup',handle,true);
    for(const origin of parents)parent.postMessage({channel,type:'ready'},origin);
    return;
  }
  if (location.protocol !== 'https:' || !hosts.includes(location.hostname) || window.__mrRemote01) return;
  window.__mrRemote01 = true;
  protectWindow(false);
  if(window===top)watchPlayers();
  if(window!==top){
    // Relay only the Back key from a direct Miruro player frame.
    if(parent===top) window.addEventListener('keydown',e=>{
      if(!backKey(e)||e.repeat||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
      for(const name of hosts) parent.postMessage(menuEvent,'https://'+name);
    },true);
    return;
  }
  // Reserve the listener before the website registers its own player shortcuts.
  let onKey=null, showRemote=null, pending=false;
  const requestMenu=()=>{if(showRemote)showRemote();else pending=true};
  window.addEventListener('keydown',e=>{
    if(onKey)onKey(e);
    else if(backKey(e)&&!e.repeat)pending=true;
  },true);
  window.addEventListener(menuEvent,requestMenu,true);
  window.addEventListener('message',e=>{
    if(e.data===menuEvent && hosts.some(name=>e.origin==='https://'+name) &&
        document.activeElement?.tagName==='IFRAME' && document.activeElement.contentWindow===e.source) requestMenu();
  });
  const local = raw => {
    try {
      const u = new URL(raw,location.href);
      return hosts.includes(u.hostname) && u.protocol === 'https:' && !u.port && !u.username && !u.password ? u : null;
    } catch {return null}
  };
  // Miruro creates cards in batches. Let the browser schedule distant posters
  // without reading layout, changing URLs or delaying the first rows.
  function schedulePosters(){
    if(location.pathname!=='/'||!('loading' in HTMLImageElement.prototype))return;
    const seen=new WeakSet();
    let count=0;
    function poster(img){
      if(seen.has(img)||!img.closest('a[href*="/info/"],a[href*="/watch/"]'))return;
      seen.add(img);
      if(++count<=12||img.hasAttribute('loading')||img.getAttribute('fetchpriority')==='high')return;
      img.loading='lazy';
      if(!img.hasAttribute('decoding'))img.decoding='async';
    }
    const observer=new MutationObserver(records=>{
      if(location.pathname!=='/'||count>=500){observer.disconnect();return}
      for(const record of records)for(const node of record.addedNodes){
        if(node.nodeType!==1||!node.isConnected)continue;
        if(node.tagName==='IMG')poster(node);
        else if(node.firstElementChild)for(const img of node.getElementsByTagName('img'))poster(img);
      }
    });
    observer.observe(document.body,{childList:true,subtree:true});
    setTimeout(()=>observer.disconnect(),15000);
  }
  function start(){
    if (!document.body || /^(just a moment|attention required|checking your browser|verify you are human|security verification)/i.test(document.title) ||
        document.querySelector('#challenge-running,#challenge-form,#cf-error-details')) return;
    schedulePosters();
    trackWaits();
    const host = document.createElement('div');
    host.id = 'mr-remote';
    host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important';
    document.documentElement.append(host);
    const root = host.attachShadow({mode:'open'});
    root.innerHTML = `<style>
      *{box-sizing:border-box} [hidden]{display:none!important}
      :host{color-scheme:dark}
      section{font:500 1.45vw/1.4 system-ui,sans-serif;letter-spacing:normal;color:#f6f9ff;text-align:left;direction:ltr}
      #ring{position:fixed;outline:.27vw solid #65f6ce;outline-offset:.19vw;border-radius:.55vw;box-shadow:0 0 0 .57vw #091920dc;pointer-events:none}
      #dim.pick{background:transparent}
      #dim.pick aside{left:auto;right:1vw;top:3vh;max-height:93vh;width:29vw;padding:1.25vw}
      #dim.pick header{font-size:1.65vw}
      #dim.pick button{font-size:1.17vw}
      #dim.pick footer{overflow-wrap:anywhere}
      #ring{box-shadow:0 0 0 .55vw #061124,0 0 0 200vw #050c1999}
      #ring:not(.preview){box-shadow:0 0 0 .55vw #091920dc}
      button:focus{outline:none}
      #note{position:fixed;bottom:5vh;left:50%;transform:translateX(-50%);width:max-content;max-width:85vw;background:#101820f5;border:1px solid #ffffff40;padding:.75vw 1.55vw;border-radius:1vw;box-shadow:0 1vw 4vw #0006}
      #open.frame{top:1.8vh;bottom:auto;right:1vw;opacity:.06;transition:opacity .15s}
      #open.frame.connected{opacity:0}
      #open.frame:hover,#open.frame:focus{opacity:1}
      #dim{position:fixed;inset:0;background:linear-gradient(90deg,#030812e8, #04070d91 60%, #0005);pointer-events:auto}
      aside{display:flex;flex-direction:column;position:absolute;left:4vw;top:5vh;width:36vw;max-height:90vh;padding:2vw;background:#101622;border:1px solid #ffffff21;border-radius:1.6vw;box-shadow:0 1.6vw 6vw #0007}
      header{font-weight:750;font-size:2.15vw;letter-spacing:-.07vw;margin-bottom:.25vw}
      header span{color:#72f2cd} #sub,footer{font-size:1.16vw;color:#afbdd0}
      #items{overflow:auto;margin:1.35vw 0;scrollbar-width:none} #items::-webkit-scrollbar{display:none}
      button{border:0;color:inherit;font:inherit;text-align:left;background:transparent;padding:.58vw 1.1vw;border-radius:.7vw;display:block;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      button.on{color:#071916;background:#72f2cd;font-weight:700}
      #open{position:fixed;right:1.3vw;bottom:2.5vh;width:auto;pointer-events:auto;cursor:pointer;font:600 15px system-ui;border:1px solid #72f2cd;background:#101622f5;color:#72f2cd;padding:10px 17px;border-radius:25px}
      footer{white-space:pre-line;border-top:1px solid #ffffff20;padding-top:1vw}
      </style><section>
      <div id="ring" hidden></div><div id="dim" hidden><aside>
      <header>Miruro <span>Remote</span></header><div id="sub"></div>
      <div id="items"></div><footer></footer></aside></div><div id="note" hidden></div>
      <button id="open" hidden>Remote menu</button></section>`;
    const $ = q=>root.querySelector(q);
    const dim=$('#dim'),ring=$('#ring'),note=$('#note'),items=$('#items');
    let timer, target=null, activeVideo=null, menu=[], index=0, view='', lastURL=location.href, previousFocus=null;
    const say = (text,ms=2500)=>{
      note.textContent=text;note.hidden=false;clearTimeout(timer);timer=setTimeout(()=>note.hidden=true,ms);
    };
    function visibleBox(el,r){
      if(r.width<=4||r.height<=4)return false;
      const s=getComputedStyle(el);
      return s.visibility==='visible' && s.opacity!=='0' && !el.closest('[inert],[hidden],[aria-hidden=true]');
    }
    const visible=el=>!!el?.isConnected&&visibleBox(el,el.getBoundingClientRect());
    const list = selector=>Array.from(document.querySelectorAll(selector)).filter(visible);
    const area = el=>{const r=el.getBoundingClientRect();return r.width*r.height};
    // Read DOM media only where the browser already grants access. Other frames
    // can be resized by the page, but their playback stays with their provider.
    let activeBox=null, waitId=0;
    // Only send transport commands to the specific strm.cx frame being displayed.
    const connections=new WeakMap(), knownFrames=new WeakSet();
    const isStrm=box=>{
      if(!box?.isConnected||box.tagName!=='IFRAME'||box.ownerDocument!==document)return false;
      try{return new URL(box.src).origin===strm}catch{return false}
    };
    // A frame in an open shadow tree is absent from document.querySelectorAll.
    // Associate each WindowProxy with the exact element we contacted.
    const byWindow=new WeakMap(), attempts=new WeakMap();
    function ownsFocus(box){
      let el=document.activeElement;
      while(el?.shadowRoot?.activeElement)el=el.shadowRoot.activeElement;
      return el===box;
    }
    function playerFrames(deep=true){
      const frames=new Set();
      const add=box=>{if(isStrm(box))frames.add(box)};
      document.querySelectorAll('iframe').forEach(add);
      document.querySelectorAll('strmcx-embed').forEach(el=>{
        el.shadowRoot?.querySelectorAll('iframe').forEach(add);
      });
      if(deep && !frames.size && location.pathname.startsWith('/watch/')){
        for(const el of document.querySelectorAll('*')){
          if(el!==host&&el.shadowRoot)el.shadowRoot.querySelectorAll('iframe').forEach(add);
        }
      }
      return frames;
    }
    function resolveFrame(source,type){
      const box=byWindow.get(source);
      if(isStrm(box)&&box.contentWindow===source)return box;
      if(type==='ready'){
        for(const frame of playerFrames())if(frame.contentWindow===source)return frame;
      }
      return null;
    }
    function stateFor(box){
      const c=connections.get(box);
      return isStrm(box)&&c&&c.src===box.src&&Date.now()-c.at<5500?c:null;
    }
    // Screen-saver suppression belongs to the top-level episode page only.
    // Rely on recent media progress rather than a loaded player or fullscreen.
    const awake=(()=>{
      let wanted=false, generation=0, hidden=false, native=null, nativeState='', lock=null;
      let requesting=false, retryAt=0, webState='', releaseTimer=0, nativeToken=0;
      let current=null, src='', time=-1, moved=0;
      function label(){
        if(!wanted)return nativeState==='restore failed'?'Screen saver • Restore failed':'Keep awake • Idle';
        if(nativeState==='active')return 'Keep awake • Samsung';
        if(lock&&!lock.released)return 'Keep awake • Browser';
        if(nativeState==='pending'||requesting)return 'Keep awake • Requesting';
        return 'Keep awake • '+(webState||'Unavailable');
      }
      function webLock(){
        if(!wanted||requesting||lock||nativeState==='active'||nativeState==='pending'||Date.now()<retryAt)return;
        const token=generation;
        const fail=err=>{
          if(token!==generation)return;
          requesting=false;webState=err?.name==='NotAllowedError'?'Browser denied':'Unavailable';retryAt=Date.now()+15000;
        };
        try{
          if(!navigator.wakeLock?.request){webState='Unavailable';return}
          requesting=true;
          navigator.wakeLock.request('screen').then(handle=>{
            if(!wanted||token!==generation||nativeState==='active'){
              Promise.resolve(handle.release()).catch(()=>{});return;
            }
            requesting=false;lock=handle;webState='';
            handle.addEventListener('release',()=>{
              if(lock!==handle)return;
              lock=null;retryAt=Date.now()+1000;webState='Released';
            },{once:true});
          },fail);
        }catch(err){fail(err)}
      }
      function releaseWeb(){
        const held=lock;lock=null;requesting=false;
        if(held)try{Promise.resolve(held.release()).catch(()=>{})}catch{}
      }
      function restoreTV(api,attempt=0){
        const token=++nativeToken;
        nativeState='';
        const retry=()=>{
          if(token!==nativeToken||native===api)return;
          nativeState='restore failed';
          if(attempt<2)releaseTimer=setTimeout(()=>{if(token===nativeToken)restoreTV(api,attempt+1)},500);
        };
        try{
          api.setScreenSaver(api.AppCommonScreenSaverState?.SCREEN_SAVER_ON??1,()=>{if(token===nativeToken)nativeState=''},retry);
        }catch{retry()}
      }
      function startTV(){
        let api;
        try{api=window.webapis?.appcommon}catch{}
        if(typeof api?.setScreenSaver!=='function'){webLock();return}
        const token=++nativeToken;
        native=api;nativeState='pending';
        const fallback=()=>{
          if(token!==nativeToken||!wanted||nativeState!=='pending')return;
          nativeState='unconfirmed';webLock();
        };
        try{
          api.setScreenSaver(api.AppCommonScreenSaverState?.SCREEN_SAVER_OFF??0,()=>{
            if(token!==nativeToken||!wanted){
              if(!native)restoreTV(api);
              return;
            }
            nativeState='active';releaseWeb();
          },fallback);
          setTimeout(fallback,1600);
        }catch{fallback()}
      }
      function set(on){
        if(on===wanted){if(on)webLock();return}
        wanted=on;generation++;retryAt=0;webState='';
        if(on){clearTimeout(releaseTimer);startTV();return}
        releaseWeb();
        const api=native;native=null;
        if(api)restoreTV(api);
      }
      function stop(){
        current=null;src='';time=-1;moved=0;set(false);
      }
      function allowed(){
        return !hidden&&!document.hidden&&location.pathname.startsWith('/watch/');
      }
      function eligible(el){
        if(!el?.isConnected || el.ownerDocument?.defaultView==null)return false;
        const r=el.getBoundingClientRect();
        return r.width>=160&&r.height>=90&&r.bottom>0&&r.right>0&&r.top<innerHeight&&r.left<innerWidth&&visibleBox(el,r);
      }
      function observe(el,playing,position,source){
        if(!allowed()){stop();return}
        if(!playing||!Number.isFinite(position)||!eligible(el)){
          if(el===current)stop();
          return;
        }
        if(current!==el||source!==src){
          if(current && current!==el && (activeBox===current||area(current)>area(el)) && eligible(current))return;
          stop();current=el;src=source;time=position;return;
        }
        if(position>time+.01)moved=Date.now();
        time=position;
        set(!!moved&&Date.now()-moved<6500);
      }
      function direct(v){
        if(v?.tagName!=='VIDEO')return;
        if(allowed()&&(v===activeVideo||(!activeVideo&&v.readyState>=1))){
          try{ccDirect.sync(v,episodeCC())}catch{}
          if(enabled&&eligible(v))tuneVideo(v,videoMode,false,'',autoUpscale);
        }
        observe(v,!v.paused&&!v.ended&&!v.error&&v.readyState>=2&&v.playbackRate>0,
          v.currentTime,v.currentSrc);
      }
      function frame(box,c){
        observe(box,c.video&&!c.paused&&!c.error,c.position,c.src);
      }
      function tick(){
        if(!allowed()){stop();return}
        // Frame replies already validate visibility. Between replies only check
        // for stale connections. Sample direct video progress once per second.
        if(current?.tagName==='IFRAME'&&(!stateFor(current)||current.src!==src))stop();
        if(current?.tagName==='VIDEO')direct(current);
        else if(!current){
          const v=activeVideo||document.querySelector('video');
          if(v)direct(v);
        }
        if(moved&&Date.now()-moved>=6500)stop();
        if(wanted)webLock();
      }
      for(const name of ['playing','pause','ended','emptied','error'])
        document.addEventListener(name,e=>{if(e.target?.tagName==='VIDEO')direct(e.target)},true);
      document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else tick()});
      window.addEventListener('pagehide',()=>{hidden=true;stop()});
      window.addEventListener('pageshow',()=>{hidden=false;tick()});
      document.addEventListener('freeze',stop);
      return {frame,label,stop,tick};
    })();
    const videoKey='miruroRemote.quality.v1',upscaleKey='miruroRemote.anime4k.v1';
    let videoMode='highest',qualityTarget=null,autoUpscale=true;
    try{
      if(localStorage.getItem(videoKey)==='auto')videoMode='auto';
      autoUpscale=localStorage.getItem(upscaleKey)!=='off';
    }catch{}
    function resolutionText(height,info){
      const playing=validHeight(height)?'Playing '+height+'p':'Waiting for video';
      if(!info)return playing+'\nChecking the player…';
      const hd=info.hd?'\nAlways HD • '+ccText(info.hd):'';
      const up=(info.menu?'\nPlayer menu • '+ccText(info.menu):'')+hd+'\nAnime4K • '+(ccText(info.up)||'Switch not detected')+
        '\nAuto-enable Anime4K • '+(autoUpscale?'On':'Off');
      if(info.checking)return playing+'\nChecking player settings…';
      const issue={gear:'Settings button not found.',shut:'The player settings stayed closed.',
        quality:'Quality menu not found.',rows:'No resolution rows detected.',changed:'The player changed. Try again.',
        closed:'The player closed settings. Check the playing resolution.'}[info.issue];
      if(issue&&!validHeight(info.top))return playing+'\n'+issue+up;
      if(info.failed)return playing+'\nCould not change quality on this player.'+up;
      if(!validHeight(info.top))return playing+'\nNo quality selector detected. Select Highest available to check settings.'+up;
      const target=videoMode==='highest'?info.top:0;
      const label=target?target+'p':'Auto';
      const result=info.selected===target?'Selected '+label:
        target&&height===target?'Playing at the highest offered resolution':
        !target&&!info.auto?'Auto is unavailable here. The player keeps its current setting.':
        info.requested?'Requested '+label:info.manual?'Press OK on '+(target?'Highest available':'Auto')+' to apply':'Waiting for playback';
      const rate=Number.isFinite(info.bitrate)&&info.bitrate>0?' • '+(info.bitrate/1e6).toFixed(2)+' Mbps':'';
      return playing+'  •  Highest offered '+info.top+'p'+rate+'\n'+result+(issue?'\n'+issue:'')+up;
    }
    function videoQuality(mode){
      const apply=['highest','auto','enable','disable','inspect'].includes(mode)?mode:'';
      if(mode==='enable'||mode==='disable'){
        autoUpscale=mode==='enable';
        try{localStorage.setItem(upscaleKey,autoUpscale?'on':'off')}catch{}
      }
      if(mode==='highest'||mode==='auto'){
        videoMode=mode;
        try{localStorage.setItem(videoKey,mode)}catch{}
      }
      const s=scan(),v=s.best?.v,box=s.candidate?.box;
      qualityTarget=v||(isStrm(box)?box:null);
      const status=v?resolutionText(v.videoHeight,tuneVideo(v,videoMode,true,apply)):
        qualityTarget?resolutionText(stateFor(box)?.height,stateFor(box)?.resolution):
        'Start the episode on a supported player, then check again.';
      panel('Video quality',[
        ['Highest available'+(videoMode==='highest'?'  ✓':''),()=>videoQuality('highest')],
        ['Auto'+(videoMode==='auto'?'  ✓':''),()=>videoQuality('auto')],
        ['Enable Anime4K Upscale',()=>videoQuality('enable')],
        ['Disable Anime4K Upscale',()=>videoQuality('disable')],
        ['Check again',()=>videoQuality('retry')],['Inspect player menu',()=>videoQuality('inspect')],
        ['Back to menu',openMenu]
      ],status,'video-quality');
      if(mode==='enable')select(2);
      else if(mode==='disable')select(3);
      else if(mode==='auto')select(1);
      else if(mode==='inspect')select(5);
      if(!v&&qualityTarget)ping(box,activeBox===box,apply);
    }
    const ccDirect=captionController(root),ccKey='miruroRemote.captions.v1';
    let preference='auto',requestId=0,ccPending=null;
    try{preference=ccPref(JSON.parse(localStorage.getItem(ccKey)))}catch{}
    const episodeCC=()=>!location.pathname.startsWith('/watch/')||
      (preference==='auto'&&/[?&]audio=dub(?:&|$)/i.test(location.search))?'player':preference;
    function ccMenu(data={}){
      const rows=[], tracks=[];
      if(Array.isArray(data.tracks))for(const item of data.tracks.slice(0,64)){
        if(!item||typeof item!=='object')continue;
        tracks.push({label:ccText(item.label),lang:ccText(item.lang),selected:item.selected===true,failed:item.failed===true,
          count:Number.isSafeInteger(item.count)?item.count:0,status:ccText(item.status),active:item.active===true});
      }
      const english=tracks.find(t=>ccEnglish(t)&&ccFull(t));
      const selected=tracks.find(t=>t.selected);
      const best=selected||english||tracks.find(t=>!t.failed)||tracks[0];
      const chooseCC=(t,mode)=>subtitles({preference:{mode,lang:t.lang,label:t.label},apply:true});
      if(best)rows.push(['TV text • '+ccName(best)+(data.tv?(best.count||best.status==='Player text'?'  ✓':'  • Retry'):''),()=>chooseCC(best,'tv')]);
      if(Array.isArray(data.options))for(const name of data.options.slice(0,64)){
        const option=ccText(name);
        if(option&&(!tracks.length||ccEnglish({label:option})||option===ccName(best)))
          rows.push(['Player • '+option,()=>subtitles({preference:'player',option})]);
      }
      const hasChoices=!tracks.length&&rows.length>0;
      if(data.cc)rows.push(['Player CC button',()=>subtitles({preference:'player',button:true})]);
      if(english&&best!==english)rows.push(['TV text • '+ccName(english),()=>chooseCC(english,'tv')]);
      for(const t of tracks){
        rows.push([ccName(t)+(t.failed?'  •  Load failed':t.selected&&!data.tv?'  ✓':''),()=>chooseCC(t,'native')]);
      }
      if(tracks.length)rows.push(['Subtitles off'+(preference==='off'?'  ✓':''),()=>subtitles({preference:'off',apply:true})]);
      rows.push(['Check again',()=>subtitles()],['Back to menu',openMenu]);
      const summary=best&&(best.status==='Player text'?
        'Player text • '+(best.active?'Line active':'Between lines'):
        best.count+(best.count===1?' line':' lines')+' • '+best.status+(best.active?' • Line active':''));
      const info=ccText(data.error)||(best?ccName(best)+' • '+summary+'\n'+
        (data.tv&&!best.count&&best.status!=='Player text'?'Try Player • English if listed, or retry TV text.':
        'TV text draws captions over the video.'):
        hasChoices?'Choose a subtitle option from the player’s own menu.':
        data.cc?'No standard tracks found. Try the player’s own CC button.':
        'No subtitle tracks reported. Check Audio → Sub on Miruro, or try another server.');
      panel('Subtitles',rows,info,'subtitles');
    }
    function finishCC(id,box,data){
      const pending=ccPending;
      if(!pending||pending.id!==id||pending.box!==box||!data)return;
      ccPending=null;
      clearTimeout(pending.timer);
      if(pending.url!==location.href||view!=='cc-wait')return;
      const r=pending.request;
      if(data.error||(!r.apply&&!r.button&&!r.option))return ccMenu(data);
      const active=Array.isArray(data.tracks)&&data.tracks.find(t=>t?.selected===true);
      if(r.apply&&r.preference!=='off'&&(!active||(active.failed&&!data.tv)))
        return ccMenu({...data,error:'The track is unavailable. Try a different track or server.'});
      preference=ccPref(r.preference);
      try{localStorage.setItem(ccKey,JSON.stringify(preference))}catch{}
      closeMenu();
      say(r.option?'Player • '+r.option:r.button?'Player CC button pressed':preference==='off'?'Subtitles off':
        (data.tv?'TV text':'Subtitles')+' • '+ccName({label:ccText(active.label),lang:ccText(active.lang)})+
          (data.tv&&!active.count&&!active.active?' • Checking for lines…':''),1900);
    }
    function subtitles(action={}){
      const s=scan();
      const v=s.best?.v;
      const box=v?null:(isStrm(s.candidate?.box)?s.candidate.box:
        Array.from(playerFrames()).find(el=>stateFor(el)?.video));
      if(!v&&!box)return ccMenu({error:'Start the episode on a supported player, then check again.'});
      if(ccPending)clearTimeout(ccPending.timer);
      const id=++requestId;
      const request={preference:episodeCC(),...action};
      ccPending={id,box,request,url:location.href};
      panel('Subtitles',[['Back to menu',openMenu]],'Checking the player…','cc-wait');
      if(v)return finishCC(id,null,ccDirect.inspect(v,request));
      ccPending.timer=setTimeout(()=>finishCC(id,box,{error:'No reply from the player. Try reloading the episode.'}),2600);
      ping(box);
      box.contentWindow?.postMessage({channel,type:'captions',id,request},strm);
      ccPending.sent=true;
    }
    function ping(box,expanded=activeBox===box,applyQuality=false){
      if(!isStrm(box))return;
      // A poll with the old subtitle preference can undo an in-flight
      // selection and cause the same subtitle file to load twice.
      if(ccPending?.box===box&&ccPending.sent&&ccPending.request.apply)return;
      if(!knownFrames.has(box)){
        // Covers a shadow root attached after its host was inserted.
        containPlayer(box);
        knownFrames.add(box);
        box.addEventListener('load',()=>{connections.delete(box);attempts.delete(box);ping(box)});
      }
      const peer=box.contentWindow;
      if(!peer)return;
      byWindow.set(peer,box);
      if(!attempts.has(box))attempts.set(box,Date.now());
      const checkQuality=view==='video-quality'&&qualityTarget===box;
      const adjust=enabled&&!document.hidden&&location.pathname.startsWith('/watch/')&&
        (checkQuality||expanded||(!activeBox&&box.clientWidth>=160&&box.clientHeight>=90));
      peer.postMessage({channel,type:'poll',expanded,captions:episodeCC(),diagnosing:view==='status'&&box===diagnosticBox,
        videoMode:adjust?videoMode:null,checkQuality,applyQuality,autoUpscale,episodeId},strm);
    }
    function sendCommand(box,action){
      if(!isStrm(box)||activeBox!==box||!enabled)return;
      ping(box,true);
      box.contentWindow?.postMessage({channel,type:'command',action},strm);
    }
    const timeText=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
    function qualityText(q){
      if(!q||!Number.isSafeInteger(q.waits)||q.waits<0)return '';
      const frames=Number.isSafeInteger(q.total)&&q.total>0&&Number.isSafeInteger(q.dropped)&&q.dropped>=0&&q.dropped<=q.total
        ? q.dropped+' / '+q.total+' frames dropped  •  ':'';
      return '\n'+frames+q.waits+(q.waits===1?' wait':' waits');
    }
    function playbackState(box){
      const c=stateFor(box);
      if(!c){
        const kind=box.getRootNode().host?'Component frame':'Page frame';
        if(box.hasAttribute('sandbox')&&!box.sandbox.contains('allow-same-origin'))
          return kind+' • Isolated by site. Use the player controls.';
        if(!box.isConnected)return 'Player replaced • Looking for the new frame…';
        if(Date.now()-(attempts.get(box)??Date.now())<3500)return kind+' • Connecting to strm.cx…';
        if(accessStatus==='denied')return kind+' • Chrome did not confirm strm.cx access. Check extension site access and reload.';
        return kind+' • No reply from strm.cx. '+(accessStatus==='allowed'?'Chrome lists access. A redirect or missing player script is possible.':'Player script or site access unconfirmed.')+' Try reloading the episode.';
      }
      if(!c.video)return 'strm.cx connected • No video found inside the frame yet.';
      if(c.error)return 'strm.cx connected • Media error '+c.error;
      return 'strm.cx connected • '+(c.paused?'Paused':'Playing')+' • '+timeText(c.position)+
        (c.height?' • '+c.height+'p':'')+'\n'+(c.seekable?'10-second seeking available':'Seeking unavailable')+'\n'+awake.label()+qualityText(c.quality)+
        (blocked+c.blocked?'\n'+(blocked+c.blocked)+' blocked links, pop-ups or redirects':'');
    }
    let diagnosticBox=null, accessStatus='unknown';
    window.addEventListener('mr-access-status',e=>{
      if(['allowed','denied'].includes(e.detail))accessStatus=e.detail;
    });
    window.addEventListener('message',e=>{
      const m=e.data;
      if(e.origin!==strm||m?.channel!==channel||!e.source)return;
      const box=resolveFrame(e.source,m.type);
      if(!box)return;
      if(m.type==='ready'){
        if(location.pathname.startsWith('/watch/'))players.add(box);
        ping(box);return;
      }
      if(m.type==='menu'&&(activeBox===box||ownsFocus(box))){requestMenu();return}
      if(!enabled&&m.type!=='state')return;
      if(m.type==='caption-list'){finishCC(m.id,box,m.data);return}
      if(m.type==='leave'&&activeBox===box){leave();return}
      if(m.type!=='state')return;
      const previous=stateFor(box);
      const num=n=>Number.isFinite(n)?Math.min(1e8,Math.max(0,Math.floor(n))):0;
      const c={at:Date.now(),src:box.src,video:m.video===true,paused:m.paused===true,seekable:m.seekable===true,
        position:num(m.position),height:num(m.height),error:num(m.error),quality:m.quality,resolution:m.resolution,blocked:num(m.blocked)};
      connections.set(box,c);
      awake.frame(box,c);
      if(view==='status'&&diagnosticBox===box)$('footer').textContent=playbackState(box);
      if(view==='video-quality'&&qualityTarget===box)$('footer').textContent=resolutionText(c.height,c.resolution);
      if(activeBox!==box||view)return;
      if(previous?.video!==c.video)button.classList.toggle('connected',c.video);
      if(m.action==='poll'){
        if(!previous?.video&&c.video)say('Connected   •   OK  Play / pause    ◀ ▶  10 seconds    Back  Menu',3200);
        return;
      }
      if(m.action==='stop'){leave();return}
      if(m.result==='noseek')return say('This player is not seekable yet.');
      if(m.result==='blocked'||!c.video)return say('Click Play inside the episode, then try again.');
      say((c.paused?'Paused':'Playing')+'   •   '+timeText(c.position)+(c.height?'   •   '+c.height+'p':''),1500);
    });
    // Reuse responsive players. Discover replacements on their ready message,
    // and retain a slower deep fallback for unfamiliar component hosts.
    let lastDeep=0, players=new Set();
    function probeFrames(){
      const now=Date.now();
      if(!players.size||Array.from(players).some(box=>!stateFor(box))||now-lastDeep>=12000){
        const deep=now-lastDeep>=12000;
        players=playerFrames(deep);
        if(deep)lastDeep=now;
      }
      for(const box of players)ping(box);
    }
    function pollPlayer(){
      if(view==='video-quality'&&qualityTarget){
        const v=qualityTarget;
        if(!v.isConnected){$('footer').textContent='Player changed. Select Check again.';return}
        if(isStrm(v))ping(v);
        else if(v.tagName==='VIDEO')$('footer').textContent=resolutionText(v.videoHeight,tuneVideo(v,videoMode,true));
      }
      else if(activeBox&&isStrm(activeBox))ping(activeBox);
      else if(view==='status'&&diagnosticBox){
        if(!isStrm(diagnosticBox)){
          const next=scan().candidate?.box;
          if(isStrm(next))diagnosticBox=next;
          else {$('footer').textContent='Player changed. Select Check again.';return}
        }
        ping(diagnosticBox);
        $('footer').textContent=playbackState(diagnosticBox);
      }
      else if(location.pathname.startsWith('/watch/')&&!activeVideo)probeFrames();
    }
    const playerSelector='.plyr,.jwplayer,.video-js,.artplayer-app,.vds-player,[data-media-player],.shaka-video-container';
    // On the desktop watch layout the player sits left of the episode list.
    // Test the displayed shape without opening private player internals.
    function playerRegion(){
      if(!location.pathname.startsWith('/watch/'))return null;
      const boxes=new Set();
      for(const x of [.35,.5])for(const y of [.3,.48,.65]){
        for(const el of document.elementsFromPoint(innerWidth*x,innerHeight*y)){
          if(el!==host && el!==document.documentElement && el!==document.body)boxes.add(el);
        }
      }
      let best=null,score=-Infinity;
      for(const el of boxes){
        if(el.matches('aside,nav,header,footer,button,a,img,iframe,video,[role=dialog],[role=banner]') ||
           el.closest('aside,nav,header,footer,[role=dialog]')||!visible(el))continue;
        const rect=el.getBoundingClientRect(), ratio=rect.width/rect.height;
        const mark=[el.id,el.className,el.getAttribute('data-testid')].join(' ');
        if(/banner|advert|thumbnail|poster|captcha|popup|overlay/i.test(mark))continue;
        const known=/plyr|player|video|aspect-video|media-container/i.test(mark)||el.hasAttribute('data-player');
        if(rect.width<innerWidth*.44 || rect.width<300 || rect.height<165 ||
           rect.top>innerHeight*.55 || rect.left>innerWidth*.3 || ratio<1.47 || ratio>2.1)continue;
        if(!known && (rect.width>innerWidth*.97 || Math.abs(ratio-16/9)>.085))continue;
        const value=(known?3:0)-Math.abs(ratio-16/9)*3+rect.width/innerWidth;
        if(value>score){best=el;score=value}
      }
      return best;
    }
    function scan(scope=document){
      const videos=[], frames=[], placeholders=[];
      let count=0, roots=0;
      const shown=el=>{
        if(!el.isConnected || !el.getClientRects().length)return false;
        const r=el.getBoundingClientRect(), s=el.ownerDocument.defaultView?.getComputedStyle(el);
        return r.width>4 && r.height>4 && s && s.visibility!=='hidden' && s.display!=='none';
      };
      function inspect(scope,outer,depth){
        if(depth>10 || ++roots>100)return;
        for(const el of scope.querySelectorAll('*')){
          if(el===host)continue;
          if(el.shadowRoot)inspect(el.shadowRoot,outer,depth+1);
          if(el.tagName==='VIDEO'){
            count++;
            if(!shown(el))continue;
            const box=outer||el.closest(playerSelector)||el;
            const live=(!el.paused&&!el.ended);
            videos.push({v:el,box,where:outer?'Embedded video':scope.host?'Component video':'Page video',
              rank:Math.min(area(el),area(box))*(live?3:el.readyState?1.5:1)});
          } else if(el.tagName==='IFRAME' && shown(el)){
            const r=el.getBoundingClientRect();
            let doc=null;
            try{doc=el.contentDocument}catch{}
            const hints=[el.title,el.id,el.className,el.getAttribute('src')?.split('?')[0],el.getAttribute('aria-label')].join(' ');
            const named=/player|[\W_]embed|video|stream/i.test(hints) || !!el.closest('[data-player],.player,#player,[class*="video-player"]');
            const ad=/captcha|challenges\.cloudflare|doubleclick|googlesyndication|adserver|advertis|adframe|ad-slot|google_ads|turnstile|disqus|recaptcha/i.test(hints);
            const wide=r.width>=Math.min(innerWidth*.48,480)&&r.height>=180&&r.width/r.height>=1.2&&r.width/r.height<=2.65;
            const likely=!ad && ((named && r.width>=250 && r.height>=135) || (wide&&r.width>320&&location.pathname.startsWith('/watch/')));
            frames.push({el,box:outer||el,likely,doc:!!doc,rank:area(el)*(named?2:1)});
            if(doc&&!ad)inspect(doc,outer||el,depth+1);
          } else if(!outer && el.matches('button,[role="button"]') &&
              /^(play|play video|watch now|start watching|start episode|play episode( [0-9]+)?)$/i.test((el.getAttribute('aria-label')||el.title||el.textContent||'').trim()) && visible(el)){
            placeholders.push(el);
          }
        }
      }
      if(scope===document)inspect(document,null,0);
      else{
        // An expanded fallback may gain a video later. Only inspect that
        // subtree, never the entire episode list on each timer tick.
        if(scope.tagName==='IFRAME'){
          if(scope.contentDocument)inspect(scope.contentDocument,scope,0);
        }else{
          inspect(scope,scope,0);
          if(scope.shadowRoot)inspect(scope.shadowRoot,scope,0);
        }
        return {best:videos.sort((a,b)=>b.rank-a.rank)[0]};
      }
      // A viewport-sized utility frame can be much larger than the episode.
      // Compare displayed rectangles with the actual widescreen watch panel.
      const region=playerRegion();
      const rect=region?.getBoundingClientRect();
      const options=[];
      for(const f of frames){
        if(!f.likely||options.some(o=>o.box===f.box))continue;
        const r=f.box.getBoundingClientRect();
        const style=getComputedStyle(f.box);
        if(Number(style.opacity)<.1||r.right<=0||r.bottom<=0||r.left>=innerWidth||r.top>=innerHeight)continue;
        let a=f.box,hidden=false;
        for(;a&&a!==document.body;a=a.parentElement){
          if(a.hidden || Number(getComputedStyle(a).opacity)<.1){hidden=true;break}
        }
        if(hidden)continue;
        const overlap=rect?Math.max(0,Math.min(r.right,rect.right)-Math.max(r.left,rect.left))*
          Math.max(0,Math.min(r.bottom,rect.bottom)-Math.max(r.top,rect.top)):0;
        const match=rect?overlap/(r.width*r.height+rect.width*rect.height-overlap):0;
        const wide=Math.max(0,1-Math.abs(r.width/r.height-16/9)*2.8);
        const coversWindow=r.width>=innerWidth*.965 && r.height>=innerHeight*.965;
        const likelyWidth=Math.min(r.width/innerWidth,1);
        f.score=(stateFor(f.box)?.video?15:isStrm(f.box)?2:0)+match*9+wide*4+likelyWidth+(style.pointerEvents==='none'?-3:0)+(coversWindow&&!wide?-4:0)
          +(f.box.hasAttribute('allowfullscreen')||f.box.allow?.includes('fullscreen')?1:0);
        f.match=match;
        options.push(f);
      }
      options.sort((a,b)=>b.score-a.score);
      const frame=options[0];
      const chosen=videos.sort((a,b)=>b.rank-a.rank)[0];
      const best=frame && chosen && frame.box!==chosen.box && chosen.v.paused &&
        area(chosen.box)*4<area(frame.box) ? null : chosen;
      if(region && !options.some(o=>o.box===region)){
        const panelOption={box:region,region:true};
        if(!frame||(frame.match<.68&&!stateFor(frame.box)?.video))options.unshift(panelOption);
        else options.push(panelOption);
      }
      const candidate=options[0]?.region?null:options[0];
      return {best,candidate,region,count,frames,options,play:placeholders[0]};
    }
    const video=()=>scan().best?.v;
    const edit = el=>el && (el.matches('input:not([type=button]):not([type=checkbox]):not([type=range]),textarea')||el.isContentEditable);
    const controls = ()=>list('a[href],button,input,textarea,select,summary,[role=button],[role=tab],[role=option],[role=link],[role=switch],[tabindex],video,[onclick],[data-episode],.cursor-pointer').filter(el=>
      !el.disabled && el.getAttribute('aria-disabled')!=='true' && (!el.matches('a[href]') || local(el.href)) && !el.closest('a[href] a[href]') &&
      (el.matches('a,button,input,textarea,video,select,summary') || !el.closest('a,button')) && area(el)<innerWidth*innerHeight*1.2);
    function draw(){
      if(view==="picker")return preview();
      if (!dim.hidden || activeBox || !visible(target)) {ring.hidden=true;return}
      const r=target.getBoundingClientRect();
      Object.assign(ring.style,{top:r.top+'px',left:r.left+'px',width:r.width+'px',height:r.height+'px'});
      ring.hidden=false;
    }
    function point(el){
      target=el;
      if (el) {
        if (!edit(el) && el.focus) el.focus({preventScroll:true});
        el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
        const r=el.getBoundingClientRect();
        if(r.top<10 || r.bottom>innerHeight-10) el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
      }
      draw();
    }
    window.addEventListener('scroll',draw,true); window.addEventListener('resize',draw);
    function move(dx,dy){
      const all=controls();
      if (!visible(target)) {
        const first=all.find(e=>{const r=e.getBoundingClientRect();return r.top>=0 && r.top<innerHeight && r.left>=0 && r.left<innerWidth});
        if (first || all.length) point(first||all[0]); else if(dy) scrollBy(0,dy*innerHeight*.6);
        return;
      }
      const a=target.getBoundingClientRect();
      let best=null, score=Infinity;
      for(const el of all){
        if (el===target) continue;
        const b=el.getBoundingClientRect();
        const x=(b.left+b.right-a.left-a.right)/2,y=(b.top+b.bottom-a.top-a.bottom)/2;
        const forward=x*dx+y*dy, lateral=Math.abs(dx?y:x);
        if(forward<4) continue;
        const gap=Math.max(0,dx?Math.max(b.top-a.bottom,a.top-b.bottom):Math.max(b.left-a.right,a.left-b.right));
        const rank=forward+lateral*.65+gap*3;
        if(rank<score){best=el;score=rank}
      }
      if(best) point(best);
      else if(dy){scrollBy(0,dy*innerHeight*.65);point(null)}
    }
    function activate(el){
      if(!visible(el))return openMenu();
      if(edit(el)){el.focus();el.click();return}
      if (el.tagName==='VIDEO') return watch(el);
      // A real episode link doesn't need a simulated click on the website.
      const link=el.closest('a[href]');
      if(link&&!link.hasAttribute('download')&&local(link.href)?.pathname.startsWith('/watch/'))return go(link.href);
      el.click();
    }
    function toggle(v,mode){
      if(!v) return status();
      if(mode==='pause'||(mode!=='play'&&!v.paused))v.pause();
      else v.play().catch(()=>say('Play failed. Try the site’s Play button or another server.'));
    }
    function seek(v,by){
      if(!v) return;
      if(!v.seekable.length)return say('This video is not seekable yet.');
      try{
        v.currentTime=Math.max(0,Math.min(v.currentTime+by,Number.isFinite(v.duration)?v.duration:Infinity));
        const t=Math.floor(v.currentTime);say(Math.floor(t/60)+' min  '+t%60+' sec',1000);
      }catch{say('Seeking is unavailable on this video.')}
    }
    let restoreScreen=()=>{}, pendingFull=null, closing=false;
    function exitBrowser(){
      if(!document.fullscreenElement||!document.exitFullscreen)return;
      closing=true;
      try{Promise.resolve(document.exitFullscreen()).catch(()=>{closing=false})}
      catch{closing=false}
    }
    function nativeScreen(box){
      // Call synchronously from the click/OK event. Keep the overlay in the
      // fullscreen document so Esc, the menu and status remain available.
      const page=document.documentElement;
      if(!page.requestFullscreen||document.fullscreenEnabled===false||document.fullscreenElement)return;
      const request={box};
      pendingFull=request;
      try{
        Promise.resolve(page.requestFullscreen({navigationUI:'hide'})).then(()=>{
          if(pendingFull!==request)return;
          pendingFull=null;
          if(!activeBox&&document.fullscreenElement===page)exitBrowser();
        }).catch(()=>{if(pendingFull===request)pendingFull=null});
      }catch{pendingFull=null}
    }
    function fillScreen(box){
      restoreScreen();
      const changes=[];
      function set(el,props){
        const old=el.getAttribute('style');
        const values=[];
        for(const [key,value] of Object.entries(props)){
          values.push([key,el.style.getPropertyValue(key),el.style.getPropertyPriority(key)]);
          el.style.setProperty(key,value,'important');
        }
        const applied=el.getAttribute('style');
        changes.push(()=>{
          if(el.getAttribute('style')===applied){
            if(old===null)el.removeAttribute('style');else el.setAttribute('style',old);
          }else for(const [key,value,priority] of values.reverse())el.style.setProperty(key,value,priority);
        });
      }
      // Promote the existing element in place. Reparenting an iframe restarts it.
      function promote(el){
        if(!el.showPopover||el.hasAttribute('popover'))return false;
        try{
          el.setAttribute('popover','manual');
          el.showPopover();
          if(!el.matches(':popover-open'))throw new Error('Unavailable');
          changes.push(()=>{
            try{if(el.matches(':popover-open'))el.hidePopover()}catch{}
            el.removeAttribute('popover');
          });
          return true;
        }catch{el.removeAttribute('popover');return false}
      }
      const parent=el=>el.parentElement||el.getRootNode()?.host;
      const reset={transform:'none',translate:'none',scale:'none',rotate:'none',
        'clip-path':'none',clip:'auto',mask:'none',filter:'none','backdrop-filter':'none',
        perspective:'none',contain:'none','container-type':'normal','will-change':'auto',
        'content-visibility':'visible','border-radius':'0',transition:'none',animation:'none'};
      const full={'box-sizing':'border-box',position:'fixed',inset:'0',margin:'0',border:'0',
        padding:'0',width:'100vw',height:'100vh','max-width':'none','max-height':'none',
        'min-width':'0','min-height':'0','aspect-ratio':'auto',overflow:'hidden'};
      nativeScreen(box);
      // A full-screen strm.cx player lives in a separate document. Suspend
      // looping CSS decorations behind it, leaving the player's UI untouched.
      if(isStrm(box)&&document.getAnimations&&window.CSSAnimation){
        for(const a of document.getAnimations()){
          if(!(a instanceof CSSAnimation)||a.playState!=='running'||
             a.effect?.getTiming?.().iterations!==Infinity||a.effect.target?.contains?.(box))continue;
          try{
            a.pause();
            changes.push(()=>{if(a.playState==='paused')try{a.play()}catch{}});
          }catch{}
        }
      }
      set(document.documentElement,{overflow:'hidden'});
      set(box,{...reset,...full,display:'block','z-index':'2147483646',background:'black','object-fit':'contain'});
      const topLayer=promote(box);
      if(topLayer){
        set(host,{...full,background:'transparent','pointer-events':'none','z-index':'2147483647'});
        const overlay=promote(host);
        // A browser can put the root above existing layers on native entry.
        // Keep both the player and the controls above it without reloading.
        function lift(){
          if(document.fullscreenElement!==document.documentElement||activeBox!==box)return;
          for(const el of overlay?[box,host]:[box]){
            try{
              if(el.matches(':popover-open'))el.hidePopover();
              el.showPopover();
            }catch{}
          }
        }
        document.addEventListener('fullscreenchange',lift);
        changes.push(()=>document.removeEventListener('fullscreenchange',lift));
      }else{
        // Older TV engines lack popovers. Remove clipping in the entire host chain.
        for(let el=parent(box);el&&el!==document.documentElement;el=parent(el)){
          const props={...reset,'z-index':'2147483645',overflow:'visible'};
          if(el.tagName==='STRMCX-EMBED')Object.assign(props,full,{display:'block'});
          set(el,props);
        }
      }
      restoreScreen=()=>{
        restoreScreen=()=>{};
        for(const undo of changes.reverse())undo();
      };
    }
    function watch(v,box){
      if(!v?.isConnected)return startPlayer();
      activeVideo=v;activeBox=box||v.closest(playerSelector)||v;
      previousFocus=target;point(null);
      if(v.paused)toggle(v,'play');
      fillScreen(activeBox);
      say('OK  Play / pause     ◀ ▶  10 sec     Back  Menu     ↓  Page',3300);
    }
    function expand(frame){
      if(!frame?.box.isConnected)return status();
      previousFocus=target;activeBox=frame.box;point(null);
      fillScreen(activeBox);
      clearTimeout(hideButton);
      button.classList.add('frame');button.hidden=false;
      if(isStrm(activeBox)){
        button.classList.toggle('connected',!!stateFor(activeBox)?.video);
        ping(activeBox,true);
        say(stateFor(activeBox)?.video?'OK  Play / pause    ◀ ▶  10 seconds    Back  Menu':'Checking strm.cx controls…',3000);
        setTimeout(()=>{
          if(activeBox!==frame.box||view||stateFor(activeBox)?.video)return;
          say('Use the player controls. See Playback check for connection status.',3500);
        },2600);
        return;
      }
      say(frame.box.tagName==='IFRAME'?'OK  Give keyboard control to player     •     Menu  Upper right':'Use the site controls. Move to the upper right for Remote menu.',4500);
    }
    function findPlay(el){
      if(!el?.isConnected)return status();
      point(el);
      say('Select the highlighted Play button, then open Remote again.',4000);
    }
    function cancelWait(){clearTimeout(waitId);waitId=0}
    function startPlayer(){
      cancelWait();
      const until=Date.now()+6000, page=location.href;
      function attempt(){
        if(view||location.href!==page||!enabled)return cancelWait();
        const s=scan();
        if(s.best){cancelWait();return watch(s.best.v,s.best.box)}
        if(s.candidate){cancelWait();return expand(s.candidate)}
        if(s.region){cancelWait();return expand({box:s.region})}
        if(s.play){cancelWait();return findPlay(s.play)}
        if(Date.now()>=until){cancelWait();return status()}
        if(!waitId)say('Waiting for Miruro to load the player…',6100);
        waitId=setTimeout(attempt,400);
      }
      attempt();
    }
    function leave(){
      if(isStrm(activeBox)){
        ping(activeBox,false);
        if(ownsFocus(activeBox))activeBox.blur();
      }
      button.classList.remove('frame','connected');button.hidden=true;
      activeVideo=null;activeBox=null;restoreScreen();
      exitBrowser();
      point(visible(previousFocus)?previousFocus:null);
    }
    let wasFull=!!document.fullscreenElement;
    document.addEventListener('fullscreenchange',()=>{
      const exited=wasFull&&!document.fullscreenElement;
      wasFull=!!document.fullscreenElement;
      if(exited&&closing){closing=false;return}
      if(document.fullscreenElement&&pendingFull&&!activeBox){exitBrowser();return}
      // Browsers can consume Escape themselves when exiting native full screen.
      if(exited && enabled && !view && (activeBox||location.pathname.startsWith('/watch/')))requestMenu();
    });
    function load(){
      try{return JSON.parse(localStorage.getItem('miruroRemote.recent.v1')||'[]').filter(r=>typeof r.path==='string'&&r.path.startsWith('/watch/')&&local(r.path)&&typeof r.name==='string').slice(0,10)} catch{return []}
    }
    function record(){
      if(!location.pathname.startsWith('/watch/'))return;
      const params=new URLSearchParams();
      for(const k of ['ep','episode','e','lang','audio']) {
        const val=new URLSearchParams(location.search).get(k);
        if(val && /^[a-z0-9._-]{1,20}$/i.test(val))params.set(k,val);
      }
      const path=location.pathname+(params.toString()?'?'+params:'');
      const name=(document.querySelector('h1')?.textContent?.trim() || document.title || location.pathname.split('/').pop()).replace(/\s*[·|–-]\s*Miruro.*$/i,'').slice(0,100);
      const recent=[{name,path},...load().filter(r=>r.path!==path)].slice(0,10);
      try{localStorage.setItem('miruroRemote.recent.v1',JSON.stringify(recent))}catch{}
    }
    const go=raw=>{const u=local(raw);if(u)location.assign(u.href)};
    function closeMenu(){
      qualityTarget=null;
      if(ccPending){clearTimeout(ccPending.timer);ccPending=null}
      dim.hidden=true;view='';dim.classList.remove('pick');ring.classList.remove('preview');
      previews=[];draw();
    }
    function select(i){
      index=(i+menu.length)%menu.length;
      Array.from(items.children).forEach((b,n)=>b.classList.toggle('on',n===index));
      items.children[index].scrollIntoView({block:'nearest'});
      if(view==='picker')preview();
    }
    function choose(i){const action=menu[i][1];closeMenu();action()}
    function panel(title,rows,detail,kind){
      cancelWait();
      dim.classList.toggle('pick',kind==='picker');
      ring.classList.toggle('preview',kind==='picker');
      if(kind!=='picker')previews=[];
      view=kind;menu=rows;note.hidden=true;dim.hidden=false;ring.hidden=true;$('#open').hidden=true;
      $('#sub').textContent=title;$('footer').textContent=detail;items.replaceChildren();
      rows.forEach(([name],n)=>{
        const b=document.createElement('button');b.textContent=name;
        b.onclick=()=>choose(n);
        if(kind==='picker')b.onpointerenter=()=>{if(view==='picker'&&index!==n)select(n)};
        items.append(b);
      });
      select(0);
      // Pull keyboard focus out of the embedded player so arrows work immediately.
      items.children[0].focus({preventScroll:true});
    }
    function recent(){
      const rows=load().map(r=>[r.name,()=>go(r.path)]);
      if (rows.length) rows.push(['Clear recent pages',()=>{try{localStorage.removeItem('miruroRemote.recent.v1')}catch{}recent()}]);
      rows.push(['Back to menu',openMenu]);
      panel('Recently opened',rows,'Last 10 watch links on this device. Miruro controls playback progress.','recent');
    }
    function titles(){
      const rows=[],seen=new Set();
      for(const a of list('a[href]')){
        const u=local(a.href), match=u?.pathname.match(/^\/(info|watch)\/([^/]+)/);
        if (!match || seen.has(match[2]))continue;
        const name=(a.querySelector('img')?.alt || a.title || a.getAttribute('aria-label') || a.innerText.trim().split('\n')[0] || u.pathname.split('/').pop().replace(/-/g,' ')).trim();
        if(!name) continue;
        seen.add(match[2]);rows.push([name.slice(0,105),()=>go(u)]);
      }
      if(!rows.length)return say('No titles found yet. Wait for Miruro to load or use the page.');
      panel('Titles on this page',rows,'↑ ↓  Choose a title     OK  Open     Back  Menu','titles');
    }
    function search(){
      const field=()=>list('input[type=search],input[placeholder*="search" i],input[aria-label*="search" i],input[name="q"],input[name="search"]').find(edit);
      const focus=()=>{const el=field();if(!el)return false;point(el);activate(el);return true};
      if(focus())return;
      const link=controls().find(el=>/search/i.test([el.title,el.getAttribute('aria-label'),el.getAttribute('href'),el.innerText?.trim().slice(0,15)].join(' ')) || el.querySelector('svg.lucide-search,[data-icon=search]'));
      if(!link)return say('Search field unavailable. Select the search icon on the page.');
      activate(link);setTimeout(focus,400);
    }
    function sizeOf(box){
      const r=box.getBoundingClientRect();
      return Math.round(r.width)+' × '+Math.round(r.height);
    }
    function frameName(f){
      if(f.region)return 'Page layout';
      try{
        const u=new URL(f.box.getAttribute('src')||'',location.href);
        if(!f.box.getAttribute('src')||!/^https?:$/.test(u.protocol))return 'Embedded frame';
        return u.hostname;
      }catch{return 'Embedded frame'}
    }
    let previews=[];
    function preview(){
      const f=previews[index];
      if(!f?.box?.isConnected){ring.hidden=true;return}
      const r=f.box.getBoundingClientRect();
      const x=Math.max(8,r.left+7),y=Math.max(8,r.top+7);
      Object.assign(ring.style,{left:x+'px',top:y+'px',width:Math.max(0,Math.min(innerWidth-8,r.right-7)-x)+'px',
        height:Math.max(0,Math.min(innerHeight-8,r.bottom-7)-y)+'px'});
      ring.hidden=false;
      $('footer').textContent=frameName(f)+'\n↑ ↓  Preview     OK  Expand     Esc  Cancel';
    }
    function picker(){
      const s=scan();
      if(!s.options.length)return status();
      previews=s.options;
      const rows=previews.map((f,i)=>[(f.region?'Page area':'Frame '+(s.frames.indexOf(f)+1))+'   ·   '+sizeOf(f.box),()=>expand(f)]);
      panel('Choose player',rows,'','picker');
    }
    function startupTimes(){
      const nav=performance.getEntriesByType?.('navigation')?.[0];
      const seconds=ms=>(ms/1000).toFixed(1)+'s';
      return (nav?.responseStart?'First byte '+seconds(nav.responseStart)+'  •  ':'')+
        'Remote ready '+seconds(readyAt);
    }
    function status(){
      const s=scan(), v=s.best?.v;
      diagnosticBox=null;
      let info,rows=[];
      if(v){
        const state=['No data','Metadata loaded','Current frame','Buffered','Ready'][v.readyState];
        const err=['','Stopped','Network error','Decode error','Unsupported source'][v.error?.code];
        info=s.best.where+'  •  '+(err||state)+'  •  '+v.videoWidth+' × '+v.videoHeight+'  •  '+(v.paused?'Paused':'Playing')+qualityText(quality(v));
        rows.push(['Full-screen player',startPlayer]);
      }else if(isStrm(s.candidate?.box)){
        diagnosticBox=s.candidate.box;
        window.dispatchEvent(new Event('mr-check-player-access'));
        info=playbackState(diagnosticBox);
        rows.push(['Full-screen video',startPlayer]);
      }else if(s.candidate){
        const r=s.candidate.el.getBoundingClientRect();
        info=frameName(s.candidate)+'  •  '+sizeOf(s.candidate.box)+'\n'+
          (s.candidate.doc?'No video inside yet.':'Only the embedded player can control playback.');
        rows.push(['Full-screen video',startPlayer]);
      }else if(s.region){
        const r=s.region.getBoundingClientRect();
        info='Player area  •  '+Math.round(r.width)+' × '+Math.round(r.height)+'\nUse Miruro’s controls for playback.';
        rows.push(['Expand player area',startPlayer]);
      }else if(s.play){
        info='Play button found. Select it to load the episode.';
        rows.push(['Go to Play button',()=>findPlay(s.play)]);
      }else{
        info=s.count?'Video is hidden or has no size.':'No player detected. Check the episode and server on Miruro.';
        rows.push(['Look for player again',startPlayer]);
      }
      if(!diagnosticBox)info+='\n'+awake.label()+'\n'+s.count+' video elements  •  '+s.frames.length+' visible frames  •  '+blocked+' blocked links or pop-ups';
      if(location.pathname==='/'&&!diagnosticBox)info+='\n'+startupTimes();
      if(s.options.length)rows.push(['Choose player',picker]);
      rows.push(['Return to page',()=>{}],['Check again',status],['Reload page',()=>location.reload()],['Back to menu',openMenu]);
      panel('Playback check  /  v0.1.18',rows,info,'status');
      if(diagnosticBox)ping(diagnosticBox);
    }
    function openMenu(){
      const rows=[['Use Miruro page',()=>{if(!visible(target))move(1,0)}],['Search Miruro',search],['Titles on this page',titles]];
      if(location.pathname.startsWith('/info/'))rows.push(['Open watch page',()=>go(location.pathname.replace(/^\/info\//,'/watch/'))]);
      const s=scan();
      if(s.best)rows.unshift(['Full-screen player',startPlayer]);
      else if(s.candidate){
        ping(s.candidate.box);
        rows.unshift(['Full-screen video',startPlayer]);
      }
      else if(s.region)rows.unshift(['Expand player area',startPlayer]);
      else if(s.play)rows.unshift(['Go to Play button',()=>findPlay(s.play)]);
      else if(location.pathname.startsWith('/watch/'))rows.unshift(['Find episode player',startPlayer]);
      if(s.options.length&&!s.best)rows.splice(1,0,['Choose player',picker]);
      if(location.pathname.startsWith('/watch/'))rows.splice(1,0,['Subtitles',()=>subtitles()],['Video quality',()=>videoQuality()]);
      rows.push(['Recently opened',recent],['Trending',()=>go('/trending')],['Miruro home',()=>go('/')],['Previous page',()=>history.back()],['Playback check',status],['Use site controls',()=>{
        enabled=false;window.open=original;point(null);say('Site controls active. Press Back to restore Remote.',4000);
      }]);
      panel('miruro.cx   /   v0.1.18',rows,'↑ ↓  Browse     OK  Select     Esc or Back  Close','menu');
    }
    showRemote=()=>{
      if(!host.isConnected) document.documentElement.append(host);
      if(!enabled){enabled=true;window.open=guard}
      cancelWait();if(activeBox||document.fullscreenElement)leave();
      openMenu();
    };
    let hideButton;
    const button=$('#open');
    function reveal(){
      if(view||!enabled||document.fullscreenElement||button.classList.contains('frame'))return;
      button.hidden=false;
      clearTimeout(hideButton);
      hideButton=setTimeout(()=>button.hidden=true,3500);
    }
    window.addEventListener('pointermove',reveal,true);
    button.onclick=requestMenu;
    $('#dim').onclick=e=>{if(e.target===dim)closeMenu()};
    const keys={37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',13:'Enter',10009:'Back',27:'Back',8:'Back',415:'Play',19:'Pause',10252:'Toggle',413:'Stop',417:'Forward',412:'Rewind'};
    const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    onKey=e=>{
      const k=backKey(e)?'Back':keys[e.keyCode]||({MediaPlayPause:'Toggle'}[e.key]||e.key);
      if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
      if(edit(document.activeElement) && !view){
        if(k!=='Back'||e.keyCode===8)return;
        document.activeElement.blur();e.stopImmediatePropagation();e.preventDefault();
        if(location.pathname.startsWith('/watch/'))requestMenu();
        return;
      }
      if(!enabled && k!=='Back')return;
      if(!view && activeBox && isStrm(activeBox) && (e.key===' '||e.keyCode===32)){
        e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)sendCommand(activeBox,'toggle');return;
      }
      if(!arrows[k]&&!['Enter','Back','Play','Pause','Toggle','Stop','Forward','Rewind'].includes(k))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(e.repeat && ['Enter','Back','Toggle'].includes(k))return;
      if(!enabled)return requestMenu();
      if(view){
        if(k==='Back'||k==='ArrowLeft')return view==='menu'?closeMenu():openMenu();
        if(k==='ArrowUp'||k==='ArrowDown')return select(index+(k==='ArrowUp'?-1:1));
        if(k==='Enter'||k==='ArrowRight')choose(index);
        return;
      }
      if(k==='Back')return requestMenu();
      if(isStrm(activeBox)&&!activeVideo){
        if(k==='ArrowDown')return leave();
        const action=tvKeys[e.keyCode]||playerKeys[e.key]||({Toggle:'toggle',Play:'play',Pause:'pause',Stop:'stop',Forward:'next10',Rewind:'back10'})[k];
        if(action&&stateFor(activeBox)?.video)return sendCommand(activeBox,action);
        if(k==='Enter'){
          activeBox.focus({preventScroll:true});
          say('Using player controls. Try Space or click Play inside the episode.');
          return;
        }
      }
      if(activeBox&&!activeVideo){
        if(k==='ArrowDown'||k==='Stop')leave();
        else if(k==='Enter'&&activeBox.tagName==='IFRAME'){
          activeBox.focus({preventScroll:true});
          say('Player focused. Try Space to pause. Upper right opens Remote.',3600);
        }
        else say('Use the embedded player’s own controls.');
        return;
      }
      const v=activeVideo || ((document.fullscreenElement||['Play','Pause','Stop','Toggle','Forward','Rewind'].includes(k))?video():null);
      if(k==='Stop'){if(v)v.pause();leave();return}
      if(k==='Play'||k==='Pause'||k==='Toggle')return toggle(v,k.toLowerCase());
      if(k==='Forward'||k==='Rewind')return seek(v,k==='Forward'?10:-10);
      if(activeVideo || (document.fullscreenElement&&v)){
        if(k==='Enter')toggle(v);
        if(k==='ArrowLeft'||k==='ArrowRight')seek(v,k==='ArrowRight'?10:-10);
        if(k==='ArrowDown')leave();
        if(k==='ArrowUp' && v){const t=Math.floor(v.currentTime);say(Math.floor(t/60)+' min  '+t%60+' sec   •   '+(v.videoHeight?v.videoHeight+'p':'Loading'));}
        return;
      }
      if(k==='Enter')return visible(target)?activate(target):openMenu();
      if(arrows[k])move(...arrows[k]);
    };
    // One timer for route changes, media progress and the two-second bridge.
    let nextProgress=0,nextPoll=0;
    function update(){
      if(document.hidden)return;
      const now=performance.now();
      if(lastURL!==location.href){
        const prev=new URL(lastURL);
        if(prev.pathname!==location.pathname||prev.searchParams.get('ep')!==new URLSearchParams(location.search).get('ep'))episodeId++;
        lastURL=location.href;awake.stop();cancelWait();if(activeBox)leave();point(null);
        try{ccDirect.sync(null,'player')}catch{}
        players.clear();lastDeep=nextPoll=nextProgress=0;
        if(location.pathname.startsWith('/watch/'))setTimeout(record,1500);
      }
      if(activeBox&&(!activeBox.isConnected || (activeVideo&&!activeVideo.isConnected))){
        const replace=!activeBox.isConnected&&knownFrames.has(activeBox)&&enabled&&!view;
        leave();
        if(replace){
          const next=scan().candidate;
          if(isStrm(next?.box))expand(next);
        }
      }
      if(now>=nextProgress){
        nextProgress=now+950;
        if(activeBox && !activeVideo && (activeBox.tagName!=='IFRAME'||activeBox.contentDocument) && activeBox.isConnected){
          const found=scan(activeBox).best;
          if(found)activeVideo=found.v;
        }
        if(location.pathname.startsWith('/watch/'))awake.tick();
      }
      if(now>=nextPoll){nextPoll=now+1950;pollPlayer()}
      if(target||view==='picker')draw();
    }
    setInterval(update,500);
    if(location.pathname.startsWith('/watch/')){
      setTimeout(record,1800);
      pollPlayer();nextPoll=performance.now()+1950;
    }
    const readyAt=performance.now();
    if(pending)requestMenu();
    else {
      reveal();
      say('Miruro Remote 0.1.18     •     Esc or Back for menu',4200);
    }
  }
  // At interactive the DOM exists, even if the site's deferred scripts
  // are still downloading. Keep Back and Recently opened usable meanwhile.
  if(document.readyState==='loading')document.addEventListener('readystatechange',start,{once:true});else start();
})();

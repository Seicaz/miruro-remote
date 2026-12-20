function createHome({look,go,search,browse,say}) {
  const historyKey='miruroTV.continue.1', savedKey='miruroTV.saved.1', intent='miruroTV.resume';
  let element, rows=[], y=0, x=0, last='', lastAt=0, wasPaused=false, completed=false;
  const read=(key,fallback=[])=>{
    try {
      const items=JSON.parse(localStorage.getItem(key));
      if(Array.isArray(items)) return items.filter(item=>item&&typeof item.name==='string'&&
        typeof item.path==='string'&&item.path.startsWith('/watch/')&&
        new URL(item.path,location.origin).pathname.startsWith('/watch/')).slice(0,40);
    } catch {}
    return fallback;
  };
  const write=(key,list)=>{
    try {localStorage.setItem(key,JSON.stringify(list));return true} catch {return false}
  };
  const showId=path=>path.split('/')[2]?.split('?')[0];
  function current() {
    const q=new URLSearchParams(location.search), filtered=new URLSearchParams();
    for(const k of ['ep','episode','e','lang','audio']){
      const val=q.get(k);
      if(val&&/^[a-z0-9._-]{1,20}$/i.test(val))filtered.set(k,val);
    }
    const path=location.pathname+(filtered.toString()?'?'+filtered:'');
    const name=(document.querySelector('h1')?.textContent?.trim()||document.title||location.pathname.split('/').pop())
      .replace(/\s*[·|–-]\s*Miruro.*$/i,'').replace(/^Watch\s+/i,'').slice(0,104);
    const ep=filtered.get('ep')||filtered.get('episode')||filtered.get('e');
    return {path,name,episode:ep?'Episode '+ep:'Watch'};
  }
  const favorite=()=>read(savedKey).some(a=>showId(a.path)===showId(location.pathname));
  function toggle() {
    const item=current(), all=read(savedKey);
    const kept=all.filter(a=>showId(a.path)!==showId(item.path));
    const adding=kept.length===all.length;
    if(adding&&kept.length>=40)return say('40 favorites saved. Remove one to add another.');
    if(adding)kept.unshift(item);
    say(write(savedKey,kept)?(adding?'Added to favorites':'Removed from favorites'):'Storage unavailable');
  }
  let pending;
  try {
    pending=JSON.parse(sessionStorage.getItem(intent));
    sessionStorage.removeItem(intent);
  } catch {}
  function progress(position,duration,paused,seek) {
    if(!location.pathname.startsWith('/watch/')||!Number.isFinite(duration)||duration<30||
       !Number.isFinite(position)||position<0||position>duration)return;
    if(pending) {
      const item=pending;
      if(current().path===item.path&&Math.abs(duration-item.duration)<3&&
        Date.now()-item.at<90000&&Number.isFinite(item.time)&&item.time>=5&&item.time<duration-5){
        pending=null;
        if(position<8){seek(item.time);return}
      } else if(Date.now()-item.at>=90000)pending=null;
    }
    if(position<5)return;
    const ending=duration-position<=5;
    if(last===location.href&&ending===completed&&(ending||
      (Date.now()-lastAt<10000&&(!paused||wasPaused))))return;
    const item=current();
    const keep=read(historyKey).filter(a=>showId(a.path)!==showId(item.path));
    if(!ending)keep.unshift({...item,time:Math.floor(position),duration:Math.floor(duration)});
    write(historyKey,keep.slice(0,12));
    last=location.href;lastAt=Date.now();completed=ending;wasPaused=paused;
  }
  const clock=t=>Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
  let inertBody;
  function close(){
    if(inertBody){inertBody.inert=false;inertBody=null}
    element?.remove();element=null;rows=[];x=y=0;
  }
  function select(row,col) {
    const prev=rows[y]?.[x];
    if(prev)prev.classList.remove('active');
    y=Math.max(0,Math.min(rows.length-1,row));
    const rail=rows[y];
    x=Math.max(0,Math.min(rail.length-1,col));
    const next=rail[x];
    next.classList.add('active');
    next.focus({preventScroll:true});
    const wrap=next.parentElement;
    if(next.offsetLeft<wrap.scrollLeft)wrap.scrollLeft=next.offsetLeft;
    else if(next.offsetLeft+next.offsetWidth>wrap.scrollLeft+wrap.clientWidth)
      wrap.scrollLeft=next.offsetLeft+next.offsetWidth-wrap.clientWidth;
  }
  function restore(){
    if(element&&!element.isConnected){
      document.documentElement.append(element);
      rows[y]?.[x]?.focus({preventScroll:true});
    }
  }
  function key(e) {
    restore();
    if(!element)return false;
    const k=({13:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',
      27:'Escape',8:'Escape',10009:'Escape'})[e.keyCode||e.which]||(['OK','Select','NumpadEnter'].includes(e.key)?'Enter':e.key);
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter','Escape','Back','BrowserBack','GoBack'].includes(k))return false;
    e.stopImmediatePropagation();e.preventDefault();
    if(k.startsWith('Arrow')){
      if(k==='ArrowUp'||k==='ArrowDown')select(y+(k==='ArrowUp'?-1:1),x);
      else select(y,x+(k==='ArrowLeft'?-1:1));
    } else if(!e.repeat) {
      if(k==='Enter')rows[y][x].click();else{close();browse()}
    }
    return true;
  }
  function show(){
    close();
    if('inert' in document.body&&!document.body.inert){
      inertBody=document.body;inertBody.inert=true;
    }
    element=document.createElement('div');
    element.id='miruro-tv-home';
    element.style.cssText='all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important';
    const root=element.attachShadow({mode:'open'});
    const recent=read(historyKey).filter(a=>Number.isFinite(a.time)&&a.time>0&&a.duration>a.time);
    const saved=read(savedKey);
    const empty=!recent.length&&!saved.length;
    root.innerHTML=`<style>${look.css}</style><main class="${empty?'new':''}">
      <header><img alt="" src="${look.logo}">Miruro <b>TV</b></header>
      <div id="hero"><h1>What’s on tonight?</h1><nav></nav></div>
      <section></section>
      <footer><strong>↑ ↓ ← →</strong> Move <strong>OK</strong> Select <strong>Back</strong> Show website <span style="margin-left:auto">v${look.version}</span></footer>
    </main>`;
    document.documentElement.append(element);
    function button(parent,handle){
      const b=document.createElement('button');
      b.onclick=()=>{close();handle()};
      parent.append(b);
      return b;
    }
    const nav=root.querySelector('nav');
    button(nav,browse).innerHTML='<svg viewBox="0 0 24 24"><path d="M5 3v18l15-9Z" fill="currentColor"/></svg>Browse Miruro';
    button(nav,search).innerHTML='<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" fill="none"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>Search';
    rows.push([...nav.children]);
    const section=root.querySelector('section');
    if(empty)section.innerHTML='<h2>Your library</h2><p>Start an episode to see it here. Press <b>Back</b> on the episode page and choose <b>Add to favorites</b> to save a series.</p>';
    function addRail(label,items,resume){
      if(!items.length)return;
      const title=document.createElement('h2');title.textContent=label;
      const rail=document.createElement('div');rail.className='rail';
      section.append(title,rail);
      for(const item of items){
        const b=button(rail,()=>{
          if(resume)try{sessionStorage.setItem(intent,JSON.stringify({...item,at:Date.now()}))}catch{}
          go(item.path);
        });
        const name=document.createElement('span'), sub=document.createElement('small');
        name.textContent=item.name;
        sub.textContent=(item.episode||'Watch')+(resume?'   ·   '+clock(item.time)+' / '+clock(item.duration):'');
        b.append(name,sub);
        if(resume){
          const p=document.createElement('i');p.style.width=100*item.time/item.duration+'%';b.append(p);
        }
      }
      rows.push([...rail.children]);
    }
    addRail('Continue watching',recent,true);
    addRail('Favorites',saved,false);
    select(0,0);
  }
  return {favorite,toggle,progress,key,show,restore,open:()=>!!element};
}

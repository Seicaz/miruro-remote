function createNavigation({local,point,target,visible,edit,canBrowse,say}) {
  const selector='a[href],button,input,textarea,select,summary,[role=button],[role=tab],[role=option],[role=link],[role=switch],[tabindex],video,[onclick],[data-episode],.cursor-pointer';
  const poster='a[href*="/info/"],a[href*="/watch/"],a[href*="/anime/"]';
  let cache, expires=0, retry, lastMove=-Infinity;
  const reset=()=>{cache=null};
  const cancel=()=>{clearTimeout(retry);retry=0};
  window.addEventListener('resize',reset);
  window.addEventListener('scroll',reset,true);
  window.addEventListener('pagehide',()=>{reset();cancel()});
  // Reuse one set of positions while stepping across a row. No observer on
  // the poster grid, and no reads of every card's computed style per key.
  function positions() {
    const now=performance.now();
    if(cache&&now<expires&&cache.url===location.href)return cache.items;
    const items=[];
    for(const el of document.querySelectorAll(selector)){
      if(el.disabled||el.getAttribute('aria-disabled')==='true'||el.closest('[inert],[hidden],[aria-hidden=true]'))continue;
      const rect=el.getBoundingClientRect();
      if(rect.width<5||rect.height<5||rect.width*rect.height>innerWidth*innerHeight*1.2)continue;
      if(rect.bottom < -innerHeight || rect.top > innerHeight*2 ||
         rect.right < -innerWidth || rect.left > innerWidth*2)continue;
      if(el.matches('a[href]')){
        if(!local(el.href)||el.hasAttribute('download')||el.closest('a[href] a[href]'))continue;
      }else if(!el.matches('button,input,textarea,video,select,summary')&&el.closest('a[href],button'))continue;
      items.push({el,rect});
    }
    cache={url:location.href,items};expires=now+1200;
    return items;
  }
  function onScreen(r) {
    return r.bottom>10&&r.right>10&&r.left<innerWidth-10&&r.top<innerHeight-10;
  }
  function first(items) {
    let fallback;
    for(const {el,rect} of items) {
      if(!onScreen(rect))continue;
      if(el.matches(poster)&&visible(el))return el;
      if(!fallback&&visible(el))fallback=el;
    }
    return fallback;
  }
  function begin(){
    cancel();reset();
    const initial=location.href;
    let attempt=0;
    function focusWhenReady(){
      if(!canBrowse()||initial!==location.href)return;
      // A site search box may autofocus during hydration. Browsing is an
      // explicit request to leave text entry and use the direction pad.
      if(edit(document.activeElement))document.activeElement.blur();
      const card=Array.from(document.querySelectorAll(poster)).find(el=>
        local(el.href)&&!el.hasAttribute('download')&&onScreen(el.getBoundingClientRect())&&visible(el));
      if(card){
        point(card);
        say('OK opens the highlighted title     •     Back opens the menu',2600);
        return;
      }
      if(++attempt>=7){
        const el=first(positions());
        if(el)point(el);else say('No titles yet. Press Back for the remote menu.');
        return;
      }
      if(attempt===1)say('Waiting for titles…',1400);
      retry=setTimeout(focusWhenReady,Math.min(800,attempt*140));
    }
    focusWhenReady();
  }
  function move(dx,dy,repeat=false){
    cancel();
    const now=performance.now();
    if(repeat&&now-lastMove<95)return;
    lastMove=now;
    const current=target();
    if(!visible(current)){
      reset();
      const start=first(positions());
      if(start)point(start);else if(dy)scrollBy(0,dy*innerHeight*.6);
      return;
    }
    const a=current.getBoundingClientRect();
    const next=()=>{
      let best,score=Infinity;
      for(const {el,rect:b} of positions()){
        if(el===current||!el.isConnected)continue;
        const x=(b.left+b.right-a.left-a.right)/2,y=(b.top+b.bottom-a.top-a.bottom)/2;
        const forward=x*dx+y*dy,lateral=Math.abs(dx?y:x);
        if(forward<4)continue;
        const gap=Math.max(0,dx?Math.max(b.top-a.bottom,a.top-b.bottom):Math.max(b.left-a.right,a.left-b.right));
        // A nearer header search box above a card must not win a
        // horizontal move when another card is on the same row.
        const across=gap>0?(dx?innerWidth:innerHeight)*.3:0;
        const rank=forward+lateral*.65+gap*3+across;
        if(rank<score&&visible(el)){best=el;score=rank}
      }
      return best;
    };
    const reuse=cache&&now<expires;
    let best=next();
    if(!best&&reuse){reset();best=next()}
    if(best)point(best);
    else if(dy){scrollBy(0,dy*innerHeight*.65);point(null)}
  }
  function restore(){
    reset();cancel();
  }
  return {begin,move,restore,cancel};
}

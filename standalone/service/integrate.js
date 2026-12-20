'use strict';
// Keep the working module unchanged. Fail closed if an upstream edit changes
// any required hook, so an incompatible update can't replace the bundled copy.
const origins = ['https://www.miruro.cx', 'https://miruro.cx', 'https://strm.cx'];
const permitted = origin => origins.includes(origin);
function version(text) {
  const match = /^\/\/ Miruro Remote (\d+)\.(\d+)\.(\d+) /.exec(text);
  if (!match || !text.trim().endsWith('})();')) throw Error('Invalid remote');
  return match.slice(1).map(Number);
}
function newer(text, current) {
  const [major, minor, patch] = version(text);
  const [a, b, c] = version(current);
  return major === a && (minor > b || (minor === b && patch > c));
}
function adapt(source, assets) {
  const number = version(source).join('.');
  function change(anchor, replacement) {
    if (source.split(anchor).length !== 2) throw Error('Remote hook changed — ' + anchor);
    source = source.replace(anchor, () => replacement);
  }
  change('position:Math.floor(v?.currentTime||0),',
    'duration:Math.floor(v?.duration||0),position:Math.floor(v?.currentTime||0),');
  const command = "      if(peer!==e.origin||m.type!=='command'||!expanded)return;";
  change(command, `      if(peer===e.origin&&m.type==='resume'){
        const v=media();
        if(v&&v.readyState>=1&&Number.isFinite(v.duration)&&Number.isFinite(m.seconds)&&
          m.seconds>=5&&m.seconds<v.duration&&v.currentTime<8) v.currentTime=m.seconds;
        return;
      }
${command}`);
  const direct = "        if(v?.tagName!=='VIDEO')return;";
  change(direct, `${direct}
        if(!v.error&&v.readyState>=1&&eligible(v))
          shelf.progress(v.currentTime,v.duration,v.paused,t=>{v.currentTime=t});`);
  change('      awake.frame(box,c);', `      awake.frame(box,c);
      if(c.video&&!c.error&&(!activeBox||activeBox===box))
        shelf.progress(c.position,m.duration,c.paused,seconds=>{
          box.contentWindow?.postMessage({channel,type:'resume',seconds},strm);
        });`);
  if (typeof assets.nav !== 'string') throw Error('Missing TV navigation');
  const first = '    function move(dx,dy){', end = '    function activate(el){';
  if (source.split(first).length !== 2 || source.split(end).length !== 2 || source.indexOf(first)>=source.indexOf(end))
    throw Error('Navigation hooks changed');
  change(source.slice(source.indexOf(first),source.indexOf(end)), `    function move(dx,dy,repeat){navigation.move(dx,dy,repeat)}
`);
  change('    function closeMenu(){', `    const navigation=(${assets.nav})({
      local,point,visible,edit,say,target:()=>target,canBrowse:()=>enabled&&!view&&!activeBox&&!shelf.open()
    });
    const shelf=(${assets.ui})({
      look:${JSON.stringify(assets.look)},go,search,browse:navigation.begin,say
    });
    function closeMenu(){`);
  change("      rows.push(['Recently opened',recent]", `      if(location.pathname.startsWith('/watch/'))
        rows.push([shelf.favorite()?'Remove from favorites':'Add to favorites',shelf.toggle]);
      rows.push(['Miruro TV home',()=>location.pathname==='/'?shelf.show():go('/')]);
      rows.push(['Recently opened',recent]`);
  change("['Miruro home',()=>go('/')],", '');
  change("panel('miruro.cx   /   v" + number + "'", "panel('Miruro TV   /   Remote v" + number + "'");
  change('    onKey=e=>{', `    onKey=e=>{
      if(shelf.key(e))return;
      navigation.cancel();`);
  change('if(arrows[k])move(...arrows[k]);','if(arrows[k])move(...arrows[k],e.repeat);');
  change('const k=backKey(e)?\'Back\':keys[e.keyCode]||',
    "const k=backKey(e)?'Back':keys[e.keyCode||e.which]||({OK:'Enter',Select:'Enter',NumpadEnter:'Enter'}[e.key])||");
  // An SPA route change or hydration can remove the overlay host without
  // removing the listeners. Reuse them and never start a second set of timers.
  change('  function start(){', `  let restoreTVView;
  function start(){
    if(restoreTVView){restoreTVView();return}`);
  change('    const readyAt=performance.now();', `    const readyAt=performance.now();
    host.setAttribute('data-tv-input','active');
    restoreTVView=()=>{
      if(!host.isConnected)document.documentElement.append(host);
      shelf.restore();
    };
    window.addEventListener('pageshow',restoreTVView);`);
  change('      if(document.hidden)return;', `      if(document.hidden)return;
      if(restoreTVView)restoreTVView();`);
  change('lastURL=location.href;awake.stop();','lastURL=location.href;navigation.restore();awake.stop();');
  change('  if(document.readyState===\'loading\')document.addEventListener', `  window.addEventListener('miruro-tv-restore',start);
  window.addEventListener('load',start,{once:true});
  if(document.readyState==='loading')document.addEventListener`);
  change('    if(pending)requestMenu();', `    if(!pending&&['/','/home','/home/'].includes(location.pathname))shelf.show();
    else if(pending)requestMenu();`);
  change("      say('Miruro Remote " + number + "     •     Esc or Back for menu',4200);",
    "      say('Miruro TV " + assets.look.version + "     •     Back for menu',3200);");
  // Avoid full-document player discovery on catalog pages.
  change("      const s=scan();\n      if(s.best)rows.unshift", `      const s=location.pathname.startsWith('/watch/')||document.querySelector('video,strmcx-embed')?scan():{options:[]};
      if(s.best)rows.unshift`);
  change("el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});", `const before=el.getBoundingClientRect();
        if(before.left<8||before.top<8||before.bottom>innerHeight-8||before.right>innerWidth-8)
          el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'});`);
  change("el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});","el.scrollIntoView({block:'center',inline:'nearest',behavior:'auto'});");
  return `(()=>{if(!${JSON.stringify(origins)}.includes(location.origin))return;\n${source}\n})();`;
}
module.exports = { adapt, newer, permitted };

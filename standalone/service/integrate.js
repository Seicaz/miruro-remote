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
  change('    function closeMenu(){', `    const shelf=(${assets.ui})({
      look:${JSON.stringify(assets.look)},go,search,browse:()=>move(1,0),say
    });
    function closeMenu(){`);
  change("      rows.push(['Recently opened',recent]", `      if(location.pathname.startsWith('/watch/'))
        rows.push([shelf.favorite()?'Remove from favorites':'Add to favorites',shelf.toggle]);
      rows.push(['Miruro TV home',()=>location.pathname==='/'?shelf.show():go('/')]);
      rows.push(['Recently opened',recent]`);
  change("['Miruro home',()=>go('/')],", '');
  change("panel('miruro.cx   /   v" + number + "'", "panel('Miruro TV   /   Remote v" + number + "'");
  change('    onKey=e=>{', '    onKey=e=>{\n      if(shelf.key(e))return;');
  change('    if(pending)requestMenu();', `    if(!pending&&location.pathname==='/')shelf.show();
    else if(pending)requestMenu();`);
  return `(()=>{if(!${JSON.stringify(origins)}.includes(location.origin))return;\n${source}\n})();`;
}
module.exports = { adapt, newer, permitted };

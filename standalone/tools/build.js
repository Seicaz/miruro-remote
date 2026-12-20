'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {Script} = require('node:vm');
const esbuild = require('esbuild');
const {adapt} = require('../service/integrate');
process.chdir(path.join(__dirname, '..'));
const version = require('../package.json').version;
const read = file => fs.readFileSync(file,'utf8');
const image = name => 'data:image/svg+xml;base64,' + fs.readFileSync('app/'+name+'.svg').toString('base64');
const assets = {
  remote: read('../miruro.js'), ui: read('web/home.js').trim(), nav: read('web/navigation.js').trim(),
  look: {version, css: read('web/home.css').replace('NIGHT_ART',image('night')), logo: image('mark')}
};
const dir='dist/widget';
async function build() {
  const remote=adapt(assets.remote,assets);
  new Script(remote);
  fs.rmSync('dist',{recursive:true,force:true});
  fs.mkdirSync(dir+'/service',{recursive:true});
  for(const file of ['config.xml','mark.svg','night.svg','icon.png','index.html','boot.js'])
    fs.copyFileSync('app/'+file,dir+'/'+file);
  fs.writeFileSync('dist/remote-test.js',remote);
  const notices=['Miruro TV '+version+' — Unofficial community app.\nDeveloper-mode launch inspired by TizenBrew (https://github.com/reisxd/TizenBrew).'];
  for(const name of ['adbhost','chrome-remote-interface','ws']){
    const base=path.dirname(require.resolve(name+'/package.json',{paths:[path.dirname(require.resolve('chrome-remote-interface'))]}));
    notices.push(name+' '+JSON.parse(read(path.join(base,'package.json'))).version+'\n'+read(path.join(base,'LICENSE')));
  }
  fs.writeFileSync(dir+'/NOTICE.txt',notices.join('\n\n'));
  fs.copyFileSync('service/index.js',dir+'/service/index.js');
  await esbuild.build({
    entryPoints:['service/engine.js'],outfile:dir+'/service/engine.js',bundle:true,platform:'node',
    target:'node10',format:'cjs',external:['bufferutil','utf-8-validate'],
    plugins:[{name:'tv-bundle',setup(builder){
      builder.onResolve({filter:/^tv-assets$/},()=>({path:'source',namespace:'tv'}));
      builder.onLoad({filter:/.*/,namespace:'tv'},()=>({loader:'json',contents:JSON.stringify(assets)}));
      // No generated protocol methods. Only client.send and client.on are used.
      builder.onLoad({filter:/chrome-remote-interface[\\/]lib[\\/]protocol\.json$/},
        ()=>({loader:'json',contents:'{"domains":[]}'}));
      // Scope adbhost 0.0.2's implicit global to the handler for strict mode.
      builder.onLoad({filter:/adbhost[\\/]lib[\\/]client\.js$/},args=>({
        contents:read(args.path).replace('  packet = this._packet;', '  var packet = this._packet;')
      }));
    }}]
  });
  execFileSync('python3',['tools/pack.py',version],{stdio:'inherit'});
}
build().catch(e=>{console.error(e);process.exitCode=1});

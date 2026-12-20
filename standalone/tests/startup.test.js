'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {runInNewContext} = require('node:vm');
const crypto = require('node:crypto');
const fs = require('node:fs');
const read = name => fs.readFileSync('dist/widget/'+name,'utf8');
const APP='MiroTvJ7Q1.MiruroTV', HELPER='MiroTvJ7Q1.Companion';
function Data(key,value) { this.key=key; this.value=value; }
function Control(operation,uri,mime,category,data) { this.operation=operation; this.data=data; }

// Run both ends of the packaged startup protocol in separate JS contexts.
// Substitute only Tizen APIs, the clock, and the TV-only engine.
function television(options={}) {
  let now=1800000000000, active, listen, request, started=false;
  const storage=new Map(), service={}, log=[], starts=[];
  const engine={async start(updates,report) {
    starts.push(updates);
    await Promise.resolve();
    if (options.wrongHost) return report('setup');
    report('restart');
    await Promise.resolve();
    assert.equal(active.exited,true,'first window should close before the relaunch');
    report('attaching');report('installing');report('ready');
  },stop(){}};
  const tizen={
    ApplicationControlData:Data,
    application:{getCurrentApplication:()=>({getRequestedAppControl:()=>request})},
    messageport:{
      requestTrustedLocalMessagePort(name){
        if(options.noPorts)throw Error('unsupported');
        assert.equal(name,'MiruroService');
        return {addMessagePortListener(fn){listen=fn}};
      },
      requestTrustedRemoteMessagePort(id,name){
        assert.equal(id,APP);assert.equal(name,'MiruroView');
        if(options.noPorts)throw Error('unsupported');
        return {sendMessage(items){if(!options.drop)active.reply(items,null)}};
      }
    }
  };
  runInNewContext(read('service/index.js'),{module:{exports:service},tizen,require(name){
    if(name==='crypto')return crypto;
    assert.equal(name,'./engine.js');
    if(options.badModule)throw SyntaxError('incompatible');
    return engine;
  }});
  function open() {
    const nodes={stage:{textContent:'v1.0.1 / Startup'},retry:{hidden:true,focus(){}},status:{},meter:{},hint:{}};
    const view=active={nodes,exited:false};
    const ui={
      ApplicationControlData:Data,ApplicationControl:Control,
      application:{
        getCurrentApplication:()=>({appInfo:{id:APP},exit(){view.exited=true}}),
        launchAppControl(control,id,ok,fail,callback){
          log.push('launch');assert.equal(id,HELPER);
          if(options.refuse || (options.simpleOnly && callback))return fail({name:'SecurityError'});
          request={callerAppId:options.foreign?'other':APP,appControl:control,
            replyResult(data){callback.onsuccess(data)}};
          if(!started){started=true;service.onStart()}
          if(!options.noRequest)service.onRequest();
          ok();
        }
      },
      tvinputdevice:{registerKey(){}},
      messageport:{
        requestTrustedLocalMessagePort(name){
          if(options.noPorts)throw Error('unsupported');
          assert.equal(name,'MiruroView');
          return {addMessagePortListener(fn){view.reply=fn}};
        },
        requestTrustedRemoteMessagePort(id,name){
          assert.equal(id,HELPER);assert.equal(name,'MiruroService');
          if(options.refuse || !started)throw new Error('not running');
          return {sendMessage(items){
            log.push('send');
            if(!options.drop && listen)listen(items,options.noSender?null:
              {appId:options.foreign?'other':APP,isTrusted:!options.untrusted});
          }};
        }
      }
    };
    runInNewContext(read('boot.js'),{
      document:{getElementById:id=>nodes[id],readyState:'complete'},tizen:ui,crypto:crypto.webcrypto,
      location:{replace(url){view.url=url}},
      localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
      window:{tizen:ui,addEventListener(k,f){view.key=f}},
      Date:{now:()=>now},setInterval(f){view.tick=f},clearInterval(){}
    });
    view.advance=ms=>{now+=ms;view.tick()};
    return view;
  }
  return {open,storage,starts,log};
}

for (const [scenario,options] of [
  ['silent message loss, AppControl only',{drop:true}],
  ['message API unavailable',{noPorts:true}],
  ['named ports without AppControl replies',{noRequest:true}],
  ['optional reply port omitted',{noSender:true,noRequest:true}],
  ['both transports responding',{}]
]) {
  test('startup succeeds with '+scenario,async()=>{
    const tv=television(options);
    const first=tv.open();
    assert.equal(tv.log[0],'launch');
    first.key({keyCode:406});
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(first.exited);
    assert.equal(tv.storage.get('tv.remoteUpdates'),'false');
    const second=tv.open();
    second.advance(400);
    assert.equal(second.url,'https://www.miruro.cx/');
    assert.equal(tv.storage.has('relaunch'),false);
    assert.deepEqual(tv.starts,[true]);
  });
}
test('untrusted, foreign or stale senders cannot start or navigate the app',()=>{
  for (const flags of [{foreign:true},{untrusted:true,noRequest:true}]){
    const tv=television(flags);
    const v=tv.open();
    v.reply([{key:'phase',value:'ready'},{key:'id',value:'a'.repeat(32)}],null);
    assert.equal(v.url,undefined);assert.equal(tv.starts.length,0);
  }
});
test('distinct diagnostics for rejected launch, missing port and missing reply',()=>{
  for (const [flags,code] of [[{drop:true,refuse:true},'S10'],[{noPorts:true,noRequest:true},'S11'],
    [{drop:true,noRequest:true},'S12']]) {
    const v=television(flags).open();
    v.advance(13000);
    assert.ok(v.nodes.stage.textContent.includes(code));
    assert.equal(v.nodes.retry.hidden,false);
  }
});
test('failures before and after loading the engine reach the launcher',async()=>{
  const load=television({badModule:true}).open();
  assert.match(load.nodes.stage.textContent,/S23/);
  const setup=television({wrongHost:true,drop:true}).open();
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(setup.nodes.stage.textContent,/S20/);
  assert.match(setup.nodes.status.textContent,/127\.0\.0\.1/);
});

test('retries a launch that rejects the result callback with a plain service launch',async()=>{
  const tv=television({simpleOnly:true,noRequest:true});
  const v=tv.open();
  assert.equal(tv.starts.length,0);
  v.advance(2800);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(v.exited,true);
  assert.equal(tv.open().url,'https://www.miruro.cx/');
  assert.deepEqual(tv.starts,[true]);
});

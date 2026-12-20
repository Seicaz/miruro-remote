'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {runInNewContext,Script} = require('node:vm');
const fs = require('node:fs');
const {EventEmitter} = require('node:events');
const read = file => fs.readFileSync(file,'utf8');
const {permitted,adapt,newer} = require('../service/integrate');
const remote = read('../miruro.js');
const ui=read('web/home.js').trim();
const look={};
const APP='MiroTvJ7Q1.MiruroTV', HELPER='MiroTvJ7Q1.Companion';

test('the packaged service can load with no source directory, network or Tizen runtime',()=>{
  const service=require('../dist/widget/service/index.js');
  assert.equal(typeof service.onStart,'function');
  assert.equal(typeof service.onStop,'function');
  new Script(read('dist/remote-test.js'));
  assert.match(read('dist/widget/service/index.js'),/Miruro TV home/);
});

test('updates require a higher compatible release and all adapter hooks',()=>{
  const current = remote.match(/Miruro Remote (\d+\.\d+\.\d+)/)[1];
  const [a,b,c]=current.split('.').map(Number);
  const next=remote.replaceAll(current,[a,b,c+1].join('.'));
  assert.ok(newer(next,remote));
  assert.ok(!newer(remote,next));
  assert.ok(!newer(remote,remote));
  assert.ok(!newer(remote.replace(current,[a+1,b,c].join('.')),remote));
  assert.throws(()=>newer('<html>',remote));
  assert.throws(()=>adapt(next.replace('awake.frame(box,c);',''),{ui,look}),/hook changed/);
  new Script(adapt(next,{ui,look}));
});

test('remote only runs on the two site origins and the embedded player',()=>{
  for(const origin of ['http://miruro.cx','file://','https://strm.cx.example','https://miruro.cx:4433','https://x.miruro.cx']){
    assert.equal(permitted(origin),false);
    runInNewContext(read('dist/remote-test.js'),{location:{origin}});
  }
  for(const name of ['miruro.cx','www.miruro.cx','strm.cx'])assert.ok(permitted('https://'+name));
});

function launcher(storage) {
  const nodes = {retry:{hidden:true,focus(){}},status:{},meter:{},hint:{}};
  const state = {sent:[],exited:false,nodes};
  const sendMessage=items=>state.sent.push(Object.fromEntries(items.map(i=>[i.key,i.value])));
  const tizen={
    application:{getCurrentApplication:()=>({appInfo:{id:APP},exit(){state.exited=true}})},
    tvinputdevice:{registerKey(){}},
    messageport:{
      requestTrustedLocalMessagePort:name=>({addMessagePortListener(handler){state.reply=handler}}),
      requestTrustedRemoteMessagePort:(id,name)=>{
        assert.equal(id,HELPER);assert.equal(name,'MiruroService');return {sendMessage}
      }
    }
  };
  runInNewContext(read('dist/widget/boot.js'),{
    document:{getElementById:id=>nodes[id]}, tizen,
    location:{replace(url){state.url=url}},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    window:{tizen,addEventListener(k,f){state.key=f}},
    setInterval(f){state.poll=f},clearInterval(){}
  });
  state.message=(value,appId=HELPER,isTrusted=true)=>state.reply([{key:'phase',value}],{appId,isTrusted});
  return state;
}
test('trusted relaunch handshake, no restart loop, local update preference',()=>{
  const storage=new Map();
  const first=launcher(storage);
  assert.equal(first.sent[0].op,'start');
  first.message('ready',APP);first.message('ready',HELPER,false);
  assert.equal(first.url,undefined);
  first.key({keyCode:406});
  first.poll();
  assert.equal(first.sent.at(-1).updates,'no');
  first.message('restart');
  assert.equal(first.exited,true);
  const second=launcher(storage);
  assert.deepEqual(second.sent[0],{op:'status',updates:'no'});
  second.message('ready');
  assert.equal(second.url,'https://www.miruro.cx/');
  assert.equal(storage.has('relaunch'),false);
});
test('wrong Host PC IP shows a useful recovery screen',()=>{
  const s=launcher(new Map());
  s.message('setup');
  assert.match(s.nodes.status.textContent,/127\.0\.0\.1/);
  assert.equal(s.nodes.retry.hidden,false);
  assert.equal(s.url,undefined);
});

test('mock TV service starts only its own app from a trusted message',async()=>{
  let receive;
  const channel={addMessagePortListener(fn){receive=fn}};
  const tizen={application:{getAppInfo:()=>({packageId:'MiroTvJ7Q1'})},
    messageport:{requestTrustedLocalMessagePort(){return channel}}};
  const replies=[],commands=[],sent=[];
  const sender={appId:APP,isTrusted:true,sendMessage(items){replies.push(items[0].value)}};
  const client=Object.assign(new EventEmitter(),{
    async send(name,params){sent.push(name);return {result:{value:true}}},async close(){}
  });
  const mocks={
    'tv-assets':{ui,look,remote},'./integrate':require('../service/integrate'),
    os:{networkInterfaces(){return {}}},
    http:{get(url,cb){
      const res=Object.assign(new EventEmitter(),{statusCode:200,setEncoding(){}});
      queueMicrotask(()=>{cb(res);res.emit('data','{"device":{"developerMode":"1","developerIP":"127.0.0.1"}}');res.emit('end')});
      return new EventEmitter();
    }},
    adbhost:{createConnection(opts){
      const socket=Object.assign(new EventEmitter(),{end(){}});
      queueMicrotask(()=>socket.emit('connect'));
      return {_stream:socket,createStream(command){
        commands.push(command);
        const stream=new EventEmitter();
        queueMicrotask(()=>stream.emit('data','debug port: 7011'));
        return stream;
      }};
    }},
    'chrome-remote-interface':async opts=>{
      assert.equal(opts.host,'127.0.0.1');
      assert.equal(opts.port,7011);
      assert.throws(()=>opts.target([{url:'https://miruro.cx/index.html',webSocketDebuggerUrl:'ws://127.0.0.1:7011/page'}]));
      opts.target([{title:'Miruro TV',url:'file:///widget/index.html',webSocketDebuggerUrl:'ws://127.0.0.1:7011/page'}]);
      return client;
    }
  };
  const service={};
  runInNewContext(read('service/index.js'),{module:{exports:service},require:name=>mocks[name]||require(name),
    tizen,setTimeout:(fn,time)=>{if(time<1500)queueMicrotask(fn)},clearTimeout(){}});
  service.onStart();
  const start=[{key:'op',value:'start'},{key:'updates',value:'no'}];
  receive(start,{...sender,isTrusted:false});receive(start,{...sender,appId:'other'});
  assert.equal(replies.length,0);
  receive(start,sender);
  await new Promise(resolve=>setImmediate(resolve));
  receive([{key:'op',value:'status'}],sender);
  assert.deepEqual(replies,['restart','ready']);
  assert.deepEqual(commands,['shell:0 debug '+APP]);
  assert.deepEqual(sent,['Runtime.evaluate','Page.addScriptToEvaluateOnNewDocument']);
  service.onStop();
});

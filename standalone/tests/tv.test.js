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
const look={version:require('../package.json').version};
const nav=read('web/navigation.js').trim();
const APP='MiroTvJ7Q1.MiruroTV', HELPER='MiroTvJ7Q1.Companion';

test('the packaged service can load with no source directory, network or Tizen runtime',()=>{
  const service=require('../dist/widget/service/index.js');
  assert.equal(typeof service.onStart,'function');
  assert.equal(typeof service.onStop,'function');
  new Script(read('dist/remote-test.js'));
  assert.equal(typeof service.onRequest,'function');
  assert.match(read('dist/widget/service/engine.js'),/Miruro TV home/);
  const engine = require('../dist/widget/service/engine.js');
  assert.equal(typeof engine.start, 'function');
  assert.equal(typeof engine.stop, 'function');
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
  assert.throws(()=>adapt(next.replace('awake.frame(box,c);',''),{ui,look,nav}),/hook changed/);
  new Script(adapt(next,{ui,look,nav}));
});

test('remote only runs on the two site origins and the embedded player',()=>{
  for(const origin of ['http://miruro.cx','file://','https://strm.cx.example','https://miruro.cx:4433','https://x.miruro.cx']){
    assert.equal(permitted(origin),false);
    runInNewContext(read('dist/remote-test.js'),{location:{origin}});
  }
  for(const name of ['miruro.cx','www.miruro.cx','strm.cx'])assert.ok(permitted('https://'+name));
});


test('the TV engine reopens only its own window and installs the player adapter',async()=>{
  const replies=[],commands=[],sent=[];
  const client=Object.assign(new EventEmitter(),{
    async send(name,params){sent.push(name);return {result:{value:true}}},async close(){}
  });
  const mocks={
    'tv-assets':{ui,look,nav,remote},'./integrate':require('../service/integrate'),'./controls':require('../service/controls'),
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
  const container={exports:{}};
  runInNewContext(read('service/engine.js'),{module:container,require:name=>mocks[name]||require(name),
    setTimeout:(fn,time)=>{if(time<1500)queueMicrotask(fn)},clearTimeout(){}});
  await container.exports.start(false, phase=>replies.push(phase));
  assert.deepEqual(replies,['restart','attaching','installing','ready']);
  assert.deepEqual(commands,['shell:0 debug '+APP]);
  assert.deepEqual(sent,['Runtime.evaluate','Page.enable','Page.addScriptToEvaluateOnNewDocument','Runtime.enable']);
  container.exports.stop();
});

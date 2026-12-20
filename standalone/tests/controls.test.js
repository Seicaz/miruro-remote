'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {runInNewContext} = require('node:vm');
const {install} = require('../service/controls');
const flush=()=>new Promise(done=>setImmediate(done));
const site='https://miruro.cx', player='https://strm.cx';

function mockClient({origin=site,noEarly=false,failUpdate=false}={}) {
  const client = new EventEmitter();
  client.runs=[];
  client.active=new Set();
  client.probes=0;
  client.send=async (method,params={})=>{
    if(method==='Page.addScriptToEvaluateOnNewDocument'){
      if(noEarly)throw Error('unsupported');
      // Reproduce a registered script that never ran on navigation.
      return {identifier:'accepted'};
    }
    if(method!=='Runtime.evaluate')return {};
    if(params.expression==='bundled'||params.expression==='update'){
      client.runs.push([params.contextId,params.expression]);
      if(params.expression==='update'&&failUpdate)return {exceptionDetails:{}};
      client.active.add(params.contextId);
      return {result:{type:'undefined'}};
    }
    client.probes++;
    const self={},top=origin===player?{}:self;
    const active=client.active.has(params.contextId);
    const window={__mrRemote01:active,__mrStrm014:active};
    const value=runInNewContext(params.expression,{self,top,parent:top,window,
      location:{origin},document:{readyState:'complete',getElementById(){return {hasAttribute:()=>true}}}});
    return {result:{value}};
  };
  client.context=(id,origin,main=true)=>client.emit('Runtime.executionContextCreated',
    {context:{id,origin,auxData:{isDefault:main}}});
  return client;
}

test('registration succeeds but site script is missing, recover once on the default site context',async()=>{
  const c=mockClient();
  await install(c,'bundled');
  c.context(3,site);await flush();
  c.context(3,site);await flush();
  assert.deepEqual(c.runs,[[3,'bundled']]);
  c.emit('disconnect');
});

test('missing context event is covered by DOM readiness, disconnect stops checks',async()=>{
  const c=mockClient();
  await install(c,'bundled');
  c.emit('Page.domContentEventFired');await flush();
  c.emit('Page.loadEventFired');await flush();
  assert.deepEqual(c.runs,[[undefined,'bundled']]);
  c.emit('disconnect');
  c.context(7,site);await flush();
  assert.equal(c.probes,2);
});

test('embedded video still gets the controls on a Runtime-only engine',async()=>{
  const c=mockClient({origin:player,noEarly:true});
  await install(c,'bundled');
  c.context(8,player);await flush();
  assert.deepEqual(c.runs,[[8,'bundled']]);c.emit('disconnect');
});

test('never deliver to isolated worlds, external pages or the local widget',async()=>{
  const c=mockClient({origin:'file://'});
  await install(c,'bundled','update');
  c.context(7,site,false);c.context(8,'https://other.example');await flush();
  assert.equal(c.probes,0);
  c.emit('Page.domContentEventFired');await flush();
  assert.deepEqual(c.runs,[]);c.emit('disconnect');
});

test('use the packaged fallback if the compatible update throws',async()=>{
  const c=mockClient({failUpdate:true});
  await install(c,'bundled','update');
  c.context(4,site);await flush();
  assert.deepEqual(c.runs,[[4,'update'],[4,'bundled']]);c.emit('disconnect');
});

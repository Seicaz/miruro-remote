'use strict';
// The companion handles this package only. No network listener, command API,
// external app selection, or requests from the hosted website.
const adb = require('adbhost');
const cdp = require('chrome-remote-interface');
const http = require('http');
const https = require('https');
const os = require('os');
const {URL} = require('url');
const { adapt, newer, permitted } = require('./integrate');
const assets = require('tv-assets');
const APP = 'MiroTvJ7Q1.MiruroTV';
const PACKAGE = 'MiroTvJ7Q1';
const LOCAL = '127.0.0.1';
const pause = ms => new Promise(done => setTimeout(done, ms));
const bundled = adapt(assets.remote, assets);
let channel, session, phase = 'idle';

function get(transport, url, limit, timeout) {
  return new Promise((resolve, reject) => {
    const request = transport.get(url, res => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('Unavailable')); return; }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {
        body += chunk;
        if (body.length > limit) request.destroy(new Error('Oversize response'));
      });
      res.on('error', reject);
      res.on('end', () => resolve(body));
    });
    const timer = setTimeout(() => request.destroy(new Error('Timed out')), timeout);
    request.on('close', () => clearTimeout(timer));
    request.on('error', reject);
  });
}
async function enabled() {
  try {
    const data = JSON.parse(await get(http, 'http://127.0.0.1:8001/api/v2/', 100000, 1500)).device;
    if (!data || data.developerMode == null || !data.developerIP) return true;
    return ['1','true'].includes(String(data.developerMode)) && [LOCAL, '1.0.0.127'].includes(data.developerIP);
  } catch (_) {
    // Some firmware omits the status endpoint. The local TV SDK connection
    // still requires Developer Mode and the TV's Host PC setting.
    return true;
  }
}
async function update() {
  try {
    const source = await get(https,
      'https://raw.githubusercontent.com/Seicaz/miruro-remote/main/miruro.js', 220000, 3000);
    if (newer(source, assets.remote)) return adapt(source, assets);
  } catch (_) { /* Bundle remains usable offline or after an incompatible change. */ }
  return null;
}
function reopen() {
  // Fixed SDK launch for this widget, on this TV, after its first window exits.
  return new Promise((resolve, reject) => {
    const client = adb.createConnection({host: LOCAL, port: 26101});
    const socket = client._stream;
    let text = '', settled = false;
    const timer = setTimeout(() => finish(), 9000);
    function finish(port) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (port >= 1024 && port <= 65535) {
        setTimeout(() => socket.end(), 1000);
        resolve(port);
      } else { socket.destroy(); reject(new Error('TV launch unavailable')); }
    }
    socket.on('error', () => finish());
    socket.on('close', () => finish());
    socket.once('connect', () => {
      const stream = client.createStream('shell:0 debug MiroTvJ7Q1.MiruroTV');
      stream.on('error', () => finish());
      stream.on('data', chunk => {
        text += chunk.toString();
        const result = /debug[^:\r\n]*:\s*(\d{4,5})\b/i.exec(text);
        if (result) finish(Number(result[1]));
      });
    });
  });
}
function widgetTarget(list) {
  const target = list.find(t => t.webSocketDebuggerUrl &&
    /^(file|widget|app):\/\/.*\/index\.html([?#].*)?$/i.test(t.url) &&
    (t.title === 'Miruro TV' || t.url.includes('MiroTvJ7Q1')));
  if (!target) throw new Error('Waiting for local Miruro TV window');
  return target;
}
async function attach(port) {
  // Some TVs bind the app inspector only to their own network interface.
  const hosts = [LOCAL];
  let interfaces = {};
  try { interfaces = os.networkInterfaces(); } catch (_) { /* Loopback only. */ }
  for (const name of Object.keys(interfaces)) {
    for (const a of interfaces[name]) {
      if (!a.internal && (a.family === 'IPv4' || a.family === 4)) hosts.push(a.address);
    }
  }
  for (let attempt = 0; attempt < 16; attempt++) {
    await pause(400);
    let client;
    try {
      const host = hosts[attempt % hosts.length];
      client = await cdp({host, port, protocol: {domains: []}, target(list) {
        const item = widgetTarget(list);
        const endpoint = new URL(item.webSocketDebuggerUrl);
        if (endpoint.protocol !== 'ws:' || Number(endpoint.port) !== port) throw new Error('Unexpected TV port');
        endpoint.hostname = host;
        return {webSocketDebuggerUrl: endpoint.href};
      }});
      const check = await client.send('Runtime.evaluate', {
        expression: "!!document.getElementById('miruro-shell') && tizen.application.getCurrentApplication().appInfo.id === 'MiroTvJ7Q1.MiruroTV'",
        returnByValue: true
      });
      if (check.result.value === true) return client;
    } catch (_) { /* The relaunched window can take several seconds to appear. */ }
    if (client) await client.close().catch(() => {});
  }
  throw new Error('Miruro TV window unavailable');
}
async function install(client, fresh) {
  // Only locally packaged code can run at document creation. The page adapter
  // itself checks the origin before registering any listeners.
  if (!fresh) {
    try {
      await client.send('Page.addScriptToEvaluateOnNewDocument', {source: bundled});
      return;
    } catch (_) { /* Older engines use the same context events as TizenBrew. */ }
  }
  client.on('Runtime.executionContextCreated', ({context}) => {
    if (!permitted(context.origin) || (context.auxData && context.auxData.isDefault === false)) return;
    const run = expression => client.send('Runtime.evaluate', {contextId: context.id, expression});
    run(fresh || bundled).then(reply => {
      if (fresh && reply.exceptionDetails) return run(bundled);
    }).catch(() => {}); // Page or frame already navigated.
  });
  await client.send('Runtime.enable');
}
function respond(port, state) {
  try { port.sendMessage([{key:'phase', value:state}], channel); } catch (_) {}
}
async function start(port, updates) {
  phase = 'connecting';
  if (!await enabled()) { phase = 'setup'; respond(port, phase); return; }
  const next = updates ? update() : Promise.resolve(null);
  respond(port, 'restart');
  try {
    await pause(1100);
    const inspector = await reopen();
    const client = await attach(inspector);
    session = client;
    client.once('disconnect', () => {
      if (session === client) { session = null; phase = 'idle'; }
    });
    await install(client, await next);
    if (session === client) phase = 'ready';
  } catch (_) {
    phase = 'failed';
    const old = session;
    session = null;
    if (old) old.close().catch(() => {});
  }
}
module.exports.onStart = function () {
  if (tizen.application.getAppInfo().packageId !== PACKAGE) return;
  channel = tizen.messageport.requestTrustedLocalMessagePort('MiruroService');
  channel.addMessagePortListener((items, port) => {
    if (!port || port.appId !== APP || !port.isTrusted) return;
    const value = key => (items.find(x => x.key === key) || {}).value;
    if (value('op') === 'start' && ['idle','setup','failed'].includes(phase)) {
      start(port, value('updates') === 'yes').catch(() => { phase = 'failed'; });
    } else respond(port, phase);
  });
};
module.exports.onStop = function () {
  if (session) session.close().catch(() => {});
  session = null;
  phase = 'idle';
};

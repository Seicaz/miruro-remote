'use strict';
// Tizen loads this entry point before it invokes onStart. Keep Node
// dependencies and the web adapter out of the initial port registration.
var APP = 'MiroTvJ7Q1.MiruroTV';
var OPERATION = 'http://tizen.org/appcontrol/operation/service';
var channel, engine, challenge, owner, waiting, phase = 'idle';

function read(items, key) {
  for (var i = 0; items && i < items.length; ++i) {
    if (items[i].key !== key) continue;
    var value = items[i].value;
    return typeof value === 'string' ? value : value && value[0];
  }
}

// Open the known, same-author launcher port explicitly. Never rely on the
// runtime supplying a return port in the listener's optional second argument.
function notify(id, state, token) {
  try {
    var remote = tizen.messageport.requestTrustedRemoteMessagePort(APP, 'MiruroView');
    var items = [{key:'id',value:id}, {key:'phase',value:state}];
    if (token) items.push({key:'token',value:token});
    remote.sendMessage(items);
  } catch (_) { /* the launcher polls again after the window reopens */ }
}

function handle(id, op, updates) {
  if (op === 'status' && phase === 'idle') return 'lost';
  if (op !== 'start' || id === owner || !/^(idle|setup|lost|.*-failed)$/.test(phase)) return phase;
  owner = id;
  phase = 'checking';
  notify(id, phase);
  function report(next) {
    if (owner !== id) return;
    phase = next;
    // The first AppControl reply must reach the launcher before the
    // developer relaunch. A generic "checking" reply would lose this signal.
    if (waiting && waiting.id === id) {
      var first = waiting;
      waiting = null;
      answer(first.request,id,phase);
    }
    notify(id, phase);
  }
  try {
    engine = require('./engine.js');
    engine.start(updates, report).catch(function () { report('engine-failed'); });
  } catch (error) {
    report(error.name === 'SyntaxError' ? 'runtime-failed' : 'load-failed');
  }
  return phase;
}

function incoming(items, sender) {
  if (sender && (sender.appId !== APP || sender.isTrusted === false)) return;
  var id = read(items,'id');
  if (!/^[a-f0-9]{32}$/.test(id)) return;
  // If the platform omits the sender, require a round trip to the specific
  // trusted launcher port before allowing that window to request a start.
  if (!sender || sender.isTrusted !== true) {
    if (!challenge || challenge.id !== id || challenge.token !== read(items,'token')) {
      try {
        if (!challenge || challenge.id !== id) {
          challenge = {id:id,token:require('crypto').randomBytes(16).toString('hex')};
        }
        notify(id,'confirm',challenge.token);
      } catch (_) { notify(id,'identity-failed'); }
      return;
    }
  }
  notify(id, handle(id,read(items,'op'),read(items,'updates') === 'yes'));
}
function listen() {
  if (channel) return;
  try {
    var local = tizen.messageport.requestTrustedLocalMessagePort('MiruroService');
    local.addMessagePortListener(incoming);
    channel = local;
  } catch (_) { /* AppControl can independently carry the request and reply. */ }
}
function answer(request,id,state) {
  try {
    request.replyResult([new tizen.ApplicationControlData('id',[id]),
      new tizen.ApplicationControlData('phase',[state])]);
  } catch (_) { /* The original launcher may already have closed. */ }
}
module.exports.onStart = listen;
module.exports.onRequest = function () {
  listen();
  try {
    var request = tizen.application.getCurrentApplication().getRequestedAppControl();
    if (!request || request.callerAppId !== APP || request.appControl.operation !== OPERATION) return;
    var data = request.appControl.data;
    var id = read(data,'id');
    if (!/^[a-f0-9]{32}$/.test(id)) return;
    var state = handle(id,read(data,'op'),read(data,'updates') === 'yes');
    notify(id,state);
    if (state === 'checking' && owner === id) waiting = {id:id,request:request};
    else answer(request,id,state);
  } catch (_) { /* Named trusted ports still work without AppControl replies. */ }
};
module.exports.onStop = function () {
  if (engine) engine.stop();
  channel = challenge = owner = waiting = null;
  phase = 'idle';
};

'use strict';
const {permitted} = require('./integrate');

// The local app window has already been verified by the companion. Registration
// alone does not tell us whether the web engine ran the script after navigation.
// Only inspect our markers. Don't transfer page contents or full URLs.
const probe = `(() => {
  const origin = location.origin;
  if (origin === 'https://strm.cx')
    return self !== top && parent === top && !window.__mrStrm014 ? origin : '';
  if (origin !== 'https://miruro.cx' && origin !== 'https://www.miruro.cx') return '';
  if (!window.__mrRemote01) return origin;
  if (self === top && document.readyState !== 'loading' &&
      !document.getElementById('mr-remote')?.hasAttribute('data-tv-input')) {
    window.dispatchEvent(new Event('miruro-tv-restore'));
  }
  return '';
})()`;

async function install(client, bundled, update) {
  let stopped = false, retry, generation = 0;
  const pending = new Set(), checks = [];
  function later(delay) {
    const timer = setTimeout(() => check(null),delay);
    if (timer && timer.unref) timer.unref();
    return timer;
  }
  async function check(id) {
    if (stopped || pending.has(id)) return;
    pending.add(id);
    const epoch = generation;
    const run = expression => client.send('Runtime.evaluate',
      Object.assign({expression,returnByValue:true}, id == null ? {} : {contextId:id}));
    try {
      const reply = await run(probe);
      if (stopped || epoch !== generation || !reply.result || !permitted(reply.result.value)) return;
      // Each script also checks the current origin internally. Downloaded
      // updates run only in the explicitly identified website context.
      const fresh = id != null && update;
      const result = await run(fresh || bundled);
      if (fresh && result.exceptionDetails && epoch === generation && !stopped) await run(bundled);
    } catch (_) { /* This frame may have been replaced or redirected. */ }
    finally { pending.delete(id); }
  }
  // Register before enabling Runtime, including for the bundled remote.
  client.on('Runtime.executionContextCreated', ({context}) => {
    if (!context || !permitted(context.origin) || (context.auxData && context.auxData.isDefault === false)) return;
    check(context.id);
  });
  client.on('Runtime.executionContextsCleared', () => { generation++; clearTimeout(retry); });
  client.on('Page.domContentEventFired', () => check(null));
  client.on('Page.loadEventFired', () => {
    check(null);
    clearTimeout(retry);
    retry = later(1600);
  });
  client.once('disconnect', () => {
    stopped = true;
    clearTimeout(retry);
    checks.forEach(clearTimeout);
  });
  try { await client.send('Page.enable'); } catch (_) { /* Runtime-only TV engine. */ }
  let early = false;
  if (!update) {
    try {
      await client.send('Page.addScriptToEvaluateOnNewDocument', {source:bundled});
      early = true;
    } catch (_) { /* Runtime-only TV engine. */ }
  }
  try { await client.send('Runtime.enable'); } catch (error) { if (!early) throw error; }
  // Bounded checks also cover engines that miss events on the initial switch
  // from the widget to the hosted site. No long-running polling during playback.
  for (const delay of [1200,4500,12000]) checks.push(later(delay));
}
module.exports = {install};

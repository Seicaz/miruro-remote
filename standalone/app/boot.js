(() => {
  'use strict';
  const app = 'MiroTvJ7Q1.MiruroTV', helper = 'MiroTvJ7Q1.Companion';
  const status = document.getElementById('status'), retry = document.getElementById('retry');
  const hint = document.getElementById('hint');
  let timer, started = Date.now(), reply, finished = false, updates = true;
  const exit = () => { if (window.tizen) tizen.application.getCurrentApplication().exit(); };
  function fail(text) {
    clearInterval(timer);
    finished = true;
    status.textContent = text;
    document.getElementById('meter').hidden = true;
    retry.hidden = false;
    retry.focus();
    hint.textContent = 'OK to retry     /     Back to exit';
  }
  retry.onclick = () => { localStorage.removeItem('relaunch'); location.reload(); };
  function useUpdates(value) {
    updates = value;
    try { localStorage.setItem('tv.remoteUpdates', String(value)); } catch (_) {}
    hint.textContent = 'Back to exit     /     Blue to turn remote updates ' + (updates ? 'off' : 'on');
  }
  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    if (e.keyCode === 10009 || e.key === 'Escape') { e.preventDefault(); exit(); }
    if (e.keyCode === 406 && !finished) useUpdates(!updates);
    if (e.keyCode === 13 && !retry.hidden) { e.preventDefault(); retry.click(); }
  });
  if (!window.tizen || !tizen.messageport) return fail('Open this package on a Samsung TV with Developer Mode enabled.');
  try {
    if (tizen.application.getCurrentApplication().appInfo.id !== app) return fail('The Miruro TV app ID has changed. Install the original package.');
    for (const key of ['MediaPlayPause','MediaPlay','MediaPause','MediaStop','MediaFastForward','MediaRewind','ColorF3Blue']) {
      try { tizen.tvinputdevice.registerKey(key); } catch (_) {}
    }
    try { useUpdates(localStorage.getItem('tv.remoteUpdates') !== 'false'); } catch (_) {}
    reply = tizen.messageport.requestTrustedLocalMessagePort('MiruroView');
    reply.addMessagePortListener((items, sender) => {
      if (finished || !sender || !sender.isTrusted || sender.appId !== helper) return;
      const message = items.find(item => item.key === 'phase')?.value;
      if (message === 'ready') {
        clearInterval(timer);
        finished = true;
        localStorage.removeItem('relaunch');
        status.textContent = 'Opening Miruro…';
        location.replace('https://www.miruro.cx/');
      } else if (message === 'restart') {
        finished = true;
        clearInterval(timer);
        localStorage.setItem('relaunch', String(Date.now()));
        status.textContent = 'Reopening Miruro TV…';
        exit();
      } else if (message === 'setup') {
        fail('Set Developer Mode’s Host PC IP to 127.0.0.1, restart the TV, then open Miruro TV again.');
      } else if (message === 'failed') {
        fail('Could not connect the remote. Check Developer Mode and the Host PC IP, then try again.');
      } else if (message === 'connecting') {
        status.textContent = 'Connecting the player controls…';
      }
    });
    let launched = false;
    function poll() {
      if (Date.now() - started > 26000) return fail('The TV service did not respond. Restart the TV, then try again.');
      try {
        const service = tizen.messageport.requestTrustedRemoteMessagePort(helper, 'MiruroService');
        const last = Number(localStorage.getItem('relaunch'));
        service.sendMessage([
          { key: 'op', value: Date.now() - last < 28000 ? 'status' : 'start' },
          { key: 'updates', value: updates ? 'yes' : 'no' }
        ], reply);
      } catch (_) {
        if (launched) return;
        launched = true;
        tizen.application.launchAppControl(new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/service'),
          helper, () => {}, error => {
            if (!finished) fail('Could not start the TV service (' + error.name + '). Check the app signature and reinstall.');
          });
      }
    }
    timer = setInterval(poll, 380);
    poll();
  } catch (e) { fail('TV setup failed (' + e.name + '). Check the app signature and Developer Mode.'); }
})();

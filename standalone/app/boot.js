(() => {
  'use strict';
  const app = 'MiroTvJ7Q1.MiruroTV', helper = 'MiroTvJ7Q1.Companion';
  const operation = 'http://tizen.org/appcontrol/operation/service';
  const status = document.getElementById('status'), retry = document.getElementById('retry');
  const hint = document.getElementById('hint'), stage = document.getElementById('stage');
  const version = stage.textContent.split('/')[0].trim();
  let finished = false, updates = true, reopened = false, timer, reply, id, token;
  let started, lastLaunch = 0, lastReply = 0, launches = 0;
  let accepted = false, delivered = false, connected = false, lastError = '', launchError = '', latest = '';
  function display(code, text) {
    stage.textContent = version + '   /   ' + code;
    status.textContent = text;
  }
  function fail(code, text) {
    if (finished) return;
    clearInterval(timer);
    finished = true;
    display(code, text);
    document.getElementById('meter').hidden = true;
    retry.hidden = false;
    retry.focus();
    hint.textContent = 'OK to retry     /     Back to exit';
  }
  const exit = () => { if (window.tizen) tizen.application.getCurrentApplication().exit(); };
  retry.onclick = () => {
    try { localStorage.removeItem('relaunch'); } catch (_) {}
    location.reload();
  };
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
  function value(items, key) {
    for (const item of Array.from(items || [])) {
      if (item.key === key) return typeof item.value === 'string' ? item.value : item.value[0];
    }
  }
  const errors = {
    setup: ['S20', 'Keep Developer Mode on, set Host PC IP to 127.0.0.1 and restart the TV.'],
    lost: ['S21', 'The service stopped during the restart. Press OK to reconnect.'],
    'load-failed': ['S22','The TV could not load the remote engine. Try installing the widget again.'],
    'runtime-failed': ['S23','This TV could not read the remote engine. Check the TV software version.'],
    'engine-failed': ['S24','The remote engine stopped during setup. Press OK to retry.'],
    'identity-failed': ['S25','The TV could not confirm the launcher. Check the app signature.'],
    'launch-failed': ['S30','The TV could not reopen Miruro TV. Check Developer Mode and Host PC IP 127.0.0.1.'],
    'window-failed': ['S31','The TV reopened the app but the remote could not find its window.'],
    'controls-failed': ['S32','The TV window opened but the player controls could not start.']
  };
  function receive(items, sender) {
    if (finished || (sender && (sender.appId !== helper || sender.isTrusted === false))) return;
    // Responses on both transports must identify this particular window.
    if (value(items,'id') !== id) return;
    const message = value(items,'phase');
    if (message === 'confirm') {
      const proof = value(items,'token');
      if (/^[a-f0-9]{32}$/.test(proof) && proof !== token) {
        token = proof;
        send();
      }
      return;
    }
    if (Object.hasOwnProperty.call(errors, message)) return fail(...errors[message]);
    if (!['checking','restart','attaching','installing','ready'].includes(message)) return;
    connected = true;
    lastReply = Date.now();
    latest = message;
    if (message === 'ready') {
      clearInterval(timer);
      try { localStorage.removeItem('relaunch'); } catch (_) {}
      display('4 of 4', 'Opening Miruro…');
      try { location.replace('https://www.miruro.cx/'); finished = true; }
      catch (_) { fail('S40', 'The TV blocked navigation to Miruro.'); }
    } else if (message === 'restart') {
      if (reopened) return;
      try {
        localStorage.setItem('relaunch', String(Date.now()));
        display('3 of 4', 'Reopening Miruro TV…');
        finished = true;
        clearInterval(timer);
        exit();
      } catch (_) {
        finished = false;
        fail('S26','The TV could not save the restart or close this window.');
      }
    } else if (message === 'checking') {
      display('2 of 4','Checking Developer Mode…');
    } else {
      display('3 of 4', message === 'attaching' ? 'Connecting to the TV window…' : 'Starting player controls…');
    }
  }
  const request = () => [
    {key:'id',value:id}, {key:'op',value:reopened?'status':'start'},
    {key:'updates',value:updates?'yes':'no'}
  ];
  function send() {
    if (finished || !reply) return;
    try {
      const port = tizen.messageport.requestTrustedRemoteMessagePort(helper, 'MiruroService');
      const items = request();
      if (token) items.push({key:'token',value:token});
      port.sendMessage(items, reply);
      delivered = true;
    } catch (e) { lastError = e.name; }
  }
  function launch() {
    if (finished) return;
    launches++;
    lastLaunch = Date.now();
    const ok = () => {
      if (finished) return;
      accepted = true;
      if (!connected) display('1 of 4','Waiting for the TV service…');
      send();
    };
    const error = e => { if (!finished && !connected) launchError = e.name; };
    // Launch explicitly. A successful send does not guarantee a service
    // listener was running. AppControl also works without a message port.
    try {
      if (launches === 2 && !accepted && !connected && reply) {
        tizen.application.launchAppControl(new tizen.ApplicationControl(operation),helper,ok,error);
        return;
      }
      const data = request().map(item => new tizen.ApplicationControlData(item.key,[item.value]));
      const control = new tizen.ApplicationControl(operation,null,null,null,data);
      tizen.application.launchAppControl(control,helper,ok,error,{
        onsuccess: items => receive(items), onfailure: () => {}
      });
    } catch (e) {
      try { tizen.application.launchAppControl(new tizen.ApplicationControl(operation),helper,ok,error); }
      catch (ex) { error(ex); }
    }
  }
  function tick() {
    if (finished) return;
    const now = Date.now();
    if (now - started >= (connected ? 26000 : 12500)) {
      if (connected) return fail('S33', 'Startup stopped at “' + latest + '”. Press OK to reconnect.');
      const reason = !accepted && launchError || lastError;
      const detail = reason ? ' (' + reason + ')' : '';
      if (!accepted && !delivered) return fail('S10', 'Samsung did not confirm the service launch' + detail + '. Check that the widget was signed and installed.');
      if (!delivered) return fail('S11', 'Samsung accepted the launch, but the service port never opened' + detail + '. Restart the TV and retry.');
      return fail('S12', 'The service port opened but neither connection returned a status. Press OK to retry.');
    }
    send();
    if (!finished && now - Math.max(lastLaunch,lastReply) >= (connected?1500:2600) && launches < 14) launch();
  }
  function begin() {
    if (!window.tizen || !tizen.application) return fail('S01','Open this package on a Samsung TV with Developer Mode enabled.');
    try {
      if (tizen.application.getCurrentApplication().appInfo.id !== app) return fail('S02','The app ID changed. Install the original Miruro TV package.');
      for (const key of ['MediaPlayPause','MediaPlay','MediaPause','MediaStop','MediaFastForward','MediaRewind','ColorF3Blue']) {
        try { tizen.tvinputdevice.registerKey(key); } catch (_) {}
      }
      try {
        useUpdates(localStorage.getItem('tv.remoteUpdates') !== 'false');
        const age = Date.now() - Number(localStorage.getItem('relaunch'));
        reopened = age >= 0 && age < 35000;
      } catch (_) {}
      id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,'0')).join('');
      try {
        const local = tizen.messageport.requestTrustedLocalMessagePort('MiruroView');
        local.addMessagePortListener(receive);
        reply = local;
      } catch (e) { lastError = e.name; }
      display(reopened?'3 of 4':'1 of 4',reopened?'Reconnecting to Miruro TV…':'Launching the TV service…');
      started = Date.now();
      timer = setInterval(tick, 400);
      launch();
      if (!accepted) send();
    } catch (e) { fail('S03','The TV could not initialize the launcher (' + e.name + ').'); }
  }
  if (document.readyState === 'complete') begin();
  else window.addEventListener('load', begin, {once:true});
})();

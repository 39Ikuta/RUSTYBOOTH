'use strict';

const handsFree = (() => {
  const el = id => document.getElementById(id);
  const toggle = el('handEnabled'), options = el('handOptions'), panel = el('settings');
  const hint = el('handHint'), error = el('handError');
  let sign = 'Open_Palm', gate = gestureGate(), current = null, timer;
  let choosing = false, epoch = 0, message = null;

  function show(text = '', progress = 0) {
    const percent = Math.round(progress * 100);
    if (text === (message?.text || '') && percent === (message?.percent || 0)) return;
    message = text ? {text,percent} : null;
    hint.hidden = !text;
    hint.firstElementChild.textContent = text;
    hint.lastElementChild.value = percent;
    guestDisplay.sync();
  }

  function pause(lock = gate.locked) {
    epoch++;
    gate = gestureGate(lock);
    show();
  }

  function stop() {
    if (!current) return;
    clearInterval(timer);
    current.worker.terminate();
    current = null;
    pause(false);
  }

  function fail(reason) {
    if (!toggle.checked) return;
    toggle.checked = false;
    settings();
    error.textContent = reason;
    error.hidden = false;
    notify(reason);
  }

  function unavailable() {
    fail('Gesture detection unavailable. Use the shutter or retry in Settings.');
  }

  function eligible() {
    return toggle.checked && stream && !demoTimer && !connecting && !shooting && !importing &&
      !desktop.busy && !guestDisplay.reviewing && !choosing && !document.hidden &&
      !document.querySelector('dialog[open]') && !video.hidden && !video.paused &&
      video.readyState >= 2 && video.srcObject === stream && stream.getVideoTracks()[0]?.readyState === 'live';
  }

  function progress() {
    const palm = sign === 'Open_Palm';
    const text = gate.locked ? 'Lower your hand to reset' :
      gate.progress ? 'Hold steady…' : (palm ? 'Open palm' : 'Peace sign') + ' · Hold 1.5s to start';
    show((palm ? '🖐️ ' : '✌️ ') + text, gate.progress);
  }

  function receive(session, data) {
    if (current !== session) return;
    if (data.failed) return unavailable();
    if (data.ready) {
      session.ready = true;
      return;
    }
    session.pending = false;
    if (session.epoch !== epoch || !eligible() || performance.now() - data.time > 300) return;
    gate = readGesture(gate, data.poses, sign, data.time);
    if (gate.fire) {
      // Never click the shutter button. It also cancels an active session.
      beginCapture();
    } else progress();
  }

  async function sample() {
    const session = current;
    if (!session) return;
    const now = performance.now();
    if ((!session.ready && now-session.start > 18000) ||
        (session.pending && now-session.sent > 3000)) return unavailable();
    if (!eligible()) {
      if (message || gate.last !== null) pause();
      return;
    }
    if (!session.ready) return show('Starting gesture detection…');
    if (session.pending) return;
    if (gate.last !== null && now-gate.last > 450) gate = gestureGate(gate.locked);
    progress();
    if (video.currentTime === session.videoTime) return;
    session.videoTime = video.currentTime;
    session.epoch = epoch;
    session.sent = now;
    session.pending = true;
    const width = Math.min(384, video.videoWidth);
    let frame;
    try {
      frame = await createImageBitmap(video, {
        resizeWidth:width, resizeHeight:Math.round(width * video.videoHeight / video.videoWidth)
      });
      if (current !== session || session.epoch !== epoch || !eligible()) {
        frame.close();
        session.pending = false;
        return;
      }
      session.worker.postMessage({frame,time:now},[frame]);
    } catch {
      frame?.close();
      if (current === session) unavailable();
    }
  }

  function refresh() {
    if (!toggle.checked || !stream || connecting || demoTimer) return stop();
    if (current) {
      if (!eligible()) pause();
      return;
    }
    try {
      const worker = new Worker('gesture-worker.js');
      const session = current = {worker, start:performance.now()};
      worker.onmessage = ({data}) => receive(session, data);
      worker.onerror = worker.onmessageerror = () => { if (current === session) unavailable(); };
      worker.postMessage({init:true});
      timer = setInterval(sample, 100);
    } catch { unavailable(); }
  }

  function settings() {
    options.disabled = !toggle.checked;
    el('handValue').textContent = toggle.checked ? 'On' : 'Off';
    el('settingsButton').classList.toggle('enabled',toggle.checked);
    error.hidden = true;
    sign = options.querySelector(':checked').value;
    pause();
    refresh();
  }

  el('settingsButton').onclick = () => panel.showModal();
  toggle.onchange = options.onchange = settings;
  // Invalidate replies even when a dialog opens and closes between two frames.
  const observer = new MutationObserver(() => pause());
  document.querySelectorAll('dialog').forEach(d => observer.observe(d,{attributeFilter:['open']}));
  document.addEventListener('visibilitychange', () => pause());
  const files = el('files');
  files.addEventListener('click', () => { choosing = true; pause(); });
  for (const name of ['change','cancel']) files.addEventListener(name, () => { choosing = false; });
  return {
    refresh, stop, pause, get hint(){return message;},
    saveFailed:() => fail('Gestures turned off after a save error. Check your print and retry Download.')
  };
})();

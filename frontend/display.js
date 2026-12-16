'use strict';

const guestDisplay = (() => {
  const button = document.querySelector('#display');
  const buffer = document.createElement('canvas');
  let browsingUntil = 0, qrOpen = false;
  let channel, lastSeen = 0, encoding = false, currentPrint = null;
  const send = data => channel?.postMessage(data);
  const limit = 60, session = [], album = [], savedHere = new Set();
  let selectedPrint = '', qrRequest, qrRetry, loading, batchTimer;
  const visible = () => !!lastSeen;
  const pictures = () => session.concat(album).slice(0,limit);
  function sync() {
    if (!visible()) return;
    const notice = $('#notice');
    send({type:'state',live:!video.hidden,status:$('#status').textContent,
      hand:handsFree.hint, count:$('#count').textContent, single, shooting, importing,
      caption:!notice.hidden && notice.classList.contains('roast') ? notice.textContent : ''});
  }
  function clearPrint() {
    currentPrint = null;
    send({type:'clear'});
    selectPrint();
  }
  function preview(image, openWindow=false) {
    currentPrint = {type:'print',image,until:Date.now()+5000};
    send(currentPrint);
    if (openWindow) open();
  }
  function paint(reset=false) {
    if (!visible()) return;
    clearTimeout(batchTimer);
    const update=()=>send({type:'gallery',items:pictures(),reset});
    if (reset) update();
    else batchTimer=setTimeout(update,100);
  }
  function refreshEvent(reset=false) {
    if (reset) {
      loading?.abort();
      session.length=album.length=0;
      savedHere.clear();
      clearPrint();
    }
    if (!visible()) return;
    const root=document.documentElement;
    send({type:'design',theme:root.dataset.theme,decor:root.dataset.decor,style:root.style.cssText,
      scene:studio.scene,brand:$('#eventBrand').getAttribute('src'),greeting:studio.active.greeting});
    sync();
    paint(reset);
    if (reset) startArchive();
  }
  function startArchive() {
    loading?.abort();
    album.length=0;
    loading=new AbortController();
    loadAlbum(loading.signal);
  }
  function thumbnail(source, x, y, width, height, effect = 'none') {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = Math.round(480 * height / width);
    const ctx = c.getContext('2d');
    ctx.filter = effect;
    ctx.drawImage(source, x, y, width, height, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .87);
  }

  // Match the centered crop and filter used by drawPrint.
  function addShot(canvas, isSingle, effect, batch) {
    const aspect = isSingle ? 1 : 880/760;
    const h = Math.min(canvas.height, canvas.width/aspect);
    const w = h*aspect;
    const src = thumbnail(canvas, (canvas.width-w)/2, (canvas.height-h)/2, w, h, effect);
    canvas.galleryItem = {src, batch};
    session.unshift(canvas.galleryItem);
    session.length = Math.min(session.length, limit);
    send({type:'blink'});
    paint(true);
  }

  function discard(batch) {
    while (session.length && session[0].batch === batch) session.shift();

    paint();
  }

  function saved(name, images, isSingle, effect, driveName) {
    savedHere.add(name);
    // Webcam shots appear immediately. Imported photos appear only once printed.
    for (const image of new Set(images.slice(0, isSingle ? 1 : 3))) {
      if (!session.includes(image.galleryItem)) addShot(image, isSingle, effect, name);
      if (driveName) image.galleryItem.name = driveName;
    }
    paint(true);
  }

  function qrStatus(title,detail,code='') {
    send({type:'qr',title,detail,code});
  }

  function selectPrint(name = '', message = '') {
    qrRequest?.abort();
    clearTimeout(qrRetry);
    selectedPrint = name;
    if (!visible()) return;
    if (!studio.storage.folder) return qrStatus('Local photos', 'Connect Drive in Save locations to enable QR codes.');
    if (!name) return qrStatus('Your photo QR', message || 'Your code will appear after the photo is saved.');
    qrStatus('Preparing your QR…', 'Waiting for Google Drive to sync your print.');
    const request = qrRequest = new AbortController();
    async function check(attempt) {
      try {
        const url = await desktop.invoke('print_link',{name,event:studio.active.id});
        if (url) {
          if (request.signal.aborted) return;
          const code = qrcode(0,'M');
          code.addData(url);
          code.make();
          const kind = name.includes('-Strip-') ? 'photo strip' : 'Polaroid';
          return qrStatus('Scan for your ' + kind, 'Open your print in Drive and tap Download.',code.createDataURL(8,32));
        }
      } catch { /* Drive may still be uploading this file. */ }
      if (request.signal.aborted) return;
      if (attempt === 6) qrStatus('Still syncing…','Check Drive sync and link sharing. We’ll keep trying.');
      qrRetry = setTimeout(() => check(attempt+1), Math.min(15000, 1200 * (attempt+1)));
    }
    check(0);
  }

  async function loadAlbum(signal) {
    const event=studio.active.id;
    if (!studio.storage.localFolder) return;
    try {
      const names = await desktop.invoke('list_prints',{event});
      for (const name of names) {
        if (signal.aborted || session.length + album.length >= limit) break;
        if (savedHere.has(name)) continue;
        try {
          const file = await desktop.invoke('read_print',{name,event});
          const image = await createImageBitmap(new Blob([file]));
          try {
            if (signal.aborted) return;
            if (savedHere.has(name)) continue;
            const strip = image.height === 2650;
            if (image.width !== 1000 || (!strip && image.height !== 1190)) continue;
            for (let i = 0; i < (strip ? 3 : 1); i++) {
              const src = thumbnail(image, 60, 60 + i*800, 880, strip ? 760 : 880);
              album.push({src,name});
            }
            paint();
          } finally { image.close(); }
        } catch { /* A missing print must not interrupt the other shots. */ }
      }
    } catch {
      if (!signal.aborted) notify('Party folder unavailable. Showing shots from this session.');
    }
  }

  function frame() {
    if (encoding || video.hidden || video.readyState < 2 || !video.videoWidth) return;
    encoding = true;
    const width = Math.min(960, video.videoWidth);
    const height = Math.round(width*video.videoHeight/video.videoWidth);
    if (buffer.width !== width || buffer.height !== height) {
      buffer.width = width;
      buffer.height = height;
    }
    const ctx = buffer.getContext('2d');
    ctx.setTransform(mirror ? -1 : 1,0,0,1,mirror ? width : 0,0);
    ctx.drawImage(video,0,0,width,height);
    const source = video.srcObject;
    buffer.toBlob(blob => {
      encoding = false;
      if (blob && source === video.srcObject) send({type:'frame',blob,filter});
    },'image/jpeg',.83);
  }
  async function open() {
    try {
      await connected;
      await window.__TAURI__.core.invoke('open_guest');
    } catch {
      notify('Could not open the guest screen. Please reopen the desktop app.');
    }
  }
  const connected = window.__TAURI__.core.invoke('session_id').then(id => {
    channel = new BroadcastChannel('photobooth-'+id);
    channel.onmessage = ({data}) => {
      if (data === 'frame') return frame();
      if (data === 'closed') detach();
      if (data === 'browse') {
        browsingUntil = Date.now()+5000;
        handsFree.pause();
      }
      if (data?.type === 'qrDialog') {
        qrOpen = data.open;
        handsFree.pause();
      }
      if (data?.type==='pick' && !shooting && !importing && pictures().some(item=>item.name===data.name)) {
        browsingUntil = Date.now()+5000;
        handsFree.pause();
        currentPrint=null;
        selectPrint(data.name,'No Drive link for this photo.');
      }
      if (data === 'hello' || data === 'ping') {
        lastSeen = Date.now();
        sync();
        if (data === 'hello') {
          refreshEvent();
          selectPrint(selectedPrint);
          startArchive();
          if (currentPrint?.until>Date.now()) send(currentPrint);
        }
      }
      button.setAttribute('aria-pressed', !!lastSeen);
    };
  });
  function detach() {
    lastSeen=0;
    qrOpen=false;
    browsingUntil=0;
    loading?.abort();
    qrRequest?.abort();
    clearTimeout(qrRetry);
    button.setAttribute('aria-pressed',false);
  }
  setInterval(() => {
    if (lastSeen && Date.now()-lastSeen > 10000) detach();
  },1000);
  button.onclick = open;
  const observer = new MutationObserver(sync);
  for (const id of ['status','count','notice']) observer.observe(document.getElementById(id),{childList:true,attributes:true});
  return {sync,clearPrint,preview,addShot,discard,saved,refreshEvent,selectPrint,
    get reviewing(){return qrOpen || browsingUntil>Date.now() || currentPrint?.until>Date.now();}
  };
})();

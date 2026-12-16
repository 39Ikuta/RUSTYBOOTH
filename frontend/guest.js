'use strict';

async function startGuest() {
  const invoke = window.__TAURI__.core.invoke;
  const id = await invoke('session_id');
  const channel = new BroadcastChannel('photobooth-'+id);
  const post = message => channel.postMessage(message);
  const el = id => document.getElementById(id);
  const canvas = el('feed');
  const ctx = canvas.getContext('2d');
  const photo = el('printPreview');
  let live = false, waiting = 0, previewTimeout, decoding = false;
  function clearPrint() {
    clearTimeout(previewTimeout);
    photo.hidden = true;
    photo.removeAttribute('src');
  }
  const ui=Object.fromEntries([...document.querySelectorAll('[id]')].map(e=>[e.id,e]));
  for(const name of ['backdrop','empty','pager']) ui[name]=document.querySelector('.'+name);
  const pageSize=6;
  let current=0,page=0,rotation,items=[],scene='assets/christmas-village.svg',single=false,busy=false;
  const pictures=()=>items;
  function crop(){
    ui.crop.hidden=canvas.hidden;
    if (canvas.hidden) return;
    const aspect=single?1:880/760;
    const scale=Math.min(canvas.clientWidth/canvas.width,canvas.clientHeight/canvas.height);
    const height=Math.min(canvas.height,canvas.width/aspect)*scale;
    ui.crop.style.height=height+'px';
    ui.crop.style.width=height*aspect+'px';
  }
  new ResizeObserver(crop).observe(canvas);
  function feature(items) {
    if (!canvas.hidden) return;
    const src = items[current]?.src;
    ui.feature.src = src || scene;
    ui.backdrop.style.backgroundImage = 'url("' + (src || scene) + '")';
    ui.mode.textContent = src ? 'Slideshow' : 'Welcome';
    ui.progress.textContent = src ? (current + 1) + ' / ' + items.length : '';
  }

  function paint() {

    const items = pictures();
    ui.total.textContent = items.length;
    ui.empty.hidden = items.length > 0;
    ui.grid.hidden = !items.length;
    ui.pager.hidden = items.length <= pageSize;
    const first = page * pageSize;
    ui.range.textContent = (first+1) + '–' + Math.min(first+pageSize, items.length) + ' of ' + items.length;
    ui.grid.replaceChildren(...items.slice(first, first + pageSize).map((item, i) => {
      const card = document.createElement('button');
      const img = document.createElement('img');
      img.src = item.src;
      img.alt = 'Shot ' + (first+i+1);
      card.append(img);
      card.onclick = () => {
        if (busy) return;
        current = first+i;
        clearPrint();
        post({type:'pick',name:item.name});
        feature(items);
        schedule();
      };
      return card;
    }));
    feature(items);
  }

  function turn(direction) {
    const pages = Math.ceil(pictures().length / pageSize);
    if (pages < 2) return;
    page = (page + direction + pages) % pages;
    paint();
  }

  function schedule() {
    clearInterval(rotation);
    let ticks = 0;
    rotation = setInterval(() => {

      const items = pictures();
      if (!items.length) return;
      if (canvas.hidden) {
        current = (current + 1) % items.length;
        feature(items);
      }
      if (++ticks % 2 === 0) turn(1);
    }, 5000);
  }

  function qrStatus(title, detail, code = '') {

    if (ui.qrDialog.open) ui.qrDialog.close();
    ui.qrImage.hidden = ui.qrCard.disabled = !code;
    for (const image of [ui.qrImage,ui.qrLarge]) {
      if (code) image.src = code;
      else image.removeAttribute('src');
    }
    ui.qrHeading.textContent = title;
    ui.qrDetail.textContent = detail;
    ui.qrHint.textContent = code ? 'Press Q to enlarge' : '';
  }

  schedule();
  channel.onmessage=async ({data})=>{
    switch(data.type) {
    case 'design':
      document.documentElement.style.cssText=data.style;
      document.documentElement.dataset.theme=data.theme;
      document.documentElement.dataset.decor=data.decor;
      document.querySelector('.brand').src=data.brand;
      document.querySelector('header strong').textContent=data.greeting;
      document.querySelector('header strong').style.fontSize=data.greeting.length>21?'min(2.1vw,4vh)':'';
      scene=data.scene;
      feature(items);
      return;
    case 'state':
      busy=data.shooting||data.importing;
      single=data.single;
      live=data.live;
      if (!live) {canvas.hidden=true;waiting=0;}
      ui.feature.hidden=ui.backdrop.hidden=live;
      ui.timer.textContent=data.count;
      ui.handHint.hidden=!live || busy || !data.hand;
      if (!ui.handHint.hidden) {
        ui.handHint.firstElementChild.textContent=data.hand.text;
        ui.handHint.lastElementChild.value=data.hand.percent;
      }
      ui.caption.textContent=data.caption;
      ui.caption.hidden=!data.caption;
      if(live) {
        ui.mode.textContent='Live';
        ui.progress.textContent=data.shooting?data.status:'';
      } else feature(items);
      crop();
      return;
    case 'gallery':
      items=data.items;
      if(data.reset || current>=items.length || page*pageSize>=items.length) current=page=0;
      paint();
      return;
    case 'blink':
      ui.blink.animate([{opacity:.9},{opacity:0}],250);
      return;
    case 'qr':
      qrStatus(data.title,data.detail,data.code);
      return;
    }
    if (data.type === 'clear') return clearPrint();
    if (data.type === 'print') {
      clearPrint();
      if (data.until <= Date.now()) return;
      photo.src = data.image;
      try { await photo.decode(); } catch { return; }
      if (photo.getAttribute('src')!==data.image) return;
      photo.hidden = false;
      previewTimeout = setTimeout(clearPrint,Math.max(0,data.until-Date.now()));
      return;
    }
    if (data.type !== 'frame' || !live || decoding) return;
    decoding = true;
    try {
      const image = await createImageBitmap(data.blob);
      if (live) {
        if (canvas.width !== image.width || canvas.height !== image.height) {
          canvas.width = image.width;
          canvas.height = image.height;
        }
        ctx.drawImage(image,0,0);
        canvas.style.filter = data.filter;
        canvas.hidden = false;
        crop();
      }
      image.close();
    } finally {
      decoding = false;
      waiting = 0;
    }
  };
  setInterval(() => {
    if (!live || decoding || (waiting && performance.now()-waiting < 900)) return;
    waiting = performance.now();
    post('frame');
  },50);
  post('hello');
  setInterval(() => post('ping'),1000);
  window.addEventListener('pagehide', () => post('closed'));
  async function fullscreen(enabled=null){
    const active=await invoke('guest_fullscreen',{enabled});
    ui.full.lastChild.textContent=active?'Exit full screen':'Full screen';
  }
  const label=()=>ui.full.lastChild.textContent=window.innerHeight>=screen.height-2?'Exit full screen':'Full screen';
  window.addEventListener('resize',label);
  label();
  ui.full.onclick=()=>fullscreen();
  ui.qrCard.onclick=()=>{
    ui.qrDialog.showModal();
    post({type:'qrDialog',open:true});
  };
  ui.qrDialog.onclose=()=>post({type:'qrDialog',open:false});
  ui.qrDialog.onclick=()=>ui.qrDialog.close();
  ui.prev.onclick=()=>{post('browse');turn(-1);schedule();};
  ui.next.onclick=()=>{post('browse');turn(1);schedule();};
  document.onkeydown=e=>{
    if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key.toLowerCase()==='q'){
      if(ui.qrDialog.open)ui.qrDialog.close();
      else if(!ui.qrCard.disabled)ui.qrDialog.showModal();
    }
    if(ui.qrDialog.open)return;
    if(e.key==='ArrowLeft')ui.prev.click();
    if(e.key==='ArrowRight')ui.next.click();
    if(e.key.toLowerCase()==='f')fullscreen();
    if(e.key==='Escape')fullscreen(false);
  };
}
startGuest();

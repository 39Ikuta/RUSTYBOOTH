'use strict';

const studio = (() => {
  const presets = {
    Christmas: ['Photobooth','Merry Christmas!', '#103b36','#cc1d39','#eff9f3','#ffffff','Fredoka'],
    Birthday: ['Birthday Bash','Happy Birthday!', '#472247','#c42462','#ffedef','#fff8ec','Fredoka'],
    Wedding: ['Our Wedding','Just married', '#303f34','#89562d','#f2f0e5','#fffdf7','Leckerli'],
    Party: ['Party Night','Let’s celebrate!', '#272047','#6535b7','#f0eaff','#fffaff','Nunito'],
    Waves: ['Photobooth','Smile for the camera!', '#092f68','#1358b4','#e4f6ff','#ffdc51','Fredoka'],
    Classic: ['Photo Booth','Welcome!', '#202123','#414347','#f1f0eb','#ffffff','Georgia']
  };
  const fields = ['eventName','greeting','inkColor','accentColor','backColor','frameColor','lettering'];
  const toggles = ['decorOn','dateOn','roastsOn'];
  const key = 'photobooth.event.v1';
  const get = id => document.getElementById(id);
  function preset(theme,id) {
    return {theme,id,...Object.fromEntries(fields.map((k,i)=>[k,presets[theme][i]])),
      captionText:'',dateOn:true,decorOn:theme!=='Classic',roastsOn:!['Wedding','Classic'].includes(theme),
      track:theme==='Christmas'?'christmas':'party',badge:'',background:''};
  }
  function checked(value) {
    if (!Object.hasOwn(presets,value.theme) || typeof value.id!=='string' || !/^(e[0-9a-f]{12})?$/.test(value.id)) throw Error('Choose a photobooth event file.');
    const result=preset(value.theme,value.id);
    for (const k of [...fields,'track','captionText','badge','background']) {
      const v=value[k];
      if (typeof v!=='string' || (k.endsWith('Color') && !/^#[a-f0-9]{6}$/i.test(v))) throw Error('Invalid event settings.');
      if (['badge','background'].includes(k)) {
        if (v && !/^data:image\/(png|jpeg);base64,[a-z0-9+/=]+$/i.test(v)) throw Error('Invalid image.');
      } else if (v.length>60) throw Error('Event text is too long.');
      result[k]=v;
    }
    if (!['party','christmas','off'].includes(result.track) || !['Nunito','Leckerli','Fredoka','Georgia'].includes(result.lettering)) throw Error('Unknown event style.');
    for (const k of toggles) result[k]=!!value[k];
    return result;
  }
  let active=preset('Christmas',''), draft, sampleSingle=false;
  let storage={localFolder:'',folder:'',link:''};
  try { if (localStorage.getItem(key)) active=checked(JSON.parse(localStorage.getItem(key))); } catch {}
  let scene, badge, draftBadge, sampleImage;
  const holiday = s => s.theme==='Christmas' && s.decorOn;
  function textColor(background,preferred) {
    const rgb=background.slice(1).match(/../g).map(v=>parseInt(v,16));
    const luminance=(299*rgb[0]+587*rgb[1]+114*rgb[2])/1000;
    if (luminance<143) return '#ffffff';
    const ink=parseInt(preferred.slice(1,3),16)+parseInt(preferred.slice(3,5),16)*2+parseInt(preferred.slice(5),16);
    return ink>560?'#182033':preferred;
  }
  function font(s,size) {
    return (s.lettering==='Leckerli'?'400 ':'bold ')+size+'px '+s.lettering+', sans-serif';
  }
  function ornament(c,s,x,y,scale) {
    c.save();
    c.translate(x,y); c.scale(scale,Math.abs(scale));
    c.lineWidth=4; c.strokeStyle=s.inkColor; c.lineCap='round';
    if (s.theme==='Birthday') {
      for (const [a,b,color] of [[-28,-15,'#ffc544'],[25,-27,s.accentColor],[4,4,'#85dfd3']]) {
        c.beginPath();c.moveTo(a,b+26);c.quadraticCurveTo(a+8,58,0,79);c.stroke();
        c.fillStyle=color;c.beginPath();c.ellipse(a,b,28,35,-.18,0,Math.PI*2);c.fill();c.stroke();
        c.fillStyle='#ffffffc9';c.beginPath();c.ellipse(a-10,b-14,4,9,.5,0,Math.PI*2);c.fill();
      }
    } else if(s.theme==='Wedding') {
      c.strokeStyle=s.accentColor;c.lineWidth=8;
      for(const dx of [-20,20]) {c.beginPath();c.arc(dx,8,36,0,Math.PI*2);c.stroke();}
      c.fillStyle=s.accentColor;c.fill(new Path2D('M0 -28 C-50 -62 0 -74 0 -52 C0 -74 50 -62 0 -28Z'));
    } else if(s.theme==='Waves') {
      c.lineWidth=11;c.strokeStyle=s.inkColor;
      for(const a of [-22,0,22]) {c.beginPath();c.moveTo(-64,a);c.bezierCurveTo(-30,a-42,30,a+42,64,a);c.stroke();}
    } else {
      c.fillStyle=s.accentColor;
      c.fill(new Path2D('M0 -70Q6 -6 62 0Q6 8 0 70Q-8 6 -62 0Q-6 -8 0 -70Z'));
      c.fillStyle='#ffbd39';c.beginPath();c.arc(47,-42,13,0,Math.PI*2);c.fill();
    }
    c.restore();
  }
  function artwork(s) {
    if(s.background) return s.background;
    if(holiday(s)) return 'assets/christmas-village.svg';
    const canvas=document.createElement('canvas');
    canvas.width=1400; canvas.height=900;
    const c=canvas.getContext('2d');
    c.fillStyle=s.backColor;c.fillRect(0,0,1400,900);
    c.fillStyle=s.accentColor;c.globalAlpha=.12;
    c.beginPath();c.ellipse(700,470,470,470,0,0,Math.PI*2);c.fill();
    c.globalAlpha=1;
    if(s.decorOn) {
      for(let i=0;i<98;i++){
        const x=i*379%1400,y=i*193%900;
        if(Math.abs(x-700)<490 && Math.abs(y-450)<170) continue;
        c.save();c.translate(x,y);c.rotate(i);c.fillStyle=[s.accentColor,s.inkColor,'#ffb926','#3ebfbb'][i%4];c.fillRect(0,0,9,22);c.restore();
      }
      ornament(c,s,155,450,2.1); ornament(c,s,1245,450,-2.1);
    }
    c.textAlign='center';c.fillStyle=textColor(s.backColor,s.inkColor);
    c.font=font(s,103);c.fillText(s.greeting,700,452,776);
    c.font='900 39px Nunito';c.fillText(s.eventName.toUpperCase(),700,535,760);
    return canvas.toDataURL();
  }
  function footer(c,s,color,date) {
    const y=c.canvas.height-(c.canvas.height===1190?125:115);
    c.save();c.textAlign='center';
    if(s.decorOn) {
      if(holiday(s)) {drawHolly(c,143,y,1);drawHolly(c,857,y,-1);}
      else {ornament(c,s,110,y,1);ornament(c,s,890,y,-1);}
    }
    const custom=s===active?badge:draftBadge;
    const traditional=holiday(s) && s.eventName==='Photobooth' && !s.badge && !s.captionText;
    const lines=[s.captionText,s.dateOn?dateFormat.format(date).toUpperCase():''].filter(Boolean);
    c.fillStyle=textColor(color,s.inkColor);
    if(traditional && logo.naturalWidth) c.drawImage(logo,256,y-(s.dateOn?104:77),488,154);
    else {
      const withLogo=!!custom?.naturalWidth;
      const center=y-lines.length*25;
      if(withLogo) {
        const scale=Math.min(140/custom.naturalWidth,124/custom.naturalHeight);
        const w=custom.naturalWidth*scale,h=custom.naturalHeight*scale;
        c.drawImage(custom,(s.eventName?246:500)-w/2,center-h/2,w,h);
      }
      c.font=font(s,lines.length>1?78:88);
      c.fillText(s.eventName,withLogo?585:500,center+23,withLogo?490:654);
    }
    c.font='900 42px Nunito, sans-serif';
    lines.forEach((line,i)=>c.fillText(line,500,y+88-(lines.length-i-1)*47,660));
    c.restore();
  }
  function decorate(doc) {
    const s=active,root=doc.documentElement;
    root.dataset.theme=holiday(s)?'Christmas':s.theme==='Christmas'?'Classic':s.theme;
    root.dataset.decor=s.decorOn;
    for(const [k,v] of Object.entries({'--ink':s.inkColor,'--accent':s.accentColor,'--tint':s.backColor,'--accentText':textColor(s.accentColor,'#182033'),'--heading':s.lettering,'--pageText':textColor(s.backColor,s.inkColor)})) root.style.setProperty(k,v);
    const brand=s.badge || (holiday(s)?'assets/christmas-logo.svg':'assets/photobooth.svg');
    if(doc===document) {
      get('eventBrand').src=brand;
      get('eventBrand').hidden=holiday(s)&&!s.badge;
      document.querySelector('h1 svg').toggleAttribute('hidden',!get('eventBrand').hidden);
      get('scene').src=scene;
      document.querySelectorAll('#looks img').forEach(img=>img.src=scene);
      document.title=s.eventName && s.eventName!=='Photobooth' ? 'Photobooth | '+s.eventName : 'Photobooth';
    }
  }
  function applyDesign(reset) {
    scene=artwork(active);
    badge=null;
    if(active.badge) {
      badge=new Image(); badge.onload=()=>drawPrint();badge.src=active.badge;
    }
    frame=active.frameColor;
    if(reset) {
      photos=[];printDate=undefined;
      still.width=0;
      notify('');
    }
    driveCopies=new WeakMap();
    decorate(document);
    boothAudio.setTrack(active.track);
    render();
    guestDisplay.refreshEvent(reset);
  }
  function sample() {
    const s=draft;
    if (!s) return;
    const c=get('samplePrint').getContext('2d');
    c.canvas.width=1000; c.canvas.height=sampleSingle?1190:2650;
    c.fillStyle=s.frameColor;c.fillRect(0,0,1000,c.canvas.height);
    const h=sampleSingle?880:760;
    for(let i=0;i<(sampleSingle?1:3);i++) {
      const x=60,y=60+i*800;
      c.fillStyle=s.backColor;c.fillRect(x,y,880,h);
      const pic=photos[i%photos.length] || sampleImage;
      if(pic && (pic.width || pic.naturalWidth)) {
        const scale=Math.min(pic.width/880,pic.height/h);
        c.drawImage(pic,(pic.width-880*scale)/2,(pic.height-h*scale)/2,880*scale,h*scale,x,y,880,h);
      }
    }
    footer(c,s,s.frameColor,printDate);
    get('sampleGreeting').textContent=s.greeting;
    get('sampleGreeting').style.font=font(s,24);
    get('studioSample').style.backgroundColor=s.inkColor;
    get('sampleGreeting').style.color=textColor(s.inkColor,'#162031');
    get('sampleStrip').setAttribute('aria-pressed',!sampleSingle);
    get('sampleSingle').setAttribute('aria-pressed',sampleSingle);
  }
  function redraw() {
    sampleImage=new Image();sampleImage.onload=sample;sampleImage.src=artwork(draft);
    draftBadge=null;
    if(draft.badge) {draftBadge=new Image();draftBadge.onload=sample;draftBadge.src=draft.badge;}
    sample();
  }
  function edit(next) {
    draft=next;
    for(const k of [...fields,'captionText','track']) get(k).value=draft[k];
    for(const k of toggles) get(k).checked=draft[k];
    for (const btn of get('presets').children) btn.setAttribute('aria-pressed',btn.textContent===draft.theme);
    get('eventInfo').textContent=(draft.id!==active.id?'Switches gallery. ':'Keeps this gallery. ')+(storage.folder?'Saves to the same Drive folder until you change Save locations.':'This PC is saving locally.');
    get('designMessage').textContent='';
    redraw();
  }
  async function upload(input,key) {
    const file=input.files[0];input.value='';
    if(!file)return;
    try {
      if(!['image/png','image/jpeg'].includes(file.type))throw Error();
      const source=await createImageBitmap(file);
      const canvas=document.createElement('canvas');
      const scale=Math.min(1,(key==='badge'?600:1600)/Math.max(source.width,source.height));
      canvas.width=Math.max(1,source.width*scale);canvas.height=Math.max(1,source.height*scale);
      canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
      source.close();
      draft[key]=key==='badge'?canvas.toDataURL():canvas.toDataURL('image/jpeg',.87);
      edit(draft);
    } catch {get('designMessage').textContent='Choose a valid JPEG or PNG image.';}
  }
  function showStorage() {
    const f=get('storageForm');
    for(const k of ['localFolder','folder','link']) f.elements[k].value=storage[k];
    get('storageMessage').textContent='';
    get('storage').showModal();
  }
  async function settings(data) {
    const result=await desktop.invoke('settings',{input:data || null});
    const changed=storage.localFolder!==result.localFolder || storage.folder!==result.folder;
    storage=result;
    get('album').hidden=!result.link;
    if(result.link)get('album').href=result.link;
    driveStatus.textContent=result.folder?'Auto-save on · This PC and Google Drive':'Local auto-save on · Set up Drive for QR codes';
    if(changed || data) {
      driveCopies=new WeakMap();
      guestDisplay.refreshEvent(true);
    }
    if(result.folder && !(await desktop.invoke('drive_ready')) && storage===result) driveStatus.textContent='Drive unavailable · Check Save locations';
  }
  function init() {
    get('album').onclick=e=>{
      e.preventDefault();
      desktop.invoke('open_album').catch(()=>notify('Check Drive and Save locations.'));
    };
    for (const button of document.querySelectorAll('[data-pick]')) button.onclick=async()=>{
      const selected=await desktop.invoke('pick_folder');
      if(selected) get('storageForm').elements[button.dataset.pick].value=selected;
    };
    get('design').onclick=()=>{sampleSingle=single;edit({...active});get('studio').showModal();};
    get('newEvent').onclick=()=>edit(preset('Birthday','e'+crypto.randomUUID().replaceAll('-','').slice(0,12)));
    for(const [name,colors] of Object.entries(presets)){
      const button=document.createElement('button');
      button.textContent=name; button.style.setProperty('--swatch',colors[3]);
      button.style.setProperty('--wash',colors[4]);
      button.onclick=()=>edit(preset(name,draft.id));
      get('presets').append(button);
    }
    for(const k of [...fields,'captionText','track']) get(k).oninput=()=>{draft[k]=get(k).value;redraw();};
    for(const k of toggles) get(k).onchange=()=>{draft[k]=get(k).checked;redraw();};
    get('sampleStrip').onclick=()=>{sampleSingle=false;sample();};
    get('sampleSingle').onclick=()=>{sampleSingle=true;sample();};
    get('logoUpload').onchange=e=>upload(e.target,'badge');
    get('backgroundUpload').onchange=e=>upload(e.target,'background');
    get('removeLogo').onclick=()=>{draft.badge='';edit(draft);};
    get('removeBackground').onclick=()=>{draft.background='';edit(draft);};
    get('exportEvent').onclick=()=>{
      desktop.invoke('save_as',{name:'Photobooth-event.json',content:JSON.stringify(draft)})
        .catch(err=>get('designMessage').textContent=String(err));
    };
    get('loadEvent').onclick=()=>get('loadDesign').click();
    get('loadDesign').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';
      if(!file)return;
      try {
        if(file.size>4500000)throw Error();
        edit(checked(JSON.parse(await file.text())));
      }catch{get('designMessage').textContent='Choose a valid exported event JSON file.';}
    };
    get('applyEvent').onclick=()=>{
      if(!draft.eventName.trim()&&!draft.badge){get('designMessage').textContent='Enter the event name or upload a logo.';return;}
      const reset=active.id!==draft.id;
      try{localStorage.setItem(key,JSON.stringify(draft));}catch{get('designMessage').textContent='Unable to save this design. Try a smaller image or enable browser storage.';return;}
      active={...draft};applyDesign(reset);get('studio').close();
    };
    document.querySelectorAll('[data-close]').forEach(btn=>btn.onclick=()=>btn.closest('dialog').close());
    get('storageButton').onclick=get('openStorage').onclick=showStorage;
    get('storageForm').onsubmit=async e=>{
      e.preventDefault();
      const button=e.target.querySelector('button.primary');button.disabled=true;
      try {
        await settings(Object.fromEntries(new FormData(e.target)));
        get('storage').close();
        if(get('studio').open) edit(draft);
      } catch(err){get('storageMessage').textContent=String(err);}
      finally{button.disabled=false;}
    };
    applyDesign(false);
    document.fonts.ready.then(()=>{scene=artwork(active);decorate(document);drawPrint();guestDisplay.refreshEvent();});
    settings().catch(()=>driveStatus.textContent='Cannot read settings. Check Save locations.');
  }
  return {init,decorate,footer,get storage(){return storage;},get active(){return active;},get scene(){return scene;}};
})();

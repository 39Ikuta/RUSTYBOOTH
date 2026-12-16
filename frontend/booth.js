'use strict';

const $ = selector => document.querySelector(selector);
const video = $('video');
const output = $('#output');
const still = $('#still');
const logo = new Image();
const artwork = $('h1 svg').cloneNode(true);
const svgUrl = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.outerHTML);
logo.src = svgUrl(artwork);
const icon = document.createElement('link');
icon.rel = 'icon';
artwork.setAttribute('viewBox', '0 0 117 117');
artwork.setAttribute('width', '117');
artwork.setAttribute('height', '117');
icon.href = svgUrl(artwork);
document.head.append(icon);
const filters = {
  Original: 'none',
  'B&W': 'grayscale(1) contrast(1.1)',
  Warm: 'sepia(.48) saturate(1.5) hue-rotate(-12deg)',
  Cool: 'hue-rotate(-28deg) saturate(1.15) brightness(1.05)',
  Vintage: 'sepia(.68) contrast(.9) saturate(.9)',
  Rosy: 'sepia(.36) saturate(1.55) hue-rotate(308deg)'
};
const frames = {
  White: '#ffffff', Black: '#28252c', Blue: '#56c4ff',
  Yellow: '#ffda38', Mint: '#a3e2ca', Lavender: '#c6b1ef'
};
let photos = [], single = false, filter = 'none', frame = frames.White;
const dateFormat = new Intl.DateTimeFormat('en-US', {month:'long', day:'numeric', year:'numeric'});
let printDate;
let stream = null, mirror = true, timerId;
let connecting = false, shooting = false, importing = false, generation = 0, target = null;
const shotCount = () => single ? 1 : 3;
const pressed = (button, state) => button.setAttribute('aria-pressed', state);

function notify(text, roast = false) {
  clearTimeout(timerId);
  $('#notice').classList.toggle('roast', roast);
  $('#notice').textContent = text;
  $('#notice').hidden = !text;
  timerId = setTimeout(() => $('#notice').hidden = true, roast ? 3100 : 5000);
}

for (const [name, effect] of Object.entries(filters)) {
  const button = document.createElement('button');
  const sample = new Image();
  sample.src = $("#scene").src;
  sample.alt = '';
  sample.style.filter = effect;
  button.append(sample, name);
  button.onclick = () => {
    boothAudio.say(name === 'B&W' ? 'mono' : name.toLowerCase());
    filter = effect;
    render();
  };
  $('#looks').append(button);
}
for (const [name, color] of Object.entries(frames)) {
  const button = document.createElement('button');
  button.title = name;
  button.setAttribute('aria-label', name);
  button.style.background = color;
  button.onclick = () => {
    boothAudio.say(name.toLowerCase());
    frame = color;
    render();
  };
  $('#swatches').append(button);
}
Array.from($('#formats').children).forEach((button, i) => {
  button.onclick = () => {
    single = Boolean(i);
    boothAudio.say(single ? 'polaroid' : 'strip');
    render();
  };
});

function drawHolly(ctx, x, y, side) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  ctx.strokeStyle = '#103b36';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  const leaf = new Path2D('M0 0Q-14-22-6-32Q-31-29-35-55Q-45-42-69-51Q-59-30-72-19Q-47-21-43-5Q-20-14 0 0');
  for (const color of ['#19855c', '#3cab65']) {
    ctx.fillStyle = color;
    ctx.fill(leaf);
    ctx.stroke(leaf);
    ctx.rotate(-1.18);
  }
  ctx.fillStyle = '#ed2940';
  for (const [cx,cy] of [[-9,-12], [-9,13], [14,0]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI*2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawPrint() {
  output.width = 1000;
  output.height = single ? 1190 : 2650;
  const ctx = output.getContext('2d');
  const height = single ? 880 : 760;
  ctx.fillStyle = frame;
  ctx.fillRect(0, 0, output.width, output.height);
  $('#board').classList.toggle('single', single);
  $('#slots').replaceChildren();
  for (let i = 0; i < shotCount(); i++) {
    const y = 60 + i * (height + 40);
    const image = photos.length && photos[i % photos.length];
    if (image) {
      const scale = Math.min(image.width / 880, image.height / height);
      const w = 880 * scale, h = height * scale;
      ctx.save();
      ctx.filter = filter;
      ctx.drawImage(image, (image.width-w)/2, (image.height-h)/2, w, h, 60, y, 880, height);
      ctx.restore();
    } else {
      ctx.fillStyle = '#e4f1ed';
      ctx.fillRect(60, y, 880, height);
      ctx.save();
      ctx.translate(500, y+height/2);
      ctx.scale(9, 9);
      ctx.translate(-12, -12);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#7daca2';
      ctx.lineWidth = 1.7;
      ctx.stroke(new Path2D($('#camera path').getAttribute('d')));
      ctx.beginPath();
      ctx.arc(12,13,4,0,2*Math.PI);
      ctx.stroke();
      ctx.restore();
    }
    const slot = document.createElement('button');
    slot.style.top = 100*y/output.height + '%';
    slot.style.height = 100*height/output.height + '%';
    slot.title = (image ? 'Replace' : 'Import') + ' photo ' + (i+1);
    slot.setAttribute('aria-label', slot.title);
    slot.onclick = () => chooseFiles(i);
    slot.disabled = shooting || importing;
    $('#slots').append(slot);
  }
  studio.footer(ctx, studio.active, frame, printDate);
}

function sizeCrop(feed, mask) {
  mask.hidden = feed.hidden || !feed.videoWidth;
  if (mask.hidden) return;
  const aspect = single ? 1 : 880/760;
  const scale = Math.min(feed.clientWidth/feed.videoWidth, feed.clientHeight/feed.videoHeight);
  const height = Math.min(feed.videoHeight, feed.videoWidth/aspect) * scale;
  mask.style.height = height + 'px';
  mask.style.width = height*aspect + 'px';
}
const showCrop = () => sizeCrop(video, $('#mask'));
new ResizeObserver(showCrop).observe($('.stage'));
video.onresize = showCrop;

function render() {
  const live = !!stream && video.readyState >= 2;
  const frozen = shooting || importing;
  const hasPhoto = photos.length > 0;
  video.hidden = !live;
  still.hidden = live || !hasPhoto;
  $('#scene').hidden = live || hasPhoto;
  if (!still.hidden) {
    const photo = photos[0];
    still.width = photo.width;
    still.height = photo.height;
    still.getContext('2d').drawImage(photo, 0, 0);
  }
  video.style.transform = mirror ? 'scaleX(-1)' : '';
  for (const media of [video, still, $('#scene')]) media.style.filter = filter;
  showCrop();
  $('.stage').classList.toggle('live', live);
  $('#status').textContent = connecting ? 'Connecting…' : live ? (demoTimer ? 'Demo camera' : 'Camera on') : hasPhoto ? 'Preview' : 'Camera off';
  $('#start span').textContent = shooting || connecting ? 'Cancel' : live ? single ? 'Take photo' : 'Take 3 shots' : 'Start camera';
  $('#start').disabled = importing;
  $('#enlarge').hidden = !hasPhoto || frozen;
  $('#stop').hidden = !live || shooting;
  $('#import').hidden = shooting;
  for (const control of document.querySelectorAll('#design,#settingsButton,#storageButton,#type,#demo,#import,#seconds,#flip,#formats button,#clear,#looks button,#swatches button')) {
    control.disabled = frozen;
  }
  $('#downloadButton').disabled = frozen || desktop.busy;
  $('#showPrint').disabled = frozen || !hasPhoto;
  pressed($('#demo'), !!demoTimer);
  $('#demo').disabled = frozen || (live && !demoTimer);
  $('#demo').lastChild.textContent = demoTimer ? 'Stop demo' : 'Try demo';
  pressed($('#flip'), mirror);
  const groups = [
    ['#looks', Object.values(filters).indexOf(filter)],
    ['#swatches', Object.values(frames).indexOf(frame)],
    ['#formats', Number(single)]
  ];
  for (const [id, current] of groups) Array.from($(id).children).forEach((el,i) => pressed(el, i === current));
  drawPrint();
  handsFree.refresh();
  guestDisplay.sync();
}

function stopCamera() {
  handsFree.stop();
  if (shooting) {
    boothAudio.quiet();
    guestDisplay.discard(generation);
  }
  generation++;
  connecting = false;
  shooting = false;
  $('#count').textContent = '';
  if (stream) stream.getTracks().forEach(track => track.stop());
  stream = null;
  clearInterval(demoTimer);
  demoTimer = null;
  video.srcObject = null;
  render();
}

let demoTimer;
function demoCamera() {
  const source = document.createElement('canvas');
  source.width = 1280;
  source.height = 720;
  const ctx = source.getContext('2d');
  function tick() {
    const time = performance.now()/1000;
    ctx.drawImage($('#scene'), 0, 0, source.width, source.height);
    ctx.fillStyle = 'white';
    for (let i=1; i<=100; i++) {
      ctx.beginPath();
      ctx.arc((i*171+40*Math.sin(time+i))%1280, (i*421+time*(40+i%7*8))%720, 2+i%5,0,Math.PI*2);
      ctx.fill();
    }
    if (studio.active.theme==='Christmas' && !studio.active.badge)
      ctx.drawImage(logo, 345+65*Math.sin(time), 235+24*Math.cos(time*2),590,186);
  }
  tick();
  demoTimer = setInterval(tick, 50);
  return source.captureStream(20);
}

async function startCamera(demo = false) {
  boothAudio.say('open');
  if (!demo && !navigator.mediaDevices?.getUserMedia) {
    notify('Camera unavailable. Try demo mode or import photos.');
    return;
  }
  const id = ++generation;
  connecting = true;
  render();
  try {
    const incoming = demo ? demoCamera() : await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: {ideal:1920}, height: {ideal:1080} },
      audio: false
    });
    if (generation !== id) {
      incoming.getTracks().forEach(track => track.stop());
      return;
    }
    stream = incoming;
    incoming.getVideoTracks()[0].onended = () => {
      if (stream !== incoming) return;
      stopCamera();
      notify('Camera disconnected. Reconnect it or import photos.');
    };
    video.srcObject = stream;
    await video.play();
    if (generation === id) {
      connecting = false;
      render();
    }
  } catch (error) {
    if (generation !== id) return;
    stopCamera();
    notify(error.name === 'NotAllowedError'
      ? 'Camera blocked. Check Windows camera permissions and retry, or choose Try demo.'
      : 'Camera unavailable. Check the webcam or import photos.');
  }
}

function snapshot() {
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0);
  return canvas;
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// The index matches the recorded line in assets/audio/roast-N.wav.
const roasts = [
  "Oh, great. Another cover model.",
  "Save some good looks for the rest of us!",
  "That smile should come with a warning.",
  "Okay, show-off. We get it.",
  "Who invited the supermodel?",
  "Your mirror deserves overtime.",
  "Even the camera is blushing.",
  "You just put the filters out of work.",
  "Wow. Humble as ever, I see.",
  "Stop flirting with my lens!",
  "The sun called. It wants its job back.",
  "Oh, please. Even your bad angle is good.",
  "That pose was way too rehearsed.",
  "Look at you, stealing the spotlight again.",
  "I said smile, not steal the whole show!",
  "How many mirrors did you practice on?"
];
const recentRoasts = [];

function reactToPhoto() {
  const options = roasts.map((_, i) => i).filter(i => !recentRoasts.includes(i));
  const pick = options[Math.floor(Math.random() * options.length)];
  recentRoasts.push(pick);
  if (recentRoasts.length > 6) recentRoasts.shift();
  notify(roasts[pick], true);
  return boothAudio.say('roast-' + pick);
}

async function shutter() {
  notify('');
  if (connecting || shooting) boothAudio.say('cancel');
  if (connecting) return stopCamera();
  if (shooting) {
    guestDisplay.discard(generation);
    generation++;
    shooting = false;
    $('#count').textContent = '';
    render();
    return;
  }
  if (!stream) return startCamera();
  return beginCapture();
}

async function beginCapture() {
  if (!stream || connecting || shooting || importing) return;
  handsFree.pause(true);
  const id = ++generation, shots = [];
  const delay = Number($('#seconds').value);
  shooting = true;
  guestDisplay.clearPrint();
  render();
  try {
    for (let i = 0; i < shotCount(); i++) {
      $('#status').textContent = 'Shot ' + (i+1) + ' of ' + shotCount();
      for (let n = delay; n > 0; n--) {
        $('#count').textContent = n;
        boothAudio.say(n);
        await wait(1000);
        if (id !== generation) return;
      }
      $('#count').textContent = '';
      shots.push(snapshot());
      guestDisplay.addShot(shots[i],single,filter,id);
      boothAudio.shutter();
      $('#flash').animate([{opacity:.88},{opacity:0}], 240);
      await wait(280); // Let the shutter chime finish before the spoken reaction.
      if (id !== generation) return;
      const reaction = studio.active.roastsOn && reactToPhoto();
      if (i + 1 < shotCount()) {
        // Keep a reading pause with Voice off, and never stall on failed audio.
        await Promise.all([wait(1500), Promise.race([reaction, wait(3200)])]);
        await wait(200); // Separate the punchline from the next spoken number.
        if (id !== generation) return;
        notify('');
      }
    }
    photos = shots;
    photos.demo = !!demoTimer;
    printDate = new Date();
    shooting = false;
    render();
    desktop.save(true);
  } catch {
    if (id === generation) {
      stopCamera();
      notify('Capture failed. Reconnect your camera and try again.');
    }
  }
}
function revealPrint() {
  if (matchMedia('(max-width:900px)').matches) $('.print').scrollIntoView({block:'nearest'});
}

function chooseFiles(index) {
  boothAudio.say(index !== null && photos.length ? 'replace' : 'import');
  target = index;
  $('#files').multiple = index === null && !single;
  $('#files').click();
}
async function readPhoto(file) {
  if (!['image/png','image/jpeg'].includes(file.type)) throw new Error();
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    const scale = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    canvas.fromFile = true;
    return canvas;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}
$('#files').onchange = async event => {
  const files = Array.from(event.target.files);
  event.target.value = '';
  if (!files.length) return;
  if (files.length > shotCount()) return notify('Choose up to three photos for a strip.');
  importing = true;
  guestDisplay.clearPrint();
  if (connecting) stopCamera();
  else render();
  try {
    const images = [];
    for (const file of files) images.push(await readPhoto(file));
    if (target !== null && photos.length) {
      photos = Array.from({length:Math.max(photos.length, shotCount())}, (_,i) => photos[i % photos.length]);
      photos[target] = images[0];
    } else {
      photos = images;
    }
    printDate = new Date();
    notify('');
    if (!stream) revealPrint();
  } catch {
    notify('Could not open that image. Choose a valid JPEG or PNG.');
    return;
  } finally {
    importing = false;
    render();
  }
  desktop.save(true);
};
$('#showPrint').onclick = () => {
  const variant = [single, filter, frame, $('#type').value.toLowerCase()].join('|');
  guestDisplay.selectPrint(driveCopies.get(photos)?.get(variant),'Download this version first to get its Drive link.');
  guestDisplay.preview(output.toDataURL('image/jpeg',.96),true);
};
$('#downloadButton').onclick = () => {
  boothAudio.say(photos.length ? 'download' : 'empty');
  if (!photos.length) return notify('Take or import photos to make your print first.');
  desktop.save(false);
};
$('#type').onchange = e => {
  $('#extension').textContent = e.target.value;
  boothAudio.say(e.target.value.toLowerCase());
};
$('#demo').onclick = () => {
  if (demoTimer) return stopCamera();
  mirror = false;
  return startCamera(true);
};
$('#start').onclick = shutter;
$('#stop').onclick = () => { stopCamera(); boothAudio.say('stop'); };
$('#import').onclick = () => chooseFiles(null);
$('#flip').onclick = () => {
  mirror = !mirror;
  boothAudio.say(mirror ? 'mirror-on' : 'mirror-off');
  render();
};
$('#seconds').onchange = e => {
  $('#delay').textContent = e.target.value + 's';
  boothAudio.say(e.target.value + 's');
};
$('#guide').onclick = () => {
  boothAudio.say('guide');
  $('dialog').showModal();
};
document.querySelectorAll('dialog form[method="dialog"]').forEach(form => {
  form.onsubmit = () => boothAudio.say('close');
});
$('#enlarge').onclick = () => {
  boothAudio.say('preview');
  $('#viewer img').src = output.toDataURL();
  $('#viewer').showModal();
};
$('#viewer').onclose = () => $('#viewer img').removeAttribute('src');
$('#clear').onclick = () => {
  boothAudio.say('reset');
  photos = [];
  guestDisplay.clearPrint();
  printDate = undefined;
  filter = 'none';
  frame = studio.active.frameColor;
  single = false;
  mirror = true;
  still.width = 0;
  notify('');
  stopCamera();
};
window.addEventListener('pagehide', stopCamera);
studio.init();
logo.decode().then(drawPrint);

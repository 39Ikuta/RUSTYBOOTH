'use strict';

const driveStatus = document.getElementById('driveStatus');
let driveCopies = new WeakMap();

const desktop = (() => {
  const invoke = window.__TAURI__.core.invoke;
  let latest = 0, pending = 0;
  async function save(automatic) {
    const ext = $('#type').value.toLowerCase();
    const storage = studio.storage;
    const event = studio.active.id;
    const group = photos;
    const capture = generation, layout = single, effect = filter;
    const variant = [layout, effect, frame, ext].join('|');
    const copies = driveCopies.get(group) || new Map();
    driveCopies.set(group,copies);
    const previous = copies.get(variant);
    const name = previous || 'PHOTOBOOTH-' + (layout?'Polaroid':'Strip') + '-' + Date.now() +
      (event ? '-' + event : '') + '.' + ext;
    const attempt = ++latest;
    const current = () => attempt===latest && storage===studio.storage && event===studio.active.id &&
      capture===generation && group===photos && copies===driveCopies.get(group);
    const demo = group.demo;
    guestDisplay.selectPrint('',demo?'Demo print':'Saving your print…');
    pending++;
    $('#downloadButton').disabled=true;
    try {
      const image = output.toDataURL('image/'+ext,.96);
      const content = image.split(',')[1];
      if (!content) throw Error('Could not render this print.');
      if (demo) {
        if (!automatic) await invoke('save_as',{name,content});
        if (current()) {
          guestDisplay.saved(name,group,layout,effect,'');
          guestDisplay.preview(image);
          guestDisplay.selectPrint('','Demo photos stay off Drive.');
        }
        return;
      }
      driveStatus.textContent='Saving print…';
      let local=false;
      if (automatic) {
        try {
          await invoke('write_print',{storage,name,content,drive:false});
          local=true;
        } catch {
          notify('Could not save locally. Choose another location for this print.');
        }
      }
      if (!local) {
        local=await invoke('save_as',{name,content}).catch(()=>false);
        if (!automatic && !local) {
          if(current()) {
            driveStatus.textContent='Download cancelled or unavailable.';
            guestDisplay.selectPrint(previous);
          }
          return;
        }
      }
      if (current() && local) {
        guestDisplay.preview(image);
        driveStatus.textContent=storage.folder?'Saved on this PC · Copying to Drive…':'Saved on this PC · Local only';
      }
      let driveName=previous;
      if (storage.folder && !previous) {
        try {
          await invoke('write_print',{storage,name,content,drive:true});
          copies.set(variant,name);
          driveName=name;
        } catch {
          if (current()) notify('Drive copy failed. Check Save locations and retry Download.');
        }
      }
      if (storage!==studio.storage || event!==studio.active.id || copies!==driveCopies.get(group)) return;
      if (local || driveName) guestDisplay.saved(name,group,layout,effect,driveName);
      if (attempt===latest && !current()) {
        driveStatus.textContent=driveName?'Saved to Drive folder':local?'Saved on this PC':'Save failed · Retry Download';
      }
      if (!current()) return;
      if (!local && driveName) guestDisplay.preview(image);
      if (automatic && (!local || (storage.folder && !driveName))) handsFree.saveFailed();
      driveStatus.textContent=(local?'Saved on this PC':'Local save failed · Retry Download') +
        (driveName?' · Saved to Drive folder':storage.folder?' · Drive unavailable':' · Local only');
      guestDisplay.selectPrint(driveName,'No Drive copy yet. Ask the host to retry.');
    } catch(err) {
      if(current()) {
        driveStatus.textContent='Save failed · Retry Download';
        notify(String(err));
        if (automatic) handsFree.saveFailed();
      }
    } finally {
      pending--;
      $('#downloadButton').disabled=shooting || importing || pending>0;
    }
  }
  return {invoke,save,get busy(){return pending>0;}};
})();

'use strict';

// All timestamps refer to camera frames, never worker completion times.
function gestureGate(locked = false) {
  return {locked, since:null, last:null, wrist:null, samples:0, progress:0, fire:false};
}

function readGesture(state, poses, sign, now) {
  const next = gestureGate(state.locked);
  const gap = state.last === null || now - state.last > 450 || now <= state.last;
  next.last = now;
  if (state.locked) {
    if (poses.some(p => p.sign === sign && p.score >= .35)) return next;
    next.since = gap ? now : (state.since ?? now);
    return now - next.since >= 800 ? gestureGate() : next;
  }

  // Follow the same wrist. Allow a small confidence dip while holding.
  const distance = p => state.wrist ? Math.hypot(p.x-state.wrist.x, p.y-state.wrist.y) : 0;
  const threshold = sign === 'Open_Palm' ? .65 : .75;
  const same = p => state.wrist && !gap && distance(p) <= .2;
  const hand = poses.filter(p => p.sign === sign && p.score >= (same(p) ? threshold-.10 : threshold))
    .sort((a,b) => distance(a)-distance(b))[0];
  if (!hand) return next;
  next.wrist = hand;
  next.since = same(hand) ? state.since : now;
  next.samples = same(hand) ? state.samples + 1 : 1;
  next.progress = Math.min(1, (now-next.since)/1500, next.samples/6);
  return next.progress === 1 ? {...gestureGate(true), fire:true} : next;
}

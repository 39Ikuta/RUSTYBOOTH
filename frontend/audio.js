'use strict';

// Keep the booth usable from a local file, with no speech service or microphone.
const boothAudio = (() => {
  const music = new Audio();
  music.preload = 'none';
  music.src = 'assets/audio/christmas.wav';
  const snap = new Audio('assets/audio/snap.wav');
  const speech = new Audio();
  const musicButton = document.querySelector('#music');
  const voiceButton = document.querySelector('#audio');
  let musicOn = false, voiceOn = true;
  let track = 'christmas';
  music.loop = true;
  music.volume = .52;
  snap.volume = .65;

  let finishCue;
  function speechEnded() {
    music.volume = .52;
    finishCue?.();
    finishCue = null;
  }
  speech.onended = speech.onerror = speechEnded;

  function quiet() {
    speech.pause();
    snap.pause();
    speechEnded();
  }

  function say(cue) {
    if (!voiceOn || document.hidden) return;
    speech.pause();
    speechEnded();
    speech.src = 'assets/audio/' + cue + '.wav';
    music.volume = .13;
    return new Promise(resolve => {
      finishCue = resolve;
      speech.play().catch(() => {
        if (finishCue === resolve) speechEnded();
      });
    });
  }

  function setMusic(on) {
    musicOn = on;
    musicButton.setAttribute('aria-pressed', on);
    musicButton.title = on ? 'Pause music' : 'Play music';
    if (!on) return music.pause();
    music.play().catch(error => {
      if (error.name !== 'AbortError') setMusic(false);
    });
  }

  // Start after a user gesture. A deliberate pause lasts until Music is pressed again.
  document.addEventListener('click', event => {
    if (track !== 'off' && !event.target.closest('#music, #audio')) setMusic(true);
  }, { capture: true, once: true });

  musicButton.onclick = () => {
    setMusic(!musicOn);
    say(musicOn ? 'music-on' : 'music-off');
  };
  voiceButton.onclick = () => {
    voiceOn = !voiceOn;
    voiceButton.setAttribute('aria-pressed', voiceOn);
    voiceButton.title = voiceOn ? 'Mute voice and shutter' : 'Enable voice and shutter';
    voiceButton.querySelector('use').setAttribute('href', voiceOn ? '#sound' : '#mute');
    if (voiceOn) say('voice');
    else quiet();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      music.pause();
      quiet();
    } else if (musicOn) setMusic(true);
  });

  function shutter() {
    if (!voiceOn || document.hidden) return;
    snap.currentTime = 0;
    snap.play().catch(() => {});
  }
  function setTrack(value) {
    if (value === track) return;
    track = value;
    music.src = value === 'christmas' ? 'assets/audio/christmas.wav' : 'assets/audio/party.wav';
    setMusic(musicOn && value !== 'off');
  }
  return { say, shutter, quiet, setTrack };
})();

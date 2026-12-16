'use strict';

// Classic worker so the MediaPipe loader can use importScripts for its local runtime.
let recognizer;
async function initialize() {
  const { GestureRecognizer } = await import('./assets/gestures/vision_bundle.mjs');
  const asset = name => new URL('assets/gestures/' + name, self.location.href).href;
  const files = {
    wasmLoaderPath:asset('vision_wasm_internal.js'),
    wasmBinaryPath:asset('vision_wasm_internal.wasm')
  };
  recognizer = await GestureRecognizer.createFromOptions(files, {
    baseOptions:{modelAssetPath:asset('gesture_recognizer.task'), delegate:'CPU'},
    runningMode:'VIDEO', numHands:2,
    minHandDetectionConfidence:.55, minHandPresenceConfidence:.55, minTrackingConfidence:.5
  });
}

self.onmessage = async ({data}) => {
  const {frame, time} = data;
  try {
    if (data.init) {
      await initialize();
      self.postMessage({ready:true});
      return;
    }
    const result = recognizer.recognizeForVideo(frame, time);
    const diagonal = Math.hypot(frame.width,frame.height);
    const poses = result.gestures.map(([top],i) => {
      const wrist = result.landmarks[i][0];
      return {x:wrist.x*frame.width/diagonal, y:wrist.y*frame.height/diagonal,
        sign:top?.categoryName, score:top?.score || 0};
    });
    self.postMessage({poses,time});
  } catch (error) {
    console.error('Gesture detector',error.message);
    self.postMessage({failed:true});
  } finally {
    frame?.close();
  }
};

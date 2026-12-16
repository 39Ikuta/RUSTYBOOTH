// Run with node --test tests/gesture-gate.cjs. No webcam or npm packages needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const {gestureGate, readGesture} = vm.runInNewContext(
  readFileSync(join(__dirname, '../frontend/gesture-gate.js'), 'utf8') + '\n({gestureGate, readGesture})'
);
const palm = {sign:'Open_Palm',score:.9,x:.1,y:.2};
const peace = {...palm,sign:'Victory'};
function feed(sign='Open_Palm') {
  let gate = gestureGate(), time = 0;
  return (poses, frames=1, step=100) => {
    for (let i=0; i<frames; i++) gate=readGesture(gate, poses, sign, time+=step);
    return gate;
  };
}

test('one sustained sign starts exactly once until a fresh release', () => {
  const sample=feed();
  assert.equal(sample([palm],15).fire,false);
  assert.equal(sample([palm]).fire,true);
  assert.equal(sample([palm],100).locked,true);
  assert.equal(sample([],8).locked,true);
  assert.equal(sample([],1,500).locked,true);
  assert.equal(sample([],8).locked,false);
  assert.equal(sample([palm],16).fire,true);
});

test('wrong sign, low confidence, hand change and camera stalls break progress', () => {
  const sample=feed('Victory');
  assert.equal(sample([palm],20).progress,0);
  assert.equal(sample([{...peace,score:.70}],20).progress,0);
  sample([peace],10);
  assert.equal(sample([{...peace,x:.8}]).progress,0);
  sample([peace],10);
  assert.equal(sample([peace],1,451).progress,0);
  sample([peace],9);
  assert.equal(sample([]).progress,0);
  assert.equal(sample([peace],16).fire,true);
});

test('short confidence dips are allowed only for the current wrist', () => {
  const sample=feed(), weak={...palm,score:.6};
  assert.equal(sample([weak],10).progress,0);
  sample([palm]);
  assert.equal(sample([weak],15).fire,true);
  assert.equal(sample([weak],20).locked,true);
});

test('a sparse stream needs six observations, even after 1.5 seconds', () => {
  const sample=feed();
  assert.equal(sample([palm],5,400).fire,false);
  assert.equal(sample([palm],1,400).fire,true);
});

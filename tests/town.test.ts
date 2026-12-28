import assert from 'node:assert/strict';
import test from 'node:test';
import { REST, expressionTile, idleLoopMs, idleTile, mallowAtlas, poseTile } from '../src/motion.ts';
import { greetAt, greetingColumns, greetingFrames } from '../src/town-motion.ts';

const tile = (time: number, sinceTap?: number, reduced?: boolean) =>
  greetingFrames[greetAt(time, sinceTap, reduced)];

test('all welcome frames are packed workshop poses, including the whole idle and greeting loop', () => {
  const { width, height, frameCount } = mallowAtlas;
  assert.ok(width * greetingColumns <= 2048);
  assert.ok(height * Math.ceil(greetingFrames.length / greetingColumns) <= 2048);
  assert.equal(new Set(greetingFrames).size, greetingFrames.length);
  for (const pose of greetingFrames) assert.ok(Number.isInteger(pose) && pose >= 0 && pose < frameCount);
  const cycle = idleLoopMs + 3200;
  for (let t = 0; t < cycle; t += 7) {
    assert.ok(Number.isInteger(tile(t)), 'empty frame at ' + t);
    assert.equal(tile(t), tile(t + cycle));
    if (t < idleLoopMs) assert.equal(tile(t), idleTile(t, false));
  }
});

test('touching the greeter interrupts idle with an ear flick and holds a smile', () => {
  const smile = expressionTile('smile', poseTile('listen', 0), 3);
  for (const start of [0, 2400, idleLoopMs - 10, idleLoopMs + 2580]) {
    assert.equal(tile(start + 180, 180), poseTile('ear-left', 1));
    assert.equal(tile(start + 600, 600), smile);
    assert.equal(tile(start + 1340, 1340), smile);
    assert.equal(tile(start + 1800, 1800), tile(start + 1800));
  }
});

test('reduced motion keeps a still welcome with one temporary expression on request', () => {
  for (const t of [0, 2380, 6800, 9990, 12070, 20000]) {
    assert.equal(tile(t, Infinity, true), REST);
    assert.notEqual(tile(t, 0, true), REST);
    assert.equal(tile(t, 0, true), tile(t, 1049, true));
    assert.equal(tile(t, 1050, true), REST);
  }
});

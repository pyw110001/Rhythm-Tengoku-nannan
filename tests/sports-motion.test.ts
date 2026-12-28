import test from 'node:test';
import assert from 'node:assert/strict';
import { sportMotion, surfRide } from '../src/sports-motion.ts';
import { SPORTS, type Sport, type SportEvent } from '../src/sports-rhythm.ts';

const sample = (sport: Sport, ms: number, event: SportEvent | null = null, reduced = false) =>
  sportMotion(sport, { ms, event, mode: 'play', fromMs: 0, reduced });

test('every measured attack is a visual beat and every target has a silent preparation', () => {
  for (const name of ['aerobics', 'ski', 'surf'] as const) {
    const chart = SPORTS[name];
    chart.beats.forEach((beat, i) => assert.equal(sample(name, beat).beat, i));
    chart.targets.forEach((target, i) => {
      const ready = sample(name, target - 240);
      assert.equal(ready.pose, 1);
      assert.equal(ready.index, i);
      assert.equal(sample(name, target).accent, 1);
      assert.equal(sample(name, target).hit, false);
    });
  }
});

test('a hit or miss stays readable past the impact and an early hit retires the current cue', () => {
  for (const name of ['aerobics', 'ski', 'surf'] as const) {
    const t = SPORTS[name].targets[0];
    const hit: SportEvent = { index: 0, timeMs: t - 110, verdict: 'good', deltaMs: -110 };
    const miss: SportEvent = { index: 0, timeMs: t + 160, verdict: 'miss', deltaMs: 0 };
    assert.equal(sample(name, t, hit).index, 1);
    assert.equal(sample(name, hit.timeMs + 490, hit).pose, 2);
    assert.equal(sample(name, miss.timeMs + 550, miss).pose, 3);
    assert.equal(sportMotion(name, { ms: t, event: hit, mode: 'count', fromMs: 3000, reduced: false }).pose, 0);
  }
});

test('the count stays in phase through the pickup and on resuming a later phrase', () => {
  for (const name of ['aerobics', 'ski'] as const) {
    const chart = SPORTS[name];
    for (const fromMs of [0, chart.bars[2]]) {
      const first = fromMs || chart.beats[0];
      const count = (ms: number) => sportMotion(name, { ms, event: null, mode: 'count', fromMs, reduced: false });
      assert.equal(count(first - chart.beatMs).pulse, 1);
      assert.ok(count(first - 1).pulse < 0.001);
      assert.equal(sample(name, first).pulse, 1);
    }
  }
});

test('the wave stays continuous and the raised ears stay in frame at every crest', () => {
  for (const [index, target] of SPORTS.surf.targets.entries()) {
    for (const deltaMs of [-160, 0, 160]) {
      const timeMs = target + deltaMs;
      const event: SportEvent = { index, timeMs, verdict: 'good', deltaMs };
      for (let age = 0; age < 1160; age += 20) {
        const ride = surfRide(sample('surf', timeMs + age, event));
        assert.equal(ride.water, surfRide(sample('surf', timeMs + age)).water);
        // Ear tips occupy the middle-right of the 768 × 512 cell.
        const top = ride.y - ride.width * (.66 + Math.abs(ride.angle) * .24);
        assert.ok(top > 0, 'ear clipped at ' + timeMs + ' + ' + age);
      }
      const reduced = sample('surf', timeMs + 370, event, true);
      assert.equal(reduced.pose, 2);
      assert.equal(surfRide(reduced).jump, 0);
    }
  }
});

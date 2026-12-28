import assert from 'node:assert/strict';
import test from 'node:test';
import { sportTracks } from '../src/sports-tracks.ts';
import { HILL_DURATION_MS, HILL_TURNS } from '../src/hill-rhythm.ts';
import { SPORTS, SportJudge } from '../src/sports-rhythm.ts';

test('aerobics half-time replies and ski waltz turns use the first takes and their own measured accents', () => {
  for (const name of ['aerobics', 'ski'] as const) {
    const chart = SPORTS[name];
    const mat = name === 'aerobics';
    assert.equal(chart.track, name);
    assert.equal(chart.durationMs, mat ? 73973.5 : 71373.5);
    assert.equal(chart.beatMs, mat ? 1034 : 1066);
    assert.equal(chart.targets.length, mat ? 34 : 32);
    assert.deepEqual(chart.targets.slice(0, 2), mat ? [2736, 3768] : [1542, 3670]);
    assert.deepEqual(chart.beats, sportTracks[name].beats);
    for (const [i, bar] of chart.bars.entries()) {
      assert.equal(bar, chart.beats[i * 4]);
      assert.equal(chart.targets[i * 2], chart.beats[i * 4 + (mat ? 2 : 1)]);
      assert.equal(chart.targets[i * 2 + 1], chart.beats[i * 4 + 3]);
    }
  }
});

test('surf jumps on every third beat across both halves of hill relays, excluding the silent ending', () => {
  const surf = SPORTS.surf;
  if (sportTracks.surf.available) {
    assert.equal(surf.track, 'surf');
    assert.deepEqual(surf.targets, sportTracks.surf.beats.filter((_, i) => i % 4 === 2));
    return;
  }
  assert.equal(surf.track, 'hill');
  assert.equal(surf.durationMs, HILL_DURATION_MS);
  assert.equal(surf.beatMs, 806);
  assert.equal(surf.bars.length, 22);
  assert.equal(surf.targets.length, 22);
  assert.equal(surf.beats.length, 87);
  assert.equal(surf.beats.includes(HILL_TURNS.at(-1)!.beats.at(-1)!), false);
  assert.deepEqual(surf.targets.slice(3, 6), [11740, 14972, 18198]);
  assert.deepEqual(surf.bars.slice(-2), [65188, 68448]);
  assert.equal(surf.targets.at(-1), 70192);
  for (let i = 0; i < surf.bars.length; i++) {
    assert.equal(surf.bars[i], surf.beats[i * 4]);
    assert.equal(surf.targets[i], surf.beats[i * 4 + 2]);
  }
});

test('exact window boundaries and signed errors are shared by the three sports', () => {
  for (const chart of Object.values(SPORTS)) {
    for (const sign of [-1, 1]) {
      for (const [distance, verdict] of [[70, 'perfect'], [70.25, 'good'], [160, 'good'], [160.25, 'extra']] as const) {
        const judge = new SportJudge(chart);
        const deltaMs = sign * distance;
        const timeMs = chart.targets[0] + deltaMs;
        assert.equal(judge.advance(chart.targets[0] + 160), null);
        const event = judge.tap(timeMs);
        assert.deepEqual(event, { index: 0, verdict, timeMs, deltaMs });
        assert.equal(judge.results[0], verdict === 'extra' ? null : event);
      }
    }
  }
});

test('early presses, misses and duplicates never consume another target or upgrade the first hit', () => {
  const chart = SPORTS.aerobics;
  const judge = new SportJudge(chart);
  const [first, second, third] = chart.targets;
  assert.equal(judge.tap(chart.beats[0]).verdict, 'extra');
  const good = judge.tap(first - 112);
  assert.equal(good.verdict, 'good');
  assert.equal(judge.tap(first).verdict, 'extra');
  assert.equal(judge.tap(first + 15).index, 0);
  assert.equal(judge.results[0], good);
  assert.equal(judge.tap(second + 161).verdict, 'extra');
  assert.equal(judge.results[1], null);
  const miss = judge.advance(second + 161);
  assert.deepEqual(miss, { index: 1, verdict: 'miss', timeMs: second + 160, deltaMs: 0 });
  assert.equal(judge.tap(second).verdict, 'extra');
  assert.equal(judge.results[1], miss);
  assert.equal(judge.results[2], null);
  assert.equal(judge.tap(third).verdict, 'perfect');
  assert.equal(judge.extras.length, 5);
});

test('a single late frame catches up all misses exactly once, keeping intervening hits', () => {
  for (const chart of Object.values(SPORTS)) {
    const judge = new SportJudge(chart);
    const hit = judge.tap(chart.targets[1]);
    assert.equal(judge.advance(chart.targets[4])?.index, 3);
    assert.equal(judge.results[1], hit);
    assert.equal(judge.results[4], null);
    assert.equal(judge.advance(chart.durationMs)?.index, chart.targets.length - 1);
    assert.equal(judge.advance(chart.durationMs), null);
    assert.equal(judge.results.filter(e => e?.verdict === 'miss').length, chart.targets.length - 1);
  }
});

test('resuming a bar discards its hits, misses and extras while preserving the prior bars', () => {
  for (const chart of Object.values(SPORTS)) {
    const judge = new SportJudge(chart);
    const bar = chart.bars[5];
    const first = chart.targets.findIndex(at => at >= bar);
    judge.tap(chart.targets[first - 1]);
    const earlier = judge.tap(bar - 1);
    judge.tap(bar);
    judge.tap(chart.targets[first]);
    judge.advance(chart.durationMs);
    const previous = judge.results.slice(0, first);
    judge.rewind(bar);
    assert.deepEqual(judge.extras, [earlier]);
    assert.deepEqual(judge.results.slice(0, first), previous);
    assert.ok(judge.results.slice(first).every(event => event === null));
    assert.equal(judge.tap(chart.targets[first]).verdict, 'perfect');
    judge.rewind(0);
    assert.deepEqual(judge.extras, []);
    assert.ok(judge.results.every(event => event === null));
  }
});

test('invalid clock samples do not affect a score, and every real target can score once', () => {
  for (const chart of Object.values(SPORTS)) {
    const judge = new SportJudge(chart);
    assert.equal(judge.advance(NaN), null);
    assert.equal(judge.advance(Infinity), null);
    assert.equal(judge.tap(NaN).verdict, 'extra');
    assert.equal(judge.extras.length, 0);
    for (const [index, timeMs] of chart.targets.entries()) {
      assert.equal(judge.advance(timeMs), null);
      assert.deepEqual(judge.tap(timeMs), { index, verdict: 'perfect', timeMs, deltaMs: 0 });
      assert.equal(judge.tap(timeMs).verdict, 'extra');
    }
    assert.equal(judge.advance(chart.durationMs), null);
    assert.ok(judge.results.every(event => event?.verdict === 'perfect'));
    assert.equal(judge.extras.length, chart.targets.length);
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HOLD_MS, PREPARE_MS, REBOUND_MS, REST, callAge, countInTile, expressionLevels, expressionTile, expressiveBodies, grooveTile, idleTile,
  mallowAtlas, moods, poseTile, reactionAge, reactionTile, recoil, replyStrokeSteps, replyStrokeTile, resultTile, strikeFrame,
} from '../src/motion.ts';
import type { Strike } from '../src/motion.ts';
import { BEAT_MS, CHALLENGE, HIT_WINDOW_MS, Judge, MAX_CALIBRATION_MS, MISS_GRACE_MS, PRACTICE_FILL } from '../src/rhythm.ts';
import type { BeatEvent } from '../src/rhythm.ts';
import { attacksMs } from '../src/moonlit.ts';
import { createShowFrame, curtainDurationMs, curtainStartMs, sampleMenu, sampleShow } from '../src/show.ts';

const turnAt = (index: number, round = 0) => CHALLENGE.phrases[index].turns[round];
const turns = CHALLENGE.phrases.flatMap(p => p.turns);
const { contact } = mallowAtlas;

test('the complete character atlas fits within a 4096 pixel texture limit', () => {
  const { width, height, columns, frameCount } = mallowAtlas;
  assert.ok(width * columns <= 4096);
  assert.ok(height * Math.ceil(frameCount / columns) <= 4096);
});

test('every baked strike path has a distinct start and the same contact frame', () => {
  const { poised, press, frameCount } = mallowAtlas;
  for (let start = 0; start <= poised; start++) {
    assert.equal(strikeFrame(start, 0), start);
    assert.equal(strikeFrame(start, press), contact);
    const tiles = Array.from({ length: press + 1 }, (_, i) => strikeFrame(start, i));
    assert.equal(new Set(tiles).size, tiles.length);
    assert.ok(tiles.every(tile => tile >= 0 && tile < frameCount));
  }
});

test('the cat leads on the actual music attacks, with the switch down at contact and no second strike', () => {
  for (const turn of turns) {
    for (const at of turn.callMs) {
      assert.equal(callAge(turn, at), 0);
      assert.notEqual(grooveTile(turn, at - 1, null, false), contact);
      for (const reduced of [true, false]) {
        assert.equal(grooveTile(turn, at, null, reduced), contact);
        assert.equal(grooveTile(turn, at + HOLD_MS, null, reduced), contact);
        assert.notEqual(grooveTile(turn, at + REBOUND_MS, null, reduced), contact);
      }
    }
  }
  assert.equal(recoil(-1), 0);
  assert.equal(recoil(0), 1);
  assert.equal(recoil(HOLD_MS), 1);
  assert.equal(recoil(REBOUND_MS), 0);
});

test('before a player beat the wrist lifts but never lands on its own', () => {
  for (const turn of turns) {
    for (const at of turn.targetsMs) {
      const lifted = grooveTile(turn, at - 42, null, false);
      const recovering = grooveTile(turn, at - 190, null, false);
      assert.notEqual(lifted, recovering);
      for (let dt = -100; dt <= 170; dt += 10) {
        assert.notEqual(grooveTile(turn, at + dt, null, false), contact);
        assert.equal(recoil(callAge(turn, at + dt)), 0);
      }
    }
  }
});

test('contact is the actual key event time, including early and late hits and reduced motion', () => {
  for (const turn of turns) {
    for (const at of turn.targetsMs) {
      for (const error of [-100, -40, 0, 35, 100]) {
        const impactMs = at + error;
        const strike: Strike = { turn, impactMs, verdict: 'hit', grade: 'perfect' };
        const tap: BeatEvent = { atMs: impactMs, verdict: 'hit', errorMs: 0 };
        for (const reduced of [true, false]) {
          const smile = expressionTile('smile', contact, reduced ? 2 : expressionLevels);
          const atAge = (age: number) => reactionTile(grooveTile(turn, impactMs + age, strike, reduced), tap, age, reduced);
          assert.notEqual(atAge(-1), smile);
          assert.equal(atAge(0), smile);
          assert.equal(atAge(100), smile);
          assert.notEqual(atAge(REBOUND_MS), smile);
        }
      }
    }
  }
});

test('the atlas has a unique visible face for every playing pose and intensity', () => {
  const used = new Set<number>();
  for (const body of expressiveBodies) {
    for (const mood of moods) {
      for (let i = 1; i <= expressionLevels; i++) {
        const tile = expressionTile(mood, body, i);
        assert.ok(tile > Math.max(...expressiveBodies) && tile < mallowAtlas.frameCount);
        assert.ok(!used.has(tile));
        used.add(tile);
      }
    }
  }
  assert.equal(used.size, expressiveBodies.length * moods.length * expressionLevels);
});

test('hits, extra taps and misses hold distinct expressions through lift, contact and release', () => {
  for (const body of expressiveBodies) {
    const good: BeatEvent = { atMs: 0, verdict: 'hit', errorMs: 82 };
    const perfect: BeatEvent = { ...good, errorMs: 0 };
    const extra: BeatEvent = { atMs: 0, verdict: 'extra', errorMs: null };
    const miss: BeatEvent = { atMs: 0, verdict: 'miss', errorMs: null };
    assert.equal(reactionTile(body, good, 0, false), expressionTile('smile', body, 2));
    assert.equal(reactionTile(body, perfect, 0, false), expressionTile('smile', body, 3));
    assert.equal(reactionTile(body, extra, 260, false), expressionTile('puzzled', body, 3));
    assert.equal(reactionTile(body, miss, 260, false), expressionTile('missed', body, 3));
    for (const reduced of [true, false]) {
      for (const [event, ms] of [[perfect, 560], [extra, 640], [miss, 720]] as const) {
        assert.equal(reactionTile(body, event, -1, reduced), body);
        for (let t = 0; t < ms; t += 16) assert.notEqual(reactionTile(body, event, t, reduced), body);
        assert.equal(reactionTile(body, event, ms, reduced), body);
        if (reduced) assert.equal(reactionTile(body, event, 0, true), reactionTile(body, event, ms - 1, true));
      }
    }
  }
});

test('short and full-bar gestures use distinct windups and recover for the next call', () => {
  const short = turnAt(0);
  const long = turnAt(4);
  for (const [turn, kind] of [[short, 'relay'], [long, 'echo']] as const) {
    const at = turn.callMs[0];
    assert.equal(grooveTile(turn, at - PREPARE_MS, null, false), replyStrokeTile(kind, 0));
    assert.notEqual(grooveTile(turn, at - 45, null, false), replyStrokeTile(kind, 0));
    assert.equal(grooveTile(turn, at, null, false), replyStrokeTile(kind, 1));
    assert.equal(grooveTile(turn, at + REBOUND_MS, null, false), replyStrokeTile(kind, 0));
  }
  assert.notEqual(replyStrokeTile('relay', 0), replyStrokeTile('echo', 0));
});

test('a triplet blends the rebound into the following lift without a ghost strike', () => {
  const turn = turnAt(7);
  const [, first, second] = turn.targetsMs;
  assert.equal(second - first, 482);
  const strike: Strike = { turn, impactMs: first, verdict: 'hit', grade: 'great' };
  // The resting pose occupies a separate atlas row. Compare the physical stroke steps.
  const tiles = Array.from({ length: replyStrokeSteps + 1 }, (_, i) => replyStrokeTile('relay', i / replyStrokeSteps));
  const frames = [];
  for (let at = first + HOLD_MS + 1; at < second; at++) {
    const frame = grooveTile(turn, at, strike, false);
    assert.notEqual(frame, contact);
    assert.notEqual(frame, replyStrokeTile('relay', 0));
    assert.ok(tiles.includes(frame));
    frames.push(tiles.indexOf(frame));
  }
  const low = Math.min(...frames);
  assert.ok(low < frames[0] && low < frames.at(-1)!);
  assert.ok(frames.every((frame, i) => !i || Math.abs(frame - frames[i - 1]) <= 1));
});

test('the stop-time rest is held visibly on both sides of the handover', () => {
  const turn = turnAt(8);
  for (const at of [attacksMs[10][3], turn.restMs!]) {
    assert.equal(grooveTile(turn, at, null, false), poseTile('listen', 1));
    assert.equal(recoil(callAge(turn, at)), 0);
  }
});

test('the first missed beat reacts at the same deadline as the HUD and the next hit takes over', () => {
  const turn = turnAt(0);
  for (const offset of [-MAX_CALIBRATION_MS, 0, MAX_CALIBRATION_MS]) {
    const judge = new Judge(CHALLENGE, offset);
    const at = turn.targetsMs[0] + HIT_WINDOW_MS + MISS_GRACE_MS + offset;
    assert.deepEqual(judge.beats(at - 1), []);
    const miss = judge.beats(at).at(-1)!;
    assert.equal(miss.verdict, 'miss');
    assert.equal(judge.decisions[0], null);
    assert.equal(reactionAge(miss, at, offset), 0);
    const body = grooveTile(turn, at + 175, null, false);
    assert.notEqual(body, contact);
    assert.equal(reactionTile(body, miss, 175, false), expressionTile('missed', body, 3));
    const tap = turn.targetsMs[1] + offset;
    judge.tap(tap);
    const hit = judge.beats(tap).at(-1)!;
    assert.equal(hit.verdict, 'hit');
    assert.equal(reactionAge(hit, tap, offset), 0);
    assert.equal(reactionTile(contact, hit, 0, false), expressionTile('smile', contact, 3));
  }
});

test('a last-note MISS survives a short relay crossing and does not delay the next call', () => {
  const [first, next] = PRACTICE_FILL.phrases[0].turns;
  for (const offset of [-MAX_CALIBRATION_MS, 0, MAX_CALIBRATION_MS]) {
    const judge = new Judge(PRACTICE_FILL, offset);
    const at = first.closeMs + offset + MISS_GRACE_MS;
    const miss = judge.beats(at).at(-1)!;
    assert.equal(miss.verdict, 'miss');
    for (let t = at; t < at + 720; t += 8) {
      const body = t < first.endMs ? grooveTile(first, t, null, false, next) : grooveTile(next, t, null, false);
      assert.notEqual(reactionTile(body, miss, reactionAge(miss, t, offset), false), body);
    }
    const down = next.callMs[0];
    assert.equal(grooveTile(next, down, null, false), contact);
    assert.notEqual(reactionTile(contact, miss, reactionAge(miss, down, offset), false), contact);
    assert.equal(reactionTile(contact, miss, reactionAge(miss, at + 720, offset), false), contact);
  }
});

test('idle glances, blinks and breathing repeat and follow reduced motion', () => {
  assert.equal(idleTile(0, false), poseTile('breathe', 0));
  assert.equal(idleTile(1060, false), poseTile('breathe', 1));
  assert.equal(idleTile(2430, false), poseTile('blink', 1));
  for (let age = 0; age < 9200; age += 13) {
    assert.equal(idleTile(age, true), REST);
    assert.equal(idleTile(age, false), idleTile(age + 9200, false));
    assert.ok(idleTile(age, false) < mallowAtlas.frameCount);
  }
});

test('the menu shooting star passes during the glance and is disabled for reduced motion', () => {
  const show = createShowFrame();
  sampleMenu(show, 3450, false);
  assert.ok(show.comet > 0 && show.comet < 1);
  assert.equal(idleTile(3450, false), poseTile('glance', .79));
  sampleMenu(show, 3450, true);
  assert.equal(show.comet, -1);
  const still = { ...show };
  sampleMenu(show, 9200, true);
  assert.deepEqual(show, still);
});

test('the count-in and three score endings draw distinct whole-cat poses', () => {
  assert.equal(countInTile(-3 * BEAT_MS, false), poseTile('doze', 1));
  assert.equal(countInTile(-2 * BEAT_MS, false), poseTile('wake', 1));
  assert.equal(countInTile(0, false), REST);
  assert.equal(countInTile(-3 * BEAT_MS, true), REST);
  assert.equal(resultTile(900, 16, 16, false), poseTile('bow', 1));
  assert.equal(resultTile(360, 0, 16, false), poseTile('look-down', 1));
  assert.equal(resultTile(990, 0, 16, false), poseTile('notice', 1));
  assert.equal(resultTile(620, 11, 16, false), poseTile('nod', 1));
  assert.equal(resultTile(900, 16, 16, true), poseTile('glance', 1));
});

test('the show grows with the music and the two instruments respond on actual attacks in the recording', () => {
  const frame = createShowFrame();
  sampleShow(frame, 0, turnAt(0), 0, false);
  assert.equal(frame.jar, 0);
  assert.equal(frame.glass, 0);
  const openingPool = frame.table;

  sampleShow(frame, attacksMs[4][0] + 300, turnAt(4), 0, false);
  assert.ok(frame.jar > 0 && frame.shelf > 0 && frame.table > openingPool);

  const climax = turnAt(10);
  sampleShow(frame, climax.startMs + 145, climax, 0, false);
  assert.ok(frame.amber > frame.violet && frame.trumpet > 0.49);
  sampleShow(frame, climax.callMs[1] + 145, climax, 0, false);
  assert.ok(frame.violet > frame.amber && frame.clarinet > 0.5);
  const short = turnAt(12);
  sampleShow(frame, short.handoffMs + 135, short, 0, false);
  assert.ok(frame.handoff > 0);
  sampleShow(frame, short.handoffMs + 135, short, 0, true);
  assert.equal(frame.handoff, -1);
  assert.equal(frame.motion, 0);
});

test('the scenery quiets during a response and the curtain continues into results', () => {
  const frame = createShowFrame();
  const stop = turnAt(15);
  sampleShow(frame, stop.targetsMs[0] + 1, stop, MAX_CALIBRATION_MS, false);
  assert.ok(frame.motion < 0.35);
  sampleShow(frame, stop.targetsMs[0] + 45, stop, 0, true);
  assert.equal(frame.motion, 0);
  assert.equal(frame.sweep, -1);
  assert.ok(frame.glass > 0);

  sampleShow(frame, curtainStartMs - 1, turnAt(15), 0, false);
  assert.equal(frame.curtain, -1);
  sampleShow(frame, CHALLENGE.durationMs + 120, null, 0, false);
  assert.ok(frame.curtain > 0 && frame.curtain < 1);
  sampleShow(frame, curtainStartMs + curtainDurationMs, null, 0, false);
  assert.equal(frame.curtain, -1);
  sampleShow(frame, 0, turnAt(0), 0, false);
  assert.equal(frame.glass, 0);
  assert.equal(frame.roofs, 0);
});

test('foreground and window props use musical landmarks and settle into still reduced-motion poses', () => {
  const state = createShowFrame();
  sampleShow(state, attacksMs[4][0] + 220, turnAt(4), 0, false);
  assert.ok(state.vine > 0.5 && state.spool === 0);
  sampleShow(state, attacksMs[5][0] + 460, turnAt(4), 0, false);
  assert.ok(state.spool > 0 && state.vine === 0);
  sampleShow(state, attacksMs[8][0] + 500, turnAt(6), 0, false);
  assert.ok(state.cloud > 0 && state.lantern === -1);
  sampleShow(state, attacksMs[16][0] + 465, turnAt(11), 0, false);
  assert.ok(state.smoke > 0 && state.lantern > 0);

  sampleShow(state, attacksMs[16][0] + 465, turnAt(11), 0, true);
  assert.deepEqual([state.vine, state.spool, state.cloud, state.smoke, state.lantern], [0, 0, 0.4, 0.45, 0.56]);
  sampleShow(state, 0, turnAt(0), 0, false);
  assert.deepEqual([state.vine, state.spool, state.cloud, state.smoke, state.lantern], [0, 0, 0, -1, -1]);
});

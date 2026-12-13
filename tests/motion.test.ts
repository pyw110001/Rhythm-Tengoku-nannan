import assert from 'node:assert/strict';
import test from 'node:test';
import { CONTACT_MS, REST, countInTile, echoDemoStrike, echoTile, echoTravel, expressionTile, idleTile, mallowAtlas, mallowFrame, poseTile, reactionTile, replyStrokeTile, resultTile, strikeDuration, strikeFrame } from '../src/motion.ts';
import type { EchoResolution, EchoStrike, Reaction } from '../src/motion.ts';
import { BAR_MS, BEAT_MS, CHALLENGE, MAX_CALIBRATION_MS, MISS_GRACE_MS } from '../src/rhythm.ts';
import type { ReplyTurn, SingleTurn } from '../src/rhythm.ts';
import { createShowFrame, curtainDurationMs, curtainStartMs, sampleMenu, sampleShow } from '../src/show.ts';

const single = (index: number) => CHALLENGE.phrases[index].turns[0] as SingleTurn;
const reply = (index: number, round = 0) => CHALLENGE.phrases[index].turns[round] as ReplyTurn;

test('both rhythms advance through every preparation frame, then hold the same poised frame', () => {
  const { lift, raise, poised } = mallowAtlas;
  const indices = (start: number, length: number) => Array.from({ length }, (_, index) => start + index);
  for (const turn of [single(0), single(4)]) {
    const first = new Set<number>();
    const second = new Set<number>();
    for (let t = 0; t < turn.cuesMs[1] - turn.startMs; t += 1) {
      first.add(mallowFrame(turn, turn.startMs + t, null));
    }
    for (let t = 0; t <= turn.targetsMs[0] - turn.cuesMs[1]; t += 1) {
      second.add(mallowFrame(turn, turn.cuesMs[1] + t, null));
    }
    assert.deepEqual([...first], indices(REST, lift + 1));
    assert.deepEqual([...second], indices(lift, raise + 1));
    assert.equal(mallowFrame(turn, turn.targetsMs[0], null), poised);
  }
});

test('all press paths start at the displayed frame and converge on contact and recovery', () => {
  const { press, poised, contact, returned, baseFrameCount } = mallowAtlas;
  const approaches = new Set<number>();
  for (let start = REST; start <= poised; start += 1) {
    assert.equal(strikeFrame(start, 0), start);
    assert.equal(strikeFrame(start, press), contact);
    for (let i = 1; i < press; i += 1) approaches.add(strikeFrame(start, i));
  }
  assert.equal(approaches.size, (poised + 1) * (press - 1));
  assert.equal(Math.max(...approaches), baseFrameCount - 1);

  const turn = single(4);
  const inputs = [
    ['early', turn.cuesMs[1] + 85], ['hit', turn.targetsMs[0]], ['late', turn.targetsMs[0] + 160],
  ] as const;
  for (const [verdict, startedMs] of inputs) {
    const impact = startedMs + strikeDuration(verdict);
    const reaction: Reaction = { turn, verdict, startedMs, impactMs: impact };
    const start = mallowFrame(turn, startedMs, null);
    assert.equal(mallowFrame(turn, startedMs, reaction), start);
    assert.equal(mallowFrame(turn, impact - 1, reaction), strikeFrame(start, press - 1));
    assert.equal(mallowFrame(turn, impact, reaction), contact);
    const recovery = mallowFrame(turn, impact + 130, reaction);
    assert.ok(recovery > contact && recovery < returned);
    assert.equal(mallowFrame(turn, startedMs + 450, reaction), REST);
  }
});

test('demonstration makes contact on the target beat and a miss retraces the preparation', () => {
  const turn = single(0);
  const demo: Reaction = { turn, verdict: 'hit', startedMs: turn.targetsMs[0] - CONTACT_MS, impactMs: turn.targetsMs[0] };
  assert.notEqual(mallowFrame(turn, turn.targetsMs[0] - 1, demo), mallowAtlas.contact);
  assert.equal(mallowFrame(turn, turn.targetsMs[0], demo), mallowAtlas.contact);

  const startedMs = turn.closeMs + MISS_GRACE_MS;
  const miss: Reaction = { turn, verdict: 'miss', startedMs };
  const ascent = mallowFrame(turn, startedMs, null);
  assert.equal(mallowFrame(turn, startedMs, miss), ascent);
  assert.equal(mallowFrame(turn, startedMs + 160, miss), ascent / 2);
  assert.equal(mallowFrame(turn, startedMs + 320, miss), REST);
  assert.equal(mallowFrame(single(1), single(1).startMs, miss), REST);
});

test('late input and a miss still settle at the turn boundary with maximum calibration', () => {
  const turn = single(4);
  const next = turn.endMs;
  const startedMs = turn.closeMs + MAX_CALIBRATION_MS;
  const late: Reaction = { turn, verdict: 'late', startedMs, impactMs: startedMs + 78 };
  const miss: Reaction = { turn, verdict: 'miss', startedMs: late.startedMs + MISS_GRACE_MS };
  assert.equal(mallowFrame(turn, next - 1, late), mallowAtlas.returned - 1);
  assert.equal(mallowFrame(turn, next - 1, miss), REST);
  assert.equal(mallowFrame(turn, next, late), REST);
  assert.equal(mallowFrame(turn, next, miss), REST);
});

test('a delayed audio schedule determines contact and each reaction resolves before the next cue', () => {
  const turn = single(4);
  const startedMs = turn.targetsMs[0];
  const impactMs = startedMs + CONTACT_MS + 64;
  const hit: Reaction = { turn, verdict: 'hit', startedMs, impactMs };
  const offbeat: Reaction = { ...hit, verdict: 'early' };
  assert.notEqual(mallowFrame(turn, impactMs - 1, hit), mallowAtlas.contact);
  assert.equal(mallowFrame(turn, impactMs, hit), mallowAtlas.contact);
  assert.equal(reactionTile(mallowAtlas.contact, impactMs, hit), mallowAtlas.contact);
  const body = mallowFrame(turn, impactMs + 130, hit);
  assert.equal(reactionTile(body, impactMs + 130, hit), expressionTile('smile', body, 2));
  assert.equal(reactionTile(body, impactMs + 130, offbeat), expressionTile('puzzled', body, 2));

  const miss: Reaction = { turn, verdict: 'miss', startedMs: turn.closeMs + MISS_GRACE_MS };
  assert.equal(reactionTile(10, miss.startedMs + 150, miss), expressionTile('missed', 10, 2));
  assert.equal(reactionTile(REST, turn.endMs, miss), REST);
});

test('single-turn faces stay visible after the paws settle', () => {
  const turn = single(0);
  const startedMs = turn.targetsMs[0];
  const hit: Reaction = { turn, verdict: 'hit', startedMs, impactMs: startedMs + CONTACT_MS };
  const hitHold = hit.impactMs + 580;
  assert.equal(mallowFrame(turn, hitHold, hit), REST);
  assert.equal(reactionTile(REST, hitHold, hit), expressionTile('smile', REST, 2));
  assert.equal(reactionTile(REST, hit.impactMs + 760, hit), REST);

  const miss: Reaction = { turn, verdict: 'miss', startedMs: turn.closeMs + MISS_GRACE_MS };
  const missHold = miss.startedMs + 480;
  assert.equal(mallowFrame(turn, missHold, miss), REST);
  assert.equal(reactionTile(REST, missHold, miss), expressionTile('missed', REST, 2));
  assert.equal(reactionTile(REST, turn.endMs, miss), REST);
});

test('a half-beat miss still shows a clear face in the time left at maximum calibration', () => {
  const turn = single(4);
  const startedMs = turn.closeMs + MAX_CALIBRATION_MS + MISS_GRACE_MS;
  const miss: Reaction = { turn, verdict: 'miss', startedMs };
  const time = turn.endMs - 80;
  const missedBody = mallowFrame(turn, time, miss);
  assert.equal(reactionTile(missedBody, time, miss), expressionTile('missed', missedBody, 2));
  assert.equal(reactionTile(REST, turn.endMs - 1, miss), REST);
});


test('both reply strokes start from the current recoil and make contact on the audio timestamp', () => {
  for (const turn of [reply(9), reply(11, 1)]) {
    const first = turn.targetsMs[0];
    const demo = echoDemoStrike(turn, first);
    assert.ok(demo);
    assert.equal(echoTravel(turn, first, demo), 1);
    assert.notEqual(echoTile(turn, first - 1, demo, null), mallowAtlas.contact);
    assert.equal(echoTile(turn, first, demo, null), expressionTile('tap-smile', mallowAtlas.contact, 2));
    const hover = echoTravel(turn, first + 121, demo);
    assert.ok(hover > 0 && hover < 1);
    const secondAt = turn.targetsMs[1];
    const next = echoDemoStrike(turn, secondAt - CONTACT_MS);
    assert.equal(next?.from, hover);
    assert.equal(echoTravel(turn, secondAt + 121, next), 0);
    assert.equal(echoTravel(turn, secondAt + 260, demo), 0);
    const startedMs = first + 72;
    const from = echoTravel(turn, startedMs, demo);
    assert.ok(from > 0 && from < 1);
    const second: EchoStrike = { turn, startedMs, impactMs: startedMs + CONTACT_MS, from, verdict: 'hit' };
    assert.equal(echoTile(turn, startedMs, second, null), replyStrokeTile(turn.pattern, from));
    assert.ok(echoTravel(turn, startedMs + 32, second) > from);
    assert.equal(echoTravel(turn, second.impactMs, second), 1);
    assert.equal(echoTile(turn, second.impactMs, second, null), expressionTile('tap-smile', mallowAtlas.contact, 2));
    assert.equal(echoTile(turn, second.impactMs, { ...second, verdict: 'extra' }, null),
      expressionTile('tap-extra', mallowAtlas.contact, 2));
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

test('a long rest resets the paw, a close pair rebounds without touching twice', () => {
  const long = reply(10);
  const first = long.targetsMs[0];
  assert.equal(echoTravel(long, first + 140, echoDemoStrike(long, first)), 0);
  const fast = reply(14);
  const at = fast.targetsMs[0];
  const stroke = echoDemoStrike(fast, at);
  const held = echoTile(fast, at + 140, stroke, null);
  assert.notEqual(held, poseTile('ready', 1));
  assert.notEqual(held, mallowAtlas.contact);
  assert.equal(held, echoTile(fast, at + 206, stroke, null));
  assert.equal(echoTile(fast, at + 560, stroke, null), poseTile('ready', 1));
});

test('two listening silhouettes and the delayed entry settle into distinct planted poses', () => {
  const turn = reply(14);
  const short = reply(11, 1);
  assert.equal(echoTile(turn, turn.handoffMs + 190, null, null), poseTile('ready', 1));
  assert.equal(echoTile(short, short.handoffMs + 190, null, null), poseTile('crouch', 1));
  for (const at of [turn.answerMs, turn.targetsMs[0] - 1, turn.targetsMs[0]]) {
    assert.equal(echoTile(turn, at, null, null), poseTile('ready', 1));
  }
  const nextShort = reply(13, 1);
  assert.equal(echoTile(nextShort, nextShort.startMs, null, null), poseTile('relay-listen', 0));
});

test('reply result faces outlast the return motion and give way to the next listening cue', () => {
  const turn = reply(10);
  const startedMs = turn.closeMs + MISS_GRACE_MS;
  const hit: EchoResolution = { turn, verdict: 'hit', startedMs, missed: false };
  const missed: EchoResolution = { ...hit, verdict: 'extra', missed: true };
  const extra: EchoResolution = { ...hit, verdict: 'extra' };
  assert.equal(echoTile(turn, startedMs, null, hit), poseTile('release', 0));
  assert.equal(echoTile(turn, startedMs + 135, null, missed), poseTile('gasp', 1));
  assert.equal(echoTile(turn, startedMs + 620, null, hit), poseTile('cheer', 1));
  assert.equal(echoTile(turn, startedMs + 700, null, missed), poseTile('droop', 1));
  assert.equal(echoTile(turn, startedMs + 330, null, extra), expressionTile('puzzled', REST, 2));
  assert.equal(echoTile(turn, startedMs + 760, null, hit), REST);
  assert.equal(echoTile(turn, startedMs + 850, null, missed), REST);

  const delayed = reply(14);
  const lateStart = delayed.closeMs + MISS_GRACE_MS + MAX_CALIBRATION_MS;
  const late = { ...hit, turn: delayed, startedMs: lateStart };
  assert.equal(echoTile(delayed, delayed.endMs - 175, null, late), poseTile('cheer', 1));
  assert.notEqual(echoTile(delayed, delayed.endMs - 175, null, late, true), poseTile('cheer', 1));
  assert.equal(echoTile(delayed, delayed.endMs, null, late), REST);
  const next = reply(15);
  assert.equal(echoTile(next, next.startMs, null, late), poseTile('relay-listen', 0));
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

test('the show grows with the music and the two instruments respond on actual wood-bell cues', () => {
  const frame = createShowFrame();
  sampleShow(frame, 0, single(0), 0, false);
  assert.equal(frame.jar, 0);
  assert.equal(frame.glass, 0);
  const openingPool = frame.table;

  sampleShow(frame, 4 * BAR_MS + 300, single(4), 0, false);
  assert.ok(frame.jar > 0 && frame.shelf > 0 && frame.table > openingPool);

  const climax = reply(10);
  sampleShow(frame, climax.startMs + 145, climax, 0, false);
  assert.ok(frame.amber > frame.violet && frame.trumpet > 0.49);
  sampleShow(frame, climax.cuesMs[1] + 145, climax, 0, false);
  assert.ok(frame.violet > frame.amber && frame.clarinet > 0.5);
  const short = reply(13);
  sampleShow(frame, short.handoffMs + 135, short, 0, false);
  assert.ok(frame.handoff > 0);
  sampleShow(frame, short.handoffMs + 135, short, 0, true);
  assert.equal(frame.handoff, -1);
  assert.equal(frame.motion, 0);
});

test('the delayed answer holds the scenery and the curtain continues into results', () => {
  const frame = createShowFrame();
  const delayed = reply(14);
  sampleShow(frame, delayed.answerMs + 1, delayed, MAX_CALIBRATION_MS, false);
  assert.ok(frame.motion < 0.35);
  const held = { ...frame };
  sampleShow(frame, delayed.targetsMs[0] - 1, delayed, MAX_CALIBRATION_MS, false);
  assert.deepEqual(frame, held);

  sampleShow(frame, delayed.answerMs + 45, delayed, 0, true);
  assert.equal(frame.motion, 0);
  assert.equal(frame.sweep, -1);
  assert.ok(frame.glass > 0);

  sampleShow(frame, curtainStartMs - 1, reply(15, 1), 0, false);
  assert.equal(frame.curtain, -1);
  sampleShow(frame, CHALLENGE.durationMs + 120, null, 0, false);
  assert.ok(frame.curtain > 0 && frame.curtain < 1);
  sampleShow(frame, curtainStartMs + curtainDurationMs, null, 0, false);
  assert.equal(frame.curtain, -1);
  sampleShow(frame, 0, single(0), 0, false);
  assert.equal(frame.glass, 0);
  assert.equal(frame.roofs, 0);
});

test('foreground and window props use musical landmarks and settle into still reduced-motion poses', () => {
  const state = createShowFrame();
  sampleShow(state, 4 * BAR_MS + 220, single(4), 0, false);
  assert.ok(state.vine > 0.5 && state.spool === 0);
  sampleShow(state, 5 * BAR_MS + 460, single(5), 0, false);
  assert.ok(state.spool > 0 && state.vine === 0);
  sampleShow(state, 8 * BAR_MS + 500, reply(8), 0, false);
  assert.ok(state.cloud > 0 && state.lantern === -1);
  sampleShow(state, 16 * BAR_MS + 465, reply(12), 0, false);
  assert.ok(state.smoke > 0 && state.lantern > 0);

  sampleShow(state, 16 * BAR_MS + 465, reply(12), 0, true);
  assert.deepEqual([state.vine, state.spool, state.cloud, state.smoke, state.lantern], [0, 0, 0.4, 0.45, 0.56]);
  sampleShow(state, 0, single(0), 0, false);
  assert.deepEqual([state.vine, state.spool, state.cloud, state.smoke, state.lantern], [0, 0, 0, -1, -1]);
});

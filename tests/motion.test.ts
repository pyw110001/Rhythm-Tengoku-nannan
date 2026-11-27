import assert from 'node:assert/strict';
import test from 'node:test';
import { CONTACT_MS, REST, echoBody, echoDemoStrike, echoTile, expressionTile, mallowAtlas, mallowFrame, reactionTile, strikeDuration, strikeFrame, victoryTile } from '../src/motion.ts';
import type { EchoResolution, EchoStrike, Reaction } from '../src/motion.ts';
import { BAR_MS, BEAT_MS, CHALLENGE, MAX_CALIBRATION_MS, MISS_GRACE_MS, echoHandoffMs } from '../src/rhythm.ts';
import { createShowFrame, curtainDurationMs, curtainStartMs, sampleShow } from '../src/show.ts';

test('both rhythms advance through every preparation frame, then hold the same poised frame', () => {
  const { lift, raise, poised } = mallowAtlas;
  const indices = (start: number, length: number) => Array.from({ length }, (_, index) => start + index);
  for (const phrase of [CHALLENGE.phrases[0], CHALLENGE.phrases[4]]) {
    const first = new Set<number>();
    const second = new Set<number>();
    for (let t = 0; t < phrase.cuesMs[1] - phrase.startMs; t += 1) {
      first.add(mallowFrame(phrase, phrase.startMs + t, null));
    }
    for (let t = 0; t <= phrase.targetsMs[0] - phrase.cuesMs[1]; t += 1) {
      second.add(mallowFrame(phrase, phrase.cuesMs[1] + t, null));
    }
    assert.deepEqual([...first], indices(REST, lift + 1));
    assert.deepEqual([...second], indices(lift, raise + 1));
    assert.equal(mallowFrame(phrase, phrase.targetsMs[0], null), poised);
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

  const phrase = CHALLENGE.phrases[4];
  const inputs = [
    ['early', phrase.cuesMs[1] + 85], ['hit', phrase.targetsMs[0]], ['late', phrase.targetsMs[0] + 160],
  ] as const;
  for (const [verdict, startedMs] of inputs) {
    const impact = startedMs + strikeDuration(verdict);
    const reaction: Reaction = { phrase, verdict, startedMs, impactMs: impact };
    const start = mallowFrame(phrase, startedMs, null);
    assert.equal(mallowFrame(phrase, startedMs, reaction), start);
    assert.equal(mallowFrame(phrase, impact - 1, reaction), strikeFrame(start, press - 1));
    assert.equal(mallowFrame(phrase, impact, reaction), contact);
    const recovery = mallowFrame(phrase, impact + 130, reaction);
    assert.ok(recovery > contact && recovery < returned);
    assert.equal(mallowFrame(phrase, startedMs + 450, reaction), REST);
  }
});

test('demonstration makes contact on the target beat and a miss retraces the preparation', () => {
  const phrase = CHALLENGE.phrases[0];
  const demo: Reaction = { phrase, verdict: 'hit', startedMs: phrase.targetsMs[0] - CONTACT_MS, impactMs: phrase.targetsMs[0] };
  assert.notEqual(mallowFrame(phrase, phrase.targetsMs[0] - 1, demo), mallowAtlas.contact);
  assert.equal(mallowFrame(phrase, phrase.targetsMs[0], demo), mallowAtlas.contact);

  const startedMs = phrase.closeMs + MISS_GRACE_MS;
  const miss: Reaction = { phrase, verdict: 'miss', startedMs };
  const ascent = mallowFrame(phrase, startedMs, null);
  assert.equal(mallowFrame(phrase, startedMs, miss), ascent);
  assert.equal(mallowFrame(phrase, startedMs + 160, miss), ascent / 2);
  assert.equal(mallowFrame(phrase, startedMs + 320, miss), REST);
  assert.equal(mallowFrame(CHALLENGE.phrases[1], CHALLENGE.phrases[1].startMs, miss), REST);
});

test('late input and a miss still settle at the phrase boundary with maximum calibration', () => {
  const phrase = CHALLENGE.phrases[4];
  const next = phrase.endMs;
  const startedMs = phrase.closeMs + MAX_CALIBRATION_MS;
  const late: Reaction = { phrase, verdict: 'late', startedMs, impactMs: startedMs + 78 };
  const miss: Reaction = { phrase, verdict: 'miss', startedMs: late.startedMs + MISS_GRACE_MS };
  assert.equal(mallowFrame(phrase, next - 1, late), mallowAtlas.returned - 1);
  assert.equal(mallowFrame(phrase, next - 1, miss), REST);
  assert.equal(mallowFrame(phrase, next, late), REST);
  assert.equal(mallowFrame(phrase, next, miss), REST);
});

test('a delayed audio schedule determines contact and each reaction resolves before the next cue', () => {
  const phrase = CHALLENGE.phrases[4];
  const startedMs = phrase.targetsMs[0];
  const impactMs = startedMs + CONTACT_MS + 64;
  const hit: Reaction = { phrase, verdict: 'hit', startedMs, impactMs };
  const offbeat: Reaction = { ...hit, verdict: 'early' };
  assert.notEqual(mallowFrame(phrase, impactMs - 1, hit), mallowAtlas.contact);
  assert.equal(mallowFrame(phrase, impactMs, hit), mallowAtlas.contact);
  assert.equal(reactionTile(mallowAtlas.contact, impactMs, hit), mallowAtlas.contact);
  const body = mallowFrame(phrase, impactMs + 130, hit);
  assert.equal(reactionTile(body, impactMs + 130, hit), expressionTile('smile', body, 2));
  assert.equal(reactionTile(body, impactMs + 130, offbeat), expressionTile('puzzled', body, 2));

  const miss: Reaction = { phrase, verdict: 'miss', startedMs: phrase.closeMs + MISS_GRACE_MS };
  assert.equal(reactionTile(10, miss.startedMs + 150, miss), expressionTile('missed', 10, 2));
  assert.equal(reactionTile(REST, phrase.endMs, miss), REST);
  assert.equal(victoryTile(700), expressionTile('victory', REST, 2));
  assert.equal(victoryTile(2000), REST);
});

test('single-phrase faces stay visible after the paws settle', () => {
  const phrase = CHALLENGE.phrases[0];
  const startedMs = phrase.targetsMs[0];
  const hit: Reaction = { phrase, verdict: 'hit', startedMs, impactMs: startedMs + CONTACT_MS };
  const hitHold = hit.impactMs + 580;
  assert.equal(mallowFrame(phrase, hitHold, hit), REST);
  assert.equal(reactionTile(REST, hitHold, hit), expressionTile('smile', REST, 2));
  assert.equal(reactionTile(REST, hit.impactMs + 760, hit), REST);

  const miss: Reaction = { phrase, verdict: 'miss', startedMs: phrase.closeMs + MISS_GRACE_MS };
  const missHold = miss.startedMs + 480;
  assert.equal(mallowFrame(phrase, missHold, miss), REST);
  assert.equal(reactionTile(REST, missHold, miss), expressionTile('missed', REST, 2));
  assert.equal(reactionTile(REST, phrase.endMs, miss), REST);
});

test('a half-beat miss still shows a clear face in the time left at maximum calibration', () => {
  const phrase = CHALLENGE.phrases[4];
  const startedMs = phrase.closeMs + MAX_CALIBRATION_MS + MISS_GRACE_MS;
  const miss: Reaction = { phrase, verdict: 'miss', startedMs };
  const time = phrase.endMs - 80;
  const missedBody = mallowFrame(phrase, time, miss);
  assert.equal(reactionTile(missedBody, time, miss), expressionTile('missed', missedBody, 2));
  assert.equal(reactionTile(REST, phrase.endMs - 1, miss), REST);
});

test('echo strikes resume from the current recoil and contact at the scheduled instant', () => {
  const phrase = CHALLENGE.phrases[9];
  const first = phrase.targetsMs[0];
  const demo = echoDemoStrike(phrase, first);
  assert.ok(demo);
  assert.equal(echoBody(phrase, first - 1, demo, null), strikeFrame(REST, mallowAtlas.press - 1));
  assert.equal(echoBody(phrase, first, demo, null), mallowAtlas.contact);
  assert.equal(echoBody(phrase, first + 121, demo, null), REST);
  const startedMs = first + 72;
  const from = echoBody(phrase, startedMs, demo, null);
  assert.ok(from > mallowAtlas.contact && from < mallowAtlas.returned);
  const second: EchoStrike = { phrase, startedMs, impactMs: startedMs + CONTACT_MS, from, verdict: 'hit' };
  assert.equal(echoBody(phrase, startedMs, second, null), from);
  assert.ok(echoBody(phrase, startedMs + 32, second, null) < from);
  assert.equal(echoBody(phrase, second.impactMs, second, null), mallowAtlas.contact);
  assert.equal(echoTile(phrase, second.impactMs, second, null), expressionTile('tap-smile', mallowAtlas.contact, 1));
  assert.equal(echoTile(phrase, second.impactMs, { ...second, verdict: 'extra' }, null), expressionTile('tap-extra', mallowAtlas.contact, 1));
});

test('listen cues and the half-beat entry rest keep the same planted paws', () => {
  const phrase = CHALLENGE.phrases[14];
  const cue = phrase.cuesMs[0];
  assert.equal(echoBody(phrase, cue + 45, null, null), REST);
  assert.equal(echoTile(phrase, cue + 45, null, null), expressionTile('listen-twitch', REST, 2));
  assert.equal(echoTile(phrase, echoHandoffMs(phrase) + 180, null, null), expressionTile('ready', REST, 2));
  for (const at of [phrase.answerMs, phrase.targetsMs[0] - 1, phrase.targetsMs[0]]) {
    assert.equal(echoBody(phrase, at, null, null), REST);
    assert.equal(echoTile(phrase, at, null, null), expressionTile('ready', REST, 2));
  }
});

test('echo resolutions return to the same resting body with distinct expressions', () => {
  const phrase = CHALLENGE.phrases[15];
  const start = phrase.closeMs + MISS_GRACE_MS;
  for (const verdict of ['hit', 'extra', 'miss'] as const) {
    const end: EchoResolution = { phrase, verdict, startedMs: start, from: mallowAtlas.poised };
    const body = echoBody(phrase, start + 130, null, end);
    const mood = verdict === 'hit' ? 'smile' : verdict === 'extra' ? 'puzzled' : 'missed';
    assert.equal(echoBody(phrase, start, null, end), end.from);
    assert.equal(echoTile(phrase, start + 130, null, end), expressionTile(mood, body, 2));
    assert.equal(echoBody(phrase, phrase.endMs - 1, null, end), REST);
    assert.equal(echoTile(phrase, phrase.endMs, null, end), REST);
  }
});

test('echo result faces outlast the return motion and yield to the next listening cue', () => {
  const phrase = CHALLENGE.phrases[10];
  const startedMs = phrase.closeMs + MISS_GRACE_MS;
  const hit: EchoResolution = { phrase, verdict: 'hit', startedMs, from: REST };
  const missed: EchoResolution = {
    phrase, verdict: 'extra', startedMs, from: REST, outcome: { missedIndices: [1], extraCount: 1 },
  };
  assert.equal(echoTile(phrase, startedMs + 620, null, hit), expressionTile('smile', REST, 2));
  assert.equal(echoTile(phrase, startedMs + 700, null, missed), expressionTile('missed', REST, 2));
  assert.equal(echoTile(phrase, startedMs + 760, null, hit), REST);
  assert.equal(echoTile(phrase, startedMs + 850, null, missed), REST);

  const delayed = CHALLENGE.phrases[14];
  const lateStart = delayed.closeMs + MISS_GRACE_MS + MAX_CALIBRATION_MS;
  const late = { ...hit, phrase: delayed, startedMs: lateStart };
  assert.equal(echoTile(delayed, delayed.endMs - 175, null, late), expressionTile('smile', REST, 2));
  assert.equal(echoTile(delayed, delayed.endMs - 1, null, late), REST);
  const next = CHALLENGE.phrases[15];
  assert.equal(echoTile(next, next.startMs, null, late), expressionTile('listen', REST, 2));
});

test('the show grows at musical landmarks without input', () => {
  const frame = createShowFrame();
  sampleShow(frame, 0, CHALLENGE.phrases[0], 0, false);
  assert.equal(frame.jar, 0);
  assert.equal(frame.glass, 0);
  const openingPool = frame.table;

  sampleShow(frame, 4 * BAR_MS + 300, CHALLENGE.phrases[4], 0, false);
  assert.ok(frame.jar > 0 && frame.shelf > 0 && frame.table > openingPool);

  const climax = CHALLENGE.phrases[10];
  sampleShow(frame, climax.startMs + 320, climax, 0, false);
  assert.ok(frame.amber > frame.violet && frame.trumpet > 0.5);
  sampleShow(frame, climax.startMs + 2 * BEAT_MS + 200, climax, 0, false);
  assert.ok(frame.violet > frame.amber && frame.clarinet > 0.5);
});

test('the delayed answer keeps the scenery still and the curtain continues into results', () => {
  const frame = createShowFrame();
  const delayed = CHALLENGE.phrases[14];
  sampleShow(frame, delayed.answerMs + 1, delayed, MAX_CALIBRATION_MS, false);
  assert.ok(frame.motion < 0.35);
  const held = { ...frame };
  sampleShow(frame, delayed.targetsMs[0] - 1, delayed, MAX_CALIBRATION_MS, false);
  assert.deepEqual(frame, held);

  sampleShow(frame, delayed.answerMs + 45, delayed, 0, true);
  assert.equal(frame.motion, 0);
  assert.equal(frame.sweep, -1);
  assert.ok(frame.glass > 0);

  sampleShow(frame, curtainStartMs - 1, CHALLENGE.phrases[15], 0, false);
  assert.equal(frame.curtain, -1);
  sampleShow(frame, CHALLENGE.durationMs + 120, null, 0, false);
  assert.ok(frame.curtain > 0 && frame.curtain < 1);
  sampleShow(frame, curtainStartMs + curtainDurationMs, null, 0, false);
  assert.equal(frame.curtain, -1);
  sampleShow(frame, 0, CHALLENGE.phrases[0], 0, false);
  assert.equal(frame.glass, 0);
  assert.equal(frame.roofs, 0);
});

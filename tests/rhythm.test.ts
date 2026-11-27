import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BAR_MS, BEAT_MS, BPM, CALIBRATION_BEATS, CHALLENGE, HIT_WINDOW_MS, Judge, MAX_CALIBRATION_MS,
  MISS_GRACE_MS, PRACTICE, PRACTICE_A, PRACTICE_B, PRACTICE_ECHO, calibrationOffset, phraseAt,
  reviewPattern, songTimeMs, summarize,
} from '../src/rhythm.ts';

test('the approved 110 BPM excerpt aligns with 24 bars, 29 hits and 16 scoring phrases', () => {
  const { phrases, durationMs } = CHALLENGE;
  assert.equal(BPM, 110);
  assert.equal(Math.round(durationMs), 52_364);
  assert.equal(Math.round(phrases[10].startMs), 26_182);
  assert.equal(phrases.length, 16);
  assert.equal(phrases.reduce((count, phrase) => count + phrase.targetsMs.length, 0), 29);
  assert.deepEqual(phrases.slice(0, 8).map(({ pattern }) => pattern), ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B']);
  for (const phrase of phrases.slice(0, 8)) {
    assert.ok(Math.abs(phrase.targetsMs[0] - phrase.cuesMs[1] - BEAT_MS) < 1e-9);
    assert.equal(phrase.openMs, phrase.cuesMs[1]);
  }
  const offsets = [
    [0, 1], [0, 0.5], [0, 1.5], [0, 0.5, 1.5], [0, 1, 1.5], [0, 0.75, 1.5], [0.5, 1, 2], [0, 0.5, 2],
  ];
  phrases.slice(8).forEach((phrase, i) => {
    const asBeats = (times: readonly number[], origin: number) => times.map((time) => Math.round(4 * (time - origin) / BEAT_MS) / 4);
    assert.equal(phrase.pattern, 'echo');
    assert.equal(phrase.startMs, (8 + i * 2) * BAR_MS);
    assert.equal(phrase.answerMs, (9 + i * 2) * BAR_MS);
    assert.deepEqual(asBeats(phrase.cuesMs, phrase.startMs), offsets[i]);
    assert.deepEqual(asBeats(phrase.targetsMs, phrase.answerMs), offsets[i]);
    assert.equal(phraseAt(CHALLENGE, phrase.answerMs), phrase);
    assert.ok(phrase.closeMs + MISS_GRACE_MS + MAX_CALIBRATION_MS < phrase.endMs);
  });
  assert.deepEqual(phrases.slice(8).map(({ section }) => section), [
    'transition', 'transition', 'climax', 'climax', 'climax', 'climax', 'finale', 'finale',
  ]);
});

test('single targets keep the inclusive hit window and one accepted attempt', () => {
  for (const error of [-HIT_WINDOW_MS, HIT_WINDOW_MS]) {
    const judge = new Judge(CHALLENGE);
    const target = CHALLENGE.phrases[0].targetsMs[0];
    assert.equal(judge.tap(target + error)?.verdict, 'hit');
    assert.equal(judge.tap(target), null);
    assert.equal(judge.hits, 1);
  }
  const judge = new Judge(CHALLENGE);
  const [a, b] = CHALLENGE.phrases;
  assert.equal(judge.tap(a.openMs - 0.1), null);
  assert.equal(judge.tap(a.targetsMs[0] - HIT_WINDOW_MS - 0.1)?.verdict, 'early');
  assert.equal(judge.tap(a.targetsMs[0]), null);
  assert.equal(judge.tap(b.targetsMs[0] + HIT_WINDOW_MS + 0.1)?.verdict, 'late');
  assert.equal(judge.hits, 0);
});

test('basic practice ignores demonstrations and permits a tap after the preliminary hint', () => {
  const judge = new Judge(PRACTICE);
  for (const phrase of [PRACTICE.phrases[0], PRACTICE.phrases[4]]) {
    assert.ok(phrase.demonstration);
    assert.equal(judge.tap(phrase.targetsMs[0]), null);
  }
  assert.equal(judge.tap(PRACTICE.phrases[1].targetsMs[0])?.verdict, 'hit');
  judge.advance(PRACTICE.durationMs);
  assert.deepEqual(judge.decisions.map((decision) => decision?.verdict), [
    undefined, 'hit', 'miss', 'miss', undefined, 'miss', 'miss', 'miss',
  ]);

  for (const [chart, pattern] of [[PRACTICE_A, 'A'], [PRACTICE_B, 'B']] as const) {
    const judge = new Judge(chart, 42);
    assert.equal(chart.phrases.map((phrase) => phrase.pattern).join(''), pattern.repeat(4));
    const phrase = chart.phrases[1];
    assert.equal(judge.beforeAnswer(phrase.startMs + 42), phrase);
    assert.equal(judge.tap(phrase.openMs + 41), null);
    assert.equal(judge.beforeAnswer(phrase.openMs + 42), null);
    assert.equal(judge.tap(phrase.targetsMs[0] + 42)?.verdict, 'hit');
    assert.equal(judge.beforeAnswer(phrase.startMs + 42), null);
  }
});

test('echo drills pair each of the four patterns with a demonstration', () => {
  const judge = new Judge(PRACTICE_ECHO);
  for (let index = 0; index < 8; index += 2) {
    const demo = PRACTICE_ECHO.phrases[index];
    const player = PRACTICE_ECHO.phrases[index + 1];
    assert.equal(demo.demonstration, true);
    assert.equal(player.demonstration, false);
    assert.deepEqual(demo.targetsMs.map((at) => Math.round(at - demo.answerMs)),
      player.targetsMs.map((at) => Math.round(at - player.answerMs)));
    for (const target of demo.targetsMs) assert.equal(judge.tap(target), null);
    for (const target of player.targetsMs) assert.equal(judge.tap(target)?.verdict, 'hit');
  }
  judge.advance(PRACTICE_ECHO.durationMs);
  assert.equal(judge.hits, 4);
});

test('an echo accepts the downbeat across measures and lights only after the grace period', () => {
  const phrase = CHALLENGE.phrases[8];
  for (const offset of [-MAX_CALIBRATION_MS, 0, MAX_CALIBRATION_MS]) {
    const judge = new Judge(CHALLENGE, offset);
    const [first, last] = phrase.targetsMs;
    assert.equal(judge.tap(first - HIT_WINDOW_MS + offset)?.phrase, phrase);
    assert.equal(judge.tap(last + HIT_WINDOW_MS + offset)?.verdict, 'hit');
    judge.advance(phrase.closeMs + MISS_GRACE_MS + offset - 0.1);
    assert.equal(judge.decisions[phrase.index], null);
    assert.equal(judge.advance(phrase.closeMs + MISS_GRACE_MS + offset).at(-1)?.verdict, 'hit');
    assert.equal(judge.hits, 1);
  }
});

test('missing the first echo tap leaves later targets playable', () => {
  const phrase = CHALLENGE.phrases[11];
  const judge = new Judge(CHALLENGE);
  for (const target of phrase.targetsMs.slice(1)) assert.equal(judge.tap(target)?.verdict, 'hit');
  judge.advance(phrase.closeMs + MISS_GRACE_MS);
  assert.equal(judge.decisions[phrase.index]?.verdict, 'miss');
  assert.deepEqual(judge.decisions[phrase.index]?.echo, { missedIndices: [0], extraCount: 0 });
  assert.equal(judge.hits, 0);
});

test('an entry rest and a duplicate count as extra while valid targets still respond', () => {
  const rest = CHALLENGE.phrases[14];
  const double = CHALLENGE.phrases[15];
  const judge = new Judge(CHALLENGE);
  assert.equal(judge.tap(rest.answerMs - 10), null);
  assert.equal(judge.tap(rest.answerMs)?.verdict, 'extra');
  for (const target of rest.targetsMs) assert.equal(judge.tap(target)?.verdict, 'hit');
  assert.equal(judge.tap(rest.closeMs + 1), null);
  assert.equal(judge.tap(double.targetsMs[0])?.verdict, 'hit');
  assert.equal(judge.tap(double.targetsMs[0] + 30)?.verdict, 'extra');
  for (const target of double.targetsMs.slice(1)) assert.equal(judge.tap(target)?.verdict, 'hit');
  judge.advance(CHALLENGE.durationMs);
  assert.equal(judge.decisions[rest.index]?.verdict, 'extra');
  assert.equal(judge.decisions[double.index]?.verdict, 'extra');
});

test('echo feedback keeps target indices, skips unplayed notes and counts every surplus press', () => {
  const phrase = CHALLENGE.phrases[14];
  const judge = new Judge(CHALLENGE);
  assert.equal(judge.tap(phrase.answerMs)?.verdict, 'extra');
  assert.equal(judge.tap(phrase.targetsMs[0])?.targetIndex, 0);
  assert.equal(judge.tap(phrase.targetsMs[0] + 40)?.verdict, 'extra');
  assert.equal(judge.tap(phrase.targetsMs[2])?.targetIndex, 2);
  judge.advance(phrase.closeMs + MISS_GRACE_MS);
  const outcome = judge.decisions[phrase.index];
  assert.equal(outcome?.verdict, 'extra');
  assert.deepEqual(outcome?.echo, { missedIndices: [1], extraCount: 2 });
});

test('queued input is adjudicated by its timestamp through the 150 ms grace period', () => {
  const judge = new Judge(CHALLENGE);
  const [a, b] = CHALLENGE.phrases;
  assert.deepEqual(judge.advance(a.closeMs + 120), []);
  assert.equal(judge.tap(a.targetsMs[0] + 33)?.verdict, 'hit');
  assert.equal(judge.advance(b.closeMs + MISS_GRACE_MS).at(-1)?.verdict, 'miss');
  assert.equal(judge.tap(b.targetsMs[0]), null);
});

test('input replays match at 60 Hz, 144 Hz, and across a short frame stall', () => {
  const events = CHALLENGE.phrases.flatMap((phrase) => {
    const i = phrase.index;
    if (phrase.pattern !== 'echo') {
      return i % 4 === 3 ? [] : [{ at: phrase.targetsMs[0] + [15, 106, -106][i % 4], delay: i % 4 === 0 ? 120 : 0 }];
    }
    const targets = i === 13 ? phrase.targetsMs.slice(1) : phrase.targetsMs;
    const taps = targets.map((at) => ({ at, delay: 10 }));
    if (i === 14) taps.unshift({ at: phrase.answerMs + 30, delay: 5 });
    return taps;
  });
  function replay(hz: number, stall: number) {
    const judge = new Judge(CHALLENGE);
    let next = 0;
    for (let time = 0; time < CHALLENGE.durationMs + 550; time += 1000 / hz) {
      if (time >= 6200 && time < 6200 + stall) continue;
      judge.advance(time);
      while (next < events.length && events[next].at + events[next].delay <= time) {
        judge.tap(events[next++].at);
      }
    }
    return judge.decisions.map((decision) => decision?.verdict);
  }
  const result = replay(60, 0);
  assert.deepEqual(result.slice(0, 4), ['hit', 'late', 'early', 'miss']);
  assert.deepEqual(result.slice(13), ['miss', 'extra', 'hit']);
  assert.deepEqual(replay(144, 0), result);
  assert.deepEqual(replay(60, 120), result);
});

test('perfect play, no input and restart have independent results', () => {
  const full = new Judge(CHALLENGE);
  const empty = new Judge(CHALLENGE);
  for (const phrase of CHALLENGE.phrases) {
    for (const target of phrase.targetsMs) full.tap(target);
  }
  full.advance(CHALLENGE.durationMs);
  empty.advance(CHALLENGE.durationMs);
  assert.equal(full.hits, 16);
  assert.equal(empty.hits, 0);
  assert.ok(empty.decisions.every((decision) => decision?.verdict === 'miss'));
  assert.ok(new Judge(CHALLENGE).decisions.every((decision) => decision === null));
});

test('review compares proportions and favors echo on a tie', () => {
  const judge = new Judge(CHALLENGE);
  for (const phrase of CHALLENGE.phrases) {
    if ([0, 4, 8, 9].includes(phrase.index)) continue;
    for (const at of phrase.targetsMs) judge.tap(at);
  }
  judge.advance(CHALLENGE.durationMs);
  const { total, patterns } = summarize(judge.decisions);
  assert.equal(total.hit, 12);
  assert.equal(reviewPattern(patterns), 'echo');
  assert.equal(reviewPattern({ ...patterns, A: { ...patterns.A, hit: 2, miss: 2 } }), 'A');
});

test('output timestamp conversion and signed offset correct the same timing error', () => {
  assert.equal(songTimeMs(5030, 10, { contextTime: 11.25, performanceTime: 5000 }), 1280);
  const target = CHALLENGE.phrases[0].targetsMs[0];
  assert.equal(new Judge(CHALLENGE).tap(target + 110)?.verdict, 'late');
  assert.equal(new Judge(CHALLENGE, 110).tap(target + 110)?.verdict, 'hit');
});

test('calibration requires enough taps and limits the median to the supported range', () => {
  assert.equal(calibrationOffset([10, 12, 17]), null);
  const twelve = Array.from({ length: CALIBRATION_BEATS }, (_, i) => i * BEAT_MS + 34);
  assert.equal(calibrationOffset([...twelve, 163]), 34);
  assert.equal(calibrationOffset(twelve.map((tap) => tap - 64)), -30);
  assert.equal(calibrationOffset(twelve.map((tap) => tap + 180)), MAX_CALIBRATION_MS);
});

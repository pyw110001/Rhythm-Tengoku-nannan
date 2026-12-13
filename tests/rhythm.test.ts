import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BAR_MS, BEAT_MS, BPM, CALIBRATION_BEATS, CHALLENGE, EASY_CHALLENGE, HIT_WINDOW_MS, Judge, MAX_CALIBRATION_MS,
  MISS_GRACE_MS, PRACTICE, PRACTICE_A, PRACTICE_B, PRACTICE_EASY_ECHO, PRACTICE_ECHO, PRACTICE_RELAY, calibrationOffset,
  isReply, phraseAt, reviewPattern, songTimeMs, summarize, turnAt,
} from '../src/rhythm.ts';
import type { Phrase } from '../src/rhythm.ts';
import { GUIDE_FLASH_MS, GUIDE_LEAD_MS, guideBeat, guideMark, replyPhase, showTargets } from '../src/guidance.ts';

const scoring = (phrase: Phrase) => phrase.turns.filter((turn) => !turn.demonstration);
const targets = (phrase: Phrase) => scoring(phrase).flatMap((turn) => turn.targetsMs);

test('the 110 BPM show has 24 bars, 29 targets and 16 windows, with matching call and response rhythms', () => {
  const { phrases, durationMs } = CHALLENGE;
  assert.equal(BPM, 110);
  assert.equal(Math.round(durationMs), 52_364);
  assert.equal(Math.round(phrases[10].startMs), 26_182);
  assert.equal(phrases.length, 16);
  assert.equal(phrases.flatMap(targets).length, 29);
  assert.deepEqual(phrases.slice(0, 8).map(({ pattern }) => pattern), ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B']);
  for (const { turns: [turn] } of phrases.slice(0, 8)) {
    assert.ok(Math.abs(turn.targetsMs[0] - turn.cuesMs[1] - BEAT_MS) < 1e-9);
    assert.equal(turn.openMs, turn.cuesMs[1]);
  }
  const notes = [
    [[0, 1]], [[0, 0.5]], [[0, 1.5]], [[0, 0.5], [0, 0.5]], [[0, 0.75, 1.5]],
    [[0, 0.75], [0]], [[0.5, 1, 2]], [[0, 0.75], [0, 0.5]],
  ];
  const summary = phrases.slice(8);
  assert.deepEqual(summary.map(({ pattern }) => pattern), ['echo', 'echo', 'echo', 'relay', 'echo', 'relay', 'echo', 'relay']);
  assert.deepEqual(summary.map(({ section }) => section), [
    'transition', 'transition', 'climax', 'climax', 'climax', 'climax', 'finale', 'finale',
  ]);
  assert.deepEqual(summary.flatMap(({ turns }) => turns).filter((turn) => turn.demonstration), [phrases[11].turns[0]]);
  summary.forEach((phrase, i) => {
    assert.equal(phrase.startMs, (8 + i * 2) * BAR_MS);
    assert.equal(phrase.endMs, (10 + i * 2) * BAR_MS);
    assert.equal(phrase.turns.length, notes[i].length);
    phrase.turns.forEach((turn, j) => {
      assert.ok(isReply(turn));
      const asBeats = (times: readonly number[], origin: number) => times.map((time) => Math.round(4 * (time - origin) / BEAT_MS) / 4);
      assert.equal(turn.startMs, (8 + 2 * i + j) * BAR_MS);
      assert.deepEqual(asBeats(turn.cuesMs, turn.startMs), notes[i][j]);
      assert.deepEqual(asBeats(turn.targetsMs, turn.answerMs), notes[i][j]);
      assert.deepEqual(asBeats([turn.handoffMs, turn.answerMs], turn.startMs),
        turn.pattern === 'relay' ? [1.25, 2] : [3, 4]);
      assert.equal(phraseAt(CHALLENGE, turn.answerMs), phrase);
      assert.equal(turnAt(phrase, turn.answerMs), turn);
      assert.ok(turn.closeMs + MISS_GRACE_MS + MAX_CALIBRATION_MS < turn.endMs);
    });
  });
});

test('single targets keep the inclusive hit window and one accepted attempt', () => {
  for (const error of [-HIT_WINDOW_MS, HIT_WINDOW_MS]) {
    const judge = new Judge(CHALLENGE);
    const target = targets(CHALLENGE.phrases[0])[0];
    assert.equal(judge.tap(target + error)?.verdict, 'hit');
    assert.equal(judge.tap(target), null);
    assert.equal(judge.hits, 1);
  }
  const judge = new Judge(CHALLENGE);
  const [a, b] = CHALLENGE.phrases.map(({ turns }) => turns[0]);
  assert.equal(judge.tap(a.openMs - 0.1), null);
  assert.equal(judge.tap(a.targetsMs[0] - HIT_WINDOW_MS - 0.1)?.verdict, 'early');
  assert.equal(judge.tap(a.targetsMs[0]), null);
  assert.equal(judge.tap(b.targetsMs[0] + HIT_WINDOW_MS + 0.1)?.verdict, 'late');
  assert.equal(judge.hits, 0);
});

test('basic practice ignores demonstrations and permits a tap after the preliminary hint', () => {
  const judge = new Judge(PRACTICE);
  for (const index of [0, 4]) {
    const [turn] = PRACTICE.phrases[index].turns;
    assert.ok(turn.demonstration);
    assert.equal(judge.tap(turn.targetsMs[0]), null);
  }
  assert.equal(judge.tap(targets(PRACTICE.phrases[1])[0])?.verdict, 'hit');
  judge.advance(PRACTICE.durationMs);
  assert.deepEqual(judge.decisions.map((decision) => decision?.verdict), [
    undefined, 'hit', 'miss', 'miss', undefined, 'miss', 'miss', 'miss',
  ]);

  for (const [chart, pattern] of [[PRACTICE_A, 'A'], [PRACTICE_B, 'B']] as const) {
    const training = new Judge(chart, 42);
    assert.equal(chart.phrases.map((phrase) => phrase.pattern).join(''), pattern.repeat(4));
    const [turn] = chart.phrases[1].turns;
    assert.equal(training.beforeAnswer(turn.startMs + 42), turn);
    assert.equal(training.tap(turn.openMs + 41), null);
    assert.equal(training.beforeAnswer(turn.openMs + 42), null);
    assert.equal(training.tap(turn.targetsMs[0] + 42)?.verdict, 'hit');
    assert.equal(training.beforeAnswer(turn.startMs + 42), null);
  }
});

test('both reply drills pair each pattern with a demonstration, and only the player turn scores', () => {
  for (const [chart, runs] of [[PRACTICE_EASY_ECHO, 2], [PRACTICE_ECHO, 4], [PRACTICE_RELAY, 2]] as const) {
    const judge = new Judge(chart);
    const turns = chart.phrases.flatMap((phrase) => phrase.turns);
    assert.equal(turns.length, 2 * runs);
    for (let i = 0; i < turns.length; i += 2) {
      const [demo, player] = turns.slice(i, i + 2);
      assert.ok(demo.demonstration);
      assert.ok(!player.demonstration);
      const relative = (turn: typeof player) => turn.targetsMs.map((at) => Math.round(at - turn.answerMs));
      assert.deepEqual(relative(demo), relative(player));
      for (const at of demo.targetsMs) assert.equal(judge.tap(at), null);
      for (const at of player.targetsMs) assert.equal(judge.tap(at)?.verdict, 'hit');
    }
    judge.advance(chart.durationMs);
    assert.equal(judge.hits, runs);
  }
});

test('easy uses the full recording and 16 windows with two evenly placed taps per reply', () => {
  assert.equal(EASY_CHALLENGE.durationMs, CHALLENGE.durationMs);
  assert.equal(EASY_CHALLENGE.phrases.length, 16);
  assert.equal(EASY_CHALLENGE.phrases.flatMap(targets).length, 24);
  assert.deepEqual(EASY_CHALLENGE.phrases.slice(0, 8), CHALLENGE.phrases.slice(0, 8));
  const gaps = EASY_CHALLENGE.phrases.slice(8).map(({ turns }) => {
    assert.equal(turns.length, 1);
    const [turn] = turns;
    assert.equal(turn.pattern, 'echo');
    assert.equal(turn.targetsMs[0], turn.answerMs);
    assert.equal(turn.targetsMs.length, 2);
    assert.ok(turn.closeMs + MISS_GRACE_MS + MAX_CALIBRATION_MS < turn.endMs);
    return Math.round((turn.targetsMs[1] - turn.answerMs) / BEAT_MS);
  });
  assert.deepEqual(gaps, [1, 1, 2, 2, 1, 2, 1, 2]);
  for (const offset of [-MAX_CALIBRATION_MS, MAX_CALIBRATION_MS]) {
    const judge = new Judge(EASY_CHALLENGE, offset);
    for (const target of EASY_CHALLENGE.phrases.flatMap(targets)) judge.tap(target + offset);
    judge.advance(EASY_CHALLENGE.durationMs);
    assert.equal(judge.hits, 16);
    assert.equal(reviewPattern(summarize(judge.decisions).patterns), 'echo');
  }
});

test('guided notes anticipate their target, and advanced guidance gives way to the handoffs', () => {
  const advanced = CHALLENGE.phrases.flatMap(({ turns }) => turns);
  assert.deepEqual(advanced.filter((turn) => showTargets(turn, 'advanced')).map((turn) =>
    Math.floor(turn.answerMs / BAR_MS + 1e-8) + 1), [10, 12, 14, 16, 18]);
  assert.ok(EASY_CHALLENGE.phrases.flatMap(({ turns }) => turns).every((turn) => showTargets(turn, 'easy')));
  assert.ok(PRACTICE_RELAY.phrases.flatMap(({ turns }) => turns).every((turn) => showTargets(turn, null)));
  assert.equal(guideBeat(-GUIDE_LEAD_MS - 0.01), 'queued');
  assert.equal(guideBeat(-GUIDE_LEAD_MS), 'lead');
  assert.equal(guideBeat(-0.01), 'lead');
  assert.equal(guideBeat(0), 'beat');
  assert.equal(guideBeat(GUIDE_FLASH_MS), 'past');
});

test('the delayed bar 22 shows a waiting phase until the first real target', () => {
  const delayed = CHALLENGE.phrases[14].turns[0];
  const straight = EASY_CHALLENGE.phrases[14].turns[0];
  assert.ok(isReply(delayed) && isReply(straight));
  assert.equal(replyPhase(delayed, delayed.handoffMs - 1), 'listen');
  assert.equal(replyPhase(delayed, delayed.handoffMs), 'ready');
  assert.equal(replyPhase(delayed, delayed.answerMs), 'waiting');
  assert.equal(replyPhase(delayed, delayed.targetsMs[0] - 1), 'waiting');
  assert.equal(replyPhase(delayed, delayed.targetsMs[0]), 'answer');
  assert.equal(replyPhase(straight, straight.answerMs), 'answer');
});

test('single calls light two blue beats, then only the guided mode anticipates the tap', () => {
  const turn = CHALLENGE.phrases[4].turns[0];
  const [first, second] = turn.cuesMs;
  const [target] = turn.targetsMs;
  assert.equal(guideMark(turn, 0, first, false, null), 'cue');
  assert.equal(guideMark(turn, 0, second, true, null), 'heard');
  assert.equal(guideMark(turn, 1, second, true, null), 'cue');
  assert.equal(guideMark(turn, 2, target - 120, true, null), 'lead');
  assert.equal(guideMark(turn, 2, target - 120, false, null), 'queued');
  assert.equal(guideMark(turn, 2, target, true, 'hit'), 'hit');
  assert.equal(guideMark(turn, 2, target + 500, true, 'miss'), 'miss');
});

test('the three reply lamps preserve a missed middle note through the next calibrated hit', () => {
  const turn = CHALLENGE.phrases[14].turns[0];
  assert.ok(isReply(turn));
  for (const offset of [-MAX_CALIBRATION_MS, 0, MAX_CALIBRATION_MS]) {
    const judge = new Judge(CHALLENGE, offset);
    const [first, second, last] = turn.targetsMs;
    const mark = (i: number, t: number) => guideMark(turn, i, t, false, judge.replyNote(turn, i, t));
    assert.equal(mark(0, turn.cuesMs[0]), 'cue');
    assert.equal(mark(0, turn.answerMs), 'queued');
    assert.equal(judge.tap(turn.answerMs + offset)?.verdict, 'extra');
    assert.equal(mark(0, turn.answerMs + offset), 'queued');
    assert.equal(judge.tap(first + offset)?.verdict, 'hit');
    assert.equal(mark(1, second + offset + HIT_WINDOW_MS + MISS_GRACE_MS - 1), 'queued');
    assert.equal(judge.tap(last + offset)?.verdict, 'hit');
    assert.deepEqual([0, 1, 2].map(i => mark(i, last + offset)), ['hit', 'miss', 'hit']);
    judge.advance(turn.endMs);
    assert.equal(judge.decisions[14]?.replies?.[0].extraCount, 1);
    assert.deepEqual(judge.decisions[14]?.replies?.[0].missedIndices, [1]);
  }
});

test('a downbeat admits calibrated early inputs and the window lights after the grace period', () => {
  const phrase = CHALLENGE.phrases[8];
  const [turn] = phrase.turns;
  for (const offset of [-MAX_CALIBRATION_MS, 0, MAX_CALIBRATION_MS]) {
    const judge = new Judge(CHALLENGE, offset);
    const [first, last] = turn.targetsMs;
    assert.equal(judge.tap(first - HIT_WINDOW_MS + offset)?.turn, turn);
    assert.equal(judge.tap(last + HIT_WINDOW_MS + offset)?.verdict, 'hit');
    judge.advance(turn.closeMs + MISS_GRACE_MS + offset - 0.1);
    assert.equal(judge.decisions[phrase.index], null);
    assert.equal(judge.advance(turn.closeMs + MISS_GRACE_MS + offset).at(-1)?.verdict, 'hit');
    assert.equal(judge.hits, 1);
  }
});

test('the first relay is demonstrated and scores only the follow-up', () => {
  const phrase = CHALLENGE.phrases[11];
  const [demo, player] = phrase.turns;
  const judge = new Judge(CHALLENGE);
  for (const target of demo.targetsMs) assert.equal(judge.tap(target), null);
  assert.equal(judge.advance(demo.endMs).some((score) => score.phrase === phrase), false);
  for (const target of player.targetsMs) assert.equal(judge.tap(target)?.verdict, 'hit');
  assert.equal(judge.advance(player.closeMs + MISS_GRACE_MS).at(-1)?.verdict, 'hit');
});

test('two short handovers share a window, while errors and listening gaps stay local to each turn', () => {
  const phrase = CHALLENGE.phrases[13];
  const [first, second] = phrase.turns;
  const judge = new Judge(CHALLENGE);
  assert.equal(judge.tap(first.targetsMs[0])?.targetIndex, 0);
  assert.equal(judge.advance(first.closeMs + MISS_GRACE_MS).some((score) => score.phrase === phrase), false);
  assert.equal(judge.beforeAnswer(second.startMs), second);
  assert.equal(judge.tap(second.cuesMs[0]), null);
  assert.equal(judge.tap(second.targetsMs[0])?.verdict, 'hit');
  assert.equal(judge.tap(second.targetsMs[0] + 37)?.verdict, 'extra');
  const outcome = judge.advance(second.closeMs + MISS_GRACE_MS).at(-1);
  assert.equal(outcome?.verdict, 'extra');
  assert.deepEqual(outcome?.replies, [{ missedIndices: [1], extraCount: 0 }, { missedIndices: [], extraCount: 1 }]);
  assert.equal(judge.hits, 0);
});

test('the delayed entry is live during its half-beat rest and late notes can still be matched', () => {
  const phrase = CHALLENGE.phrases[14];
  const [turn] = phrase.turns;
  const judge = new Judge(CHALLENGE);
  assert.equal(judge.tap(turn.answerMs - 10), null);
  assert.equal(judge.tap(turn.answerMs)?.verdict, 'extra');
  assert.equal(judge.tap(turn.targetsMs[0])?.targetIndex, 0);
  assert.equal(judge.tap(turn.targetsMs[0] + 40)?.verdict, 'extra');
  assert.equal(judge.tap(turn.targetsMs[2])?.targetIndex, 2);
  assert.equal(judge.tap(turn.closeMs + 1), null);
  const outcome = judge.advance(turn.closeMs + MISS_GRACE_MS).at(-1);
  assert.equal(outcome?.verdict, 'extra');
  assert.deepEqual(outcome?.replies, [{ missedIndices: [1], extraCount: 2 }]);
});

test('queued input is adjudicated by its timestamp through the grace period', () => {
  const judge = new Judge(CHALLENGE);
  const [a, b] = CHALLENGE.phrases.map(({ turns }) => turns[0]);
  assert.deepEqual(judge.advance(a.closeMs + 120), []);
  assert.equal(judge.tap(a.targetsMs[0] + 33)?.verdict, 'hit');
  assert.equal(judge.advance(b.closeMs + MISS_GRACE_MS).at(-1)?.verdict, 'miss');
  assert.equal(judge.tap(b.targetsMs[0]), null);
});

test('input replays match at 60 Hz, 144 Hz, and across a short frame stall', () => {
  const events = CHALLENGE.phrases.flatMap((phrase) => {
    const i = phrase.index;
    const notes = targets(phrase);
    if (i < 8) return i % 4 === 3 ? [] : [{ at: notes[0] + [15, 106, -106][i % 4], delay: i % 4 === 0 ? 120 : 0 }];
    const taps = (i === 13 ? notes.slice(1) : notes).map((at) => ({ at, delay: 10 }));
    if (i === 14) taps.unshift({ at: phrase.turns[0].answerMs + 30, delay: 5 });
    return taps;
  });

  function replay(hz: number, stall: number) {
    const judge = new Judge(CHALLENGE);
    let next = 0;
    for (let time = 0; time < CHALLENGE.durationMs + 550; time += 1000 / hz) {
      if (time >= 6200 && time < 6200 + stall) continue;
      judge.advance(time);
      while (next < events.length && events[next].at + events[next].delay <= time) judge.tap(events[next++].at);
    }
    return judge.decisions.map((decision) => decision?.verdict);
  }
  const result = replay(60, 0);
  assert.deepEqual(result.slice(0, 4), ['hit', 'late', 'early', 'miss']);
  assert.deepEqual(result.slice(13), ['miss', 'extra', 'hit']);
  assert.deepEqual(replay(144, 0), result);
  assert.deepEqual(replay(60, 120), result);
});

test('perfect play, no input, and restart have independent results', () => {
  const full = new Judge(CHALLENGE);
  const empty = new Judge(CHALLENGE);
  for (const note of CHALLENGE.phrases.flatMap(targets)) full.tap(note);
  full.advance(CHALLENGE.durationMs);
  empty.advance(CHALLENGE.durationMs);
  assert.equal(full.hits, 16);
  assert.equal(empty.hits, 0);
  assert.ok(empty.decisions.every((decision) => decision?.verdict === 'miss'));
  assert.ok(new Judge(CHALLENGE).decisions.every((decision) => decision === null));
});

test('review compares error rates and favors the short relay on a tie', () => {
  const judge = new Judge(CHALLENGE);
  for (const phrase of CHALLENGE.phrases) {
    if ([0, 4, 8, 9, 11].includes(phrase.index)) continue;
    for (const at of targets(phrase)) judge.tap(at);
  }
  judge.advance(CHALLENGE.durationMs);
  const { total, patterns } = summarize(judge.decisions);
  assert.equal(total.hit, 11);
  assert.equal(reviewPattern(patterns), 'echo');
  assert.equal(reviewPattern({ ...patterns, A: { ...patterns.A, hit: 2, miss: 2 } }), 'A');
  const empty = new Judge(CHALLENGE);
  empty.advance(CHALLENGE.durationMs);
  assert.equal(reviewPattern(summarize(empty.decisions).patterns), 'relay');
});

test('output timestamp conversion and signed offset correct the same timing error', () => {
  assert.equal(songTimeMs(5030, 10, { contextTime: 11.25, performanceTime: 5000 }), 1280);
  const target = targets(CHALLENGE.phrases[0])[0];
  assert.equal(new Judge(CHALLENGE).tap(target + 110)?.verdict, 'late');
  assert.equal(new Judge(CHALLENGE, 110).tap(target + 110)?.verdict, 'hit');
});

test('calibration requires enough taps and caps the median', () => {
  assert.equal(calibrationOffset([10, 12, 17]), null);
  const twelve = Array.from({ length: CALIBRATION_BEATS }, (_, i) => i * BEAT_MS + 34);
  assert.equal(calibrationOffset([...twelve, 163]), 34);
  assert.equal(calibrationOffset(twelve.map((tap) => tap - 64)), -30);
  assert.equal(calibrationOffset(twelve.map((tap) => tap + 180)), MAX_CALIBRATION_MS);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BAR_MS, BEAT_MS, BPM, CALIBRATION_BEATS, CALIBRATION_DURATION_MS, CHALLENGE, EASY_CHALLENGE, HIT_WINDOW_MS, Judge, MAX_CALIBRATION_MS,
  MISS_GRACE_MS, PRACTICE, PRACTICE_PAIR, PRACTICE_BAR, PRACTICE_FILL, PRACTICE_STOP, calibrationOffset,
  calibrationTimes, phraseAt, reviewPattern, songTimeMs, summarize, turnAt,
} from '../src/rhythm.ts';
import type { Phrase } from '../src/rhythm.ts';
import { guideState } from '../src/guidance.ts';
import { attacksMs, tripletsMs } from '../src/moonlit.ts';

const targets = (phrase: Phrase) => phrase.turns.flatMap(turn => turn.targetsMs);
const drills = [PRACTICE, PRACTICE_PAIR, PRACTICE_BAR, PRACTICE_FILL, PRACTICE_STOP];

test('24 bars, 16 phrases, no gaps or overlaps, including the last calibrated hit', () => {
  assert.equal(BPM, 80);
  for (const chart of [EASY_CHALLENGE, CHALLENGE]) {
    assert.equal(chart.sourceStartMs, 0);
    assert.equal(chart.durationMs, 24 * BAR_MS);
    assert.equal(chart.phrases.length, 16);
    assert.equal(phraseAt(chart, -0.01), null);
    assert.equal(phraseAt(chart, chart.durationMs), null);
    let cursor = 0;
    for (const phrase of chart.phrases) {
      assert.equal(phrase.startMs, cursor);
      assert.equal(phraseAt(chart, cursor), phrase);
      for (const turn of phrase.turns) {
        assert.equal(turn.startMs, cursor);
        assert.equal(turnAt(phrase, cursor), turn);
        assert.equal(turnAt(phrase, turn.endMs - 0.01), turn);
        assert.equal(turn.pattern, phrase.pattern);
        assert.equal(turn.callMs.length, turn.targetsMs.length);
        assert.ok(turn.startMs <= turn.callMs[0]);
        assert.ok(turn.callMs.at(-1)! < turn.handoffMs);
        assert.ok(turn.handoffMs < turn.openMs - MAX_CALIBRATION_MS);
        assert.ok(turn.closeMs + MISS_GRACE_MS + MAX_CALIBRATION_MS < turn.endMs);
        cursor = turn.endMs;
      }
      assert.equal(cursor, phrase.endMs);
    }
    assert.equal(cursor, chart.durationMs);
  }
});

test('both sides follow independently measured MP3 attacks, repeating the same rhythm', () => {
  const pulses = new Set<number>(attacksMs.flat());
  const accents = Object.values(tripletsMs).flat();
  const measured = new Set([...pulses, ...accents]);
  const played = new Set<number>();
  for (const chart of [EASY_CHALLENGE, CHALLENGE]) {
    for (const turn of chart.phrases.flatMap(p => p.turns)) {
      const span = (turn.endMs - turn.startMs) / 2;
      const allowed = chart === EASY_CHALLENGE ? pulses : measured;
      for (const [i, target] of turn.targetsMs.entries()) {
        const call = turn.callMs[i];
        assert.ok(allowed.has(target) && allowed.has(call));
        // The band slows down in the closing measure.
        assert.ok(Math.abs(target - call - span) < (turn.endMs === chart.durationMs ? 80 : 40));
        if (i) assert.ok(target - turn.targetsMs[i - 1] >= (chart === EASY_CHALLENGE ? 700 : 475));
        played.add(call);
        played.add(target);
      }
    }
  }
  // Only the fourth beats of the four stop-time bars are left to the band.
  for (const bar of [11, 12, 23, 24]) measured.delete(attacksMs[bar - 1][3]);
  assert.deepEqual(played, measured);
  const turns = CHALLENGE.phrases.flatMap(p => p.turns);
  assert.deepEqual(turns[0].callMs, [32, 764]);
  assert.deepEqual(turns[0].targetsMs, [1512, 2248]);
  assert.deepEqual(turns.at(-1)!.targetsMs, [68872, 69648, 70454]);
});

test('five advanced fills evenly space three taps over two beats, easy keeps the bass and brush', () => {
  const easy = EASY_CHALLENGE.phrases.flatMap(p => p.turns);
  const advanced = CHALLENGE.phrases.flatMap(p => p.turns);
  assert.equal(easy.flatMap(t => t.targetsMs).length, 46);
  assert.equal(advanced.flatMap(t => t.targetsMs).length, 51);
  const bars = [];
  for (const [i, turn] of advanced.entries()) {
    if (turn.pattern !== 'fill') {
      assert.deepEqual(turn, easy[i]);
      continue;
    }
    const bar = attacksMs.findIndex(row => row[0] === turn.callMs[0]) + 1;
    bars.push(bar);
    assert.deepEqual(easy[i].targetsMs, attacksMs[bar - 1].slice(2));
    assert.equal(turn.targetsMs[0], easy[i].targetsMs[0]);
    assert.deepEqual([...turn.callMs.slice(1), ...turn.targetsMs.slice(1)], tripletsMs[bar]);
    const times = [...turn.callMs, ...turn.targetsMs];
    for (let j = 1; j < times.length; j++) {
      assert.ok(Math.abs(times[j] - times[j - 1] - 500) <= 25);
    }
  }
  assert.deepEqual(bars, [9, 10, 15, 16, 17]);
});

test('practice excerpts start on a bar boundary and use the same recording positions as the game', () => {
  for (const chart of drills) {
    const end = chart.sourceStartMs + chart.durationMs;
    const game = CHALLENGE.phrases.flatMap(p => p.turns);
    const expected = game.filter(t => t.startMs >= chart.sourceStartMs - 1 && t.endMs <= end + 1);
    const actual = chart.phrases.flatMap(p => p.turns);
    assert.equal(chart.phrases[0].startMs, 0);
    assert.equal(actual.length, expected.length);
    for (const [index, turn] of actual.entries()) {
      for (const key of ['callMs', 'targetsMs'] as const) {
        assert.deepEqual(turn[key].map(at => Math.round(at + chart.sourceStartMs)), expected[index][key]);
      }
    }
  }
});

test('the player can follow the bass and brushes on beats three and four, then play all four in the answer bar', () => {
  const judge = new Judge(PRACTICE);
  for (const phrase of PRACTICE.phrases) {
    const turn = phrase.turns[0];
    const count = phrase.index < 4 ? 2 : 4;
    assert.equal(turn.callMs.length, count);
    for (const at of turn.callMs) assert.equal(judge.tap(at), null);
    for (let i = 0; i < count; i++) {
      const input = turn.startMs + (count + i) * BEAT_MS;
      const decision = judge.tap(input)!;
      assert.equal(decision.verdict, 'hit');
      assert.equal(decision.targetIndex, i);
      assert.ok(Math.abs(decision.errorMs!) < 55);
    }
  }
  judge.advance(PRACTICE.durationMs);
  assert.equal(judge.hits, 6);
});

test('the player leaves beat four to the band in both stop-time phrases', () => {
  const stops = CHALLENGE.phrases.filter(p => p.pattern === 'stop');
  assert.deepEqual(stops.map(targets), [[32822, 33560, 34340], [68872, 69648, 70454]]);
  for (const phrase of stops) {
    const turn = phrase.turns[0];
    for (const offset of [-MAX_CALIBRATION_MS, 0, MAX_CALIBRATION_MS]) {
      const judge = new Judge(CHALLENGE, offset);
      for (const at of turn.targetsMs) judge.tap(at + offset);
      const fourth = turn.restMs!;
      assert.equal(fourth, attacksMs[phrase === stops[0] ? 11 : 23][3]);
      judge.advance(fourth - 1);
      assert.equal(judge.decisions[phrase.index], null);
      assert.equal(judge.tap(fourth + offset)?.verdict, 'extra');
      judge.advance(turn.endMs);
      assert.equal(judge.decisions[phrase.index]?.verdict, 'extra');
    }
  }
});

test('inclusive hit boundaries, duplicated strikes and calibrated delivery grace share the same clock', () => {
  const turn = CHALLENGE.phrases[0].turns[0];
  const [a, b] = turn.targetsMs;
  for (const offset of [-MAX_CALIBRATION_MS, MAX_CALIBRATION_MS]) {
    const judge = new Judge(CHALLENGE, offset);
    assert.equal(judge.tap(a - HIT_WINDOW_MS - 1 + offset), null);
    assert.equal(judge.tap(a - HIT_WINDOW_MS + offset)?.verdict, 'hit');
    assert.equal(judge.tap(a + offset)?.verdict, 'extra');
    const deadline = turn.closeMs + MISS_GRACE_MS + offset;
    assert.deepEqual(judge.advance(deadline - 1), []);
    assert.equal(judge.tap(b + HIT_WINDOW_MS + offset)?.verdict, 'hit');
    const [decision] = judge.advance(deadline);
    assert.equal(decision.verdict, 'extra');
    assert.deepEqual(decision.replies, [{ missedIndices: [], extraCount: 1 }]);
    assert.equal(judge.tap(b + offset), null);
  }
});

test('listening gaps and two answers under one window keep independent results', () => {
  const phrase = CHALLENGE.phrases.find(p => p.turns.length === 2 && p.pattern === 'fill')!;
  const [a, b] = phrase.turns;
  const judge = new Judge(CHALLENGE);
  judge.tap(a.targetsMs[0]);
  judge.tap(a.targetsMs[2]);
  assert.equal(judge.tap(b.callMs[1]), null);
  assert.equal(judge.replyNote(a, 1, a.endMs), 'miss');
  for (const at of b.targetsMs) judge.tap(at);
  judge.advance(phrase.endMs);
  assert.deepEqual(judge.decisions[phrase.index]?.replies, [
    { missedIndices: [1], extraCount: 0 }, { missedIndices: [], extraCount: 0 },
  ]);
  assert.equal(judge.decisions[phrase.index]?.verdict, 'miss');
});

test('only cat slots automatically advance, player slots wait for the actual judgement', () => {
  const turn = PRACTICE_STOP.phrases[0].turns[0];
  assert.equal(guideState(turn, 0, 0, null), 'waiting');
  assert.equal(guideState(turn, 0, turn.callMs[0], null), 'played');
  assert.equal(guideState(turn, 0, turn.callMs[1], null), 'past');
  for (const slot of [3, 7]) assert.equal(guideState(turn, slot, turn.endMs, null), 'rest');
  assert.equal(guideState(turn, 4, turn.targetsMs[0], null), 'open');
  assert.equal(guideState(turn, 4, turn.targetsMs[1], 'hit'), 'hit');
  assert.equal(guideState(turn, 5, turn.targetsMs[2], 'miss'), 'miss');
  assert.equal(guideState(turn, 6, turn.targetsMs[2], 'hit'), 'hit');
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
    const taps = (i === 13 ? notes.slice(1) : notes).map((at) => ({ at, delay: i === 0 ? 120 : 10 }));
    if (i === 3) return [];
    if (i === 15) taps.push({ at: phrase.turns[0].restMs!, delay: 5 });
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
  assert.deepEqual(result.slice(0, 4), ['hit', 'hit', 'hit', 'miss']);
  assert.deepEqual(result.slice(13), ['miss', 'hit', 'extra']);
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

test('review compares error rates and favors the fill on a tie', () => {
  const judge = new Judge(CHALLENGE);
  for (const phrase of CHALLENGE.phrases) {
    if ([0, 4, 8, 9, 11].includes(phrase.index)) continue;
    for (const at of targets(phrase)) judge.tap(at);
  }
  judge.advance(CHALLENGE.durationMs);
  const { total, patterns } = summarize(judge.decisions);
  assert.equal(total.hit, 11);
  assert.equal(reviewPattern(patterns), 'stop');
  assert.equal(reviewPattern({ ...patterns, pair: { ...patterns.pair, hit: 1, miss: 6 } }), 'pair');
  const empty = new Judge(CHALLENGE);
  empty.advance(CHALLENGE.durationMs);
  assert.equal(reviewPattern(summarize(empty.decisions).patterns), 'fill');
});

test('output timestamp conversion and signed offset correct the same timing error', () => {
  assert.equal(songTimeMs(5030, 10, { contextTime: 11.25, performanceTime: 5000 }), 1280);
  const target = targets(CHALLENGE.phrases[0])[0];
  assert.equal(new Judge(CHALLENGE).tap(target + 110)?.verdict, 'extra');
  assert.equal(new Judge(CHALLENGE, 110).tap(target + 110)?.verdict, 'hit');
});

test('calibration requires enough taps and caps the median', () => {
  assert.equal(calibrationOffset([10, 12, 17]), null);
  assert.equal(calibrationTimes.length, CALIBRATION_BEATS);
  assert.equal(CALIBRATION_DURATION_MS, 8882);
  assert.deepEqual(calibrationTimes, attacksMs.slice(0, 3).flat());
  assert.equal(calibrationOffset(calibrationTimes.map(at => at - 215)), -MAX_CALIBRATION_MS);
  const twelve = calibrationTimes.map(at => at + 34);
  assert.equal(calibrationOffset([...twelve, 163]), 34);
  assert.equal(calibrationOffset(twelve.map((tap) => tap - 64)), -30);
  assert.equal(calibrationOffset(twelve.map((tap) => tap + 180)), MAX_CALIBRATION_MS);
});

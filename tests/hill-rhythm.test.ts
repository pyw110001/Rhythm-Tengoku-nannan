import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HILL_BEAT_MS, HILL_DURATION_MS, HILL_GOOD_MS, HILL_MISS_GRACE_MS,
  HILL_PERFECT_MS, HILL_TURNS, HillJudge, hillTurnAt, puffTiming,
} from '../src/hill-rhythm.ts';

const missDelay = HILL_GOOD_MS + HILL_MISS_GRACE_MS;

test('off-beat feedback distinguishes early and late without spending or overriding a hit', () => {
  const judge = new HillJudge();
  const [one, two] = HILL_TURNS;
  const early = one.targetMs - 400;
  assert.equal(judge.blow(early), null);
  assert.equal(puffTiming(early, one, judge.results[0]), 'early');
  const hit = judge.blow(one.targetMs)!;
  assert.equal(hit.verdict, 'perfect');
  assert.equal(puffTiming(one.targetMs + 400, one, hit), null);
  const late = two.targetMs + 570;
  const miss = judge.advance(late)!;
  assert.equal(puffTiming(late, two, miss), 'late');
  assert.equal(judge.blow(late), null);
  assert.equal(judge.results[1], miss);
});

test('the Hill follows the recording through 16 short turns and three downbeat exchanges', () => {
  assert.equal(HILL_DURATION_MS, 72413.5);
  assert.equal(HILL_BEAT_MS, 806);
  assert.equal(HILL_TURNS.length, 19);
  assert.deepEqual(HILL_TURNS.slice(0, 4).map(t => t.targetMs), [2262, 5414, 8570, 11740]);
  assert.deepEqual(HILL_TURNS.filter(t => t.beats.length === 8).map(t => [t.index, t.handoffMs, t.targetMs]), [
    [4, 15770, 16586], [13, 48040, 48846], [18, 67638, 68448],
  ]);
  // The last slot follows the decaying third beat. It must never be a target.
  const last = HILL_TURNS.at(-1)!;
  assert.deepEqual(last.beats.slice(4), [68448, 69286, 70192, 71098]);
  assert.equal(last.endMs, HILL_DURATION_MS);
  assert.ok(last.endMs - last.targetMs > 3900);
});

test('every handoff is one beat early, with time between breaths and room to see a late miss', () => {
  assert.equal(hillTurnAt(-3200), HILL_TURNS[0]);
  assert.equal(hillTurnAt(0), HILL_TURNS[0]);
  let start = 706;
  for (const [i, turn] of HILL_TURNS.entries()) {
    assert.equal(turn.index, i);
    assert.equal(turn.startMs, start);
    assert.equal(hillTurnAt(start), turn);
    assert.equal(hillTurnAt(turn.endMs - 0.001), turn);
    const { beats, targetMs, handoffMs } = turn;
    assert.ok(beats.length === 4 || beats.length === 8);
    assert.equal(beats[0], turn.startMs);
    assert.equal(handoffMs, beats[beats.length / 2 - 1]);
    assert.equal(targetMs, beats[beats.length / 2]);
    assert.ok(targetMs - handoffMs >= 770);
    assert.ok(turn.endMs - (targetMs + missDelay) >= 1200);
    assert.ok(beats.at(-1)! < turn.endMs);
    assert.ok(beats.every((beat, j) => !j || beat > beats[j - 1]));
    if (i > 0) assert.ok(targetMs - HILL_TURNS[i - 1].targetMs >= 3150);
    start = turn.endMs;
  }
  assert.equal(hillTurnAt(HILL_DURATION_MS), HILL_TURNS.at(-1));
  assert.equal(hillTurnAt(HILL_DURATION_MS + 2000), HILL_TURNS.at(-1));
});

test('demonstrations, early puffs, duplicate onsets and the tail cannot score or consume a target', () => {
  const judge = new HillJudge();
  assert.equal(judge.blow(-100), null);
  assert.equal(judge.blow(NaN), null);
  for (const turn of HILL_TURNS) {
    for (const at of turn.beats) {
      if (at !== turn.targetMs) {
        assert.equal(judge.blow(at), null);
        continue;
      }
      assert.equal(judge.blow(at - HILL_GOOD_MS - 1), null);
      assert.equal(judge.results[turn.index], null);
      const event = judge.blow(at);
      assert.deepEqual(event, { index: turn.index, verdict: 'perfect', timeMs: at, deltaMs: 0 });
      assert.equal(judge.blow(at + 80), null);
      assert.equal(judge.results[turn.index], event);
    }
    assert.equal(judge.advance(turn.endMs), null);
  }
  assert.equal(judge.blow(HILL_DURATION_MS + 1), null);
  assert.equal(judge.results.filter(result => result?.verdict === 'perfect').length, 19);
});

test('onset windows include both edges and preserve signed timing for short and relay turns', () => {
  for (const { targetMs, index } of [HILL_TURNS[0], HILL_TURNS[4]]) {
    for (const sign of [-1, 1]) {
      for (const distance of [HILL_PERFECT_MS, HILL_PERFECT_MS + 0.25, HILL_GOOD_MS, HILL_GOOD_MS + 0.25]) {
        const deltaMs = sign * distance;
        const judge = new HillJudge();
        const timeMs = targetMs + deltaMs;
        const verdict = distance <= HILL_PERFECT_MS ? 'perfect' : 'good';
        const result = judge.blow(timeMs);
        assert.deepEqual(result, distance > HILL_GOOD_MS ? null : { index, timeMs, verdict, deltaMs });
        assert.equal(judge.results[index], result);
      }
    }
  }
});

test('the delivery grace accepts a delayed onset timestamp without widening the playable window', () => {
  const { targetMs } = HILL_TURNS[0];
  const reveal = targetMs + missDelay;
  const late = new HillJudge();
  assert.equal(late.advance(reveal - 0.01), null);
  assert.equal(late.blow(targetMs + HILL_GOOD_MS + 1), null);
  assert.equal(late.blow(targetMs + HILL_GOOD_MS)?.verdict, 'good');
  assert.equal(late.advance(reveal), null);

  const missed = new HillJudge();
  assert.equal(missed.advance(reveal - 0.01), null);
  assert.deepEqual(missed.advance(reveal), { index: 0, timeMs: reveal, verdict: 'miss', deltaMs: 0 });
  assert.equal(missed.advance(reveal + 1), null);
  assert.equal(missed.blow(targetMs), null);
  assert.equal(missed.results[0]?.verdict, 'miss');
});

test('a stalled frame resolves all missed turns once, including the final relay', () => {
  const judge = new HillJudge();
  assert.equal(judge.advance(NaN), null);
  assert.equal(judge.advance(HILL_TURNS[4].endMs)?.index, 4);
  assert.equal(judge.results.filter(Boolean).length, 5);
  assert.equal(judge.advance(HILL_DURATION_MS)?.index, HILL_TURNS.length - 1);
  assert.equal(judge.advance(HILL_DURATION_MS), null);
  assert.ok(judge.results.every((result, i) => result?.verdict === 'miss'
    && result.timeMs === HILL_TURNS[i].targetMs + missDelay));
});

test('resuming a relay preserves previous results and allows a fresh onset after the demo', () => {
  const judge = new HillJudge();
  const relay = HILL_TURNS[4];
  judge.blow(HILL_TURNS[0].targetMs - 142);
  judge.advance(relay.startMs);
  const previous = judge.results.slice(0, relay.index);
  judge.blow(relay.targetMs);
  judge.advance(HILL_DURATION_MS);
  judge.rewind(relay.index);
  assert.deepEqual(judge.results.slice(0, relay.index), previous);
  assert.ok(judge.results.slice(relay.index).every(event => event === null));
  assert.equal(judge.advance(relay.handoffMs), null);
  assert.equal(judge.blow(relay.handoffMs), null);
  assert.equal(judge.blow(relay.targetMs + 120)?.verdict, 'good');
  assert.equal(judge.advance(relay.endMs), null);
  judge.rewind(0);
  assert.ok(judge.results.every(event => event === null));
});

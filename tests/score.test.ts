import assert from 'node:assert/strict';
import test from 'node:test';
import { CHALLENGE, EASY_CHALLENGE, HIT_WINDOW_MS, Judge, MISS_GRACE_MS, PRACTICE, PRACTICE_PAIR, PRACTICE_BAR, PRACTICE_STOP, PRACTICE_FILL } from '../src/rhythm.ts';
import type { BeatEvent, Chart } from '../src/rhythm.ts';
import { gradeFor, recordBest, scoreBeats } from '../src/score.ts';

const targets = (chart: Chart) => chart.phrases.flatMap(({ turns }) =>
  turns.flatMap(turn => turn.targetsMs));

test('precision boundaries are inclusive after input compensation', () => {
  const target = targets(CHALLENGE)[0];
  for (const sign of [-1, 1]) {
    for (const [ms, grade] of [[0, 'perfect'], [35, 'perfect'], [35.01, 'great'], [65, 'great'],
        [65.01, 'good'], [100, 'good']] as const) {
      const judge = new Judge(CHALLENGE, 91);
      const tap = judge.tap(target + sign * ms + 91)!;
      assert.equal(tap.verdict, 'hit');
      assert.equal(gradeFor(tap.errorMs!), grade);
      const { bins } = scoreBeats(judge.beats(target + sign * ms + 91));
      const distance = { 0: 0, 35: 3, 35.01: 4, 65: 6, 65.01: 7, 100: 10 }[ms];
      assert.equal(bins[10 + sign * distance], 1);
    }
  }
});

test('complete play and silence count only playable notes across drills and both difficulties', () => {
  for (const [chart, notes] of [[PRACTICE, 16], [PRACTICE_PAIR, 8], [PRACTICE_BAR, 8], [PRACTICE_STOP, 3],
    [PRACTICE_FILL, 9], [CHALLENGE, 51], [EASY_CHALLENGE, 46]] as const) {
    for (const offset of [-180, 180]) {
      const full = new Judge(chart, offset);
      const empty = new Judge(chart, offset);
      for (const target of targets(chart)) full.tap(target + offset);
      full.advance(chart.durationMs);
      empty.advance(chart.durationMs);
      const perfect = scoreBeats(full.beats(chart.durationMs));
      assert.equal(perfect.total, notes);
      assert.equal(perfect.maxCombo, notes);
      assert.equal(perfect.bins[10], notes);
      assert.equal(perfect.score, 100000);
      assert.equal(perfect.rating, 'S');
      const silent = scoreBeats(empty.beats(chart.durationMs));
      assert.equal(silent.counts.miss, notes);
      assert.equal(silent.score, 0);
      assert.equal(silent.rating, 'C');
    }
  }
});

test('a missed middle note and a duplicate reset combo even inside a single window', () => {
  const judge = new Judge(CHALLENGE);
  const turn = CHALLENGE.phrases.find(p => p.pattern === 'fill')!.turns[0];
  const [a, b, c] = turn.targetsMs;
  judge.tap(a - 60);
  const initial = judge.beats(a);
  assert.equal(scoreBeats(initial).combo, 1);
  assert.equal(judge.beats(b + HIT_WINDOW_MS + MISS_GRACE_MS - 1), initial);
  assert.equal(scoreBeats(judge.beats(b + HIT_WINDOW_MS + MISS_GRACE_MS)).combo, 0);
  judge.tap(c + 89);
  assert.equal(scoreBeats(judge.beats(c + 89)).combo, 1);
  judge.tap(c + 99);
  judge.advance(turn.endMs);
  const score = scoreBeats(judge.beats(turn.endMs));
  assert.equal(score.combo, 0);
  assert.equal(score.maxCombo, 1);
  assert.equal(score.counts.extra, 1);
  assert.equal(score.bins[4], 1);
  assert.equal(score.bins[19], 1);
  assert.equal(score.counts.perfect, 0);
  assert.equal(score.counts.miss, score.total - 2);
});

test('late events and out-of-order triplet hits are scored in timestamp order', () => {
  const judge = new Judge(EASY_CHALLENGE);
  const turn = EASY_CHALLENGE.phrases[8].turns[0];
  const [first, second] = turn.targetsMs;
  judge.tap(first);
  judge.advance(second + 115);
  judge.tap(second + 45);
  assert.equal(scoreBeats(judge.beats(second + 120)).combo, 2);
  const next = CHALLENGE.phrases[6].turns[0];
  const close = new Judge(CHALLENGE);
  close.tap(next.targetsMs[1] - 92);
  assert.equal(scoreBeats(close.beats(next.targetsMs[1] - 92)).combo, 1);
  close.tap(next.targetsMs[0] + 70);
  assert.equal(scoreBeats(close.beats(next.targetsMs[1] - 80)).combo, 2);
});

test('rewinding a two-turn relay restores the exact prefix and replays without duplicate hits', () => {
  const phrase = CHALLENGE.phrases.find(p => p.turns.length === 2 && p.pattern === 'fill')!;
  const judge = new Judge(CHALLENGE, 75);
  const earlier = targets(CHALLENGE).filter(t => t < phrase.startMs);
  for (const target of earlier) judge.tap(target + 75);
  for (const target of phrase.turns[0].targetsMs) judge.tap(target + 75);
  judge.tap(phrase.turns[1].targetsMs[0] + 75);
  judge.tap(phrase.turns[1].targetsMs[0] + 76);
  judge.advance(phrase.endMs);
  assert.equal(judge.decisions[phrase.index]?.verdict, 'extra');
  judge.rewind(phrase, -90);
  assert.equal(judge.hits, phrase.index);
  assert.equal(judge.decisions[phrase.index], null);
  assert.equal(scoreBeats(judge.beats(phrase.startMs)).combo, earlier.length);
  for (const target of targets(CHALLENGE).slice(earlier.length)) judge.tap(target - 90);
  judge.advance(CHALLENGE.durationMs);
  const result = scoreBeats(judge.beats(CHALLENGE.durationMs));
  assert.equal(judge.hits, 16);
  assert.equal(result.maxCombo, 51);
  assert.equal(result.counts.perfect, 51);
  assert.equal(result.counts.extra, 0);
});

test('rank thresholds, miss penalties and extra taps cannot inflate or negate the score', () => {
  const hits = Array.from({ length: 10 }, (_, i): BeatEvent => ({ atMs: i, verdict: 'hit', errorMs: 0 }));
  const extra: BeatEvent = { atMs: 11, verdict: 'extra', errorMs: null };
  for (const [count, rank] of [[1, 'S'], [3, 'A'], [6, 'B'], [7, 'C']] as const) {
    const score = scoreBeats([...hits, ...Array(count).fill(extra)]);
    assert.equal(score.rating, rank);
    assert.equal(score.total, 10);
  }
  const errors: BeatEvent[] = [0, 1, 2].map(atMs => ({ atMs, verdict: 'miss', errorMs: null }));
  assert.equal(scoreBeats([...errors, extra]).score, 0);
  assert.equal(scoreBeats(errors).counts.miss, 3);
  assert.equal(scoreBeats([]).score, 0);
});

test('personal records are per difficulty and stay available if storage is blocked', () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('unavailable'); } });
  try {
    assert.deepEqual(recordBest('easy', 84000), { score: 84000, improved: true });
    assert.deepEqual(recordBest('easy', 74000), { score: 84000, improved: false });
    assert.deepEqual(recordBest('advanced', 70000), { score: 70000, improved: true });
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('switching songs preserves the previous record and only compares scores for the current song', () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const previous = 'mallow-workshop/best-v2/easy';
  const current = 'mallow-workshop/best-v2/moonlit-paws/easy';
  const saved = new Map([[previous, '100000'], [current, '89000']]);
  const storage = { getItem: (key: string) => saved.get(key), setItem: (key: string, value: string) => saved.set(key, value) };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  try {
    assert.deepEqual(recordBest('easy', 88000), { score: 89000, improved: false });
    assert.deepEqual(recordBest('easy', 95000), { score: 95000, improved: true });
    assert.equal(saved.get(previous), '100000');
    assert.equal(saved.get(current), '95000');
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

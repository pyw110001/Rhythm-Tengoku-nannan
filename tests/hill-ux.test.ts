import assert from 'node:assert/strict';
import test from 'node:test';
import { hillScoreSummary } from '../src/hill-game.ts';
import { HILL_TURNS, HillJudge } from '../src/hill-rhythm.ts';
import { getSceneBest, recordSceneBest } from '../src/score.ts';

function withStorage() {
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
    removeItem: (key: string) => { map.delete(key); },
    clear: () => { map.clear(); },
  };
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  return {
    restore() {
      if (old) Object.defineProperty(globalThis, 'localStorage', old);
      else Reflect.deleteProperty(globalThis, 'localStorage');
    },
  };
}

test('hillScoreSummary computes 0-100000 normalized score, rating, FC, and AP', () => {
  assert.deepEqual(hillScoreSummary(19, 0, 19), {
    score: 100000,
    rating: 'S',
    hits: 19,
    perfect: 19,
    good: 0,
    miss: 0,
    total: 19,
    fc: true,
    ap: true,
  });

  // 18 perfect + 1 good out of 19 -> round(100000 * 1870 / 1900) = 98421 (S, FC, not AP)
  assert.deepEqual(hillScoreSummary(18, 1, 19), {
    score: 98421,
    rating: 'S',
    hits: 19,
    perfect: 18,
    good: 1,
    miss: 0,
    total: 19,
    fc: true,
    ap: false,
  });

  // 17 perfect + 0 good out of 19 -> round(100000 * 1700 / 1900) = 89474 (A, not FC)
  assert.deepEqual(hillScoreSummary(17, 0, 19), {
    score: 89474,
    rating: 'A',
    hits: 17,
    perfect: 17,
    good: 0,
    miss: 2,
    total: 19,
    fc: false,
    ap: false,
  });

  // All good -> 70000 (B, FC)
  assert.deepEqual(hillScoreSummary(0, 19, 19), {
    score: 70000,
    rating: 'B',
    hits: 19,
    perfect: 0,
    good: 19,
    miss: 0,
    total: 19,
    fc: true,
    ap: false,
  });

  // Below B -> C
  assert.deepEqual(hillScoreSummary(10, 4, 25), {
    score: 51200,
    rating: 'C',
    hits: 14,
    perfect: 10,
    good: 4,
    miss: 11,
    total: 25,
    fc: false,
    ap: false,
  });
});

test('hillScoreSummary handles zero total and out-of-range values safely', () => {
  assert.deepEqual(hillScoreSummary(0, 0, 0), {
    score: 0,
    rating: 'C',
    hits: 0,
    perfect: 0,
    good: 0,
    miss: 0,
    total: 0,
    fc: false,
    ap: false,
  });

  assert.deepEqual(hillScoreSummary(Number.NaN, -5, 10), {
    score: 0,
    rating: 'C',
    hits: 0,
    perfect: 0,
    good: 0,
    miss: 10,
    total: 10,
    fc: false,
    ap: false,
  });

  // Overflowing good is clamped to remaining total - perfect.
  assert.deepEqual(hillScoreSummary(12, 20, 19), {
    score: Math.round(100000 * (12 * 100 + 7 * 70) / 1900),
    rating: 'A',
    hits: 19,
    perfect: 12,
    good: 7,
    miss: 0,
    total: 19,
    fc: true,
    ap: false,
  });
});

test('hillScoreSummary integrates with recordSceneBest for easy and advanced hill runs', () => {
  const env = withStorage();
  try {
    const first = hillScoreSummary(15, 4, 19);
    const saved = recordSceneBest('hill', 'easy', first.score, first.fc, first.ap);
    assert.equal(saved.improved, true);
    assert.deepEqual(saved.best, { score: 93684, rating: 'A', fc: true, ap: false });

    const perfectRun = hillScoreSummary(25, 0, 25);
    const advSaved = recordSceneBest('hill', 'advanced', perfectRun.score, perfectRun.fc, perfectRun.ap);
    assert.equal(advSaved.improved, true);
    assert.deepEqual(getSceneBest('hill', 'advanced'), { score: 100000, rating: 'S', fc: true, ap: true });
  } finally {
    env.restore();
  }
});

test('key-mode simulated wind sustain settles pinwheel holds on full hold and fails on early release', () => {
  const probe = new HillJudge(0, HILL_TURNS.length, true);
  const holdNote = probe.notes.find(n => n.endMs > n.atMs)!;
  const holdTurn = HILL_TURNS.findIndex(t => t.targetMs === holdNote.atMs);
  assert.ok(holdTurn >= 0);

  const holdJudge = new HillJudge(holdTurn, HILL_TURNS.length, true);
  // Press at note onset: enters pending sustain.
  const press = holdJudge.blow(holdNote.atMs);
  assert.equal(press?.verdict, 'perfect');
  assert.ok(holdJudge.sustain.pending);

  // Holding until endMs (simulated lastWindMs === ms) completes the hold.
  assert.equal(holdJudge.advance(holdNote.atMs + 200, holdNote.atMs + 200), null);
  const completed = holdJudge.advance(holdNote.endMs, holdNote.endMs);
  assert.equal(completed?.verdict, 'perfect');
  assert.equal(holdJudge.sustain.pending, null);

  // Releasing early freezes lastWindMs before endMs, causing advance() to mark miss.
  const dropJudge = new HillJudge(holdTurn, HILL_TURNS.length, true);
  assert.equal(dropJudge.blow(holdNote.atMs)?.verdict, 'perfect');
  const releaseAt = holdNote.atMs + 150;
  const dropped = dropJudge.advance(releaseAt + 140, releaseAt);
  assert.equal(dropped?.verdict, 'miss');
});

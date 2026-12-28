import assert from 'node:assert/strict';
import test from 'node:test';
import { CHALLENGE, EASY_CHALLENGE, Judge, PRACTICE_ADVANCED, PRACTICE_BAR, PRACTICE_FILL,
  PRACTICE_PAIR, PRACTICE_STOP, workshopGestures } from '../src/rhythm.ts';
import { HILL_TURNS, HillJudge, hillTurnAt } from '../src/hill-rhythm.ts';
import { SPORTS, SportJudge, SPORT_GOOD_MS } from '../src/sports-rhythm.ts';
import { courseFor, review } from '../src/practice.ts';
import { scoreBeats } from '../src/score.ts';
import { sportMotion } from '../src/sports-motion.ts';
import { sportsMove } from '../src/sports-moves.ts';

const names = ['aerobics', 'ski', 'surf', 'hill'] as const;
const sizes = { aerobics: 44, ski: 47, surf: 48, hill: 25 };

for (const name of names) {
  const course = courseFor(name, true);
  const { challenge, parts } = course;
  test(name + ' advanced keeps all original attacks and gives every hold room to release', () => {
    const easy = courseFor(name).challenge;
    assert.ok(easy.notes.every(n => n.atMs === n.endMs));
    assert.ok(easy.targets.every(at => challenge.targets.includes(at)));
    assert.equal(challenge.targets.length, sizes[name]);
    assert.deepEqual(parts.flatMap(p => p.notes), challenge.notes);
    assert.ok(challenge.notes.some(n => n.run >= (name === 'hill' ? 2 : 3)));
    assert.ok(challenge.notes.filter(n => n.endMs > n.atMs).length >= 6);
    for (const p of parts) {
      for (const [i, n] of p.notes.entries()) {
        const gap = n.atMs - (p.notes[i - 1]?.endMs ?? p.startMs);
        assert.ok(gap >= (name === 'hill' ? 740 : 350));
        assert.ok(n.endMs === n.atMs || n.endMs - n.atMs >= 480);
        assert.ok(n.endMs + 180 < p.endMs);
        if (name === 'hill') {
          const turn = hillTurnAt(n.atMs);
          assert.ok(turn.beats.includes(n.atMs));
          assert.ok(turn.beats.includes(n.endMs));
          assert.ok(n.endMs - n.atMs < 900);
          assert.ok(n.endMs <= turn.endMs - 700);
        }
      }
    }
  });

  if (name === 'hill') continue;

  test(name + ' every challenge and drill can be played perfectly without scoring holds twice', () => {
    for (const section of [challenge, course.practice, ...parts]) {
      const judge = new SportJudge(section);
      for (const [i, n] of section.notes.entries()) {
        judge.advance(n.atMs);
        const hit = judge.tap(n.atMs);
        assert.equal(hit.verdict, 'perfect');
        if (n.endMs > n.atMs) {
          assert.equal(judge.advance(n.endMs - 1), null);
          assert.equal(judge.results[i], null);
          const result = i % 2 ? judge.advance(n.endMs) : judge.release(n.endMs + 10);
          assert.equal(result?.verdict, 'perfect');
          assert.equal(result?.timeMs, n.endMs);
        }
        assert.equal(judge.release(n.endMs + 30), null);
        assert.equal(judge.results[i]?.verdict, 'perfect');
      }
      assert.equal(judge.advance(section.endMs), null);
      const report = review(course, section, judge.results, judge.extras);
      assert.equal(report.perfect, section.notes.length);
      assert.equal(report.weakest.accuracy, 1);
    }
  });

  test(name + ' holds fail on early release, ignore repeats, and replay after a seek', () => {
    const judge = new SportJudge(challenge);
    const i = challenge.notes.findIndex(n => n.endMs > n.atMs);
    const n = challenge.notes[i];
    judge.advance(n.atMs - 1);
    const previous = judge.results.slice(0, i);
    judge.tap(n.atMs);
    assert.equal(judge.release(n.atMs + 50)?.verdict, 'miss');
    assert.equal(judge.tap(n.atMs + 60).verdict, 'extra');
    assert.equal(judge.advance(n.endMs), null);
    assert.equal(judge.results[i]?.verdict, 'miss');
    judge.rewind(n.atMs);
    assert.equal(judge.sustain.last, null);
    assert.deepEqual(judge.results.slice(0, i), previous);
    judge.tap(n.atMs);
    judge.rewind(n.atMs);
    assert.equal(judge.release(n.endMs), null);
    assert.equal(judge.tap(n.atMs + SPORT_GOOD_MS).verdict, 'good');
    assert.equal(judge.release(n.endMs)?.verdict, 'good');
    assert.deepEqual(judge.extras, []);
  });

  test(name + ' inserted sub-beats retain their absolute pose in a drill', () => {
    for (const p of parts) {
      for (const [i, atMs] of p.targets.entries()) {
        const state = (partial: boolean) => {
          const section = partial ? p : challenge;
          const index = partial ? i : i + p.firstNote;
          return sportMotion(name, { ms: atMs + 150, reduced: false, mode: 'play', fromMs: section.startMs,
            event: { timeMs: atMs, deltaMs: 0, index, verdict: 'perfect' }, targets: section.targets, firstNote: section.firstNote });
        };
        assert.deepEqual(sportsMove(name, state(true)), sportsMove(name, state(false)));
      }
    }
    assert.equal(challenge.targets.at(-1), SPORTS[name].targets.at(-1));
  });
}

test('advanced breaths keep two distinct onsets per relay, one star per success and the original turn index', () => {
  const course = courseFor('hill', true);
  for (const p of [course.challenge, course.practice, ...course.parts]) {
    const judge = new HillJudge(p.first, p.until, true);
    for (const [i, n] of p.notes.entries()) {
      assert.equal(judge.advance(n.atMs - 1), null);
      const event = judge.blow(n.atMs);
      assert.equal(event?.index, hillTurnAt(n.atMs).index);
      assert.equal(judge.blow(n.atMs + 90), null);
      if (n.endMs > n.atMs) {
        assert.equal(judge.results[i + p.firstNote], null);
        assert.equal(judge.advance(n.endMs, n.endMs - 45), null);
        assert.equal(judge.advance(n.endMs + 22, n.endMs)?.verdict, 'perfect');
      }
    }
    assert.equal(judge.advance(p.endMs), null);
    const results = judge.results.slice(p.firstNote, p.firstNote + p.targets.length);
    assert.equal(review(course, p, results).perfect, p.targets.length);
    assert.equal(judge.results.filter(Boolean).length, p.targets.length);
  }
});

test('sustained wind cannot manufacture a second attack or borrow time from release debounce', () => {
  const judge = new HillJudge(0, HILL_TURNS.length, true);
  const pair = judge.notes.find(n => n.run === 2)!;
  const held = judge.notes.find(n => n.endMs > n.atMs)!;
  judge.blow(pair.atMs);
  judge.advance(held.atMs);
  assert.equal(judge.results[1]?.verdict, 'perfect');
  assert.equal(judge.results[2]?.verdict, 'miss');
  judge.blow(held.atMs);
  assert.equal(judge.advance(held.endMs - 1, held.endMs - 150)?.verdict, 'miss');
  assert.equal(judge.advance(held.endMs + 40), null);
  judge.rewind(2);
  assert.equal(judge.results[2]?.verdict, 'miss');
  assert.equal(judge.results[3], null);
  judge.blow(held.atMs);
  judge.rewind(2);
  assert.equal(judge.sustain.pending, null);
  assert.equal(judge.blow(held.atMs)?.verdict, 'perfect');
  assert.equal(judge.advance(held.endMs)?.verdict, 'perfect');
});

test('workshop preserves all 51 replies with holds, triple strokes, calibration and phrase scoring', () => {
  assert.ok(workshopGestures(EASY_CHALLENGE, false).every(n => n.endMs === n.atMs));
  for (const offset of [-180, 0, 180]) {
    const judge = new Judge(CHALLENGE, offset, true);
    assert.equal(judge.notes.filter(n => n.endMs > n.atMs).length, 10);
    assert.ok(judge.notes.some(n => n.run === 3));
    for (const [i, n] of judge.notes.entries()) {
      const press = n.atMs + offset;
      judge.advance(press);
      const hit = judge.tap(press);
      assert.equal(hit?.verdict, 'hit');
      if (n.endMs > n.atMs) {
        judge.advance(n.endMs + offset - 1);
        assert.equal(judge.beats(n.endMs + offset - 1).length, i);
        if (i % 2) judge.release(n.endMs + offset);
        else judge.advance(n.endMs + offset + 4);
      }
      assert.equal(judge.beats(n.endMs + offset + 5).length, i + 1);
    }
    judge.advance(CHALLENGE.durationMs);
    assert.equal(judge.hits, 16);
    const { score, total, maxCombo } = scoreBeats(judge.beats(CHALLENGE.durationMs));
    assert.deepEqual([score, total, maxCombo], [100000, 51, 51]);
  }
});

test('an early workshop release breaks the whole phrase and cannot be fixed by mashing', () => {
  const judge = new Judge(CHALLENGE, 0, true);
  const phrase = CHALLENGE.phrases[1];
  const [a, b] = phrase.turns[0].targetsMs;
  judge.tap(a);
  judge.tap(b);
  judge.release(b + 50);
  assert.equal(judge.replyNote(phrase.turns[0], 1, b + 60), 'miss');
  assert.equal(judge.tap(b + 70)?.verdict, 'extra');
  judge.advance(phrase.endMs);
  assert.deepEqual(judge.decisions[1]?.replies[0].missedIndices, [1]);
  judge.rewind(phrase, 0);
  assert.equal(judge.sustain.last, null);
  judge.tap(a);
  judge.tap(b);
  judge.advance(phrase.endMs);
  assert.equal(judge.decisions[1]?.verdict, 'hit');
});

test('workshop advanced practice and review replay the original holds at local time', () => {
  const full = workshopGestures(CHALLENGE, true);
  for (const chart of [PRACTICE_ADVANCED, PRACTICE_PAIR, PRACTICE_BAR, PRACTICE_FILL, PRACTICE_STOP]) {
    const local = workshopGestures(chart, true);
    for (const n of local) {
      const original = full.find(ref => ref.atMs === n.atMs + chart.sourceStartMs)!;
      assert.ok(original);
      assert.ok(Math.abs((original.endMs - original.atMs) - (n.endMs - n.atMs)) < .00001);
    }
  }
});

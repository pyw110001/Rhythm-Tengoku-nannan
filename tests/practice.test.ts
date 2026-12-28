import test from 'node:test';
import assert from 'node:assert/strict';
import { courseFor, review, unitAt } from '../src/practice.ts';
import { HILL_DURATION_MS, HILL_TURNS, HillJudge } from '../src/hill-rhythm.ts';
import { SPORTS, SportJudge } from '../src/sports-rhythm.ts';
import { sportMotion } from '../src/sports-motion.ts';

for (const name of ['hill', 'aerobics', 'ski', 'surf'] as const) {
  const course = courseFor(name);
  const { challenge, practice, parts } = course;
  const targets = name === 'hill' ? HILL_TURNS.map(t => t.targetMs) : SPORTS[name].targets;
  test(name + ' practice opens on eight bars and the drills cover the original recording exactly once', () => {
    assert.equal(practice.startMs, 0);
    const bars = name === 'hill' ? HILL_TURNS.flatMap(t => t.beats).filter((_, i) => !(i % 4))
      : SPORTS[name].bars;
    assert.equal(practice.endMs, bars[8] - 32);
    assert.deepEqual(practice.targets, targets.filter(t => t < bars[8]));
    assert.equal(challenge.endMs, name === 'hill' ? HILL_DURATION_MS : SPORTS[name].durationMs);
    assert.deepEqual(challenge.targets, targets);
    assert.deepEqual(parts.flatMap(p => p.targets), targets);
    assert.deepEqual(parts.slice(0, 2).flatMap(p => p.targets), practice.targets);
    for (const [i, part] of parts.entries()) {
      assert.equal(part.selection, i);
      assert.ok(part.targets.length);
      assert.equal(part.firstNote, targets.indexOf(part.targets[0]));
      assert.equal(part.startMs, i ? course.starts[part.first] : 0);
      assert.equal(unitAt(course, part, part.startMs - 3000), part.first);
      assert.equal(unitAt(course, part, part.endMs + 500), part.until - 1);
      for (let j = part.first; j < part.until; j++) {
        assert.equal(unitAt(course, part, course.starts[j]), j);
        assert.equal(unitAt(course, part, course.starts[j] - 1), Math.max(part.first, j - 1));
      }
      assert.ok(part.targets.at(-1)! + 360 < part.endMs);
    }
  });

  test(name + ' review ignores unplayed sections and averages only matched input times', () => {
    const pass = { verdict: 'perfect', deltaMs: -10 } as const;
    for (const part of parts) {
      const result = review(course, part, part.targets.map(() => pass));
      assert.deepEqual(result.parts.filter(p => p.played).map(p => p.part), [part]);
      assert.equal(result.hits, part.targets.length);
      assert.equal(result.weakest.part, part);
    }
    const partial = review(course, practice, practice.targets.map((_, i) => i === 0 ? pass :
      i === 1 ? { verdict: 'good', deltaMs: 110 } : { verdict: 'miss', deltaMs: 0 }));
    assert.equal(partial.mean, 50);
    assert.equal(partial.windowMs, name === 'hill' ? 220 : 160);
    assert.equal(partial.bins.reduce((a, b) => a + b), 2);
    const edges = review(course, practice, practice.targets.map((_, i) =>
      i < 2 ? { verdict: 'good', deltaMs: (i ? 1 : -1) * partial.windowMs } : null));
    assert.equal(edges.bins[0], 1);
    assert.equal(edges.bins.at(-1), 1);
    assert.equal(edges.mean, 0);
    assert.equal(partial.perfect, 1);
    assert.equal(partial.weakest.part, parts[1]);
    assert.equal(review(course, practice, practice.targets.map(() => null)).mean, null);
    const last = parts.at(-1)!;
    const notes = challenge.targets.map((_, i) => i === last.firstNote ? null : pass);
    assert.equal(review(course, challenge, notes).weakest.part, last);
    assert.equal(review(course, challenge, targets.map(() => pass), [{ index: last.firstNote }]).weakest.part, last);
  });
}

test('a hill drill preserves the flower index, closes only its own misses and leaves long relays intact', () => {
  const { parts } = courseFor('hill');
  for (const part of parts) {
    const judge = new HillJudge(part.first, part.until);
    for (const turn of HILL_TURNS) {
      const event = judge.blow(turn.targetMs);
      if (turn.index < part.first || turn.index >= part.until) {
        assert.equal(event, null);
      } else {
        assert.equal(event?.index, turn.index);
        assert.equal(event?.verdict, 'perfect');
        assert.equal(judge.blow(turn.targetMs + 10), null);
        assert.ok(turn.beats.at(-1)! < part.endMs);
      }
    }
    judge.rewind(part.first + 1);
    judge.advance(HILL_DURATION_MS);
    assert.equal(judge.results[part.first]?.verdict, 'perfect');
    assert.equal(judge.results.filter(Boolean).length, part.targets.length);
    assert.equal(judge.results.filter(t => t?.verdict === 'miss').length, part.targets.length - 1);
  }
});

test('sports drills retain absolute beat positions, local judgement indices and no cues for adjacent bars', () => {
  for (const sport of ['aerobics', 'ski', 'surf'] as const) {
    for (const part of courseFor(sport).parts) {
      const { targets, startMs, endMs } = part;
      const judge = new SportJudge(part);
      assert.equal(judge.advance(startMs), null);
      const motion = (ms: number) => sportMotion(sport, { ms, mode: 'play', fromMs: startMs,
        reduced: false, event: null, targets });
      for (const [i, t] of targets.entries()) {
        const m = motion(t);
        assert.equal(m.beat, SPORTS[sport].beats.indexOf(t));
        assert.equal(m.index, i);
        assert.equal(m.due, 0);
        assert.equal(judge.tap(t).verdict, 'perfect');
      }
      assert.equal(motion(endMs).index, -1);
      assert.equal(judge.advance(endMs), null);
      const resume = SPORTS[sport].bars[part.first + 1];
      judge.rewind(resume);
      assert.equal(judge.results.filter(Boolean).length, targets.filter(t => t < resume).length);
      for (const t of targets.filter(t => t >= resume)) assert.equal(judge.tap(t).verdict, 'perfect');
      assert.equal(judge.results.length, targets.length);
    }
  }
});

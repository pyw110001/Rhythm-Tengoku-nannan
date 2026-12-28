import test from 'node:test';
import assert from 'node:assert/strict';
import { Sustain, note } from '../src/gestures.ts';
import { SceneGuide, type SceneSignals } from '../src/scene-signals.ts';
import { BEAT_MS, CHALLENGE, HIT_WINDOW_MS, MISS_GRACE_MS, workshopGestures } from '../src/rhythm.ts';
import { HILL_BEAT_MS, HILL_GOOD_MS, HILL_MISS_GRACE_MS, HillJudge, hillGestures } from '../src/hill-rhythm.ts';
import { courseFor } from '../src/practice.ts';
import { sportGestures, SPORTS, SPORT_GOOD_MS, type Sport, type SportEvent } from '../src/sports-rhythm.ts';
import { skiRide, sportMotion, surfRide } from '../src/sports-motion.ts';
import { sportsMove, spriteBox } from '../src/sports-moves.ts';
import { windLamp } from '../src/lamp-signals.ts';
import type { Frame } from '../src/stage.ts';

const sports = ['ski', 'surf', 'aerobics'] as const;
const scenes = [
  { name: 'workshop', beat: BEAT_MS, deadline: HIT_WINDOW_MS + MISS_GRACE_MS, notes: workshopGestures(CHALLENGE, true) },
  { name: 'hill', beat: HILL_BEAT_MS, deadline: HILL_GOOD_MS + HILL_MISS_GRACE_MS, notes: hillGestures(true) },
  ...sports.map(name => ({ name, beat: SPORTS[name].beatMs, deadline: SPORT_GOOD_MS, notes: sportGestures(name, true) })),
];

for (const { name, notes, deadline, beat } of scenes) {
  const guide = new SceneGuide(notes, 0, beat, deadline);
  test(name + ' uses the right prop for each attack and keeps fast taps independent', () => {
    for (const offset of name === 'hill' ? [0] : [-180, 0, 180]) {
      const input = new Sustain<unknown>();
      for (const [i, n] of notes.entries()) {
        const now = n.atMs + offset;
        const start = guide.sample(now, input, offset);
        const isTap = n.atMs === n.endMs;
        assert.equal(start.taps.some(t => t.index === i), isTap);
        assert.equal(start.prop?.atMs === n.atMs, !isTap);
        if (isTap) {
          input.accept(n, {}, n.atMs);
          assert.ok(guide.sample(now, input, offset).taps.every(t => t.index > i));
          continue;
        }
        assert.equal(start.prop?.state, 'approach');
        input.accept(n, {}, n.atMs);
        for (const u of [0, .33, .55, .99]) {
          const { prop } = guide.sample(now + u * (n.endMs - n.atMs), input, offset);
          assert.equal(prop?.state, 'hold', name + ' interrupted at ' + n.atMs);
          assert.equal(prop.atMs, n.atMs);
          assert.equal(prop.approach, 1, 'accepted notes must be in contact');
          assert.ok(Math.abs(prop.progress - u) < .00001);
        }
        input.settle(n.endMs + 13);
        const landing = guide.sample(n.endMs + offset + 13, input, offset).prop;
        assert.equal(landing?.state, 'success');
        assert.equal(landing.progress, 1);
        assert.equal(landing.age, 13);
      }
    }
  });

  test(name + ' distinguishes late starts, missed attacks, early releases and practice seeks', () => {
    for (const n of notes.filter(n => n.endMs > n.atMs)) {
      const input = new Sustain<number>();
      assert.equal(guide.sample(n.atMs - 445, input).prop?.state, 'approach');
      assert.equal(guide.sample(n.atMs + deadline - 1, input).prop?.state, 'approach');
      assert.equal(guide.sample(n.atMs + deadline + 1, input).prop?.state, 'miss');
      const start = n.atMs + 85;
      input.accept(n, 1, start);
      const release = start + (n.endMs - start) * .5;
      input.settle(release, true);
      const crash = guide.sample(release + 82, input).prop!;
      assert.equal(crash.state, 'drop');
      assert.ok(Math.abs(crash.progress - .5) < 1e-8);
      assert.ok(Math.abs(crash.elapsed - (release + 82 - start)) < 1e-8);
      assert.equal(crash.age, 82);
      input.reset();
      const resumed = new SceneGuide(notes, n.endMs, beat, deadline);
      assert.notEqual(resumed.sample(n.atMs + deadline + 1, input).prop?.atMs, n.atMs);
      assert.equal(guide.sample(n.atMs, input).prop?.state, 'approach');
    }
  });
}

function sportFrame(sport: Sport, signals: SceneSignals, ms: number, event: SportEvent | null = null, reduced = false) {
  return sportMotion(sport, { ms, event, fromMs: 0, reduced, signals, mode: 'play',
    targets: sportGestures(sport, true).map(n => n.atMs) });
}

test('a missed follow-up tap replaces the preceding celebration', () => {
  const notes = [note(1000, 1500), note(1750)];
  const guide = new SceneGuide(notes, 0, 750, 250);
  const input = new Sustain<number>();
  input.accept(notes[0], 0, 1000);
  input.settle(1500);
  assert.equal(guide.sample(1760, input).prop?.state, 'success');
  assert.equal(guide.sample(2001, input).prop, undefined);
});

test('the second ski ramp cannot steal airtime or teleport back after an early release', () => {
  const { notes } = courseFor('ski', true).challenge;
  const i = notes.findIndex((n, i) => n.endMs > n.atMs && notes[i + 1].endMs > notes[i + 1].atMs);
  const n = notes[i];
  const guide = new SceneGuide(notes, 0, SPORTS.ski.beatMs, SPORT_GOOD_MS);
  const input = new Sustain<number>();
  const sample = (ms: number) => sportsMove('ski', sportFrame('ski', guide.sample(ms, input), ms));
  assert.equal(sample(n.atMs - 245).drawing, 'tuck');
  input.accept(n, 1, n.atMs);
  const middle = (n.endMs + n.atMs) / 2;
  const peak = sample(middle);
  assert.equal(peak.drawing, 'ollie');
  assert.equal(peak.air, 1);
  assert.ok(peak.dy < -125);
  assert.equal(sample(n.endMs - 1).drawing, 'ollie');
  input.settle(middle, true);
  assert.deepEqual(sample(middle), peak);
  assert.ok(sample(middle + 150).air < peak.air);
  assert.equal(sample(middle + 270).drawing, 'powder');
  assert.equal(sample(middle + 270).air, 0);
  assert.equal(guide.sample(notes[i + 1].atMs - 450, input).prop?.atMs, notes[i + 1].atMs);
  input.reset();
  assert.equal(sample(n.atMs + SPORT_GOOD_MS + 24).drawing, 'powder');
  assert.equal(sample(n.atMs + SPORT_GOOD_MS + 24).air, 0);
});

for (const sport of sports) {
  test(sport + ' holds have their own movement, landing and stumble without a second tap action', () => {
    const { notes } = courseFor(sport, true).challenge;
    const index = notes.findIndex(n => n.endMs > n.atMs);
    const n = notes[index];
    const guide = new SceneGuide(notes, 0, SPORTS[sport].beatMs, SPORT_GOOD_MS);
    const input = new Sustain<number>();
    const event: SportEvent = { index, verdict: 'perfect', timeMs: n.endMs, deltaMs: 0 };
    const sample = (ms: number, reduced = false) => sportFrame(sport, guide.sample(ms, input), ms, event, reduced);
    input.accept(n, 1, n.atMs);
    const middle = (n.atMs + n.endMs) / 2;
    assert.equal(sportsMove(sport, sample(middle)).drawing,
      { aerobics: 'stretch', ski: 'ollie', surf: 'hug' }[sport]);
    const limited = sportsMove(sport, sample(middle, true));
    assert.equal(limited.air, 0);
    assert.equal(Math.abs(limited.angle), 0);
    if (sport === 'surf') assert.equal(surfRide(sample(middle)).jump, 0);
    input.settle(n.endMs);
    assert.equal(sportsMove(sport, sample(n.endMs + 93)).drawing,
      { aerobics: 'reach', ski: 'brake', surf: 'rail' }[sport]);
    assert.equal(sample(n.endMs + 770).hit, false);
    input.reset();
    input.accept(n, 1, n.atMs);
    input.settle(middle, true);
    assert.equal(sportsMove(sport, sample(middle + 350)).drawing,
      { aerobics: 'flop', ski: 'powder', surf: 'soaked' }[sport]);
  });
}

test('the cat and both skis stay inside the camera at every jump and on the way down', () => {
  const { notes, targets } = courseFor('ski', true).challenge;
  const guide = new SceneGuide(notes, 0, SPORTS.ski.beatMs, SPORT_GOOD_MS);
  const input = new Sustain<number>();
  const check = (ms: number) => {
    const m = sportMotion('ski', { ms, targets, event: null, mode: 'play', reduced: false,
      fromMs: 0, signals: guide.sample(ms, input) });
    const move = sportsMove('ski', m);
    const ride = skiRide(m, move.air);
    const box = spriteBox('ski', move.drawing, ride.width, m.pose);
    const a = ride.angle + move.angle;
    for (const dx of [box.x, box.x + box.width]) {
      for (const dy of [box.y, box.y + box.height]) {
        const x = ride.x + move.dx + dx * Math.cos(a) - dy * Math.sin(a);
        const y = ride.y + move.dy + dx * Math.sin(a) + dy * Math.cos(a);
        assert.ok(x > 0 && x < 960 && y > 0 && y < 540,
          'cropped ' + move.drawing + ' at ' + ms + ' (' + x + ', ' + y + ')');
      }
    }
  };
  for (const n of notes.filter(n => n.endMs > n.atMs)) {
    for (const delay of [-160, 0, 160]) {
      const start = n.atMs + delay;
      for (const portion of [1, .48, .66, .86, .02]) {
        input.reset();
        input.accept(n, 0, start);
        const end = start + (n.endMs - start) * portion;
        for (let t = start; t < end; t += 9) check(t);
        input.settle(end, true);
        for (let t = end; t <= end + 413; t += 9) check(t);
      }
    }
  }
});

test('the key winds under the paw and lights or dims the lamp at settlement', () => {
  const hold = note(1000, 1510);
  const guide = new SceneGuide([hold], 0, BEAT_MS, HIT_WINDOW_MS + MISS_GRACE_MS);
  const input = new Sustain<number>();
  const render = (t: number) => {
    const frame = { lamp: .23, press: 0, reducedMotion: false } as Frame;
    windLamp(frame, guide.sample(t, input).prop!);
    return frame;
  };
  input.accept(hold, 1, hold.atMs);
  assert.equal(render(1230).move?.contact, true);
  assert.ok(render(1440).lamp > render(1090).lamp);
  input.settle(1510);
  assert.equal(render(1540).lamp, 1);
  assert.equal(render(1540).move?.contact, false);
  const nextCall = { lamp: .18, press: 1, move: null } as Frame;
  windLamp(nextCall, guide.sample(1690, input).prop!);
  assert.ok(nextCall.lamp > .95);
  assert.equal(nextCall.move, null);
  input.reset();
  assert.ok(render(1310).lamp < .1);
  assert.equal(render(1310).move?.sheet, 'faces');
});

test('the pinwheel follows actual wind, including the analyser dropout allowance', () => {
  const judge = new HillJudge(0, undefined, true);
  const notes = hillGestures(true);
  const guide = new SceneGuide(notes, 0, HILL_BEAT_MS, HILL_GOOD_MS + HILL_MISS_GRACE_MS);
  const n = notes.find(n => n.endMs > n.atMs)!;
  const at = n.atMs;
  judge.advance(at - 1);
  judge.blow(at);
  judge.advance(at + 226, at + 130);
  assert.equal(guide.sample(at + 226, judge.sustain).prop?.state, 'hold');
  judge.advance(at + 302, at + 130);
  assert.equal(guide.sample(at + 302, judge.sustain).prop?.state, 'drop');
});

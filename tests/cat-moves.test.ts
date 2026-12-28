import test from 'node:test';
import assert from 'node:assert/strict';
import { CHALLENGE, PRACTICE_BAR, PRACTICE_FILL, PRACTICE_STOP, type BeatEvent } from '../src/rhythm.ts';
import { workshopMove, workshopStyle, tapStyles } from '../src/workshop-moves.ts';
import { reactionAt, resting } from '../src/hill-motion.ts';
import { hillMove, hillDrawings } from '../src/hill-moves.ts';
import { HILL_TURNS } from '../src/hill-rhythm.ts';
import { SPORTS, SPORT_GOOD_MS, type Sport, type SportEvent } from '../src/sports-rhythm.ts';
import { skiRide, sportMotion, surfRide } from '../src/sports-motion.ts';
import { sportsMove, spriteBox, cells } from '../src/sports-moves.ts';
import { courseFor } from '../src/practice.ts';

test('the workshop uses every style, preserves drill choreography and never presses a switch on anticipation', () => {
  const turns = CHALLENGE.phrases.flatMap(p => p.turns);
  const styles = new Set(turns.map(t => workshopStyle(t.startMs)));
  assert.equal(styles.size, tapStyles.length);
  const drawings = new Set<string>();
  for (const turn of turns) {
    const t = turn.targetsMs[0];
    assert.ok(!workshopMove(turn, 0, t - 1, 0, undefined, 0, false)?.contact);
    assert.equal(workshopMove(turn, 0, t, 1, undefined, 0, true), null);
    if (!workshopStyle(turn.startMs)) continue;
    for (const [dt, press] of [[-240, 0], [0, 1]]) {
      const pose = workshopMove(turn, 0, turn.callMs[0] + dt, press, undefined, 0, false)!;
      assert.equal(pose.contact, !!press);
      drawings.add([pose.sheet, pose.row, pose.column].join());
    }
    for (const verdict of ['hit', 'miss', 'extra'] as const) {
      const event: BeatEvent = { atMs: t, errorMs: verdict === 'hit' ? 0 : null, verdict };
      if (verdict === 'hit') {
        const pose = workshopMove(turn, 0, t, 1, event, 0, false)!;
        assert.equal(pose.contact, true);
        drawings.add([pose.sheet, pose.row, pose.column].join());
      }
      const face = workshopMove(turn, 0, t + 450, 0, event, 0, false)!;
      assert.equal(face.sheet, 'faces');
      assert.equal(face.contact, false);
      drawings.add([face.sheet, face.row, face.column].join());
    }
  }
  assert.equal(drawings.size, 18);
  for (const chart of [PRACTICE_BAR, PRACTICE_FILL, PRACTICE_STOP]) {
    for (const turn of chart.phrases.flatMap(p => p.turns)) {
      const song = turns.find(t => t.startMs === turn.startMs + chart.sourceStartMs)!;
      assert.deepEqual(workshopMove(turn, chart.sourceStartMs, turn.callMs[0], 1, undefined, 0, false),
        workshopMove(song, 0, song.callMs[0], 1, undefined, 0, false));
    }
  }
});

test('the hill keeps the flower handoff, breath, follow-through and missed puff distinct', () => {
  const seen = new Set<string>();
  for (const { index, startMs, targetMs, handoffMs, endMs } of HILL_TURNS) {
    for (const missed of [false, true]) {
      const event = targetMs + (missed ? 360 : 0);
      for (let ms = startMs; ms < endMs; ms += 40) {
        const demo = ms - startMs;
        const reaction = ms < event ? resting : reactionAt(ms - event, endMs - event, missed);
        const pose = hillMove(index, demo, demo < 670, ms > handoffMs, reaction, false, ms / 1000);
        seen.add(pose);
        if (pose === 'sneeze') assert.equal(reaction.face, 'miss');
        if (['wink', 'laugh', 'watch', 'wave'].includes(pose)) assert.equal(reaction.face, 'happy');
        if (pose === 'blow') assert.ok(demo < 670 || reaction.puffing);
        assert.equal(hillMove(index, demo, demo < 670, ms > handoffMs, reaction, true, ms / 1000), 'original');
      }
    }
  }
  assert.deepEqual(seen, new Set(['original', ...Object.keys(hillDrawings)]));
});

function motion(sport: Sport, ms: number, event: SportEvent | null, reduced = false) {
  return sportMotion(sport, { ms, mode: 'play', fromMs: 0, reduced, event });
}

test('each sports drawing appears on the chart and the full rotated bounds stay in frame at early and late hits', () => {
  const seen = new Set<string>();
  for (const sport of ['aerobics', 'ski', 'surf'] as const) {
    const { targets, durationMs } = SPORTS[sport];
    for (const [index, target] of targets.entries()) {
      for (const deltaMs of [-SPORT_GOOD_MS, 0, SPORT_GOOD_MS, null]) {
        const timeMs = target + (deltaMs ?? SPORT_GOOD_MS);
        const event: SportEvent = { index, timeMs, deltaMs: deltaMs ?? 0,
          verdict: deltaMs === null ? 'miss' : deltaMs ? 'good' : 'perfect' };
        for (let ms = index ? timeMs : 0; ms < (targets[index + 1] ?? durationMs); ms += 23) {
          const m = motion(sport, ms, ms < timeMs ? null : event);
          const action = sportsMove(sport, m);
          if (action.air) assert.ok(m.hit && m.age > 0);
          const { drawing, angle, dx, dy } = action;
          if (drawing !== 'original') seen.add(drawing);
          const ride = sport === 'surf' ? surfRide(m) : sport === 'ski' ? skiRide(m)
            : { x: 432, y: 489, angle: 0, width: 442 };
          const b = spriteBox(sport, drawing, ride.width, m.pose);
          const a = ride.angle + angle;
          for (const u of [b.x, b.x + b.width]) {
            for (const v of [b.y, b.y + b.height]) {
              const x = ride.x + dx + u * Math.cos(a) - v * Math.sin(a);
              const y = ride.y + dy + u * Math.sin(a) + v * Math.cos(a);
              assert.ok(x >= 0 && x <= 960 && y >= 0 && y <= 540, sport + ' ' + drawing + ' pose ' + m.pose + ' at ' + ms + ' (' + x + ', ' + y + ')');
            }
          }
        }
      }
    }
  }
  assert.deepEqual(seen, new Set(Object.keys(cells)));
});

test('sports rehearsal seeks preserve the same motion, wait for hits and respect reduced motion', () => {
  for (const sport of ['aerobics', 'ski', 'surf'] as const) {
    for (const part of courseFor(sport).parts) {
      for (const [i, target] of part.targets.entries()) {
        const before = motion(sport, target - 50, null);
        assert.equal(sportsMove(sport, before).air, 0);
        assert.equal(before.pose, 1);
        for (const verdict of ['perfect', 'miss'] as const) {
          const index = part.firstNote + i;
          const timeMs = target + (verdict === 'miss' ? 160 : 0);
          const event = { index, timeMs, verdict, deltaMs: 0 };
          for (const age of [0, 330, 605]) {
            const ms = timeMs + age;
            const absolute = motion(sport, ms, event);
            const local = sportMotion(sport, { ms, mode: 'play', fromMs: part.startMs, reduced: false,
              event: { ...event, index: i }, targets: part.targets });
            assert.deepEqual(sportsMove(sport, local), sportsMove(sport, absolute));
            assert.equal(sportsMove(sport, motion(sport, ms, event, true)).drawing, 'original');
          }
        }
      }
    }
  }
});

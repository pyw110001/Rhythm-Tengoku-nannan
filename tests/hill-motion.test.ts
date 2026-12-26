import assert from 'node:assert/strict';
import test from 'node:test';
import { HILL_GOOD_MS, HILL_TURNS, HillJudge } from '../src/hill-rhythm.ts';
import {
  flowerCue, idleFlower, reactionAt, resting, SEED_FLIGHT_MS, songReaction,
  STAR_ARRIVAL_MS, TRIAL_REACTION_MS, windStrength,
} from '../src/hill-motion.ts';

test('the last beat before each target gathers light and the flower opens on the recorded onset', () => {
  for (const turn of HILL_TURNS) {
    const { handoffMs, targetMs, endMs } = turn;
    assert.equal(flowerCue(handoffMs - 1, turn, resting), idleFlower);
    const reaching = flowerCue((handoffMs + targetMs) / 2, turn, resting);
    assert.equal(reaching.gather, .5);
    assert.ok(reaching.reach > .85);
    assert.equal(reaching.flash, 0);
    const hit = new HillJudge().blow(targetMs - HILL_GOOD_MS)!;
    for (const state of [resting, songReaction(hit, targetMs)]) {
      const impact = flowerCue(targetMs, turn, state);
      assert.equal(impact.flash, 1);
      assert.equal(impact.reach, 1);
      assert.equal(impact.gather, 1);
    }
    const after = flowerCue(endMs - 1, turn, resting);
    assert.equal(after.reach, 0);
    assert.equal(after.flash, 0);
  }
});

test('an unconfirmed breeze moves the stem and a confirmed puff is stronger even off beat', () => {
  assert.equal(windStrength(0, 16, 0, false), 0);
  const faint = windStrength(0, 16, .35, false);
  const caught = windStrength(faint, 16, .35, true);
  assert.ok(faint > .15 && caught > .7);
  assert.ok(windStrength(caught, 100, 0, false) > .3);
  assert.ok(windStrength(caught, 950, 0, false) < .01);
});

test('every hit closes the eyes through the rest, releasing on the next recorded demo', () => {
  for (const turn of HILL_TURNS) {
    for (const delta of [-HILL_GOOD_MS, 0, HILL_GOOD_MS]) {
      const onset = turn.targetMs + delta;
      const hit = new HillJudge().blow(onset)!;
      assert.equal(songReaction(hit, onset - 1), resting);
      assert.equal(songReaction(hit, onset + 240).puffing, true);
      const smile = songReaction(hit, onset + 510);
      assert.equal(smile.face, 'happy');
      assert.equal(smile.puffing, false);
      assert.equal(smile.shed, 1);
      const last = songReaction(hit, turn.endMs - 1);
      assert.equal(last.face, 'happy');
      assert.ok(last.lean < .001 && last.shed < .001);
      assert.equal(songReaction(hit, turn.endMs).face, null);
      if (turn.beats.length === 8) assert.equal(songReaction(hit, onset + 2800).face, 'happy');
    }
  }
});

test('the first seed reaches the star before the next call, others finish drifting independently', () => {
  const { targetMs, endMs } = HILL_TURNS[0];
  const hit = new HillJudge().blow(targetMs)!;
  assert.ok(STAR_ARRIVAL_MS < endMs - targetMs - HILL_GOOD_MS);
  const next = songReaction(hit, endMs + 250);
  assert.equal(next.face, null);
  assert.equal(next.flight, endMs + 250 - targetMs);
  assert.equal(songReaction(hit, targetMs + SEED_FLIGHT_MS), resting);
});

test('a miss holds through the last beat without releasing a new cloud', () => {
  const judge = new HillJudge();
  for (const turn of HILL_TURNS) {
    const miss = judge.advance(turn.endMs - 1)!;
    assert.equal(songReaction(miss, miss.timeMs - 1), resting);
    assert.equal(songReaction(miss, miss.timeMs + 540).dip, 1);
    const last = songReaction(miss, turn.endMs - 1);
    assert.equal(last.face, 'miss');
    assert.equal(last.flight, Infinity);
    assert.ok(last.recover > .99);
    assert.equal(songReaction(miss, turn.endMs), resting);
  }
});

test('trial exhale and smile persist after a brief puff and settle before idle', () => {
  assert.equal(reactionAt(Infinity), resting);
  assert.equal(reactionAt(400).puffing, true);
  assert.equal(reactionAt(2200).face, 'happy');
  assert.equal(reactionAt(TRIAL_REACTION_MS), resting);
  assert.equal(songReaction(undefined, 0), resting);
});

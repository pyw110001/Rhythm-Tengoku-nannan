import { HILL_GOOD_MS, HILL_TURNS, type HillEvent, type HillTurn } from './hill-rhythm.ts';
import { ease } from './motion.ts';

export const TRIAL_REACTION_MS = 2650;
export const STAR_ARRIVAL_MS = 1030;
export const SEED_INTERVAL_MS = 70;
export const seedDuration = (i: number) => 1700 + 50 * i;
export const SEED_FLIGHT_MS = 6 * SEED_INTERVAL_MS + seedDuration(6);

export const resting = {
  face: null as 'happy' | 'miss' | null,
  age: Infinity, flight: Infinity,
  puffing: false, exhale: 0, lean: 0, shed: 0, dip: 0, recover: 0,
};
export type HillReaction = typeof resting;
export const celebrating: HillReaction = { ...resting, face: 'happy' };

// End the pose exactly on the next demonstration. The previous seeds can
// keep drifting in the distance as the new flower starts moving.
export function reactionAt(age: number, duration = TRIAL_REACTION_MS, missed = false): HillReaction {
  if (age < 0 || !Number.isFinite(age)) return resting;
  const flight = !missed && age < SEED_FLIGHT_MS ? age : Infinity;
  if (age >= duration) return Number.isFinite(flight) ? { ...resting, flight } : resting;
  const remaining = duration - age;
  if (missed) {
    const recover = 1 - ease(remaining / 330);
    return { ...resting, face: 'miss', age, recover, dip: ease(age / 340) * (1 - recover) };
  }
  // Keep the extended paw and the bent stem through the exhale. Let the
  // flower refill slowly during the final part of the rest.
  const puffMs = Math.min(490, duration * .2);
  const exhale = 1 - ease((age - puffMs) / 255);
  const lean = ease(age / 130) * (1 - ease((age - 490) / 830)) * ease(remaining / 430);
  const refill = Math.min(920, duration * .43);
  const shed = ease(age / 380) * ease(remaining / refill);
  return { ...resting, face: 'happy', age, flight, puffing: age < puffMs, exhale, lean, shed };
}

export function songReaction(event: HillEvent | undefined, ms: number): HillReaction {
  if (!event || event.verdict === 'extra') return resting;
  const end = HILL_TURNS[event.index].endMs;
  return reactionAt(ms - event.timeMs, end - event.timeMs, event.verdict === 'miss');
}

export const idleFlower = { reach: 0, gather: 0, bloom: 0, flash: 0 };
export type FlowerCue = typeof idleFlower;

// The whole handoff lasts one *recorded* beat, including the slower ending.
// Lead with the paw, gather the fireflies and open the flower on the accent.
export function flowerCue(ms: number, turn: HillTurn, reaction: HillReaction): FlowerCue {
  const { handoffMs, targetMs } = turn;
  if (ms < handoffMs) return idleFlower;
  const offset = ms - targetMs;
  const phase = Math.min(1, (ms - handoffMs) / (targetMs - handoffMs));
  const release = reaction.face === 'happy' ? reaction.age : offset;
  const reach = ease(phase / .58) * (1 - ease((release - HILL_GOOD_MS) / 610));
  const flash = ease((offset + 85) / 85) * (1 - ease((offset - 95) / 245));
  const bloom = offset < 0 ? 0 : Math.min(1, offset / 410);
  return { reach, gather: phase, bloom, flash };
}

// Input feedback is independent of scoring, including during a MISS reaction.
export function windStrength(previous: number, elapsed: number, wind: number, active: boolean) {
  return Math.max(previous * Math.exp(-elapsed / 175), active ? .68 + .32 * wind : .58 * wind);
}

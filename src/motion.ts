import { echoHandoffMs } from './rhythm.ts';
import type { EchoOutcome, Phrase, PressVerdict } from './rhythm.ts';

export type Reaction = { phrase: Phrase; startedMs: number } & (
  { verdict: 'miss' } | { verdict: PressVerdict; impactMs: number }
);

export interface EchoStrike {
  phrase: Phrase;
  verdict: 'hit' | 'extra';
  from: number;
  startedMs: number;
  impactMs: number;
}

export interface EchoResolution {
  phrase: Phrase;
  verdict: 'hit' | 'miss' | 'extra';
  from: number;
  startedMs: number;
  outcome?: EchoOutcome;
}

export const CONTACT_MS = 56;
export const ECHO_HOLD_MS = 24;
export const ECHO_REBOUND_MS = 120;
export const REST = 0;
const lift = 12;
const raise = 8;
const press = 4;
const returnFrames = 16;
const poised = lift + raise;
const contact = poised + press;
const returned = contact + returnFrames;
const baseFrameCount = returned + 1 + poised * (press - 1);
const contactHoldMs = 42;
const recoverMs = 302;
const missMs = 320;
const perfectExpressionMs = 760;
const missExpressionMs = 850;

export const expressionLevels = 2;
export const expressionClips = [
  { mood: 'smile', first: REST, last: returned },
  { mood: 'puzzled', first: REST, last: returned },
  { mood: 'missed', first: REST, last: poised },
  { mood: 'victory', first: REST, last: REST },
  { mood: 'listen', first: REST, last: REST },
  { mood: 'listen-twitch', first: REST, last: REST },
  { mood: 'ready', first: REST, last: REST },
  { mood: 'tap-smile', first: contact, last: returned },
  { mood: 'tap-extra', first: contact, last: returned },
] as const;
type Mood = typeof expressionClips[number]['mood'];

export const mallowAtlas = {
  width: 128,
  height: 120,
  columns: 12,
  left: 96,
  top: 56,
  lift,
  raise,
  press,
  returnFrames,
  poised,
  contact,
  returned,
  baseFrameCount,
  frameCount: expressionClips.reduce((count, clip) => count + (clip.last - clip.first + 1) * expressionLevels, baseFrameCount),
} as const;

export function ease(fraction: number): number {
  const t = Math.max(0, Math.min(1, fraction));
  return t * t * (3 - 2 * t);
}

function step(fraction: number, frames: number): number {
  return Math.floor(Math.max(0, Math.min(1, fraction)) * frames);
}

function anticipation(phrase: Phrase, timeMs: number): number {
  const [first, second] = phrase.cuesMs;
  if (timeMs < second) return step((timeMs - first) / 385, lift);
  return lift + step((timeMs - second) / 245, raise);
}

export function strikeDuration(verdict: PressVerdict): number {
  return verdict === 'hit' ? CONTACT_MS : 78;
}

export function strikeFrame(start: number, advance: number): number {
  if (advance === 0) return start;
  if (advance === press) return contact;
  if (start === poised) return poised + advance;
  return returned + 1 + start * (press - 1) + advance - 1;
}

export function mallowFrame(phrase: Phrase, timeMs: number, reaction: Reaction | null): number {
  if (reaction?.phrase !== phrase || timeMs < reaction.startedMs) return anticipation(phrase, timeMs);

  const age = timeMs - reaction.startedMs;
  const start = anticipation(phrase, reaction.startedMs);
  const available = phrase.endMs - reaction.startedMs;
  if (age >= available) return REST;
  if (reaction.verdict === 'miss') {
    return Math.round(start * (1 - ease(age / Math.min(missMs, available))));
  }

  if (timeMs < reaction.impactMs) {
    return strikeFrame(start, step(age / (reaction.impactMs - reaction.startedMs), press));
  }
  const hold = reaction.impactMs + contactHoldMs;
  const recovery = timeMs - hold;
  if (recovery <= 0) return contact;
  const recoveryDuration = Math.min(recoverMs, phrase.endMs - hold);
  if (recovery >= recoveryDuration) return REST;
  return contact + step(recovery / recoveryDuration, returnFrames);
}

function echoApproach(from: number, progress: number): number {
  if (from < poised) return strikeFrame(from, step(progress, press));
  if (from === contact) {
    // A second tap during contact gets a tiny recoil before it depresses the button again.
    return contact - Math.round(2 * Math.sin(Math.PI * progress));
  }
  if (from < contact) return from + step(progress, contact - from);
  if (from <= returned) return from - step(progress, from - contact);
  // The alternate approaches are stored in successive groups of three frames.
  const remaining = press - 1 - (from - returned - 1) % (press - 1);
  return from + step(progress, remaining);
}

export function echoDemoStrike(phrase: Phrase, timeMs: number): EchoStrike | null {
  for (let i = phrase.targetsMs.length - 1; i >= 0; i -= 1) {
    const impactMs = phrase.targetsMs[i];
    const startedMs = impactMs - CONTACT_MS;
    if (timeMs >= startedMs) return { phrase, verdict: 'hit', startedMs, impactMs, from: REST };
  }
  return null;
}

const echoSettleMs = 420;

export function echoBody(
  phrase: Phrase, timeMs: number, strike: EchoStrike | null, resolution: EchoResolution | null,
): number {
  if (timeMs >= phrase.endMs) return REST;
  if (resolution?.phrase === phrase && timeMs >= resolution.startedMs) {
    const length = Math.min(echoSettleMs, phrase.endMs - resolution.startedMs);
    const progress = (timeMs - resolution.startedMs) / length;
    return Math.round(resolution.from * (1 - ease(progress)));
  }
  if (strike?.phrase !== phrase || timeMs < strike.startedMs) return REST;
  if (timeMs < strike.impactMs) {
    return echoApproach(strike.from, (timeMs - strike.startedMs) / (strike.impactMs - strike.startedMs));
  }
  const age = timeMs - strike.impactMs;
  if (age >= ECHO_REBOUND_MS) return REST;
  return contact + step((age - ECHO_HOLD_MS) / (ECHO_REBOUND_MS - ECHO_HOLD_MS), returnFrames);
}

export function expressionTile(mood: Mood, body: number, level: number): number {
  if (!level) return body;
  let index = baseFrameCount;
  for (const clip of expressionClips) {
    if (clip.mood === mood && body >= clip.first && body <= clip.last) {
      return index + (body - clip.first) * expressionLevels + level - 1;
    }
    index += (clip.last - clip.first + 1) * expressionLevels;
  }
  return body;
}

function heldExpressionLevel(ageMs: number, availableMs: number, targetMs: number): number {
  const duration = Math.min(availableMs, targetMs);
  if (ageMs <= 0 || ageMs >= duration) return 0;
  const enterMs = Math.min(70, duration * 0.2);
  const exitMs = Math.min(110, duration * 0.25);
  return Math.round(expressionLevels * ease(ageMs / enterMs) * ease((duration - ageMs) / exitMs));
}

export function reactionTile(body: number, timeMs: number, reaction: Reaction | null): number {
  if (!reaction) return body;
  const missed = reaction.verdict === 'miss';
  const start = missed ? reaction.startedMs : reaction.impactMs;
  const available = reaction.phrase.endMs - start;
  const age = timeMs - start;
  if (missed || reaction.verdict === 'hit') {
    const level = heldExpressionLevel(age, available, missed ? missExpressionMs : perfectExpressionMs);
    return expressionTile(missed ? 'missed' : 'smile', body, level);
  }
  const duration = Math.min(contactHoldMs + recoverMs, available);
  if (age <= 0 || age >= duration) return body;
  const progress = age / duration;
  const strength = ease(progress / 0.23) * (1 - ease((progress - 0.54) / 0.46));
  return expressionTile('puzzled', body, Math.round(expressionLevels * strength));
}

export function echoTile(phrase: Phrase, timeMs: number, strike: EchoStrike | null, resolution: EchoResolution | null): number {
  const body = echoBody(phrase, timeMs, strike, resolution);
  if (timeMs >= phrase.endMs) return body;
  if (resolution?.phrase === phrase && timeMs >= resolution.startedMs) {
    const available = phrase.endMs - resolution.startedMs;
    const age = timeMs - resolution.startedMs;
    const missed = resolution.verdict === 'miss' || Boolean(resolution.outcome?.missedIndices.length);
    if (missed || resolution.verdict === 'hit') {
      const level = heldExpressionLevel(age, available, missed ? missExpressionMs : perfectExpressionMs);
      return expressionTile(missed ? 'missed' : 'smile', body, level);
    }
    const progress = age / Math.min(echoSettleMs, available);
    const strength = ease(progress / 0.22) * (1 - ease((progress - 0.58) / 0.42));
    return expressionTile('puzzled', body, Math.round(expressionLevels * strength));
  }
  if (strike?.phrase === phrase) {
    const age = timeMs - strike.impactMs;
    if (age >= 0 && age < ECHO_REBOUND_MS) {
      const strength = (0.55 + 0.45 * ease(age / 32)) * (1 - ease((age - 73) / 47));
      return expressionTile(strike.verdict === 'hit' ? 'tap-smile' : 'tap-extra', body, Math.round(expressionLevels * strength));
    }
  }
  if (body !== REST) return body;
  const sinceHandoff = timeMs - echoHandoffMs(phrase);
  if (sinceHandoff >= 0) {
    return expressionTile('ready', REST, Math.max(1, Math.round(expressionLevels * ease(sinceHandoff / 180))));
  }
  let cueAge = Infinity;
  for (const cue of phrase.cuesMs) {
    if (timeMs >= cue) cueAge = timeMs - cue;
  }
  const twitch = Math.round(expressionLevels * ease(cueAge / 32) * (1 - ease((cueAge - 62) / 95)));
  return twitch > 0 ? expressionTile('listen-twitch', REST, twitch) : expressionTile('listen', REST, expressionLevels);
}

export function victoryTile(elapsedMs: number): number {
  const strength = ease(elapsedMs / 500) * (1 - ease((elapsedMs - 1600) / 400));
  return expressionTile('victory', REST, Math.round(expressionLevels * strength));
}

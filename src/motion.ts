import { BAR_MS, BEAT_MS, COUNT_IN_BEATS } from './rhythm.ts';
import type { ReplyTurn, SingleTurn, PressVerdict } from './rhythm.ts';

export type Reaction = { turn: SingleTurn; startedMs: number } & (
  { verdict: 'miss' } | { verdict: PressVerdict; impactMs: number }
);

export interface EchoStrike {
  turn: ReplyTurn;
  verdict: 'hit' | 'extra';
  targetIndex?: number;
  from: number;
  startedMs: number;
  impactMs: number;
}

export interface EchoResolution {
  turn: ReplyTurn;
  verdict: 'hit' | 'miss' | 'extra';
  startedMs: number;
  missed: boolean;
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
  { mood: 'tap-smile', first: contact, last: contact },
  { mood: 'tap-extra', first: contact, last: contact },
] as const;
type Mood = typeof expressionClips[number]['mood'];

export const poseClips = [
  { name: 'blink', frames: 6 }, { name: 'breathe', frames: 5 },
  { name: 'doze', frames: 7 }, { name: 'wake', frames: 9 }, { name: 'listen', frames: 7 },
  { name: 'startle', frames: 6 }, { name: 'ear-left', frames: 5 }, { name: 'ear-right', frames: 5 },
  { name: 'relay-listen', frames: 6 }, { name: 'relay-ear', frames: 5 },
  { name: 'ready', frames: 7 }, { name: 'crouch', frames: 8 },
  { name: 'release', frames: 7 }, { name: 'relay-release', frames: 8 },
  { name: 'cheer', frames: 8 }, { name: 'gasp', frames: 6 }, { name: 'droop', frames: 9 },
  { name: 'recover', frames: 7 }, { name: 'glance', frames: 8 }, { name: 'bow', frames: 8 },
  { name: 'nod', frames: 5 }, { name: 'look-down', frames: 7 }, { name: 'notice', frames: 8 },
] as const;
type Pose = typeof poseClips[number]['name'];
const expressionEnd = expressionClips.reduce((count, clip) =>
  count + (clip.last - clip.first + 1) * expressionLevels, baseFrameCount);
const poses = new Map<Pose, { start: number; frames: number }>();
let poseEnd = expressionEnd;
for (const { name, frames } of poseClips) {
  poses.set(name, { start: poseEnd, frames });
  poseEnd += frames + 1;
}

export const replyStrokeSteps = 12;
export const replyStrokeLooks = ['body', 'hit', 'extra'] as const;
type StrikeLook = typeof replyStrokeLooks[number];
export const replyStrokeKinds = ['echo', 'relay'] as const;

export const mallowAtlas = {
  width: 128,
  height: 120,
  columns: 16,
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
  frameCount: poseEnd + replyStrokeKinds.length * replyStrokeLooks.length * (replyStrokeSteps - 1),
} as const;

export function ease(fraction: number): number {
  const t = Math.max(0, Math.min(1, fraction));
  return t * t * (3 - 2 * t);
}

function step(fraction: number, frames: number): number {
  return Math.floor(Math.max(0, Math.min(1, fraction)) * frames);
}

function anticipation(turn: SingleTurn, timeMs: number): number {
  const [first, second] = turn.cuesMs;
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

export function mallowFrame(turn: SingleTurn, timeMs: number, reaction: Reaction | null): number {
  if (reaction?.turn !== turn || timeMs < reaction.startedMs) return anticipation(turn, timeMs);

  const age = timeMs - reaction.startedMs;
  const start = anticipation(turn, reaction.startedMs);
  const available = turn.endMs - reaction.startedMs;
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
  const recoveryDuration = Math.min(recoverMs, turn.endMs - hold);
  if (recovery >= recoveryDuration) return REST;
  return contact + step(recovery / recoveryDuration, returnFrames);
}

export function poseTile(pose: Pose, strength: number): number {
  const { start, frames } = poses.get(pose)!;
  return start + Math.round(Math.max(0, Math.min(1, strength)) * frames);
}

export function replyStrokeTile(pattern: ReplyTurn['pattern'], progress: number, look: StrikeLook = 'body'): number {
  const frame = step(progress, replyStrokeSteps);
  if (frame <= 0) return poseTile(pattern === 'relay' ? 'crouch' : 'ready', 1);
  if (frame === replyStrokeSteps) {
    return look === 'body' ? contact : expressionTile(look === 'hit' ? 'tap-smile' : 'tap-extra', contact, expressionLevels);
  }
  const row = replyStrokeKinds.indexOf(pattern) * replyStrokeLooks.length + replyStrokeLooks.indexOf(look);
  return poseEnd + row * (replyStrokeSteps - 1) + frame - 1;
}

export function echoDemoStrike(turn: ReplyTurn, timeMs: number): EchoStrike | null {
  let strike: EchoStrike | null = null;
  for (let i = 0; i < turn.targetsMs.length; i += 1) {
    const impactMs = turn.targetsMs[i];
    const startedMs = impactMs - CONTACT_MS;
    if (timeMs < startedMs) break;
    strike = { turn, verdict: 'hit', targetIndex: i, startedMs, impactMs,
      from: echoTravel(turn, startedMs, strike) };
  }
  return strike;
}

export function echoTravel(turn: ReplyTurn, timeMs: number, strike: EchoStrike | null): number {
  if (strike?.turn !== turn || timeMs < strike.startedMs) return 0;
  if (timeMs < strike.impactMs) {
    const part = (timeMs - strike.startedMs) / (strike.impactMs - strike.startedMs);
    // A new press during contact makes a short recoil before the paw lands again.
    if (strike.from === 1) return 1 - 0.33 * Math.sin(Math.PI * part);
    return strike.from + (1 - strike.from) * ease(part);
  }
  const age = timeMs - strike.impactMs;
  const release = ease((age - ECHO_HOLD_MS) / (ECHO_REBOUND_MS - ECHO_HOLD_MS));
  // Keep the wrist above the switch between close notes. A skipped note
  // unwinds on its own, without simulating another tap.
  const i = strike.targetIndex;
  if (i !== undefined && i + 1 < turn.targetsMs.length && strike.verdict === 'hit') {
    const next = turn.targetsMs[i + 1];
    if (next - turn.targetsMs[i] <= BEAT_MS + 0.001) {
      const hover = 0.76 * (1 - ease((timeMs - next - 110) / 136));
      return 1 - release * (1 - hover);
    }
  }
  return 1 - release;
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
  const available = reaction.turn.endMs - start;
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

const pulse = (age: number, enter: number, hold: number, exit: number) =>
  ease(age / enter) * (1 - ease((age - enter - hold) / exit));

export const idleLoopMs = 9200;
export function idleTile(age: number, reducedMotion: boolean) {
  if (reducedMotion) return REST;
  const time = age % idleLoopMs;
  if (time < 2320) return poseTile('breathe', pulse(time, 1000, 130, 1190));
  if (time < 2600) return poseTile('blink', pulse(time - 2320, 87, 72, 121));
  if (time < 5230) return poseTile('glance', pulse(time - 2600, 810, 850, 970) * .79);
  if (time < 7460) return poseTile('breathe', pulse(time - 5230, 930, 160, 1140));
  if (time < 7730) return poseTile('blink', pulse(time - 7460, 82, 68, 120));
  return poseTile('listen', pulse(time - 7730, 480, 320, 670) * .55);
}

function replyRest(turn: ReplyTurn, timeMs: number, reducedMotion: boolean): number {
  const short = turn.pattern === 'relay';
  if (timeMs >= turn.handoffMs) {
    if (turn.endMs - timeMs < 160) return poseTile(short ? 'relay-release' : 'release', ease(1 - (turn.endMs - timeMs) / 160));
    return poseTile(short ? 'crouch' : 'ready', reducedMotion ? 1 : ease((timeMs - turn.handoffMs) / 114));
  }
  const listening = short ? 'relay-listen' : 'listen';
  const age = timeMs - turn.startMs;
  if (reducedMotion) return poseTile(listening, 1);
  if (age < 76) return poseTile(listening, ease(age / 76));
  if (turn.startMs === 12 * BAR_MS && age < 333) {
    return poseTile('startle', pulse(age - 76, 65, 48, 144));
  }
  let cue = turn.cuesMs.length - 1;
  while (cue >= 0 && turn.cuesMs[cue] > timeMs) cue -= 1;
  if (cue < 0) return poseTile(listening, 1);
  return poseTile(short ? 'relay-ear' : cue % 2 === 0 ? 'ear-left' : 'ear-right',
    pulse(timeMs - turn.cuesMs[cue], 47, 26, 117));
}

function replyResult(turn: ReplyTurn, timeMs: number, result: EchoResolution, reducedMotion: boolean): number {
  const duration = Math.min(turn.endMs - result.startedMs, result.missed ? missExpressionMs : perfectExpressionMs);
  const age = timeMs - result.startedMs;
  if (age >= duration) return REST;
  if (reducedMotion) {
    const mood = result.missed ? 'missed' : result.verdict === 'hit' ? 'smile' : 'puzzled';
    return expressionTile(mood, REST, heldExpressionLevel(age, duration, duration));
  }
  const settle = Math.min(76, duration * 0.2);
  if (age < settle) return poseTile(turn.pattern === 'relay' ? 'relay-release' : 'release', ease(age / settle));
  const faceAge = age - settle;
  const tail = duration - age;
  const exit = Math.min(121, duration * 0.25);
  if (result.missed) {
    const surprise = Math.min(112, duration * 0.31);
    if (faceAge < surprise) return poseTile('gasp', ease(faceAge / Math.min(27, surprise * 0.45)));
    if (tail < exit) return poseTile('recover', 1 - ease(tail / exit));
    return poseTile('droop', ease((faceAge - surprise) / Math.min(91, duration * 0.19)));
  }
  const strength = ease(faceAge / Math.min(95, duration * 0.21)) * ease(tail / exit);
  return result.verdict === 'hit'
    ? poseTile('cheer', strength) : expressionTile('puzzled', REST, Math.round(expressionLevels * strength));
}

export function echoTile(turn: ReplyTurn, timeMs: number, strike: EchoStrike | null, resolution: EchoResolution | null,
  reducedMotion = false): number {
  if (timeMs >= turn.endMs) return REST;
  const travel = echoTravel(turn, timeMs, strike);
  if (strike?.turn === turn && timeMs >= strike.startedMs && (travel > 0 || timeMs < strike.impactMs)) {
    const age = timeMs - strike.impactMs;
    const look = age >= 0 && age < 82 ? strike.verdict : 'body';
    return replyStrokeTile(turn.pattern, travel, look);
  }
  if (resolution?.turn === turn && timeMs >= resolution.startedMs) return replyResult(turn, timeMs, resolution, reducedMotion);
  return replyRest(turn, timeMs, reducedMotion);
}

export function countInTile(songMs: number, reducedMotion: boolean): number {
  if (reducedMotion || songMs < -COUNT_IN_BEATS * BEAT_MS || songMs >= 0) return REST;
  const beat = songMs / BEAT_MS;
  if (beat < -2.83) return poseTile('doze', ease((beat + COUNT_IN_BEATS) / 0.55));
  if (beat < -1.7) return poseTile('wake', ease((beat + 2.83) / 0.51));
  return poseTile('listen', ease(-beat / 1.7));
}

export function resultTile(age: number, hit: number, total: number, reducedMotion: boolean): number {
  if (reducedMotion) return poseTile(hit === 0 ? 'notice' : 'glance', 1);
  if (hit === 0) {
    if (age < 520) return poseTile('look-down', ease(age / 330));
    return poseTile('notice', ease((age - 520) / 360));
  }
  const full = hit === total;
  const gesture = full ? 'bow' : 'nod';
  const start = full ? 590 : 430;
  const duration = full ? 880 : 460;
  if (age < start) return poseTile('glance', ease(age / 370));
  if (age <= start + duration) return poseTile(gesture, pulse(age - start, duration * 0.36, duration * 0.19, duration * 0.45));
  return poseTile('glance', 0.53 + 0.47 * (1 - ease((age - start - duration) / 570)));
}

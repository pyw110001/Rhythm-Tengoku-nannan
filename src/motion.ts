import { BEAT_MS, COUNT_IN_BEATS, HIT_WINDOW_MS, MISS_GRACE_MS } from './rhythm.ts';
import type { BeatEvent, Turn, Verdict } from './rhythm.ts';
import { gradeFor, type Grade } from './score.ts';

export interface Strike {
  turn: Turn;
  verdict: 'hit' | 'extra';
  impactMs: number;
  grade?: Grade;
}

export interface Resolution {
  turn: Turn;
  verdict: Verdict;
  startedMs: number;
}

// At 80 BPM the paw has time to settle between quarters. Faster triplets
// blend the return stroke into the next lift without moving the contact time.
export const HOLD_MS = 110;
export const REBOUND_MS = 330;
export const PREPARE_MS = 320;

export const REST = 0;
const lift = 12;
const raise = 8;
const press = 4;
const returnFrames = 16;
const poised = lift + raise;
const contact = poised + press;
const returned = contact + returnFrames;
const baseFrameCount = returned + 1 + poised * (press - 1);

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
const poses = new Map<Pose, { start: number; frames: number }>();
let poseEnd = baseFrameCount;
for (const { name, frames } of poseClips) {
  poses.set(name, { start: poseEnd, frames });
  poseEnd += frames + 1;
}

export const replyStrokeSteps = 12;
export const replyStrokeKinds = ['echo', 'relay'] as const;
const strokeCount = replyStrokeKinds.length * (replyStrokeSteps - 1);
const expressionStart = poseEnd + strokeCount;

// Bake each face onto every body frame used during play. The animation can then
// change the wrist and the expression independently with a single atlas lookup.
export const expressionLevels = 3;
export const moods = ['smile', 'puzzled', 'missed'] as const;
type Mood = typeof moods[number];
const listening = poses.get('listen')!;
export const expressiveBodies = [
  contact, poseTile('ready', 1), poseTile('crouch', 1),
  ...Array.from({ length: listening.frames + 1 }, (_, i) => listening.start + i),
  ...Array.from({ length: strokeCount }, (_, i) => poseEnd + i),
];
const faceRows = new Map(expressiveBodies.map((body, i) => [body, i]));

export const mallowAtlas = {
  width: 128,
  height: 120,
  columns: 24,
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
  frameCount: expressionStart + expressiveBodies.length * moods.length * expressionLevels,
} as const;

export function ease(fraction: number): number {
  const t = Math.max(0, Math.min(1, fraction));
  return t * t * (3 - 2 * t);
}

function step(fraction: number, frames: number): number {
  return Math.floor(Math.max(0, Math.min(1, fraction)) * frames);
}

export function strikeFrame(start: number, advance: number): number {
  if (advance === 0) return start;
  if (advance === press) return contact;
  if (start === poised) return poised + advance;
  return returned + 1 + start * (press - 1) + advance - 1;
}

export function poseTile(pose: Pose, strength: number): number {
  const { start, frames } = poses.get(pose)!;
  return start + Math.round(Math.max(0, Math.min(1, strength)) * frames);
}

export function replyStrokeTile(pattern: typeof replyStrokeKinds[number], progress: number): number {
  const frame = step(progress, replyStrokeSteps);
  if (frame <= 0) return poseTile(pattern === 'relay' ? 'crouch' : 'ready', 1);
  if (frame === replyStrokeSteps) return contact;
  return poseEnd + replyStrokeKinds.indexOf(pattern) * (replyStrokeSteps - 1) + frame - 1;
}

export function expressionTile(mood: Mood, body: number, level: number): number {
  const row = faceRows.get(body);
  if (!level || row === undefined) return body;
  return expressionStart + (row * moods.length + moods.indexOf(mood)) * expressionLevels + level - 1;
}

export const reactions = {
  hit:   { mood: 'smile',   duration: 560 },
  extra: { mood: 'puzzled', duration: 640 },
  miss:  { mood: 'missed',  duration: 720 },
} as const;

// The judge timestamps a miss at the note itself, but only reveals it after
// the input window and delivery grace. Start the face when MISS becomes visible.
export function reactionAge(event: BeatEvent, songMs: number, offsetMs: number): number {
  const delay = event.verdict === 'miss' ? HIT_WINDOW_MS + MISS_GRACE_MS : 0;
  return songMs - offsetMs - event.atMs - delay;
}

export function reactionTile(body: number, event: BeatEvent, ageMs: number, reducedMotion: boolean) {
  const { mood, duration } = reactions[event.verdict];
  if (ageMs < 0 || ageMs >= duration) return body;
  const hit = event.verdict === 'hit';
  const peak = hit && gradeFor(event.errorMs!) !== 'perfect' ? 2 : expressionLevels;
  if (reducedMotion) return expressionTile(mood, body, peak - 1);
  // Smile on contact. For a miss the eyes change first, then the ears droop.
  const rise = hit ? 1 : ease(ageMs / 145);
  const fall = ease((duration - ageMs) / 145);
  const level = 1 + Math.round((peak - 1) * rise * fall);
  return expressionTile(mood, body, level);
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

const shortTurn = (turn: Turn) => turn.pattern === 'pair' || turn.pattern === 'fill';

function callLift(remaining: number): number {
  const phase = 1 - remaining / PREPARE_MS;
  return 0.62 * ease(phase / 0.55) + 0.38 * ease((phase - 0.64) / 0.36);
}

// Both sides of the exchange use the same anchored wrist motion. The call reaches
// the switch at the recorded attack. On the reply the paw hovers until a real press.
export function recoil(age: number): number {
  return age < 0 ? 0 : 1 - ease((age - HOLD_MS) / (REBOUND_MS - HOLD_MS));
}

export function callAge(turn: Turn, timeMs: number): number {
  for (let i = turn.callMs.length - 1; i >= 0; i--) {
    if (turn.callMs[i] <= timeMs) return timeMs - turn.callMs[i];
  }
  return Infinity;
}

export function grooveTile(turn: Turn, timeMs: number, strike: Strike | null, reducedMotion: boolean,
  next?: Turn): number {
  let kind: typeof replyStrokeKinds[number] = shortTurn(turn) ? 'relay' : 'echo';
  const hit = strike?.turn === turn ? strike : null;
  const age = hit ? timeMs - hit.impactMs : Infinity;
  const leading = timeMs < turn.handoffMs;
  let travel = Math.max(recoil(callAge(turn, timeMs)), recoil(age));
  if (!reducedMotion) {
    if (leading) {
      for (const at of turn.callMs) {
        if (at <= timeMs) continue;
        travel = Math.max(travel, callLift(at - timeMs));
        break;
      }
    } else {
      for (const at of turn.targetsMs) {
        const delta = timeMs - at;
        if (delta < -PREPARE_MS) break;
        if (delta > REBOUND_MS || (hit && Math.abs(hit.impactMs - at) <= HIT_WINDOW_MS)) continue;
        const lift = ease((delta + PREPARE_MS) / (PREPARE_MS * 0.9)) * (1 - ease(delta / 250));
        travel = Math.max(travel, 0.61 * lift);
      }
    }
    if (next) {
      const lift = callLift(next.callMs[0] - timeMs);
      if (lift > travel) {
        kind = shortTurn(next) ? 'relay' : 'echo';
        travel = lift;
      }
    }
  }
  if (travel > 0) return replyStrokeTile(kind, travel);
  if (turn.pattern === 'stop') {
    const rest = (leading ? turn.callMs : turn.targetsMs)[2] + REBOUND_MS;
    if (timeMs >= rest) return poseTile('listen', reducedMotion ? 1 : ease((timeMs - rest) / 210));
  }
  if (reducedMotion) return poseTile(leading ? 'listen' : 'ready', 1);
  return replyStrokeTile(kind, 0);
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

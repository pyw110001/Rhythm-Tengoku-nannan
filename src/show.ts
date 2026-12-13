import { ease, idleLoopMs } from './motion.ts';
import { BAR_MS, BEAT_MS, MISS_GRACE_MS, isReply } from './rhythm.ts';
import type { ReplyTurn, Turn } from './rhythm.ts';

const at = (bar: number, beat = 0) => (bar - 1) * BAR_MS + beat * BEAT_MS;
const rise = (time: number, from: number, duration: number) => ease((time - from) / duration);

const roofSweeps = [at(18, 3), at(20, 3), at(22, 3)];
const vineCues = [at(5), at(7)];
const smokeCues = [at(17), at(19), at(21), at(23)];
const sweepMs = 460;

export const curtainStartMs = at(24, 3);
export const curtainDurationMs = 1120;

export interface ShowFrame {
  timeMs: number;
  table: number;
  jar: number;
  shelf: number;
  glass: number;
  trumpet: number;
  clarinet: number;
  amber: number;
  violet: number;
  roofs: number;
  sweep: number;
  handoff: number;
  vine: number;
  spool: number;
  cloud: number;
  smoke: number;
  lantern: number;
  windowWash: number;
  curtain: number;
  comet: number;
  motion: number;
}

export function createShowFrame(): ShowFrame {
  return { timeMs: 0, table: 0, jar: 0, shelf: 0, glass: 0, trumpet: 0, clarinet: 0,
    amber: 0, violet: 0, roofs: 0, sweep: -1, handoff: -1, vine: 0, spool: 0, cloud: 0,
    smoke: -1, lantern: -1, windowWash: 0, curtain: -1, comet: -1, motion: 0 };
}

export function sampleMenu(scene: ShowFrame, age: number, reducedMotion: boolean) {
  const t = reducedMotion ? 0 : age;
  scene.timeMs = t;
  scene.motion = reducedMotion ? 0 : 1;
  scene.jar = .78;
  scene.table = .55;
  scene.glass = .26;
  scene.cloud = .4 + .36 * Math.sin(t / 7340);
  scene.vine = Math.round(3 * Math.sin(t / 1400)) / 8;
  const flight = ((t % idleLoopMs) - 2810) / 1190;
  scene.comet = flight >= 0 && flight < 1 ? flight : -1;
}

function sinceCue(cues: readonly number[], time: number): number {
  for (let i = cues.length - 1; i >= 0; i -= 1) {
    if (time >= cues[i]) return time - cues[i];
  }
  return Infinity;
}

function instrumentAccent(turn: ReplyTurn | null, time: number, side: number): number {
  if (!turn) return 0;
  for (let i = turn.cuesMs.length - 1; i >= 0; i -= 1) {
    const age = time - turn.cuesMs[i];
    if (i % 2 === side && age >= 0) return ease(age / 66) * (1 - ease((age - 100) / 310));
  }
  return 0;
}

function answerQuiet(turn: ReplyTurn | null, time: number, offset: number): number {
  if (!turn) return 0;
  const opens = turn.openMs + Math.min(0, offset);
  const settles = turn.closeMs + MISS_GRACE_MS + Math.max(0, offset) + 55;
  return rise(time, opens - 175, 140) * (1 - rise(time, settles, 190));
}

export function sampleShow(frame: ShowFrame, songMs: number, turn: Turn | null,
  offsetMs: number, reducedMotion: boolean): void {
  let time = Math.min(songMs, curtainStartMs + curtainDurationMs);
  const reply = turn && isReply(turn) ? turn : null;
  if (reply && time >= reply.answerMs && time < reply.targetsMs[0]) {
    time = reply.answerMs;
  }

  const violetEntrance = rise(time, at(9), BEAT_MS * 1.6);
  const brassEntrance = rise(time, at(13), BEAT_MS * 1.15);
  const rooftops = rise(time, at(17), BEAT_MS * 1.55);
  const finale = rise(time, at(21), BEAT_MS * 1.3);
  const curtain = time >= curtainStartMs ? (time - curtainStartMs) / curtainDurationMs : -1;
  const rest = rise(time, curtainStartMs, curtainDurationMs);
  const emphasis = (1 - 0.72 * answerQuiet(reply, time, offsetMs)) * (1 - 0.83 * rest);
  const left = reducedMotion ? 0 : instrumentAccent(reply, time, 0);
  const right = reducedMotion ? 0 : instrumentAccent(reply, time, 1);
  const jarEntrance = rise(time, at(5), BEAT_MS);
  const shelfAge = time - at(5);
  const sway = shelfAge >= 0 && shelfAge < 700 ? Math.sin(Math.PI * shelfAge / 700) : 0;
  const sweepAge = sinceCue(roofSweeps, time);
  const handoffAge = reply?.pattern === 'relay' ? time - reply.handoffMs : Infinity;
  const leafAge = sinceCue(vineCues, time);
  const turning = 0.56 * rise(time, at(6), 690) + 0.44 * rise(time, at(8), 720);
  const cloudsDrift = 0.26 * rise(time, at(9), 980) + 0.19 * rise(time, at(11), 1080)
    + 0.29 * rise(time, at(13), 950) + 0.26 * rise(time, at(17), 1040);
  const smokeAge = sinceCue(smokeCues, time);
  const lanternDrift = 0.39 * rise(time, at(17, 0.25), 690) + 0.25 * rise(time, at(19), 615)
    + 0.36 * rise(time, at(21), 840);

  frame.timeMs = time;
  frame.comet = -1;
  frame.motion = reducedMotion ? 0 : emphasis;
  frame.table = (0.12 + 0.49 * rise(time, 0, 8 * BAR_MS) + 0.27 * brassEntrance + 0.12 * finale) * (1 - 0.45 * rest);
  frame.jar = jarEntrance * (1 - 0.68 * rest) * (1 - 0.3 * brassEntrance);
  frame.shelf = reducedMotion ? 0 : sway;
  frame.glass = (0.36 * violetEntrance + 0.34 * brassEntrance + 0.10 * rooftops + 0.16 * finale)
    * (0.55 + 0.45 * emphasis) * (1 - 0.58 * rest);
  frame.trumpet = violetEntrance * (0.26 + 0.44 * brassEntrance + 0.26 * left * emphasis) * (1 - 0.85 * rest);
  frame.clarinet = violetEntrance * (0.21 + 0.39 * brassEntrance + 0.34 * right * emphasis) * (1 - 0.85 * rest);
  frame.amber = (0.09 * violetEntrance + 0.30 * brassEntrance + 0.65 * left + 0.20 * finale) * emphasis;
  frame.violet = (0.15 * violetEntrance + 0.33 * brassEntrance + 0.61 * right + 0.20 * finale) * emphasis;
  frame.roofs = rooftops * (0.30 + 0.52 * emphasis + 0.16 * finale) * (1 - 0.74 * rest);
  frame.sweep = !reducedMotion && sweepAge < sweepMs ? sweepAge / sweepMs : -1;
  frame.handoff = !reducedMotion && handoffAge >= 0 && handoffAge < 300 ? handoffAge / 300 : -1;
  frame.vine = !reducedMotion && leafAge < 940
    ? Math.round(Math.sin(leafAge / 940 * 2 * Math.PI) * (1 - leafAge / 940) * 8) / 8 : 0;
  frame.spool = reducedMotion ? 0 : Math.round(turning * 12) / 12;
  frame.cloud = reducedMotion ? 0.40 : cloudsDrift;
  frame.smoke = smokeAge < 805 ? (reducedMotion ? 0.45 : smokeAge / 805) : -1;
  if (reducedMotion && rooftops > 0) frame.smoke = 0.45;
  frame.lantern = time >= at(17) ? (reducedMotion ? 0.56 : lanternDrift) : -1;
  frame.windowWash = brassEntrance * (0.16 + 0.72 * left) * emphasis;
  frame.curtain = curtain >= 0 && curtain < 1 ? curtain : -1;
}

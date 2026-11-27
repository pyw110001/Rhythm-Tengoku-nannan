import { ease } from './motion.ts';
import { BAR_MS, BEAT_MS, MISS_GRACE_MS } from './rhythm.ts';
import type { Phrase } from './rhythm.ts';

const at = (bar: number, beat = 0) => (bar - 1) * BAR_MS + beat * BEAT_MS;
const rise = (time: number, from: number, duration: number) => ease((time - from) / duration);

const trumpetCues = [at(13), at(15), at(17), at(19), at(21), at(23)];
const clarinetCues = [at(13, 2), at(15, 2), at(17, 2), at(19, 2), at(21, 2), at(23, 2)];
const roofSweeps = [at(18, 3), at(20, 3), at(22, 3)];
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
  curtain: number;
  motion: number;
}

export function createShowFrame(): ShowFrame {
  return { timeMs: 0, table: 0, jar: 0, shelf: 0, glass: 0, trumpet: 0, clarinet: 0,
    amber: 0, violet: 0, roofs: 0, sweep: -1, curtain: -1, motion: 0 };
}

function sinceCue(cues: readonly number[], time: number): number {
  for (let i = cues.length - 1; i >= 0; i -= 1) {
    if (time >= cues[i]) return time - cues[i];
  }
  return Infinity;
}

function instrumentAccent(cues: readonly number[], time: number): number {
  const age = sinceCue(cues, time);
  return ease(age / 95) * (1 - ease((age - 200) / (BEAT_MS * 1.15)));
}

function answerQuiet(phrase: Phrase | null, time: number, offset: number): number {
  if (phrase?.pattern !== 'echo') return 0;
  const opens = phrase.openMs + Math.min(0, offset);
  const settles = phrase.closeMs + MISS_GRACE_MS + Math.max(0, offset) + 55;
  return rise(time, opens - 175, 140) * (1 - rise(time, settles, 190));
}

export function sampleShow(frame: ShowFrame, songMs: number, phrase: Phrase | null,
  offsetMs: number, reducedMotion: boolean): void {
  let time = Math.min(songMs, curtainStartMs + curtainDurationMs);
  if (phrase?.pattern === 'echo' && time >= phrase.answerMs && time < phrase.targetsMs[0]) {
    time = phrase.answerMs;
  }

  const violetEntrance = rise(time, at(9), BEAT_MS * 1.6);
  const brassEntrance = rise(time, at(13), BEAT_MS * 1.15);
  const rooftops = rise(time, at(17), BEAT_MS * 1.55);
  const finale = rise(time, at(21), BEAT_MS * 1.3);
  const curtain = time >= curtainStartMs ? (time - curtainStartMs) / curtainDurationMs : -1;
  const rest = rise(time, curtainStartMs, curtainDurationMs);
  const emphasis = (1 - 0.72 * answerQuiet(phrase, time, offsetMs)) * (1 - 0.83 * rest);
  const left = reducedMotion ? 0 : instrumentAccent(trumpetCues, time);
  const right = reducedMotion ? 0 : instrumentAccent(clarinetCues, time);
  const jarEntrance = rise(time, at(5), BEAT_MS);
  const shelfAge = time - at(5);
  const sway = shelfAge >= 0 && shelfAge < 700 ? Math.sin(Math.PI * shelfAge / 700) : 0;
  const sweepAge = sinceCue(roofSweeps, time);

  frame.timeMs = time;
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
  frame.curtain = curtain >= 0 && curtain < 1 ? curtain : -1;
}

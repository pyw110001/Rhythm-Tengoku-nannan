import type { SceneSignals } from './scene-signals.ts';
import { SPORTS, SPORT_GOOD_MS, sportDownbeat, type Sport, type SportEvent } from './sports-rhythm.ts';

export interface SportFrame {
  signals?: SceneSignals;
  ms: number;
  mode: 'title' | 'count' | 'play' | 'result';
  event: SportEvent | null;
  reduced: boolean;
  fromMs: number;
  targets?: readonly number[];
  firstNote?: number;
}

const clamp = (n: number) => Math.max(0, Math.min(n, 1));
const hold = {
  aerobics: { hit: 650, miss: 690 },
  ski: { hit: 970, miss: 1050 },
  surf: { hit: 1350, miss: 1460 },
};

export function sportMotion(sport: Sport, frame: SportFrame) {
  const { beats, beatMs } = SPORTS[sport];
  const targets = frame.targets ?? SPORTS[sport].targets;
  const { ms, reduced, mode, fromMs } = frame;
  const firstNote = frame.firstNote ?? Math.max(0, SPORTS[sport].targets.indexOf(targets[0]));
  const playing = mode === 'play';
  const menu = mode === 'title' || mode === 'result';
  // Interpolate between recorded attacks. Only idle motion and count-in use a constant tempo.
  const origin = mode === 'count' ? sportDownbeat(SPORTS[sport], fromMs) : fromMs;
  let beat = (ms - origin) / beatMs;
  if (playing) {
    let i = 0;
    while (beats[i + 1] <= ms) i++;
    beat = i + (ms - beats[i]) / ((beats[i + 1] ?? beats[i] + beatMs) - beats[i]);
  }
  const phase = beat - Math.floor(beat);
  const pulse = (1 - phase) ** 4;
  const event = playing ? frame.event : null;
  const signals = playing ? frame.signals : undefined;
  const prop = signals?.prop;
  // A hold has its own action. Never replay the ordinary tap when it settles.
  const acting = (prop && prop.state !== 'approach') ||
    (event && signals?.resolvedAtMs !== undefined && targets[event.index] === signals.resolvedAtMs);
  const age = event ? Math.max(0, ms - event.timeMs) : Infinity;
  const hit = !acting && (event?.verdict === 'perfect' || event?.verdict === 'good');
  const gap = event ? targets[event.index + 1] - targets[event.index] : Infinity;
  const arcMs = Number.isFinite(gap) ? gap * .94 : Infinity;
  const reacted = !acting && age < (hit ? hold[sport].hit : event?.verdict === 'extra' ? 350 : hold[sport].miss);
  // Keep an unplayed cue visible for the full late window. Do not replay it after an early hit.
  const index = playing ? targets.findIndex((t, i) =>
    t >= fromMs && t >= ms - SPORT_GOOD_MS && !(event?.index === i && event.verdict !== 'extra')) : -1;
  const due = index === -1 ? Infinity : targets[index] - ms;
  const lead = sport === 'surf' ? 2 * beatMs : beatMs;
  const ready = clamp(1 - Math.max(0, due) / lead);
  const accent = clamp(1 - Math.abs(due) / SPORT_GOOD_MS);
  const pose = mode === 'result' ? 2 : reacted ? (hit ? 2 : 3) : ready > .48 ? 1 : 0;
  return {
    ms, beat, phase, pulse, index, due, ready, accent, age, pose, hit, menu, playing, signals, prop,
    time: reduced ? 0 : ms / 1000, motion: reduced ? 0 : 1,
    fromMs, targets, eventIndex: event?.index ?? 0,
    firstNote, arcMs, sequence: firstNote + (event?.index ?? 0),
  };
}

export type SportMotion = ReturnType<typeof sportMotion>;

// Keep the common centre of the skis on the slope through changes of pose.
export function skiRide(m: SportMotion, air = 0) {
  const { hit, time, motion, age } = m;
  const turn = hit ? motion * Math.sin(Math.PI * clamp(age / Math.min(690, m.arcMs))) : 0;
  const dir = m.sequence % 2 ? -1 : 1;
  const drift = 5 * Math.sin(time * 2.06) + 4 * Math.sin(time * 4.12);
  const x = 345 + 20 * turn, y = 502 + drift + turn * dir * 14;
  const bank = turn * dir * .069;
  return { x, y, turn, bank, angle: bank + .012 * Math.sin(4 * time), width: 663 * (1 - (m.prop ? .22 * air : 0)) };
}

// The wave continues underneath a jump, even when a player taps a little early.
// Keep its position independent of whether that target has already been scored.
export function surfRide(m: SportMotion) {
  const { time, motion, hit, age } = m;
  const jumpMs = Math.min(815, m.arcMs);
  const progress = hit ? clamp(age / jumpMs) : 0;
  const jump = 4 * progress * (1 - progress) * motion;
  const landing = hit && age > jumpMs ? motion * Math.sin(Math.PI * clamp((age - jumpMs) / 300)) : 0;
  let lift = m.menu ? .3 + .25 * Math.sin(time * 1.65) : 0;
  if (m.playing) {
    for (const target of m.targets) {
      if (target < m.fromMs) continue;
      const due = target - m.ms;
      lift = Math.max(lift, due > 0 ? 1 - due / (2 * SPORTS.surf.beatMs) : 1 + due / 760);
      if (due >= 0) break;
    }
  }
  if (m.prop && m.prop.state !== 'approach') {
    const { state, progress, age } = m.prop;
    const ride = Math.sin(progress * Math.PI) * motion;
    const remaining = state === 'hold' ? 1 : clamp(1 - age / 280);
    const bank = ride * remaining;
    const crash = state === 'drop' || state === 'miss' ? Math.sin(Math.PI * clamp(age / 480)) * motion : 0;
    const x = 399 + bank * 48 - crash * 24;
    const water = 490 - bank * 38 + crash * 25;
    return { x, y: water, water, width: 610 - bank * 24,
      angle: -.045 - bank * .075 + crash * .113, jump: 0, landing: 0 };
  }
  const roll = Math.sin(3 * time) * 4 + Math.sin(1.6 * time) * 6;
  const x = 399 + 16 * Math.sin(1.65 * time) + jump * 28;
  const water = 518 + roll - 42 * lift * motion;
  // The board arcs away from the camera. Leave room for the raised ears at the apex.
  const y = water - jump * 74 + landing * 8;
  const width = 610 - jump * 58;
  const angle = -.045 * lift * motion + .019 * Math.sin(3.2 * time) + jump * (progress - .5) * .34;
  return { x, y, water, width, angle, jump, landing };
}

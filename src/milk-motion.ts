import {
  expressionLevels, expressionTile, expressiveBodies, mallowAtlas, moods,
  poseClips, poseTile, replyStrokeKinds, replyStrokeSteps, replyStrokeTile,
} from './motion.ts';
import type { WorkshopMove } from './workshop-moves.ts';

// Keep the original pose IDs through the wake-up sequence. The final ten
// cells hold the second nap, glance, grooming, yawn and stretch.
export const milkColumns = 6;
export const milkRows = 5;
export const milkCellWidth = 640;
export const milkCellHeight = 600;
export const milkNap = 14;
export const milkCurled = 20;
const idle = [
  [milkNap, 2600], [15, 395], [16, 145], [17, 130], [18, 135], [19, 435],
  [18, 110], [17, 125], [11, 140], [10, 390], [0, 750], [1, 90], [2, 180],
  [0, 890], [5, 190], [6, 165], [7, 160], [8, 185], [9, 730], [8, 140],
  [7, 95], [6, 165], [5, 320], [0, 940], [22, 875], [1, 180], [0, 800],
  [23, 255], [24, 630], [25, 155], [milkCurled, 1120], [26, 150], [27, 945], [26, 210], [25, 150],
  [15, 690], [16, 185], [11, 210], [10, 610], [0, 710], [1, 95], [0, 550],
  [11, 205], [12, 210], [13, 270], [28, 960], [13, 345], [milkNap, 750],
] as const;
const cycle = idle.reduce((sum, [, duration]) => sum + duration, 0);

function at(frames: readonly (readonly [number, number])[], ms: number) {
  for (const [frame, duration] of frames) {
    if (ms < duration) return frame;
    ms -= duration;
  }
  return 0;
}

const wave = [
  [5, 90], [6, 105], [7, 115], [8, 120], [9, 515], [8, 90], [7, 100],
  [6, 120], [5, 95], [0, 180], [2, 130], [3, 350], [2, 150],
] as const;
const wake = [[15, 150], [16, 140], [17, 130], [18, 110], [19, 640], [18, 120], [17, 120], [11, 110], [10, 165], [2, 355]] as const;
const greetMs = wave.reduce((sum, [, duration]) => sum + duration, 0);
// After a tap, resume at the first seated rest instead of falling asleep again.
export const milkResumeMs = idle.slice(0, idle.findIndex(([frame]) => frame === 0))
  .reduce((sum, [, duration]) => sum + duration, 0) - greetMs;

export function milkGreetAt(ms: number, sinceTap = Infinity, reduced = false, asleep = false) {
  if (reduced) return sinceTap < 1050 ? 2 : milkNap;
  if (sinceTap < greetMs) return at(asleep ? wake : wave, sinceTap);
  return at(idle, ms % cycle);
}

// Translate the existing workshop's musical cues into milk's own cels.
// A precomputed lookup keeps texture selection independent of frame rate.
type Gesture = { pose: number; angle: number; lift: number; strike?: WorkshopMove };
const still = (pose: number, angle = 0, lift = 0): Gesture => ({ pose, angle, lift });
const gestures: Gesture[] = Array(mallowAtlas.frameCount).fill(still(0));
for (const { name, frames } of poseClips) {
  for (let i = 0; i <= frames; i++) {
    const f = i / frames;
    const id = poseTile(name, f);
    switch (name) {
      case 'doze': case 'bow': gestures[id] = still(10 + Math.round(4 * f)); break;
      case 'wake': gestures[id] = still(f < .8 ? 14 + Math.round(4 * f) : 0); break;
      case 'blink': gestures[id] = still(Math.round(2 * f)); break;
      case 'breathe': gestures[id] = still(0, 0, f * 3); break;
      case 'listen': case 'nod': gestures[id] = still(f > .7 ? 11 : 10, 0, -f * 3); break;
      case 'glance': case 'notice': gestures[id] = still(f < .43 ? 0 : 21, f * .064); break;
      case 'look-down': gestures[id] = still(10 + Math.round(2 * f)); break;
      default: gestures[id] = still(0);
    }
  }
}

const swing = (row: number, progress: number, mood?: typeof moods[number]): Gesture => {
  const contact = progress === 1;
  const face = !contact && mood;
  const column = face ? mood === 'smile' ? 0 : mood === 'missed' ? 1 : 2
    : contact ? mood === 'smile' ? 2 : 1 : 0;
  return {
    pose: 0, angle: 0, lift: 0,
    strike: { row, sheet: face ? 'faces' : 'moves', column, contact,
      angle: contact ? .094 : -.055 + .17 * Math.sin(progress * Math.PI) },
  };
};
for (const [row, kind] of replyStrokeKinds.entries()) {
  for (let i = 0; i <= replyStrokeSteps; i++) {
    const progress = i / replyStrokeSteps;
    const id = replyStrokeTile(kind, progress);
    if (i === replyStrokeSteps && row > 0) continue;
    gestures[id] = swing(row, progress);
  }
}
for (const body of expressiveBodies) {
  for (const mood of moods) {
    for (let i = 1; i <= expressionLevels; i++) {
      const strike = gestures[body].strike;
      const id = expressionTile(mood, body, i);
      gestures[id] = swing(strike?.row ?? 0, strike?.contact ? 1 : 0, mood);
    }
  }
}

export function milkWorkshopAt(frame: number) {
  return gestures[frame] ?? gestures[0];
}

import { barStartMs, type BeatEvent, type Turn } from './rhythm.ts';
import { ease, reactionAge, reactions } from './motion.ts';

// One row per technique. Coordinates are in the original 1254 × 1254 art.
// The two atlases have slightly different baselines, so register the planted
// paw rather than the cell centre. The right paw must land on (316, 263).
export const tapStyles = ['classic', 'tilt', 'stalk', 'flourish'] as const;
const bars = [
  0, 0, 1, 1, 0, 0, 2, 2, 0, 1, 2, 2,
  1, 2, 3, 3, 0, 3, 1, 1, 2, 3, 3, 3,
] as const;
const starts = bars.map((_, i) => barStartMs(i + 1));

export function workshopStyle(sourceMs: number) {
  let i = 0;
  while (starts[i + 1] <= sourceMs) i++;
  return bars[i];
}

export interface WorkshopMove {
  sheet: 'moves' | 'faces';
  row: number;
  column: number;
  angle: number;
  contact: boolean;
}

export function workshopMove(turn: Turn, sourceStartMs: number, ms: number, press: number,
                             event: BeatEvent | undefined, offset: number, reduced: boolean): WorkshopMove | null {
  if (reduced) return null;
  const style = workshopStyle(sourceStartMs + turn.startMs);
  if (!style) return null;
  const row = style - 1;
  const age = event ? reactionAge(event, ms, offset) : Infinity;
  const mood = event && age >= 0 && age < reactions[event.verdict].duration ? event.verdict : null;

  // Only the actual switch depression selects a contact. Anticipation stays
  // visibly clear of the switch, even when the player skips the whole reply.
  if (press > .72) {
    return { sheet: 'moves', row, column: mood === 'hit' ? 2 : 1, contact: true, angle: .094 };
  }

  // Wind the shoulder back before a call or expected reply; rock back onto
  // the planted paw on release. The body still carries the previous face.
  const next = turn.callMs.find(t => t > ms) ?? turn.targetsMs.find(t => t > ms);
  const lift = next ? ease(1 - (next - ms) / 355) : 0;
  const breathe = Math.sin((ms - turn.startMs) * Math.PI / 750);
  const angle = .025 * breathe + .047 * lift - .066 * press;
  if (mood) {
    const column = mood === 'hit' ? 0 : mood === 'miss' ? 1 : 2;
    return { sheet: 'faces', row, column, contact: false, angle };
  }
  return { sheet: 'moves', row, column: 0, contact: false, angle };
}

export function workshopCell({ row, column, sheet }: WorkshopMove) {
  const faces = sheet === 'faces';
  const left = column * 418;
  const top = [0, 418, 810][row];
  const bottom = [406, 786, 1210][row];
  const paw = faces ? [226, 628, 1045] : [226, 628, 1043];
  const baseline = faces ? [387, 767, 1196] : [386, 767, 1195];
  const size = .675;
  return {
    left, top, width: 418, height: bottom - top,
    x: (left + 209 - paw[column]) * size,
    y: (baseline[row] - (bottom + top) / 2) * size,
    size,
  };
}

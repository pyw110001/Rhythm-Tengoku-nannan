import { HIT_WINDOW_MS, TRACK } from './rhythm.ts';
import type { BeatEvent, Difficulty } from './rhythm.ts';

export type Grade = 'perfect' | 'great' | 'good';
export type Rating = 'S' | 'A' | 'B' | 'C';
export const maxPoints = 100_000;
const points = { perfect: 100, great: 80, good: 50 };

export function gradeFor(errorMs: number): Grade {
  // Subtracting fractional beat timestamps may leave a few picoseconds of drift.
  const distance = Math.abs(errorMs);
  return distance <= 35 + 1e-8 ? 'perfect' : distance <= 65 + 1e-8 ? 'great' : 'good';
}

export function scoreBeats(events: readonly BeatEvent[]) {
  const counts = { perfect: 0, great: 0, good: 0, miss: 0, extra: 0 };
  const bins = Array<number>(21).fill(0);
  let combo = 0;
  let maxCombo = 0;
  let earned = 0;
  for (const { verdict, errorMs } of events) {
    if (verdict === 'hit' && errorMs !== null) {
      const grade = gradeFor(errorMs);
      counts[grade]++;
      earned += points[grade];
      maxCombo = Math.max(maxCombo, ++combo);
      const center = (bins.length - 1) / 2;
      const distance = Math.round(Math.abs(errorMs) * center / HIT_WINDOW_MS - 1e-8);
      bins[center + Math.sign(errorMs) * distance]++;
    } else {
      combo = 0;
      if (verdict === 'extra') {
        counts.extra++;
        earned -= 50;
      } else counts.miss++;
    }
  }
  const total = events.length - counts.extra;
  const score = total ? Math.round(maxPoints * Math.max(0, earned) / (100 * total)) : 0;
  const rating: Rating = score >= 95000 ? 'S' : score >= 85000 ? 'A' : score >= 70000 ? 'B' : 'C';
  return { counts, bins, combo, maxCombo, score, rating, total };
}

export type Score = ReturnType<typeof scoreBeats>;
export type PersonalBest = { score: number; improved: boolean };

const sessionBests = { easy: 0, advanced: 0 };

export function recordBest(mode: Difficulty, score: number): PersonalBest {
  const key = `mallow-workshop/best-v2/${TRACK.id}/${mode}`;
  let previous = sessionBests[mode];
  try {
    const saved = Number(localStorage.getItem(key));
    if (Number.isInteger(saved) && saved >= 0 && saved <= maxPoints) previous = Math.max(saved, previous);
    if (score > previous) localStorage.setItem(key, String(score));
  } catch {
    // Private contexts may allow play but reject storage.
  }
  sessionBests[mode] = Math.max(previous, score);
  return { score: sessionBests[mode], improved: score > previous };
}

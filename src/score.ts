import { HIT_WINDOW_MS, TRACK } from './rhythm.ts';
import type { BeatEvent, Difficulty } from './rhythm.ts';

export type Grade = 'perfect' | 'great' | 'good';
export type Rating = 'S' | 'A' | 'B' | 'C';
export type SceneId = 'workshop' | 'hill' | 'aerobics' | 'ski' | 'surf';
export interface SceneBest {
  score: number;
  rating: Rating;
  fc: boolean;
  ap: boolean;
}
export const maxPoints = 100_000;
const points = { perfect: 100, great: 80, good: 50 };

export function ratingFor(score: number): Rating {
  return score >= 95000 ? 'S' : score >= 85000 ? 'A' : score >= 70000 ? 'B' : 'C';
}

// Symmetric rounding keeps early and late hits equally visible at each window size.
export function addTiming(bins: number[], errorMs: number, windowMs: number) {
  const center = (bins.length - 1) / 2;
  const distance = Math.round(Math.abs(errorMs) * center / windowMs - 1e-8);
  bins[center + Math.sign(errorMs) * Math.min(center, distance)]++;
}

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
      addTiming(bins, errorMs, HIT_WINDOW_MS);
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
  const rating: Rating = ratingFor(score);
  return { counts, bins, combo, maxCombo, score, rating, total };
}

export type Score = ReturnType<typeof scoreBeats>;
export type PersonalBest = { score: number; improved: boolean };

const sessionBests = { easy: 0, advanced: 0 };

export function recordBest(mode: Difficulty, score: number): PersonalBest {
  // The new hold chart has its own record. Keep classic scores intact.
  const version = mode === 'advanced' ? 'v3' : 'v2';
  const key = `mallow-workshop/best-${version}/${TRACK.id}/${mode}`;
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

const ALL_SCENES: readonly SceneId[] = ['workshop', 'hill', 'aerobics', 'ski', 'surf'];
const ALL_MODES: readonly Difficulty[] = ['easy', 'advanced'];
const SCENE_BEST_PREFIX = 'mallow-town/best-v1/';

const memorySceneBests = new Map<string, SceneBest>();
let lastSceneStorageRef: Storage | null = null;

function sceneBestKey(scene: SceneId, mode: Difficulty): string {
  return `${SCENE_BEST_PREFIX}${scene}/${mode}`;
}

function getScoreStorage(): Storage | null {
  try {
    const storage = globalThis.localStorage;
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      if (lastSceneStorageRef !== null) {
        memorySceneBests.clear();
        lastSceneStorageRef = null;
      }
      return null;
    }
    if (storage !== lastSceneStorageRef) {
      memorySceneBests.clear();
      lastSceneStorageRef = storage;
    }
    return storage;
  } catch {
    if (lastSceneStorageRef !== null) {
      memorySceneBests.clear();
      lastSceneStorageRef = null;
    }
    return null;
  }
}

function normalizeScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.max(0, Math.min(maxPoints, Math.round(score)));
}

function parseSceneBest(raw: string | null | undefined): SceneBest | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SceneBest> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const score = Number(parsed.score);
    if (!Number.isInteger(score) || score < 0 || score > maxPoints) return null;
    const ap = parsed.ap === true;
    const fc = parsed.fc === true || ap;
    return { score, rating: ratingFor(score), fc, ap };
  } catch {
    return null;
  }
}

function readLegacyWorkshopBest(storage: Storage, mode: Difficulty): SceneBest | null {
  const versions = mode === 'advanced' ? ['v3', 'v2'] : ['v2'];
  for (const version of versions) {
    const candidates = [
      `mallow-workshop/best-${version}/${TRACK.id}/${mode}`,
      `mallow-workshop/best-${version}/${mode}`,
    ];
    for (const key of candidates) {
      try {
        const raw = storage.getItem(key);
        if (typeof raw !== 'string' || raw.trim() === '') continue;
        const saved = Number(raw);
        if (Number.isInteger(saved) && saved >= 0 && saved <= maxPoints) {
          return { score: saved, rating: ratingFor(saved), fc: false, ap: false };
        }
      } catch {
        // Ignore storage read errors.
      }
    }
  }
  return null;
}

function mergeSceneBest(a: SceneBest | null, b: SceneBest | null): SceneBest | null {
  if (!a) return b ? { ...b } : null;
  if (!b) return { ...a };
  const score = Math.max(a.score, b.score);
  const ap = a.ap || b.ap;
  const fc = a.fc || b.fc || ap;
  return { score, rating: ratingFor(score), fc, ap };
}

export function getSceneBest(scene: SceneId, mode: Difficulty): SceneBest | null {
  const key = sceneBestKey(scene, mode);
  const storage = getScoreStorage();
  let stored: SceneBest | null = null;
  if (storage) {
    try {
      stored = parseSceneBest(storage.getItem(key));
    } catch {
      stored = null;
    }
    if (!stored && scene === 'workshop') {
      stored = readLegacyWorkshopBest(storage, mode);
    }
  }
  const inMemory = memorySceneBests.get(key) ?? null;
  return mergeSceneBest(stored, inMemory);
}

export function recordSceneBest(
  scene: SceneId,
  mode: Difficulty,
  score: number,
  fc = false,
  ap = false,
): { best: SceneBest; improved: boolean } {
  const key = sceneBestKey(scene, mode);
  const existing = getSceneBest(scene, mode);
  const normalized = normalizeScore(score);
  const nextAp = Boolean(ap);
  const nextFc = Boolean(fc) || nextAp;
  const bestScore = existing ? Math.max(existing.score, normalized) : normalized;
  const bestAp = (existing?.ap ?? false) || nextAp;
  const bestFc = (existing?.fc ?? false) || nextFc || bestAp;
  const best: SceneBest = {
    score: bestScore,
    rating: ratingFor(bestScore),
    fc: bestFc,
    ap: bestAp,
  };
  const improved = normalized > (existing?.score ?? 0);

  memorySceneBests.set(key, { ...best });
  const storage = getScoreStorage();
  if (storage) {
    try {
      storage.setItem(key, JSON.stringify(best));
    } catch {
      // Private contexts or quota limits may reject storage writes; keep in-memory fallback.
    }
  }
  return { best: { ...best }, improved };
}

export function getAllSceneBests(): Record<SceneId, Partial<Record<Difficulty, SceneBest>>> {
  const result = {} as Record<SceneId, Partial<Record<Difficulty, SceneBest>>>;
  for (const scene of ALL_SCENES) {
    const entry: Partial<Record<Difficulty, SceneBest>> = {};
    for (const mode of ALL_MODES) {
      const best = getSceneBest(scene, mode);
      if (best) entry[mode] = best;
    }
    result[scene] = entry;
  }
  return result;
}

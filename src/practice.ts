import type { Gesture } from './gestures.ts';
import { addTiming } from './score.ts';
import { HILL_GOOD_MS, HILL_DURATION_MS, HILL_TURNS, hillGestures } from './hill-rhythm.ts';
import { SPORTS, SPORT_GOOD_MS, sportGestures, type Sport } from './sports-rhythm.ts';

export type CourseName = 'hill' | Sport;
export type Selection = 'challenge' | 'practice' | number;

export interface Lesson {
  selection: Selection;
  first: number;
  until: number;
  firstNote: number;
  targets: readonly number[];
  notes: readonly Gesture[];
  startMs: number;
  endMs: number;
  label: string;
}

// Keep recording time absolute. The flower, gate and wave animations can then
// use exactly the same cue, gesture and sunset as the corresponding challenge.
export function courseFor(name: CourseName, advanced = false) {
  const hill = name === 'hill';
  const starts = hill ? HILL_TURNS.map(turn => turn.startMs) : SPORTS[name].bars;
  const notes = hill ? hillGestures(advanced) : sportGestures(name, advanced);
  const targets = notes.map(n => n.atMs);
  const duration = hill ? HILL_DURATION_MS : SPORTS[name].durationMs;
  const unit = hill ? '句' : '组';
  // Never split a two-bar relay. Fold a one-bar tail into its preceding drill.
  const cuts = hill ? [0, 4, 7, 11, 14, 17] : [0];
  if (!hill) {
    for (let i = 4; i <= starts.length - 2; i += 4) cuts.push(i);
  }
  function section(selection: Selection, first: number, until: number): Lesson {
    const startMs = first ? starts[first] : 0;
    const endMs = until === starts.length ? duration : starts[until] - 32;
    const firstNote = targets.findIndex(t => t >= startMs);
    const label = (first + 1) + '–' + until + unit;
    return {
      selection, first, until, startMs, endMs, label, firstNote,
      notes: notes.filter(n => n.atMs >= startMs && n.atMs < endMs),
      targets: targets.filter(t => t >= startMs && t < endMs),
    };
  }
  const parts = cuts.map((first, i) => section(i, first, cuts[i + 1] ?? starts.length));
  return {
    name, unit, starts, parts, advanced,
    practice: section('practice', 0, cuts[2]),
    challenge: section('challenge', 0, starts.length),
  };
}
export type Course = ReturnType<typeof courseFor>;

export function unitAt(course: Course, lesson: Lesson, ms: number) {
  let i = lesson.first;
  while (i + 1 < lesson.until && ms >= course.starts[i + 1]) i++;
  return i;
}

interface Result {
  verdict: 'perfect' | 'good' | 'miss' | 'extra';
  deltaMs: number;
}

// Report only notes that belonged to this playback. A skipped passage never
// becomes a row of misses, even if the user chose the very last bars.
export function review(course: Course, lesson: Lesson, notes: readonly (Result | null)[],
                       extras: readonly { index: number }[] = []) {
  const hits = notes.filter((e): e is Result => e?.verdict === 'perfect' || e?.verdict === 'good');
  const windowMs = course.name === 'hill' ? HILL_GOOD_MS : SPORT_GOOD_MS;
  const bins = Array<number>(21).fill(0);
  for (const hit of hits) addTiming(bins, hit.deltaMs, windowMs);
  const mean = hits.length ? Math.round(hits.reduce((sum, e) => sum + e.deltaMs, 0) / hits.length) : null;
  const parts = course.parts.map(part => {
    const from = part.firstNote - lesson.firstNote;
    const count = part.targets.length;
    const played = from >= 0 && from + count <= notes.length;
    const results = played ? notes.slice(from, from + count) : [];
    const extra = extras.filter(e => e.index >= from && e.index < from + count).length;
    const perfect = results.filter(e => e?.verdict === 'perfect').length;
    const good = results.filter(e => e?.verdict === 'good').length;
    // Same relative weights as the sports judge, independent of section length.
    const accuracy = (perfect + .7 * good - .5 * extra) / count;
    return { part, played, hits: perfect + good, count, accuracy };
  });
  const played = parts.filter(p => p.played);
  const weakest = played.reduce((a, b) => a.accuracy <= b.accuracy ? a : b);
  return { parts, weakest, mean, bins, windowMs, hits: hits.length, perfect: hits.filter(e => e.verdict === 'perfect').length };
}

import { burst, note, Sustain, type Gesture } from './gestures.ts';

// Absolute times in the uncut Dandelion Hill recording. The median beat is for
// the count-in only. Run python scripts/prepare-hill.py --check to verify the map.
export const HILL_DURATION_MS = 72413.5;
export const HILL_BEAT_MS = 806;
const attacksMs = [
  [706, 1476, 2262, 3036], // 1
  [3842, 4622, 5414, 6198], // 2
  [6994, 7784, 8570, 9364], // 3
  [10158, 10948, 11740, 12540], // 4
  [13364, 14170, 14972, 15770], // 5
  [16586, 17388, 18198, 18988], // 6
  [19810, 20608, 21410, 22210], // 7
  [23024, 23824, 24632, 25446], // 8
  [26262, 27062, 27862, 28672], // 9
  [29490, 30274, 31086, 31896], // 10
  [32708, 33518, 34318, 35124], // 11
  [35930, 36738, 37542, 38348], // 12
  [39160, 39964, 40776, 41576], // 13
  [42388, 43194, 44012, 44808], // 14
  [45626, 46430, 47234, 48040], // 15
  [48846, 49662, 50472, 51266], // 16
  [52090, 52892, 53706, 54518], // 17
  [55326, 56130, 56952, 57752], // 18
  [58562, 59368, 60178, 60988], // 19
  [61810, 62620, 63438, 64314], // 20
  [65188, 66024, 66824, 67638], // 21
  [68448, 69286, 70192], // 22
] as const;

export interface HillTurn {
  index: number;
  startMs: number;
  endMs: number;
  beats: readonly number[];
  targetMs: number;
  handoffMs: number;
}

// Four short calls introduce the downbeat of bar 6. Bar 15's alternating accents
// lead to another strong downbeat at 16. Bar 22 leaves the full tail for the seeds.
const relayBars = new Set([5, 15, 21]);

function makeTurns(): HillTurn[] {
  const turns: HillTurn[] = [];
  for (let bar = 0; bar < attacksMs.length;) {
    const count = relayBars.has(bar + 1) ? 2 : 1;
    const beats: number[] = attacksMs.slice(bar, bar + count).flat();
    bar += count;
    if (bar === attacksMs.length) {
      // Only three attacks in the last bar. Extend the final interval once
      // for the resting pose. No cue or input is scheduled on this silent slot.
      beats.push(beats.at(-1)! * 2 - beats.at(-2)!);
    }
    const target = count * 2;
    turns.push({
      index: turns.length, startMs: beats[0], endMs: attacksMs[bar]?.[0] ?? HILL_DURATION_MS,
      beats, targetMs: beats[target], handoffMs: beats[target - 1],
    });
  }
  return turns;
}

export const HILL_TURNS: readonly HillTurn[] = makeTurns();

// Give the second puff its own measured beat. The long relays leave an extra
// beat between puffs. Every sustained breath lasts just one beat at most.
export function hillGestures(advanced: boolean): Gesture[] {
  return HILL_TURNS.flatMap(({ index, beats, targetMs }) => {
    if (advanced && [1, 4, 7, 10, 13, 16].includes(index)) {
      return burst(targetMs, beats[beats.length === 4 ? 3 : 6]);
    }
    if (advanced && [2, 5, 8, 11, 14, 17].includes(index)) {
      return [note(targetMs, beats[beats.length / 2 + 1])];
    }
    return [note(targetMs)];
  });
}

/** A turn includes its first beat. Clamp the count-in and the tail to the nearest turn. */
export function hillTurnAt(ms: number): HillTurn {
  let index = 0;
  while (index + 1 < HILL_TURNS.length && ms >= HILL_TURNS[index + 1].startMs) index++;
  return HILL_TURNS[index];
}

export const HILL_PERFECT_MS = 100;
export const HILL_GOOD_MS = 220;
// Wait for the detector to deliver a timestamped onset before showing a miss.
export const HILL_MISS_GRACE_MS = 140;

export interface HillEvent {
  index: number;
  verdict: 'perfect' | 'good' | 'miss' | 'extra';
  /** Song time of the corrected onset, or the reveal deadline for a miss. */
  timeMs: number;
  /** Signed onset error (negative is early). A miss has no onset and uses zero. */
  deltaMs: number;
}

/** A failed attempt can still be felt. It never spends the next opportunity. */
export function puffTiming(ms: number, turn: HillTurn, result: HillEvent | null) {
  if (result && result.verdict !== 'miss') return null;
  const delta = ms - turn.targetMs;
  if (delta < -HILL_GOOD_MS) return 'early';
  if (delta > HILL_GOOD_MS) return 'late';
  return null;
}

/** Onsets score once. A second puff in the same phrase gets its own result,
 * while event.index stays the absolute flower/animation index. */
export class HillJudge {
  readonly results: (HillEvent | null)[];
  readonly notes: readonly Gesture[];
  readonly sustain = new Sustain<HillEvent>();
  private readonly firstNote: number;
  private readonly untilNote: number;

  constructor(first = 0, until = HILL_TURNS.length, advanced = false) {
    this.notes = hillGestures(advanced);
    this.results = this.notes.map(() => null);
    this.firstNote = this.noteIndex(first);
    this.untilNote = this.noteIndex(until);
  }

  private noteIndex(turn: number) {
    const start = HILL_TURNS[turn]?.startMs ?? Infinity;
    return this.notes.filter(n => n.atMs < start).length;
  }

  timing(ms: number) {
    const turn = hillTurnAt(ms);
    const first = this.noteIndex(turn.index);
    const firstNote = this.notes[first];
    const second = this.notes[first + 1];
    const repeat = firstNote.run > 1 && ms > (firstNote.atMs + second.atMs) / 2;
    return puffTiming(ms, repeat ? { ...turn, targetMs: second.atMs } : turn, this.results[repeat ? first + 1 : first]);
  }

  blow(ms: number): HillEvent | null {
    if (!Number.isFinite(ms) || this.sustain.pending) return null;
    const i = this.notes.findIndex(n => Math.abs(ms - n.atMs) <= HILL_GOOD_MS);
    if (i < this.firstNote || i >= this.untilNote || this.results[i]) return null;
    const deltaMs = ms - this.notes[i].atMs;
    const verdict = Math.abs(deltaMs) <= HILL_PERFECT_MS ? 'perfect' : 'good';
    const event: HillEvent = { index: hillTurnAt(ms).index, verdict, timeMs: ms, deltaMs };
    if (!this.sustain.accept(this.notes[i], event, ms)) this.results[i] = event;
    return event;
  }

  /** Use the last actual wind sample for the duration, not the detector's
   * debounced 'active' flag. Allow a short dropout before calling a break. */
  advance(ms: number, lastWindMs = ms): HillEvent | null {
    if (Number.isNaN(ms)) return null;
    let latest: HillEvent | null = null;
    const outcome = this.sustain.settle(Math.min(lastWindMs, ms), ms - lastWindMs >= 135, ms);
    if (outcome) {
      const { event, ok, timeMs } = outcome;
      latest = { ...event, timeMs, verdict: ok ? event.verdict : 'miss' };
      this.results[this.notes.indexOf(outcome.note)] = latest;
    }
    for (let i = this.firstNote; i < this.untilNote; i++) {
      const n = this.notes[i];
      const timeMs = n.atMs + HILL_GOOD_MS + HILL_MISS_GRACE_MS;
      if (ms < timeMs) break;
      if (this.results[i] || this.sustain.pending?.note === n) continue;
      latest = { index: hillTurnAt(n.atMs).index, verdict: 'miss', timeMs, deltaMs: 0 };
      this.results[i] = latest;
    }
    return latest;
  }

  rewind(turnIndex: number): void {
    this.sustain.reset();
    this.results.fill(null, this.noteIndex(Math.max(0, turnIndex)));
  }
}

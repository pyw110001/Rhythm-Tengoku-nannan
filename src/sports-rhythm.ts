import { HILL_BEAT_MS, HILL_DURATION_MS, HILL_TURNS } from './hill-rhythm.ts';
import { burst, note, Sustain, type Gesture } from './gestures.ts';
import { sportTracks } from './sports-tracks.ts';

export type Sport = 'aerobics' | 'ski' | 'surf';
export interface SportChart {
  beats: readonly number[];
  targets: readonly number[];
  bars: readonly number[];
  durationMs: number;
  beatMs: number;
  track: Sport | 'hill';
}

// The two new recordings open with a short pickup inside the last count.
export function sportDownbeat(chart: SportChart, fromMs: number) {
  return chart.track === 'hill' || fromMs > 0 ? fromMs : chart.beats[0];
}

// The hill's last fourth beat is an animation hold. Only the 87 measured
// attacks belong in the sports timeline, including both bars of each relay.
const surfBeats = HILL_TURNS.flatMap(turn => turn.beats).slice(0, -1);

function chart(sport: Sport, reply: number[]): SportChart {
  const master = sportTracks[sport];
  if (!master.available) throw new Error('曲目尚未安装');
  const beats: readonly number[] = master.beats;
  return {
    track: sport, beats, durationMs: master.durationMs, beatMs: master.beatMs,
    bars: beats.filter((_, i) => i % 4 === 0),
    targets: beats.filter((_, i) => reply.includes(i % 4)),
  };
}

export const SPORTS: Record<Sport, SportChart> = {
  aerobics: chart('aerobics', [2, 3]),
  ski: chart('ski', [1, 3]),
  surf: sportTracks.surf.available ? chart('surf', [2]) : {
    beats: surfBeats,
    targets: surfBeats.filter((_, i) => i % 4 === 2),
    bars: surfBeats.filter((_, i) => i % 4 === 0),
    durationMs: HILL_DURATION_MS,
    beatMs: HILL_BEAT_MS,
    track: 'hill',
  },
};

// Bars are arranged against the measured attacks of the installed recording.
// Half-beats interpolate only the enclosing pair, never a nominal song BPM.
export function sportGestures(sport: Sport, advanced: boolean): Gesture[] {
  const { beats, targets, bars } = SPORTS[sport];
  if (!advanced) return targets.map(t => note(t));
  const half = (a: number, b: number) => (a + b) / 2;
  return bars.flatMap((_, bar): Gesture[] => {
    const [, two, three, four, next] = beats.slice(4 * bar, 4 * bar + 5);
    const final = bar === bars.length - 1;
    if (sport === 'aerobics') {
      // The buddies always get beats one and two. Answer with paw flurries
      // and alternate short stretches with a full beat on the mat.
      if (!bar || final) return burst(three, four);
      if ([2, 6, 9, 14].includes(bar)) return [note(three, half(three, four)), note(four)];
      if ([4, 8, 12, 15].includes(bar)) return [note(three), note(four, half(half(four, next), next))];
      if ([5, 10, 13].includes(bar)) return burst(three, half(three, four), four, half(four, next));
      return burst(three, half(three, four), four);
    }
    if (sport === 'ski') {
      // Take off on the second beat and land on the third before the fourth-beat gate.
      if (!bar || final) return [note(two), note(four)];
      if ([2, 5, 8, 11, 14].includes(bar)) return [note(two, three), note(four)];
      if ([4, 9, 13].includes(bar)) return [...burst(two, half(two, three), three), note(four, half(half(four, next), next))];
      if ([3, 7, 12].includes(bar)) return burst(two, three, half(three, four), four);
      return burst(two, three, four);
    }
    // Leave space for the last three flower jumps and the recording's tail.
    if (!bar || bar >= bars.length - 3) return [note(three)];
    if ([2, 5, 9, 13, 17].includes(bar)) return [note(three, four)];
    if ([4, 8, 12, 16].includes(bar)) return [...burst(two, half(two, three)), note(three, four)];
    if ([3, 7, 11, 15].includes(bar)) return burst(two, three, four);
    return burst(three, half(three, four), four);
  });
}

export type SportGrade = 'perfect' | 'good' | 'miss' | 'extra';
export interface SportEvent {
  index: number;
  verdict: SportGrade;
  timeMs: number;
  deltaMs: number;
}

export const SPORT_PERFECT_MS = 70;
export const SPORT_GOOD_MS = 160;

export class SportJudge {
  readonly results: (SportEvent | null)[];
  readonly extras: SportEvent[] = [];
  private readonly targets: readonly number[];

  readonly sustain = new Sustain<SportEvent>();
  readonly notes: readonly Gesture[];

  constructor(chart: Pick<SportChart, 'targets'> & { notes?: readonly Gesture[] }) {
    this.targets = chart.targets;
    this.notes = chart.notes ?? this.targets.map(t => note(t));
    this.results = this.targets.map(() => null);
  }

  /** Use the calibrated song clock. A duplicate belongs to the same target,
   * even when the following target is still open. */
  tap(ms: number): SportEvent {
    if (!Number.isFinite(ms) || !this.targets.length) {
      return { index: -1, verdict: 'extra', timeMs: 0, deltaMs: 0 };
    }
    let index = 0;
    while (index + 1 < this.targets.length && ms > (this.targets[index] + this.targets[index + 1]) / 2) index++;
    const deltaMs = ms - this.targets[index];
    const distance = Math.abs(deltaMs);
    const verdict = this.sustain.pending || this.results[index] || distance > SPORT_GOOD_MS
      ? 'extra' : distance <= SPORT_PERFECT_MS ? 'perfect' : 'good';
    const event: SportEvent = { index, verdict, timeMs: ms, deltaMs };
    if (verdict === 'extra') this.extras.push(event);
    else if (!this.sustain.accept(this.notes[index], event, ms)) this.results[index] = event;
    return event;
  }

  release(ms: number): SportEvent | null {
    return this.settle(ms, true);
  }

  private settle(ms: number, release = false) {
    const outcome = this.sustain.settle(ms, release);
    if (!outcome) return null;
    const { event, ok, timeMs } = outcome;
    const result: SportEvent = { ...event, timeMs, verdict: ok ? event.verdict : 'miss' };
    this.results[event.index] = result;
    return result;
  }

  /** Settle every expired window after a stalled frame, showing only the latest. */
  advance(ms: number): SportEvent | null {
    if (!Number.isFinite(ms)) return null;
    let latest = this.settle(ms);
    for (let index = 0; index < this.targets.length; index++) {
      const timeMs = this.targets[index] + SPORT_GOOD_MS;
      if (ms <= timeMs) break;
      if (this.results[index] || this.sustain.pending?.event.index === index) continue;
      latest = { index, verdict: 'miss', timeMs, deltaMs: 0 };
      this.results[index] = latest;
    }
    return latest;
  }

  /** Replay a bar from its measured downbeat without erasing earlier penalties. */
  rewind(fromMs: number, extrasFromMs = fromMs): void {
    this.sustain.reset();
    const first = this.targets.findIndex(target => target >= fromMs);
    if (first >= 0) this.results.fill(null, first);
    for (let i = this.extras.length - 1; i >= 0; i--) {
      if (this.extras[i].timeMs >= extrasFromMs) this.extras.splice(i, 1);
    }
  }
}

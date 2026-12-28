import { burst, note, Sustain, type Gesture } from './gestures.ts';
import { attacksMs, TRACK_DURATION_MS, tripletsMs } from './moonlit.ts';

export const TRACK = { id: 'moonlit-paws', title: '月光猫步' } as const;
// The nominal tempo drives the count-in and animation lengths only.
export const BPM = 80;
export const BEAT_MS = 60_000 / BPM;
export const BAR_MS = BEAT_MS * 4;
export const COUNT_IN_BEATS = 4;
export const HIT_WINDOW_MS = 100;
export const MISS_GRACE_MS = 150;
export const MAX_CALIBRATION_MS = 180;
// Keep the same short lead-in before the first bass note on every seek and drill.
export function barStartMs(bar: number): number {
  return bar === attacksMs.length + 1 ? TRACK_DURATION_MS : attacksMs[bar - 1][0] - attacksMs[0][0];
}

export const calibrationTimes = attacksMs.slice(0, 3).flat();
export const CALIBRATION_DURATION_MS = barStartMs(4);
export const CALIBRATION_BEATS = calibrationTimes.length;

export const PATTERNS = ['pair', 'bar', 'stop', 'fill'] as const;
export type Pattern = typeof PATTERNS[number];
export type Difficulty = 'easy' | 'advanced';

export interface Turn {
  pattern: Pattern;
  startMs: number;
  endMs: number;
  callMs: readonly number[];
  targetsMs: readonly number[];
  handoffMs: number;
  restMs?: number;
  openMs: number;
  closeMs: number;
}

export interface Phrase {
  index: number;
  pattern: Pattern;
  startMs: number;
  endMs: number;
  turns: readonly Turn[];
}

export interface Chart {
  phrases: readonly Phrase[];
  sourceStartMs: number;
  durationMs: number;
}

// Each row is a window. Bar numbers refer to the game edit, starting at 1.
// A short call is answered inside the bar. Long calls use the next bar's own attacks.
type WindowSpec = readonly [pattern: Pattern, bar: number, secondBar?: number];
const arrangement: readonly WindowSpec[] = [
  ['pair', 1], ['pair', 2], ['pair', 3], ['pair', 4],
  ['bar', 5], ['bar', 7],
  ['fill', 9], ['fill', 10],                    // two evenly spaced triplets per bar
  ['stop', 11],                                 // leave the fourth beat to the brushes
  ['pair', 13, 14], ['fill', 15, 16],
  ['fill', 17], ['pair', 18],
  ['bar', 19], ['pair', 21, 22],
  ['stop', 23],                                 // let the final chord ring
];

function makeTurn(pattern: Pattern, bar: number, sourceStart: number): Turn {
  const local = (at: number) => at - sourceStart;
  const startMs = local(barStartMs(bar));
  const long = pattern === 'bar' || pattern === 'stop';
  const endMs = local(barStartMs(bar + (long ? 2 : 1)));
  const here = attacksMs[bar - 1];
  let call: readonly number[], reply: readonly number[], restMs: number | undefined;
  if (long) {
    const next = attacksMs[bar];
    const count = pattern === 'stop' ? 3 : 4;
    call = here.slice(0, count);
    reply = next.slice(0, count);
    if (pattern === 'stop') restMs = local(next[3]);
  } else if (pattern === 'fill') {
    const [a, b, c, d] = tripletsMs[bar];
    call = [here[0], a, b];
    reply = [here[2], c, d];
  } else {
    call = here.slice(0, 2);
    reply = here.slice(2);
  }

  const callMs = call.map(local);
  const targetsMs = reply.map(local);
  // Allow the last stroke to rebound before the cue switches sides.
  const handoffMs = targetsMs[0] - BEAT_MS * (pattern === 'fill' ? 0.44 : 0.65);
  return { pattern, startMs, endMs, callMs, targetsMs, handoffMs, restMs,
    openMs: targetsMs[0] - HIT_WINDOW_MS, closeMs: (restMs ?? targetsMs.at(-1)!) + HIT_WINDOW_MS };
}

// Practice is a contiguous slice of the same recording and chart, with a local clock.
function compileChart(windows: readonly WindowSpec[], easy = false): Chart {
  const sourceStartMs = barStartMs(windows[0][1]);
  const phrases = windows.map(([part, bar, secondBar], index): Phrase => {
    const pattern = easy && part === 'fill' ? 'pair' : part;
    const turns = [makeTurn(pattern, bar, sourceStartMs)];
    if (secondBar) turns.push(makeTurn(pattern, secondBar, sourceStartMs));
    return { index, pattern, startMs: turns[0].startMs, endMs: turns.at(-1)!.endMs, turns };
  });
  return { phrases, sourceStartMs, durationMs: phrases.at(-1)!.endMs };
}

export const CHALLENGE = compileChart(arrangement);
export const EASY_CHALLENGE = compileChart(arrangement, true);
export const PRACTICE = compileChart(arrangement.slice(0, 6));
export const PRACTICE_PAIR = compileChart(arrangement.slice(0, 4));
export const PRACTICE_BAR = compileChart(arrangement.slice(4, 6));
export const PRACTICE_ADVANCED = compileChart(arrangement.slice(5, 8));
export const PRACTICE_FILL = compileChart(arrangement.slice(10, 12));
export const PRACTICE_STOP = compileChart(arrangement.slice(8, 9));

/** Keep every recorded reply attack. Stretch selected notes into the gap
 * before the next beat. Derive the pattern from the source bar so drills
 * teach exactly the same movements as a full round. */
export function workshopGestures(chart: Chart, advanced: boolean) {
  return chart.phrases.flatMap(({ turns }) => turns.flatMap(turn => {
    const targets = turn.targetsMs;
    if (!advanced) return targets.map(t => note(t));
    const bar = attacksMs.findIndex(([t]) => t - attacksMs[0][0] === chart.sourceStartMs + turn.startMs) + 1;
    if (turn.pattern === 'bar') {
      return [note(targets[0]), note(targets[1], (targets[1] + 2 * targets[2]) / 3), ...burst(...targets.slice(2))];
    }
    if (turn.pattern === 'stop') {
      return [...burst(...targets.slice(0, 2)), note(targets[2], turn.restMs!)];
    }
    if (turn.pattern === 'pair' && [2, 4, 13, 18, 22].includes(bar)) {
      return [note(targets[0]), note(targets[1], turn.endMs - 165)];
    }
    return burst(...targets);
  }));
}

export function phraseAt(chart: Chart, timeMs: number): Phrase | null {
  return chart.phrases.find((phrase) => timeMs >= phrase.startMs && timeMs < phrase.endMs) ?? null;
}

export function turnAt(phrase: Phrase, timeMs: number): Turn | undefined {
  return phrase.turns.find((turn) => timeMs >= turn.startMs && timeMs < turn.endMs);
}

export type Verdict = 'hit' | 'miss' | 'extra';

export interface ReplyOutcome {
  missedIndices: readonly number[];
  extraCount: number;
}

export interface Decision {
  phrase: Phrase;
  verdict: Verdict;
  replies: readonly ReplyOutcome[];
}

type PressDecision = { turn: Turn } & (
  { verdict: 'hit'; errorMs: number; targetIndex: number }
  | { verdict: 'extra'; errorMs: null }
);

export type VerdictCounts = Record<Verdict, number>;

export function summarize(decisions: readonly (Decision | null)[]) {
  const total: VerdictCounts = { hit: 0, miss: 0, extra: 0 };
  const patterns: Record<Pattern, VerdictCounts> = { pair: { ...total }, bar: { ...total }, stop: { ...total }, fill: { ...total } };
  for (const decision of decisions) {
    if (!decision) continue;
    total[decision.verdict] += 1;
    patterns[decision.phrase.pattern][decision.verdict] += 1;
  }
  return { total, patterns };
}

export function phraseCount(counts: VerdictCounts): number {
  return Object.values(counts).reduce((sum, value) => sum + value, 0);
}

export function reviewPattern(patterns: Record<Pattern, VerdictCounts>): Pattern {
  // Ties favor the patterns with more varied timing.
  let chosen: Pattern = 'fill';
  let worst = -1;
  for (const pattern of ['fill', 'stop', 'bar', 'pair'] as const) {
    const attempts = phraseCount(patterns[pattern]);
    const errorRate = attempts ? 1 - patterns[pattern].hit / attempts : -1;
    if (errorRate <= worst) continue;
    chosen = pattern;
    worst = errorRate;
  }
  return chosen;
}

interface ReplyAttempt {
  matched: Map<number, number>;
  broken: Set<number>;
  extras: number[];
}

export interface BeatEvent {
  atMs: number;
  verdict: Verdict;
  errorMs: number | null;
}

export class Judge {
  readonly chart: Chart;
  readonly decisions: (Decision | null)[];
  private offsetMs: number;
  readonly notes: readonly Gesture[];
  readonly sustain = new Sustain<{ turn: Turn; index: number; errorMs: number }>();
  private readonly attempts = new Map<Turn, ReplyAttempt>();
  private nextClose = 0;
  private events: BeatEvent[] = [];
  private nextRefresh = -Infinity;

  constructor(chart: Chart, offsetMs = 0, advanced = false) {
    this.notes = workshopGestures(chart, advanced);
    this.chart = chart;
    this.offsetMs = offsetMs;
    this.decisions = chart.phrases.map(() => null);
    for (const { turns } of chart.phrases) {
      for (const turn of turns) {
        this.attempts.set(turn, { matched: new Map(), broken: new Set(), extras: [] });
      }
    }
  }

  get hits(): number {
    return this.decisions.filter((decision) => decision?.verdict === 'hit').length;
  }

  /** Replay a whole phrase, including both turns of a relay. Prior errors stay calibrated as played. */
  rewind(phrase: Phrase, offsetMs: number): void {
    this.sustain.reset();
    this.advance(phrase.startMs);
    this.offsetMs = offsetMs;
    this.nextClose = phrase.index;
    this.decisions.fill(null, phrase.index);
    for (const [turn, attempt] of this.attempts) {
      if (turn.startMs < phrase.startMs) continue;
      attempt.matched.clear();
      attempt.broken.clear();
      attempt.extras.length = 0;
    }
    this.nextRefresh = -Infinity;
  }

  /** The HUD and the final score share this ordered timeline. Rebuild only on input or a deadline. */
  beats(songMs: number): readonly BeatEvent[] {
    const time = songMs - this.offsetMs;
    if (time < this.nextRefresh) return this.events;
    this.nextRefresh = Infinity;
    const events: BeatEvent[] = [];
    for (const phrase of this.chart.phrases) {
      for (const turn of phrase.turns) {
        const { matched, extras, broken } = this.attempts.get(turn)!;
        // A later hit already belongs to a new combo if an earlier note was skipped,
        // even when that earlier note is still within its event-delivery grace period.
        let laterHit = false;
        for (let index = turn.targetsMs.length - 1; index >= 0; index--) {
          const target = turn.targetsMs[index];
          const errorMs = matched.get(index);
          const closes = target + HIT_WINDOW_MS + MISS_GRACE_MS;
          if (this.sustain.pending?.note.atMs === target) continue;
          if (errorMs !== undefined) {
            events.push({ atMs: target + errorMs, verdict: 'hit', errorMs });
            laterHit = true;
          } else if (broken.has(index) || laterHit || time >= closes || this.decisions[phrase.index]) {
            events.push({ atMs: target, verdict: 'miss', errorMs: null });
          } else {
            this.nextRefresh = Math.min(this.nextRefresh, closes);
          }
        }
        for (const atMs of extras) events.push({ atMs, verdict: 'extra', errorMs: null });
      }
    }
    this.events = events.sort((a, b) => a.atMs - b.atMs);
    return this.events;
  }

  replyNote(turn: Turn, index: number, songMs: number): 'hit' | 'miss' | null {
    const attempt = this.attempts.get(turn);
    if (!attempt) return null;
    if (attempt.matched.has(index)) return 'hit';
    if (attempt.broken.has(index)) return 'miss';
    if (this.sustain.pending?.note.atMs === turn.targetsMs[index]) return null;
    // Give a delayed key event the same grace as the phrase judgement.
    const closes = turn.targetsMs[index] + HIT_WINDOW_MS + MISS_GRACE_MS;
    return songMs - this.offsetMs >= closes ? 'miss' : null;
  }

  tap(songMs: number): PressDecision | null {
    const correctedMs = songMs - this.offsetMs;
    for (const phrase of this.chart.phrases) {
      if (this.decisions[phrase.index]) continue;
      const turn = phrase.turns.find(({ openMs, closeMs }) =>
        correctedMs >= openMs && correctedMs <= closeMs);
      if (turn) return this.recordTap(turn, correctedMs);
    }
    return null;
  }

  private recordTap(turn: Turn, correctedMs: number): PressDecision {
    this.nextRefresh = -Infinity;
    const attempt = this.attempts.get(turn)!;
    const note = turn.targetsMs.findIndex((target) =>
      correctedMs >= target - HIT_WINDOW_MS && correctedMs <= target + HIT_WINDOW_MS);
    if (note >= 0 && !attempt.matched.has(note) && !attempt.broken.has(note) && !this.sustain.pending) {
      const errorMs = correctedMs - turn.targetsMs[note];
      const action = this.notes.find(n => n.atMs === turn.targetsMs[note])!;
      if (!this.sustain.accept(action, { turn, index: note, errorMs }, correctedMs)) {
        attempt.matched.set(note, errorMs);
      }
      return { turn, verdict: 'hit', targetIndex: note, errorMs };
    }
    attempt.extras.push(correctedMs);
    return { turn, verdict: 'extra', errorMs: null };
  }

  release(songMs: number) {
    this.settle(songMs - this.offsetMs, true);
  }

  private settle(ms: number, release = false) {
    const outcome = this.sustain.settle(ms, release);
    if (!outcome) return;
    const { turn, index, errorMs } = outcome.event;
    const attempt = this.attempts.get(turn)!;
    if (outcome.ok) attempt.matched.set(index, errorMs);
    else attempt.broken.add(index);
    this.nextRefresh = -Infinity;
  }

  advance(songMs: number): Decision[] {
    const correctedMs = songMs - this.offsetMs;
    this.settle(correctedMs);
    const finished: Decision[] = [];
    while (this.nextClose < this.chart.phrases.length) {
      const phrase = this.chart.phrases[this.nextClose];
      if (correctedMs < phrase.turns.at(-1)!.closeMs + MISS_GRACE_MS) break;
      if (this.sustain.pending && phrase.turns.includes(this.sustain.pending.event.turn)) break;
      this.nextClose += 1;
      const replies = phrase.turns.map((turn): ReplyOutcome => {
        const { matched, extras } = this.attempts.get(turn)!;
        return { missedIndices: turn.targetsMs.flatMap((_, index) => matched.has(index) ? [] : [index]), extraCount: extras.length };
      });
      const verdict = replies.some(({ extraCount }) => extraCount > 0) ? 'extra'
        : replies.some(({ missedIndices }) => missedIndices.length > 0) ? 'miss' : 'hit';
      const decision: Decision = { phrase, verdict, replies };
      this.decisions[phrase.index] = decision;
      this.nextRefresh = -Infinity;
      finished.push(decision);
    }
    return finished;
  }
}

export interface OutputAnchor {
  contextTime: number;
  performanceTime: number;
}

export function songTimeMs(eventMs: number, startSeconds: number, anchor: OutputAnchor): number {
  return (anchor.contextTime - startSeconds) * 1000 + eventMs - anchor.performanceTime;
}

export function calibrationOffset(taps: readonly number[]): number | null {
  const offsets = new Map<number, number>();
  for (const time of taps) {
    const beat = calibrationTimes.findIndex(at => Math.abs(time - at) <= BEAT_MS * 0.45);
    if (beat < 0) continue;
    const offset = time - calibrationTimes[beat];
    if (!offsets.has(beat)) offsets.set(beat, offset);
  }
  if (offsets.size < 8) return null;
  const sorted = [...offsets.values()].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
  return Math.round(Math.max(-MAX_CALIBRATION_MS, Math.min(MAX_CALIBRATION_MS, median)));
}

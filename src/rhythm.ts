export const BPM = 110;
export const BEAT_MS = 60_000 / BPM;
export const BAR_MS = BEAT_MS * 4;
export const COUNT_IN_BEATS = 4;
export const HIT_WINDOW_MS = 100;
export const MISS_GRACE_MS = 150;
export const CALIBRATION_BEATS = 12;
export const MAX_CALIBRATION_MS = 180;

export const PATTERNS = ['A', 'B', 'echo', 'relay'] as const;
export type Pattern = typeof PATTERNS[number];
export type Difficulty = 'easy' | 'advanced';
type ReplySection = 'transition' | 'climax' | 'finale';
type ReplySpec = { beats: readonly number[]; demonstration?: boolean; guided?: boolean };
type SingleSpec = { pattern: 'A' | 'B'; demonstration?: boolean };
type PhraseSpec = SingleSpec
  | (ReplySpec & { pattern: 'echo'; section: ReplySection })
  | { pattern: 'relay'; section: ReplySection; rounds: readonly ReplySpec[] };

interface TurnTiming {
  demonstration: boolean;
  startMs: number;
  answerMs: number;
  endMs: number;
  cuesMs: readonly number[];
  targetsMs: readonly number[];
  openMs: number;
  closeMs: number;
}

export interface SingleTurn extends TurnTiming {
  pattern: 'A' | 'B';
}

export interface ReplyTurn extends TurnTiming {
  pattern: 'echo' | 'relay';
  handoffMs: number;
  guided: boolean;
}

export type Turn = SingleTurn | ReplyTurn;

export interface Phrase {
  index: number;
  pattern: Pattern;
  section: 'foundation' | 'syncopated' | ReplySection;
  startMs: number;
  endMs: number;
  turns: readonly Turn[];
}

export interface Chart {
  phrases: readonly Phrase[];
  durationMs: number;
}

function replyTurn(pattern: ReplyTurn['pattern'], spec: ReplySpec, measure: number): ReplyTurn {
  const startMs = measure * BAR_MS;
  const short = pattern === 'relay';
  const answerMs = short ? startMs + 2 * BEAT_MS : (measure + 1) * BAR_MS;
  const handoffMs = short ? startMs + 1.25 * BEAT_MS : answerMs - BEAT_MS;
  const cuesMs = spec.beats.map((beat) => startMs + beat * BEAT_MS);
  const targetsMs = spec.beats.map((beat) => answerMs + beat * BEAT_MS);
  return {
    pattern, demonstration: spec.demonstration ?? false, guided: spec.guided ?? false, startMs, answerMs, handoffMs,
    endMs: (measure + (short ? 1 : 2)) * BAR_MS, cuesMs, targetsMs,
    openMs: Math.min(answerMs, targetsMs[0] - HIT_WINDOW_MS),
    closeMs: targetsMs[targetsMs.length - 1] + HIT_WINDOW_MS,
  };
}

function compileChart(specs: readonly PhraseSpec[]): Chart {
  let measure = 0;
  const phrases = specs.map((spec, index): Phrase => {
    const { pattern } = spec;
    const startMs = measure * BAR_MS;
    if (pattern === 'echo' || pattern === 'relay') {
      const turns = pattern === 'echo' ? [replyTurn(pattern, spec, measure)]
        : spec.rounds.map((round, offset) => replyTurn(pattern, round, measure + offset));
      measure += pattern === 'echo' ? 2 : turns.length;
      return { index, pattern, section: spec.section, startMs, endMs: measure * BAR_MS, turns };
    }
    measure += 1;
    const endMs = measure * BAR_MS;
    const secondCueMs = startMs + BEAT_MS * (pattern === 'A' ? 1 : 1.5);
    const targetMs = secondCueMs + BEAT_MS;
    const turn: SingleTurn = {
      pattern, demonstration: spec.demonstration ?? false, startMs, endMs,
      answerMs: targetMs, cuesMs: [startMs, secondCueMs], targetsMs: [targetMs],
      openMs: secondCueMs, closeMs: targetMs + BEAT_MS / 2,
    };
    return { index, pattern, section: pattern === 'A' ? 'foundation' : 'syncopated', startMs, endMs, turns: [turn] };
  });
  return { phrases, durationMs: measure * BAR_MS };
}

function practiceGroup(pattern: 'A' | 'B'): SingleSpec[] {
  return Array.from({ length: 4 }, (_, index) => ({ pattern, demonstration: index === 0 }));
}

const basics = practiceGroup('A');
const halfBeats = practiceGroup('B');
export const PRACTICE = compileChart([...basics, ...halfBeats]);
export const PRACTICE_A = compileChart(basics);
export const PRACTICE_B = compileChart(halfBeats);

const echoPatterns = [
  [0, 1], [0, 0.5], [0, 1.5], [0, 0.5, 1.5],
  [0, 1, 1.5], [0, 0.75, 1.5], [0.5, 1, 2], [0, 0.5, 2],
] as const;

export const PRACTICE_ECHO = compileChart([0, 3, 5, 6].flatMap((index): PhraseSpec[] => [
  { pattern: 'echo', beats: echoPatterns[index], section: 'transition', demonstration: true },
  { pattern: 'echo', beats: echoPatterns[index], section: 'transition' },
]));

const closePair = [0, 0.5] as const;
const sprungPair = [0, 0.75] as const;
const easyGaps = [1, 1, 2, 2, 1, 2, 1, 2] as const;
const singleOpening = [
  ...basics.map(({ pattern }): PhraseSpec => ({ pattern })),
  ...halfBeats.map(({ pattern }): PhraseSpec => ({ pattern })),
];

export const PRACTICE_RELAY = compileChart([closePair, sprungPair].map((beats) => ({
  pattern: 'relay', section: 'transition', rounds: [{ beats, demonstration: true }, { beats }],
})));

export const PRACTICE_EASY_ECHO = compileChart([1, 2].flatMap((gap): PhraseSpec[] => [
  { pattern: 'echo', section: 'transition', beats: [0, gap], demonstration: true },
  { pattern: 'echo', section: 'transition', beats: [0, gap] },
]));

export const EASY_CHALLENGE = compileChart([
  ...singleOpening,
  ...easyGaps.map((gap, index): PhraseSpec => ({
    pattern: 'echo', beats: [0, gap], section: index < 2 ? 'transition' : index < 6 ? 'climax' : 'finale',
  })),
]);

export const CHALLENGE = compileChart([
  ...singleOpening,
  { pattern: 'echo', beats: echoPatterns[0], section: 'transition', guided: true },
  { pattern: 'echo', beats: closePair, section: 'transition', guided: true },
  { pattern: 'echo', beats: echoPatterns[2], section: 'climax', guided: true },
  { pattern: 'relay', section: 'climax', rounds: [{ beats: closePair, demonstration: true }, { beats: closePair, guided: true }] },
  { pattern: 'echo', beats: echoPatterns[5], section: 'climax', guided: true },
  { pattern: 'relay', section: 'climax', rounds: [{ beats: sprungPair }, { beats: [0] }] },
  { pattern: 'echo', beats: echoPatterns[6], section: 'finale' },
  { pattern: 'relay', section: 'finale', rounds: [{ beats: sprungPair }, { beats: closePair }] },
]);

export function phraseAt(chart: Chart, timeMs: number): Phrase | null {
  return chart.phrases.find((phrase) => timeMs >= phrase.startMs && timeMs < phrase.endMs) ?? null;
}

export function turnAt(phrase: Phrase, timeMs: number): Turn | undefined {
  return phrase.turns.find((turn) => timeMs >= turn.startMs && timeMs < turn.endMs);
}

export function isReply(turn: Turn): turn is ReplyTurn {
  return turn.pattern === 'echo' || turn.pattern === 'relay';
}

export type Verdict = 'hit' | 'early' | 'late' | 'miss' | 'extra';
export type PressVerdict = Exclude<Verdict, 'miss'>;

export interface ReplyOutcome {
  missedIndices: readonly number[];
  extraCount: number;
}

export interface Decision {
  phrase: Phrase;
  verdict: Verdict;
  errorMs: number | null;
  replies?: readonly ReplyOutcome[];
}

interface PressDecision extends Decision {
  turn: Turn;
  verdict: PressVerdict;
  targetIndex?: number;
}

export type VerdictCounts = Record<Verdict, number>;

export function summarize(decisions: readonly (Decision | null)[]) {
  const total: VerdictCounts = { hit: 0, early: 0, late: 0, miss: 0, extra: 0 };
  const patterns: Record<Pattern, VerdictCounts> = { A: { ...total }, B: { ...total }, echo: { ...total }, relay: { ...total } };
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
  let chosen: Pattern = 'relay';
  let worst = -1;
  for (const pattern of ['relay', 'echo', 'B', 'A'] as const) {
    const attempts = phraseCount(patterns[pattern]);
    const errorRate = attempts ? 1 - patterns[pattern].hit / attempts : -1;
    if (errorRate <= worst) continue;
    chosen = pattern;
    worst = errorRate;
  }
  return chosen;
}

interface ReplyAttempt {
  matched: Set<number>;
  extraCount: number;
}

export class Judge {
  readonly chart: Chart;
  readonly decisions: (Decision | null)[];
  private readonly offsetMs: number;
  private readonly attempts = new Map<ReplyTurn, ReplyAttempt>();
  private nextClose = 0;

  constructor(chart: Chart, offsetMs = 0) {
    this.chart = chart;
    this.offsetMs = offsetMs;
    this.decisions = chart.phrases.map(() => null);
    for (const { turns } of chart.phrases) {
      for (const turn of turns) {
        if (isReply(turn) && !turn.demonstration) this.attempts.set(turn, { matched: new Set(), extraCount: 0 });
      }
    }
  }

  get hits(): number {
    return this.decisions.filter((decision) => decision?.verdict === 'hit').length;
  }

  replyNote(turn: ReplyTurn, index: number, songMs: number): 'hit' | 'miss' | null {
    const attempt = this.attempts.get(turn);
    if (!attempt) return null;
    if (attempt.matched.has(index)) return 'hit';
    // Give a delayed key event the same grace as the phrase judgement.
    const closes = turn.targetsMs[index] + HIT_WINDOW_MS + MISS_GRACE_MS;
    return songMs - this.offsetMs >= closes ? 'miss' : null;
  }

  beforeAnswer(songMs: number): Turn | null {
    const correctedMs = songMs - this.offsetMs;
    const phrase = phraseAt(this.chart, correctedMs);
    if (!phrase || this.decisions[phrase.index]) return null;
    const turn = turnAt(phrase, correctedMs);
    return turn && !turn.demonstration && correctedMs < turn.openMs ? turn : null;
  }

  tap(songMs: number): PressDecision | null {
    const correctedMs = songMs - this.offsetMs;
    for (const phrase of this.chart.phrases) {
      if (this.decisions[phrase.index]) continue;
      // A downbeat window may start before the handover, even with calibration applied.
      const turn = phrase.turns.find(({ demonstration, openMs, closeMs }) =>
        !demonstration && correctedMs >= openMs && correctedMs <= closeMs);
      if (turn) return this.recordTap(phrase, turn, correctedMs);
    }
    return null;
  }

  private recordTap(phrase: Phrase, turn: Turn, correctedMs: number): PressDecision {
    if (isReply(turn)) {
      const attempt = this.attempts.get(turn)!;
      const note = turn.targetsMs.findIndex((target) =>
        correctedMs >= target - HIT_WINDOW_MS && correctedMs <= target + HIT_WINDOW_MS);
      if (note >= 0 && !attempt.matched.has(note)) {
        attempt.matched.add(note);
        return { phrase, turn, verdict: 'hit', targetIndex: note, errorMs: correctedMs - turn.targetsMs[note] };
      }
      attempt.extraCount += 1;
      return { phrase, turn, verdict: 'extra', errorMs: null };
    }

    const target = turn.targetsMs[0];
    let verdict: PressVerdict = 'hit';
    if (correctedMs < target - HIT_WINDOW_MS) verdict = 'early';
    if (correctedMs > target + HIT_WINDOW_MS) verdict = 'late';
    const decision = { phrase, turn, verdict, errorMs: correctedMs - target };
    this.decisions[phrase.index] = decision;
    return decision;
  }

  advance(songMs: number): Decision[] {
    const correctedMs = songMs - this.offsetMs;
    const finished: Decision[] = [];
    while (this.nextClose < this.chart.phrases.length) {
      const phrase = this.chart.phrases[this.nextClose];
      if (correctedMs < phrase.turns.at(-1)!.closeMs + MISS_GRACE_MS) break;
      this.nextClose += 1;
      const scored = phrase.turns.filter((turn) => !turn.demonstration);
      if (scored.length === 0 || this.decisions[phrase.index]) continue;
      const decision: Decision = { phrase, verdict: 'miss', errorMs: null };
      const replies = scored.filter(isReply).map((turn): ReplyOutcome => {
        const { matched, extraCount } = this.attempts.get(turn)!;
        return { missedIndices: turn.targetsMs.flatMap((_, index) => matched.has(index) ? [] : [index]), extraCount };
      });
      if (replies.length) {
        decision.replies = replies;
        if (replies.some(({ extraCount }) => extraCount > 0)) decision.verdict = 'extra';
        else if (replies.every(({ missedIndices }) => missedIndices.length === 0)) decision.verdict = 'hit';
      }
      this.decisions[phrase.index] = decision;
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
    const beat = Math.round(time / BEAT_MS);
    const offset = time - beat * BEAT_MS;
    if (beat < 0 || beat >= CALIBRATION_BEATS || Math.abs(offset) > BEAT_MS * 0.45) continue;
    if (!offsets.has(beat)) offsets.set(beat, offset);
  }
  if (offsets.size < 8) return null;
  const sorted = [...offsets.values()].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
  return Math.round(Math.max(-MAX_CALIBRATION_MS, Math.min(MAX_CALIBRATION_MS, median)));
}

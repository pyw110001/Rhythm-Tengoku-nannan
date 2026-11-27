export const BPM = 110;
export const BEAT_MS = 60_000 / BPM;
export const BAR_MS = BEAT_MS * 4;
export const COUNT_IN_BEATS = 4;
export const HIT_WINDOW_MS = 100;
export const MISS_GRACE_MS = 150;
export const CALIBRATION_BEATS = 12;
export const MAX_CALIBRATION_MS = 180;

export const PATTERNS = ['A', 'B', 'echo'] as const;
export type Pattern = typeof PATTERNS[number];
type Section = 'foundation' | 'syncopated' | 'transition' | 'climax' | 'finale';
type PhraseSpec = { pattern: 'A' | 'B'; demonstration?: boolean } | {
  pattern: 'echo'; beats: readonly number[]; section: 'transition' | 'climax' | 'finale'; demonstration?: boolean;
};

export interface Phrase {
  index: number;
  pattern: Pattern;
  section: Section;
  demonstration: boolean;
  startMs: number;
  answerMs: number;
  endMs: number;
  cuesMs: readonly number[];
  targetsMs: readonly number[];
  openMs: number;
  closeMs: number;
}

export interface Chart {
  phrases: readonly Phrase[];
  durationMs: number;
}

function compileChart(specs: readonly PhraseSpec[]): Chart {
  let measure = 0;
  const phrases = specs.map((spec, index): Phrase => {
    const { pattern, demonstration = false } = spec;
    const startMs = measure * BAR_MS;
    measure += pattern === 'echo' ? 2 : 1;
    const endMs = measure * BAR_MS;
    if (pattern === 'echo') {
      const answerMs = (measure - 1) * BAR_MS;
      const cuesMs = spec.beats.map((beat) => startMs + beat * BEAT_MS);
      const targetsMs = spec.beats.map((beat) => answerMs + beat * BEAT_MS);
      return {
        index, pattern, section: spec.section, demonstration, startMs, answerMs, endMs, cuesMs, targetsMs,
        openMs: Math.min(answerMs, targetsMs[0] - HIT_WINDOW_MS),
        closeMs: targetsMs[targetsMs.length - 1] + HIT_WINDOW_MS,
      };
    }
    const secondCueMs = startMs + BEAT_MS * (pattern === 'A' ? 1 : 1.5);
    const targetMs = secondCueMs + BEAT_MS;
    return {
      index, pattern, section: pattern === 'A' ? 'foundation' : 'syncopated', demonstration, startMs, endMs,
      answerMs: targetMs, cuesMs: [startMs, secondCueMs], targetsMs: [targetMs],
      openMs: secondCueMs, closeMs: targetMs + BEAT_MS / 2,
    };
  });
  return { phrases, durationMs: measure * BAR_MS };
}

function practiceGroup(pattern: 'A' | 'B'): PhraseSpec[] {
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

export const CHALLENGE = compileChart([
  ...Array.from({ length: 4 }, () => ({ pattern: 'A' as const })),
  ...Array.from({ length: 4 }, () => ({ pattern: 'B' as const })),
  ...echoPatterns.map((beats, index): PhraseSpec => ({
    pattern: 'echo', beats, section: index < 2 ? 'transition' : index < 6 ? 'climax' : 'finale',
  })),
]);

export function phraseAt(chart: Chart, timeMs: number): Phrase | null {
  return chart.phrases.find((phrase) => timeMs >= phrase.startMs && timeMs < phrase.endMs) ?? null;
}

export function echoHandoffMs(phrase: Phrase): number {
  return phrase.answerMs - BEAT_MS;
}

export type Verdict = 'hit' | 'early' | 'late' | 'miss' | 'extra';
export type PressVerdict = Exclude<Verdict, 'miss'>;

export interface EchoOutcome {
  missedIndices: readonly number[];
  extraCount: number;
}

export interface Decision {
  phrase: Phrase;
  verdict: Verdict;
  errorMs: number | null;
  echo?: EchoOutcome;
}

interface PressDecision extends Decision {
  verdict: PressVerdict;
  targetIndex?: number;
}

export type VerdictCounts = Record<Verdict, number>;

export function summarize(decisions: readonly (Decision | null)[]) {
  const total: VerdictCounts = { hit: 0, early: 0, late: 0, miss: 0, extra: 0 };
  const patterns: Record<Pattern, VerdictCounts> = { A: { ...total }, B: { ...total }, echo: { ...total } };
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
  let chosen: Pattern = 'echo';
  let worst = -1;
  for (const pattern of ['echo', 'B', 'A'] as const) {
    const attempts = phraseCount(patterns[pattern]);
    const errorRate = attempts ? 1 - patterns[pattern].hit / attempts : -1;
    if (errorRate <= worst) continue;
    chosen = pattern;
    worst = errorRate;
  }
  return chosen;
}

export class Judge {
  readonly chart: Chart;
  readonly decisions: (Decision | null)[];
  private readonly offsetMs: number;
  private readonly matched: Set<number>[];
  private readonly extraCounts: number[];
  private nextClose = 0;

  constructor(chart: Chart, offsetMs = 0) {
    this.chart = chart;
    this.offsetMs = offsetMs;
    this.decisions = chart.phrases.map(() => null);
    this.matched = chart.phrases.map(() => new Set<number>());
    this.extraCounts = chart.phrases.map(() => 0);
  }

  get hits(): number {
    return this.decisions.filter((decision) => decision?.verdict === 'hit').length;
  }

  beforeAnswer(songMs: number): Phrase | null {
    const correctedMs = songMs - this.offsetMs;
    const phrase = phraseAt(this.chart, correctedMs);
    return phrase && !phrase.demonstration && !this.decisions[phrase.index] && correctedMs < phrase.openMs ? phrase : null;
  }

  tap(songMs: number): PressDecision | null {
    const correctedMs = songMs - this.offsetMs;
    // Search the scoring windows, including the part of a downbeat window in the listen bar.
    const phrase = this.chart.phrases.find(({ index, demonstration, openMs, closeMs }) =>
      !demonstration && !this.decisions[index] && correctedMs >= openMs && correctedMs <= closeMs);
    if (!phrase) return null;

    if (phrase.pattern === 'echo') {
      const note = phrase.targetsMs.findIndex((target) =>
        correctedMs >= target - HIT_WINDOW_MS && correctedMs <= target + HIT_WINDOW_MS);
      const matched = this.matched[phrase.index];
      if (note >= 0 && !matched.has(note)) {
        matched.add(note);
        return { phrase, verdict: 'hit', targetIndex: note, errorMs: correctedMs - phrase.targetsMs[note] };
      }
      this.extraCounts[phrase.index] += 1;
      return { phrase, verdict: 'extra', errorMs: null };
    }

    const target = phrase.targetsMs[0];
    let verdict: PressVerdict = 'hit';
    if (correctedMs < target - HIT_WINDOW_MS) verdict = 'early';
    if (correctedMs > target + HIT_WINDOW_MS) verdict = 'late';
    const decision = { phrase, verdict, errorMs: correctedMs - target };
    this.decisions[phrase.index] = decision;
    return decision;
  }

  advance(songMs: number): Decision[] {
    const correctedMs = songMs - this.offsetMs;
    const finished: Decision[] = [];
    while (this.nextClose < this.chart.phrases.length) {
      const phrase = this.chart.phrases[this.nextClose];
      if (correctedMs < phrase.closeMs + MISS_GRACE_MS) break;
      this.nextClose += 1;
      if (phrase.demonstration || this.decisions[phrase.index]) continue;
      const decision: Decision = { phrase, verdict: 'miss', errorMs: null };
      if (phrase.pattern === 'echo') {
        const matched = this.matched[phrase.index];
        const missedIndices = phrase.targetsMs.flatMap((_, index) => matched.has(index) ? [] : [index]);
        const extraCount = this.extraCounts[phrase.index];
        decision.echo = { missedIndices, extraCount };
        if (extraCount > 0) decision.verdict = 'extra';
        else if (missedIndices.length === 0) decision.verdict = 'hit';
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

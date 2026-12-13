import { BEAT_MS, isReply } from './rhythm.ts';
import type { Chart, Phrase } from './rhythm.ts';

export type Sound = 'cue-low' | 'cue-high' | 'wood' | 'handoff' | 'clasp' | 'downbeat' | 'tap' | 'echo-extra' | 'lamp' | 'wrong' | 'count';

const TAU = Math.PI * 2;
const frequency = (note: number) => 440 * 2 ** ((note - 69) / 12);

const chords = [
  { root: 48, keys: [60, 64, 67, 71] },
  { root: 45, keys: [57, 60, 64, 67] },
  { root: 41, keys: [57, 60, 64, 65] },
  { root: 43, keys: [55, 59, 62, 69] },
] as const;

const answerPhrases = [
  [76, 79, 74],
  [72, 76, 71],
  [69, 72, 76],
  [74, 69, 67],
] as const;

const inVariation = (phrase: Phrase) => phrase.section === 'climax' || phrase.section === 'finale';

/** Render the accompaniment once, before the first count-in. */
export function renderMusic(context: AudioContext, chart: Chart): AudioBuffer {
  const rate = context.sampleRate;
  const length = Math.ceil(chart.durationMs * rate / 1000);
  const sample = context.createBuffer(2, length, rate);
  const left = sample.getChannelData(0);
  const right = sample.getChannelData(1);
  const bed = [left, right] as const;
  const accents = chart.phrases.some(inVariation) ? [new Float32Array(length), new Float32Array(length)] as const : null;

  function note(startMs: number, midi: number, lengthMs: number, gain: number, pan: number, bass = false, accent = false) {
    const [channelLeft, channelRight] = accent && accents ? accents : bed;
    const start = Math.round(startMs * rate / 1000);
    const size = Math.min(Math.round(lengthMs * rate / 1000), length - start);
    const omega = frequency(midi) * TAU;
    for (let i = 0; i < size; i += 1) {
      const time = i / rate;
      const attack = Math.min(1, time / (bass ? 0.018 : 0.008));
      const release = Math.min(1, (size - i) / (rate * 0.12));
      const wave = Math.sin(omega * time) + (bass
        ? 0.14 * Math.sin(2 * omega * time)
        : 0.29 * Math.sin(2.001 * omega * time) * Math.exp(-time * 4)
          + 0.12 * Math.sin(3.007 * omega * time) * Math.exp(-time * 7));
      const value = wave * attack * release * Math.exp(-time * (bass ? 2.7 : 2.1)) * gain;
      channelLeft[start + i] += value * (1 - pan);
      channelRight[start + i] += value * (1 + pan);
    }
  }

  let seed = 912_317;
  function percussion(startMs: number, kick: boolean, gain: number, accent = false) {
    const [channelLeft, channelRight] = accent && accents ? accents : bed;
    const start = Math.round(startMs * rate / 1000);
    const size = Math.min(Math.round(rate * (kick ? 0.18 : 0.085)), length - start);
    let previousNoise = 0;
    for (let i = 0; i < size; i += 1) {
      const time = i / rate;
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) | 0;
      const noise = seed / 2 ** 31;
      const value = kick
        ? Math.sin(TAU * (39 * time + 0.75 * (1 - Math.exp(-time * 40)))) * Math.exp(-time * 26)
        : (noise - previousNoise) * Math.exp(-time * 50) * Math.min(1, time / 0.002);
      channelLeft[start + i] += value * gain;
      channelRight[start + i] += value * gain * (kick ? 1 : 0.85);
      previousNoise = noise;
    }
  }

  const echoPractice = chart.phrases[0].pattern === 'echo';
  for (const phrase of chart.phrases) {
    const { index, section, startMs: offset } = phrase;
    const harmony = (echoPractice ? Math.floor(index / 2) : index) % chords.length;
    const { root, keys } = chords[harmony];
    const melody = answerPhrases[harmony];
    const closing = index === chart.phrases.length - 1;

    const turn = phrase.turns[0];
    if (turn.pattern === 'echo') {
      const { answerMs } = turn;
      const full = inVariation(phrase);
      const lastTap = turn.targetsMs[turn.targetsMs.length - 1];
      for (const at of [offset, answerMs]) {
        keys.forEach((key, i) => note(at + BEAT_MS * 0.23 + i * 11, key, BEAT_MS * 3.2, 0.027, (i - 1.5) * 0.18));
        note(at, root, BEAT_MS * 1.68, full ? 0.088 : 0.076, 0, true);
        percussion(at + BEAT_MS * 2.18, true, 0.046);
        if (!full) {
          note(at + BEAT_MS * 2, root + 7, BEAT_MS * 1.45, 0.061, 0, true);
          continue;
        }
        const reply = at === answerMs;
        note(at + BEAT_MS * 1.76, root + 7, BEAT_MS * 0.92, reply ? 0.092 : 0.062, 0, true, true);
        const brushes = reply ? [0.94, 1.57] : [0.41, 1.58, 2.69];
        for (const brush of brushes) percussion(at + BEAT_MS * brush, false, reply ? 0.044 : 0.029, true);
      }
      if (full && !closing) {
        for (const beat of [0.46, 1.16]) percussion(lastTap + BEAT_MS * beat, false, 0.058, true);
        note(lastTap + BEAT_MS * 0.48, root + 12, BEAT_MS * 0.63, 0.072, 0, true, true);
      }
      // Carry the theme through the space after each call and through the answer's tail.
      note(offset + BEAT_MS * 2.45, melody[0], BEAT_MS * 0.56, 0.049, -0.18);
      note(offset + BEAT_MS * 3.57, melody[1], BEAT_MS * 0.41, 0.036, -0.05);
      note(lastTap + BEAT_MS * 0.77, melody[1], BEAT_MS * 0.56, full ? 0.078 : 0.049, 0.23);
      if (!closing) {
        note(lastTap + BEAT_MS * 1.30, melody[2], BEAT_MS * 0.62, 0.056, 0.10);
        if (section === 'finale') note(answerMs + BEAT_MS * 3.67, melody[0] + 12, BEAT_MS * 0.33, 0.037, -0.15);
      }
      if (section === 'transition' && chart.phrases[index + 1]?.section === 'climax') {
        const [first, second] = answerPhrases[(harmony + 1) % chords.length];
        note(answerMs + BEAT_MS * 3.05, first, BEAT_MS * 0.38, 0.061, -0.13);
        note(answerMs + BEAT_MS * 3.52, second, BEAT_MS * 0.44, 0.07, 0.12);
      }
    } else if (turn.pattern === 'relay') {
      for (const reply of phrase.turns) {
        const at = reply.startMs;
        note(at, root, BEAT_MS * 1.5, 0.068, 0, true);
        keys.forEach((key, i) => note(at + BEAT_MS * 0.17 + i * 12, key, BEAT_MS * 3.5, 0.018, (i - 1.5) * 0.18));
        const after = reply.targetsMs.at(-1)! + BEAT_MS * 0.65;
        if (!closing || reply !== phrase.turns.at(-1)) note(after, melody[1], BEAT_MS * 0.36, 0.043, 0.22);
      }
    } else {
      keys.forEach((key, i) => {
        note(offset + BEAT_MS * 0.22 + i * 9, key, BEAT_MS * 2.1, 0.024, (i - 1.5) * 0.18);
        if (!closing) note(offset + BEAT_MS * 2.82 + i * 6, key, BEAT_MS, 0.018, (i - 1.5) * 0.18);
      });
      note(offset, root, BEAT_MS * 1.75, 0.092, 0, true);
      percussion(offset, true, 0.084);
      note(offset + BEAT_MS * 0.58, melody[0], BEAT_MS * 0.68, 0.065, 0.14);

      if (section === 'foundation') {
        note(offset + BEAT_MS * 2, root + 7, BEAT_MS * 1.6, 0.074, 0, true);
        if (!closing) note(offset + BEAT_MS * 3.05, melody[1], BEAT_MS * 0.76, 0.052, 0.18);
      } else {
        note(offset + BEAT_MS * 1.84, root + 7, BEAT_MS * 1.5, 0.078, 0, true);
        for (const step of [0.75, 1.26, 2.76]) percussion(offset + BEAT_MS * step, false, 0.038);
        if (!closing) note(offset + BEAT_MS * 3.02, melody[1], BEAT_MS * 0.74, 0.056, 0.18);
      }
    }

    if (closing) {
      const cadence = phrase.endMs - BEAT_MS * 0.82;
      note(cadence, chords[0].root, BEAT_MS, 0.11, 0, true);
      chords[0].keys.forEach((key, i) => note(cadence + i * 11, key, BEAT_MS, 0.062, (i - 1.5) * 0.18));
      note(cadence + 39, 84, BEAT_MS * 0.68, 0.038, 0.11);
    }
  }

  if (accents) {
    const [accentLeft, accentRight] = accents;
    const depth = 1 - 10 ** (-6 / 20);
    for (const phrase of chart.phrases) {
      if (!inVariation(phrase)) continue;
      const cues = phrase.turns.filter(isReply).flatMap((turn) => [...turn.cuesMs, turn.handoffMs, turn.targetsMs[0]]);
      for (const cue of cues) {
        const from = Math.max(0, Math.floor((cue - 40) * rate / 1000));
        const to = Math.min(length, Math.ceil((cue + 140) * rate / 1000));
        for (let i = from; i < to; i += 1) {
          const age = i * 1000 / rate - cue;
          const dip = Math.max(0, Math.min(1, (age + 40) / 32, (140 - age) / 55));
          accentLeft[i] *= 1 - depth * dip;
          accentRight[i] *= 1 - depth * dip;
        }
      }
    }
    for (let i = 0; i < length; i += 1) {
      left[i] += accentLeft[i];
      right[i] += accentRight[i];
    }
  }

  const echo = Math.round(rate * 0.094);
  const fade = rate * 0.11;
  for (let i = echo; i < length; i += 1) {
    const release = Math.min(1, (length - i) / fade);
    left[i] = (left[i] + 0.12 * right[i - echo]) * release;
    right[i] = (right[i] + 0.1 * left[i - echo]) * release;
  }
  for (const turn of chart.phrases.flatMap(({ turns }) => turns)) {
    const cues = isReply(turn) ? (turn.pattern === 'relay' ? [...turn.cuesMs, turn.handoffMs, turn.targetsMs[0]] : []) : turn.cuesMs;
    for (const cue of cues) {
      const from = Math.max(0, Math.floor((cue - 18) * rate / 1000));
      const to = Math.min(length, Math.ceil((cue + 155) * rate / 1000));
      for (let i = from; i < to; i += 1) {
        const age = i * 1000 / rate - cue;
        const dip = Math.min(1, (age + 18) / 18, (155 - age) / 84);
        const gain = 1 - 0.36 * Math.max(0, dip);
        left[i] *= gain;
        right[i] *= gain;
      }
    }
  }
  return sample;
}

const variations: Record<Exclude<Sound, 'handoff'>, { duration: number; gain: number; partials: readonly number[]; drop: number; attack?: number }> = {
  'cue-low': { duration: 0.115, gain: 0.46, partials: [493.88, 1195, 1749], drop: 42 },
  'cue-high': { duration: 0.132, gain: 0.48, partials: [659.25, 1451, 2295], drop: 37 },
  wood: { duration: 0.103, gain: 0.54, partials: [801, 1710, 2691], drop: 46 },
  clasp: { duration: 0.071, gain: 0.53, partials: [427, 2881, 3968], drop: 76, attack: 0.0015 },
  downbeat: { duration: 0.171, gain: 0.49, partials: [138, 275, 414], drop: 16, attack: 0.024 },
  tap: { duration: 0.088, gain: 0.46, partials: [1065, 2122, 3030], drop: 61 },
  'echo-extra': { duration: 0.095, gain: 0.41, partials: [288, 409, 655], drop: 55 },
  lamp: { duration: 0.52, gain: 0.34, partials: [1046.5, 1318.51, 1567.98], drop: 12 },
  wrong: { duration: 0.11, gain: 0.26, partials: [143, 212, 404], drop: 44 },
  count: { duration: 0.076, gain: 0.28, partials: [420, 920, 1410], drop: 58 },
};

export function renderSound(context: AudioContext, sound: Sound): AudioBuffer {
  const rate = context.sampleRate;
  if (sound === 'handoff') {
    const duration = 0.186;
    const sample = context.createBuffer(1, Math.ceil(rate * duration), rate);
    const data = sample.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      const time = i / rate;
      const envelope = Math.sin(Math.PI * time / duration) ** 1.35;
      const phase = TAU * (320 * time + 110 / duration * time * time);
      data[i] = 0.24 * envelope * (0.79 * Math.sin(phase) + 0.17 * Math.sin(phase * 2));
    }
    return sample;
  }
  const { duration, gain, partials, drop, attack = 0.003 } = variations[sound];
  const size = Math.ceil(rate * duration);
  const sample = context.createBuffer(1, size, rate);
  const data = sample.getChannelData(0);
  for (let i = 0; i < size; i += 1) {
    const time = i / rate;
    const attackGain = Math.min(1, time / attack);
    const release = Math.min(1, (size - i) / (rate * 0.016));
    let value = 0;
    partials.forEach((partial, index) => {
      const strum = sound === 'lamp' ? index * 0.013 : 0;
      const local = time - strum;
      if (local < 0) return;
      const weight = index === 0 ? 0.62 : 0.25 / index;
      value += Math.sin(TAU * partial * local) * Math.exp(-local * (drop + index * 10)) * weight;
    });
    data[i] = value * gain * attackGain * release;
  }
  return sample;
}

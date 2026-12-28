import assert from 'node:assert/strict';
import test from 'node:test';
import { WorkshopAudio } from '../src/audio.ts';
import { sportTracks } from '../src/sports-tracks.ts';
import { HILL_BEAT_MS, HILL_DURATION_MS, HILL_TURNS } from '../src/hill-rhythm.ts';
import {
  BEAT_MS, CALIBRATION_DURATION_MS, CHALLENGE, COUNT_IN_BEATS, EASY_CHALLENGE, PRACTICE, PRACTICE_FILL, PRACTICE_STOP,
} from '../src/rhythm.ts';

async function setup(scene: 'workshop' | 'hill' | 'aerobics' | 'ski', rate = 48000) {
  const music = { duration: (scene === 'hill' ? HILL_DURATION_MS : CHALLENGE.durationMs) / 1000 } as AudioBuffer;
  const starts: { buffer: AudioBuffer; when: number; offset: number; duration: number }[] = [];
  const gainEvents: [number, number][] = [];
  const connect = () => {};
  let disconnected = 0;
  const disconnect = () => { disconnected++; };
  const ramp = (value: number, time: number) => gainEvents.push([value, time]);
  const currentTime = 2;
  const timestamp = performance.now();
  class Context {
    state = 'running';
    currentTime = currentTime;
    destination = {};
    sampleRate = rate;
    createBuffer(channels: number, frames: number, rate: number) {
      assert.equal(channels, 1);
      const samples = new Float32Array(frames);
      return { duration: frames / rate, getChannelData: () => samples };
    }
    getOutputTimestamp() { return { contextTime: currentTime, performanceTime: timestamp }; }
    createGain() {
      return { connect, disconnect, gain: {
        value: 0, cancelScheduledValues() {}, setValueAtTime: ramp, linearRampToValueAtTime: ramp,
      } };
    }
    createBufferSource() {
      return {
        buffer: null as AudioBuffer | null, connect, disconnect,
        onended: null as (() => void) | null,
        stop() { this.onended?.(); },
        start(when = 0, offset = 0, duration = this.buffer!.duration) {
          starts.push({ when, offset, duration, buffer: this.buffer! });
        },
      };
    }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: Context });
  const audio = new WorkshopAudio(scene);
  try {
    await audio.unlock();
    assert.ok(audio.inputContext instanceof Context);
  } finally {
    if (original) Object.defineProperty(globalThis, 'AudioContext', original);
    else Reflect.deleteProperty(globalThis, 'AudioContext');
  }
  return { audio, music, currentTime, starts, gainEvents, timestamp, disconnected: () => disconnected };
}

async function play(clip: { sourceStartMs: number; durationMs: number }, from = 0, scene: 'workshop' | 'hill' = 'workshop') {
  const { audio, music, currentTime, starts, gainEvents, timestamp } = await setup(scene);
  audio.play(music, clip, from);
  assert.equal(starts.length, 1);
  const start = starts[0];
  assert.equal(start.buffer, music);
  const beatMs = scene === 'hill' ? HILL_BEAT_MS : BEAT_MS;
  assert.ok(Math.abs(start.when - currentTime - 0.05 - beatMs * COUNT_IN_BEATS / 1000) < 0.00001);
  assert.equal(start.offset, (clip.sourceStartMs + from) / 1000);
  assert.equal(start.duration, (clip.durationMs - from) / 1000);
  const first = timestamp + 1000 * (start.when - currentTime);
  assert.ok(Math.abs(audio.position(first) - from) < 0.001);
  assert.ok(Math.abs(audio.position(first + 300) - (from + 300)) < 0.001);
  return { start, gainEvents, audio, starts };
}

test('an unsupported device gets an actionable audio error before playback begins', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: undefined });
  try {
    await assert.rejects(new WorkshopAudio().unlock(), { name: 'NotSupportedError', message: /Web Audio/ });
  } finally {
    if (original) Object.defineProperty(globalThis, 'AudioContext', original);
    else Reflect.deleteProperty(globalThis, 'AudioContext');
  }
});

test('pause fades once on an audio engine without cancelAndHoldAtTime', async () => {
  const { audio, music, currentTime, gainEvents } = await setup('workshop');
  audio.play(music, CHALLENGE);
  audio.stop();
  audio.stop();
  assert.equal(gainEvents.length, 2);
  assert.equal(gainEvents[0][1], currentTime);
  assert.ok(gainEvents[0][0] > 0);
  assert.deepEqual(gainEvents[1], [0, currentTime + 0.012]);
  assert.equal(audio.position(), 0);
});

test('each manual press immediately plays one short switch sound without changing music volume', async () => {
  const { audio, starts, gainEvents } = await play(CHALLENGE);
  audio.playTap();
  assert.equal(starts.length, 2);
  const tap = starts[1];
  assert.equal(tap.when, 0);
  assert.equal(tap.duration, 0.088);
  const samples = tap.buffer.getChannelData(0);
  assert.ok(samples.some(value => Math.abs(value) > 0.2));
  assert.ok(samples.every(value => Math.abs(value) < 1));
  assert.ok(samples[0] === 0 && samples.at(-1) === 0);
  audio.playTap();
  assert.equal(starts.length, 3);
  assert.equal(starts[2].buffer, tap.buffer);
  assert.deepEqual(gainEvents, []);
});

test('each difficulty has one uninterrupted recording and a silent count-in', async () => {
  for (const chart of [EASY_CHALLENGE, CHALLENGE]) {
    const { gainEvents } = await play(chart);
    assert.deepEqual(gainEvents, []);
  }
});

test('the first motion downbeat and resumed bar both land exactly four game pulses after count-in', async () => {
  for (const name of ['aerobics', 'ski'] as const) {
    const track = sportTracks[name];
    for (const from of [0, track.beats[4]]) {
      const { audio, starts, currentTime, timestamp } = await setup(name);
      audio.play({ duration: track.durationMs / 1000 } as AudioBuffer, { sourceStartMs: 0, durationMs: track.durationMs }, from);
      const downbeat = from || track.beats[0];
      assert.ok(Math.abs(audio.position(timestamp + 50 + 4 * track.beatMs) - downbeat) < .01);
      assert.equal(starts.length, 1);
      assert.ok(starts[0].when > currentTime);
    }
  }
});

test('sport taps use a separate cached, click-free effect only on input for each scene', async () => {
  for (const sport of ['aerobics', 'ski', 'surf'] as const) {
    const { audio, starts, music } = await setup(sport === 'surf' ? 'hill' : sport);
    audio.playSportTap(sport);
    assert.equal(starts.length, 0);
    audio.play(music, { sourceStartMs: 0, durationMs: music.duration * 1000 });
    assert.equal(starts.length, 1);
    audio.playSportTap(sport);
    audio.playSportTap(sport);
    assert.equal(starts.length, 3);
    assert.equal(starts[1].buffer, starts[2].buffer);
    assert.equal(starts[1].when, 0);
    const data = starts[1].buffer.getChannelData(0);
    assert.ok(data.some(sample => Math.abs(sample) > .15));
    assert.ok(data.every(sample => Math.abs(sample) < 1));
    assert.ok(data[0] === 0 && data.at(-1) === 0);
  }
});

test('drills and calibration fade only at the boundaries of their recording excerpt', async () => {
  for (const clip of [PRACTICE, PRACTICE_FILL, PRACTICE_STOP,
      { sourceStartMs: 0, durationMs: CALIBRATION_DURATION_MS }]) {
    const { start, gainEvents } = await play(clip);
    assert.equal(gainEvents.length, clip.sourceStartMs ? 4 : 2);
    for (const [, time] of gainEvents) {
      assert.ok(time <= start.when + 0.005 || time >= start.when + start.duration - 0.086);
    }
  }
});

test('resuming a drill seeks into the music but retains the local judgement clock', async () => {
  for (const chart of [PRACTICE_FILL, CHALLENGE]) {
    const from = chart.phrases[1].startMs;
    const { start } = await play(chart, from);
    assert.ok(start.offset > 0 && start.duration < chart.durationMs / 1000);
  }
});

test('hill uses its own four-beat count-in and resumes on the original recording clock', async () => {
  const clip = { sourceStartMs: 0, durationMs: HILL_DURATION_MS };
  for (const from of [0, HILL_TURNS[4].startMs, HILL_TURNS.at(-1)!.startMs]) {
    const { audio, starts, gainEvents } = await play(clip, from, 'hill');
    audio.playTap();
    assert.equal(starts.length, 1);
    assert.equal(gainEvents.length, from ? 2 : 0);
    audio.playPuff();
    assert.equal(starts[1].when, 0);
    assert.equal(starts[1].duration, 0.13);
    audio.playPuff();
    assert.equal(starts[1].buffer, starts[2].buffer);
  }
});

test('hill trial puffs work before music playback and use only quiet, synthetic samples', async () => {
  const { audio, starts } = await setup('hill', 44100);
  assert.equal(starts.length, 0);
  audio.playPuff();
  assert.equal(starts.length, 1);
  const data = starts[0].buffer.getChannelData(0);
  assert.ok(data.some(v => Math.abs(v) > 0.015));
  assert.ok(data.every(v => Math.abs(v) < 0.15));
  assert.ok(data[0] === 0 && data.at(-1) === 0);
});

test('leaving the hill fades an active preview and cancels a pending one', async () => {
  const { audio, starts, gainEvents, music, currentTime, disconnected } = await setup('hill');
  audio.prepareMusic = async () => music;
  const load = new AbortController();
  const pending = audio.preview(load.signal);
  load.abort();
  await pending;
  assert.equal(starts.length, 0);

  const play = new AbortController();
  const active = audio.preview(play.signal);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(starts.length, 1);
  assert.equal(starts[0].buffer, music);
  play.abort();
  await active;
  assert.deepEqual(gainEvents, [[0, currentTime + 0.012]]);
  assert.equal(disconnected(), 2);
});

test('water drops and scored breaths have distinct envelopes with no automatic playback or clipping', async () => {
  for (const rate of [32000, 44100, 48000, 96000]) {
    const { audio, music, starts } = await setup('hill', rate);
    audio.play(music, { sourceStartMs: 0, durationMs: HILL_DURATION_MS });
    assert.equal(starts.length, 1);
    audio.playPuff(false);
    audio.playPuff(true);
    audio.playPuff(true);
    audio.playSportTap('surf');
    const [, trial, breath, repeat, water] = starts;
    assert.equal(breath.buffer, repeat.buffer);
    assert.notEqual(trial.buffer, breath.buffer);
    assert.ok(breath.duration > .23 && breath.duration < .28);
    assert.ok(water.duration > .28 && water.duration < .38);
    const peak = (b: AudioBuffer) => Math.max(...b.getChannelData(0).map(Math.abs));
    assert.ok(peak(breath.buffer) > peak(trial.buffer) * 1.5);
    for (const effect of [breath, water]) {
      const x = effect.buffer.getChannelData(0);
      assert.ok(x[0] === 0 && x.at(-1) === 0);
      assert.ok(x.every(v => Math.abs(v) < .95));
      assert.ok(x.slice(0, Math.floor(.015 * rate)).some(v => Math.abs(v) > .03));
      assert.ok(x.slice(Math.floor(.13 * rate)).some(v => Math.abs(v) > .02));
    }
  }
});

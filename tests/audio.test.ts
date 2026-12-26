import assert from 'node:assert/strict';
import test from 'node:test';
import { WorkshopAudio } from '../src/audio.ts';
import {
  BEAT_MS, CALIBRATION_DURATION_MS, CHALLENGE, COUNT_IN_BEATS, EASY_CHALLENGE, PRACTICE, PRACTICE_FILL, PRACTICE_STOP,
} from '../src/rhythm.ts';

const music = { duration: CHALLENGE.durationMs / 1000 } as AudioBuffer;

async function play(clip: { sourceStartMs: number; durationMs: number }, from = 0) {
  const starts: { buffer: AudioBuffer; when: number; offset: number; duration: number }[] = [];
  const gainEvents: [number, number][] = [];
  const connect = () => {};
  const ramp = (value: number, time: number) => gainEvents.push([value, time]);
  const currentTime = 2;
  const timestamp = performance.now();
  class Context {
    state = 'running';
    currentTime = currentTime;
    sampleRate = 48000;
    createBuffer(channels: number, frames: number, rate: number) {
      assert.equal(channels, 1);
      const samples = new Float32Array(frames);
      return { duration: frames / rate, getChannelData: () => samples };
    }
    getOutputTimestamp() { return { contextTime: currentTime, performanceTime: timestamp }; }
    createGain() { return { connect, gain: { value: 0, setValueAtTime: ramp, linearRampToValueAtTime: ramp } }; }
    createBufferSource() {
      return {
        buffer: null as AudioBuffer | null, connect,
        start(when = 0, offset = 0, duration = this.buffer!.duration) {
          starts.push({ when, offset, duration, buffer: this.buffer! });
        },
      };
    }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: Context });
  const audio = new WorkshopAudio();
  try {
    await audio.unlock();
    audio.play(music, clip, from);
  } finally {
    if (original) Object.defineProperty(globalThis, 'AudioContext', original);
    else Reflect.deleteProperty(globalThis, 'AudioContext');
  }
  assert.equal(starts.length, 1);
  const start = starts[0];
  assert.equal(start.buffer, music);
  assert.ok(start.when >= currentTime + BEAT_MS * COUNT_IN_BEATS / 1000);
  assert.equal(start.offset, (clip.sourceStartMs + from) / 1000);
  assert.equal(start.duration, (clip.durationMs - from) / 1000);
  const first = timestamp + 1000 * (start.when - currentTime);
  assert.ok(Math.abs(audio.position(first) - from) < 0.001);
  assert.ok(Math.abs(audio.position(first + 300) - (from + 300)) < 0.001);
  return { start, gainEvents, audio, starts };
}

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

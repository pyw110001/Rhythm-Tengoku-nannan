import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { BreathDetector, BreathInput } from '../src/breath.ts';

const quiet = new Float32Array(1024).fill(-Infinity);
const fan = new Float32Array(1024).fill(-79);
const puff = new Float32Array(1024).fill(-58);
const rumble = Float32Array.from(quiet, (_, i) => -44 - 20 * Math.log10(1 + i / 5));

function simulated(rate = 48000, step = 16) {
  const detector = new BreathDetector();
  let time = 0;
  const onsets: number[] = [];
  const feed = (bins: Float32Array, count: number) => {
    let frame;
    for (let i = 0; i < count; i++) {
      frame = detector.sample(bins, rate, time);
      assert.ok(frame.level >= 0 && frame.level <= 1);
      assert.ok(frame.wind >= 0 && frame.wind <= 1);
      assert.equal(frame.ended, false);
      if (frame.onsetMs !== null) onsets.push(frame.onsetMs);
      time += step;
    }
    return frame!;
  };
  return { detector, feed, onsets };
}

test('calibration tolerates a knock, learns a running fan, and never scores the reference noise', () => {
  const { feed, onsets } = simulated();
  assert.equal(feed(fan, 30).calibrated, false);
  feed(puff, 2);
  assert.equal(feed(fan, 62).calibrated, false);
  assert.equal(feed(fan, 1).calibrated, true);
  feed(new Float32Array(1024).fill(-76), 90);
  assert.deepEqual(onsets, []);
  assert.equal(feed(puff, 4).active, true);
  assert.equal(onsets.length, 1);
});

test('one breath gives one backdated onset despite a short drop-out; a real pause rearms', () => {
  for (const step of [8, 16, 33]) {
    const { feed, onsets } = simulated(44100, step);
    const frames = Math.ceil(1600 / step);
    feed(quiet, frames);
    assert.equal(feed(rumble, 1).active, false);
    assert.equal(feed(rumble, 4).active, true);
    assert.equal(onsets[0], frames * step - 1024 / 44100 * 1000);
    assert.equal(feed(quiet, 4).active, true);
    feed(rumble, 180);
    assert.equal(onsets.length, 1);
    assert.equal(feed(quiet, Math.ceil(200 / step)).active, false);
    assert.equal(feed(puff, 5).active, true);
    assert.equal(onsets.length, 2);
  }
});

test('hiss below the noise floor, isolated transients, sustained pitched and harmonic sounds do not trigger', () => {
  const { feed, onsets } = simulated();
  feed(quiet, 100);
  feed(new Float32Array(1024).fill(-95), 30);
  feed(puff, 1);
  feed(quiet, 30);
  for (const freq of [93.75, 440, 4500]) {
    const tone = new Float32Array(quiet);
    tone.set([-42, -32, -42], Math.round(freq / 48000 * 2048) - 1);
    feed(tone, 12);
  }
  const voiced = new Float32Array(1024).fill(-100);
  for (let i = 1; i <= 20; i++) {
    const db = -34 - 16 * Math.log10(i);
    voiced.set([db - 7, db, db - 7], 8 * i - 1);
  }
  assert.equal(feed(voiced, 90).active, false);
  assert.deepEqual(onsets, []);
});

test('a light broad puff is detectable under a louder pitched accompaniment', () => {
  const { feed, onsets } = simulated();
  const backing = new Float32Array(1024).fill(-108);
  for (const bin of [9, 17, 23, 37, 55]) backing.set([-54, -48, -54], bin - 1);
  feed(backing, 150);
  assert.equal(onsets.length, 0);
  const mixed = Float32Array.from(backing, value => Math.max(value, -76));
  feed(mixed, 20);
  assert.equal(onsets.length, 1);
  assert.equal(feed(backing, 30).active, false);
});

test('weak wind moves the meter before confirmation, but a much louder note only moves the input level', () => {
  const { detector, feed, onsets } = simulated();
  feed(quiet, 100);
  const note = new Float32Array(quiet);
  note.set([-47, -40, -47], 15);
  const pitched = feed(note, 30);
  assert.ok(pitched.level > 0.5);
  assert.equal(pitched.wind, 0);
  feed(quiet, 100);
  const soft = new Float32Array(quiet).fill(-95);
  const weak = feed(soft, 1);
  assert.ok(weak.wind > 0.12);
  assert.equal(weak.active, false);
  assert.equal(feed(soft, 4).active, false);
  detector.setSensitivity('high');
  assert.equal(feed(soft, 5).active, true);
  assert.equal(onsets.length, 1);
});

test('short breaths survive limited microphone bandwidth and a pause allows a second onset 300 ms later', () => {
  for (const [start, end] of [[1, 9], [6, 39], [21, 55], [95, 175]]) {
    const { feed, onsets } = simulated(48000, 15);
    feed(quiet, 110);
    const filtered = new Float32Array(quiet).fill(-77, start, end);
    const rise = feed(filtered, 1);
    assert.ok(rise.wind > 0.12);
    assert.equal(rise.onsetMs, null);
    assert.equal(feed(filtered, 4).active, true);
    assert.equal(feed(quiet, 15).active, false);
    feed(filtered, 5);
    assert.equal(onsets.length, 2);
    assert.equal(onsets[1] - onsets[0], 300);
  }
});

test('a delayed sound effect starting inside the echo guard does not count again when its tail crosses the guard', () => {
  const { feed, onsets } = simulated(48000, 10);
  feed(quiet, 160);
  feed(rumble, 5);
  assert.equal(feed(quiet, 19).active, false);
  // The sound effect returns 240 ms after the initial rise, then tails off.
  feed(puff, 13);
  assert.equal(onsets.length, 1);
  feed(quiet, 20);
  feed(rumble, 10);
  assert.equal(onsets.length, 2);
});

function installMicrophone(t: TestContext, request: () => Promise<MediaStream>) {
  const previous = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia(options: MediaStreamConstraints) {
      assert.equal(options.video, false);
      assert.ok(options.audio);
      return request();
    },
  } });
  t.after(() => {
    if (previous) Object.defineProperty(navigator, 'mediaDevices', previous);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
  });
}

function fakeMic() {
  const track = { readyState: 'live', muted: false, stops: 0, stop() { this.stops++; } };
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream;
  return { track, stream };
}

test('sensitivity chosen before opening is kept across reconnects and can change during capture', async t => {
  const input = new BreathInput();
  installMicrophone(t, async () => fakeMic().stream);
  let frame = quiet;
  const context = {
    sampleRate: 48000,
    createMediaStreamSource: () => ({ connect() {}, disconnect() {} }),
    createAnalyser: () => ({
      context, frequencyBinCount: 1024,
      getFloatFrequencyData: (bins: Float32Array) => bins.set(frame),
    }),
  } as unknown as AudioContext;
  input.setSensitivity('high');
  for (let attempt = 0; attempt < 2; attempt++) {
    await input.open(context, new AbortController().signal);
    frame = quiet;
    for (let i = 0; i < 100; i++) input.sample(i * 16);
    frame = new Float32Array(1024).fill(-95);
    for (let i = 100; i < 105; i++) input.sample(i * 16);
    assert.equal(input.sample(1680).active, true);
    if (attempt) {
      input.setSensitivity('normal');
      frame = quiet;
      for (let i = 106; i < 130; i++) input.sample(i * 16);
      frame = new Float32Array(1024).fill(-95);
      for (let i = 130; i < 138; i++) input.sample(i * 16);
      assert.equal(input.sample(2208).active, false);
    }
    input.close();
  }
});

test('a permission grant arriving after cancellation releases the stale stream, leaving a new session intact', async t => {
  const late = Promise.withResolvers<MediaStream>();
  const old = fakeMic(), current = fakeMic();
  let first = true, disconnected = 0;
  installMicrophone(t, () => {
    if (!first) return Promise.resolve(current.stream);
    first = false;
    return late.promise;
  });
  const context = {
    sampleRate: 48000,
    createMediaStreamSource(stream: MediaStream) {
      assert.equal(stream, current.stream);
      return { connect() {}, disconnect() { disconnected++; } };
    },
    createAnalyser: () => ({
      context, frequencyBinCount: 1024,
      getFloatFrequencyData: (bins: Float32Array) => bins.set(quiet),
    }),
  } as unknown as AudioContext;
  const input = new BreathInput();
  const cancel = new AbortController();
  const opening = input.open(context, cancel.signal);
  cancel.abort();
  await assert.rejects(opening, { name: 'AbortError' });
  await input.open(context, new AbortController().signal);
  late.resolve(old.stream);
  await late.promise;
  assert.equal(old.track.stops, 1);
  assert.equal(current.track.stops, 0);
  assert.equal(input.sample(123).ended, false);
  current.track.readyState = 'ended';
  assert.equal(input.sample(456).ended, true);
  input.close();
  assert.equal(disconnected, 1);
  assert.equal(current.track.stops, 1);
});

test('permission denial and failure connecting the stream do not leave a live microphone', async t => {
  const input = new BreathInput();
  const mic = fakeMic();
  let allow = false;
  installMicrophone(t, async () => {
    if (!allow) throw new DOMException('denied', 'NotAllowedError');
    return mic.stream;
  });
  const context = { createMediaStreamSource() { throw new Error('cannot connect'); } } as unknown as AudioContext;
  await assert.rejects(input.open(context, new AbortController().signal), { name: 'NotAllowedError' });
  allow = true;
  await assert.rejects(input.open(context, new AbortController().signal), /cannot connect/);
  assert.equal(input.sample(10).ended, true);
  assert.equal(mic.track.stops, 1);
});

test('aborting live capture stops all tracks but keeps the shared audio context running', async t => {
  const mic = fakeMic();
  const controller = new AbortController();
  const input = new BreathInput();
  installMicrophone(t, async () => mic.stream);
  let disconnections = 0;
  const context = {
    sampleRate: 48000,
    createMediaStreamSource: () => ({
      connect() {}, disconnect() { disconnections++; },
    }),
    createAnalyser: () => ({ context, frequencyBinCount: 1024 }),
    close() { assert.fail('capture must not close the playback context'); },
  } as unknown as AudioContext;
  await input.open(context, controller.signal);
  controller.abort();
  input.close();
  assert.equal(disconnections, 1);
  assert.equal(mic.track.stops, 1);
  assert.equal(input.sample(1000).ended, true);
});

test('a complete short puff between paints keeps its original onset and cannot score twice', async t => {
  const mic = fakeMic();
  installMicrophone(t, async () => mic.stream);
  const clock = { sampleRate: 48000, currentTime: 0 };
  const analyser = {
    context: clock, fftSize: 0,
    getFloatTimeDomainData(data: Float32Array) {
      const head = Math.round(clock.currentTime * clock.sampleRate);
      for (let i = 0; i < data.length; i++) {
        const s = head - data.length + i;
        const ms = s / 48;
        const wind = ms >= 1800 && ms < 1960 || ms >= 2590 && ms < 2770;
        data[i] = wind ? .035 * Math.sin(s * s * .0346) : 0;
      }
    },
  };
  const input = new BreathInput();
  const context = {
    ...clock, createMediaStreamSource: () => ({ connect() {}, disconnect() {} }),
    createAnalyser: () => analyser,
  } as unknown as AudioContext;
  await input.open(context, new AbortController().signal);
  const sample = (t: number) => {
    clock.currentTime = t / 1000;
    return input.sample(t);
  };
  for (let now = 0; now < 1800; now += 50) sample(now);
  const first = sample(2190);
  assert.ok(first.onsetMs !== null && Math.abs(first.onsetMs - 1800) < 32);
  assert.equal(first.active, false);
  assert.ok(first.lastWindMs! < 2010);
  assert.equal(sample(2190).onsetMs, null);
  assert.equal(sample(2530).onsetMs, null);
  const second = sample(2830);
  assert.ok(second.onsetMs !== null && Math.abs(second.onsetMs - 2590) < 32);
  assert.equal(sample(2840).onsetMs, null);
  input.close();
  assert.equal(mic.track.stops, 1);
});

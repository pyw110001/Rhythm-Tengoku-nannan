import assert from 'node:assert/strict';
import test from 'node:test';
import { playGreetingSound, WorkshopAudio } from '../src/audio.ts';
import { CHALLENGE, MAX_CALIBRATION_MS, TRACK } from '../src/rhythm.ts';
import { getAllSceneBests, getSceneBest, ratingFor, recordSceneBest } from '../src/score.ts';
import type { SceneId } from '../src/score.ts';
import {
  formatSignedMs, getSettings, resetOffset, stepOffset, subscribeSettings, updateSettings,
} from '../src/settings.ts';
import { renderGreeting } from '../src/sound.ts';

function withStorage(initial?: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  const storage = {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
    removeItem: (key: string) => { map.delete(key); },
    clear: () => { map.clear(); },
  };
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  return {
    map,
    restore() {
      if (old) Object.defineProperty(globalThis, 'localStorage', old);
      else Reflect.deleteProperty(globalThis, 'localStorage');
    },
  };
}

function withBlockedStorage() {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('storage blocked'); },
  });
  return () => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  };
}

test('settings persist offset under legacy key and other fields under settings-v1 with clamping', () => {
  const env = withStorage({ 'mallow-workshop/offset-ms': '42' });
  try {
    assert.deepEqual(getSettings(), {
      cat: 'mallow',
      bgmVolume: 1,
      sfxVolume: 1,
      muted: false,
      offsetMs: 42,
      hillKeyMode: false,
    });

    const updated = updateSettings({
      bgmVolume: 1.8,
      sfxVolume: -0.4,
      muted: true,
      offsetMs: 999,
      hillKeyMode: true,
    });
    assert.deepEqual(updated, {
      cat: 'mallow',
      bgmVolume: 1,
      sfxVolume: 0,
      muted: true,
      offsetMs: MAX_CALIBRATION_MS,
      hillKeyMode: true,
    });
    assert.equal(env.map.get('mallow-workshop/offset-ms'), String(MAX_CALIBRATION_MS));
    assert.deepEqual(JSON.parse(env.map.get('mallow-town/settings-v1')!), {
      cat: 'mallow',
      bgmVolume: 1,
      sfxVolume: 0,
      muted: true,
      hillKeyMode: true,
    });

    assert.equal(stepOffset(-200).offsetMs, MAX_CALIBRATION_MS - 200);
    assert.equal(stepOffset(-500).offsetMs, -MAX_CALIBRATION_MS);
    assert.equal(resetOffset().offsetMs, 0);
    assert.equal(env.map.get('mallow-workshop/offset-ms'), '0');
  } finally {
    env.restore();
  }
});

test('an older save keeps its sound, input and scores when switching cats across visits', () => {
  const key = 'mallow-town/settings-v1';
  const old = { hillKeyMode: true, muted: false, bgmVolume: .42, sfxVolume: .65 };
  const env = withStorage({ [key]: JSON.stringify(old), 'mallow-workshop/offset-ms': '35' });
  const seen: string[] = [];
  const off = subscribeSettings(settings => seen.push(settings.cat));
  try {
    assert.equal(getSettings().cat, 'mallow');
    recordSceneBest('ski', 'advanced', 88710, true, false);
    const previous = getSceneBest('ski', 'advanced');
    assert.equal(previous?.score, 88710);
    updateSettings({ cat: 'milk' });
    updateSettings({ cat: 'milk' });
    assert.deepEqual(seen, ['milk']);
    assert.deepEqual(JSON.parse(env.map.get(key)!), { ...old, cat: 'milk' });
    const reload = withStorage(Object.fromEntries(env.map));
    try {
      assert.deepEqual(getSettings(), { ...old, cat: 'milk', offsetMs: 35 });
      assert.deepEqual(getSceneBest('ski', 'advanced'), previous);
      updateSettings({ cat: 'mallow' });
      assert.deepEqual(getSceneBest('ski', 'advanced'), previous);
      assert.deepEqual(seen, ['milk', 'mallow']);
    } finally { reload.restore(); }
  } finally {
    off();
    env.restore();
  }
});

test('invalid saved character ids fall back to Mallow and never become art URLs', () => {
  const env = withStorage({ 'mallow-town/settings-v1': JSON.stringify({ cat: '../bad', muted: true }) });
  try {
    assert.equal(getSettings().cat, 'mallow');
    assert.equal(getSettings().muted, true);
  } finally { env.restore(); }
});

test('settings subscriptions notify on changes, unsubscribe cleanly, and survive blocked storage', () => {
  const restore = withBlockedStorage();
  try {
    const received: number[] = [];
    const unsubscribe = subscribeSettings(s => received.push(s.offsetMs));

    updateSettings({ bgmVolume: 0.65, sfxVolume: 0.4, muted: false, offsetMs: 0, hillKeyMode: false });
    stepOffset(15);
    stepOffset(0);
    stepOffset(-10);
    unsubscribe();
    stepOffset(25);

    assert.deepEqual(received.slice(-2), [15, 5]);
    assert.equal(getSettings().offsetMs, 30);
    assert.equal(getSettings().bgmVolume, 0.65);
    assert.equal(getSettings().sfxVolume, 0.4);
  } finally {
    restore();
    // Reset to clean defaults after blocked-storage test.
    updateSettings({ bgmVolume: 1, sfxVolume: 1, muted: false, offsetMs: 0, hillKeyMode: false });
  }
});

test('formatSignedMs formats positive, negative, zero, and fractional values cleanly', () => {
  assert.equal(formatSignedMs(0), '0 ms');
  assert.equal(formatSignedMs(-0), '0 ms');
  assert.equal(formatSignedMs(15), '+15 ms');
  assert.equal(formatSignedMs(-20), '-20 ms');
  assert.equal(formatSignedMs(12.6), '+13 ms');
  assert.equal(formatSignedMs(-4.2), '-4 ms');
  assert.equal(formatSignedMs(Number.NaN), '0 ms');
});

test('ratingFor maps exact score boundaries to S/A/B/C', () => {
  assert.equal(ratingFor(100000), 'S');
  assert.equal(ratingFor(95000), 'S');
  assert.equal(ratingFor(94999), 'A');
  assert.equal(ratingFor(85000), 'A');
  assert.equal(ratingFor(84999), 'B');
  assert.equal(ratingFor(70000), 'B');
  assert.equal(ratingFor(69999), 'C');
  assert.equal(ratingFor(0), 'C');
});

test('recordSceneBest persists records, retains FC/AP flags, and reads legacy workshop fallback', () => {
  const env = withStorage({
    [`mallow-workshop/best-v2/${TRACK.id}/easy`]: '88000',
    [`mallow-workshop/best-v3/${TRACK.id}/advanced`]: '96000',
  });
  try {
    // Legacy workshop fallback works before v1 keys exist.
    assert.deepEqual(getSceneBest('workshop', 'easy'), { score: 88000, rating: 'A', fc: false, ap: false });
    assert.deepEqual(getSceneBest('workshop', 'advanced'), { score: 96000, rating: 'S', fc: false, ap: false });
    assert.equal(getSceneBest('hill', 'easy'), null);

    // Lower score than legacy does not overwrite score, but does preserve FC.
    const mergedLegacy = recordSceneBest('workshop', 'easy', 86000, true, false);
    assert.equal(mergedLegacy.improved, false);
    assert.deepEqual(mergedLegacy.best, { score: 88000, rating: 'A', fc: true, ap: false });

    // New scene record tracks score, FC, and AP retention across runs.
    const first = recordSceneBest('ski', 'advanced', 91000, true, false);
    assert.equal(first.improved, true);
    assert.deepEqual(first.best, { score: 91000, rating: 'A', fc: true, ap: false });

    // Higher score without FC still retains previously earned FC.
    const higher = recordSceneBest('ski', 'advanced', 97000, false, false);
    assert.equal(higher.improved, true);
    assert.deepEqual(higher.best, { score: 97000, rating: 'S', fc: true, ap: false });

    // Lower score with AP sets both AP and FC while keeping higher score.
    const apRun = recordSceneBest('ski', 'advanced', 95000, false, true);
    assert.equal(apRun.improved, false);
    assert.deepEqual(apRun.best, { score: 97000, rating: 'S', fc: true, ap: true });

    const persisted = JSON.parse(env.map.get('mallow-town/best-v1/ski/advanced')!);
    assert.deepEqual(persisted, { score: 97000, rating: 'S', fc: true, ap: true });

    const all = getAllSceneBests();
    assert.deepEqual(Object.keys(all).sort(), ['aerobics', 'hill', 'ski', 'surf', 'workshop'] satisfies SceneId[]);
    assert.deepEqual(all.ski.advanced, { score: 97000, rating: 'S', fc: true, ap: true });
    assert.deepEqual(all.workshop.advanced, { score: 96000, rating: 'S', fc: false, ap: false });
    assert.deepEqual(all.aerobics, {});
  } finally {
    env.restore();
  }
});

test('scene records stay available in memory when storage is blocked', () => {
  const restore = withBlockedStorage();
  try {
    const first = recordSceneBest('surf', 'easy', 82000, false, false);
    assert.equal(first.improved, true);
    assert.deepEqual(getSceneBest('surf', 'easy'), { score: 82000, rating: 'B', fc: false, ap: false });

    const second = recordSceneBest('surf', 'easy', 80000, true, false);
    assert.equal(second.improved, false);
    assert.deepEqual(getSceneBest('surf', 'easy'), { score: 82000, rating: 'B', fc: true, ap: false });
  } finally {
    restore();
  }
});

test('renderGreeting produces a warm, click-free two-note chime across sample rates', () => {
  for (const rate of [32000, 44100, 48000, 96000]) {
    const fakeContext = {
      sampleRate: rate,
      createBuffer(channels: number, frames: number, sampleRate: number) {
        assert.equal(channels, 1);
        const samples = new Float32Array(frames);
        return { duration: frames / sampleRate, getChannelData: () => samples };
      },
    } as unknown as AudioContext;

    const buffer = renderGreeting(fakeContext);
    assert.ok(buffer.duration >= 0.22 && buffer.duration <= 0.26);
    const data = buffer.getChannelData(0);
    assert.equal(data[0], 0);
    assert.equal(data.at(-1), 0);
    assert.ok(data.every(sample => Number.isFinite(sample) && Math.abs(sample) < 0.95));
    // First note onset energy
    const firstHalf = data.slice(0, Math.floor(0.08 * rate));
    const secondHalf = data.slice(Math.floor(0.085 * rate), Math.floor(0.18 * rate));
    assert.ok(firstHalf.some(v => Math.abs(v) > 0.15));
    assert.ok(secondHalf.some(v => Math.abs(v) > 0.15));
  }
});

test('WorkshopAudio routes BGM and SFX to independent live-updated gain buses and greeting fails safely', async () => {
  const env = withStorage();
  const originalAudio = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
  try {
    // playGreetingSound must not throw when AudioContext is unavailable.
    Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: undefined });
    assert.doesNotThrow(() => playGreetingSound());

    const gains: { gain: { value: number }; connectedTo: unknown }[] = [];
    const sources: { buffer: AudioBuffer | null; connectedTo: unknown; started: boolean }[] = [];
    class MockContext {
      state = 'running';
      currentTime = 1;
      sampleRate = 48000;
      destination = { name: 'destination' };
      createBuffer(channels: number, frames: number, rate: number) {
        assert.equal(channels, 1);
        const samples = new Float32Array(frames);
        return { duration: frames / rate, getChannelData: () => samples };
      }
      createGain() {
        const node = {
          connectedTo: null as unknown,
          connect(target: unknown) { node.connectedTo = target; },
          disconnect() {},
          gain: {
            value: 0,
            cancelScheduledValues() {},
            setValueAtTime() {},
            linearRampToValueAtTime() {},
          },
        };
        gains.push(node);
        return node;
      }
      createBufferSource() {
        const source = {
          buffer: null as AudioBuffer | null,
          connectedTo: null as unknown,
          started: false,
          onended: null as (() => void) | null,
          connect(target: unknown) { source.connectedTo = target; },
          disconnect() {},
          stop() { this.onended?.(); },
          start() { source.started = true; },
        };
        sources.push(source);
        return source;
      }
    }

    Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: MockContext });
    const audio = new WorkshopAudio('workshop');
    await audio.unlock();
    // Bus 0 = bgmGain, Bus 1 = sfxGain
    assert.equal(gains.length, 2);
    const [bgmGain, sfxGain] = gains;
    const baseBgm = 0.54 * 0.88;
    assert.ok(Math.abs(bgmGain.gain.value - baseBgm) < 1e-9);
    assert.equal(sfxGain.gain.value, 1);

    const music = { duration: CHALLENGE.durationMs / 1000 } as AudioBuffer;
    audio.play(music, CHALLENGE);
    audio.playTap();
    // Music source connects to envelope -> bgmGain; tap source connects directly to sfxGain.
    assert.equal(sources.length, 2);
    assert.notEqual(sources[0].connectedTo, sfxGain);
    assert.equal(sources[1].connectedTo, sfxGain);

    // Live settings update scales BGM and SFX independently.
    updateSettings({ bgmVolume: 0.5, sfxVolume: 0.25 });
    assert.ok(Math.abs(bgmGain.gain.value - baseBgm * 0.5) < 1e-9);
    assert.equal(sfxGain.gain.value, 0.25);

    // Muting zeros both buses; unmuting restores independent levels.
    updateSettings({ muted: true });
    assert.equal(bgmGain.gain.value, 0);
    assert.equal(sfxGain.gain.value, 0);

    // Greeting sound does not trigger while muted.
    const beforeMutedGreeting = sources.length;
    audio.playGreeting();
    assert.equal(sources.length, beforeMutedGreeting);

    updateSettings({ muted: false });
    assert.ok(Math.abs(bgmGain.gain.value - baseBgm * 0.5) < 1e-9);
    assert.equal(sfxGain.gain.value, 0.25);

    audio.playGreeting();
    assert.equal(sources.length, beforeMutedGreeting + 1);
    assert.equal(sources.at(-1)!.connectedTo, sfxGain);

    // Standalone playGreetingSound works when unmuted.
    const beforeStandalone = sources.length;
    playGreetingSound();
    assert.equal(sources.length, beforeStandalone + 1);
  } finally {
    if (originalAudio) Object.defineProperty(globalThis, 'AudioContext', originalAudio);
    else Reflect.deleteProperty(globalThis, 'AudioContext');
    env.restore();
  }
});

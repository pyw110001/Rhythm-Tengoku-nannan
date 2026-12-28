import { BEAT_MS, CHALLENGE, COUNT_IN_BEATS, TRACK, songTimeMs } from './rhythm.ts';
import type { Chart, OutputAnchor } from './rhythm.ts';
import { HILL_BEAT_MS, HILL_DURATION_MS } from './hill-rhythm.ts';
import { renderGreeting, renderPuff, renderTap, renderSportTap } from './sound.ts';
import { getSettings, subscribeSettings } from './settings.ts';
import type { GameSettings } from './settings.ts';
import type { Sport } from './sports-rhythm.ts';
import { sportTracks } from './sports-tracks.ts';

interface Playback {
  startSeconds: number;
  output: GainNode;
  source: AudioBufferSourceNode;
}

const volume = 0.54 * 0.88;
export const playbackHint = () => typeof AudioContext === 'function'
  ? '请检查声音输出和配乐文件后重试。'
  : '当前浏览器不支持游戏音频，请换用支持 Web Audio 的浏览器。';
const tracks = {
  ...sportTracks,
  workshop: { id: TRACK.id, beatMs: BEAT_MS, durationMs: CHALLENGE.durationMs },
  hill: { id: 'dandelion-hill', beatMs: HILL_BEAT_MS, durationMs: HILL_DURATION_MS },
};

function musicGainLevel(settings: GameSettings = getSettings()): number {
  return settings.muted ? 0 : volume * settings.bgmVolume;
}

function sfxGainLevel(settings: GameSettings = getSettings()): number {
  return settings.muted ? 0 : settings.sfxVolume;
}

let greetingContext: AudioContext | null = null;
let greetingGain: GainNode | null = null;
let greetingUnsubscribe: (() => void) | null = null;
const greetingBuffers = new WeakMap<AudioContext, AudioBuffer>();

function getGreetingBuffer(context: AudioContext): AudioBuffer {
  let buffer = greetingBuffers.get(context);
  if (!buffer) {
    buffer = renderGreeting(context);
    greetingBuffers.set(context, buffer);
  }
  return buffer;
}

export function playGreetingSound(): void {
  const settings = getSettings();
  const level = sfxGainLevel(settings);
  if (level <= 0 || typeof AudioContext !== 'function') return;
  try {
    if (!greetingContext || greetingContext.state === 'closed') {
      greetingContext = new AudioContext({ latencyHint: 'interactive' });
      greetingGain = greetingContext.createGain();
      greetingGain.gain.value = level;
      greetingGain.connect(greetingContext.destination);
      if (!greetingUnsubscribe) {
        greetingUnsubscribe = subscribeSettings(next => {
          if (greetingGain) greetingGain.gain.value = sfxGainLevel(next);
        });
      }
    }
    const context = greetingContext;
    const gain = greetingGain!;
    gain.gain.value = level;
    const trigger = () => {
      if (context.state !== 'running') return;
      const source = context.createBufferSource();
      source.buffer = getGreetingBuffer(context);
      source.connect(gain);
      source.onended = () => source.disconnect();
      source.start();
    };
    if (context.state === 'running') {
      trigger();
    } else if (typeof context.resume === 'function') {
      void context.resume().then(trigger).catch(() => {});
    }
  } catch {
    // Greeting feedback is optional; ignore audio initialization errors cleanly.
  }
}

export class WorkshopAudio {
  private readonly scene: keyof typeof tracks;
  private context: AudioContext | null = null;
  private music: Promise<AudioBuffer> | null = null;
  private effect: AudioBuffer | null = null;
  private breathHit: AudioBuffer | null = null;
  private sportEffects: Partial<Record<Sport, AudioBuffer>> = {};
  private playback: Playback | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private previewGain: GainNode | null = null;
  private unsubscribeSettings: (() => void) | null = null;

  constructor(scene: keyof typeof tracks = 'workshop') {
    this.scene = scene;
  }

  private ensureBuses(context: AudioContext): { bgm: GainNode; sfx: GainNode } {
    if (!this.bgmGain) {
      this.bgmGain = context.createGain();
      this.bgmGain.gain.value = musicGainLevel();
      this.bgmGain.connect(context.destination);
    }
    if (!this.sfxGain) {
      this.sfxGain = context.createGain();
      this.sfxGain.gain.value = sfxGainLevel();
      this.sfxGain.connect(context.destination);
    }
    if (!this.unsubscribeSettings) {
      this.unsubscribeSettings = subscribeSettings(settings => this.applySettings(settings));
    }
    return { bgm: this.bgmGain, sfx: this.sfxGain };
  }

  private applySettings(settings: GameSettings): void {
    const bgm = musicGainLevel(settings);
    const sfx = sfxGainLevel(settings);
    if (this.bgmGain) this.bgmGain.gain.value = bgm;
    if (this.previewGain) this.previewGain.gain.value = bgm;
    if (this.sfxGain) this.sfxGain.gain.value = sfx;
  }

  async unlock(): Promise<void> {
    if (!this.context) {
      if (typeof AudioContext !== 'function') throw new DOMException(playbackHint(), 'NotSupportedError');
      this.context = new AudioContext({ latencyHint: 'interactive' });
    }
    if (this.context.state !== 'running') await this.context.resume();
    if (this.context.state !== 'running') throw new Error('音频设备暂不可用');
    this.ensureBuses(this.context);
    this.effect ??= this.scene === 'hill' ? renderPuff(this.context) : renderTap(this.context);
  }

  // Capture and playback share one audio clock. Capture never routes to the output.
  get inputContext(): AudioContext {
    if (!this.context) throw new Error('请先启用音频');
    return this.context;
  }

  get running(): boolean {
    return this.context?.state === 'running';
  }

  prepareMusic(): Promise<AudioBuffer> {
    if (!this.music) {
      this.music = this.decodeMusic().catch((error) => {
        this.music = null;
        throw error;
      });
    }
    return this.music;
  }

  async preview(signal: AbortSignal): Promise<void> {
    await this.unlock();
    if (signal.aborted) return;
    const music = await this.prepareMusic();
    if (signal.aborted) return;
    const context = this.inputContext;
    const gain = context.createGain();
    gain.gain.value = musicGainLevel();
    gain.connect(context.destination);
    this.previewGain = gain;
    const source = context.createBufferSource();
    source.buffer = music;
    source.connect(gain);
    const stop = () => {
      if (this.previewGain === gain) this.previewGain = null;
      const now = context.currentTime;
      gain.gain.linearRampToValueAtTime(0, now + 0.012);
      source.stop(now + 0.014);
    };
    try {
      await new Promise<void>(resolve => {
        source.onended = () => resolve();
        signal.addEventListener('abort', stop, { once: true });
        source.start();
      });
    } finally {
      if (this.previewGain === gain) this.previewGain = null;
      signal.removeEventListener('abort', stop);
      source.disconnect();
      gain.disconnect();
    }
  }

  // Schedule only the recording. No count-in, demonstration or target sounds.
  play(music: AudioBuffer, clip: Pick<Chart, 'durationMs' | 'sourceStartMs'>, fromMs = 0): void {
    this.stop();
    const context = this.inputContext;
    const { bgm } = this.ensureBuses(context);
    bgm.gain.value = musicGainLevel();
    const source = context.createBufferSource();
    const output = context.createGain();
    const track = tracks[this.scene];
    const pickup = 'beats' in track && fromMs === 0 ? track.beats[0] : 0;
    const first = context.currentTime + 0.05 + (COUNT_IN_BEATS * track.beatMs - pickup) / 1000;
    const offset = (clip.sourceStartMs + fromMs) / 1000;
    const duration = (clip.durationMs - fromMs) / 1000;
    source.buffer = music;
    source.connect(output);
    output.connect(bgm);
    output.gain.value = 1;
    // Fade only cuts inside the recording. The original intro and final chord are mastered.
    if (offset > 0) {
      output.gain.setValueAtTime(0, first);
      output.gain.linearRampToValueAtTime(1, first + 0.004);
    }
    if (offset + duration < music.duration - 0.03) {
      output.gain.setValueAtTime(1, first + duration - 0.085);
      output.gain.linearRampToValueAtTime(0, first + duration);
    }
    source.start(first, offset, duration);
    // A drill starts at local time zero even if its music comes from the ending.
    this.playback = { source, output, startSeconds: first - fromMs / 1000 };
  }

  playTap(): void {
    if (this.scene === 'workshop' && this.playback) this.playEffect();
  }

  playSportTap(sport: Sport): void {
    if (!this.playback || !this.context) return;
    const buffer = this.sportEffects[sport] ??= renderSportTap(this.context, sport);
    this.playEffect(buffer);
  }

  // Trial puffs are audible before the song starts. Only a physical onset calls this.
  playPuff(hit = false): void {
    if (this.scene !== 'hill' || !this.context) return;
    if (hit) this.breathHit ??= renderPuff(this.context, true);
    this.playEffect(hit ? this.breathHit : this.effect);
  }

  playGreeting(): void {
    if (!this.context) {
      playGreetingSound();
      return;
    }
    if (sfxGainLevel() <= 0) return;
    const buffer = getGreetingBuffer(this.context);
    if (this.context.state === 'running') {
      this.playEffect(buffer);
    } else if (typeof this.context.resume === 'function') {
      void this.context.resume().then(() => this.playEffect(buffer)).catch(() => {});
    }
  }

  private playEffect(effect = this.effect): void {
    const { context } = this;
    if (!effect || context?.state !== 'running') return;
    const { sfx } = this.ensureBuses(context);
    sfx.gain.value = sfxGainLevel();
    const source = context.createBufferSource();
    source.buffer = effect;
    source.connect(sfx);
    source.onended = () => source.disconnect();
    source.start();
  }

  position(eventMs = performance.now()): number {
    const { context, playback } = this;
    if (!context || !playback) return 0;
    const now = performance.now();
    const output = context.getOutputTimestamp?.();
    let anchor: OutputAnchor;
    if (output && typeof output.contextTime === 'number' && Number.isFinite(output.contextTime)
        && typeof output.performanceTime === 'number' && output.performanceTime > 0
        && Math.abs(output.performanceTime - now) < 1000) {
      anchor = { contextTime: output.contextTime, performanceTime: output.performanceTime };
    } else {
      anchor = {
        contextTime: context.currentTime - (context.baseLatency || 0) - (context.outputLatency || 0),
        performanceTime: now,
      };
    }
    return songTimeMs(eventMs, playback.startSeconds, anchor);
  }

  stop(): void {
    const { context, playback } = this;
    this.playback = null;
    if (!context || !playback) return;
    const { output, source } = playback;
    const now = context.currentTime;
    if (typeof output.gain.cancelAndHoldAtTime === 'function') {
      output.gain.cancelAndHoldAtTime(now);
    } else {
      const level = output.gain.value;
      output.gain.cancelScheduledValues(now);
      output.gain.setValueAtTime(level, now);
    }
    output.gain.linearRampToValueAtTime(0, now + 0.012);
    source.stop(now + 0.014);
    globalThis.setTimeout(() => {
      source.disconnect();
      output.disconnect();
    }, 35);
  }

  private async decodeMusic(): Promise<AudioBuffer> {
    const context = this.inputContext;
    const track = tracks[this.scene];
    const response = await fetch(`${import.meta.env.BASE_URL}audio/${track.id}.mp3`);
    if (!response.ok) throw new Error(`配乐载入失败 (${response.status})`);
    const music = await context.decodeAudioData(await response.arrayBuffer());
    if (Math.abs(music.duration - track.durationMs / 1000) > 0.03) {
      throw new Error('配乐时长与谱面不符');
    }
    return music;
  }
}

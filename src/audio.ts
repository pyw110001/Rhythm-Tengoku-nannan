import { BEAT_MS, CHALLENGE, COUNT_IN_BEATS, TRACK, songTimeMs } from './rhythm.ts';
import type { Chart, OutputAnchor } from './rhythm.ts';
import { HILL_BEAT_MS, HILL_DURATION_MS } from './hill-rhythm.ts';
import { renderPuff, renderTap } from './sound.ts';

interface Playback {
  startSeconds: number;
  output: GainNode;
  source: AudioBufferSourceNode;
}

const volume = 0.54 * 0.88;
const tracks = {
  workshop: { id: TRACK.id, beatMs: BEAT_MS, durationMs: CHALLENGE.durationMs },
  hill: { id: 'dandelion-hill', beatMs: HILL_BEAT_MS, durationMs: HILL_DURATION_MS },
};

export class WorkshopAudio {
  private readonly scene: keyof typeof tracks;
  private context: AudioContext | null = null;
  private music: Promise<AudioBuffer> | null = null;
  private effect: AudioBuffer | null = null;
  private playback: Playback | null = null;

  constructor(scene: keyof typeof tracks = 'workshop') {
    this.scene = scene;
  }

  async unlock(): Promise<void> {
    if (!this.context) this.context = new AudioContext({ latencyHint: 'interactive' });
    if (this.context.state !== 'running') await this.context.resume();
    if (this.context.state !== 'running') throw new Error('音频设备暂不可用');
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
    gain.gain.value = volume;
    gain.connect(context.destination);
    const source = context.createBufferSource();
    source.buffer = music;
    source.connect(gain);
    const stop = () => {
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
      signal.removeEventListener('abort', stop);
      source.disconnect();
      gain.disconnect();
    }
  }

  // Schedule only the recording. No count-in, demonstration or target sounds.
  play(music: AudioBuffer, clip: Pick<Chart, 'durationMs' | 'sourceStartMs'>, fromMs = 0): void {
    this.stop();
    const context = this.inputContext;
    const source = context.createBufferSource();
    const output = context.createGain();
    const first = context.currentTime + 0.05 + COUNT_IN_BEATS * tracks[this.scene].beatMs / 1000;
    const offset = (clip.sourceStartMs + fromMs) / 1000;
    const duration = (clip.durationMs - fromMs) / 1000;
    source.buffer = music;
    source.connect(output);
    output.connect(context.destination);
    output.gain.value = volume;
    // Fade only cuts inside the recording. The original intro and final chord are mastered.
    if (offset > 0) {
      output.gain.setValueAtTime(0, first);
      output.gain.linearRampToValueAtTime(volume, first + 0.004);
    }
    if (offset + duration < music.duration - 0.03) {
      output.gain.setValueAtTime(volume, first + duration - 0.085);
      output.gain.linearRampToValueAtTime(0, first + duration);
    }
    source.start(first, offset, duration);
    // A drill starts at local time zero even if its music comes from the ending.
    this.playback = { source, output, startSeconds: first - fromMs / 1000 };
  }

  playTap(): void {
    if (this.scene === 'workshop' && this.playback) this.playEffect(this.playback.output);
  }

  // Trial puffs are audible before the song starts. Only a physical onset calls this.
  playPuff(): void {
    if (this.scene === 'hill' && this.context) this.playEffect(this.context.destination);
  }

  private playEffect(output: AudioNode): void {
    const { context, effect } = this;
    if (!effect || context?.state !== 'running') return;
    const source = context.createBufferSource();
    source.buffer = effect;
    source.connect(output);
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
    output.gain.cancelAndHoldAtTime(now);
    output.gain.linearRampToValueAtTime(0, now + 0.012);
    source.stop(now + 0.014);
    window.setTimeout(() => {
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

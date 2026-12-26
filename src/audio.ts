import { BEAT_MS, CHALLENGE, COUNT_IN_BEATS, TRACK, songTimeMs } from './rhythm.ts';
import type { Chart, OutputAnchor } from './rhythm.ts';
import { renderTap } from './sound.ts';

interface Playback {
  startSeconds: number;
  output: GainNode;
  source: AudioBufferSourceNode;
}

const volume = 0.54 * 0.88;

export class WorkshopAudio {
  private context: AudioContext | null = null;
  private music: Promise<AudioBuffer> | null = null;
  private tapBuffer: AudioBuffer | null = null;
  private playback: Playback | null = null;

  async unlock(): Promise<void> {
    if (!this.context) this.context = new AudioContext({ latencyHint: 'interactive' });
    if (this.context.state !== 'running') await this.context.resume();
    if (this.context.state !== 'running') throw new Error('音频设备暂不可用');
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
    const context = this.requireContext();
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
    const context = this.requireContext();
    this.tapBuffer ??= renderTap(context);
    const source = context.createBufferSource();
    const output = context.createGain();
    const first = context.currentTime + 0.05 + COUNT_IN_BEATS * BEAT_MS / 1000;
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
    const { context, playback, tapBuffer } = this;
    if (!playback || !tapBuffer || context?.state !== 'running') return;
    const source = context.createBufferSource();
    source.buffer = tapBuffer;
    source.connect(playback.output);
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

  private requireContext(): AudioContext {
    if (!this.context) throw new Error('请先启用音频');
    return this.context;
  }

  private async decodeMusic(): Promise<AudioBuffer> {
    const context = this.requireContext();
    const response = await fetch(`${import.meta.env.BASE_URL}audio/${TRACK.id}.mp3`);
    if (!response.ok) throw new Error(`配乐载入失败 (${response.status})`);
    const music = await context.decodeAudioData(await response.arrayBuffer());
    if (Math.abs(music.duration - CHALLENGE.durationMs / 1000) > 0.03) {
      throw new Error('配乐时长与谱面不符');
    }
    return music;
  }
}

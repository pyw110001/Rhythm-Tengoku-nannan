import { BEAT_MS, CALIBRATION_BEATS, CHALLENGE, COUNT_IN_BEATS, MISS_GRACE_MS, isReply, songTimeMs } from './rhythm.ts';
import type { Chart, OutputAnchor } from './rhythm.ts';
import { renderMusic, renderSound } from './sound.ts';
import type { Sound } from './sound.ts';

interface Playback {
  startSeconds: number;
  output: GainNode;
  sources: Set<AudioBufferSourceNode>;
}

const soundNames: Sound[] = [
  'cue-low', 'cue-high', 'wood', 'handoff', 'clasp', 'downbeat', 'tap', 'echo-extra', 'lamp', 'wrong', 'count',
];
const prepareSeconds = 0.14;
const challengeMusicUrl = `${import.meta.env.BASE_URL}audio/the-show-must-be-go.mp3`;
const challengeVolume = 0.54;

export class WorkshopAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly practiceMusic = new WeakMap<Chart, AudioBuffer>();
  private challengeMusic: Promise<AudioBuffer> | null = null;
  private sounds = new Map<Sound, AudioBuffer>();
  private playback: Playback | null = null;

  async unlock(): Promise<void> {
    if (!this.context) {
      this.context = new AudioContext({ latencyHint: 'interactive' });
      this.master = this.context.createGain();
      this.master.gain.value = 0.88;
      this.master.connect(this.context.destination);
    }
    if (this.context.state !== 'running') await this.context.resume();
    if (this.context.state !== 'running') throw new Error('音频设备暂不可用');
  }

  get running(): boolean {
    return this.context?.state === 'running';
  }

  loadChallengeMusic(): Promise<AudioBuffer> {
    if (!this.challengeMusic) {
      this.challengeMusic = this.decodeChallengeMusic().catch((error) => {
        this.challengeMusic = null;
        throw error;
      });
    }
    return this.challengeMusic;
  }

  playChart(chart: Chart, recording?: AudioBuffer): void {
    const context = this.requireContext();
    this.prepareSounds(context);
    let music = recording ?? this.practiceMusic.get(chart);
    if (!music) {
      music = renderMusic(context, chart);
      this.practiceMusic.set(chart, music);
    }
    const playback = this.begin();
    const start = playback.startSeconds;

    const accompaniment = context.createGain();
    const volume = recording ? challengeVolume : 0.83;
    accompaniment.gain.value = volume;
    accompaniment.connect(playback.output);
    const end = start + chart.durationMs / 1000;
    accompaniment.gain.setValueAtTime(volume, end - (recording ? 0.24 : 0.12));
    accompaniment.gain.linearRampToValueAtTime(0, end);
    this.schedule(playback, music, start, accompaniment, chart.durationMs / 1000);

    const cue = (sound: Sound, atMs: number) => {
      const at = start + atMs / 1000;
      if (recording) this.duckForCue(accompaniment.gain, at, start);
      this.scheduleSound(playback, sound, at);
    };
    for (const { turns } of chart.phrases) {
      for (const turn of turns) {
        const reply = isReply(turn);
        turn.cuesMs.forEach((at, index) => cue(reply ? 'wood' : index === 0 ? 'cue-low' : 'cue-high', at));
        if (reply) {
          cue(turn.pattern === 'relay' ? 'clasp' : 'handoff', turn.handoffMs);
          cue('downbeat', turn.targetsMs[0]);
        }
        if (!turn.demonstration) continue;
        for (const target of turn.targetsMs) {
          this.scheduleSound(playback, reply ? 'tap' : 'lamp', start + target / 1000);
        }
        if (reply && !recording) this.scheduleSound(playback, 'lamp', start + (turn.closeMs + MISS_GRACE_MS) / 1000);
      }
    }
  }

  playCalibration(): void {
    this.prepareSounds(this.requireContext());
    const playback = this.begin();
    for (let beat = 0; beat < CALIBRATION_BEATS; beat += 1) {
      this.scheduleSound(playback, 'cue-high', playback.startSeconds + beat * BEAT_MS / 1000);
    }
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

  feedbackAt(sound: 'lamp' | 'tap' | 'wrong' | 'echo-extra', impactMs: number): number {
    const { playback, context } = this;
    if (!playback || context?.state !== 'running') return impactMs;
    // Output time can be behind the render clock. Share the first playable instant with the animation.
    const audioTime = Math.max(playback.startSeconds + impactMs / 1000, context.currentTime + 128 / context.sampleRate);
    this.scheduleSound(playback, sound, audioTime);
    return (audioTime - playback.startSeconds) * 1000;
  }

  stop(): void {
    const { context, playback } = this;
    this.playback = null;
    if (!context || !playback) return;
    const now = context.currentTime;
    playback.output.gain.setValueAtTime(1, now);
    playback.output.gain.linearRampToValueAtTime(0, now + 0.012);
    for (const source of playback.sources) source.stop(now + 0.014);
    window.setTimeout(() => {
      for (const source of playback.sources) source.disconnect();
      playback.sources.clear();
      playback.output.disconnect();
    }, 35);
  }

  private requireContext(): AudioContext {
    if (!this.context || !this.master) throw new Error('请先启用音频');
    return this.context;
  }

  private async decodeChallengeMusic(): Promise<AudioBuffer> {
    const context = this.requireContext();
    const response = await fetch(challengeMusicUrl);
    if (!response.ok) throw new Error(`正式关配乐载入失败 (${response.status})`);
    const music = await context.decodeAudioData(await response.arrayBuffer());
    if (Math.abs(music.duration - CHALLENGE.durationMs / 1000) > 0.03) {
      throw new Error('正式关配乐时长与谱面不符');
    }
    return music;
  }

  private duckForCue(gain: AudioParam, at: number, start: number) {
    const quiet = challengeVolume * 0.49;
    if (at === start) gain.setValueAtTime(quiet, start);
    else {
      gain.setValueAtTime(challengeVolume, Math.max(start, at - 0.04));
      gain.linearRampToValueAtTime(quiet, at);
    }
    gain.setValueAtTime(quiet, at + 0.065);
    gain.linearRampToValueAtTime(challengeVolume, at + 0.155);
  }

  private prepareSounds(context: AudioContext) {
    if (this.sounds.size > 0) return;
    for (const sound of soundNames) this.sounds.set(sound, renderSound(context, sound));
  }

  private begin(): Playback {
    this.stop();
    const context = this.requireContext();
    const output = context.createGain();
    output.connect(this.master!);
    const countStartsAt = context.currentTime + prepareSeconds;
    const startSeconds = countStartsAt + COUNT_IN_BEATS * BEAT_MS / 1000;
    const playback: Playback = { startSeconds, output, sources: new Set() };
    this.playback = playback;
    for (let beat = 0; beat < COUNT_IN_BEATS; beat += 1) {
      this.scheduleSound(playback, 'count', countStartsAt + beat * BEAT_MS / 1000);
    }
    return playback;
  }

  private scheduleSound(playback: Playback, sound: Sound, when: number) {
    this.schedule(playback, this.sounds.get(sound)!, when, playback.output);
  }

  private schedule(
    playback: Playback,
    buffer: AudioBuffer,
    when: number,
    output: AudioNode,
    duration?: number,
  ) {
    const source = this.requireContext().createBufferSource();
    source.buffer = buffer;
    source.connect(output);
    playback.sources.add(source);
    source.onended = () => {
      playback.sources.delete(source);
      source.disconnect();
    };
    if (duration === undefined) source.start(when);
    else source.start(when, 0, duration);
  }
}

import { WindSpectrum } from './wind-spectrum.ts';

export interface BreathSample {
  /** Input level, including speech and room noise. */
  level: number;
  /** Continuous wind evidence, including soft puffs before confirmation. */
  wind: number;
  active: boolean;
  /** Most recent wind energy before the release debounce, in performance time. */
  lastWindMs?: number;
  /** First rise in performance.now() time, reported once after confirmation. */
  onsetMs: number | null;
  calibrated: boolean;
  ended: boolean;
}

export type BreathSensitivity = 'normal' | 'high';

const CALIBRATION_MS = 1500;
const CONFIRM_MS = 36;
const RELEASE_MS = 180;
const ECHO_GUARD_MS = 280;
// Mean of squared Blackman window coefficients, used to recover input RMS.
const POWER_SCALE = 2 / 0.3046;
const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Analyse the Blackman-windowed spectrum without saving microphone samples. */
function measure(bins: Float32Array, binHz: number) {
  let low = 0, mid = 0, air = 0;
  let lowSq = 0, midSq = 0, airSq = 0;
  let midLog = 0, midCount = 0, lowerLog = 0, lowerCount = 0, lower = 0;
  let center = 0, centerLog = 0, centerCount = 0;
  let rumble = 0, prev = 0, prev2 = 0, strongest = 0;
  // Skip DC. Measure how many bins carry energy, so a high/low cut at the
  // microphone doesn't zero a whole band's flatness estimate.
  for (let i = 1; i < bins.length && i * binHz < 8000; i++) {
    const hz = i * binHz;
    const db = Math.max(-160, bins[i]);
    const power = 10 ** (db / 10);
    strongest = Math.max(strongest, power + prev + prev2);
    prev2 = prev;
    prev = power;
    if (hz >= 115 && hz < 820) {
      lower += power;
      lowerLog += db;
      lowerCount++;
    }
    if (hz < 250) {
      low += power;
      lowSq += power * power;
      if (i === 1) rumble += power;
    } else if (hz < 1800) {
      mid += power;
      midLog += db;
      midCount++;
      if (hz >= 500 && hz < 1300) {
        center += power;
        centerLog += db;
        centerCount++;
      }
      midSq += power * power;
    } else {
      air += power;
      airSq += power * power;
    }
  }
  const total = low + mid + air;
  const lowWidth = low * low / (lowSq + 1e-30);
  const midWidth = mid * mid / (midSq + 1e-30);
  const airWidth = air * air / (airSq + 1e-30);
  const rms = Math.sqrt(total * POWER_SCALE);
  // Geometric mean suppresses isolated peaks from singing and instruments.
  // Overlapping windows let a narrow headset passband contribute on its own.
  const midBroad = 10 ** (midLog / midCount / 10) * midCount;
  const lowerBroad = 10 ** (lowerLog / lowerCount / 10) * lowerCount;
  const centerBroad = 10 ** (centerLog / centerCount / 10) * centerCount;

  // Direct wind on the capsule has very low frequency pressure fluctuations.
  // Require a broader spectrum when the bass could be part of the backing.
  const bassOnly = low > 0.99 * total && lowWidth > 5;
  const mixedRumble = midBroad > 0.025 * mid && midWidth > 3.6 && rumble > 0.004 * total + 0.015 * low;
  const turbulence = low > 0.10 * total && lowWidth > 2.85 && (
    rumble > 0.042 * total || mixedRumble || (low > 0.85 * total && rumble > 0.014 * total)
  );
  // In a dense mix, demand flatter low mids to reject clusters of notes.
  const lowerFlatness = midWidth < 9 && low > 0.10 * total ? 0.315 : 0.41;
  const body = mid > 0.09 * total && (
    midBroad > 0.12 * mid || (midWidth > 14 && mid > 0.99 * total)
    || (midWidth > 4 && lowerBroad > lowerFlatness * lower && lower > 0.18 * total)
    || (centerBroad > 0.26 * center && center > 0.13 * total)
  );
  const hiss = air > 0.035 * total && airWidth > 32;
  const bassNoise = bassOnly ? low * 0.35 : rumble * 4;
  const bodyNoise = body ? Math.max(lowerBroad, centerBroad, mid * 0.05) : 0;
  const noise = Math.sqrt((bassNoise + midBroad + air + bodyNoise) * POWER_SCALE);
  const windy = (bassOnly || turbulence || body || hiss) && strongest < total * 0.90;
  return { rms, noise, windy, broadband: air > 0.60 * total };
}

export class BreathDetector {
  private startMs = -1;
  private lastMs = -1;
  private calibration: number[] = [];
  private floor = 0;
  private consecutive = 0;
  private riseMs: number | null = null;
  private lastWindMs = -Infinity;
  private lastOnsetMs = -Infinity;
  private active = false;
  private level = 0;
  private wind = 0;
  private sensitivity: BreathSensitivity = 'normal';

  setSensitivity(value: BreathSensitivity): void {
    this.sensitivity = value;
  }

  sample(bins: Float32Array, rate: number, nowMs: number): BreathSample {
    const { rms, noise, windy, broadband } = measure(bins, rate / (bins.length * 2));
    if (this.startMs < 0) this.startMs = nowMs;
    const age = nowMs - this.startMs;
    const dt = Math.max(0, Math.min(100, nowMs - this.lastMs));
    this.lastMs = nowMs;
    const calibrated = age >= CALIBRATION_MS;
    this.level = Math.max(clamp((20 * Math.log10(rms) + 78) / 60), this.level * Math.exp(-dt / 90));
    if (!calibrated) {
      if (age >= 100) this.calibration.push(noise);
      return { level: this.level, wind: 0, active: false, onsetMs: null, calibrated, ended: false };
    }
    if (this.calibration.length) {
      this.calibration.sort((a, b) => a - b);
      this.floor = this.calibration[Math.floor(this.calibration.length * 0.45)];
      this.calibration = [];
    }
    const high = this.sensitivity === 'high';
    // Keep a higher absolute floor for broadband electronic hiss in quiet rooms.
    const threshold = high
      ? Math.max(broadband ? 0.00045 : 0.00022, this.floor * 1.77)
      : Math.max(broadband ? 0.001 : 0.00036, this.floor * 1.85);
    const strength = windy ? clamp((noise - this.floor) / (threshold - this.floor) * 0.58) : 0;

    const gate = strength >= (this.active ? 0.20 : 0.58);
    let onsetMs: number | null = null;
    if (gate) {
      this.lastWindMs = nowMs;
      this.riseMs ??= nowMs;
      this.consecutive++;
      const clearPuff = broadband || (strength > 0.98 && rms > 0.025 && noise > rms * 0.60);
      const sustained = this.consecutive >= 3 && nowMs - this.riseMs >= (clearPuff ? 32 : CONFIRM_MS);
      // Compare start times to reject delayed speaker feedback even if it persists
      // beyond the guard. A fresh puff at 300 ms can still pass after a pause.
      if (!this.active && sustained && this.riseMs - this.lastOnsetMs >= ECHO_GUARD_MS) {
        this.active = true;
        this.lastOnsetMs = this.riseMs;
        onsetMs = this.riseMs - bins.length / rate * 1000;
      }
    } else {
      this.riseMs = null;
      this.consecutive = 0;
      if (nowMs - this.lastWindMs >= RELEASE_MS) this.active = false;
      if (!this.active) {
        const adaptMs = noise < this.floor ? 430 : 2300;
        this.floor += (noise - this.floor) * (1 - Math.exp(-dt / adaptMs));
      }
    }
    this.wind = Math.max(this.active ? strength : strength * 0.45, this.wind * Math.exp(-dt / 85));
    return { level: this.level, wind: this.wind, active: this.active, onsetMs, lastWindMs: this.lastWindMs, calibrated, ended: false };
  }
}

function release(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

/** Owns only its input nodes. The caller owns the shared playback context. */
export class BreathInput {
  private sensitivity: BreathSensitivity = 'normal';
  private dispose: (() => void) | null = null;
  private capture: {
    analyser: AnalyserNode;
    track: MediaStreamTrack;
    bins: Float32Array<ArrayBuffer>;
    detector: BreathDetector;
    history?: WindSpectrum;
    latest?: BreathSample;
  } | null = null;

  setSensitivity(value: BreathSensitivity): void {
    this.sensitivity = value;
    this.capture?.detector.setSensitivity(value);
  }

  async open(context: AudioContext, signal: AbortSignal): Promise<void> {
    this.close();
    signal.throwIfAborted();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new DOMException('需要支持麦克风的浏览器和 HTTPS 或本地地址。', 'NotSupportedError');
    }
    const request = navigator.mediaDevices.getUserMedia({
      video: false,
      audio: {
        channelCount: 1, echoCancellation: true,
        noiseSuppression: false, autoGainControl: false,
      },
    });
    // getUserMedia has no abort signal. Unblock navigation immediately and
    // stop any tracks arriving later, even if another session is open by then.
    let stream: MediaStream | undefined;
    let source: MediaStreamAudioSourceNode | undefined;
    const cancelled = new AbortController();
    const stop = () => {
      if (this.dispose !== stop) return;
      this.dispose = null;
      signal.removeEventListener('abort', stop);
      this.capture = null;
      source?.disconnect();
      if (stream) release(stream);
      cancelled.abort();
    };
    this.dispose = stop;
    signal.addEventListener('abort', stop, { once: true });
    try {
      await Promise.race([
        request.then(input => {
          if (cancelled.signal.aborted) {
            release(input);
            return;
          }
          stream = input;
          const track = input.getAudioTracks()[0];
          if (!track || track.readyState === 'ended') throw new DOMException('没有可用麦克风。', 'NotFoundError');
          source = context.createMediaStreamSource(input);
          const analyser = context.createAnalyser();
          const size = context.sampleRate >= 64000 ? 4096 : context.sampleRate < 32000 ? 1024 : 2048;
          const history = typeof analyser.getFloatTimeDomainData === 'function' ? new WindSpectrum(size, context.sampleRate) : undefined;
          analyser.fftSize = history?.historySize ?? size;
          analyser.smoothingTimeConstant = 0;
          source.connect(analyser); // Intentionally no connection to speakers.
          const detector = new BreathDetector();
          detector.setSensitivity(this.sensitivity);
          this.capture = { track, analyser, history, bins: new Float32Array(size / 2), detector };
        }),
        new Promise<never>((_, reject) => {
          cancelled.signal.addEventListener('abort', () => reject(cancelled.signal.reason), { once: true });
        }),
      ]);
    } catch (error) {
      stop();
      throw error;
    }
  }

  sample(nowMs: number): BreathSample {
    const capture = this.capture;
    if (!capture || capture.track.readyState === 'ended') {
      if (capture) this.close();
      return { level: 0, wind: 0, active: false, onsetMs: null, calibrated: false, ended: true };
    }
    const { analyser, track, detector, bins, history } = capture;
    if (history) {
      let onsetMs: number | null = null;
      history.read(analyser, track.muted, nowMs, (spectrum, atMs) => {
        capture.latest = detector.sample(spectrum, analyser.context.sampleRate, atMs);
        onsetMs ??= capture.latest.onsetMs;
      });
      // A short puff may begin and end between paints. Deliver its onset
      // once, and use the most recent energy for the real-time level meter.
      return { ...capture.latest!, onsetMs };
    }
    if (track.muted) bins.fill(-Infinity);
    else analyser.getFloatFrequencyData(bins);
    return detector.sample(bins, analyser.context.sampleRate, nowMs);
  }

  close(): void {
    this.dispose?.();
  }
}

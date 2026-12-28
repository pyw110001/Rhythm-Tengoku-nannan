/**
 * Web Audio keeps a short rolling history on the analyser. Read it once per
 * paint, processing each missing audio hop even if the display stalled. Only
 * the spectrum enters the detector. Nothing is connected to a speaker.
 */
export class WindSpectrum {
  private readonly samples: Float32Array<ArrayBuffer>;
  private readonly bins: Float32Array;
  private readonly real: Float32Array;
  private readonly imag: Float32Array;
  private readonly window: Float32Array;
  private readonly cos: Float32Array;
  private readonly sin: Float32Array;
  private readonly reverse: Uint16Array;
  private readonly hop: number;
  private nextFrame?: number;

  constructor(size: number, rate: number) {
    this.samples = new Float32Array(Math.min(32768, size * 16));
    this.bins = new Float32Array(size / 2);
    this.real = new Float32Array(size);
    this.imag = new Float32Array(size);
    this.window = new Float32Array(size);
    this.cos = new Float32Array(size / 2);
    this.sin = new Float32Array(size / 2);
    this.reverse = new Uint16Array(size);
    this.hop = rate / 60;
    for (let i = 0; i < size; i++) {
      const angle = 2 * Math.PI * i / size;
      // Match the analyser's Blackman window and dB normalization.
      this.window[i] = .42 - .5 * Math.cos(angle) + .08 * Math.cos(2 * angle);
      this.reverse[i] = (this.reverse[i >> 1] >> 1) | ((i & 1) * size / 2);
      if (i < size / 2) {
        this.cos[i] = Math.cos(angle);
        this.sin[i] = -Math.sin(angle);
      }
    }
  }

  get historySize() { return this.samples.length; }

  read(analyser: AnalyserNode, muted: boolean, nowMs: number,
       consume: (bins: Float32Array, atMs: number) => void) {
    const { sampleRate: rate, currentTime } = analyser.context;
    const head = Math.round(currentTime * rate);
    const oldest = head - this.samples.length + this.real.length;
    this.nextFrame = Math.max(this.nextFrame ?? head, oldest);
    if (Math.round(this.nextFrame) > head) return;
    if (muted) this.bins.fill(-Infinity);
    else analyser.getFloatTimeDomainData(this.samples);
    while (Math.round(this.nextFrame) <= head) {
      if (!muted) this.transform(Math.round(this.nextFrame) - oldest);
      consume(this.bins, nowMs - (head - this.nextFrame) * 1000 / rate);
      this.nextFrame += this.hop;
    }
    this.samples.fill(0);
  }

  private transform(start: number) {
    const { real, imag, bins, cos, sin, reverse, window, samples } = this;
    const size = real.length;
    imag.fill(0);
    for (let i = 0; i < size; i++) real[reverse[i]] = window[i] * samples[start + i];
    // Iterative radix-2 FFT. Reuse the same buffers for every 1/60 s hop.
    for (let half = 1; half < size; half *= 2) {
      const stride = size / (2 * half);
      for (let i = 0; i < size; i += 2 * half) {
        for (let k = 0; k < half; k++) {
          const a = i + k, b = a + half, j = k * stride;
          const r = real[b] * cos[j] - imag[b] * sin[j];
          const im = real[b] * sin[j] + imag[b] * cos[j];
          real[b] = real[a] - r;
          imag[b] = imag[a] - im;
          real[a] += r;
          imag[a] += im;
        }
      }
    }
    for (let i = 0; i < bins.length; i++) {
      bins[i] = 10 * Math.log10((real[i] ** 2 + imag[i] ** 2) / (size * size));
    }
  }
}

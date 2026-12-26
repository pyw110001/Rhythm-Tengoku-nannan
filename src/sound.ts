// The original copper switch, rendered once at the device sample rate.
export function renderTap(context: AudioContext): AudioBuffer {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.088), rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    const phase = 2 * Math.PI * t;
    const envelope = Math.min(1, t / 0.003, (data.length - 1 - i) / (rate * 0.016));
    const strike = 0.62 * Math.sin(1065 * phase) * Math.exp(-61 * t)
      + 0.25 * Math.sin(2122 * phase) * Math.exp(-71 * t)
      + 0.125 * Math.sin(3030 * phase) * Math.exp(-81 * t);
    data[i] = 0.85 * envelope * strike;
  }
  return buffer;
}

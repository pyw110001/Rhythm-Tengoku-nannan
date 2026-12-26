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

// A short, unpitched rustle. Keep the tail inside the detector's release time
// and synthesize locally so the player's own microphone is never played back.
export function renderPuff(context: AudioContext): AudioBuffer {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.13), rate);
  const data = buffer.getChannelData(0);
  const low = 1 - Math.exp(-2 * Math.PI * 600 / rate);
  const high = 1 - Math.exp(-2 * Math.PI * 4600 / rate);
  let state = 127, body = 0, air = 0;
  for (let i = 0; i < data.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const noise = state / 0x80000000 - 1;
    body += low * (noise - body);
    air += high * (noise - air);
    const t = i / (data.length - 1);
    const envelope = Math.min(1, t * 12) * (1 - t) ** 2;
    data[i] = 0.285 * (air - body) * envelope;
  }
  return buffer;
}

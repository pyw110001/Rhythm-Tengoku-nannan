import type { Sport } from './sports-rhythm.ts';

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

// Rubber pad, powder or splash. All three have a short contact transient.
// There are no scheduled effects on the music timeline.
export function renderSportTap(context: AudioContext, sport: Sport): AudioBuffer {
  if (sport === 'surf') return renderWater(context);
  const rate = context.sampleRate;
  const mat = sport === 'aerobics', snow = sport === 'ski';
  const duration = mat ? .106 : .149;
  const buffer = context.createBuffer(1, Math.ceil(rate * duration), rate);
  const data = buffer.getChannelData(0);
  let seed = 481, low = 0, high = 0;
  const lowK = 1 - Math.exp(-2 * Math.PI * (snow ? 1250 : 440) / rate);
  const highK = 1 - Math.exp(-2 * Math.PI * (snow ? 6900 : 3400) / rate);
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    const u = i / (data.length - 1);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 0x80000000 - 1;
    low += (noise - low) * lowK;
    high += (noise - high) * highK;
    const contact = Math.sin(2 * Math.PI * (mat ? 320 : 205) * t * (1 - .4 * u));
    const spray = (high - low) * (mat ? .26 : .82);
    const attack = Math.min(1, t / .002);
    data[i] = attack * (1 - u) ** 2 * (spray + (mat ? .68 : .36) * contact * Math.exp(-5 * u));
  }
  return buffer;
}

// A stroke through water opens with a large bubble and sheds smaller droplets.
// Each bubble rises quickly in pitch as the air cavity closes, then dies out.
function bubble(t: number, hz: number, length: number) {
  if (t <= 0 || t >= length) return 0;
  const u = t / length;
  const phase = 2 * Math.PI * hz * t * (1 + 1.55 * u);
  return Math.sin(phase) * Math.min(1, t / .003) * (1 - u) ** 3;
}

function renderWater(context: AudioContext) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * .305), rate);
  const data = buffer.getChannelData(0);
  const low = 1 - Math.exp(-2 * Math.PI * 320 / rate);
  const high = 1 - Math.exp(-2 * Math.PI * 5300 / rate);
  let seed = 914, water = 0, foam = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate, u = i / (data.length - 1);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 0x80000000 - 1;
    water += (noise - water) * low;
    foam += (noise - foam) * high;
    const stroke = (1.22 * water + .46 * (foam - water))
      * Math.min(1, t / .012) * (1 - u) ** 1.65 * (.78 + .22 * Math.sin(89 * t));
    data[i] = stroke + .53 * bubble(t, 345, .105) + .33 * bubble(t - .044, 710, .087)
      + .21 * bubble(t - .092, 532, .101) + .115 * bubble(t - .128, 1240, .057)
      + .065 * bubble(t - .179, 892, .062);
  }
  return buffer;
}

// Shaped air noise only. The warm part of the breath swells after the initial
// rush of air. The last wisp fades inside the detector's 280 ms echo guard.
export function renderPuff(context: AudioContext, hit = false): AudioBuffer {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * (hit ? .255 : .13)), rate);
  const data = buffer.getChannelData(0);
  const base = 1 - Math.exp(-2 * Math.PI * 135 / rate);
  const body = 1 - Math.exp(-2 * Math.PI * 1050 / rate);
  const air = 1 - Math.exp(-2 * Math.PI * 4500 / rate);
  let seed = 127, rumble = 0, wind = 0, hiss = 0;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 0x80000000 - 1;
    rumble += base * (noise - rumble);
    wind += body * (noise - wind);
    hiss += air * (noise - hiss);
    const u = i / (data.length - 1);
    const envelope = Math.min(1, u * 9) * (1 - u) ** 1.65 * (.88 + .12 * Math.cos(20 * u));
    const airFlow = (wind - rumble) * (1 + 1.8 * u) + (hiss - wind) * (.49 - .36 * u);
    data[i] = (hit ? .67 : .31) * airFlow * envelope;
  }
  return buffer;
}

// Warm two-note wooden marimba + soft cat-bell chime for petting Mallow on the home screen.
export function renderGreeting(context: AudioContext): AudioBuffer {
  const rate = context.sampleRate;
  const duration = 0.24;
  const frames = Math.ceil(rate * duration);
  const buffer = context.createBuffer(1, frames, rate);
  const data = buffer.getChannelData(0);
  const tailFrames = Math.max(1, rate * 0.032);

  const note = (localT: number, hz: number, amp: number) => {
    if (localT <= 0) return 0;
    const attack = Math.min(1, localT / 0.005);
    const phase = 2 * Math.PI * localT;
    const body = Math.sin(hz * phase) * Math.exp(-17 * localT);
    const wood = 0.28 * Math.sin(2 * hz * phase) * Math.exp(-29 * localT);
    const bell = 0.11 * Math.sin(3.01 * hz * phase) * Math.exp(-44 * localT);
    return amp * attack * (body + wood + bell);
  };

  for (let i = 0; i < frames; i++) {
    const t = i / rate;
    const tail = Math.min(1, (frames - 1 - i) / tailFrames);
    const first = note(t, 783.99, 0.44);
    const second = note(t - 0.085, 1046.5, 0.46);
    data[i] = tail * (first + second);
  }
  data[0] = 0;
  data[frames - 1] = 0;
  return buffer;
}

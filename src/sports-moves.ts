import { smooth, unit, type Prop } from './scene-signals.ts';
import { SPORTS, type Sport } from './sports-rhythm.ts';
import type { SportMotion } from './sports-motion.ts';

// Source rectangle [left, top, right, bottom), ground anchor and scale in
// the 960 px scene. The new artwork has different margins even within a row.
// Register each drawing at the paws, the far ski tip or the surfboard tip.
type Cell = readonly [number, number, number, number, number, number, number];
const base: Record<Sport, readonly Cell[]> = {
  // Idle, anticipation, impact and miss, in order on each 2 x 2 sheet.
  aerobics: [
    [41, 44, 587, 600, 286, 596, .713],
    [668, 44, 1206, 600, 913, 596, .713],
    [41, 671, 587, 1228, 286, 1224, .713],
    [668, 671, 1212, 1228, 913, 1224, .713],
  ],
  ski: [
    [107, 16, 700, 505, 696, 501, .89],
    [831, 16, 1452, 505, 1448, 501, .89],
    [35, 524, 675, 1012, 622, 1008, .87],
    [775, 633, 1463, 996, 1459, 992, .852],
  ],
  surf: [
    [51, 56, 725, 483, 721, 479, .785],
    [813, 29, 1491, 483, 1487, 479, .785],
    [45, 508, 725, 995, 721, 991, .75],
    [797, 609, 1491, 995, 1487, 991, .785],
  ],
};

export const cells = {
  arch:    [37, 19, 414, 408, 220, 404, 1.02],
  pads:    [430, 30, 805, 404, 603, 400, 1.05],
  reach:   [833, 62, 1242, 412, 1040, 408, .99],
  prowl:   [5, 521, 421, 778, 213, 774, 1.04],
  spring:  [419, 467, 828, 749, 624, 745, 1.02],
  stretch: [862, 437, 1233, 820, 1048, 816, 1.03],
  cross:   [16, 845, 392, 1235, 208, 1231, 1.02],
  flop:    [420, 966, 821, 1176, 619, 1172, 1.02],
  pounce:  [824, 855, 1248, 1181, 1036, 1177, .98],

  sniff:   [77, 8, 471, 336, 458, 332, 1.35],
  tuck:    [542, 76, 976, 336, 972, 332, 1.34],
  edge:    [1047, 11, 1451, 338, 1432, 334, 1.31],
  peek:    [63, 338, 448, 677, 444, 673, 1.32],
  carve:   [537, 341, 957, 677, 915, 673, 1.24],
  ollie:   [1044, 341, 1430, 638, 1419, 634, 1.35],
  brake:   [68, 711, 474, 1008, 456, 1004, 1.39],
  powder:  [531, 739, 986, 1002, 982, 998, 1.26],
  salute:  [1035, 667, 1457, 1011, 1453, 1007, 1.26],

  fish:    [49, 16, 498, 328, 494, 324, 1.15],
  crouch:  [535, 29, 990, 327, 986, 323, 1.16],
  rail:    [1037, 37, 1507, 327, 1503, 323, 1.13],
  gull:    [43, 347, 493, 668, 489, 664, 1.15],
  bound:   [529, 341, 991, 667, 987, 663, 1.11],
  hug:     [1049, 385, 1508, 669, 1504, 665, 1.14],
  balance: [22, 675, 493, 1003, 489, 999, 1.13],
  soaked:  [529, 731, 991, 1004, 987, 1000, 1.14],
  fly:     [1042, 675, 1507, 1004, 1503, 1000, 1.10],

  // Shared closing animation atlas. These have no associated inputs.
  cheek:   [70, 18, 472, 297, 271, 293, 1.04],
  roll:    [534, 72, 993, 299, 764, 295, .99],
  nap:     [1065, 18, 1468, 310, 1267, 306, 1.01],
  flake:   [55, 337, 461, 664, 457, 660, 1.33],
  achoo:   [550, 344, 988, 661, 956, 657, 1.33],
  groom:   [1060, 326, 1466, 663, 1462, 659, 1.33],
  petal:   [41, 689, 472, 1002, 468, 998, 1.21],
  bat:     [539, 667, 964, 1002, 960, 998, 1.23],
  garland: [1065, 669, 1482, 1002, 1478, 998, 1.23],
} as const satisfies Record<string, Cell>;

type Drawing = keyof typeof cells | 'original';
type Phrase = readonly [rest: Drawing, prepare: Drawing, first: Drawing, second: Drawing];

// Each row is a four-pulse phrase. The final two entries are the responses
// to successive notes, or the launch and landing of a single wave.
const studio: Phrase[] = [
  ['original', 'original', 'original', 'reach'],
  ['arch', 'pads', 'reach', 'stretch'],
  ['cross', 'pads', 'stretch', 'reach'],
  ['prowl', 'original', 'original', 'spring'],
  ['arch', 'pads', 'spring', 'reach'],
  ['cross', 'original', 'reach', 'pounce'],
  ['prowl', 'pads', 'spring', 'pounce'],
];
const snow: Phrase[] = [
  ['original', 'original', 'edge', 'original'],
  ['sniff', 'original', 'original', 'carve'],
  ['original', 'tuck', 'carve', 'edge'],
  ['peek', 'tuck', 'edge', 'brake'],
  ['sniff', 'tuck', 'ollie', 'carve'],
  ['peek', 'original', 'brake', 'salute'],
  ['original', 'tuck', 'ollie', 'salute'],
];
const sea: Phrase[] = [
  ['original', 'original', 'original', 'original'],
  ['fish', 'crouch', 'rail', 'original'],
  ['balance', 'original', 'bound', 'rail'],
  ['gull', 'crouch', 'original', 'hug'],
  ['fish', 'original', 'bound', 'hug'],
  ['gull', 'crouch', 'fly', 'rail'],
  ['balance', 'crouch', 'fly', 'hug'],
];

const score = {
  aerobics: { phrases: studio, order: [0, 1, 0, 2, 1, 3, 2, 4, 1, 4, 3, 5, 2, 5, 3, 4, 6], miss: 'flop' },
  ski: { phrases: snow, order: [0, 1, 2, 0, 3, 1, 3, 2, 4, 1, 4, 2, 5, 3, 4, 6], miss: 'powder' },
  surf: { phrases: sea, order: [0, 1, 0, 2, 1, 3, 2, 0, 4, 3, 1, 4, 2, 5, 3, 2, 5, 1, 4, 5, 3, 6, 5], miss: 'soaked' },
} as const;

export interface CatMove {
  drawing: Drawing;
  dx: number;
  dy: number;
  angle: number;
  air: number;
}
const move = (drawing: Drawing, dx = 0, dy = 0, angle = 0, air = 0): CatMove =>
  ({ drawing, dx, dy, angle, air });

function jump(drawing: Drawing, age: number, height: number, duration: number, landing: Drawing) {
  // A planted push-off, free flight and a bent-leg landing, all after the tap.
  const p = (age - 118) / duration;
  if (p < 0) return move(landing);
  if (p >= 1) return move(landing, 0, 4 * Math.max(0, 1 - (p - 1) * 2));
  const air = 4 * p * (1 - p);
  return move(drawing, 25 * air, -height * air, (p - .5) * .31 * air, air);
}

// Stay clear of the last judgement. The surf outro is shorter than a beat
// after landing, so the flower travels across the last three quiet intervals.
const finishes = {
  aerobics: ['cheek', 'roll', 'nap'],
  ski: ['flake', 'achoo', 'groom'],
  surf: ['petal', 'bat', 'garland'],
} as const;

function finishMove(sport: Sport, m: SportMotion): CatMove | null {
  const targets = SPORTS[sport].targets;
  if (m.targets.at(-1) !== targets.at(-1)) return null;
  const [first, second, third] = finishes[sport];
  if (m.menu && m.pose === 2) return move(third);
  if (!m.playing || m.pose !== 0 || !Number.isFinite(m.age)) return null;
  const since = m.ms - targets.at(-1)!;
  if (sport === 'surf') {
    // An extra tap can belong to a future wave. Wait for the actual landing.
    const wave = m.targets[m.eventIndex];
    if (m.ms < wave + 1170) return null;
    if (wave === targets.at(-1)) return move(third);
    if (wave === targets.at(-2)) return move(second);
    if (wave === targets.at(-3)) return move(first);
    return null;
  }
  if (since < 490) return null;
  if (sport === 'ski') {
    if (since < 1790) return move(first, 0, -3 * Math.sin(since / 160));
    if (since < 2410) return move(second, 13 * Math.sin(Math.PI * (since - 1790) / 620));
    return move(third, 0, 0, .019 * Math.sin(since / 136));
  }
  if (since < 1530) return move(first);
  if (since < 2630) {
    const rock = Math.sin((since - 1530) * Math.PI * 2 / 1100);
    return move(second, -23 * rock, 0, -.105 * rock);
  }
  return move(third, 0, 2 * Math.sin(since / 310));
}

// A dropped jump keeps its current height, then accelerates into the snow.
// Missing the ramp entirely is a grounded skid, never a phantom launch.
export function fallMs(p: Prop) {
  return p.state === 'drop' ? 235 * Math.sqrt(flight(p.progress)) : 0;
}

const takeoff = .068;
function flight(p: number) {
  // Crouch before leaving the snow. A release during the crouch has no airtime.
  const u = p < .5 ? .5 * unit((p - takeoff) / (.5 - takeoff)) : p;
  const h = 4 * u * (1 - u);
  return h * (1.43 - .43 * h);
}

function onProp(sport: Sport, cue: Prop, motion: number): CatMove | null {
  const { state, age, progress: p, due } = cue;
  const ready = state === 'approach';
  const held = state === 'hold';
  const won = state === 'success';
  const lean = Math.sin(Math.PI * p) * motion;
  const settle = Math.sin(Math.PI * unit(age / 290)) * motion;
  if (ready && due > 300) return null;
  if (sport === 'ski') {
    if (ready) return move('tuck', 0, 3 * motion);
    if (won) return move(age < 345 ? 'brake' : 'edge', 9 * settle, 9 * settle, .027 * settle);
    const fall = fallMs(cue);
    if (held || age < fall) {
      if (!motion) return move('ollie');
      if (held && p < takeoff) return move('tuck', 11 * p, -p * 220, -.62 * p);
      const t = held ? 0 : age / fall;
      const air = flight(p) * (1 - t * t);
      return move('ollie', 48 * air, -131 * air - 15, (.34 * p - .10) * air + .17 * t, air);
    }
    const skid = Math.sin(Math.PI * unit((age - fall) / 430)) * motion;
    return move('powder', -31 * skid, 7 * skid, .085 * skid);
  }
  if (sport === 'surf') {
    if (ready) return move('crouch');
    if (held) return move('hug', 0, 4 * lean, lean * (p - .53) * .14);
    if (won) return move('rail', 12 * settle, -9 * settle, -.026 * settle);
    return move('soaked', 0, 9 * settle, -.043 * settle);
  }
  if (ready) return move('pads');
  if (held) return move('stretch', 12 + 14 * lean, 2 + 3 * lean, .014 * lean);
  if (won) return move('reach', 18 * settle, -10 * settle, -.02 * settle);
  const slip = smooth(age / 205) * (1 - smooth((age - 410) / 295)) * motion;
  return move('flop', 33 * slip, 6 * slip, .03 * slip);
}

export function sportsMove(sport: Sport, m: SportMotion): CatMove {
  if (m.prop) {
    const action = onProp(sport, m.prop, m.motion);
    if (action) return action;
  }
  if (!m.motion) return move('original');
  const closing = finishMove(sport, m);
  if (closing) return closing;
  const { phrases, order, miss } = score[sport];
  const { age, beat, pose } = m;
  if (m.menu) {
    const step = Math.floor(m.time / 2.3) % 4;
    if (pose === 2) return move(step % 2 ? 'original' :
      sport === 'aerobics' ? 'reach' : sport === 'ski' ? 'salute' : 'rail');
    return move(phrases[[0, 1, 0, 3][step]][0]);
  }
  if (!m.playing) return move('original');

  // Use the recording's absolute note, including after a drill seek. Late
  // judgements retain their own phrase even across a bar line.
  const reacting = pose === 2 || pose === 3;
  const group = reacting ? SPORTS[sport].bars.filter(start => start <= m.targets[m.eventIndex]).length - 1 : -1;
  // Relax into the following phrase directly after the final response.
  // Showing the previous idle for a fraction of a beat reads as a flicker.
  const anticipation = sport === 'surf' ? 1 : .65;
  const bar = Math.max(0, Math.floor(group >= 0 ? group : (beat + anticipation) / 4));
  const pattern = phrases[order[Math.min(order.length - 1, bar)]];
  const sway = Math.sin(beat * Math.PI * .5);
  if (pose === 3) {
    const stumble = Math.sin(Math.min(1, age / 480) * Math.PI);
    return move(m.sequence % 3 ? miss : 'original', -9 * stumble, 3 * stumble, -.055 * stumble);
  }
  if (pose === 2) {
    if (sport === 'surf') return move(pattern[age < 785 ? 2 : 3]);
    const drawing = pattern[m.sequence % 2 ? 3 : 2];
    if (drawing === 'spring' || drawing === 'pounce') {
      return jump(drawing, age, drawing === 'spring' ? 50 : 75, 354, drawing === 'spring' ? 'stretch' : 'reach');
    }
    if (drawing === 'ollie' && m.signals) return move('carve');
    if (drawing === 'ollie') return jump(drawing, age, 63, 510, 'brake');
    const arc = Math.sin(Math.PI * Math.min(1, age / 570));
    if (sport === 'ski') return move(drawing, 6 * arc, -4 * arc, (drawing === 'edge' ? .008 : -.024) * arc);
    return move(drawing, (m.sequence % 2 ? 14 : -18) * arc, 0, -.035 * arc);
  }
  if (pose === 1) return move(pattern[1], 0, 0, -.014 * m.ready);
  // Give the companions a beat of attention, then face the next cue.
  return move(pattern[0], 4 * sway, sport === 'aerobics' ? 4 * m.pulse : 0, .018 * sway);
}

export function spriteBox(sport: Sport, drawing: Drawing, width: number, pose = 0) {
  const [left, top, right, bottom, ax, ay, scale] = drawing === 'original' ? base[sport][pose] : cells[drawing];
  const size = width / (sport === 'aerobics' ? 442 : sport === 'ski' ? 663 : 610);
  const ratio = scale * size;
  const anchorX = sport === 'aerobics' ? 0 : sport === 'ski' ? 279 : 271;
  const anchorY = sport === 'aerobics' ? -28 : sport === 'ski' ? -17 : -48;
  return {
    sheet: drawing === 'original' ? 'cat' : (finishes[sport] as readonly string[]).includes(drawing) ? 'finale' : 'moves',
    left, top, w: right - left, h: bottom - top,
    x: anchorX * size + (left - ax) * ratio, y: anchorY * size + (top - ay) * ratio,
    width: (right - left) * ratio, height: (bottom - top) * ratio,
  };
}

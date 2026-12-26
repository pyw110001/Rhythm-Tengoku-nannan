import { ease, expressionLevels, mallowAtlas } from '../src/motion.ts';
import { bakeExpression } from './mallow-expressions.mjs';

const { width, height } = mallowAtlas;
const neutral = {
  rise: 0, turn: 0, tilt: 0, shoulder: 0, lean: 0, breadth: 0,
  leftEar: 0, rightEar: 0, eyeX: 0, eyeY: 0, smile: 0, gasp: 0,
};
const listen = {
  ...neutral, rise: -5, turn: 3.5, tilt: -0.047, shoulder: -3.6, lean: 2,
  leftEar: -2, rightEar: 0.5, eyeX: 1.8, eyeY: -1.8,
};
const relayListen = {
  ...neutral, rise: 2.7, turn: -1.5, tilt: -0.04, shoulder: 2.4, lean: -1.1,
  leftEar: 2, rightEar: -2, eyeX: 1.5, eyeY: -0.4,
};
const doze = {
  ...neutral, rise: 10.5, turn: -3.1, tilt: 0.11, shoulder: 5.7, lean: -2.1,
  breadth: 0.025, leftEar: 6, rightEar: 7, smile: 1,
};
const ready = {
  ...neutral, rise: 1.6, turn: 4.3, tilt: 0.045, shoulder: 0.9, lean: 2.1,
  leftEar: -3, rightEar: -4, eyeX: 1.4, eyeY: 2.2,
};
const crouch = {
  ...neutral, rise: 7.2, turn: 3.6, tilt: 0.023, shoulder: 5.7, lean: 4.0,
  breadth: 0.022, leftEar: 4, rightEar: 2, eyeX: 2, eyeY: 3,
};
const gasp = {
  ...neutral, rise: -3.4, turn: -2.4, tilt: 0.043, shoulder: -1.9, lean: -2.6,
  leftEar: -4, rightEar: -4, gasp: 1,
};
const droop = {
  ...neutral, rise: 6.8, turn: 2.4, tilt: 0.058, shoulder: 4, lean: 3,
  leftEar: 11, rightEar: 1, eyeX: 1.3, eyeY: 3.4,
};
const glance = {
  ...neutral, rise: -5.6, turn: 5.5, tilt: -0.077, shoulder: -3, lean: 2,
  leftEar: -3, rightEar: -1, eyeX: 3.1, eyeY: -2.8,
};
const down = {
  ...neutral, rise: 6.9, turn: 4.8, tilt: 0.062, shoulder: 3.6, lean: 2.1,
  leftEar: 2, rightEar: 5, eyeX: 2.6, eyeY: 3.4,
};

const motions = {
  breathe: [neutral, { ...neutral, rise: -2.1, shoulder: -1.8, breadth: 0.018, leftEar: -1, rightEar: 0.5 }],
  blink: [neutral, { ...neutral, rise: 1.1, shoulder: 0.5, smile: 1, leftEar: 1, rightEar: 2 }],
  doze: [neutral, doze],
  wake: [doze, listen],
  listen: [neutral, listen],
  startle: [listen, { ...gasp, rise: 2.1, turn: -4.2, tilt: -0.063, shoulder: 5.4, lean: -4 }],
  'ear-left': [listen, { ...listen, turn: 1.2, tilt: 0.063, leftEar: -5, rightEar: 3 }],
  'ear-right': [listen, { ...listen, turn: 5.3, tilt: -0.095, leftEar: 4, rightEar: -5 }],
  'relay-listen': [neutral, relayListen],
  'relay-ear': [relayListen, { ...relayListen, rise: 1.1, turn: 1.3, tilt: -0.079, leftEar: -4, rightEar: 2 }],
  ready: [listen, ready],
  crouch: [relayListen, crouch],
  release: [ready, neutral],
  'relay-release': [crouch, neutral],
  cheer: [neutral, {
    ...neutral, rise: -5.9, turn: 0.6, tilt: -0.04, shoulder: -5, breadth: 0.045,
    leftEar: -3, rightEar: -4, smile: 1,
  }],
  gasp: [neutral, gasp],
  droop: [gasp, droop],
  recover: [droop, neutral],
  glance: [neutral, glance],
  bow: [glance, { ...doze, turn: 3.5, tilt: 0.08, shoulder: 7.4 }],
  nod: [glance, { ...glance, rise: 2.4, shoulder: 2.7, tilt: -0.021, eyeY: -0.9, smile: 0.51 }],
  'look-down': [neutral, down],
  notice: [down, { ...neutral, rise: 0.6, tilt: -0.046, leftEar: 0, rightEar: 3 }],
};

// Keep the eyes, muzzle and mask on a rigid head. Only the ruff and shoulders
// blend that transform back into the fixed forepaws.
function poseSource(x, y, style) {
  const head = 1 - ease((y - 75) / 31);
  const shoulders = ease((y - 72) / 14) * (1 - ease((y - 90) / 16));
  const ear = ease((Math.abs(x - 61) - 13) / 23) * (1 - ease((y - 14) / 21));
  const dx = x - 62 - style.turn;
  const dy = y - 55 - style.rise;
  const headX = 62 + style.cos * dx + style.sin * dy;
  const headY = 55 + style.cos * dy - style.sin * dx;
  return [
    x + (headX - x) * head - style.lean * shoulders - (x - 62) * style.breadth * shoulders,
    y + (headY - y) * head - style.shoulder * shoulders - ear * (x < 61 ? style.leftEar : style.rightEar),
  ];
}

function pixel(x, y) {
  const col = Math.round(x);
  const row = Math.round(y);
  return col >= 0 && col < width && row >= 0 && row < height ? 4 * (row * width + col) : -1;
}

function mixPixel(target, at, source, sample, weight) {
  if (sample < 0 || !source[sample + 3]) return;
  for (let i = 0; i < 3; i += 1) {
    target[at + i] = Math.round(target[at + i] + (source[sample + i] - target[at + i]) * weight);
  }
}

function irisPixel(rgba, at) {
  if (at < 0 || !rgba[at + 3]) return false;
  const [red, green, blue] = [rgba[at], rgba[at + 1], rgba[at + 2]];
  return blue > red + 9 && blue >= green && red < 140;
}

export function createPoseBaker(sheet, idle) {
  const smile = bakeExpression(sheet, idle, 'smile', expressionLevels);
  return (name, amount, frame = idle, weight = 1) => {
    const [from, to] = motions[name];
    const style = Object.fromEntries(Object.keys(neutral).map((key) => [key, (from[key] + (to[key] - from[key]) * amount) * weight]));
    style.cos = Math.cos(style.tilt);
    style.sin = Math.sin(style.tilt);
    const gazeX = Math.round(style.eyeX / 2.8);
    const gazeY = Math.round(style.eyeY / 2.8);
    const { marks } = frame;
    const eyes = [marks[3], marks[4]];
    const nose = marks[5];
    const rgba = Buffer.alloc(frame.rgba.length);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const [sx, sy] = poseSource(x, y, style);
        const at = (y * width + x) * 4;
        const sample = pixel(sx, sy);
        if (sample < 0 || !frame.rgba[sample + 3]) continue;
        frame.rgba.copy(rgba, at, sample, sample + 4);

        let eyeWeight = 0;
        for (const [ex, ey] of eyes) {
          const dx = sx - ex;
          const dy = sy - ey;
          const edge = Math.hypot(dx / 13, dy / 10.6);
          eyeWeight = Math.max(eyeWeight, 1 - ease((edge - 0.55) / 0.45));
          if (edge > 0.66 || (!gazeX && !gazeY) || !irisPixel(frame.rgba, sample)) continue;
          const iris = pixel(sx - gazeX, sy - gazeY);
          if (irisPixel(frame.rgba, iris)) frame.rgba.copy(rgba, at, iris, iris + 3);
        }
        if (style.smile > 0.2) mixPixel(rgba, at, smile, sample, eyeWeight * ease((style.smile - 0.2) / 0.8));
        if (style.gasp > 0.18) {
          const openMouth = Math.hypot((sx - nose[0]) / (1.45 + style.gasp), (sy - nose[1] - 7.4) / (0.9 + 1.9 * style.gasp));
          if (openMouth < 1) {
            const lit = sy > nose[1] + 8.2;
            rgba[at] = lit ? 157 : 66;
            rgba[at + 1] = lit ? 91 : 38;
            rgba[at + 2] = lit ? 89 : 35;
          }
        }
      }
    }
    const posedMarks = marks.map(([sx, sy]) => {
      let x = sx;
      let y = sy;
      for (let i = 0; i < 7; i += 1) {
        const [mappedX, mappedY] = poseSource(x, y, style);
        x += sx - mappedX;
        y += sy - mappedY;
      }
      return [x, y];
    });
    return { rgba, marks: posedMarks };
  };
}

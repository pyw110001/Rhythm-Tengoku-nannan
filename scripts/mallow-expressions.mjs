import { execFileSync } from 'node:child_process';
import { ease, expressionLevels, mallowAtlas } from '../src/motion.ts';

const { width, height } = mallowAtlas;
const referenceWidth = 1672;
const referenceHeight = 941;

// Eye and nose landmarks on the approved expression sheet, followed by the head motion in sprite pixels.
const smileEyes = [[1206, 143], [1315, 133]];
const expressions = {
  smile: { eyes: smileEyes, nose: [1268, 154], rise: -2, tilt: -0.032, ears: [-1, -3], lids: 12 },
  puzzled: { eyes: [[387, 606], [475, 597]], nose: [440, 623], rise: -1, tilt: -0.13, ears: [-2, 5], gasp: true },
  missed: { eyes: [[1239, 631], [1324, 643]], nose: [1287, 666], rise: 5, tilt: 0.073, ears: [8, 5] },
};

export function readExpressionSheet(path) {
  const rgba = execFileSync('ffmpeg', [
    '-v', 'error', '-i', path, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1',
  ], { maxBuffer: 16 * 1024 * 1024 });
  if (rgba.length !== referenceWidth * referenceHeight * 4) throw new Error('Unexpected Mallow expression sheet dimensions');
  return rgba;
}

function spritePixel(x, y) {
  const col = Math.round(x);
  const row = Math.round(y);
  return col >= 0 && col < width && row >= 0 && row < height ? (row * width + col) * 4 : -1;
}

function faceRegions(frame, expression) {
  const eyes = [frame.marks[3], frame.marks[4]];
  const [noseX, noseY] = frame.marks[5];
  return [
    { at: eyes[0], source: expression.eyes[0], radius: [12.5, expression.lids ?? 8.5] },
    { at: eyes[1], source: expression.eyes[1], radius: [12.5, expression.lids ?? 8.5] },
    { at: [noseX, noseY + 4], source: expression.nose.map((n, i) => n + 13 * i), radius: [10, 8] },
  ];
}

export function bakeExpression(sheet, frame, mood, level) {
  const expression = expressions[mood];
  const strength = level / expressionLevels;
  const regions = faceRegions(frame, expression);
  const leftEye = regions[0].at;
  const rightEye = regions[1].at;
  const eyeSpan = rightEye[0] - leftEye[0];
  const portraitScale = (expression.eyes[1][0] - expression.eyes[0][0]) / eyeSpan;
  const rgba = Buffer.from(frame.rgba);
  const headBottom = Math.round(frame.marks[5][1] + 29);

  for (let y = 0; y < headBottom; y += 1) {
    const head = 1 - ease((y - (headBottom - 25)) / 25);
    for (let x = 0; x < width; x += 1) {
      const ear = ease((Math.abs(x - 62) - 12) / 22) * (1 - ease((y - 16) / 27));
      const tilt = expression.tilt * strength * head;
      const sx = x + tilt * (y - frame.marks[5][1]) - (expression.turn ?? 0) * head * strength;
      const sy = y - tilt * (x - 62) - strength * (expression.rise * head + ear * expression.ears[x < 62 ? 0 : 1]);
      const base = spritePixel(sx, sy);
      const dest = (y * width + x) * 4;
      rgba.fill(0, dest, dest + 4);
      if (base < 0 || !frame.rgba[base + 3]) continue;
      frame.rgba.copy(rgba, dest, base, base + 4);

      let nearest;
      let influence = 0;
      for (const region of regions) {
        const u = (sx - region.at[0]) / region.radius[0];
        const v = (sy - region.at[1]) / region.radius[1];
        const weight = 1 - ease((Math.hypot(u, v) - 0.65) / 0.35);
        if (weight <= influence) continue;
        nearest = region;
        influence = weight;
      }
      if (!nearest) continue;

      if (expression.gasp && nearest === regions[2]) {
        const dx = sx - nearest.at[0], dy = sy - nearest.at[1] - 3.5;
        if (Math.hypot(dx / (1.7 + strength), dy / (1.8 + strength)) < 1) {
          rgba.set(dy > 0.8 ? [157, 91, 89] : [66, 38, 35], dest);
          continue;
        }
      }

      const [px, py] = nearest.source;
      const refX = Math.round(px + (sx - nearest.at[0]) * portraitScale);
      const refY = Math.round(py + (sy - nearest.at[1]) * portraitScale);
      const source = (refY * referenceWidth + refX) * 4;
      // Keep pixel contours sharp at every strength. Only the ear and head motion ramps.
      const mix = influence;
      for (let c = 0; c < 3; c += 1) {
        rgba[dest + c] = Math.round(rgba[dest + c] * (1 - mix) + sheet[source + c] * mix);
      }
    }
  }
  return rgba;
}

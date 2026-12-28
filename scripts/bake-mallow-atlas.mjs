import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ease, expressionLevels, expressionTile, expressiveBodies, mallowAtlas, moods, poseClips, poseTile,
  replyStrokeKinds, replyStrokeSteps, replyStrokeTile, strikeFrame,
} from '../src/motion.ts';
import { bakeExpression, readExpressionSheet } from './mallow-expressions.mjs';
import { greetingColumns, greetingFrames } from '../src/town-motion.ts';
import { createPoseBaker } from './mallow-poses.mjs';

const { width, height, columns, frameCount, baseFrameCount, lift, raise, press, returnFrames, poised, contact } = mallowAtlas;
const pixels = width * height;
const files = process.argv.slice(2);
if (files.length !== 5) {
  throw new Error('Supply the idle, low, poised and contact PNGs, followed by the approved expression sheet.');
}

// Source landmarks register the ears, face and ruff first, then the working
// foreleg from the shoulder around its outside edge and back along the wrist.
const registration = [
  {
    foot: [542, 1161], ear: 64, top: 12, noseX: 654, cream: [238, 210, 200],
    marks: [
      [340, 89], [921, 88], [642, 159], [516, 476], [776, 476], [654, 546], [650, 652],
      [222, 475], [1040, 476], [239, 656], [996, 681], [613, 940],
      [865, 796], [853, 885], [808, 1017], [781, 1137], [705, 1146],
      [633, 1138], [643, 1042], [673, 970], [762, 835],
      [183, 920], [287, 1078], [925, 990],
    ],
  },
  {
    foot: [550, 1137], ear: 62, top: 12, noseX: 662, cream: [235, 204, 188],
    marks: [
      [346, 89], [923, 86], [649, 166], [528, 424], [776, 424], [662, 486], [657, 614],
      [228, 454], [1036, 459], [243, 626], [998, 654], [610, 905],
      [964, 765], [941, 829], [864, 888], [799, 921], [733, 937],
      [687, 928], [674, 883], [702, 829], [809, 750],
      [180, 902], [290, 1067], [920, 992],
    ],
  },
  {
    foot: [535, 1131], ear: 54, top: 9, noseX: 668, cream: [244, 212, 198],
    marks: [
      [348, 80], [922, 78], [652, 144], [534, 398], [772, 398], [668, 460], [661, 590],
      [228, 421], [1034, 436], [237, 607], [989, 627], [611, 898],
      [1002, 677], [1074, 713], [1117, 771], [1143, 839], [1086, 873],
      [1027, 877], [983, 849], [903, 895], [797, 858],
      [166, 896], [280, 1058], [882, 997],
    ],
  },
  {
    foot: [516, 1120], ear: 87, top: 12, noseX: 650, cream: [252, 230, 216],
    marks: [
      [334, 109], [922, 110], [642, 180], [514, 510], [763, 508], [650, 592], [652, 677],
      [224, 487], [1035, 490], [236, 659], [996, 677], [601, 933],
      [1001, 771], [1066, 825], [1119, 878], [1177, 933], [1133, 987],
      [1056, 984], [1005, 964], [915, 933], [805, 870],
      [158, 901], [261, 1050], [870, 985],
    ],
  },
];

const pinned = [
  [0, 0], [64, 0], [127, 0], [0, 39], [127, 43], [0, 88], [127, 102],
  [0, 119], [127, 119], [42, 106], [55, 107], [42, 117], [56, 117], [49, 119],
  [23, 116], [33, 116], [66, 116], [76, 116], [88, 116], [100, 116],
];
const commonCream = registration[0].cream;
const support = [49, 117.5];

function readKey(file, setup) {
  const png = readFileSync(file);
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  if (w !== 1254 || h !== 1254) throw new Error(`Unexpected cutout size in ${file}`);
  const raw = execFileSync('ffmpeg', [
    '-v', 'error', '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1',
  ], { maxBuffer: 16 * 1024 * 1024 });
  const scaleX = 0.106;
  const scaleY = (support[1] - setup.top) / (setup.foot[1] - setup.ear);
  const noseOffset = 62.5 - support[0] - (setup.noseX - setup.foot[0]) * scaleX;
  const lean = (y) => noseOffset * (1 - ease((y - 65) / 38));
  const rgba = Buffer.alloc(pixels * 4);

  for (let y = 0; y < height; y += 1) {
    const srcY = Math.round(setup.foot[1] + (y - support[1]) / scaleY);
    for (let x = 0; x < width; x += 1) {
      const srcX = Math.round(setup.foot[0] + (x - support[0] - lean(y)) / scaleX);
      if (srcX < 0 || srcX >= w || srcY < 0 || srcY >= h) continue;
      const input = (srcY * w + srcX) * 4;
      if (raw[input + 3] < 128) continue;
      const at = (y * width + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        rgba[at + c] = Math.min(255, Math.round(raw[input + c] * commonCream[c] / setup.cream[c]));
      }
      rgba[at + 3] = 255;
    }
  }

  const marks = setup.marks.map(([x, y]) => {
    const projectedY = support[1] + (y - setup.foot[1]) * scaleY;
    return [support[0] + (x - setup.foot[0]) * scaleX + lean(projectedY), projectedY];
  });
  return { rgba, marks: marks.concat(pinned) };
}

// A signed distance lets the outline change shape without showing both poses'
// silhouettes. Colors are sampled after mapping each set of landmarks.
function distanceTo(rgba, opaque) {
  const result = new Float32Array(pixels);
  for (let i = 0; i < pixels; i += 1) result[i] = Boolean(rgba[i * 4 + 3]) === opaque ? 0 : width + height;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (x > 0) result[i] = Math.min(result[i], result[i - 1] + 1);
      if (y > 0) result[i] = Math.min(result[i], result[i - width] + 1);
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      const i = y * width + x;
      if (x < width - 1) result[i] = Math.min(result[i], result[i + 1] + 1);
      if (y < height - 1) result[i] = Math.min(result[i], result[i + width] + 1);
    }
  }
  return result;
}

function putDistance(frame) {
  const inside = distanceTo(frame.rgba, true);
  const outside = distanceTo(frame.rgba, false);
  frame.distance = outside.map((d, i) => d - inside[i]);
  return frame;
}

function grounded(rgba, template) {
  // The planted paw and its outline use the same pixels in every pose.
  for (let y = 107; y < height; y += 1) {
    const start = (y * width + 40) * 4;
    template.copy(rgba, start, start, (y * width + 58) * 4);
  }
}

function pointIndex(x, y) {
  const sx = Math.max(0, Math.min(width - 1, Math.round(x)));
  const sy = Math.max(0, Math.min(height - 1, Math.round(y)));
  return sy * width + sx;
}

function displacementAt(x, y, motion) {
  let total = 0;
  let xSum = 0;
  let ySum = 0;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  let dx = 0;
  let dy = 0;
  let dxX = 0;
  let dxY = 0;
  let dyX = 0;
  let dyY = 0;
  for (const point of motion) {
    const u = point.x - x;
    const v = point.y - y;
    const radius = u * u + v * v + 2;
    const w = 1 / (radius * radius);
    total += w;
    xSum += u * w;
    ySum += v * w;
    xx += u * u * w;
    xy += u * v * w;
    yy += v * v * w;
    dx += point.dx * w;
    dy += point.dy * w;
    dxX += point.dx * u * w;
    dxY += point.dx * v * w;
    dyX += point.dy * u * w;
    dyY += point.dy * v * w;
  }
  const meanX = xSum / total;
  const meanY = ySum / total;
  // Fit a local affine shift so clusters of fur and the wrist can rotate together.
  xx += total * 8 - xSum * meanX;
  xy -= xSum * meanY;
  yy += total * 8 - ySum * meanY;
  const determinant = xx * yy - xy * xy;
  const alongX = (xy * meanY - yy * meanX) / determinant;
  const alongY = (xy * meanX - xx * meanY) / determinant;
  return [
    dx / total + alongX * (dxX - meanX * dx) + alongY * (dxY - meanY * dx),
    dy / total + alongX * (dyX - meanX * dy) + alongY * (dyY - meanY * dy),
  ];
}

const keys = files.slice(0, 4).map((file, i) => readKey(file, registration[i]));
const rest = keys[0].rgba;
for (const frame of keys) {
  grounded(frame.rgba, rest);
  putDistance(frame);
}

function between(from, to, fraction) {
  if (fraction <= 0) return from;
  if (fraction >= 1) return to;

  const t = fraction;
  const k = 1 - t;
  const rgba = Buffer.alloc(pixels * 4);
  const motion = from.marks.map(([x, y], i) => {
    const [tx, ty] = to.marks[i];
    return { x: x * k + tx * t, y: y * k + ty * t, dx: tx - x, dy: ty - y };
  });

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [dx, dy] = displacementAt(x, y, motion);
      const a = pointIndex(x - dx * t, y - dy * t);
      const b = pointIndex(x + dx * k, y + dy * k);
      if (from.distance[a] * k + to.distance[b] * t <= 0) continue;

      const dst = (y * width + x) * 4;
      const aColor = a * 4;
      const bColor = b * 4;
      const aWeight = from.rgba[aColor + 3] > 0 ? k : 0;
      const bWeight = to.rgba[bColor + 3] > 0 ? t : 0;
      for (let c = 0; c < 3; c += 1) {
        rgba[dst + c] = Math.round(
          (from.rgba[aColor + c] * aWeight + to.rgba[bColor + c] * bWeight) / (aWeight + bWeight),
        );
      }
      rgba[dst + 3] = 255;
    }
  }
  grounded(rgba, rest);
  return putDistance({ rgba, marks: motion.map(({ x, y }) => [x, y]) });
}

const [idle, listening, waiting, tap] = keys;
function stabilizeFace(frame) {
  if (frame === idle) return;
  const rows = [2, 3, 5, 6].map((index) => frame.marks[index][1]);
  const sourceRows = [2, 3, 5, 6].map((index) => idle.marks[index][1]);
  const left = frame.marks[3][0];
  const right = frame.marks[4][0];

  // Carry the same eye highlights and mask through the tilt, with a soft join into the cheeks.
  for (let y = Math.ceil(rows[0]); y < rows[3] + 3; y += 1) {
    const band = y < rows[1] ? 0 : y < rows[2] ? 1 : 2;
    const progress = (y - rows[band]) / (rows[band + 1] - rows[band]);
    const sourceY = sourceRows[band] + progress * (sourceRows[band + 1] - sourceRows[band]);
    const heightWeight = ease((y - rows[0]) / 12) * (1 - ease((y - rows[2] - 3) / (rows[3] - rows[2])));
    for (let x = Math.ceil(left - 18); x < right + 20; x += 1) {
      const weight = heightWeight * ease((x - left + 18) / 10) * ease((right + 20 - x) / 10);
      const progressX = (x - left) / (right - left);
      const sourceX = idle.marks[3][0] + progressX * (idle.marks[4][0] - idle.marks[3][0]);
      const source = pointIndex(sourceX, sourceY) * 4;
      const target = (y * width + x) * 4;
      if (!rest[source + 3] || !frame.rgba[target + 3]) continue;
      for (let c = 0; c < 3; c += 1) {
        frame.rgba[target + c] = Math.round(frame.rgba[target + c] * (1 - weight) + rest[source + c] * weight);
      }
    }
  }
}

function trim(rgba) {
  rgba.fill(0, Math.ceil(support[1]) * width * 4);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = (y * width + x) * 4;
      if (!rgba[i + 3]) continue;
      const above = i - width * 4;
      const below = i + width * 4;
      const neighbors = rgba[above - 1] | rgba[above + 3] | rgba[above + 7]
        | rgba[i - 1] | rgba[i + 7] | rgba[below - 1] | rgba[below + 3] | rgba[below + 7];
      if (!neighbors) rgba.fill(0, i, i + 4);
    }
  }
}

const frames = [idle];
function append(from, to, count) {
  for (let n = 1; n <= count; n += 1) frames.push(between(from, to, ease(n / count)));
}

append(idle, listening, lift);
append(listening, waiting, raise);
append(waiting, tap, press);
const recoil = between(tap, waiting, 0.60);
append(tap, recoil, 4);
append(recoil, listening, 5);
append(listening, idle, returnFrames - 9);
for (let start = 0; start < poised; start += 1) {
  for (let n = 1; n < press; n += 1) frames[strikeFrame(start, n)] = between(frames[start], tap, ease(n / press));
}

if (frames.length !== baseFrameCount || frames.some((frame) => !frame)) throw new Error('Base atlas index mismatch');
if (frames[contact] !== tap) throw new Error('Contact frame is missing');
for (const frame of new Set(frames)) {
  stabilizeFace(frame);
  trim(frame.rgba);
}

const sheet = readExpressionSheet(files[4]);
const bakePose = createPoseBaker(sheet, idle);
for (const { name, frames: steps } of poseClips) {
  for (let i = 0; i <= steps; i += 1) {
    const pose = bakePose(name, i / steps);
    trim(pose.rgba);
    grounded(pose.rgba, rest);
    frames[poseTile(name, i / steps)] = pose;
  }
}

// Spend more frames around the wrist pivot and button travel. Use the
// tucked and extended silhouettes on either side of the crossing.
const strokeKeys = [0, 2, 4, 6, 8, 10, 12, 13, 19, 20, 21, 22, contact];
if (strokeKeys.length !== replyStrokeSteps + 1) throw new Error('Unexpected reply frame count');
for (const kind of replyStrokeKinds) {
  for (let step = 1; step < replyStrokeSteps; step += 1) {
    const progress = step / replyStrokeSteps;
    const approved = frames[strokeKeys[step]];
    const pose = bakePose(kind === 'relay' ? 'crouch' : 'ready', 1, approved, 1 - ease(progress / .75));
    trim(pose.rgba);
    grounded(pose.rgba, rest);
    frames[replyStrokeTile(kind, progress)] = pose;
  }
}

for (const body of expressiveBodies) {
  for (const mood of moods) {
    for (let level = 1; level <= expressionLevels; level++) {
      const rgba = bakeExpression(sheet, frames[body], mood, level);
      trim(rgba);
      grounded(rgba, rest);
      frames[expressionTile(mood, body, level)] = { rgba };
    }
  }
}

if (frames.length !== frameCount || frames.includes(undefined)) throw new Error('Mallow atlas index mismatch');
for (const [index, { rgba }] of frames.entries()) {
  for (let y = 107; y < height; y += 1) {
    const from = (y * width + 40) * 4;
    const to = (y * width + 58) * 4;
    if (!rgba.subarray(from, to).equals(rest.subarray(from, to))) {
      throw new Error(`The planted paw moved in frame ${index}.`);
    }
  }
}
function writeAtlas(file, tiles, columns) {
  const atlasWidth = width * columns;
  const atlasHeight = height * Math.ceil(tiles.length / columns);
  const atlas = Buffer.alloc(atlasWidth * atlasHeight * 4);
  tiles.forEach(({ rgba }, index) => {
    const x = (index % columns) * width;
    const y = Math.floor(index / columns) * height;
    for (let row = 0; row < height; row += 1) {
      rgba.copy(atlas, ((y + row) * atlasWidth + x) * 4, row * width * 4, (row + 1) * width * 4);
    }
  });

  const destination = fileURLToPath(new URL('../public/art/' + file + '.webp', import.meta.url));
  execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${atlasWidth}x${atlasHeight}`,
    '-i', 'pipe:0', '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '1', '-compression_level', '6', destination,
  ], { input: atlas });
}

writeAtlas('mallow-atlas', frames, columns);
writeAtlas('greeting', greetingFrames.map(index => frames[index]), greetingColumns);
console.log(`Baked ${frameCount} complete Mallow frames at ${width}×${height}.`);

// Pack the white cat's transparent artwork to the game's existing paw, stem
// and board anchors. FFmpeg is only used at build time, never by the player.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cells, spriteBox } from '../src/sports-moves.ts';
import { milkCellWidth, milkCellHeight, milkColumns, milkRows } from '../src/milk-motion.ts';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const path = name => `art-source/milk/${name}.png`;
for (const dir of ['milk', 'portraits']) mkdirSync(`${cwd}public/art/${dir}`, { recursive: true });
const ff = (args, input) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args],
  { cwd, input, maxBuffer: 24 * 1024 * 1024 });
const raw = ['-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'];
const source = (w,h) => ['-f','rawvideo','-pixel_format','rgba','-video_size',w+'x'+h,'-i','-'];
const read = (file, width) => ({ width, bytes: ff(['-i', file, ...raw]) });
const atlas = (width, height) => ({ width, height, bytes: Buffer.alloc(width * height * 4) });
const output = name => ['-frames:v', '1', '-c:v', 'libwebp', '-quality', '95', '-compression_level', '6',
  `public/art/${name}.webp`];
function save(sheet, name, filter) {
  ff([...source(sheet.width, sheet.height), '-vf', filter, ...output(name)], sheet.bytes);
}

// Rectangles are [left, top, right, bottom). Keep each cel's transparent
// gutters outside its adjacent frames, even where a tail crosses a grid line.
function put(dst, src, [left, top, right, bottom], x, y, w = right-left, h = bottom-top) {
  const sw = right-left, sh = bottom-top;
  if (x < 0 || y < 0 || x+w > dst.width || y+h > dst.height || right > src.width ||
      bottom * src.width * 4 > src.bytes.length) throw Error('Cel out of bounds');
  let cut = Buffer.alloc(sw * sh * 4);
  for (let j = 0; j < sh; j++) {
    const from = ((top+j) * src.width + left) * 4;
    src.bytes.copy(cut, j*sw*4, from, from+sw*4);
  }
  if (sw !== w || sh !== h) {
    cut = ff([...source(sw, sh), '-vf', `scale=${w}:${h}:flags=lanczos`, ...raw], cut);
  }
  for (let j = 0; j < h; j++) {
    const offset = ((y+j)*dst.width+x)*4;
    cut.copy(dst.bytes, offset, j*w*4, (j+1)*w*4);
  }
}

// Preserve registration across the detailed greeting frames. Each record has
// the pose ID, visible source bounds and its size on a 640 × 600 tile. Bleed
// beyond the traced ink is excluded so the next row cannot flash at a seam.
const greeting = atlas(milkColumns * milkCellWidth, milkRows * milkCellHeight);
const frames = {
  sit: [
    [0,84,10,589,590,498,574], [1,735,11,1242,590,498,574],
    [2,86,613,592,1189,498,574], [3,734,608,1241,1189,498,580],
  ],
  wave: [
    [6,86,10,577,590,492,574], [7,712,10,1210,589,495,574],
    [8,88,617,578,1193,492,574], [9,717,616,1210,1194,492,574],
  ],
  lean: [
    [5,82,13,586,583,498,574], [10,722,10,1237,595,498,569],
    [11,71,621,590,1163,501,539], [12,707,654,1249,1165,507,495],
  ],
  rest: [
    [13,56,140,611,591,527,432], [14,692,202,1269,591,548,378],
    [15,61,753,608,1180,526,413], [16,706,670,1257,1182,514,476],
  ],
  leap: [
    [17,81,18,600,583,512,531], [18,720,16,1231,584,503,551],
    [19,77,613,587,1190,520,574], [21,727,630,1228,1188,500,565],
  ],
  cozy: [
    [20,54,139,598,562,512,403], [22,712,31,1246,567,527,532],
    [23,69,601,584,1165,508,561], [24,713,600,1246,1165,510,561],
  ],
  stretch: [
    [25,64,49,570,570,511,512], [26,667,15,1266,573,571,558],
    [27,26,605,610,1176,581,578], [28,683,729,1269,1176,558,430],
  ],
};
const seen = new Set();
for (const [group, entries] of Object.entries(frames)) {
  const sheet = read(path('welcome/' + group), 1295);
  for (const [i,l,t,r,b,w,h] of entries) {
    if (seen.has(i) || w+6 > milkCellWidth || h+14 > milkCellHeight) throw Error('Invalid pose ' + i);
    seen.add(i);
    const x = i % milkColumns * milkCellWidth + Math.round((milkCellWidth - w)/2);
    const y = Math.floor(i / milkColumns) * milkCellHeight + milkCellHeight - 12 - h;
    put(greeting, sheet, [l-2,t-2,r+2,b+2], x-2, y-2, w+4, h+4);
  }
}
// Retain subpixel edge coverage on Milk. Filtering the extreme low-alpha
// fringe before scaling keeps white fur clean over the night sky.
const edges = "format=rgba,lut=a='clip((val-32)*255/206,0,255)'";
save(greeting, 'milk/greeting', edges);
save(greeting, 'milk/greeting-small', edges + ',scale=iw/2:ih/2:flags=lanczos');
ff(['-i',path('wordmark'), ...output('milk/wordmark')]);
ff(['-i',path('title-plaque'), '-vf', 'scale=1180:430:flags=lanczos', ...output('milk/title-plaque')]);
ff(['-i', 'public/art/milk/greeting.webp', '-vf', 'crop=640:600:0:0,scale=256:240:flags=lanczos', ...output('portraits/milk')]);
ff(['-i', 'public/art/greeting.webp', '-vf', 'crop=128:120:0:0', ...output('portraits/mallow')]);

// Re-centre each raised forepaw in its own 418px column. Both the contact
// and the follow-through must keep the planted paw on the workshop bench.
for (const [name, rects] of Object.entries({
  'workshop-moves': [
    [19,12,386,393],[426,22,812,393],[831,22,1233,393],
    [7,478,396,774],[411,499,821,773],[823,452,1236,773],
    [10,824,395,1199],[414,832,816,1199],[823,829,1236,1199],
  ],
  'workshop-faces': [
    [26,13,391,396],[431,70,799,395],[842,18,1220,398],
    [10,489,412,766],[429,510,823,766],[840,480,1239,766],
    [12,819,406,1201],[421,855,809,1201],[830,818,1236,1201],
  ],
})) {
  const sheet = read(path(name),1254), out = atlas(1254,1254);
  rects.forEach((rect,i) => {
    const col = i%3, row = Math.floor(i/3);
    const x = Math.min((col+1)*418 - 2 - (rect[2]-rect[0]), Math.max(418*col+2, rect[0]));
    put(out, sheet, rect, x, [388,769,1197][row] - (rect[3]-rect[1]));
  });
  save(out, 'milk/'+name, edges);
}

const hill = atlas(1448,1086), flowers = read(path('hill-mallow'),1448);
for (const dx of [0, 694]) {
  const x = dx ? 846 : 122;
  put(hill, flowers, [122+dx,27,588+dx,493], x, 24);
  put(hill, flowers, [122+dx,571,588+dx,1036], x, 561);
}
save(hill,'milk/hill-mallow',edges);
ff(['-i', path('hill-moves'), '-vf', edges, ...output('milk/hill-moves')]);

// Preserve the existing sport-specific destinations from sports-moves.ts.
// Registration is independent of viewport, difficulty, camera and physics.
const groups = {
  'aerobics-cat': [[39,39,584,604],[657,39,1198,605],[38,658,584,1228],[657,658,1212,1229]],
  'ski-cat': [[95,13,699,504],[823,13,1453,505],[33,521,677,1015],[771,630,1465,998]],
  'surf-cat': [[45,50,725,481],[803,27,1492,481],[44,508,725,997],[798,608,1492,997]],
};
for (const [name, rects] of Object.entries(groups)) {
  const sport = name.split('-')[0];
  const w = sport === 'aerobics' ? 1254 : 1536;
  const sheet = read(path(name), w), out = atlas(w, w === 1254 ? w : 1024);
  rects.forEach((rect,i) => {
    const box = spriteBox(sport,'original',1,i);
    put(out,sheet,rect,box.left+1,box.top+1,box.w-2,box.h-2);
  });
  save(out,'milk/'+name,edges);
}

for (const name of ['aerobics-moves', 'ski-moves', 'surf-moves', 'sports-finale']) {
  const w = name.startsWith('aerobics') ? 1254 : 1536;
  const sheet = read(path(name), w), out = atlas(w, w === 1254 ? w : 1024);
  const cels = {
    'aerobics-moves': {
      arch:[39,25,405,407], pads:[435,34,802,404], reach:[840,66,1240,412],
      prowl:[10,527,417,779], spring:[424,467,827,749], stretch:[860,439,1233,821],
      cross:[19,852,388,1233], flop:[419,970,822,1177], pounce:[823,859,1245,1181],
    },
    'ski-moves': {
      sniff:[76,11,470,334], tuck:[542,79,973,335], edge:[1048,12,1448,337],
      peek:[66,344,445,675], carve:[537,345,957,675], ollie:[1046,344,1427,635],
      brake:[67,712,471,1007], powder:[532,744,984,1002], salute:[1035,670,1455,1010],
    },
    'surf-moves': {
      fish:[47,16,498,326], crouch:[533,26,988,326], rail:[1041,43,1506,326],
      gull:[36,347,492,666], bound:[537,342,988,666], hug:[1046,383,1509,668],
      balance:[24,678,492,1002], soaked:[529,730,990,1002], fly:[1045,674,1507,1002],
    },
    'sports-finale': {
      cheek:[67,16,471,296], roll:[532,72,989,301], nap:[1070,17,1469,313],
      flake:[52,339,456,662], achoo:[548,343,986,659], groom:[1086,333,1466,659],
      petal:[42,688,470,1004], bat:[541,669,964,1004], garland:[1063,669,1483,1004],
    },
  }[name];
  for (const [key, rect] of Object.entries(cels)) {
    const [l,t,r,b] = cells[key];
    const width = Math.min(rect[2]-rect[0], r-l-2);
    const height = Math.min(rect[3]-rect[1], b-t-2);
    put(out, sheet, rect, r-width-1, b-height-1, width, height);
  }
  save(out,'milk/'+name,edges);
}

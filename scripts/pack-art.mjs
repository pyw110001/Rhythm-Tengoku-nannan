import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import './pack-town.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sports = ['aerobics', 'ski', 'surf'];
// Keep the approved pose references outside the runtime. The cards and every
// animated sports frame use the same redrawn character.
const retro = new Set(['sports-finale', ...sports.flatMap(name => [name, name + '-cat', name + '-moves'])]);
const gameArt = ['workshop', 'lamp-on', 'title-plaque', 'score-plaque', 'scenes', 'hill-sunset', 'hill-mallow',
  'town', 'buddies', ...sports.map(name => name + '-bg'),
  'workshop-faces', 'workshop-moves', 'hill-moves', ...retro];
for (const name of gameArt) {
  const source = retro.has(name) ? 'art-source/retro' : 'art-source';
  // The workshop runs at 640 × 360, so half-size cells still exceed its pixel grid.
  const size = sports.includes(name) ? '640:360' : name.startsWith('workshop-') ? '627:627' : null;
  // Sprite outlines are cutouts. A binary alpha channel keeps the pixel edge
  // crisp at fractional rotations and removes faint fringes between cells.
  const filter = size ? 'scale=' + size + ':flags=lanczos'
    : retro.has(name) ? "lut=a='if(gte(val,128),255,0)'" : null;
  // Replace only the groom cell, keeping the ski-tip anchor in sports-moves.ts.
  const layers = name === 'sports-finale' ? [
    '-i', `${source}/ski-groom.png`, '-filter_complex',
    '[0:v]format=rgba,drawbox=x=1060:y=326:w=406:h=337:color=black@0:t=fill:replace=1[sheet];' +
    '[1:v]format=rgba,crop=1096:986:216:24,scale=370:333:flags=lanczos[groom];' +
    '[sheet][groom]overlay=x=1091:y=327:format=rgb,format=rgba,' + filter,
  ] : filter ? ['-vf', filter] : [];
  execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-i', `${source}/${name}.png`, ...layers, '-frames:v', '1',
    '-c:v', 'libwebp', '-lossless', '1', '-compression_level', '6', `public/art/${name}.webp`,
  ], { cwd: root });
}

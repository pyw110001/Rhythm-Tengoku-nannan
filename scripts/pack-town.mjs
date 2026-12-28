import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
function pack(input, output, filters = []) {
  // Large painted surfaces use high-quality WebP. Preserve the outlines of
  // very small icons and the pixel character atlas losslessly.
  const icon = ['notes', 'quaver', 'glint', 'keycap'].includes(output);
  execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-i', 'art-source/town/' + input + '.png',
    ...(filters.length ? ['-vf', filters.join(',')] : []),
    '-frames:v', '1', '-c:v', 'libwebp', ...(icon ? ['-lossless', '1'] : ['-quality', '95']),
    '-compression_level', '6',
    'public/art/' + output + '.webp',
  ], { cwd: root });
}

pack('balcony', 'balcony');
pack('pocket', 'balcony-tall', ['crop=626:1254:0:0']);
pack('pocket', 'valley', ['crop=626:1254:628:0']);
pack('wordmark', 'wordmark', ['scale=1024:512:flags=lanczos']);

// Atlas bounds use source pixels, independent of the device pixel ratio.
// The two long blank signs carry live HTML labels, never baked-in copy.
for (const [name, x, y, w, h] of [
  ['pad', 34, 114, 506, 506],
  ['notes', 60, 646, 160, 152],
  ['quaver', 254, 662, 110, 135],
  ['glint', 389, 666, 119, 116],
  ['walnut', 559, 104, 548, 706],
  ['honey', 1130, 142, 618, 186],
  ['oak', 1130, 360, 612, 170],
  ['keycap', 1319, 577, 234, 234],
]) {
  pack('console', name, [`crop=${w}:${h}:${x}:${y}`, "lut=a='if(lt(val,60),0,val)'"]);
}

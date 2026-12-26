import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
for (const name of ['workshop', 'lamp-on', 'title-plaque', 'score-plaque', 'scenes', 'hill-sunset', 'hill-mallow']) {
  execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-i', `art-source/${name}.png`, '-frames:v', '1',
    '-c:v', 'libwebp', '-lossless', '1', '-compression_level', '6', `public/art/${name}.webp`,
  ], { cwd: root });
}

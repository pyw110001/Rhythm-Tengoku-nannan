// Bundle the identical game renderer and all three self-contained GLBs into a file:// viewer.
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const result = await build({
  root: fileURLToPath(root), configFile: false, base: './', publicDir: false,
  build: {
    lib: { entry: 'src/worlds/viewer.ts', name: 'MallowWorlds', formats: ['iife'] },
    target: 'es2022', write: false, minify: true,
  },
});
const js = [result].flat().flatMap(r => r.output).filter(o => o.type === 'chunk');
if (js.length !== 1) throw new Error('Expected a single offline script');
const models = {};
for (const id of ['aerobics', 'ski', 'surf']) {
  models[id] = await readFile(new URL(`public/worlds/${id}.glb`, root), 'base64');
}
const html = (await readFile(new URL('scenes/viewer.html', root), 'utf8'))
  .replace('__MODELS__', () => JSON.stringify(models))
  .replace('__RUNTIME__', () => js[0].code.replace(/<\/script/gi, '<\\/script'));
const path = process.argv[2] || fileURLToPath(new URL('scenes/Mallow-Worlds.html', root));
await writeFile(path, html);
console.log('Wrote', path);

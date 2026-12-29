import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CatArt, catUrl, greetingUrl, rasterWidth, townTitle } from '../src/cat-art.ts';
import { sceneImage, titleMenu } from '../src/menus.ts';
import { milkCellHeight, milkCellWidth, milkColumns, milkGreetAt, milkNap, milkRows, milkWorkshopAt } from '../src/milk-motion.ts';
import { expressionTile, mallowAtlas, replyStrokeKinds, replyStrokeSteps, replyStrokeTile } from '../src/motion.ts';

test('milk starts on the reference nap and wakes differently from an ordinary wave', () => {
  assert.equal(milkNap, 14);
  assert.equal(milkGreetAt(0), milkNap);
  assert.equal(milkGreetAt(2050), milkNap);
  assert.equal(milkGreetAt(1000, 710, false, true), 19);
  assert.equal(milkGreetAt(5000, 710, false, false), 9);
  const used = new Set<number>();
  for (let ms = 0; ms < 42000; ms += 35) {
    const pose = milkGreetAt(ms);
    assert.ok(Number.isInteger(pose) && pose >= 0 && pose < milkColumns * milkRows);
    used.add(pose);
    assert.equal(milkGreetAt(ms, Infinity, true), milkNap);
  }
  for (let t = 0; t < 2150; t += 25) used.add(milkGreetAt(5000 + t, t));
  for (let frame = 0; frame < mallowAtlas.frameCount; frame++) used.add(milkWorkshopAt(frame).pose);
  const expected = Array.from({ length: 29 }, (_, i) => i).filter(i => i !== 4);
  assert.deepEqual([...used].sort((a,b) => a-b), expected);
  assert.equal(milkGreetAt(500, 500, true), 2);
  assert.equal(milkGreetAt(1051, 1051, true), milkNap);
});

test('milk only depresses the button at actual contact, including accented replies', () => {
  for (const kind of replyStrokeKinds) {
    for (let i = 0; i <= replyStrokeSteps; i++) {
      const frame = replyStrokeTile(kind, i / replyStrokeSteps);
      assert.equal(milkWorkshopAt(frame).strike?.contact, i === replyStrokeSteps);
      const smile = milkWorkshopAt(expressionTile('smile', frame, 3)).strike!;
      assert.equal(smile.contact, i === replyStrokeSteps);
      assert.equal(smile.sheet, i === replyStrokeSteps ? 'moves' : 'faces');
    }
  }
  const ready = replyStrokeTile('echo', 0);
  assert.equal(milkWorkshopAt(expressionTile('missed', ready, 3)).strike?.column, 1);
  assert.equal(milkWorkshopAt(expressionTile('puzzled', ready, 2)).strike?.column, 2);
  for (let frame = 0; frame < mallowAtlas.frameCount; frame++) {
    const cel = milkWorkshopAt(frame);
    assert.ok(cel.pose >= 0 && cel.pose < milkColumns * milkRows);
  }
});

test('stage assets are cached per cat, retry failures, and only become visible on commit', async () => {
  let calls = 0;
  const visible: string[] = [];
  const art = new CatArt(async cat => {
    if (++calls === 1) throw Error('offline');
    return [cat, 'loaded'];
  }, (_, sheet) => visible.push(sheet.join(' ')));
  await assert.rejects(art.prepare('milk'), /offline/);
  const [choose, old] = await Promise.all([art.prepare('milk'), art.prepare('milk'), art.prepare('mallow')]);
  assert.equal(calls, 3);
  assert.deepEqual(visible, []);
  choose();
  assert.deepEqual(visible, ['milk loaded']);
  (await art.prepare('mallow'))();
  assert.deepEqual(visible, ['milk loaded', 'mallow loaded']);
  assert.equal(calls, 3);
  assert.ok(old);
});

function dimensions(file: string) {
  const bytes = readFileSync(new URL('../public/' + file, import.meta.url));
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  const kind = bytes.toString('ascii', 12, 16);
  if (kind === 'VP8X') return [bytes.readUIntLE(24,3)+1, bytes.readUIntLE(27,3)+1];
  if (kind === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return [(bits & 16383)+1, ((bits >>> 14) & 16383)+1];
  }
  return [bytes.readUInt16LE(26), bytes.readUInt16LE(28)];
}

test('both cats have all required game sheets, portraits and scene previews', () => {
  for (const key of ['workshop', 'hill', 'aerobics', 'ski', 'surf']) {
    assert.deepEqual(dimensions(sceneImage(key, 'milk')), [1280, 720]);
    dimensions(sceneImage(key, 'mallow'));
  }
  for (const cat of ['milk', 'mallow']) dimensions(`art/portraits/${cat}.webp`);
  assert.deepEqual([milkCellWidth, milkCellHeight], [640, 600]);
  assert.deepEqual(dimensions(greetingUrl('milk')), [milkCellWidth * milkColumns, milkCellHeight * milkRows]);
  assert.deepEqual(dimensions(greetingUrl('milk', 2048)), [milkCellWidth / 2 * milkColumns, milkCellHeight / 2 * milkRows]);
  assert.equal(greetingUrl('mallow', 2048), catUrl('mallow', 'greeting'));
  for (const name of ['workshop-moves','workshop-faces']) {
    assert.deepEqual(dimensions(catUrl('milk', name)), [1254, 1254]);
  }
  for (const name of ['hill-mallow','hill-moves','aerobics-cat',
    'aerobics-moves','ski-cat','ski-moves','surf-cat','surf-moves','sports-finale']) {
    assert.deepEqual(dimensions(catUrl('milk', name)), dimensions(catUrl('mallow', name)), name);
  }
});

test('the active cat owns both the town wordmark and the workshop sign', () => {
  assert.equal(townTitle('milk'), 'Milk的节奏小镇');
  assert.equal(townTitle('mallow'), 'Mallow 的节奏小镇');
  for (const cat of ['milk', 'mallow'] as const) {
    const [w, h] = dimensions(catUrl(cat, 'wordmark'));
    assert.equal(w / h, 2);
    assert.ok(w >= 1024);
    assert.deepEqual(dimensions(catUrl(cat, 'title-plaque')), [1180, 430]);
    const html = titleMenu(cat);
    assert.ok(html.includes(catUrl(cat, 'title-plaque')));
    assert.ok(html.includes(cat === 'milk' ? 'Milk 的夜灯工坊' : 'Mallow 的夜灯工坊'));
  }
});

test('Milk uses physical pixels up to full HD, Mallow retains the original camera grid', () => {
  for (const base of [640, 1440]) {
    assert.equal(rasterWidth('mallow', base, 2560, 1440, 2), base);
    assert.equal(rasterWidth('milk', base, 1920, 1080, 1), 1920);
    assert.equal(rasterWidth('milk', base, 2560, 1440, 2), 1920);
    assert.equal(rasterWidth('milk', base, 1280, 720, 2), 1920);
    assert.equal(rasterWidth('milk', base, 320, 580, 1), base);
  }
  assert.equal(rasterWidth('milk', 640, 390, 844, 3), 1184);
  assert.equal(rasterWidth('milk', 640, 2560, 720, 1), 1280);
});

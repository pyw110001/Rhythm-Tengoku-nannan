import type { SceneSignals } from './scene-signals.ts';
import { CatArt, catUrl, decodeArt, fitScene } from './cat-art.ts';
import type { Cat } from './settings.ts';
import { pinwheel } from './pinwheel.ts';
import { ease } from './motion.ts';
import { hillDrawings, hillMove } from './hill-moves.ts';
import { SEED_INTERVAL_MS, STAR_ARRIVAL_MS, seedDuration, type FlowerCue, type HillReaction } from './hill-motion.ts';

export interface HillFrame {
  signals?: SceneSignals;
  turnIndex: number;
  time: number;       // local animation time
  dusk: number;       // normalized song position
  demo: number;       // ms since Mallow's example
  cue: FlowerCue;
  trial: boolean;
  breath: number;     // live strength
  puff: number;       // ms since onset
  held: number;       // Visual trail length, independent of the wind judge
  sustaining?: boolean;
  reaction: HillReaction;
  stars: number;
  beat: number;       // phase in the current recorded beat
  reduced: boolean;
}

type Ink = CanvasRenderingContext2D;
const tau = Math.PI * 2;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const fraction = (i: number) => (i * 0.61803398875) % 1;
const skyCat = [
  [431, 72], [437, 35], [468, 53], [493, 51], [517, 53], [545, 33],
  [553, 72], [560, 93], [542, 115], [516, 124], [492, 129], [464, 124],
  [436, 114], [421, 92], [463, 86], [521, 86], [492, 99], [485, 105], [499, 105],
  // Six extra stars finish the whiskers on an advanced run.
  [415, 84], [569, 84], [409, 97], [575, 97], [414, 111], [570, 111],
];
const windows = [[472,266],[481,266],[508,271],[517,271],[545,254],[555,254],[583,258],[594,260],[605,259],[576,233]];
const asset = (name: string) => {
  const image = new Image();
  image.src = `${import.meta.env.BASE_URL}art/${name}.webp`;
  return image.decode().then(() => image);
};

function dot(ctx: Ink, x: number, y: number, size: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
}

function line(ctx: Ink, x: number, y: number, ex: number, ey: number, width: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(ex, ey);
  ctx.stroke();
}

function glow(ctx: Ink, x: number, y: number, radius: number, color: string) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'rgba(255,176,63,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function star(ctx: Ink, x: number, y: number, size: number) {
  const r = Math.round(size);
  glow(ctx, x, y, size * 2.6, '#ffbb57c0');
  ctx.fillStyle = '#ffdb84';
  ctx.fillRect(x - 1, y - r, 2, 2 * r);
  ctx.fillRect(x - r, y - 1, 2 * r, 2);
  dot(ctx, x, y, Math.max(2, r - 1), '#fffaca');
}

// A seed's centre of mass hangs below the fan. Its stem swings as the wind dies down.
function seed(ctx: Ink, x: number, y: number, tilt: number, scale: number) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  line(ctx, 0, 0, 0, 13, 1.2, '#ffd589');
  line(ctx, 0, 10, 0, 15, 2.6, '#985226');
  for (let i = -3; i <= 3; i++) {
    const dx = i * 2.4, dy = -3 - i * i * 0.29;
    line(ctx, 0, 0, dx, dy, 1.15, '#ffeaac');
    dot(ctx, dx, dy, 1.8, '#fffcdd');
  }
  ctx.restore();
}

function drawFlower(ctx: Ink, x: number, y: number, radius: number, shed: number, gold: number) {
  glow(ctx, x, y, radius * 1.55, '#ffc16548');
  if (gold > 0) {
    ctx.globalAlpha = gold;
    glow(ctx, x, y, radius * 1.85, '#ffac2fff');
    ctx.globalAlpha = 1;
  }
  dot(ctx, x, y, 11, '#8e492e');
  // Phyllotaxis gives the filaments a full silhouette with a porous centre.
  for (let i = 0; i < 114; i++) {
    const a = i * 2.399963, dx = Math.cos(a), dy = Math.sin(a);
    if (fraction(i * 31 + 12) < shed * (0.54 + dx * .46)) continue;
    const r = radius * Math.sqrt(.095 + .905 * (i / 114)) * (1 + .055 * Math.sin(i * 17));
    const tx = x + dx * r, ty = y + dy * r;
    const filament = gold > .6 && i % 3 ? '#ffd15cbf' : i % 2 ? '#fff1c6bb' : '#fffbe580';
    line(ctx, x + 4 * dx, y + 4 * dy, tx, ty, .8, filament);
    line(ctx, x + dx * 3, y + dy * 3, x + dx * 8, y + dy * 8, 1.3, '#9d552e');
    for (let j = -1; j <= 1; j++) {
      const ex = tx + dx * 2 - dy * j * 2.5, ey = ty + dy * 2 + dx * j * 2.5;
      line(ctx, tx - dx * 3, ty - dy * 3, ex, ey, 1.1, '#fff3c9c5');
      dot(ctx, ex, ey, i % 3 ? 1.7 : 2.5, i % 4 ? '#fffae4' : '#ffdea0');
    }
  }
}

// Warm motes gather during the handoff. Only the recorded target beat
// lights the star at the centre, even when a player misses or blows early.
function flowerLight(c: Ink, x: number, y: number, r: number, cue: FlowerCue, reduced: boolean) {
  const { gather, bloom, flash } = cue;
  if (!gather || bloom >= 1) return;
  if (!reduced) {
    const radius = bloom ? (r + 38) * (1 - (1 - bloom) ** 4)
      : (r + 64 * (1 - gather)) * (1 - ease((gather - .72) / .28));
    c.globalAlpha = ease(gather * 5) * (1 - ease(bloom));
    for (let i = 0; i < 12; i++) {
      const angle = i * tau / 12 + gather * .52;
      const d = radius * (i % 2 ? .88 : 1);
      const dx = Math.cos(angle), dy = Math.sin(angle);
      const sx = x + dx * d, sy = y + dy * d;
      const tail = bloom ? -13 * (1 - bloom) : 7 + 11 * gather;
      line(c, sx, sy, sx + dx * tail, sy + dy * tail, 1.6, '#ffc251c9');
      star(c, Math.round(sx), Math.round(sy), i % 2 ? 2 : 4);
    }
    c.globalAlpha = 1;
  }
  if (!flash) return;
  c.globalAlpha = flash;
  glow(c, x, y, r * 1.6, '#ffbd25');
  // Stepped highlights keep the signal legible against the pale sunset.
  for (let i = 0; i < 3; i++) {
    const radius = [21, 18, 14][i];
    c.fillStyle = ['#a54612', '#ffbb21', '#fffedd'][i];
    for (let j = -radius; j <= radius; j++) {
      const width = Math.max(1, Math.round(radius * (1 - Math.sqrt(Math.abs(j / radius))) ** 2));
      c.fillRect(Math.round(x) - width, Math.round(y) + j, 2 * width + 1, 1);
    }
  }
  c.globalAlpha = 1;
}

// Mint gusts always come from the player's side, never from Mallow's demo.
function playerWind(c: Ink, x: number, y: number, r: number, f: HillFrame) {
  const age = f.puff;
  const gust = 1 - ease((age - 210) / 470);
  const strength = Math.max(f.breath, gust);
  if (strength < .04) return;
  const dx = x + r * .6, dy = y + r * .6;
  c.globalAlpha = strength;
  if (!f.reduced) {
    const travel = ease(age / 670);
    c.save();
    c.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const sx = dx - 80 + i * 13, sy = dy + 78 + i * 8;
      const endX = dx + 10 + i * 17, endY = dy - 58 + i * 16;
      const gradient = c.createLinearGradient(sx, sy, endX, endY);
      const crest = gust > 0 ? .21 + .68 * travel : .55 + .19 * Math.sin(f.time / 150 + i);
      gradient.addColorStop(Math.max(0, crest - .49), '#96fff100');
      gradient.addColorStop(crest, '#cafff6');
      gradient.addColorStop(Math.min(1, crest + .42), '#aaffea00');
      c.strokeStyle = gradient;
      c.lineWidth = i === 1 ? 2.6 : 1.7;
      c.beginPath();
      c.moveTo(sx, sy);
      c.bezierCurveTo(sx + 12, sy - 58, endX + 9, dy + 58, endX, endY);
      c.stroke();
      if (gust > 0) {
        const px = dx + travel * (34 + i * 19), py = dy - travel * (81 - i * 18);
        dot(c, px, py, 4, '#77fbe5');
        dot(c, px, py, 2, '#fffde9');
      }
    }
    c.restore();
  } else {
    for (let i = 0; i < 3; i++) dot(c, dx + 10 + i * 6, dy - 3 * i, 4, '#7bffe4');
  }
  c.globalAlpha = 1;
}

export class HillStage {
  private ctx: Ink;
  private sky!: HTMLImageElement;
  private cat!: HTMLImageElement;
  private moves!: HTMLImageElement;
  private skin: Cat = 'mallow';
  private readonly costumes = new CatArt(
    cat => Promise.all(['hill-mallow', 'hill-moves'].map(name => decodeArt(catUrl(cat, name)))),
    (skin, [cat, moves]) => { this.skin = skin; this.cat = cat; this.moves = moves; },
  );
  private night: CanvasGradient;
  private loading?: Promise<void>;

  constructor(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.night = this.ctx.createLinearGradient(0, 0, 0, 360);
    this.night.addColorStop(0, '#0d1246f8');
    this.night.addColorStop(.45, '#271d68da');
    this.night.addColorStop(.6, '#342159d0');
    this.night.addColorStop(.76, '#1013419e');
    this.night.addColorStop(1, '#120c36c4');
  }

  get currentCat() { return this.costumes.current; }

  async load() {
    this.loading ??= asset('hill-sunset')
      .then(sky => { this.sky = sky; })
      .catch(error => { this.loading = undefined; throw error; });
    await Promise.all([this.loading, this.costumes.load()]);
  }

  prepareCat(cat: Cat) { return this.costumes.prepare(cat); }

  private landscape(f: HillFrame, t: number) {
    const c = this.ctx, night = ease((f.dusk - .08) / .86);
    c.drawImage(this.sky, 0, 0, 640, 360);
    if (night > 0) {
      c.globalAlpha = night;
      c.fillStyle = this.night;
      c.fillRect(0, 0, 640, 360);
      for (const [x, y] of windows) {
        glow(c, x, y, 9, '#ffb34288');
        dot(c, x, y, 3, '#ffdb7b');
      }
    }
    for (let i = 0; i < 118; i++) {
      const x = fraction(i + 2) * 640, y = fraction(i * i + 17) * 179;
      c.globalAlpha = (.16 + .84 * night) * (.65 + .35 * Math.sin(t * 2 + i));
      dot(c, x, y, i % 5 ? 1 : 2, '#fff4cb');
    }
    c.globalAlpha = 1;
    // Draw a few foreground blades pivoting around their roots.
    for (let i = 0; i < 44; i++) {
      const x = 640 * fraction(i), y = 280 + 66 * fraction(i * i + 4) + Math.max(0, x - 350) * .15;
      const h = 7 + fraction(i * 11) * 14;
      const swing = 4 + 3 * Math.sin(t * 1.85 + x * .035) + f.breath * 5;
      line(c, x, y, x + swing, y - h, 1.5, night > .54 ? '#68597980' : '#edbc5175');
    }
    // Warm drifting pollen, becoming fireflies at twilight.
    for (let i = 0; i < 25; i++) {
      const x = (i * 137 + t * (3 + i % 5)) % 660 - 10;
      const y = 269 + Math.sin(t * .83 + i) * 10 + Math.sin(i * 18) * 56;
      c.globalAlpha = .1 + .9 * (.5 + .5 * Math.sin(i * 72 + t * 2));
      glow(c, x, y, 5, '#ffd86290');
      dot(c, x, y, 1.5, '#fff3a4');
    }
    c.globalAlpha = 1;
  }

  private constellation(f: HillFrame, t: number) {
    const c = this.ctx;
    const flight = f.reaction.flight;
    const count = Math.min(skyCat.length, f.stars) - Number(flight < STAR_ARRIVAL_MS && !f.reduced);
    if (count <= 0) return;
    const join = (a: number, b: number) => line(c, skyCat[a][0], skyCat[a][1], skyCat[b][0], skyCat[b][1], 1.35, '#ffe4a7ca');
    c.setLineDash([2.5, 2.75]);
    for (let i = 1; i < Math.min(count, 14); i++) join(i - 1, i);
    if (count >= 14) join(13, 0);
    if (count >= 18) join(16, 17);
    if (count >= 19) join(16, 18);
    for (let i = 19; i < count; i++) {
      const x = i % 2 ? 451 : 533;
      line(c, x, 96 + Math.floor((i - 19) / 2) * 4, skyCat[i][0], skyCat[i][1], 1.3, '#ffedaf');
    }
    c.setLineDash([]);
    for (let i = 0; i < count; i++) {
      const [x, y] = skyCat[i];
      const pulse = i === count - 1 && !f.reduced ? 6 * (1 - ease(Math.abs(flight - STAR_ARRIVAL_MS - 110) / 350)) : 0;
      star(c, x, y, (i === 14 || i === 15 ? 6 : 4) + Math.sin(t * 2 + i) + pulse);
    }
  }

  draw(f: HillFrame) {
    const c = this.ctx, t = f.reduced ? 0 : f.time / 1000;
    fitScene(c, this.skin, 640);
    c.imageSmoothingEnabled = this.skin === 'milk';
    this.landscape(f, t);
    this.constellation(f, t);
    // Keep the demonstration and the live gust clear of the trial controls.
    c.save();
    if (f.trial) c.translate(-44, 0);
    const prop = f.signals?.prop;
    const { reach: presenting, flash, gather } = f.cue;
    const { face, age, exhale, lean, dip, flight, shed, recover } = f.reaction;
    const demo = f.demo >= 0 && f.demo < 670;
    const blowing = demo || !!f.sustaining || (f.puff >= 0 && f.puff < 590 && !face);
    const happy = face === 'happy';
    const missed = face === 'miss';
    const pose = missed ? 3 : happy ? 2 : blowing ? 1 : 0;
    const sway = f.reduced ? 0 : Math.sin(t * 2) * 1.2;
    const pulse = f.reduced ? 0 : (1 - ease(f.beat / .56)) * (1 - ease((gather - .1) / .4) * presenting);
    const nod = f.reduced ? 0 : Math.round(sway + 6 * pulse - 7 * presenting + 4 * dip - 3 * lean);
    const kick = f.reduced ? 0 : Math.round((demo ? 3 : 0) + presenting * 12 + lean * 4);
    const drawing = prop?.state === 'hold' && !f.reduced ? 'blow'
      : prop?.state === 'success' ? 'laugh'
      : !f.reduced && prop && (prop.state === 'drop' || prop.state === 'miss') && prop.age > 340 ? 'sneeze'
      : hillMove(f.turnIndex, f.demo, blowing, gather > 0, f.reaction, f.reduced, t);
    const cell = drawing === 'original' ? null : hillDrawings[drawing];
    const scale = .64;
    const handX = 296 + kick;
    const handY = cell ? 295 + nod - (cell[3] - cell[5]) * scale : 227 + nod;
    const demoBreeze = f.demo < 0 ? 0 : Math.sin(Math.PI * clamp(f.demo / 680));
    const push = Math.max(f.breath, lean, 1 - ease(f.puff / 950));
    const bend = f.reduced ? 0 : 16 * demoBreeze + 33 * push;
    const x = (f.trial ? 341 : 351) + sway * 2 + bend + 38 * presenting;
    const y = 158 + nod + 1.8 * sway - 11 * presenting + 12 * dip + 4 * pulse - .16 * bend;
    const r = 36 + 10 * presenting + 7 * flash + 2 * pulse;
    c.fillStyle = '#200f2666';
    c.beginPath();
    c.ellipse(187, 292, 110, 9, 0, 0, tau);
    c.fill();
    // The stem is behind the paw, with a separate bend driven by the microphone.
    for (const [width, color] of [[5, '#41241c'], [3, '#8d8e32'], [1, '#e7bb57']] as const) {
      c.lineWidth = width;
      c.strokeStyle = color;
      c.beginPath();
      c.moveTo(handX - 28, 292);
      c.quadraticCurveTo(handX - 14, 254, handX, handY);
      c.quadraticCurveTo(handX + 20, handY - 42, x, y);
      c.stroke();
    }
    if (prop) pinwheel(c, prop, t, f.reduced);
    if (cell) {
      const [left, top, right, ground, gripX] = cell;
      const w = right - left, h = ground + 6 - top;
      c.drawImage(this.moves, left, top, w, h, handX - (gripX - left) * scale,
        295 + nod - (ground - top) * scale, w * scale, h * scale);
    } else {
      c.drawImage(this.cat, (pose % 2) * 724 + 112, pose >= 2 ? 556 : 19, 482, 477,
        86 + kick, 68 + nod, 236, 232 - nod);
    }
    // Close the eyes straight away, then relax the puffed mouth into a smile.
    // Use the mouth from the blowing tile, registered below the smiling nose.
    if (!cell && f.reaction.puffing && !f.reduced) {
      if (this.skin === 'milk') {
        // Include the whole muzzle so the ends of milk's wider smile disappear.
        const sy = (232 - nod) / 477;
        c.drawImage(this.cat, 1090, 236, 91, 45,
          86 + kick + 254 * 236 / 482, 68 + nod + 217 * sy, 91 * 236 / 482, 45 * sy);
      } else {
        c.drawImage(this.cat, 1096, 247, 73, 34,
          211 + kick, 68 + nod + Math.round(227 * (232 - nod) / 477), 36, 17);
      }
    }
    const demoShed = .4 * ease(f.demo / 310) * (1 - ease((f.demo - 470) / 350));
    const stream = prop?.state === 'hold' ? .45 * prop.progress
      : prop?.state === 'success' ? .45 * (1 - ease(prop.age / 390)) : 0;
    drawFlower(c, x, y, r, Math.max(shed, demoShed, stream), presenting);
    flowerLight(c, x, y, r, f.cue, f.reduced);
    if (!f.reduced && prop?.state !== 'success' && (blowing || exhale > 0)) {
      c.globalAlpha = blowing ? 1 : exhale;
      for (let i = -1; i <= 1; i++) {
        c.strokeStyle = '#fff2c6d9';
        c.lineWidth = 1.8;
        c.beginPath();
        const lips = drawing === 'blow';
        c.moveTo((lips ? 258 : 240) + kick + (blowing ? 0 : 25 * (1 - exhale)), (lips ? 206 : 187) + nod + i * 3);
        c.quadraticCurveTo(276, 192 + i * 5, x - r - 9, y + 8 + i * 8);
        c.stroke();
      }
      c.globalAlpha = 1;
    }
    if (!f.reduced) {
      if (Number.isFinite(flight)) this.seeds(flight, f.stars, f.held, f.trial);
      if (f.demo >= 0 && f.demo < 1650) this.seeds(f.demo);
    }
    if (prop?.state === 'hold' && !f.reduced) {
      for (let i = 0; i < 9; i++) {
        const u = prop.progress * 1.95 - i * .19;
        if (u < 0 || u > 1) continue;
        seed(c, x + r * .63 + (541 - x - r * .63) * u, y + (176 - y) * u
          - (30 + 17 * Math.sin(i * 9)) * Math.sin(Math.PI * u), u * 1.7, .85 - .5 * u);
      }
    }
    // Paired seed heads foreshadow two distinct short puffs.
    const pair = f.signals?.taps.find(note => note.run === 2);
    if (pair) {
      for (const sign of [-1, 1]) {
        const spread = f.reduced ? 18 : 18 + 42 * (1 - pair.approach);
        const sx = x + sign * spread, sy = y - r - 14 - (f.reduced ? 0 : 24 * (1 - pair.approach));
        glow(c, sx, sy, 21, '#ffad36c0');
        seed(c, sx, sy, sign * .43, 1.13);
      }
    }
    playerWind(c, x, y, r, f);
    if (missed) {
      const progress = f.reduced ? 1 : ease(age / 630);
      const lift = f.reduced ? 0 : recover;
      c.globalAlpha = 1 - lift;
      seed(c, 337 - 116 * progress + 23 * lift,
        142 + 25 * progress + nod - 32 * Math.sin(progress * Math.PI) - 17 * lift, .1 + lift, .84);
      c.globalAlpha = 1;
    }
    c.restore();
  }

  private seeds(age: number, stars?: number, held = 0, trial = false) {
    const c = this.ctx, player = stars !== undefined;
    for (let i = 0; i < 7; i++) {
      const elapsed = age - (player ? SEED_INTERVAL_MS : 44) * i;
      const landing = i === 0 && stars ? skyCat[stars - 1] : undefined;
      const duration = landing ? STAR_ARRIVAL_MS : player ? seedDuration(i) : 1200 + 30 * i;
      if (elapsed < 0 || elapsed >= duration) continue;
      const u = elapsed / duration;
      const [tx, ty] = landing ?? (trial ? [338 + i * 13, 37 + i * 11 % 52] : [
        player ? 478 + i * 18 + clamp(held / 800) * 62 : 527 + i * 21, 39 + (i * 43 % 108),
      ]);
      const startX = player && !trial ? 418 : 369;
      const px = startX + (tx - startX) * (1 - (1 - u) ** 1.6);
      const startY = player && !trial ? 136 : 160;
      const py = startY + (ty - startY) * u - Math.sin(u * Math.PI) * (25 - Math.sin(i * 6.8 + u * 7) * 8);
      c.globalAlpha = ease((1 - u) / (landing ? .09 : .26));
      seed(c, px, py, .55 + .45 * Math.sin(6 * u + i), 1.1 - .35 * u);
    }
    c.globalAlpha = 1;
  }
}

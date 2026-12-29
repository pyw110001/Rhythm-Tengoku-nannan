import { ellipse, halo, paw, star } from './stage-ink.ts';
import { CatArt, catUrl, decodeArt, fitScene } from './cat-art.ts';
import type { Cat } from './settings.ts';
import { prints, yarnBall } from './studio-yarn.ts';
import { breaker, reflections, whitewater } from './surf-break.ts';
import { ramp, landingSnow } from './snow-jump.ts';
import { sportMotion, skiRide, surfRide, type SportFrame, type SportMotion } from './sports-motion.ts';
import { sportsMove, spriteBox, type CatMove } from './sports-moves.ts';
import { SPORTS, type Sport } from './sports-rhythm.ts';
import type { SportsWorld } from './worlds/renderer.ts';

// Reuse one GL context when changing sports. Composite the world and the
// transparent sprite layers in the same frame, including during captures.
let worldCanvas: HTMLCanvasElement;

const TAU = 2 * Math.PI;
const { sin, cos, floor, abs } = Math;
const fract = (n: number) => n - floor(n);
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const gold = '#ffcd52';
const mint = '#6affdc';
const pink = '#ff8fc6';
const ivory = '#fffbd7';
type Context = CanvasRenderingContext2D;

async function art(name: string) {
  const img = new Image();
  img.src = `${import.meta.env.BASE_URL}art/${name}.webp`;
  await img.decode();
  return img;
}

function burst(c: Context, m: SportMotion, x: number, y: number, color: string) {
  if (!m.hit || m.age > 650) return;
  const t = m.age / 650;
  halo(c, x, y, 86, ivory, .6 * (1 - t));
  if (!m.motion) return;
  for (let i = 0; i < 17; i++) {
    const a = Math.PI * (.07 + .86 * i / 16);
    const travel = 1 - (1 - t) ** 2;
    const dx = cos(a) * (55 + i % 4 * 37) * travel;
    const dy = -sin(a) * (92 + i % 5 * 33) * travel + 92 * t * t;
    star(c, x + dx, y + dy, (1 - t) * (7 + i % 3 * 4), [ivory, color, gold][i % 3]);
  }
}

// Crop bounds on the transparent 3 × 2 supporting-character atlas.
const friends = {
  rabbit: [100, 90, 351, 324], chick: [615, 135, 290, 252], yarn: [1093, 150, 362, 245],
  penguin: [82, 611, 390, 325], gondola: [616, 570, 304, 359], dolphin: [1047, 618, 451, 327],
} as const;

// A fixed 960 × 540 logical camera. Only the active stage and the small supporting cast are loaded.
export class SportsStage {
  private readonly ctx: Context;
  private readonly sport: Sport;
  private backdrop!: HTMLImageElement;
  private cat!: HTMLImageElement;
  private moves!: HTMLImageElement;
  private finale!: HTMLImageElement;
  private buddies!: HTMLImageElement;
  private world?: SportsWorld;
  private disposed = false;
  private lastFrame?: SportFrame;
  private readonly costumes = new CatArt(
    cat => Promise.all([this.sport + '-cat', this.sport + '-moves', 'sports-finale']
      .map(name => decodeArt(catUrl(cat, name)))),
    (_, [cat, moves, finale]) => { this.cat = cat; this.moves = moves; this.finale = finale; },
  );

  constructor(canvas: HTMLCanvasElement, sport: Sport) {
    this.sport = sport;
    canvas.width = 1440;
    canvas.height = 810;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('无法创建场景画布');
    this.ctx = ctx;
    ctx.scale(1.5, 1.5);
  }

  async load() {
    try {
      [this.backdrop, this.buddies] = await Promise.all([
        art(this.sport + '-bg'), art('buddies'), this.costumes.load(), this.loadBackground(),
      ]);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  async prepareCat(cat: Cat) {
    const apply = await this.costumes.prepare(cat);
    return () => {
      if (this.disposed) return;
      apply();
      if (this.lastFrame) this.draw(this.lastFrame);
    };
  }

  private async loadBackground() {
    try {
      const { SportsWorld } = await import('./worlds/renderer.ts');
      if (this.disposed) return;
      if (!worldCanvas) {
        worldCanvas = document.createElement('canvas');
        worldCanvas.width = 1280;
        worldCanvas.height = 720;
      }
      const world = await SportsWorld.load(worldCanvas, this.sport);
      if (this.disposed) world.dispose();
      else this.world = world;
    } catch (error) {
      console.warn('三维场景加载失败，已切换到原画', error);
    }
  }

  dispose() {
    this.disposed = true;
    this.world?.dispose();
    this.world = undefined;
  }

  draw(frame: SportFrame) {
    this.lastFrame = frame;
    const c = this.ctx;
    fitScene(c, this.costumes.skin, 960, 1440);
    const m = sportMotion(this.sport, frame);
    const hit = m.hit ? clamp(1 - m.age / 620) ** 2 : 0;
    const travel = frame.reduced ? 0 : m.menu ? .48 : .20;
    const live = this.world?.render({
      time: m.time, beat: frame.reduced ? 0 : m.beat,
      pulse: frame.reduced ? 0 : m.pulse, hit: frame.reduced ? 0 : hit,
      progress: m.menu ? 0 : clamp(frame.ms / SPORTS[this.sport].durationMs), reduced: frame.reduced,
    }, {
      x: travel * sin(m.time * .48),
      y: travel * (.52 * sin(m.time * .7) + hit * .26),
      zoom: 1 + travel * .022,
    });
    const layer = live ? 'three' : 'illustration';
    if (c.canvas.dataset.world !== layer) c.canvas.dataset.world = layer;
    c.drawImage(live ? worldCanvas : this.backdrop, 0, 0, 960, 540);
    const move = sportsMove(this.sport, m);
    if (this.sport === 'aerobics') this.studio(m, move);
    else if (this.sport === 'ski') this.slope(m, move);
    else this.ocean(m, move);
  }

  private friend(which: keyof typeof friends, x: number, bottom: number, width: number, angle = 0) {
    const c = this.ctx;
    const [sx, sy, sw, sh] = friends[which];
    const height = width * sh / sw;
    c.save();
    c.translate(x, bottom - height / 2);
    c.rotate(angle);
    c.drawImage(this.buddies, sx, sy, sw, sh, -width / 2, -height / 2, width, height);
    c.restore();
  }

  private mallow(pose: number, move: CatMove, x: number, y: number, width: number, angle = 0) {
    const c = this.ctx;
    const box = spriteBox(this.sport, move.drawing, width, pose);
    const sheet = box.sheet === 'cat' ? this.cat : box.sheet === 'finale' ? this.finale : this.moves;
    c.save();
    // Preserve Mallow's hard pixels and Milk's fine fur during board rotations.
    c.imageSmoothingEnabled = this.costumes.skin === 'milk';
    c.translate(x + move.dx, y + move.dy);
    c.rotate(angle + move.angle);
    c.drawImage(sheet, box.left, box.top, box.w, box.h, box.x, box.y, box.width, box.height);
    c.restore();
  }

  private studio(m: SportMotion, move: CatMove) {
    const c = this.ctx;
    const { time, beat, motion, pose, hit, age } = m;
    const pulse = m.pulse * motion;
    const step = floor(beat) % 4;
    // A turning mirror ball sweeps small, scattered reflections across the room.
    halo(c, 488, 42, 91, '#fffbd5', .25 + pulse * .44);
    for (let i = 0; i < 28; i++) {
      const angle = i * 2.4 + time * .34;
      const r = 78 + 435 * fract(i * .321);
      const x = 488 + r * cos(angle), y = 30 + r * sin(angle);
      if (y < 0) continue;
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      c.fillStyle = i % 2 ? '#fff8c461' : '#ffbfe054';
      c.fillRect(-6, -3, 10 + 6 * pulse, 6);
      c.restore();
    }
    for (let i = 0; i < 20; i++) {
      const t = fract(time * .13 + i * .713);
      const x = 960 * fract(.382 * i) + sin(t * 10 + i) * 25;
      c.fillStyle = [gold, mint, pink, ivory][i % 4];
      c.fillRect(x, t * 396, 3 + 6 * abs(cos(t * 15)), 5);
    }
    // First two downstrokes belong to the rabbit and chick. They land on the recording attacks.
    const rabbit = m.playing ? clamp(1 - fract(beat / 4) * 4) : 0;
    const chick = m.playing ? clamp(1 - fract((beat - 1) / 4) * 4) : 0;
    const bounce = (i: number) => {
      const lead = fract((i - beat) / 4) * 4;
      return motion * (m.playing ? 64 * sin(Math.PI * clamp(lead / .86)) : 14 * abs(sin(time * 2.7 + i)));
    };
    const hopA = bounce(0), hopB = bounce(1);
    this.tile(161, 365, 102, mint, rabbit ** 2);
    this.tile(739, 368, 102, mint, chick ** 2);
    ellipse(c, 161, 361, 48 - hopA * .3, 8, '#67274552');
    ellipse(c, 739, 364, 41 - hopB * .3, 7, '#67274552');
    this.friend('rabbit', 161, 363 - hopA, 119, -.002 * hopA);
    this.friend('chick', 739, 368 - hopB, 90, .14 * chick);
    for (let i = 0; i < 3; i++) {
      this.tile(806 + i * 46, 351 - 8 * i, 52 - i * 5, [gold, pink, mint][i],
        (i === step ? .63 * pulse : .06));
    }
    for (let i = 0; i < 4; i++) {
      const t = fract(time * .5 + i / 4);
      const x = 50 + i * 40 + 16 * sin(6 * t + i);
      c.save();
      c.globalAlpha = Math.min(1, sin(t * Math.PI) * 2);
      c.font = 'bold 26px system-ui';
      c.fillStyle = i % 2 ? gold : ivory;
      c.fillText(i % 2 ? '♫' : '♪', x, 405 - 93 * t);
      c.restore();
    }
    const center = m.menu ? 363 : 432;
    ellipse(c, center, 429, 185 - move.air * 34, 24 - move.air * 6, '#2b676843');
    const near = m.sequence % 2 === 0;
    const impact = hit && age < 500 ? (1 - age / 500) ** 2 : 0;
    const light = (i: number) => {
      if (m.signals && m.signals.taps[0]?.index !== m.index) return impact;
      if (i === (m.index + m.firstNote) % 2) return m.ready * .74 + m.accent * .26;
      return (m.menu ? .43 : 0) + (i === m.sequence % 2 ? impact : 0);
    };
    this.tile(590, 438, 112, pink, light(1));
    this.tile(526, 464, 120, gold, light(0));
    const push = motion * (hit ? sin(clamp(age / 240) * Math.PI) : 0);
    this.mallow(pose, move, center + push * (near ? -4 : 5), 489 + push * 5, 442, .008 * sin(time * 3));
    const roll = sin(time * 2) * 5 + impact * 33 * motion;
    if (m.prop) yarnBall(c, this.buddies, m.prop, motion);
    else if (!m.signals) this.friend('yarn', 708 + roll, 446 - push * 17, 94, -roll / 110);
    if (m.signals) prints(c, m.signals.taps, m.firstNote, motion);
    else if (m.index >= 0 && m.ready > 0) {
      const front = (m.index + m.firstNote) % 2 === 0;
      const x = front ? 526 : 590, y = front ? 462 : 435;
      const gap = 62 + 84 * (1 - m.ready);
      for (const sign of [-1, 1]) {
        star(c, x + gap * sign, y - 9, 5 + 11 * m.ready, front ? gold : pink);
      }
    }
    burst(c, m, near ? 526 : 590, near ? 455 : 428, pink);
  }

  private tile(x: number, y: number, width: number, color: string, light: number) {
    const c = this.ctx;
    const strength = clamp(light);
    const w = width * (.91 + .09 * strength);
    halo(c, x, y, w * .8, color, .74 * strength);
    c.save();
    c.translate(x, y);
    c.scale(1, .33);
    c.globalAlpha = .48 + .52 * strength;
    c.fillStyle = color;
    c.fillRect(-w / 2, -w / 2, w, w);
    c.lineWidth = 4;
    c.strokeStyle = ivory;
    c.strokeRect(4 - w / 2, 4 - w / 2, w - 8, w - 8);
    paw(c, 0, 0, w * .33, ivory);
    c.restore();
    halo(c, x, y - 7, w * .62, '#fffee3', strength);
  }

  private slope(m: SportMotion, move: CatMove) {
    const c = this.ctx;
    const { time, ms, pose, motion } = m;
    const speed = time * 160;
    // Light travelling down the aurora and cables. The cars follow the painted wire.
    for (let i = 0; i < 9; i++) {
      const x = 270 + 64 * i + 16 * sin(time + i);
      halo(c, x, 15 + 22 * sin(i * .4 + time * .6), 61, '#84ffed', .13 + .12 * sin(time * 2 - i));
    }
    for (let i = 0; i < 2; i++) {
      const p = fract(time * .061 + i * .5 + .19);
      const x = 613 + 315 * p;
      const w = 29 + 37 * p;
      this.friend('gondola', x, 119 - 148 * p + w * 1.10, w, .036 * sin(time + i));
    }
    for (let i = 0; !this.world && i < 7; i++) {
      const p = fract(time * .35 + i / 7);
      ellipse(c, 858 + 34 * p, 78 - p * 74, 3 + 6 * p, 4 + 8 * p, '#ffebe42a');
    }
    const sled = sin(time * .96);
    const px = 733 + 77 * sled, py = 283 + 12 * sin(time * 1.92);
    ellipse(c, px, py - 2, 43, 7, '#514b9f5c');
    this.friend('penguin', px, py, 78, .13 * sled);
    for (let i = 0; i < 56; i++) {
      const p = fract(i * .61803);
      const t = fract(i * .258 - speed / 920 * (1 + p));
      const x = t * 1040 - 60, y = 314 + p * 214 + 15 * t;
      c.fillStyle = i % 3 === 0 ? '#9c88e943' : '#fff9ffab';
      c.fillRect(x, y, 4 + p * p * 38, 1 + 2 * p);
    }

    const { x: trackX, y, turn, bank, angle, width } = skiRide(m, move.air);
    const x = trackX - (m.menu ? 49 : 0);
    c.save();
    c.translate(x + 38, y - 60);
    c.rotate(.18 + bank);
    ellipse(c, 0, 0, 237 - move.air * 51, 33 - move.air * 10, '#4d439b2b');
    ellipse(c, -20, 22, 176, 15, '#58539128');
    c.restore();
    this.spray(m, 177, y - 109, (1 + turn * 1.1) * (1 - move.air), false);
    if (m.prop) ramp(c, m.prop, motion);
    if (m.menu) {
      this.flag(654, 473, 1, 0, .14, time);
    } else {
      // A gate arrives at the ski tip on its target attack, then slips behind the cat.
      m.targets.forEach((target, i) => {
        if (target < m.fromMs) return;
        const d = (target - ms) / SPORTS.ski.beatMs;
        if (d < -.35 || d > 1.87) return;
        const order = m.signals ? m.signals.taps.findIndex(t => t.index === i) : 0;
        if (order < 0) return;
        // With travel disabled, stagger the flags so consecutive gates never
        // draw directly on top of one another.
        if (!motion && m.signals) {
          const shine = clamp(1 - abs(d) * 2.85);
          this.flag(655 + 92 * order, 473 - 61 * order, .82 - .135 * order, i + m.firstNote, shine, time);
          return;
        }
        const a = Math.max(0, d);
        const gateX = d < 0 ? 655 + 701 * d : 655 + a * 220;
        const gateY = d < 0 ? 473 - d * 83 : 473 - a * 70;
        const scale = motion ? 1 - a * .36 : .82;
        const shine = clamp(1 - abs(d) * 2.85);
        if (motion || d >= -.24 && d <= 1) {
          c.save();
          c.globalAlpha = clamp(1 + d / .35);
          this.flag(motion ? gateX : 655, motion ? gateY : 473, scale, i + m.firstNote, shine, time);
          c.restore();
        }
      });
    }
    this.mallow(pose, move, x, y, width, angle);
    if (m.prop) landingSnow(c, m.prop, motion);
    this.spray(m, 180, y - 86, (.67 + 1.23 * turn) * (1 - move.air), false);
    if (turn > 0) this.spray(m, 507, y - 30, turn * (1 - move.air), false);
    burst(c, m, 635, 431, mint);

    for (let i = 0; i < 108; i++) {
      const z = fract(i * .613);
      const x = fract(i * .31 - time * (.022 + .091 * z)) * 960;
      const y = fract(i * .709 + time * (.04 + .16 * z)) * 540;
      c.fillStyle = z < .5 ? '#ffffff91' : '#fffaf9d9';
      if (i % 12 === 0) star(c, x, y, 3 + z * 4);
      else c.fillRect(x, y, 1 + 3 * z, 1 + 3 * z);
    }
  }

  private flag(x: number, y: number, scale: number, i: number, shine: number, t: number) {
    const c = this.ctx;
    const red = i % 2 === 0;
    const color = red ? '#dc3f48' : '#307bda';
    const border = red ? '#80233a' : '#253777';
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    ellipse(c, 0, 4, 41, 8, '#544ca448');
    c.rotate(.28);
    c.fillStyle = border;
    c.fillRect(-8, -203, 16, 204);
    c.fillStyle = color;
    c.fillRect(-5, -200, 10, 199);
    c.fillStyle = '#fff0bf';
    for (let j = 0; j < 7; j++) c.fillRect(-5, -200 + j * 29, 10, 12);
    const wave = sin(t * 8 + i) * 6;
    c.beginPath();
    c.moveTo(5, -192);
    c.lineTo(130, -150 + wave);
    c.lineTo(5, -87);
    c.closePath();
    c.strokeStyle = border;
    c.lineWidth = 5;
    c.lineJoin = 'round';
    c.stroke();
    c.fillStyle = color;
    c.fill();
    halo(c, 48, -143, 76, gold, .9 * shine);
    paw(c, 48, -143, 24 + shine * 7, ivory);
    c.restore();
    halo(c, x, y - 6, 72, '#ffd448', shine);
    star(c, x, y - 10, 29 * shine, gold);
  }

  // Individual flecks travel on parabolic arcs, with travel and height increasing on a turn.
  private spray(m: SportMotion, x: number, y: number, power: number, water: boolean) {
    const c = this.ctx;
    if (power <= 0) return;
    for (let i = 0; i < 57; i++) {
      const t = fract(m.time * (1.2 + .012 * i) + .618 * i);
      const distance = (40 + 113 * fract(.382 * i)) * t;
      const height = 4 * t * (1 - t) * (5 + 63 * fract(.713 * i) ** 2);
      const size = (1 - t) * (2 + i % 7) * Math.min(1.6, power);
      c.fillStyle = i % 3 ? '#ffffffd9' : water ? '#9ff7fff0' : '#e4e5fff5';
      c.fillRect(x - distance * power, y + t * t * 45 - height * power, size * 1.4, size);
    }
  }

  private ocean(m: SportMotion, move: CatMove) {
    const c = this.ctx;
    const { time } = m;
    const ride = surfRide(m);
    const { y, water, width, angle, jump, landing } = ride;
    const x = ride.x - (m.menu ? 85 : 0);
    halo(c, 804, 43, 86, '#ffe290', .43 + .13 * sin(2.6 * time));
    for (let i = 0; i < 48; i++) {
      const p = fract(i * .316 - time * .032);
      const h = fract(i * .773);
      const glow = sin(time * 2.7 + i * 1.62) ** 6;
      star(c, p * 828 + 130, 227 + h * 187, (3 + 5 * h) * glow, i % 4 ? '#ccffff' : ivory);
    }
    // The dolphin rises ahead of the board, then dives back into the swell.
    const leap = m.prop?.state === 'success' && m.motion ? clamp(m.prop.age / 770)
      : m.playing && m.motion ? fract((m.beat + .15) / 4) : fract(time * .25 + .32);
    const arc = sin(Math.PI * leap);
    const dolphinX = 964 - 197 * leap;
    const dolphinY = 401 - (m.menu ? 84 : 129) * arc;
    c.save();
    c.beginPath();
    c.rect(0, 0, 960, 340);
    c.clip();
    this.friend('dolphin', dolphinX, dolphinY, 121, .67 - 1.61 * leap);
    c.restore();
    if (dolphinY > 306 && dolphinY < 387) this.spray(m, dolphinX + 35, 335, .62, true);
    for (let i = 0; i < 16; i++) {
      const t = fract(time * .32 + .617 * i);
      const bx = 107 + i * 21 + t * 34, by = 490 - 291 * t;
      c.strokeStyle = '#e3ffff99';
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(bx, by, 2 + i % 7, 0, TAU);
      c.stroke();
      c.fillStyle = '#f5ffff';
      c.fillRect(bx - 3, by - 4, 3, 3);
    }

    if (m.prop) breaker(c, m.prop, m.motion);
    const noseX = x + width * (.445 + .27 * angle), noseY = y + width * (-.248 + .445 * angle);
    // Draw the moving lip of the wave below the board, then the white spray above it.
    const wakeY = (dx: number) => water - 49 - 74 * ((dx + 217) / 545) ** 2
      + 4 * sin(dx * .052 - time * 4) + 6 * sin(dx * .015 + time * 2);
    c.beginPath();
    for (let dx = -280; dx <= 400; dx += 8) c.lineTo(x + dx, wakeY(dx));
    for (let dx = 400; dx >= -280; dx -= 8) {
      c.lineTo(x + dx, wakeY(dx) + 24 * sin(Math.PI * (dx + 280) / 680));
    }
    c.closePath();
    const swell = c.createLinearGradient(x - 280, 0, x + 400, 0);
    swell.addColorStop(0, '#73ffee00');
    swell.addColorStop(.32, '#03c9e5b0');
    swell.addColorStop(.7, '#71fffe90');
    swell.addColorStop(1, '#71ffff00');
    c.fillStyle = swell;
    c.fill();
    this.spray(m, x - 184, water - 71, 1.15 + jump, true);
    this.mallow(m.pose, move, x, y, width, angle);
    for (let i = 0; i < 215; i++) {
      const f = fract(i * .618 - time * (.45 + .08 * sin(i)));
      const dx = f * 593 - 251;
      const height = 16 * sin(Math.PI * f) + 21 * landing;
      const size = (1 - f) * (3 + i % 5) + 1.8;
      c.fillStyle = i % 5 ? '#faffffdf' : '#98f9ffdf';
      c.fillRect(x + dx, wakeY(dx) + height * sin(i * 43 + time * 6), size * 1.6, size);
    }
    if (landing > 0) this.spray(m, noseX, water - 119, landing * 1.62, true);
    if (m.prop) whitewater(c, m.prop, m.motion);
    if (m.signals) {
      reflections(c, m.signals.taps, noseX, noseY, m.motion);
    } else if (!m.playing || m.ready > 0) {
      // Sun glints close in on the hibiscus as the crest reaches the third beat.
      for (let i = 0; i < 4; i++) {
        const p = m.playing ? 1 - m.ready : .32 + .04 * sin(3 * time + i);
        const sx = noseX + (i * 59 + 20) * p - 17, sy = noseY - 6 - (i * 52 + 30) * p;
        const size = 8 + 4 * i + 4 * m.accent;
        halo(c, sx, sy, size * 2, gold, .85);
        star(c, sx, sy, size, gold);
        star(c, sx, sy, size * .7, ivory);
      }
    }
    burst(c, m, noseX, noseY, mint);
  }
}

import type { Prop } from './scene-signals.ts';
import { unit, smooth } from './scene-signals.ts';
import { fallMs } from './sports-moves.ts';
import { ellipse, halo, line, paw, shape, star } from './stage-ink.ts';

type Ink = CanvasRenderingContext2D;
const violet = '#443568';
const gold = '#ffd364';
const frost = '#f8fbff';
const { sin, cos, PI } = Math;

// Two exposed faces make the jump read as a curved snow ramp, even before
// the cat gets close. Paint it on the far side of the foreground skis.
function kicker(c: Ink, glint: number) {
  c.lineJoin = 'round';
  c.lineCap = 'round';
  ellipse(c, 149, 7, 178, 16, '#59438450');
  shape(c, new Path2D('M225 -132 L262 -156 L262 -23 L225 6 Z'), '#853c54', violet, 7);
  shape(c, new Path2D('M8 -3 Q134 -15 220 -136 L228 -136 L228 6 L9 6Z'), '#cb5454', violet, 7);
  shape(c, new Path2D('M102 -16 Q164 -41 215 -103 L215 -14Z'), '#79304e', '#ffb266', 6);
  for (let i = 0; i < 3; i++) {
    const x = 157 + 22 * i;
    c.fillStyle = '#ae5360';
    c.fillRect(x, -40 - 16 * i, 6, 25 + 16 * i);
    ellipse(c, x, -4, 3, 3, '#ffe5ae');
  }
  for (let i = 0; i < 2; i++) {
    c.save();
    c.translate(245, -45 - i * 49);
    c.rotate(-.63);
    c.fillStyle = '#ffac71';
    c.fillRect(-17, -5, 32, 7);
    c.restore();
  }

  // A cool shaded underside, scallops of snow and small icicles.
  shape(c, new Path2D('M-5 -5 Q128 -19 224 -148 L270 -168 L270 -137 L227 -113 Q134 7 -5 4 Z'),
    '#9b9eeb', violet, 6);
  shape(c, new Path2D('M16 -5 Q132 -18 226 -137 L269 -157 L268 -145 L225 -121 Q126 -4 16 1 Z'), '#c2e5ff');
  for (let i = 0; i < 5; i++) {
    const t = .38 + i * .133;
    const x = 236 * t, y = -113 * t * t;
    c.save();
    c.translate(x, y - 4);
    shape(c, new Path2D('M-8 -1 L-2 13 L2 13 L7 -7 Z'), '#bbe9ff', '#6566aa', 3);
    c.fillStyle = frost;
    c.fillRect(-3, -3, 4, 10);
    c.restore();
  }
  shape(c, new Path2D('M-11 -5 L27 -35 Q150 -53 214 -164 L264 -172 L273 -164 L231 -134 Q125 -4 -11 -5 Z'),
    '#e3ecff', '#544481', 5);
  shape(c, new Path2D('M-11 -5 L27 -35 Q150 -53 214 -164 L255 -167 Q169 -34 23 -7 Z'), frost);
  const edge = new Path2D('M4 -7 Q128 -10 225 -137 L267 -164');
  line(c, edge, '#86cffe', 9);
  line(c, edge, '#edffff', 4);
  // Amber inlays follow the curvature of the two ski tracks.
  line(c, new Path2D('M30 -21 Q146 -44 230 -157'), '#ffc452', 5);
  line(c, new Path2D('M36 -27 Q140 -53 214 -153'), '#ff8568', 4);
  for (let i = 0; i < 3; i++) {
    const x = 84 + i * 48, y = -20 - x * x * .0024;
    line(c, new Path2D('M' + (x - 2) + ' ' + (y - 7) + 'l16 -1 -9 13'), '#ad6282', 5);
  }
  ellipse(c, 187, -46, 29, 29, violet);
  ellipse(c, 187, -46, 25, 25, '#ffc466');
  ellipse(c, 187, -46, 21, 21, '#e24b51');
  paw(c, 187, -45, 16, '#fff5ce');
  // Tiny cap of snow with a point of reflected sunlight.
  for (let i = 0; i < 6; i++) ellipse(c, 216 + i * 9, -162 - i * 1.3, 8, 6 + i % 3, frost);
  halo(c, 230, -169, 48 + glint * 17, gold, .57 + glint * .37);
  star(c, 230, -170, 16 + glint * 6, gold);
  star(c, 230, -170, 10 + glint * 5);
}

export function ramp(c: Ink, p: Prop, motion: number) {
  if (p.state === 'success') return;
  const arriving = p.state === 'approach';
  const enter = arriving ? p.approach : 1;
  const slide = arriving ? 0 : unit(p.elapsed / 580);
  if (slide >= 1 || !motion && !arriving) return;
  const depth = motion ? 1 - enter : .13;
  const s = 1 - .48 * depth;
  const x = 583 + 350 * depth - 925 * slide;
  const y = 474 - 133 * depth + 11 * slide;
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.globalAlpha = smooth(enter * 6) * (1 - smooth((slide - .65) / .35));
  const touch = arriving ? unit(1 - p.due / 200) : 1 - slide;
  kicker(c, touch);
  halo(c, 34, -14, 99, '#ffcc46', touch);
  star(c, 28, -18, 32 * touch, gold);
  star(c, 28, -18, 20 * touch);
  c.restore();
}

export function landingSnow(c: Ink, p: Prop, motion: number) {
  if (p.state === 'approach') return;
  const lift = p.state === 'hold';
  const win = p.state === 'success';
  const age = p.age - fallMs(p);
  if (age < 0) return;
  const t = motion ? unit(age / (lift ? 460 : win ? 540 : 680)) : .24;
  if (t >= 1) return;
  const f = 1 - t, travel = 1 - f ** 2;
  const x = lift ? 446 - 445 * t : win ? 366 : 478;
  c.save();
  if (!lift && !win) {
    // Two snow clouds kick up around the cat, leaving the eyes visible.
    c.globalAlpha = (1 - smooth((t - .58) * 2.4)) * smooth(t * 10);
    for (let i = 0; i < 14; i++) {
      const h = 54 + 18 * sin(i * 5);
      const y = 458 + sin(i) * 17 - 21 * Math.sin(t * PI);
      const dx = x + (i - 6) * 31 - 36 * t;
      ellipse(c, dx, y, h * .85, h * .63, '#9299df');
      ellipse(c, dx, y - 6, h * .85, h * .63, '#d8eaff');
      ellipse(c, dx - 3, y - 16, h * .83, h * .50, '#fffaff');
    }
  }
  c.globalAlpha = unit(f * 2.5);
  for (let i = 0; i < (lift || win ? 35 : 60); i++) {
    const a = PI * (.073 + .854 * (i * .382 % 1));
    const dx = cos(a) * (125 + i % 6 * 54) * travel;
    const rise = lift || win ? 115 + i % 5 * 31 : 174 + i % 7 * 41;
    const y = 458 - sin(a) * rise * 4 * t * f + t * t * 63;
    if (!win && !lift && y < 382 && x + dx > 303 && x + dx < 583) continue;
    const r = (2 + i % 8) * (win || lift ? .87 : 1.6) * (.52 + f);
    if (win && i % 3 === 0) star(c, x + dx, y, r * 1.5, gold);
    else {
      ellipse(c, x + dx, y + r * .22, r, r, '#acaee5');
      ellipse(c, x + dx, y, r, r, frost);
    }
  }
  if (!lift && !win) {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + t * 5;
      star(c, 454 + cos(a) * 83, 161 + sin(a) * 23, 13 + 5 * sin(a), gold);
    }
  }
  c.restore();
}

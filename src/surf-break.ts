import { smooth, unit, type Arrival, type Prop } from './scene-signals.ts';
import { ellipse, halo, line, shape, star } from './stage-ink.ts';

type Ink = CanvasRenderingContext2D;
const { sin, cos, PI } = Math;
const fract = (x: number) => x - Math.floor(x);
const white = '#faffff';
const sun = '#ffce52';
const aqua = '#99fff6';

// Each separate reflection reaches the hibiscus on one tap. Show the next
// reflections as a little train on the face of the swell.
export function reflections(c: Ink, taps: Arrival[], x: number, y: number, motion: number) {
  for (let i = taps.length - 1; i >= 0; i--) {
    const t = taps[i];
    const dist = motion ? 1 - t.approach : i * .26 + .10;
    const sx = x - 12 + 298 * dist, sy = y - 14 - 188 * dist;
    const flash = unit(1 - t.due / 190);
    const size = 16 + t.approach * 7 + flash * 7;
    c.save();
    c.globalAlpha = .41 + .59 * smooth(t.approach * 3);
    halo(c, sx, sy, size * 2.3, sun, .98);
    star(c, sx, sy, size + 3, '#fa882b');
    star(c, sx, sy, size, sun);
    star(c, sx, sy, size * .70);
    if (flash > .4) star(c, sx + 21, sy - 22, 11 * flash);
    c.restore();
  }
}

function foam(c: Ink, x: number, y: number, r: number) {
  ellipse(c, x, y + .23 * r, r, r * .82, '#8ce3ff');
  ellipse(c, x, y, r, .85 * r, '#dbfaff');
  ellipse(c, x - .21 * r, y - .23 * r, r * .77, r * .53, white);
  c.fillStyle = white;
  c.fillRect(x - r * .49, y - .85 * r, r * .74, r * .64);
}

export function breaker(c: Ink, prop: Prop, motion: number) {
  const { state, progress, age } = prop;
  const approach = state === 'approach';
  const active = state === 'hold';
  const out = approach || active ? 0 : smooth(age / (state === 'success' ? 370 : 305));
  if (out >= 1) return;
  const t = motion * prop.elapsed / 1000;
  const grow = smooth(progress / .43);
  const bank = motion * Math.sin(PI * progress);
  const remaining = (1 - prop.approach) * motion;
  const win = state === 'success';
  const x = 673 + 298 * remaining + motion * (out * (win ? 223 : -184) - grow * 98);
  const y = 360 - bank * 15 - remaining * 69 + out * 70 * motion;
  const size = motion ? .98 - .54 * remaining + .29 * grow : .88;
  c.save();
  c.translate(x, y);
  c.scale(size, size * (1 - .74 * motion * out));
  c.globalAlpha = smooth(prop.approach * 5) * (1 - out);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  // The hollow stays open to the sky. Ribs flow up the back and curl over
  // the crest, continuing to travel even at the apex of the ride.
  const body = new Path2D('M-230 116 Q-179 109 -115 96 C37 72 219 -39 106 -161 C57 -210 -22 -175 -49 -118 C-53 -205 25 -273 122 -249 C323 -216 288 38 578 13 L579 175 Q179 90 -230 116 Z');
  c.save();
  c.clip(body);
  const g = c.createLinearGradient(145, -248, 250, 138);
  g.addColorStop(0, '#99ffef');
  g.addColorStop(.14, '#25dcd9');
  g.addColorStop(.4, '#008ebf');
  g.addColorStop(.71, '#0362a8');
  g.addColorStop(.93, '#00a9cc88');
  g.addColorStop(1, '#01cbdd00');
  c.fillStyle = g;
  c.fillRect(-230, -280, 820, 470);
  for (let i = 0; i < 13; i++) {
    const v = i / 12;
    const arc = new Path2D();
    arc.moveTo(-46, -132);
    arc.bezierCurveTo(-7, -232 - v * 98, 141 + 66 * v, -186 - v * 111, 140 + 94 * v, -84 - v * 55);
    arc.bezierCurveTo(165 + v * 184, 20, 119 + v * 235, 86, -107 + v * 480, 102 + v * 53);
    c.setLineDash([30 + 24 * sin(i), 18 + 6 * cos(i), 75, 6]);
    c.lineDashOffset = t * 244 + i * 131;
    line(c, arc, ['#38fffdbf', '#43cdc699', '#046fb68c', '#83faec99'][i % 4], 4 + 11 * fract(i * .76));
    c.setLineDash([]);
  }
  for (let i = 0; i < 80; i++) {
    const a = fract(i * .764 - t * .35);
    const r = 127 + fract(.315 * i) * 148;
    const dx = 49 + r * cos(1.8 - a * 4.4);
    const dy = -56 + .82 * r * sin(1.8 - a * 4.4);
    c.fillStyle = i % 4 ? '#aaffe877' : '#f5fffcbb';
    c.fillRect(dx, dy, 2 + (i % 3) * 3, 3 + (i % 5));
  }
  c.restore();
  const lip = new Path2D('M-108 96 C37 72 219 -39 106 -161 C57 -210 -22 -175 -49 -118');
  line(c, lip, '#1ff6ed', 16);
  line(c, lip, '#aeffe9', 9);
  line(c, lip, '#fffde0', 4);
  line(c, new Path2D('M-48 -133 C-45 -199 34 -271 119 -246 C266 -206 292 -8 431 0'), '#aefef8', 14);
  // Banks of broken foam on the outside of the curl.
  for (let i = 0; i < 47; i++) {
    const a = i / 46 * PI;
    const dx = 143 - 191 * cos(a);
    const dy = -125 - 168 * sin(a) + i * 3.05;
    const r = 7 + 10 * fract(i * .58) + 3 * sin(t * 11 + i);
    foam(c, dx, dy + 7 * sin(i * 1.82 + t * 2), r);
    const h = fract(i * .613 + t * .95);
    c.fillStyle = i % 2 ? white : '#c7fafa';
    c.fillRect(dx - h * 52, dy - 36 * sin(PI * h), 4, 5);
  }
  for (let i = 0; i < 17; i++) {
    const u = fract(i * .73 + t * 1.13);
    foam(c, -43 - u * (i % 4 + 1) * 15, -131 + 167 * u * u - 26 * sin(u * PI), 1 + 10 * (1 - u));
  }
  for (let i = 0; i < 42; i++) {
    const u = fract(i * .382 + t * .79);
    const dx = 99 - 289 * u;
    const dy = 111 - 112 * (1 - u) ** 2;
    c.fillStyle = i % 3 ? '#ebfffdd0' : '#86ffdf';
    c.fillRect(dx, dy + 16 * sin(i * 1.6 + t * 4), 3 + 8 * sin(PI * u), 4);
  }
  const bright = approach ? unit(1 - prop.due / 260) : 1 - smooth(progress * 3);
  halo(c, 1, -42, 91, '#fff8a8', bright);
  star(c, 0, -41, 27 * bright, aqua);
  for (let i = 0; i < 5; i++) {
    const a = .43 + i * .56;
    star(c, 43 + 132 * cos(a), -51 - 149 * sin(a), 5 + 9 * (.5 + .5 * cos(6 * t - i)), aqua);
  }
  c.restore();
}

// Spray crosses the board in front of the cat. A broken hold collapses
// into a wash, then clears to reveal the soaked drawing.
export function whitewater(c: Ink, prop: Prop, motion: number) {
  const { age, state } = prop;
  if (state === 'approach') return;
  const win = state === 'success', riding = state === 'hold';
  const t = motion ? (riding ? prop.progress : unit(age / 705)) : .42;
  c.save();
  if (riding) {
    const f = Math.sin(t * PI);
    for (let i = 0; i < 34; i++) {
      const u = fract(i * .64 + t * 2);
      const x = 769 - u * 213 + f * 4;
      const y = 246 + u * 145 + 47 * sin(i) * sin(PI * u);
      foam(c, x, y, (1 - u) * (4 + i % 8));
    }
  } else if (!win) {
    const height = 4 * unit(t * 1.7) * (1 - unit(t * 1.7));
    c.globalAlpha = unit(4 * (1 - t));
    for (let i = 0; i < 40; i++) {
      const u = i / 39;
      const x = 102 + u * 756 - t * 97;
      const y = 599 - 24 * sin(112 * u) - height * (152 + 126 * sin(PI * u));
      ellipse(c, x, y + 140, 52, 160, '#45dbeeba');
      foam(c, x, y, 25 + (i % 4) * 7);
    }
  }
  if (!riding) {
    c.globalAlpha = unit(3 * (1 - t));
    for (let i = 0; i < 49; i++) {
      const side = i % 2 ? 1 : -1;
      const u = fract(i * .618);
      const x = 449 + side * (107 + 378 * u) * (1 - (1 - t) ** 3);
      const y = 413 + t * 136 - (131 + fract(i * .728) * 315) * 4 * t * (1 - t);
      const r = (4 + i % 7) * (1 - t);
      if (win && i % 3 === 1) star(c, x, y, r * 2.6, sun);
      else foam(c, x, y, r);
    }
  }
  c.restore();
}

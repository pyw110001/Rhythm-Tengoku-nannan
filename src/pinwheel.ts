import { smooth, unit, type Prop } from './scene-signals.ts';
import { ellipse, halo, line, shape, star } from './stage-ink.ts';

const papers = [
  ['#fb546d', '#bd2854', '#ffb283'],
  ['#ffbe35', '#df6d2c', '#fff296'],
  ['#49dacc', '#1a7998', '#c3ffe2'],
  ['#aa8aea', '#6c48ae', '#fcbbdf'],
] as const;
const outline = '#55223a';
const { cos, sin, PI } = Math;

type Ink = CanvasRenderingContext2D;

function pinwheelBlade(c: Ink, colors: typeof papers[number]) {
  const [light, dark, edge] = colors;
  shape(c, new Path2D('M0 0 L-28 -38 L-21 -47 L36 -47 L20 -11 L10 -2 Z'), light, outline, 4);
  shape(c, new Path2D('M0 0 L-28 -38 L-21 -47 L-10 -45 L12 -10 Z'), dark, outline, 2);
  shape(c, new Path2D('M-20 -47 L36 -47 L23 -41 L-12 -41 Z'), edge);
  shape(c, new Path2D('M1 -4 L34 -44 L20 -11 L12 -6 Z'), dark);
  star(c, 4, -32, 5, edge);
}

function blossom(c: Ink, open: number) {
  for (let i = 0; i < 8; i++) {
    c.rotate(PI * .25);
    ellipse(c, 0, -12 * open, 6 * open, 10 * open, '#f68944');
    ellipse(c, 0, -13 * open, 5 * open, 9 * open, '#fff5b6');
    ellipse(c, 0, -15 * open, 3.5 * open, 7 * open, '#fffdf1');
  }
}

export function pinwheel(c: Ink, p: Prop, seconds: number, reduced: boolean) {
  const { age, progress, state, approach } = p;
  const ready = state === 'approach', held = state === 'hold', win = state === 'success';
  const droop = state === 'drop' || state === 'miss';
  const motion = reduced ? 0 : 1;
  const out = ready || held ? 0 : unit(age / 735);
  const enter = smooth(approach * 1.65);
  const fade = 1 - smooth((out - .65) / .35);
  const base = 525;
  const height = reduced ? 124 : 128 * (.25 + .75 * enter) * (.37 + .63 * fade);
  const bend = droop ? (reduced ? 1 : smooth(out * 2.8)) : 0;
  const breeze = motion * (held ? 1 : win ? 1 - out : .09);
  const x = base + 19 * breeze + motion * (2.5 * sin(3 * seconds) - 29 * bend);
  const y = 306 - height + 38 * bend;
  c.save();
  c.globalAlpha = fade * smooth(approach * 5);
  c.lineJoin = c.lineCap = 'round';
  const stem = new Path2D();
  stem.moveTo(base, 305);
  stem.quadraticCurveTo(base, y + 25, x, y);
  line(c, stem, '#402335', 8);
  line(c, stem, '#a3bf4a', 5);
  line(c, stem, '#ffd368', 1.5);
  for (const sign of [-1, 1]) {
    c.save();
    c.translate(base, 300);
    c.scale(sign, 1);
    shape(c, new Path2D('M0 0 Q4 -27 34 -29 Q25 -3 0 0'), '#73a344', '#392f36', 3);
    line(c, new Path2D('M1 -1 Q10 -14 25 -22'), '#d6d35d', 2);
    c.restore();
  }
  // Silk streamers trail out to the right as the same gust turns the blades.
  for (let i = 0; i < 2; i++) {
    const d = (29 + i * 11) * breeze;
    const ribbon = new Path2D();
    ribbon.moveTo(x, y + 6);
    ribbon.bezierCurveTo(x + 15 + d, y + 73 - d, x + i * 16 - 12 + d, y + 35,
      x + i * 24 - 9 + 1.5 * d + 10 * sin(seconds * 7 + i), y + 78 - d + 18 * i);
    line(c, ribbon, outline, 6);
    line(c, ribbon, i ? '#ff7388' : '#ffcc51', 4);
  }
  const catchLight = ready ? unit(1 - p.due / 235) : held ? .95 : win ? 1 - out : 0;
  halo(c, x, y, 88, '#ffb642', .35 + .6 * catchLight);
  c.translate(x, y);
  const size = reduced ? .88 : (.54 + .42 * (ready ? approach : 1) - .18 * bend);
  c.scale(size, size * (1 - bend * .21));
  c.save();
  const spin = .13 + progress * (1.42 + progress) * PI;
  c.rotate(motion * (spin - .72 * (1 - approach) + (win ? 2.25 * smooth(out) : -.82 * bend)));
  for (const paper of papers) {
    pinwheelBlade(c, paper);
    c.rotate(PI * .5);
  }
  c.restore();
  if (win) {
    blossom(c, reduced ? 1 : .66 + .42 * smooth(age / 160));
    for (let i = 0; i < 9; i++) {
      const a = i * (2 * PI / 9);
      const radius = 49 + motion * smooth(out) * 41;
      star(c, cos(a) * radius, sin(a) * radius, (10 + i % 4) * (1 - out), '#ffe98e');
    }
  }
  ellipse(c, 0, 0, 12, 12, outline);
  ellipse(c, 0, 0, 10, 10, '#f6a438');
  ellipse(c, -1, -1, 7, 7, '#fff078');
  star(c, -2, -2, 4 + catchLight * 9, '#ffefab');
  c.restore();
}

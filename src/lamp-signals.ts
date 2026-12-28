import type { Frame } from './stage.ts';
import { smooth, unit, type SceneSignals, type Prop } from './scene-signals.ts';
import { star, halo, ellipse, line, shape } from './stage-ink.ts';

type Ink = CanvasRenderingContext2D;
const { PI, sin, cos } = Math;
const amber = '#ffa735';
const cream = '#fff7ac';
const brass = '#e99230';
const brown = '#541f21';

function firefly(c: Ink, x: number, y: number, r: number, wings: number) {
  halo(c, x, y, r * 3.6, amber, .89);
  for (const s of [-1, 1]) {
    ellipse(c, x + s * r * .94, y - .9 * r, .64 * r, (.87 + wings * .4) * r, '#d7fffbc9');
    ellipse(c, x + s * r * .81, y - 1.01 * r, .3 * r, .53 * r, '#ffffffdc');
  }
  ellipse(c, x, y, r, r, '#c85b20');
  ellipse(c, x, y, r * .81, r * .85, '#ffdc42');
  ellipse(c, x, y, r * .54, r * .60, '#ffffdc');
}

// A double-looped brass key. The bow turns around the stem while the
// lower end stays in the socket. The lamp's own wire conducts the sparks.
function key(c: Ink, rotation: number) {
  const front = cos(rotation);
  const opening = Math.abs(front);
  const stem = new Path2D('M-5 -44 L5 -44 L5 0 L-5 0 Z');
  shape(c, stem, brass, brown, 4);
  c.fillStyle = cream;
  c.fillRect(-3, -40, 3, 38);
  c.fillStyle = '#aa4622';
  c.fillRect(3, -42, 2, 41);
  for (const sign of [-1, 1]) {
    const bow = new Path2D();
    bow.ellipse(sign * (1 + 11 * opening), -49, 2 + 10 * opening, 11, 0, 0, 2 * PI);
    line(c, bow, brown, 10);
    line(c, bow, '#af4e18', 7);
    line(c, bow, '#ffb33b', 5);
    c.fillStyle = cream;
    c.fillRect(sign * 12 * opening - 5, -61, 9, 3);
    c.fillRect(sign * (2 + 20 * opening) - 1, -54, 3, 6);
  }
  for (const at of [-36, -14]) {
    c.fillStyle = brown;
    c.fillRect(-9, at, 18, 7);
    c.fillStyle = '#ffbb31';
    c.fillRect(-7, at + 1, 14, 4);
    c.fillStyle = '#ffed94';
    c.fillRect(-5, at + 1, 7, 2);
  }
  const jewel = new Path2D('M0 -57 L8 -48 L0 -39 L-8 -48Z');
  shape(c, jewel, '#66ede1', brown, 4);
  c.fillStyle = '#fff';
  c.fillRect(-2, -52, 4, 4);
}

function lampKey(c: Ink, prop: Prop, reduced: boolean) {
  const { state, progress, age, approach } = prop;
  const waiting = state === 'approach';
  const turning = state === 'hold';
  const lit = state === 'success';
  const failed = state === 'drop' || state === 'miss';
  const end = lit || failed;
  const t = end ? unit(age / 656) : 0;
  const fly = reduced ? 0 : 1 - approach;
  const motion = reduced ? 0 : 1;
  const x = 366 + 78 * fly + (lit ? 74 * t : failed ? 40 * smooth(t * 2) : 0) * motion;
  const y = 275 - fly * 119 - sin(PI * fly) * 41
    + motion * (lit ? -t * 110 : failed ? 13 * smooth(t * 3) - 22 * sin(PI * unit(t * 3)) : 0);
  c.save();
  c.globalAlpha = smooth(approach * 5) * (1 - smooth((t - .57) / .43));
  ellipse(c, 366, 277, 15, 6, brown);
  ellipse(c, 366, 275, 13, 5, '#f5a441');
  ellipse(c, 366, 275, 7, 3, '#582428');
  // The switch and socket share the same strip of brass.
  c.fillStyle = '#ffc35a';
  c.fillRect(349, 274, 8, 2);
  const reflect = waiting ? unit(1 - prop.due / 185) : turning ? .58 : 0;
  halo(c, 334, 264, 48, '#ffab23', reflect);
  halo(c, x, y - 42, 55, amber, failed ? .05 : .48);
  c.save();
  c.translate(x, y);
  c.rotate(-fly * .76 + motion * (failed ? 1.59 * smooth(t * 2.75) : -t * .98));
  key(c, motion * progress * PI * 2);
  if (!failed) star(c, 10, -61, 6 + reflect * 5, cream);
  c.restore();
  if (turning || lit) {
    const charge = turning ? progress : 1;
    for (let i = 0; i < 12; i++) {
      const u = motion ? (charge * 1.6 + i / 12) % 1 : i / 12;
      if (u > charge * 1.7) continue;
      const dx = 369 + 125 * Math.min(1, u * 1.69);
      const dy = 281 - 101 * smooth((u - .43) / .57) + 3 * sin(i + 7 * u);
      halo(c, dx, dy, 16, amber, .77);
      star(c, dx, dy, 3 + (i % 3), cream);
    }
    halo(c, 494, 183, 103, '#ffc445', lit ? .65 : .36 * charge);
    if (lit) {
      for (let i = 0; i < 13; i++) {
        const a = i * 2 * PI / 13;
        const d = 58 + motion * (33 + (i % 4) * 8) * smooth(t * 2);
        star(c, 494 + d * cos(a), 182 + .8 * d * sin(a), (1 - t) * (6 + i % 6), cream);
      }
    }
  } else if (failed) {
    for (let i = 0; i < 6; i++) {
      const f = reduced ? .64 : unit(t * 1.56 - i * .12);
      const dx = 495 + 13 * sin(f * 7.5), dy = 125 - 62 * f;
      if (f > 0) ellipse(c, dx, dy, 3 + f * 7, 3 + f * 7, '#9d8db8ad');
    }
  }
  c.restore();
}

export function windLamp(frame: Frame, p: Prop) {
  if (p.state === 'approach') return;
  if (p.state === 'hold') {
    frame.touch = frame.press = 1;
    frame.lamp = .34 + .52 * p.progress;
    frame.move = { sheet: 'moves', row: 1, column: 1, contact: true, angle: .094 };
    return;
  }
  if (p.age > 590) return;
  const lit = p.state === 'success';
  // A following call gets the paw back while the lamp fades independently.
  if (frame.press <= .1) {
    const recoil = frame.reducedMotion ? 0 : sin(PI * unit(p.age / 370));
    frame.move = { sheet: 'faces', row: 1, column: lit ? 0 : 1, contact: false,
      angle: recoil * (lit ? .066 : -.08) };
  }
  if (lit) frame.lamp += (1 - frame.lamp) * (1 - smooth((p.age - 170) / 400));
  else {
    frame.lamp *= smooth(p.age / 580);
    frame.missLight = 1 - smooth(p.age / 450);
  }
}

export function drawLampSignals(c: Ink, signals: SceneSignals, reduced: boolean) {
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  c.save();
  c.translate(-264, -32);
  c.lineJoin = 'round';
  if (signals.prop) lampKey(c, signals.prop, reduced);
  signals.taps.forEach((tap, i) => {
    const p = reduced ? .9 - .22 * i : tap.approach;
    const x = 323 + (1 - p) * 158;
    const y = 171 + p * 85 - 87 * sin(PI * p);
    const flash = unit(1 - tap.due / 120);
    const r = 5.5 + 2.5 * tap.approach + 2 * flash;
    c.globalAlpha = .35 + .65 * smooth(tap.approach * 4);
    firefly(c, x, y, r, sin(52 * p));
    if (!reduced) {
      for (let j = 1; j < 5; j++) {
        const u = p - .021 * j;
        if (u > 0) star(c, 323 + (1 - u) * 158 + 3 * sin(13 * j),
          171 + 85 * u - 87 * sin(PI * u), 4.2 - .69 * j, cream);
      }
    }
    star(c, 323, 255, 17 * flash, cream);
  });
  c.restore();
}

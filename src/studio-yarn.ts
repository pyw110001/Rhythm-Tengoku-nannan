import { type Arrival, type Prop, smooth, unit } from './scene-signals.ts';
import { ellipse, halo, line, paw, star } from './stage-ink.ts';

type Ink = CanvasRenderingContext2D;
const { PI, sin, cos } = Math;
const cream = '#fff8c2';
const pink = '#ff6397';
const gold = '#ffbf37';

// Pawprints follow the two rows of the mat, including the in-between beats.
export function prints(c: Ink, taps: Arrival[], first: number, motion: number) {
  taps.forEach((tap, i) => {
    const near = (tap.index + first) % 2 === 0;
    const left = motion ? (1 - tap.approach) : .19 * i;
    const x = (near ? 526 : 590) + 282 * left;
    const y = (near ? 467 : 437) - 15 * left - 77 * sin(PI * left) * motion;
    const r = 16 + 7 * tap.approach + 7 * unit(1 - tap.due / 180);
    const color = near ? gold : pink;
    c.save();
    c.translate(x, y);
    c.rotate(near ? -.16 : .16);
    c.globalAlpha = .45 + .55 * tap.approach;
    halo(c, 0, 0, r * 2.1, color, 1);
    paw(c, 0, 2, r * 1.11, near ? '#bb5c28' : '#a93863');
    paw(c, 0, 0, r, cream);
    paw(c, 0, 0, r * .76, color);
    if (tap.due < 200) {
      star(c, -r - 6, -6, 10);
      star(c, r, -r, 9);
    }
    c.restore();
  });
}

function yarn(c: Ink, path: Path2D, shine: number) {
  line(c, path, '#892454', 12);
  line(c, path, '#f55092', 8);
  line(c, path, '#ffb7cf', 3);
  if (shine) {
    c.save();
    c.globalAlpha *= shine;
    c.setLineDash([4, 12]);
    line(c, path, cream, 4);
    c.restore();
  }
}

// Trace a heart from the bottom point up both sides. The two loose ends
// actually meet when the hold completes, then spring free like confetti.
function loop(c: Ink, x: number, y: number, p: number, row: number, motion: number) {
  const win = p === 1;
  const cx = 747, cy = 211 - (win ? row * 35 * motion : 0);
  const stem = new Path2D();
  stem.moveTo(x, y);
  stem.bezierCurveTo(x + 55, y + 20, cx - 96, y - 45, cx, cy + 92);
  yarn(c, stem, .7);
  halo(c, cx, cy, 146, win ? '#ffcf62' : '#ff78a7', .78 * p);
  for (const sign of [-1, 1]) {
    const path = new Path2D();
    const steps = Math.ceil(44 * p);
    let dx = cx, dy = cy + 92;
    path.moveTo(dx, dy);
    for (let i = 1; i <= steps; i++) {
      const a = PI * (1 - Math.min(i / 44, p));
      dx = cx + sign * 100 * sin(a) ** 3;
      dy = cy - 5.45 * (13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a));
      path.lineTo(dx, dy);
    }
    yarn(c, path, 1);
    halo(c, dx, dy, 42, '#ffdd52', .98);
    star(c, dx, dy, 14, cream);
  }
  if (win) {
    paw(c, cx, cy + 12, 29, '#cf427b');
    paw(c, cx, cy + 9, 25, cream);
    for (let i = 0; i < 17; i++) {
      const a = i * PI * 2 / 17;
      const distance = 79 + (i % 4 * 27 + 28) * (motion ? row : .55);
      star(c, cx + cos(a) * distance, cy + sin(a) * .76 * distance, (1 - row) * (9 + i % 6), i % 2 ? gold : cream);
    }
  }
}

export function yarnBall(c: Ink, img: HTMLImageElement, prop: Prop, motion: number) {
  const { age, progress, state } = prop;
  const approaching = state === 'approach', caught = state === 'hold';
  const win = state === 'success';
  const missed = !approaching && !caught && !win;
  const roll = approaching ? smooth(prop.approach) : 1;
  const t = approaching || caught ? 0 : unit(age / 686);
  const fly = smooth(t * 1.46);
  const settle = smooth((t - .58) / .42);
  const off = missed ? 122 * sin(PI * t) : 0;
  const bounce = Math.abs(sin(PI * fly * 2)) * (1 - fly) * (win ? 91 : 113);
  const x = motion ? 787 - 180 * roll * (1 - fly) + off - 75 * fly : 623;
  const y = 451 - motion * (82 * (1 - roll) + 38 * settle + bounce + 25 * Math.abs(sin(roll * PI * 2)));
  const r = 26 + 6 * roll * (1 - settle);
  const due = approaching ? unit(1 - prop.due / 225) : 1 - fly;
  c.save();
  c.lineJoin = c.lineCap = 'round';
  c.globalAlpha = smooth(prop.approach * 5) * (1 - settle);
  ellipse(c, x, y + r + 1 + motion * (bounce + 25 * Math.abs(sin(roll * PI * 2))), r + 8, 9, '#8f416659');
  halo(c, x, y, 86, '#ffce65', .8 * roll * (1 - settle));
  if (caught || win && t < .81) {
    c.save();
    c.globalAlpha = 1 - smooth((t - .44) / .37);
    loop(c, x, y, progress, t, motion);
    c.restore();
  } else {
    const strand = new Path2D();
    const loose = (missed ? (1 - fly) : roll * (1 - fly)) * motion;
    strand.moveTo(x + 11, y + 9);
    strand.bezierCurveTo(x + 25, y + 56, x + 103 + loose * 102, y - 13, x + 50 + loose * 94, y);
    if (loose) strand.quadraticCurveTo(x + 46, y + 4, x + 58 + loose * 65, y - 34 * loose);
    yarn(c, strand, due);
    if (missed && t < .75) {
      for (let i = 0; i < 4; i++) {
        ellipse(c, 609 + 37 * i + 86 * t, 448 - sin(t * PI) * (65 + i * 21), 5, 12, '#fff3ce');
      }
    }
  }
  c.save();
  c.translate(x, y);
  c.rotate(motion * ((x - 694) / 30 - progress * 1.7));
  c.beginPath();
  c.arc(0, 0, r, 0, 2 * PI);
  c.clip();
  // Isolate the ball on the existing atlas so its strand stays on the floor.
  c.drawImage(img, 1103, 158, 211, 211, -r, -r, 2 * r, 2 * r);
  c.restore();
  c.strokeStyle = '#772148';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(x, y, r, 0, 2 * PI);
  c.stroke();
  if (approaching || caught) {
    for (let i = 0; i < 3; i++) {
      const a = -2.7 + i * 1.075;
      star(c, x + 47 * cos(a), y + 47 * sin(a), 4 * roll + 11 * due, i % 2 ? cream : gold);
    }
  }
  c.restore();
}

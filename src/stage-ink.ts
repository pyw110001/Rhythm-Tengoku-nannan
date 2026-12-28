import { unit } from './scene-signals.ts';

type Context = CanvasRenderingContext2D;
const TAU = 2 * Math.PI;
const ivory = '#fffbd7';

export function ellipse(c: Context, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, TAU);
  c.fill();
}

export function halo(c: Context, x: number, y: number, r: number, color: string, strength: number) {
  if (strength <= 0) return;
  const gradient = c.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, color + '00');
  c.save();
  c.globalAlpha *= unit(strength);
  c.fillStyle = gradient;
  c.fillRect(x - r, y - r, r * 2, r * 2);
  c.restore();
}

// Pixel sparks and paw prints are drawn in stage coordinates, independent of screen density.
export function star(c: Context, x: number, y: number, size: number, color = ivory) {
  if (size < 1) return;
  const r = Math.round(size), h = Math.ceil(r / 5);
  x = Math.round(x);
  y = Math.round(y);
  c.fillStyle = color;
  c.fillRect(x - h, y - r, 2 * h, 2 * r);
  c.fillRect(x - r, y - h, 2 * r, 2 * h);
  c.fillRect(x - h * 2, y - h * 2, 4 * h, 4 * h);
  c.fillStyle = '#fff';
  c.fillRect(x - h, y - h, 2 * h, 2 * h);
}

export function paw(c: Context, x: number, y: number, r: number, color: string) {
  ellipse(c, x, y + r * .31, r * .62, r * .5, color);
  for (const sign of [-1, 1]) {
    ellipse(c, x + sign * r * .75, y - r * .17, .21 * r, .28 * r, color);
    ellipse(c, x + sign * r * .28, y - r * .62, .22 * r, .31 * r, color);
  }
}

// Closed silhouettes with an outline wide enough to read on a phone.
export function shape(c: Context, path: Path2D, fill: string, ink?: string, width = 4) {
  if (ink) {
    c.strokeStyle = ink;
    c.lineWidth = width;
    c.stroke(path);
  }
  c.fillStyle = fill;
  c.fill(path);
}

export function line(c: Context, path: Path2D, color: string, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(path);
}

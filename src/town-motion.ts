import { REST, ease, expressionTile, idleLoopMs, idleTile, poseTile } from './motion.ts';

// Keep the landing page independent of the large 600-frame workshop texture.
// The packer and the player share this list so every pose has the same origin.
export const greetingColumns = 8;
const clips = ['breathe', 'blink', 'glance', 'listen', 'ear-left', 'cheer'] as const;
const smile = (level: number) => expressionTile('smile', poseTile('listen', 0), level);
export const greetingFrames = [...new Set([
  REST, ...clips.flatMap(name => Array.from({ length: poseTile(name, 1) - poseTile(name, 0) + 1 },
    (_, i) => poseTile(name, 0) + i)),
  smile(1), smile(2), smile(3),
])];
const index = new Map(greetingFrames.map((tile, i) => [tile, i]));
const cycle = idleLoopMs + 3200;

// A short ear flick and happy reaction follow a tap. Hold the smile long
// enough to be seen, then settle back into the full, unhurried idle loop.
export function greetAt(ms: number, sinceTap = Infinity, reduced = false) {
  if (reduced) return sinceTap < 1050 ? index.get(smile(3))! : 0;
  const t = ms % cycle;
  const elapsed = sinceTap < 1740 ? sinceTap : t - idleLoopMs;
  if (elapsed < 0) return index.get(idleTile(ms % cycle, false))!;
  if (elapsed < 360) {
    return index.get(poseTile('ear-left', Math.sin(Math.PI * elapsed / 360)))!;
  }
  if (elapsed < 1740) {
    const strength = ease((elapsed - 360) / 220) * (1 - ease((elapsed - 1390) / 350));
    return index.get(smile(Math.round(3 * strength)))!;
  }
  const cheer = ease((elapsed - 1740) / 480) * (1 - ease((elapsed - 2510) / 690));
  return index.get(poseTile('cheer', cheer))!;
}

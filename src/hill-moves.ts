import type { HillReaction } from './hill-motion.ts';

// Crop edges, ground line and the actual grip in the full-resolution drawing.
// A different shoulder height changes the stem angle without moving its bloom.
export const hillDrawings = {
  sniff: [20, 9, 400, 388, 371, 270],
  reach: [427, 55, 817, 388, 786, 280],
  blow:  [844, 49, 1237, 388, 1207, 281],
  tilt:  [12, 429, 392, 795, 363, 664],
  wink:  [422, 427, 813, 795, 782, 665],
  watch: [834, 429, 1238, 795, 1209, 665],
  laugh: [10, 842, 403, 1219, 370, 1086],
  sneeze:[419, 910, 815, 1219, 784, 1090],
  wave:  [833, 843, 1236, 1219, 1205, 1090],
} as const;

type FlowerPose = keyof typeof hillDrawings | 'original';
const answer: FlowerPose[] = [
  'original', 'wink', 'watch', 'wink', 'laugh', 'watch', 'original',
  'laugh', 'wink', 'watch', 'laugh', 'watch', 'wink', 'wave', 'laugh',
  'original', 'wave', 'watch', 'wave',
];

export function hillMove(index: number, demo: number, blowing: boolean, presenting: boolean,
                         reaction: HillReaction, reduced: boolean, seconds: number): FlowerPose {
  if (reduced) return 'original';
  const { face, age, puffing } = reaction;
  if (face === 'miss') {
    // The loose seed reaches the nose before the sneeze.
    return index % 3 !== 0 && age >= 550 && age < 1080 ? 'sneeze' : 'original';
  }
  if (face === 'happy') {
    if (puffing) return index % 2 ? 'blow' : 'original';
    if (index < 0) return age < 1390 ? 'wink' : 'watch';
    // Let Mallow follow a seed all the way to its star during long replies.
    if (age >= 1370 && index === 18) return 'wave';
    if (age >= 1370 && (index === 4 || index === 13)) return 'watch';
    return answer[index] ?? 'original';
  }
  if (blowing) return index % 2 || index === 18 ? 'blow' : 'original';
  if (index < 0) return (['original', 'sniff', 'original', 'tilt'] as const)[Math.floor(seconds / 2.5) % 4];
  if (demo < 0) return 'original';
  const relay = index === 4 || index === 13 || index === 18;
  if (relay && !presenting) return demo < 1520 ? 'tilt' : 'sniff';
  return index % 3 === 0 ? 'original' : 'reach';
}

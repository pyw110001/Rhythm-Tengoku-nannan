import type { Pattern, Turn } from './rhythm.ts';

export const instructions: Record<Pattern, { call: string; reply: string }> = {
  pair: { call: '猫拍一二 · 你接三四', reply: '猫拍一二 · 你接三四' },
  bar:  { call: '猫拍四下 · 你接四下', reply: '跟着音乐 · 你拍四下' },
  stop: { call: '猫拍三下 · 第四拍停', reply: '你接三下 · 第四拍停' },
  fill: { call: '猫先拍 · 两拍打三下', reply: '你来接 · 均匀打三下' },
};

export function guideState(turn: Turn, slot: number, timeMs: number, result: 'hit' | 'miss' | null) {
  const call = slot < 4;
  const index = slot % 4;
  const at = (call ? turn.callMs : turn.targetsMs)[index];
  if (at === undefined) return turn.pattern === 'stop' ? 'rest' : 'hidden';
  if (!call) return result ?? 'open';
  if (timeMs < at) return 'waiting';
  return timeMs < at + 155 ? 'played' : 'past';
}

import { isReply } from './rhythm.ts';
import type { Difficulty, ReplyTurn, Turn } from './rhythm.ts';

export const GUIDE_LEAD_MS = 250;
export const GUIDE_FLASH_MS = 90;
export type ReplyPhase = 'listen' | 'ready' | 'waiting' | 'answer' | 'result' | 'extra';

export function replyPhase(turn: ReplyTurn, songMs: number): ReplyPhase {
  if (songMs < turn.handoffMs) return 'listen';
  if (songMs < turn.answerMs) return 'ready';
  return songMs < turn.targetsMs[0] ? 'waiting' : 'answer';
}

export function showTargets(turn: Turn, difficulty: Difficulty | null): boolean {
  return difficulty !== 'advanced' || (isReply(turn) && turn.guided);
}

export function guideBeat(ageMs: number): 'queued' | 'lead' | 'beat' | 'past' {
  if (ageMs < -GUIDE_LEAD_MS) return 'queued';
  if (ageMs < 0) return 'lead';
  return ageMs < GUIDE_FLASH_MS ? 'beat' : 'past';
}

// The first two single-beat lamps are the call. In a reply each lamp
// serves twice, first for the wood bell and then for the matching tap.
export function guideMark(turn: Turn, index: number, songMs: number, guided: boolean,
  result: 'hit' | 'miss' | null) {
  const reply = isReply(turn);
  if ((!reply && index < 2) || (reply && songMs < turn.handoffMs)) {
    const age = songMs - turn.cuesMs[index];
    return age < 0 ? 'queued' : age < 135 ? 'cue' : 'heard';
  }
  if (result) return result;
  const age = songMs - turn.targetsMs[reply ? index : 0];
  if (turn.demonstration && age >= 0) return 'hit';
  return guided ? guideBeat(age) : 'queued';
}

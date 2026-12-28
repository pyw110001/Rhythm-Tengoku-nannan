import type { Gesture, Sustain } from './gestures.ts';

export const unit = (v: number) => Math.max(0, Math.min(1, v));
export const smooth = (v: number) => unit(v) ** 2 * (3 - 2 * unit(v));

export interface Arrival {
  atMs: number;
  due: number;
  approach: number;
  run: number;
  index: number;
}

export interface Prop extends Arrival {
  state: 'approach' | 'hold' | 'success' | 'drop' | 'miss';
  /** Time since takeoff, landing or break, depending on state. */
  age: number;
  /** Time since the head, including the portion already held before a drop. */
  elapsed: number;
  /** Frozen at the exact release point on failure, so a fall starts at the right height. */
  progress: number;
}

export interface SceneSignals {
  prop?: Prop;
  /** Prevent an expired action being replayed as a tap by the sport pose timer. */
  resolvedAtMs?: number;
  taps: Arrival[];
}

export const sceneRules = {
  workshop: '流萤落到铜钮时轻点，钥匙落下时按住，灯亮再松开',
  hill: '花心亮起时短吹，遇到风车就持续轻吹，直到花开',
  aerobics: '爪印亮起时轻点，毛线球滚到爪边时按住，爱心成形再松开',
  ski: '过旗时轻点，碰到跳台时按住，落地再松开',
  surf: '星光碰到板头时轻点，遇到卷浪时按住，穿出浪花再松开',
};

// Preview props on the audible beat. Once a note is taken, use the same
// calibrated clock and recorded release as the judge, including between frames.
export class SceneGuide {
  private readonly notes: readonly Gesture[];
  private readonly lead: number;
  private readonly deadline: number;
  private readonly fromMs: number;

  constructor(notes: readonly Gesture[], fromMs: number, beatMs: number, deadline: number) {
    this.notes = notes;
    this.fromMs = fromMs;
    this.lead = beatMs * 1.65;
    this.deadline = deadline;
  }

  sample(ms: number, sustain: Sustain<unknown>, offset = 0): SceneSignals {
    const { pending, last, playedThrough } = sustain;
    const corrected = ms - offset;
    const frame: SceneSignals = { taps: [], resolvedAtMs: last?.note.atMs };
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      const due = n.atMs - ms;
      if (due > this.lead) break;
      if (n.atMs < this.fromMs || n.atMs < playedThrough) continue;
      const late = corrected - n.atMs - this.deadline;
      // Closely spaced jumps reserve the landing before the next ramp
      // enters from the far edge. Short notes stay visible throughout.
      const prev = this.notes[i - 1];
      const consecutive = n.endMs > n.atMs && prev && prev.endMs > prev.atMs;
      const lead = consecutive ? Math.min(this.lead, Math.max(500, n.atMs - prev.endMs - 530 - offset)) : this.lead;
      if (due > lead) continue;
      // Early accepted hits must already be in contact, including after calibration.
      const approach = n.atMs === playedThrough ? 1 : unit(1 - due / lead);
      const marker = { atMs: n.atMs, due, approach, run: n.run, index: i };
      if (n.atMs === n.endMs) {
        if (late <= 0 && n.atMs > playedThrough) frame.taps.push(marker);
        // A missed short reply after a hold needs its own reaction too.
        if (late > 0 && frame.prop && frame.prop.state !== 'hold') frame.prop = undefined;
        continue;
      }
      // A second ramp can enter preview range while we are still airborne.
      // Keep the active prop and its impact; still preview subsequent taps.
      if (frame.prop && (frame.prop.state === 'hold' || frame.prop.age < 530)) continue;
      if (pending?.note.atMs === n.atMs) {
        const age = Math.max(0, corrected - pending.start);
        frame.prop = { ...marker, state: 'hold', age, elapsed: age, progress: unit(age / (n.endMs - pending.start)) };
      } else if (last?.note.atMs === n.atMs) {
        const age = Math.max(0, corrected - last.timeMs);
        const progress = unit((last.timeMs - last.start) / (n.endMs - last.start));
        if (age < 740) frame.prop = { ...marker, state: last.ok ? 'success' : 'drop', age, progress, elapsed: corrected - last.start };
      } else if (late > 0) {
        if (late < 740) frame.prop = { ...marker, state: 'miss', age: late, elapsed: late, progress: 0 };
      } else {
        frame.prop = { ...marker, state: 'approach', age: 0, elapsed: 0, progress: 0 };
      }
    }
    return frame;
  }
}

export function advancedControls(stage: HTMLElement, scene: keyof typeof sceneRules) {
  stage.dataset.advanced = 'true';
  stage.querySelector('.tap-pad')!.setAttribute('aria-label', sceneRules[scene]);
}

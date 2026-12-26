import type { BeatEvent } from './rhythm.ts';
import { gradeFor, scoreBeats } from './score.ts';

export class BeatFeedback {
  private readonly combo: HTMLElement;
  private readonly judgement: HTMLElement;
  private readonly label: HTMLElement;
  private readonly timing: HTMLElement;
  private events: readonly BeatEvent[] = [];
  private untilMs = 0;

  constructor(root: HTMLElement) {
    this.combo = root.querySelector('.combo')!;
    this.judgement = root.querySelector('.judgement')!;
    this.label = this.judgement.querySelector('strong')!;
    this.timing = this.judgement.querySelector('small')!;
  }

  reset(events: readonly BeatEvent[] = []) {
    this.events = events;
    this.judgement.hidden = true;
    this.setCombo(events);
  }

  private setCombo(events: readonly BeatEvent[]) {
    const { combo } = scoreBeats(events);
    this.combo.hidden = combo < 2;
    this.combo.textContent = `${combo} COMBO`;
  }

  paint(events: readonly BeatEvent[], songMs: number) {
    if (!this.judgement.hidden && songMs >= this.untilMs) this.judgement.hidden = true;
    if (events === this.events) return;
    const previous = this.events.at(-1);
    this.events = events;
    this.setCombo(events);
    const last = events.at(-1);
    if (!last || (last.atMs === previous?.atMs && last.verdict === previous.verdict)) return;
    const { verdict, errorMs } = last;
    const name = verdict === 'hit' ? gradeFor(errorMs!) : verdict === 'extra' ? 'extra' : 'miss';
    const ms = Math.round(errorMs ?? 0);
    this.judgement.dataset.grade = name;
    this.label.textContent = name.toUpperCase();
    this.timing.textContent = errorMs === null ? (verdict === 'extra' ? '多按' : '漏拍')
      : ms === 0 ? '0 ms' : `${ms < 0 ? 'FAST' : 'SLOW'}  ${ms > 0 ? '+' : ''}${ms} ms`;
    this.judgement.hidden = false;
    this.untilMs = songMs + 720;
  }
}

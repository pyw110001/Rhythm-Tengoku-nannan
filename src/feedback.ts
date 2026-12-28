import type { BeatEvent } from './rhythm.ts';
import { gradeFor, scoreBeats } from './score.ts';

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function triggerPop(element: HTMLElement | null | undefined, peakScale = 1.18, durationMs = 170): void {
  if (!element || prefersReducedMotion()) return;
  if (typeof element.animate === 'function') {
    element.getAnimations?.().forEach(animation => animation.cancel());
    element.animate(
      [
        { transform: `scale(${peakScale}) translateY(-6%)`, opacity: 0.84 },
        { transform: 'scale(1) translateY(0)', opacity: 1 },
      ],
      { duration: durationMs, easing: 'cubic-bezier(0.22, 1.35, 0.36, 1)' },
    );
    return;
  }
  element.classList.remove('pop-hit');
  void element.offsetWidth;
  element.classList.add('pop-hit');
}

export class BeatFeedback {
  private readonly combo: HTMLElement;
  private readonly judgement: HTMLElement;
  private readonly label: HTMLElement;
  private readonly timing: HTMLElement;
  private events: readonly BeatEvent[] = [];
  private untilMs = 0;
  private lastCombo = 0;

  constructor(root: HTMLElement) {
    this.combo = root.querySelector('.combo')!;
    this.judgement = root.querySelector('.judgement')!;
    this.label = this.judgement.querySelector('strong')!;
    this.timing = this.judgement.querySelector('small')!;
  }

  reset(events: readonly BeatEvent[] = []) {
    this.events = events;
    this.judgement.hidden = true;
    this.setCombo(events, false);
  }

  private setCombo(events: readonly BeatEvent[], animate: boolean) {
    const { combo } = scoreBeats(events);
    const increased = animate && combo >= 2 && combo > this.lastCombo;
    this.lastCombo = combo;
    this.combo.hidden = combo < 2;
    this.combo.textContent = `${combo} COMBO`;
    if (increased) triggerPop(this.combo, 1.15, 150);
  }

  paint(events: readonly BeatEvent[], songMs: number) {
    if (!this.judgement.hidden && songMs >= this.untilMs) this.judgement.hidden = true;
    if (events === this.events) return;
    const previous = this.events.at(-1);
    this.events = events;
    this.setCombo(events, true);
    const last = events.at(-1);
    if (!last || (last.atMs === previous?.atMs && last.verdict === previous.verdict)) return;
    const { verdict, errorMs } = last;
    const name = verdict === 'hit' ? gradeFor(errorMs!) : verdict === 'extra' ? 'extra' : 'miss';
    const ms = Math.round(errorMs ?? 0);
    this.judgement.dataset.grade = name;
    this.label.textContent = name.toUpperCase();
    if (errorMs === null) {
      delete this.timing.dataset.side;
      this.timing.textContent = verdict === 'extra' ? '多按' : '漏拍';
    } else if (ms === 0) {
      this.timing.dataset.side = 'exact';
      this.timing.textContent = '0 ms';
    } else {
      this.timing.dataset.side = ms < 0 ? 'fast' : 'slow';
      this.timing.textContent = `${ms < 0 ? 'FAST' : 'SLOW'}  ${ms > 0 ? '+' : ''}${ms} ms`;
    }
    this.judgement.hidden = false;
    this.untilMs = songMs + 720;
    triggerPop(this.judgement, name === 'perfect' ? 1.2 : 1.13, 170);
  }
}

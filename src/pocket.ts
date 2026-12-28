// Each game still owns its round, clock, controls and scoring. This small
// shared view state positions the original canvas in the portable layout.
export function present(stage: HTMLElement, phase: string, name: string, breath = false) {
  const layout = phase === 'welcome' ? 'title' : phase === 'practice-done' ? 'result' : phase;
  stage.dataset.view = layout;
  delete stage.dataset.advanced;
  stage.dataset.keyDown = 'false';
  const caption = stage.querySelector<HTMLElement>('.pocket-header')!;
  caption.textContent = name;
  const pad = stage.querySelector<HTMLButtonElement>('.tap-pad')!;
  pad.setAttribute('aria-label', '轻点接拍');
  const keepHillKeyPad = breath && stage.dataset.hillKey === 'true';
  pad.hidden = layout !== 'playing' || (breath && !keepHillKeyPad);
  stage.dataset.pressing = 'false';
  stage.dataset.holding = 'false';
  stage.style.removeProperty('--hold-progress');
  stage.dataset.counting = 'false';
  const ui = stage.querySelector<HTMLElement>(':scope > :is(#hill,#sports):not([hidden]) > :is(.hill-ui,.sport-ui)')
    ?? stage.querySelector<HTMLElement>('.overlay')!;
  ui.scrollTop = 0;
}

export function setHoldVisual(stage: HTMLElement, active: boolean, progress = 0): void {
  const nextState = active ? 'true' : 'false';
  if (stage.dataset.holding !== nextState) {
    stage.dataset.holding = nextState;
  }
  if (!active) {
    if (stage.style.getPropertyValue('--hold-progress') !== '') {
      stage.style.removeProperty('--hold-progress');
    }
    return;
  }
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const value = `${Math.round(clamped * 1000) / 10}%`;
  if (stage.style.getPropertyValue('--hold-progress') !== value) {
    stage.style.setProperty('--hold-progress', value);
  }
}

export function setCountingVisual(stage: HTMLElement, counting: boolean): void {
  const nextState = counting ? 'true' : 'false';
  if (stage.dataset.counting !== nextState) {
    stage.dataset.counting = nextState;
  }
}

// Timestamp both edges of a press. Do not duplicate taps with a delayed click.
// One primary contact = one hit even if a second finger joins or a drag leaves
// the pad. Native buttons (pause, menus) must not feed the rhythm judge.
export function connectPad(stage: HTMLElement, hit: (stamp: number) => void, lift: (stamp: number) => void) {
  const pad = stage.querySelector<HTMLButtonElement>('.tap-pad')!;
  let contact: number | undefined;
  let flash = 0;
  const padLive = () => !pad.hidden || (stage.dataset.view === 'playing' && stage.dataset.screen === 'hill' && stage.dataset.hillKey === 'true');
  const strike = (time: number) => {
    stage.dataset.pressing = 'true';
    window.clearTimeout(flash);
    // Keep the thumb pad depressed for the actual touch, even if the player
    // holds the scene instead of the pad. Brief taps still get a visible flash.
    flash = window.setTimeout(() => {
      flash = 0;
      if (!stage.dataset.advanced || contact === undefined) stage.dataset.pressing = 'false';
    }, 125);
    hit(time);
  };
  // Wide phones have space either side of the 16:9 canvas. Both thumbs
  // should still reach a live input surface in those margins.
  const surface = stage.closest<HTMLElement>('.game') ?? stage;
  surface.addEventListener('pointerdown', event => {
    if (stage.dataset.keyDown === 'true' || !padLive() || event.button !== 0 || !event.isPrimary || contact !== undefined) return;
    const interactive = (event.target as Element).closest('button, input, select, textarea, a, .settings-backdrop');
    if (interactive && interactive !== pad) return;
    event.preventDefault();
    contact = event.pointerId;
    if (event.isTrusted) surface.setPointerCapture(event.pointerId);
    strike(event.timeStamp);
  });
  function end(event: PointerEvent) {
    if (contact !== event.pointerId) return;
    contact = undefined;
    if (!flash) stage.dataset.pressing = 'false';
    lift(event.timeStamp);
  }
  window.addEventListener('pointerup', end, true);
  window.addEventListener('pointercancel', end, true);
  surface.addEventListener('lostpointercapture', end);
  window.addEventListener('keydown', event => {
    const target = event.target as HTMLElement | null;
    if (event.code !== 'Space' || !padLive() || event.isComposing || event.altKey || event.ctrlKey || event.metaKey
        || (target instanceof HTMLButtonElement && target !== pad)
        || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
        || Boolean(target?.closest('.settings-backdrop'))) return;
    event.preventDefault();
    if (event.repeat || stage.dataset.keyDown === 'true' || contact !== undefined) return;
    stage.dataset.keyDown = 'true';
    hit(event.timeStamp);
  });
  window.addEventListener('keyup', event => {
    if (event.code !== 'Space' || stage.dataset.keyDown !== 'true') return;
    stage.dataset.keyDown = 'false';
    lift(event.timeStamp);
  });
  window.addEventListener('blur', () => {
    contact = undefined;
    stage.dataset.pressing = 'false';
    stage.dataset.keyDown = 'false';
    stage.dataset.holding = 'false';
    stage.style.removeProperty('--hold-progress');
  });
  pad.addEventListener('click', event => {
    if (event.detail === 0 && padLive() && contact === undefined && stage.dataset.keyDown !== 'true') {
      strike(event.timeStamp);
      lift(event.timeStamp);
    }
  });
}

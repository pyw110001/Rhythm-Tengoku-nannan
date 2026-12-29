import { greetAt, greetingColumns, greetingFrames } from './town-motion.ts';
import { milkColumns, milkCurled, milkGreetAt, milkNap, milkRows, milkResumeMs } from './milk-motion.ts';
import { catNames, type Cat } from './settings.ts';
import { catUrl, greetingUrl, townTitle } from './cat-art.ts';

const rows = Math.ceil(greetingFrames.length / greetingColumns);

// Place the lights in the coordinate space of each painting so they stay
// attached to the lantern, string lights and tower at any screen size.
const lights = {
  wide: [
    [9.8, 10.7], [15, 8.1], [19.7, 4.1], [84.5, 4.1], [89.3, 8.1], [94, 10.7],
    [93, 69.4, 3.7], [52.3, 62.5, .8], [30, 80, 1.4],
  ],
  tall: [
    [17.6, 8.6], [29.6, 5.5], [38.8, 2.8], [74, 3.6], [79.7, 6], [86.8, 9],
    [86.4, 64.3, 6.9], [18.5, 58.1, 1.5],
  ],
};

function lightPosition(x: number, layout: string) {
  if (x >= 70) return `calc(100% - var(--painting) * ${(100 - x) / 100})`;
  if (layout === 'tall' || x <= 22) return `calc(var(--painting) * ${x / 100})`;
  return `calc(var(--left-edge) + (100% - var(--left-edge) - var(--right-edge)) * ${(x - 22) / 48})`;
}

export class Town {
  private readonly root: HTMLElement;
  private readonly cat: HTMLElement;
  private readonly titleSuffix = document.title.match(/ · .+$/)?.[0] ?? '';
  private started = 0;
  private tapped = -Infinity;
  private timer = 0;
  private last = -1;
  private milk = false;
  private asleep = false;

  constructor(
    stage: HTMLElement,
    private readonly reduced: MediaQueryList,
    private readonly onGreet?: () => void,
  ) {
    this.root = stage.querySelector('.town')!;
    this.cat = this.root.querySelector('.welcome-cat')!;
    const sky = this.root.querySelector('.sky-lights')!;
    for (const [layout, points] of Object.entries(lights)) {
      points.forEach(([x, y, size = layout === 'wide' ? 1.5 : 2.8], i) => {
        const light = sky.appendChild(document.createElement('i'));
        light.className = layout;
        light.style.cssText = `left:${lightPosition(x, layout)};top:${y}%;width:calc(var(--painting) * ${size * .031});animation-delay:-${i * .68}s`;
      });
    }
    for (let i = 0; i < 22; i++) {
      const star = sky.appendChild(document.createElement('b'));
      star.style.cssText = `left:${4 + i * 47 % 93}%;top:${2 + i * 19 % 62}%;animation-delay:-${.49 * i}s`;
    }
    for (const name of ['note-left', 'note-right', 'note-high', 'note-low', 'gleam-a', 'gleam-b', 'gleam-c']) {
      sky.appendChild(document.createElement('em')).className = name;
    }
    this.root.querySelector('.greeter')!.addEventListener('click', () => {
      this.asleep = this.last === milkNap || this.last === milkCurled;
      this.tapped = performance.now();
      if (this.milk) this.started = this.tapped - milkResumeMs;
      this.onGreet?.();
      if (!this.reduced.matches) {
        this.root.querySelectorAll('.hello-notes i').forEach((note, i) => {
          note.getAnimations().forEach(a => a.cancel());
          note.animate([
            { opacity: 0, transform: 'translate(0,0) scale(.5)' },
            { opacity: 1, offset: .25 },
            { opacity: 1, offset: .62 },
            { opacity: 0, transform: `translate(${i === 1 ? -130 : 160}%, -300%) scale(1.1)` },
          ], { duration: 990, delay: 160 * i, easing: 'ease-out' });
        });
      }
      this.paint();
    });
    document.addEventListener('visibilitychange', this.paint);
    reduced.addEventListener('change', this.paint);
  }

  setCat(cat: Cat) {
    this.milk = cat === 'milk';
    this.last = -1;
    const title = townTitle(cat);
    const wordmark = this.root.querySelector<HTMLImageElement>('#town-title img')!;
    wordmark.src = catUrl(cat, 'wordmark');
    wordmark.alt = title;
    document.title = title + this.titleSuffix;
    this.root.closest('main')!.setAttribute('aria-label', title);
    this.cat.style.backgroundImage = `url("${greetingUrl(cat)}")`;
    this.cat.style.backgroundSize = (this.milk ? milkColumns : greetingColumns) * 100 + '% '
      + (this.milk ? milkRows : rows) * 100 + '%';
    this.root.querySelector('.greeter')!.setAttribute('aria-label', `和 ${catNames[cat]} 打招呼`);
    this.root.querySelector('.change-cat b')!.textContent = catNames[cat];
    this.visible(!this.root.hidden);
  }

  visible(active: boolean) {
    this.root.hidden = !active;
    this.started = performance.now();
    this.tapped = -Infinity;
    this.paint();
  }

  private paint = () => {
    window.clearTimeout(this.timer);
    if (this.root.hidden || document.hidden) return;
    const now = performance.now();
    const frame = this.milk
      ? milkGreetAt(now - this.started, now - this.tapped, this.reduced.matches, this.asleep)
      : greetAt(now - this.started, now - this.tapped, this.reduced.matches);
    if (frame !== this.last) {
      this.last = frame;
      const columns = this.milk ? milkColumns : greetingColumns;
      const x = (frame % columns) / (columns - 1);
      const y = Math.floor(frame / columns) / ((this.milk ? milkRows : rows) - 1);
      this.cat.style.backgroundPosition = x * 100 + '% ' + y * 100 + '%';
    }
    if (!this.reduced.matches || now - this.tapped < 1050) {
      this.timer = window.setTimeout(this.paint, this.reduced.matches ? 1050 : 1000 / 30);
    }
  };
}

// Only cross between places. In particular, audio unlock, microphone access,
// countdowns and pause actions always run directly on the initiating gesture.
export class Crossing {
  private readonly cover = document.querySelector<HTMLElement>('.crossing')!;
  private readonly strips: HTMLElement[];
  private readonly emblem: HTMLElement;
  busy = false;

  constructor(private readonly reduced: MediaQueryList) {
    this.strips = Array.from({ length: 13 }, () => this.cover.appendChild(document.createElement('i')));
    this.emblem = this.cover.appendChild(document.createElement('b'));
  }

  async travel(swap: () => void | Promise<void>, reverse = false) {
    if (this.busy) return;
    if (this.reduced.matches || !this.cover.animate) return swap();
    this.busy = true;
    this.cover.hidden = false;
    const direction = reverse ? -1 : 1;
    const sweep = (open: boolean) => this.strips.map((strip, i) => {
      const off = `translateX(${(open ? 1 : -1) * direction * 101}%)`;
      return strip.animate({ transform: open ? ['none', off] : [off, 'none'] }, {
        duration: open ? 215 : 170, delay: Math.abs(i - 6) * 10,
        easing: 'cubic-bezier(.48,.05,.26,1)', fill: 'both',
      });
    });

    try {
      const close = sweep(false);
      this.emblem.animate([{ opacity: 0, scale: '.6' }, { opacity: 1, scale: '1' }],
        { duration: 150, delay: 100, fill: 'both' });
      await Promise.all(close.map(a => a.finished));
      // Do not hold the curtain indefinitely on a slow network. Every level
      // has its own loading and error panels, with a working way back.
      await Promise.race([swap(), new Promise(resolve => window.setTimeout(resolve, 720))]);
      this.emblem.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 135, fill: 'both' });
      await Promise.all(sweep(true).map(a => a.finished));
    } finally {
      this.cover.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
      this.cover.hidden = true;
      this.busy = false;
    }
  }
}

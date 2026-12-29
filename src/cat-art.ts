import { getSettings, type Cat } from './settings.ts';
import { milkCellWidth, milkColumns } from './milk-motion.ts';

const root = `${import.meta.env?.BASE_URL ?? './'}art/`;

export function catUrl(cat: Cat, asset: string) {
  return root + (cat === 'milk' ? 'milk/' : '') + asset + '.webp';
}

export function townTitle(cat: Cat) {
  return cat === 'milk' ? 'Milk的节奏小镇' : 'Mallow 的节奏小镇';
}

export function workshopTitle(cat: Cat) {
  return cat === 'milk' ? 'Milk 的夜灯工坊' : 'Mallow 的夜灯工坊';
}

export function greetingUrl(cat: Cat, textureLimit = Infinity) {
  const small = cat === 'milk' && (textureLimit < milkColumns * milkCellWidth ||
    (typeof window !== 'undefined' && Math.min(innerWidth, innerHeight) * devicePixelRatio < 540));
  return catUrl(cat, small ? 'greeting-small' : 'greeting');
}

// Keep the original pixel grid for Mallow. A 16:9 multiple lets each
// renderer keep the same camera and paw contacts at any backing size.
export function rasterWidth(cat: Cat, base: number, width = window.innerWidth,
                            height = window.innerHeight, dpr = window.devicePixelRatio) {
  if (cat !== 'milk') return base;
  const pixels = Math.min(width, height * 16 / 9) * dpr;
  return Math.max(base, Math.min(1920, Math.ceil(pixels / 16) * 16));
}

export function fitScene(ctx: CanvasRenderingContext2D, cat: Cat, logical: number, base = logical) {
  const width = rasterWidth(cat, base);
  if (ctx.canvas.width !== width) {
    ctx.canvas.width = width;
    ctx.canvas.height = width * 9 / 16;
    const scale = width / logical;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }
}

export async function decodeArt(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

// A stage only downloads the selected cat. Keep the old costume on screen
// until *all* the poses have decoded, including when paused on a judgement.
export class CatArt<T> {
  private active?: Cat;
  private cached = new Map<Cat, Promise<T>>();

  private readonly fetchArt: (cat: Cat) => Promise<T>;
  private readonly show: (cat: Cat, art: T) => void;

  constructor(fetchArt: (cat: Cat) => Promise<T>, show: (cat: Cat, art: T) => void) {
    this.fetchArt = fetchArt;
    this.show = show;
  }

  get current() { return this.active === getSettings().cat; }
  get skin(): Cat { return this.active ?? 'mallow'; }

  async prepare(cat: Cat) {
    if (this.active === cat) return () => {};
    let request = this.cached.get(cat);
    if (!request) {
      request = this.fetchArt(cat).catch(error => {
        this.cached.delete(cat);
        throw error;
      });
      this.cached.set(cat, request);
    }
    const art = await request;
    return () => {
      this.show(cat, art);
      this.active = cat;
    };
  }

  async load() {
    const apply = await this.prepare(getSettings().cat);
    apply();
  }
}

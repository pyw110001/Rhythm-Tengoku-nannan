import { SportsWorld } from './renderer.ts';
import { SPORTS, type Sport } from '../sports-rhythm.ts';
import { sportMotion } from '../sports-motion.ts';

const canvas = document.querySelector('canvas')!;
const nav = document.querySelector('nav')!;
const status = document.querySelector<HTMLElement>('#status')!;
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!;
const models: Record<Sport, string> = JSON.parse(document.querySelector('#models')!.textContent!);
const choices = document.querySelectorAll<HTMLButtonElement>('[data-scene]');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let sport: Sport = 'aerobics';
let world: SportsWorld | undefined;
let elapsed = 0, stamp = 0, generation = 0;
let auto = !reduced.matches, playing = !reduced.matches, dirty = true;
let x = 0, y = 0, zoom = 1, timeout = 0;
const pointers = new Map<number, { x: number; y: number }>();
const clamp = (n: number) => Math.max(-1, Math.min(1, n));

async function choose(name: Sport) {
  const ticket = ++generation;
  status.hidden = false;
  status.textContent = '加载场景…';
  canvas.dataset.ready = 'false';
  try {
    const bytes = Uint8Array.from(atob(models[name]), c => c.charCodeAt(0));
    const next = await SportsWorld.load(canvas, name, bytes.buffer);
    if (ticket !== generation) return next.dispose();
    world?.dispose();
    world = next;
    sport = name;
    elapsed = 0;
    stamp = 0;
    zoom = 1;
    pose(0, 0, auto);
    choices.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scene === name)));
    canvas.dataset.scene = name;
    status.hidden = true;
  } catch (e) {
    if (ticket === generation) status.textContent = '场景加载失败，请使用支持 WebGL 2 的浏览器。';
    console.error(e);
  }
}

function paint(now: number) {
  if (world && (dirty || playing)) {
    if (playing && stamp) elapsed += Math.min(100, now - stamp);
    const chart = SPORTS[sport];
    const ms = elapsed % chart.durationMs;
    const m = sportMotion(sport, { mode: 'play', ms, fromMs: 0, reduced: false, event: null });
    const t = elapsed / 1000;
    if (auto) { x = Math.sin(t * .39) * .83; y = Math.sin(t * .57) * .64; }
    if (world.render({ time: t, beat: m.beat, pulse: m.pulse, hit: m.pulse * .8, progress: ms / chart.durationMs,
        reduced: false }, { x, y, zoom })) canvas.dataset.ready = 'true';
    dirty = false;
  }
  stamp = now;
  requestAnimationFrame(paint);
}

function wake() {
  nav.classList.remove('idle');
  clearTimeout(timeout);
  timeout = window.setTimeout(() => nav.classList.add('idle'), 3000);
}
function pose(a = 0, b = 0, drift = false) {
  x = clamp(a); y = clamp(b); auto = drift;
  button('auto').setAttribute('aria-pressed', String(auto));
  dirty = true;
}
function pause() {
  playing = !playing;
  stamp = 0;
  button('play').textContent = playing ? '暂停' : '继续';
}
function reset() { zoom = 1; pose(); }
function full() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
}
function scale(amount: number) { zoom = Math.max(1, Math.min(1.45, zoom * amount)); dirty = true; }
function separation() {
  const [a,b] = Array.from(pointers.values());
  return b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 1;
}
canvas.onpointerdown = e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
};
canvas.onpointermove = e => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const before = separation();
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size > 1) scale(separation() / before);
  else pose(x - (e.clientX - prev.x) * 3 / canvas.clientWidth, y + (e.clientY - prev.y) * 3 / canvas.clientHeight);
};
canvas.onlostpointercapture = e => { pointers.delete(e.pointerId); };
canvas.ondblclick = reset;
canvas.onwheel = e => { e.preventDefault(); scale(Math.exp(-e.deltaY * .001)); };
button('auto').onclick = () => pose(x, y, !auto);
button('play').onclick = pause;
button('play').textContent = playing ? '暂停' : '继续';
button('reset').onclick = reset;
button('full').onclick = full;
document.onfullscreenchange = () => button('full').textContent = document.fullscreenElement ? '退出全屏' : '全屏';
choices.forEach(b => b.onclick = () => void choose(b.dataset.scene as Sport));
nav.addEventListener('click', e => { if (e.detail && e.target instanceof HTMLButtonElement) e.target.blur(); });
document.onpointermove = document.onpointerdown = wake;
document.onkeydown = e => {
  wake();
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) pause(); }
  if (e.code === 'Digit0') pose(0,0,true);
  if (e.code === 'Digit1' || e.code === 'ArrowLeft') pose(-1);
  if (e.code === 'Digit2' || e.code === 'ArrowRight') pose(1);
  if (e.code === 'Digit3' || e.code === 'ArrowUp') pose(0,1);
  if (e.code === 'ArrowDown') pose(0,-1);
  if (e.code === 'KeyR' || e.code === 'Digit4') reset();
  if (e.code === 'KeyF') full();
  if (e.code === 'KeyH') nav.hidden = !nav.hidden;
};
wake();
void choose(sport);
requestAnimationFrame(paint);

import { WorkshopAudio, playbackHint } from './audio.ts';
import { advancedControls, SceneGuide } from './scene-signals.ts';
import { difficultyMenu } from './menus.ts';
import { present, setCountingVisual, setHoldVisual } from './pocket.ts';
import { courseFor, review, unitAt, type Lesson } from './practice.ts';
import { drillButtons, drillProgress, reviewButton } from './practice-panel.ts';
import { BreathInput } from './breath.ts';
import {
  HillJudge, HILL_BEAT_MS, HILL_DURATION_MS, HILL_GOOD_MS, HILL_MISS_GRACE_MS, HILL_TURNS, hillTurnAt,
} from './hill-rhythm.ts';
import type { HillEvent } from './hill-rhythm.ts';
import { celebrating, flowerCue, idleFlower, reactionAt, resting, songReaction, windStrength } from './hill-motion.ts';
import { HillStage } from './hill-stage.ts';
import type { HillFrame } from './hill-stage.ts';
import { triggerPop } from './feedback.ts';
import { ratingFor, recordSceneBest, type Rating } from './score.ts';
import { getSettings, subscribeSettings, updateSettings, type Cat } from './settings.ts';
import { timingChart } from './timing-chart.ts';

type Phase = 'hidden' | 'loading' | 'title' | 'difficulty' | 'permission' | 'trial' | 'playing' | 'paused' | 'error' | 'result';
const CALIBRATION_DURATION_MS = 1500;
const micIcon = '<svg aria-hidden="true" viewBox="0 0 20 22"><rect x="6" y="1" width="8" height="13" rx="4" fill="currentColor"/><path d="M3 9v2a7 7 0 0 0 14 0V9M10 18v3M6 21h8" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const gearIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" shape-rendering="crispEdges"><path d="M10 1h4v3h2v1l2-2 3 3-2 2v2h4v4h-4v2l2 2-3 3-2-2h-2v4h-4v-4H8l-2 2-3-3 2-2v-2H1v-4h4V8L3 6l3-3 2 2h2z M9 9v6h6V9z"/></svg>';
const switcher = '<button type="button" class="scene-back" data-hill="exit">切换场景</button>';
const settingsBtn = `<button type="button" class="settings-trigger" data-hill="settings" aria-label="设置与延迟校准" title="设置与延迟校准">${gearIcon}</button>`;
const meter = `<div class="air-meter" aria-label="麦克风音量">${micIcon}<span><i></i></span></div>`;
const sensitivity = (high: boolean, hidden = false) => `<div class="hill-sensitivity" role="group" aria-label="麦克风灵敏度"${hidden ? ' hidden style="display:none"' : ''}>
  <span>麦克风灵敏度</span>
  <button type="button" data-hill="normal" aria-pressed="${!high}">标准</button>
  <button type="button" data-hill="high" aria-pressed="${high}">高</button>
</div>`;
const titleNote = (keyMode: boolean) => keyMode
  ? '<span class="key-rule">按键模式 · 空格或轻点吹气</span><span class="touch-rule">触屏模式 · 轻点吹气</span>'
  : `${micIcon} 麦克风模式 · 开始前先试吹一次`;
const modeToggleLabel = (keyMode: boolean) =>
  keyMode ? '按键/触屏模式 · 切回麦克风' : '麦克风模式 · 改用按键/触屏';
const modeToggle = (keyMode: boolean) =>
  `<button type="button" class="hill-mode-switch" data-hill="toggle-key-mode" aria-pressed="${keyMode}" data-mode="${keyMode ? 'key' : 'mic'}">${modeToggleLabel(keyMode)}</button>`;
const useKeyModeBtn = '<button type="button" class="hill-mode-switch" data-hill="use-key-mode" aria-pressed="false" data-mode="key">改用按键/触屏游玩</button>';
const trialWizard = (high: boolean) => `
  <div class="hill-trial-steps" aria-label="麦克风试吹步骤">
    <div class="hill-step" data-step="1" data-state="active">① 保持安静测量环境音</div>
    <div class="hill-step" data-step="2" data-state="pending">② 对着麦克风轻吹一次</div>
  </div>
  <div class="hill-cal-bar" role="progressbar" aria-label="环境音测量进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
    <i style="--progress:0"></i>
  </div>
  ${meter}
  ${sensitivity(high)}
  ${useKeyModeBtn}`;
const action = (id: string, label: string, gold = false) =>
  `<button type="button" class="wood-button${gold ? ' gold' : ''}" data-hill="${id}">${label}</button>`;
const back = action('title', '回到标题');
const board = (heading: string, detail: string, buttons: string, extra = '') =>
  `<section class="hill-board"><h1>${heading}</h1><p role="status">${detail}</p>${extra}
  <div class="hill-actions">${buttons}</div></section>`;

const hud = (lesson: Lesson, advanced: boolean) => `<button type="button" class="pause" data-hill="pause" aria-label="暂停" title="暂停（Esc）"><span></span></button>
  <div class="sky-score${advanced ? ' sport-score' : ''}"><span aria-hidden="true">✦</span> <b>0</b> / ${lesson.targets.length}${advanced ? '<small></small>' : ''}</div>
  ${lesson.selection === 'challenge' ? '' : '<div class="practice-progress"></div>'}
  <div class="hill-verdict" aria-hidden="true"></div>
  <div class="hill-count" aria-hidden="true"></div>
  <div class="baton"><div class="pulse-line">${meter}${advanced ? '' : '<div class="hill-beats"></div>'}</div>${advanced ? '' : '<strong></strong>'}</div>`;

export interface HillScoreSummary {
  score: number;
  rating: Rating;
  hits: number;
  perfect: number;
  good: number;
  miss: number;
  total: number;
  fc: boolean;
  ap: boolean;
}

export function hillScoreSummary(perfect: number, good: number, total: number): HillScoreSummary {
  const safeTotal = Math.max(0, Math.floor(Number.isFinite(total) ? total : 0));
  const safePerfect = Math.max(0, Math.min(safeTotal, Math.floor(Number.isFinite(perfect) ? perfect : 0)));
  const safeGood = Math.max(0, Math.min(safeTotal - safePerfect, Math.floor(Number.isFinite(good) ? good : 0)));
  const hits = safePerfect + safeGood;
  const miss = safeTotal - hits;
  const score = safeTotal === 0 ? 0 : Math.round(100000 * (safePerfect * 100 + safeGood * 70) / (100 * safeTotal));
  const rating = ratingFor(score);
  const fc = safeTotal > 0 && hits === safeTotal;
  const ap = safeTotal > 0 && safePerfect === safeTotal;
  return { score, rating, hits, perfect: safePerfect, good: safeGood, miss, total: safeTotal, fc, ap };
}

function hillScore(judge: HillJudge) {
  let hits = 0, combo = 0, best = 0;
  for (const event of judge.results) {
    if (!event) continue;
    if (event.verdict === 'miss') combo = 0;
    else {
      hits++;
      best = Math.max(best, ++combo);
    }
  }
  return { hits, combo, best };
}

export class HillGame {
  private readonly root: HTMLElement;
  private readonly goBack: () => void;
  private readonly reduced: MediaQueryList;
  private readonly onOpenSettings?: () => void;
  private readonly ui: HTMLElement;
  private readonly stage: HillStage;
  private readonly audio = new WorkshopAudio('hill');
  private readonly input = new BreathInput();
  private phase: Phase = 'hidden';
  private session?: AbortController;
  private preview?: AbortController;
  private raf = 0;
  private lastDraw = -Infinity;
  private judge = new HillJudge();
  private course = courseFor('hill');
  private lesson = this.course.challenge;
  private signals?: SceneGuide;
  private fromIndex = 0;
  private lastOnset = -Infinity;
  private holdingHit = false;
  private keyMode = false;
  private playingKeyMode = false;
  private keyHeld = false;
  private lastKeyWindMs = -Infinity;
  private lastVerdictKey = '';
  private trialStartedAt = 0;
  private highSensitivity = false;
  private trialSignal = 0;
  private timing?: { index: number; side: 'early' | 'late' };
  private detected = false;
  private tested = false;
  private lastEvent?: HillEvent;
  private points = 0;
  private lastTurn = -1;
  private resumePending = false;
  private ready = false;
  private frame: HillFrame = {
    turnIndex: -1, time: 0, dusk: 0, demo: -1, cue: idleFlower, trial: false, breath: 0, puff: Infinity, held: 0,
    reaction: resting, stars: 0, beat: 1, reduced: false,
  };

  constructor(root: HTMLElement, goBack: () => void, reduced: MediaQueryList, onOpenSettings?: () => void) {
    this.root = root;
    this.goBack = goBack;
    this.reduced = reduced;
    this.onOpenSettings = onOpenSettings;
    this.ui = root.querySelector<HTMLElement>('.hill-ui')!;
    this.stage = new HillStage(root.querySelector('canvas')!);
    this.syncKeyMode(getSettings().hillKeyMode);
    subscribeSettings(settings => {
      const prev = this.keyMode;
      this.syncKeyMode(settings.hillKeyMode);
      if (prev !== settings.hillKeyMode) this.onKeyModeChanged();
    });
    root.addEventListener('click', event => {
      const button = (event.target as Element).closest<HTMLButtonElement>('[data-hill]');
      const part = (event.target as Element).closest<HTMLElement>('[data-part]');
      if (part) return this.begin(this.course.parts[Number(part.dataset.part)], true);
      if (!button) return;
      switch (button.dataset.hill) {
        case 'exit': this.goBack(); break;
        case 'title': this.title(); break;
        case 'settings': this.onOpenSettings?.(); break;
        case 'preview': this.togglePreview(button); break;
        case 'load': void this.enter(); break;
        case 'practice': this.begin(this.course.practice); break;
        case 'test':
          this.stop();
          this.screen('difficulty', switcher + difficultyMenu('hill'));
          break;
        case 'easy':
        case 'advanced':
        case 'advanced-drill':
          this.course = courseFor('hill', button.dataset.hill !== 'easy');
          this.begin(button.dataset.hill === 'advanced-drill' ? this.course.practice : this.course.challenge, this.tested);
          break;
        case 'challenge': this.begin(this.course.challenge, true); break;
        case 'retry': void this.connect(this.resumePending); break;
        case 'toggle-key-mode':
          updateSettings({ hillKeyMode: !getSettings().hillKeyMode });
          break;
        case 'use-key-mode':
          updateSettings({ hillKeyMode: true });
          void this.connect(true);
          break;
        case 'high':
        case 'normal': {
          const mode = button.dataset.hill;
          this.highSensitivity = mode === 'high';
          this.input.setSensitivity(mode);
          this.ui.querySelectorAll<HTMLButtonElement>('.hill-sensitivity button').forEach(option => {
            option.setAttribute('aria-pressed', String(option === button));
          });
          break;
        }
        case 'start': void this.start(); break;
        case 'pause': this.interrupt(); break;
        case 'resume': void this.connect(true); break;
        case 'restart': this.begin(this.lesson, true); break;
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.phase !== 'hidden') this.schedule();
    });
  }

  private get hostStage(): HTMLElement | null {
    return this.root.parentElement;
  }

  private syncKeyMode(value = getSettings().hillKeyMode) {
    this.keyMode = value;
    if (this.hostStage) this.hostStage.dataset.hillKey = String(value);
  }

  private onKeyModeChanged() {
    if (this.phase === 'title' || this.phase === 'paused') {
      const note = this.ui.querySelector('.mic-note');
      if (note) note.innerHTML = titleNote(this.keyMode);
      const toggle = this.ui.querySelector<HTMLButtonElement>('[data-hill="toggle-key-mode"]');
      if (toggle) {
        toggle.setAttribute('aria-pressed', String(this.keyMode));
        toggle.dataset.mode = this.keyMode ? 'key' : 'mic';
        toggle.textContent = modeToggleLabel(this.keyMode);
      }
      const sens = this.ui.querySelector<HTMLElement>('.hill-sensitivity');
      if (sens) {
        sens.hidden = this.keyMode;
        sens.style.display = this.keyMode ? 'none' : '';
      }
    }
  }

  private setSongProgress(visible: boolean, ratio = 0) {
    const bar = this.hostStage?.querySelector<HTMLElement>('.song-progress');
    if (!bar) return;
    if (bar.hidden === visible) bar.hidden = !visible;
    const fill = bar.firstElementChild as HTMLElement | null;
    if (fill) {
      const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
      fill.style.setProperty('--progress', clamped.toFixed(4));
    }
  }

  async prepareCat(cat: Cat) {
    if (!this.ready) return;
    const apply = await this.stage.prepareCat(cat);
    return () => {
      apply();
      if (this.phase === 'paused') this.stage.draw(this.frame);
    };
  }

  async enter() {
    this.root.hidden = false;
    this.syncKeyMode();
    if (this.ready && this.stage.currentCat) return this.title();
    this.ready = false;
    this.screen('loading', switcher + board('蒲公英山丘', '正在准备花田…', ''));
    try {
      await this.stage.load();
      this.ready = true;
      if (this.phase === 'loading') this.title();
    } catch {
      if (this.phase === 'loading') this.screen('error', switcher + board('山丘暂时无法打开', '请检查网络后重试。', action('load', '重新加载', true)));
    }
  }

  leave() {
    this.stop();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.setSongProgress(false, 0);
    if (this.hostStage) {
      setCountingVisual(this.hostStage, false);
      setHoldVisual(this.hostStage, false);
    }
    this.root.hidden = true;
    this.screen('hidden', '');
  }

  private stop() {
    this.preview?.abort();
    this.preview = undefined;
    this.session?.abort();
    this.session = undefined;
    this.keyHeld = false;
    this.lastKeyWindMs = -Infinity;
    this.audio.stop();
    this.input.close();
  }

  private screen(phase: Phase, html: string) {
    this.phase = phase;
    this.root.dataset.phase = phase;
    this.ui.innerHTML = html;
    if (phase === 'hidden') return;
    this.syncKeyMode();
    this.setSongProgress(phase === 'playing', 0);
    present(this.root.parentElement!, phase, '蒲公英山丘', true);
    const focus = this.ui.querySelector<HTMLButtonElement>('.gold') ?? this.root.parentElement!;
    focus.focus({ preventScroll: true });
    this.schedule();
  }

  private title() {
    this.stop();
    this.syncKeyMode();
    this.resumePending = false;
    this.course = courseFor('hill');
    this.lesson = this.course.challenge;
    this.signals = undefined;
    this.tested = false;
    this.lastVerdictKey = '';
    delete this.root.dataset.difficulty;
    this.root.dataset.mode = 'title';
    this.fromIndex = 0;
    this.judge = new HillJudge();
    this.points = 0;
    this.lastEvent = undefined;
    this.lastOnset = -Infinity;
    this.holdingHit = false;
    this.frame.held = 0;
    this.frame.dusk = 0;
    this.screen('title', switcher + settingsBtn + '<div class="level-intro">' + board('蒲公英山丘', '举花时准备，花心亮起的那拍吹气。',
      action('practice', '开始练习', true) + action('test', '正式挑战'),
      `<div class="mic-note">${titleNote(this.keyMode)}</div>${modeToggle(this.keyMode)}`) +
      '<div class="hill-credit"><button type="button" data-hill="preview" aria-pressed="false">试听配乐</button> 蒲公英山丘 &nbsp;·&nbsp; Suno &nbsp;·&nbsp; 74 BPM</div></div>');
  }

  private togglePreview(button: HTMLButtonElement) {
    if (this.preview) {
      this.preview.abort();
      return;
    }
    const preview = this.preview = new AbortController();
    button.textContent = '停止试听';
    button.setAttribute('aria-pressed', 'true');
    preview.signal.addEventListener('abort', () => {
      this.preview = undefined;
      button.textContent = '试听配乐';
      button.setAttribute('aria-pressed', 'false');
    });
    this.audio.preview(preview.signal).then(() => preview.abort(), () => {
      if (!preview.signal.aborted) {
        preview.abort();
        button.textContent = '重新试听';
      }
    });
  }

  private failure(error: unknown, playback = false) {
    this.stop();
    const denied = error instanceof DOMException && error.name === 'NotAllowedError';
    const hint = playback ? playbackHint()
      : denied ? '允许浏览器使用麦克风，再点重试，或直接改用按键/触屏游玩。'
      : error instanceof DOMException && error.name === 'NotSupportedError' ? '请用 HTTPS 或本机地址访问，或改用按键/触屏游玩。'
      : '请检查麦克风连接和浏览器权限，或直接改用按键/触屏游玩。';
    const alt = !playback && !this.keyMode ? useKeyModeBtn : '';
    this.screen('error', switcher + board(playback ? '配乐无法播放' : denied ? '麦克风未获授权' : '未连接麦克风',
      hint, action('retry', '重试', true) + back, alt));
  }

  private begin(lesson: Lesson, tested = false) {
    this.lesson = lesson;
    this.root.dataset.mode = lesson.selection === 'challenge' ? 'challenge' : 'practice';
    this.fromIndex = lesson.first;
    this.root.dataset.difficulty = this.course.advanced ? 'advanced' : 'easy';
    this.judge = new HillJudge(lesson.first, lesson.until, this.course.advanced);
    this.points = 0;
    this.frame.dusk = lesson.startMs / HILL_DURATION_MS;
    void this.connect(tested);
  }

  private async connect(resume: boolean) {
    this.stop();
    this.syncKeyMode();
    const session = this.session = new AbortController();
    this.resumePending = resume;
    this.detected = false;
    this.lastOnset = -Infinity;
    this.holdingHit = false;
    this.frame.held = 0;
    this.lastEvent = undefined;
    if (this.keyMode) {
      this.screen('permission', switcher + board('蒲公英山丘', '正在准备音乐…', back));
      try {
        await this.audio.unlock();
        if (session.signal.aborted) return;
        if (document.hidden) return this.interrupt();
        return this.start();
      } catch (error) {
        if (!session.signal.aborted) this.failure(error, true);
      }
      return;
    }
    this.screen('permission', switcher + board('连接麦克风', '仅在本机检测吹气，不保存录音。', back, useKeyModeBtn));
    let playback = true;
    try {
      await this.audio.unlock();
      if (session.signal.aborted) return;
      playback = false;
      await this.input.open(this.audio.inputContext, session.signal);
      if (session.signal.aborted) return;
      if (document.hidden) return this.interrupt();
      if (resume) return this.start();
      playback = true;
      await this.audio.prepareMusic();
      if (session.signal.aborted) return;
      // The reference is the actual recording at game volume, never a cue tone.
      this.preview = new AbortController();
      void this.audio.preview(this.preview.signal).catch(() => {});
      this.trialStartedAt = performance.now();
      this.trialSignal = 0;
      this.screen('trial', switcher + board('试吹蒲公英', '先安静听一小段，正在测量环境音…',
        action('start', this.lesson.selection === 'challenge' ? '正式挑战' : '开始练习', true) + back,
        trialWizard(this.highSensitivity)));
      this.ui.querySelector<HTMLButtonElement>('[data-hill="start"]')!.disabled = true;
    } catch (error) {
      if (!session.signal.aborted) this.failure(error, playback);
    }
  }

  private async start() {
    const session = this.session;
    if (!session || session.signal.aborted) return;
    this.preview?.abort();
    this.preview = undefined;
    this.screen('permission', board('蒲公英山丘', '准备接拍…', back));
    try {
      const music = await this.audio.prepareMusic();
      if (session.signal.aborted) return;
      if (document.hidden) return this.interrupt();
      this.tested = true;
      this.playingKeyMode = this.keyMode;
      this.keyHeld = false;
      this.lastKeyWindMs = -Infinity;
      this.lastVerdictKey = '';
      this.judge.rewind(this.fromIndex);
      this.lastTurn = -1;
      this.timing = undefined;
      this.lastEvent = undefined;
      this.lastOnset = -Infinity;
      this.holdingHit = false;
      this.frame.held = 0;
      this.audio.play(music, { sourceStartMs: 0, durationMs: this.lesson.endMs }, this.startMs);
      this.resumePending = true;
      this.screen('playing', hud(this.lesson, this.course.advanced));
      this.signals = this.course.advanced ? new SceneGuide(this.lesson.notes, this.startMs,
        HILL_BEAT_MS, HILL_GOOD_MS + HILL_MISS_GRACE_MS) : undefined;
      if (this.signals) advancedControls(this.root.parentElement!, 'hill');
      this.showScore();
    } catch (error) {
      if (!session.signal.aborted) this.failure(error, true);
    }
  }

  private get startMs() {
    return this.fromIndex ? HILL_TURNS[this.fromIndex].startMs : 0;
  }

  tap(stamp: number): void {
    if (this.phase !== 'playing' || !this.playingKeyMode) return;
    if (!this.audio.running) return this.interrupt();
    const rawMs = this.audio.position(stamp);
    if (rawMs < this.startMs || rawMs >= this.lesson.endMs) return;
    const offset = getSettings().offsetMs;
    const at = rawMs - offset;
    const settled = this.judge.advance(at, this.lastKeyWindMs);
    if (settled) this.resolve(settled, offset);
    this.lastOnset = Number.isFinite(stamp) ? stamp : performance.now();
    this.keyHeld = true;
    this.lastKeyWindMs = at;
    const event = this.judge.blow(at);
    this.audio.playPuff(!!event);
    const turn = hillTurnAt(at);
    const side = this.judge.timing(at);
    this.timing = side ? { index: turn.index, side } : undefined;
    this.holdingHit = !!event;
    if (event && !this.judge.sustain.pending) this.resolve(event, offset);
  }

  release(stamp: number): void {
    if (!this.keyHeld) return;
    this.keyHeld = false;
    if (this.phase === 'playing' && this.playingKeyMode && this.audio.running) {
      const relAt = this.audio.position(stamp) - getSettings().offsetMs;
      if (Number.isFinite(relAt)) this.lastKeyWindMs = Math.max(this.lastKeyWindMs, relAt);
    }
  }

  private renderPaused() {
    const title = (this.course.advanced ? '进阶 · ' : '') + (this.lesson.selection === 'challenge' ? '已暂停' : '练习暂停');
    const extras = modeToggle(this.keyMode) + sensitivity(this.highSensitivity, this.keyMode);
    this.screen('paused', settingsBtn + board(title, `倒数四拍，从第 ${this.fromIndex + 1} 句继续`,
      action('resume', '继续', true) + action('restart', '重开') + back, extras));
  }

  interrupt() {
    this.preview?.abort();
    if (this.phase === 'playing') {
      this.fromIndex = unitAt(this.course, this.lesson, Math.max(this.startMs, this.audio.position()));
    } else if (this.phase === 'trial' || this.phase === 'permission') {
      if (!this.resumePending) return this.title();
    } else return;
    this.stop();
    this.renderPaused();
  }

  escape() {
    if (this.phase === 'playing') return this.interrupt();
    if (this.phase === 'title' && this.preview) return this.preview.abort();
    if (this.phase === 'title' || !this.ready) return this.goBack();
    if (this.phase === 'paused') return void this.connect(true);
    this.title();
  }

  key(event: KeyboardEvent) {
    if (this.phase === 'hidden' || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement | null;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
        || target?.closest('.settings-backdrop')) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      if (!event.repeat) this.escape();
      return;
    }
    if (event.code === 'KeyR' && (this.phase === 'paused' || this.phase === 'result')) {
      event.preventDefault();
      if (!event.repeat) this.begin(this.lesson, true);
      return;
    }
    if (event.code === 'Space' && !(target instanceof HTMLButtonElement)
        && ['title', 'difficulty', 'paused', 'result', 'error'].includes(this.phase)) {
      event.preventDefault();
      if (!event.repeat) this.ui.querySelector<HTMLButtonElement>('.gold')?.click();
    }
  }

  private finish() {
    this.stop();
    const { firstNote, selection, targets } = this.lesson;
    const practicing = selection !== 'challenge';
    const report = review(this.course, this.lesson, this.judge.results.slice(firstNote, firstNote + targets.length));
    const { hits, perfect } = report;
    const total = targets.length;
    const summary = hillScoreSummary(perfect, hits - perfect, total);
    const title = (this.course.advanced ? '进阶 · ' : '') + (practicing ? '练习完成' : summary.fc ? '星座点亮了' : '山丘的星光');
    const actions = practicing
      ? action(this.course.advanced ? 'challenge' : 'test', '正式挑战', true) + action('restart', '再练一次')
      : action('restart', '再挑战', true) + reviewButton(report);
    if (practicing) {
      this.screen('result', board(title,
        `点亮 ${summary.hits} / ${summary.total} 颗星${this.course.advanced ? ' · 最高连击 ' + hillScore(this.judge).best + '<br>' : ' · '}完美 ${summary.perfect} · 良好 ${summary.good} · 漏拍 ${summary.miss}`,
        actions + back, drillButtons(report)));
      return;
    }
    const { best, improved } = recordSceneBest('hill', this.course.advanced ? 'advanced' : 'easy', summary.score, summary.fc, summary.ap);
    const bestBadge = improved
      ? '<span class="report-new-best">✦ 个人新纪录</span>'
      : `<span class="report-best">个人最佳 <b>${best.score}</b></span>`;
    const comboText = this.course.advanced ? ` · 最高连击 ${hillScore(this.judge).best}` : '';
    const unified = `<section class="unified-report" aria-label="挑战成绩">
      <strong class="report-rating" data-rating="${summary.rating}" aria-label="评级 ${summary.rating}">${summary.rating}</strong>
      <div class="report-meta">
        <strong class="sport-points" aria-label="得分 ${summary.score}">${summary.score}</strong>
        ${bestBadge}
        <span class="report-best">✦ 点亮 <b>${summary.hits} / ${summary.total}</b> 颗星${comboText}</span>
      </div>
      ${timingChart(report.bins, report.windowMs)}
    </section>`;
    this.screen('result', board(title,
      `完美 ${summary.perfect} · 良好 ${summary.good} · 漏拍 ${summary.miss}`,
      actions + back, unified));
  }

  private schedule() {
    if (this.ready && !this.raf && !document.hidden && this.phase !== 'hidden' && this.phase !== 'paused') {
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number) => {
    this.raf = 0;
    // Leave the last painted pose and airborne seeds on the canvas while paused.
    if (this.phase === 'hidden' || this.phase === 'paused' || document.hidden) return;
    const live = this.phase === 'playing' || this.phase === 'trial';
    if (live || now - this.lastDraw > 32) {
      const elapsedMs = now - this.lastDraw;
      this.lastDraw = now;
      const f = this.frame;
      f.time = now;
      f.turnIndex = -1;
      f.reduced = this.reduced.matches;
      f.reaction = resting;
      f.sustaining = false;
      f.signals = undefined;
      f.demo = -1;
      f.puff = Infinity;
      f.cue = idleFlower;
      f.trial = this.phase === 'trial';
      if (!live) f.breath = 0;
      f.beat = 1;
      if (live) {
        if (!this.audio.running) return this.interrupt();
        const measuredAt = performance.now();
        const playing = this.phase === 'playing';
        const meterEl = this.ui.querySelector<HTMLElement>('.air-meter');
        if (playing && this.playingKeyMode) {
          const ms = this.audio.position(measuredAt);
          const offset = getSettings().offsetMs;
          const judgeMs = ms - offset;
          if (this.keyHeld) this.lastKeyWindMs = judgeMs;
          const sample = {
            level: this.keyHeld ? 0.85 : 0,
            wind: this.keyHeld ? 0.9 : 0,
            active: this.keyHeld,
            lastWindMs: this.keyHeld ? judgeMs : this.lastKeyWindMs,
          };
          meterEl?.style.setProperty('--air', String(sample.level));
          f.puff = measuredAt - this.lastOnset;
          if (!sample.active) this.holdingHit = false;
          if (this.holdingHit) f.held = Math.min(1200, f.puff);
          f.breath = windStrength(f.breath, elapsedMs, sample.wind, sample.active);
          meterEl?.classList.toggle('caught', f.puff < 480 || sample.active);
          this.playFrame(ms, sample.lastWindMs, offset);
        } else {
          const sample = this.input.sample(measuredAt);
          if (sample.ended) {
            if (playing) this.fromIndex = unitAt(this.course, this.lesson, Math.max(this.startMs, this.audio.position()));
            return this.failure(new DOMException('麦克风已断开', 'NotFoundError'));
          }
          const ms = playing ? this.audio.position(measuredAt) : measuredAt;
          meterEl?.style.setProperty('--air', String(sample.level));
          if (sample.onsetMs !== null && (!playing || ms >= this.startMs && ms < this.lesson.endMs)) {
            this.lastOnset = sample.onsetMs;
            const at = playing ? this.audio.position(sample.onsetMs) : 0;
            const event = playing ? this.judge.blow(at) : null;
            this.audio.playPuff(!!event);
            if (playing) {
              const turn = hillTurnAt(at);
              const side = this.judge.timing(at);
              this.timing = side ? { index: turn.index, side } : undefined;
            }
            this.holdingHit = !playing || !!event;
            if (event && !this.judge.sustain.pending) this.resolve(event);
            else if (!playing) this.detected = true;
          }
          f.puff = measuredAt - this.lastOnset;
          // A second, unscored puff cannot pull the first cloud of seeds back.
          if (!sample.active) this.holdingHit = false;
          if (this.holdingHit) f.held = Math.min(1200, f.puff);
          f.breath = windStrength(f.breath, elapsedMs, sample.wind, sample.active);
          meterEl?.classList.toggle('caught', f.puff < 480 || sample.active);
          if (playing) {
            const lastWind = sample.lastWindMs;
            this.playFrame(ms, lastWind === undefined ? -Infinity : this.audio.position(lastWind), 0);
          } else {
            const calProgress = sample.calibrated ? 1 : Math.max(0, Math.min(1, (now - this.trialStartedAt) / CALIBRATION_DURATION_MS));
            const calFill = this.ui.querySelector<HTMLElement>('.hill-cal-bar i');
            if (calFill) calFill.style.setProperty('--progress', calProgress.toFixed(3));
            const calBar = this.ui.querySelector<HTMLElement>('.hill-cal-bar');
            if (calBar) calBar.setAttribute('aria-valuenow', String(Math.round(calProgress * 100)));
            const step1 = this.ui.querySelector<HTMLElement>('.hill-step[data-step="1"]');
            const step2 = this.ui.querySelector<HTMLElement>('.hill-step[data-step="2"]');
            const s1State = sample.calibrated ? 'done' : 'active';
            const s2State = !sample.calibrated ? 'pending' : this.detected ? 'done' : 'active';
            if (step1 && step1.dataset.state !== s1State) step1.dataset.state = s1State;
            if (step2 && step2.dataset.state !== s2State) step2.dataset.state = s2State;
            if (sample.calibrated) {
              this.preview?.abort();
              this.preview = undefined;
              const message = this.ui.querySelector('p')!;
              this.trialSignal = Math.max(this.trialSignal, sample.level);
              const hint = this.detected ? (this.course.advanced ? '吹到了！花亮就短吹，遇风车就吹到花开。' : '吹到了！接下来，花心一亮就吹。')
                : now - this.trialStartedAt < 5500 ? '对着麦克风轻吹，试吹不用跟拍。'
                : this.trialSignal < .02 ? '没有收到声音，请检查麦克风是否静音。'
                : this.highSensitivity ? '靠近麦克风，试着吹长一点。' : '没吹动？把灵敏度调高再试一次。';
              if (message.textContent !== hint) message.textContent = hint;
              this.ui.querySelector<HTMLButtonElement>('[data-hill="start"]')!.disabled = !this.detected;
              f.reaction = reactionAt(f.puff);
            }
          }
        }
      } else if (this.phase === 'result' && this.points === this.lesson.targets.length) {
        f.reaction = celebrating;
      }
      f.stars = this.points;
      this.stage.draw(f);
    }
    this.schedule();
  };

  private resolve(event: HillEvent, offset = 0) {
    this.lastEvent = offset ? { ...event, timeMs: event.timeMs + offset } : event;
    this.showScore();
  }

  private showScore() {
    const { hits, combo } = hillScore(this.judge);
    this.points = hits;
    this.ui.querySelector('.sky-score b')!.textContent = String(hits);
    const streak = this.ui.querySelector('.sky-score small');
    if (streak) streak.textContent = combo > 1 ? combo + ' COMBO' : '';
  }

  private playFrame(ms: number, lastWindMs: number, offset = 0) {
    const f = this.frame;
    const turn = HILL_TURNS[unitAt(this.course, this.lesson, Math.max(this.startMs, ms))];
    const first = this.judge.notes.findIndex(n => n.atMs === turn.targetMs);
    const second = this.judge.notes[first].run === 2 ? this.judge.notes[first + 1] : undefined;
    f.turnIndex = turn.index;
    f.time = ms;
    const elapsed = ms - this.startMs;
    const counting = elapsed < 0;
    f.dusk = Math.max(0, ms / HILL_DURATION_MS);
    const result = this.judge.advance(ms - offset, lastWindMs);
    if (result) this.resolve(result, offset);
    f.sustaining = !!this.judge.sustain.pending;
    f.signals = this.signals?.sample(ms, this.judge.sustain, offset);
    this.setSongProgress(true, this.lesson.endMs > 0 ? ms / this.lesson.endMs : 0);
    if (this.hostStage) {
      setCountingVisual(this.hostStage, counting);
      setHoldVisual(this.hostStage, f.signals?.prop?.state === 'hold', f.signals?.prop?.progress ?? 0);
    }
    if (ms >= this.lesson.endMs) return this.finish();

    const markers = f.signals ? null : this.ui.querySelector('.hill-beats');
    if (this.lastTurn !== turn.index) {
      this.lastTurn = turn.index;
      const progress = this.ui.querySelector('.practice-progress');
      if (progress) progress.textContent = drillProgress(this.course, this.lesson, turn.index);
      if (markers) markers.innerHTML = turn.beats.map((b) =>
        `<i class="${b === turn.targetMs || b === second?.atMs ? 'target' : b < turn.targetMs ? 'cat' : 'rest'}"></i>`).join('');
    }
    const dots = markers?.children;
    let beat = -1;
    turn.beats.forEach((time, i) => {
      if (ms >= time) beat = i;
      if (!dots) return;
      dots[i].classList.toggle('lit', ms >= time);
      if ((time === turn.targetMs || time === second?.atMs) && this.lesson.selection !== 'challenge') {
        const result = this.judge.results[time === turn.targetMs ? first : first + 1];
        dots[i].classList.toggle('missed', result?.verdict === 'miss');
        dots[i].classList.toggle('caught', !!result && result.verdict !== 'miss');
      }
    });
    if (beat >= 0) {
      f.beat = (ms - turn.beats[beat]) / ((turn.beats[beat + 1] ?? turn.endMs) - turn.beats[beat]);
    }
    f.demo = ms - turn.startMs;
    // Reopen the flower on the second accent without restarting the cat's demo.
    const repeat = second && ms >= second.atMs - HILL_BEAT_MS * .59;
    const target = repeat ? second.atMs : turn.targetMs;
    const event = this.lastEvent;
    const previousPuff = repeat && event && event.timeMs < target - HILL_GOOD_MS;
    const reaction = f.reaction = previousPuff ? resting : songReaction(event, ms);
    f.cue = flowerCue(ms, repeat ? { ...turn, targetMs: target, handoffMs: target - HILL_BEAT_MS * .59 } : turn, reaction);
    const verdict = this.ui.querySelector<HTMLElement>('.hill-verdict')!;
    const showing = !!(event && reaction.face && reaction.age < 1800);
    const timing = this.timing?.index === turn.index && f.puff < 740 ? this.timing.side : null;
    const word = timing ? (timing === 'early' ? '早了' : '晚了') : showing ? event.verdict.toUpperCase() : '';
    let subHtml = '';
    let subKey = '';
    if (!timing && showing && event.verdict === 'good') {
      const rounded = Math.round(event.deltaMs);
      if (rounded !== 0) {
        const side = rounded < 0 ? 'fast' : 'slow';
        const label = rounded < 0 ? `早 ${rounded} ms` : `晚 +${rounded} ms`;
        subHtml = `<span class="verdict-sub" data-side="${side}">${label}</span>`;
        subKey = `${side}:${rounded}`;
      }
    }
    const grade = timing ? 'timing' : word;
    const verdictKey = word ? `${grade}|${subKey}|${timing ? Math.round(this.lastOnset) : Math.round(event?.timeMs ?? 0)}` : '';
    if (this.lastVerdictKey !== verdictKey) {
      this.lastVerdictKey = verdictKey;
      verdict.dataset.grade = grade;
      if (!word) verdict.textContent = '';
      else if (subHtml) verdict.innerHTML = `${word}${subHtml}`;
      else verdict.textContent = word;
      if (word) triggerPop(verdict, grade === 'PERFECT' ? 1.2 : 1.13, 170);
    }
    const count = this.ui.querySelector('.hill-count')!;
    const number = counting ? String(Math.min(4, Math.ceil(-elapsed / HILL_BEAT_MS))) : '';
    if (count.textContent !== number) count.textContent = number;
    if (f.signals) return;
    const hint = this.ui.querySelector('.baton strong')!;
    const verb = this.playingKeyMode ? '轻点' : '轻吹';
    const restLabel = turn.beats.length === 4 ? '歇一拍' : '休息一下';
    const prepare = this.lesson.selection === 'challenge' ? '准备接拍' :
      turn.beats.length === 4 ? `短句 · 第三拍${verb}` : `长句 · 第五拍${verb}`;
    const label = counting ? prepare : showing || ms > target + HILL_GOOD_MS ? restLabel
      : ms >= target ? verb : ms >= turn.handoffMs ? `下一拍，${verb}`
        : this.lesson.selection === 'challenge' ? '看猫猫示范' : prepare;
    if (hint.textContent !== label) hint.textContent = label;
  }
}

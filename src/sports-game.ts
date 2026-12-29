import './sports.css';
import { advancedControls, SceneGuide } from './scene-signals.ts';
import { difficultyMenu } from './menus.ts';
import { present, setCountingVisual, setHoldVisual } from './pocket.ts';
import { WorkshopAudio, playbackHint } from './audio.ts';
import { COUNT_IN_BEATS } from './rhythm.ts';
import { SPORTS, SPORT_GOOD_MS, sportDownbeat, SportJudge, type Sport, type SportChart, type SportEvent } from './sports-rhythm.ts';
import { SportsStage } from './sports-stage.ts';
import { courseFor, review, unitAt, type Course, type Lesson } from './practice.ts';
import { drillButtons, drillProgress, reviewButton, trainingGuide } from './practice-panel.ts';
import { formatSignedMs, subscribeSettings, type Cat } from './settings.ts';
import { ratingFor, recordSceneBest } from './score.ts';
import { triggerPop } from './feedback.ts';
import { timingChart } from './timing-chart.ts';

const games = {
  aerobics: { name: '肉垫节拍操', rule: '伙伴拍一、二，你接三、四。' },
  ski: { name: '极光雪道', rule: '看准旗门，第二、四拍转弯。' },
  surf: { name: '芒果湾冲浪', rule: '跟着浪头，在第三拍起跳。' },
};
const feedback = { perfect: 'PERFECT', good: 'GOOD', miss: 'MISS', extra: '多按' };
const FEEDBACK_MS = 610;
const gearIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M10 2h4v2.3a7.8 7.8 0 0 1 2 .8l1.6-1.6 2.8 2.8-1.6 1.6c.3.6.6 1.3.8 2H22v4h-2.3a7.8 7.8 0 0 1-.8 2l1.6 1.6-2.8 2.8-1.6-1.6a7.8 7.8 0 0 1-2 .8V22h-4v-2.3a7.8 7.8 0 0 1-2-.8l-1.6 1.6-2.8-2.8 1.6-1.6a7.8 7.8 0 0 1-.8-2H2v-4h2.3a7.8 7.8 0 0 1 .8-2L3.5 6.3l2.8-2.8 1.6 1.6c.6-.3 1.3-.6 2-.8V2Zm2 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z"/></svg>';
const switcher = '<button class="scene-back" type="button" data-sport-action="exit">切换场景</button>';
const settingsTrigger = `<button type="button" class="settings-trigger" data-sport-action="settings" aria-label="设置与校准" title="设置与校准">${gearIcon}</button>`;
const button = (action: string, text: string, primary = false, flex?: number) =>
  `<button type="button" class="wood-button${primary ? ' gold' : ''}" data-sport-action="${action}"${flex ? ` style="flex:${flex}"` : ''}>${text}</button>`;
const menu = (heading: string, body: string, actions = '') => `
  <section class="hill-board sport-board" aria-label="${heading}">
    <h1>${heading}</h1>${body}
    ${actions && `<div class="hill-actions">${actions}</div>`}
  </section>`;

type Phase = 'hidden' | 'loading' | 'title' | 'difficulty' | 'starting' | 'playing' | 'paused' | 'result' | 'error';

// Rebuild the streak after a seek, including extra taps between two scored beats.
function totals(judge: SportJudge) {
  const events = judge.results.filter((e): e is SportEvent => e !== null)
    .concat(judge.extras).sort((a, b) => a.timeMs - b.timeMs);
  let combo = 0, best = 0, perfect = 0, good = 0;
  for (const { verdict } of events) {
    if (verdict === 'perfect') perfect++;
    if (verdict === 'good') good++;
    combo = verdict === 'perfect' || verdict === 'good' ? combo + 1 : 0;
    best = Math.max(combo, best);
  }
  const hits = perfect + good;
  const extra = judge.extras.length;
  const earned = Math.max(0, perfect * 100 + good * 70 - extra * 50);
  const score = Math.round(1000 * earned / judge.results.length);
  return { hits, perfect, good, extra, combo, best, score };
}

export class SportsGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ui: HTMLElement;
  private readonly tracks: Partial<Record<SportChart['track'], WorkshopAudio>> = {};
  private phase: Phase = 'hidden';
  private stage?: SportsStage;
  private sport!: Sport;
  private chart!: SportChart;
  private course!: Course;
  private lesson!: Lesson;
  private guide?: HTMLElement;
  private signals?: SceneGuide;
  private progress?: HTMLElement;
  private songPosition?: HTMLProgressElement;
  private songProgressEl?: HTMLElement;
  private stageProgress?: HTMLElement;
  private preview?: AbortController;
  private judge!: SportJudge;
  private audio!: WorkshopAudio;
  private attempt = 0;
  private raf = 0;
  private idleStart = 0;
  private lastDraw = -Infinity;
  private fromMs = 0;
  private offset = 0;
  private lastCombo = 0;
  private event: SportEvent | null = null;
  private verdict!: HTMLElement;
  private count!: HTMLElement;
  private tally!: HTMLElement;
  private streak!: HTMLElement;

  constructor(private host: HTMLElement, private exit: () => void,
              private reducedMotion: MediaQueryList, private getOffset: () => number,
              private onOpenSettings?: () => void) {
    host.innerHTML = '<canvas width="640" height="360" aria-hidden="true"></canvas><div class="sport-ui"></div>';
    this.canvas = host.querySelector('canvas')!;
    this.ui = host.querySelector<HTMLElement>('.sport-ui')!;
    this.ui.addEventListener('click', event => {
      const target = (event.target as Element).closest<HTMLButtonElement>('[data-sport-action]');
      const part = (event.target as Element).closest<HTMLElement>('[data-part]');
      if (part) return void this.start(this.course.parts[Number(part.dataset.part)]);
      switch (target?.dataset.sportAction) {
        case 'exit': this.exit(); break;
        case 'load': this.enter(this.sport); break;
        case 'title': this.title(); break;
        case 'preview': this.togglePreview(target); break;
        case 'settings': this.onOpenSettings?.(); break;
        case 'practice': void this.start(this.course.practice); break;
        case 'start': this.screen('difficulty', difficultyMenu(this.sport)); break;
        case 'easy':
        case 'advanced':
        case 'advanced-drill':
          this.course = courseFor(this.sport, target.dataset.sportAction !== 'easy');
          void this.start(target.dataset.sportAction === 'advanced-drill' ? this.course.practice : this.course.challenge);
          break;
        case 'challenge': void this.start(this.course.challenge); break;
        case 'restart': void this.start(this.lesson); break;
        case 'resume': void this.start(this.lesson, true); break;
        case 'pause': this.interrupt(); break;
      }
    });
    subscribeSettings(settings => {
      if (this.phase === 'hidden') return;
      this.offset = settings.offsetMs;
      const formatted = formatSignedMs(settings.offsetMs);
      this.ui.querySelectorAll<HTMLElement>('[data-offset-readout]').forEach(el => {
        el.textContent = formatted;
      });
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.schedule();
    });
    reducedMotion.addEventListener('change', () => this.schedule());
  }

  prepareCat(cat: Cat) { return this.stage?.prepareCat(cat); }

  enter(sport: Sport) {
    this.leave();
    this.sport = sport;
    this.chart = SPORTS[sport];
    this.audio = this.tracks[this.chart.track] ??= new WorkshopAudio(this.chart.track);
    this.host.dataset.sport = sport;
    this.host.setAttribute('aria-label', games[sport].name);
    this.host.hidden = false;
    this.canvas.hidden = false;
    this.screen('loading', menu(games[sport].name, '<p role="status">正在布置场地…</p>'));
    return this.load(sport, this.attempt);
  }

  private async load(sport: Sport, attempt: number) {
    try {
      const stage = new SportsStage(this.canvas, sport);
      await stage.load();
      if (attempt !== this.attempt) return stage.dispose();
      this.stage = stage;
      this.title();
    } catch {
      if (attempt !== this.attempt) return;
      this.canvas.hidden = true;
      this.screen('error', menu('场地暂时无法打开', '<p>请检查网络后重试。</p>', button('load', '重新加载', true)));
    }
  }

  leave() {
    this.attempt++;
    this.stopPreview();
    this.audio?.stop();
    this.stage?.dispose();
    this.stage = undefined;
    this.signals = this.guide = this.progress = undefined;
    this.songPosition = undefined;
    const wasActive = this.phase !== 'hidden';
    this.host.hidden = true;
    this.screen('hidden', '');
    if (wasActive) {
      if (this.songProgressEl) this.songProgressEl.hidden = true;
      this.setStageProgress(0);
      const stageEl = this.host.parentElement;
      if (stageEl) {
        setCountingVisual(stageEl, false);
        setHoldVisual(stageEl, false);
      }
    }
    this.songProgressEl = this.stageProgress = undefined;
  }

  private stopPreview() {
    this.preview?.abort();
    this.preview = undefined;
  }

  private togglePreview(button: HTMLButtonElement) {
    if (this.preview) {
      this.preview.abort();
      return;
    }
    const preview = this.preview = new AbortController();
    button.textContent = '停止';
    button.setAttribute('aria-pressed', 'true');
    preview.signal.addEventListener('abort', () => {
      if (this.preview === preview) this.preview = undefined;
      button.textContent = '试听';
      button.setAttribute('aria-pressed', 'false');
    }, { once: true });
    this.audio.preview(preview.signal).then(() => {
      if (!preview.signal.aborted) preview.abort();
    }, () => {
      if (!preview.signal.aborted) {
        preview.abort();
        button.textContent = '重试';
      }
    });
  }

  private setStageProgress(ratio: number) {
    if (!this.stageProgress) return;
    const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
    const value = clamped.toFixed(4);
    if (this.stageProgress.style.getPropertyValue('--progress') !== value) {
      this.stageProgress.style.setProperty('--progress', value);
    }
  }

  key(event: KeyboardEvent) {
    if (this.phase === 'hidden' || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement | null;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
        || target?.closest('.settings-backdrop')) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      if (event.repeat) return;
      if (this.phase === 'playing' || this.phase === 'starting') this.interrupt();
      else if (this.phase === 'paused') void this.start(this.lesson, true);
      else if (this.phase === 'title' && this.preview) this.stopPreview();
      else if (this.phase === 'title' || !this.stage) this.exit();
      else this.title();
    } else if (event.code === 'KeyR' && (this.phase === 'paused' || this.phase === 'result')) {
      event.preventDefault();
      if (event.repeat) return;
      void this.start(this.lesson);
    } else if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      if (event.repeat) return;
      if (this.phase !== 'playing') this.ui.querySelector<HTMLButtonElement>('.gold')?.click();
    }
  }

  private screen(phase: Phase, markup: string) {
    this.stopPreview();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.phase = phase;
    this.host.dataset.phase = phase;
    const canSwitch = phase !== 'playing' && phase !== 'hidden';
    this.ui.innerHTML = (canSwitch ? switcher : '') + markup;
    if (phase === 'hidden') return;
    this.songProgressEl = this.host.parentElement?.querySelector<HTMLElement>(':scope > .song-progress') ?? undefined;
    this.stageProgress = this.songProgressEl?.querySelector<HTMLElement>('i') ?? undefined;
    if (this.songProgressEl) this.songProgressEl.hidden = phase !== 'playing';
    if (phase !== 'playing') this.setStageProgress(0);
    present(this.host.parentElement!, phase, games[this.sport].name);
    const focus = this.ui.querySelector<HTMLButtonElement>('.gold') ?? this.host.parentElement!;
    focus.focus({ preventScroll: true });
    this.idleStart = performance.now();
    this.lastDraw = -Infinity;
    this.schedule();
  }

  private title() {
    this.stopPreview();
    const { name, rule } = games[this.sport];
    const { beats, targets, track, beatMs } = this.chart;
    const steps = beats.slice(0, 4).map((beat, i) =>
      `<b${targets.includes(beat) ? ' class="accent"' : ''}>${i + 1}</b>`).join('');
    const song = track === 'hill' ? '蒲公英山丘' : games[track].name;
    const tempo = track === 'hill' ? 'BPM' : '大拍 / 分';
    this.fromMs = 0;
    this.event = null;
    this.course = courseFor(this.sport);
    this.lesson = this.course.challenge;
    delete this.host.dataset.difficulty;
    this.host.dataset.mode = 'title';
    this.screen('title', settingsTrigger + '<div class="level-intro">' + menu(name, `<p>${rule}</p>
      <div class="sport-keys"><span aria-hidden="true">${steps}</span><span class="key-rule">空格或轻点画面</span><span class="touch-rule">轻点接拍</span></div>`,
      button('practice', '开始练习', true) + button('start', '正式挑战')) +
      `<div class="hill-credit"><button type="button" data-sport-action="preview" aria-label="试听${song}" aria-pressed="false">试听</button>${song} &nbsp;·&nbsp; Suno &nbsp;·&nbsp; ${Math.round(60000 / beatMs)} ${tempo}</div></div>`);
  }

  private async start(lesson: Lesson, resume = false) {
    this.stopPreview();
    const attempt = ++this.attempt;
    const practicing = lesson.selection !== 'challenge';
    this.host.dataset.difficulty = this.course.advanced ? 'advanced' : 'easy';
    this.host.dataset.mode = practicing ? 'practice' : 'challenge';
    this.lesson = lesson;
    if (!resume) {
      this.fromMs = lesson.startMs;
      this.judge = new SportJudge(lesson);
    }
    this.event = null;
    this.screen('starting', menu(games[this.sport].name, '<p role="status">正在准备音乐…</p>'));
    try {
      await this.audio.unlock();
      if (attempt !== this.attempt) return;
      const music = await this.audio.prepareMusic();
      if (attempt !== this.attempt) return;
      if (document.hidden) return this.interrupt();
      this.offset = this.getOffset();
      if (resume) {
        // Extras have calibrated timestamps, including presses just after a seek.
        this.judge.rewind(this.fromMs, this.fromMs - this.offset);
        this.judge.advance(this.fromMs);
      }
      this.audio.play(music, { sourceStartMs: 0, durationMs: lesson.endMs }, this.fromMs);
      this.screen('playing', `
        <button type="button" class="pause" data-sport-action="pause" aria-label="暂停" title="暂停（Esc）"><span></span></button>
        <div class="sky-score sport-score"><span aria-hidden="true">✦</span>
          <b>0</b> / ${lesson.targets.length}<small></small>
        </div>
        ${practicing ? '<div class="practice-progress"></div>' : ''}
        ${this.course.advanced ? '' : practicing ? trainingGuide() :
          `<label class="sport-track pocket-only">
            <span>${games[this.sport].name}</span>
            <progress max="100" value="0" aria-label="歌曲进度"></progress>
          </label>`}
        <div class="sport-count" aria-hidden="true"></div><div class="sport-verdict" aria-hidden="true" style="text-align:center"></div>`);
      this.signals = this.course.advanced
        ? new SceneGuide(lesson.notes, this.fromMs, this.chart.beatMs, SPORT_GOOD_MS)
        : undefined;
      if (this.signals) advancedControls(this.host.parentElement!, this.sport);
      this.tally = this.ui.querySelector('.sport-score b')!;
      this.streak = this.ui.querySelector('.sport-score small')!;
      this.count = this.ui.querySelector('.sport-count')!;
      this.verdict = this.ui.querySelector('.sport-verdict')!;
      this.progress = this.ui.querySelector<HTMLElement>('.practice-progress') ?? undefined;
      this.songPosition = this.ui.querySelector('progress') ?? undefined;
      this.setStageProgress(lesson.endMs > 0 ? this.fromMs / lesson.endMs : 0);
      this.guide = this.ui.querySelector<HTMLElement>('.training-guide') ?? undefined;
      this.lastCombo = 0;
      this.showScore(false);
    } catch {
      if (attempt !== this.attempt) return;
      this.audio.stop();
      this.screen('error', menu('配乐无法播放', `<p>${playbackHint()}</p>`,
        button(resume ? 'resume' : 'restart', '重试', true) + button('title', '回到标题')));
    }
  }

  interrupt() {
    if (this.phase !== 'playing' && this.phase !== 'starting') return;
    this.attempt++;
    const ms = this.phase === 'playing' ? Math.max(this.fromMs, this.audio.position()) : this.fromMs;
    this.audio.stop();
    const bar = unitAt(this.course, this.lesson, ms);
    this.fromMs = bar ? this.chart.bars[bar] : 0;
    const title = (this.course.advanced ? '进阶 · ' : '') + (this.lesson.selection === 'challenge' ? '已暂停' : '练习暂停');
    const offsetText = formatSignedMs(this.getOffset());
    this.screen('paused', menu(title,
      `<p>倒数四拍，从第 ${bar + 1} 组继续 · 延迟补偿 <span class="digits" data-offset-readout>${offsetText}</span></p>`,
      button('resume', '继续', true) + button('restart', '重开') + button('settings', '设置 / 校准', false, 1.55) + button('title', '回到标题', false, 1.25)));
  }

  tap(at: number) {
    if (this.phase !== 'playing') return;
    if (!this.audio.running) return this.interrupt();
    const ms = this.audio.position(at);
    if (ms < sportDownbeat(this.chart, this.fromMs) || ms >= this.lesson.endMs) return;
    this.audio.playSportTap(this.sport);
    const corrected = ms - this.offset;
    // A delayed frame can otherwise replace this hit with an older miss.
    this.advance(corrected);
    const event = this.judge.tap(corrected);
    if (this.judge.sustain.pending?.event === event) {
      this.event = { ...event, timeMs: ms };
      this.verdict.hidden = true;
    } else this.apply(event);
  }

  release(at: number) {
    if (this.phase !== 'playing') return;
    const event = this.judge.release(this.audio.position(at) - this.offset);
    if (event) this.apply(event);
  }

  private advance(corrected: number) {
    const event = this.judge.advance(corrected);
    if (event) this.apply(event);
  }

  private apply(event: SportEvent) {
    // The judge works in calibrated time. Keep poses on the same clock as the music.
    this.event = { ...event, timeMs: event.timeMs + this.offset };
    this.showScore(true);
    this.verdict.dataset.grade = event.verdict;
    const label = feedback[event.verdict];
    if (event.verdict === 'good') {
      const ms = Math.round(event.deltaMs);
      if (ms !== 0) {
        const side = ms < 0 ? 'fast' : 'slow';
        this.verdict.innerHTML = `${label}<small class="verdict-sub" data-side="${side}">${ms < 0 ? 'FAST' : 'SLOW'} ${ms > 0 ? '+' : ''}${ms} ms</small>`;
      } else {
        this.verdict.textContent = label;
      }
    } else {
      this.verdict.textContent = label;
    }
    this.verdict.hidden = false;
    triggerPop(this.verdict, event.verdict === 'perfect' ? 1.2 : 1.14, 170);
  }

  private showScore(animate = false) {
    // One delayed frame can resolve a held hit and several subsequent misses.
    const { hits, combo } = totals(this.judge);
    const increased = animate && combo >= 2 && combo > this.lastCombo;
    this.lastCombo = combo;
    this.tally.textContent = String(hits);
    this.streak.textContent = combo > 1 ? `${combo} COMBO` : '';
    if (increased) triggerPop(this.streak, 1.15, 140);
  }

  private paintGuide(ms: number) {
    const guide = this.guide;
    if (!this.progress) return;
    const bar = unitAt(this.course, this.lesson, Math.max(this.fromMs, ms));
    const progress = drillProgress(this.course, this.lesson, bar);
    if (this.progress.textContent !== progress) this.progress.textContent = progress;
    if (!guide) return;
    const dots = guide.firstElementChild!.children;
    const beats = this.chart.beats;
    const start = bar * 4;
    for (let i = 0; i < 4; i++) {
      const at = beats[start + i];
      const note = this.lesson.targets.indexOf(at);
      const played = this.judge.results[note];
      const state = played ? (played.verdict === 'miss' ? 'miss' : 'hit')
        : note >= 0 ? (ms >= at ? 'now' : 'open')
        : ms < at ? 'waiting' : ms < at + 225 ? 'played' : 'past';
      const dot = dots[i] as HTMLElement;
      if (dot.dataset.beat !== state) dot.dataset.beat = state;
    }
    const hint = guide.lastElementChild!;
    const ready = ms >= beats[start + (this.sport === 'ski' ? 0 : 1)];
    const label = this.sport === 'aerobics' ? (ready ? '爪印亮起 · 接三、四' : '看伙伴拍一、二')
      : this.sport === 'ski' ? '旗到板头 · 按二、四' : ready ? '浪尖亮起 · 第三拍跳' : '看浪头抬起';
    if (hint.textContent !== label) hint.textContent = label;
  }

  private finish() {
    this.audio.stop();
    const { score, hits, best, perfect, good, extra } = totals(this.judge);
    const total = this.lesson.targets.length;
    const practicing = this.lesson.selection !== 'challenge';
    const report = review(this.course, this.lesson, this.judge.results, this.judge.extras);
    const actions = practicing ? button(this.course.advanced ? 'challenge' : 'start', '正式挑战', true) + button('restart', '再练一次')
      : button('challenge', '再挑战', true) + reviewButton(report);
    this.event = null;
    if (practicing) {
      this.screen('result', menu('练习完成', `
        <strong class="sport-points">${score}</strong>
        <div class="sport-summary">${this.course.advanced ? '进阶 · ' : ''}命中 ${hits} / ${total}　最高连击 ${best}</div>
        <div class="sport-grades">
          <span>完美 <b>${perfect}</b></span><span>良好 <b>${good}</b></span>
          <span>漏拍 <b>${total - hits}</b></span><span>多按 <b>${extra}</b></span>
        </div>${drillButtons(report)}`, actions + button('title', '回到标题')));
      return;
    }
    const rating = ratingFor(score);
    const fc = hits === total && extra === 0;
    const ap = perfect === total && extra === 0;
    const mode = this.course.advanced ? 'advanced' : 'easy';
    const { best: personalBest, improved } = recordSceneBest(this.sport, mode, score, fc, ap);
    const recordHtml = improved
      ? '<span class="report-new-best">个人新纪录</span>'
      : `<span class="report-best">个人最佳 <b>${personalBest.score}</b></span>`;
    const medal = ap ? ' · ALL PERFECT' : fc ? ' · FULL COMBO' : '';
    const heading = ap ? '全拍完美！' : fc ? '全连达成！' : '本轮成绩';
    this.screen('result', menu(heading, `
      <section class="unified-report" aria-label="本轮成绩统计">
        <strong class="report-rating" data-rating="${rating}" aria-label="评级 ${rating}" title="S ≥ 95000 · A ≥ 85000 · B ≥ 70000 · C ＜ 70000">${rating}</strong>
        <div class="report-meta">
          <strong class="sport-points" aria-label="得分 ${score}">${score}</strong>
          ${recordHtml}
        </div>
        ${timingChart(report.bins, report.windowMs)}
      </section>
      <div class="sport-summary">${this.course.advanced ? '进阶 · ' : ''}命中 ${hits} / ${total}　最高连击 ${best}${medal}</div>
      <div class="sport-grades">
        <span>完美 <b>${perfect}</b></span><span>良好 <b>${good}</b></span>
        <span>漏拍 <b>${total - hits}</b></span><span>多按 <b>${extra}</b></span>
      </div>`, actions + button('title', '回到标题')));
  }

  private schedule() {
    if (this.raf || document.hidden || !this.stage) return;
    if (this.phase === 'playing' || this.phase === 'title' || this.phase === 'difficulty' || this.phase === 'result') {
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number) => {
    this.raf = 0;
    if (!this.stage || document.hidden) return;
    const reduced = this.reducedMotion.matches;
    const fromMs = this.fromMs;
    if (this.phase === 'playing') {
      if (!this.audio.running) return this.interrupt();
      const ms = this.audio.position(now);
      const downbeat = sportDownbeat(this.chart, fromMs);
      const counting = ms < downbeat;
      const remaining = Math.min(COUNT_IN_BEATS, Math.ceil((downbeat - ms) / this.chart.beatMs));
      const label = counting ? String(remaining) : '';
      if (this.count.textContent !== label) this.count.textContent = label;
      if (!counting) {
        this.advance(ms - this.offset);
        const visible = this.event && ms - this.event.timeMs < FEEDBACK_MS;
        // A late final hit keeps its normal feedback time after the music stops.
        if (ms >= this.lesson.endMs && !visible) return this.finish();
        if (!visible && !this.verdict.hidden) this.verdict.hidden = true;
      }
      this.setStageProgress(this.lesson.endMs > 0 ? ms / this.lesson.endMs : 0);
      if (this.songPosition) {
        const percent = Math.min(100, Math.max(0, Math.floor(100 * ms / this.lesson.endMs)));
        if (this.songPosition.value !== percent) this.songPosition.value = percent;
      } else this.paintGuide(ms);
      const stageEl = this.host.parentElement!;
      setCountingVisual(stageEl, counting);
      const sig = this.signals?.sample(ms, this.judge.sustain, this.offset);
      setHoldVisual(stageEl, sig?.prop?.state === 'hold', sig?.prop?.progress ?? 0);
      this.stage.draw({ ms, mode: counting ? 'count' : 'play', event: this.event, reduced, fromMs,
        targets: this.lesson.targets, firstNote: this.lesson.firstNote,
        signals: sig });
    } else if (this.phase === 'title' || this.phase === 'difficulty' || this.phase === 'result') {
      if (reduced || now - this.lastDraw > 32) {
        this.lastDraw = now;
        this.stage.draw({ ms: Math.max(0, now - this.idleStart), mode: this.phase === 'result' ? 'result' : 'title', event: null, reduced, fromMs,
          targets: this.lesson.targets });
      }
      if (reduced) return;
    }
    this.schedule();
  };
}

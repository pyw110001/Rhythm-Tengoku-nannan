import { WorkshopAudio } from './audio.ts';
import { BreathInput } from './breath.ts';
import {
  HillJudge, HILL_BEAT_MS, HILL_DURATION_MS, HILL_GOOD_MS, HILL_TURNS, hillTurnAt, puffTiming,
} from './hill-rhythm.ts';
import type { HillEvent } from './hill-rhythm.ts';
import { celebrating, flowerCue, idleFlower, reactionAt, resting, songReaction, windStrength } from './hill-motion.ts';
import { HillStage } from './hill-stage.ts';
import type { HillFrame } from './hill-stage.ts';

type Phase = 'hidden' | 'loading' | 'title' | 'permission' | 'trial' | 'playing' | 'paused' | 'error' | 'result';
const song = { sourceStartMs: 0, durationMs: HILL_DURATION_MS };
const micIcon = '<svg aria-hidden="true" viewBox="0 0 20 22"><rect x="6" y="1" width="8" height="13" rx="4" fill="currentColor"/><path d="M3 9v2a7 7 0 0 0 14 0V9M10 18v3M6 21h8" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const switcher = '<button class="scene-back" data-hill="exit">切换场景</button>';
const meter = `<div class="air-meter" aria-label="麦克风音量">${micIcon}<span><i></i></span></div>`;
const sensitivity = (high: boolean) => `<div class="hill-sensitivity" role="group" aria-label="麦克风灵敏度">
  <span>麦克风灵敏度</span>
  <button data-hill="normal" aria-pressed="${!high}">标准</button>
  <button data-hill="high" aria-pressed="${high}">高</button>
</div>`;
const action = (id: string, label: string, gold = false) =>
  `<button type="button" class="wood-button${gold ? ' gold' : ''}" data-hill="${id}">${label}</button>`;
const back = action('title', '回到标题');
const board = (heading: string, detail: string, buttons: string, extra = '') =>
  `<section class="hill-board"><h1>${heading}</h1><p role="status">${detail}</p>${extra}
  <div class="hill-actions">${buttons}</div></section>`;

const hud = `<button class="pause" data-hill="pause" aria-label="暂停" title="暂停（Esc）"><span></span></button>
  <div class="sky-score"><span aria-hidden="true">✦</span> <b>0</b> / ${HILL_TURNS.length}</div>
  <div class="hill-verdict" aria-live="polite"></div>
  <div class="hill-count"></div>
  <div class="baton"><div class="pulse-line">${meter}<div class="hill-beats"></div></div><strong></strong></div>`;

const totalHits = (judge: HillJudge) =>
  judge.results.filter(e => e?.verdict === 'perfect' || e?.verdict === 'good').length;

export class HillGame {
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
  private fromIndex = 0;
  private lastOnset = -Infinity;
  private holdingHit = false;
  private trialStartedAt = 0;
  private highSensitivity = false;
  private trialSignal = 0;
  private timing?: { index: number; side: 'early' | 'late' };
  private detected = false;
  private lastEvent?: HillEvent;
  private points = 0;
  private lastTurn = -1;
  private resumePending = false;
  private ready = false;
  private frame: HillFrame = {
    time: 0, dusk: 0, demo: -1, cue: idleFlower, trial: false, breath: 0, puff: Infinity, held: 0,
    reaction: resting, stars: 0, beat: 1, reduced: false,
  };

  constructor(private root: HTMLElement, private goBack: () => void, private reduced: MediaQueryList) {
    this.ui = root.querySelector<HTMLElement>('.hill-ui')!;
    this.stage = new HillStage(root.querySelector('canvas')!);
    root.addEventListener('click', event => {
      const button = (event.target as Element).closest<HTMLButtonElement>('[data-hill]');
      if (!button) return;
      switch (button.dataset.hill) {
        case 'exit': this.goBack(); break;
        case 'title': this.title(); break;
        case 'preview': this.togglePreview(button); break;
        case 'load': void this.enter(); break;
        case 'test': void this.connect(false); break;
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
        case 'restart': this.fromIndex = 0; void this.connect(true); break;
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.phase !== 'hidden') this.schedule();
    });
  }

  async enter() {
    this.root.hidden = false;
    if (this.ready) return this.title();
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
    this.root.hidden = true;
    this.screen('hidden', '');
  }

  private stop() {
    this.preview?.abort();
    this.preview = undefined;
    this.session?.abort();
    this.session = undefined;
    this.audio.stop();
    this.input.close();
  }

  private screen(phase: Phase, html: string) {
    this.phase = phase;
    this.root.dataset.phase = phase;
    this.ui.innerHTML = html;
    if (phase === 'hidden') return;
    const focus = this.ui.querySelector<HTMLButtonElement>('.gold') ?? this.root.parentElement!;
    focus.focus({ preventScroll: true });
    this.schedule();
  }

  private title() {
    this.stop();
    this.resumePending = false;
    this.fromIndex = 0;
    this.judge = new HillJudge();
    this.points = 0;
    this.lastEvent = undefined;
    this.lastOnset = -Infinity;
    this.holdingHit = false;
    this.frame.held = 0;
    this.frame.dusk = 0;
    this.screen('title', switcher + board('蒲公英山丘', '举花时准备，花心亮起的那拍吹气。',
      action('test', micIcon + '试吹', true) + action('preview', '试听配乐')) +
      '<div class="hill-credit">蒲公英山丘 &nbsp;·&nbsp; Suno &nbsp;·&nbsp; 74 BPM</div>');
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
    const hint = denied ? '允许浏览器使用麦克风，再点重试。'
      : error instanceof DOMException && error.name === 'NotSupportedError' ? '请用 HTTPS 或本机地址访问。'
      : playback ? '请检查声音输出和配乐文件。' : '请检查麦克风连接和浏览器权限。';
    const retry = this.resumePending ? 'resume' : 'test';
    this.screen('error', switcher + board(playback ? '配乐无法播放' : denied ? '麦克风未获授权' : '未连接麦克风',
      hint, action(retry, '重试', true) + back));
  }

  private async connect(resume: boolean) {
    this.stop();
    const session = this.session = new AbortController();
    this.resumePending = resume;
    this.detected = false;
    this.lastOnset = -Infinity;
    this.holdingHit = false;
    this.frame.held = 0;
    this.lastEvent = undefined;
    this.screen('permission', switcher + board('连接麦克风', '仅在本机检测吹气，不保存录音。', back));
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
        action('start', '开始游戏', true) + back, meter + sensitivity(this.highSensitivity)));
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
      this.judge.rewind(this.fromIndex);
      this.points = totalHits(this.judge);
      this.lastTurn = -1;
      this.timing = undefined;
      this.lastEvent = undefined;
      this.lastOnset = -Infinity;
      this.holdingHit = false;
      this.frame.held = 0;
      this.audio.play(music, song, this.startMs);
      this.resumePending = true;
      this.screen('playing', hud);
      this.ui.querySelector('.sky-score b')!.textContent = String(this.points);
    } catch (error) {
      if (!session.signal.aborted) this.failure(error, true);
    }
  }

  private get startMs() {
    return this.fromIndex ? HILL_TURNS[this.fromIndex].startMs : 0;
  }

  interrupt() {
    this.preview?.abort();
    if (this.phase === 'playing') {
      this.fromIndex = hillTurnAt(Math.max(this.startMs, this.audio.position())).index;
    } else if (this.phase === 'trial' || this.phase === 'permission') {
      if (!this.resumePending) return this.title();
    } else return;
    this.stop();
    this.screen('paused', board('已暂停', `倒数四拍，从第 ${this.fromIndex + 1} 句继续`,
      action('resume', '继续', true) + action('restart', '重开') + back, sensitivity(this.highSensitivity)));
  }

  escape() {
    if (this.phase === 'playing') return this.interrupt();
    if (this.phase === 'title' && this.preview) return this.preview.abort();
    if (this.phase === 'title' || !this.ready) return this.goBack();
    if (this.phase !== 'paused') this.title();
  }

  private finish() {
    this.stop();
    const perfect = this.judge.results.filter(e => e?.verdict === 'perfect').length;
    this.screen('result', board(this.points === HILL_TURNS.length ? '星座点亮了' : '山丘的星光',
      `点亮 ${this.points} / ${HILL_TURNS.length} 颗星 · 完美 ${perfect} · 漏拍 ${HILL_TURNS.length - this.points}`,
      action('restart', '再玩一次', true) + back));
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
      f.reduced = this.reduced.matches;
      f.reaction = resting;
      f.demo = -1;
      f.puff = Infinity;
      f.cue = idleFlower;
      f.trial = this.phase === 'trial';
      if (!live) f.breath = 0;
      f.beat = 1;
      if (live) {
        if (!this.audio.running) return this.interrupt();
        const sample = this.input.sample(now);
        if (sample.ended) {
          if (this.phase === 'playing') this.fromIndex = hillTurnAt(Math.max(this.startMs, this.audio.position())).index;
          return this.failure(new DOMException('麦克风已断开', 'NotFoundError'));
        }
        const playing = this.phase === 'playing';
        const ms = playing ? this.audio.position(now) : now;
        const meter = this.ui.querySelector<HTMLElement>('.air-meter')!;
        meter.style.setProperty('--air', String(sample.level));
        if (sample.onsetMs !== null && (!playing || ms >= this.startMs)) {
          this.lastOnset = sample.onsetMs;
          this.audio.playPuff();
          const at = playing ? this.audio.position(sample.onsetMs) : 0;
          const event = playing ? this.judge.blow(at) : null;
          if (playing) {
            const turn = hillTurnAt(at);
            const side = puffTiming(at, turn, this.judge.results[turn.index]);
            this.timing = side ? { index: turn.index, side } : undefined;
          }
          this.holdingHit = !playing || !!event;
          if (event) {
            this.lastEvent = event;
            this.points++;
            this.ui.querySelector('.sky-score b')!.textContent = String(this.points);
          } else if (!playing) this.detected = true;
        }
        f.puff = now - this.lastOnset;
        // A second, unscored puff cannot pull the first cloud of seeds back.
        if (!sample.active) this.holdingHit = false;
        if (this.holdingHit) f.held = Math.min(1200, f.puff);
        f.breath = windStrength(f.breath, elapsedMs, sample.wind, sample.active);
        meter.classList.toggle('caught', f.puff < 480 || sample.active);
        if (playing) {
          this.playFrame(ms);
        } else if (sample.calibrated) {
          this.preview?.abort();
          this.preview = undefined;
          const message = this.ui.querySelector('p')!;
          this.trialSignal = Math.max(this.trialSignal, sample.level);
          const hint = this.detected ? '吹到了！接下来，花心一亮就吹。'
            : now - this.trialStartedAt < 5500 ? '对着麦克风轻吹，试吹不用跟拍。'
            : this.trialSignal < .02 ? '没有收到声音，请检查麦克风是否静音。'
            : this.highSensitivity ? '靠近麦克风，试着吹长一点。' : '没吹动？把灵敏度调高再试一次。';
          if (message.textContent !== hint) message.textContent = hint;
          this.ui.querySelector<HTMLButtonElement>('[data-hill="start"]')!.disabled = !this.detected;
          f.reaction = reactionAt(f.puff);
        }
      } else if (this.phase === 'result' && this.points === HILL_TURNS.length) {
        f.reaction = celebrating;
      }
      f.stars = this.points;
      this.stage.draw(f);
    }
    this.schedule();
  };

  private playFrame(ms: number) {
    const f = this.frame;
    const turn = hillTurnAt(Math.max(this.startMs, ms));
    const elapsed = ms - this.startMs;
    const counting = elapsed < 0;
    f.dusk = Math.max(0, ms / HILL_DURATION_MS);
    const miss = this.judge.advance(ms);
    if (miss) this.lastEvent = miss;
    if (ms >= HILL_DURATION_MS) return this.finish();

    if (this.lastTurn !== turn.index) {
      this.lastTurn = turn.index;
      this.ui.querySelector('.hill-beats')!.innerHTML = turn.beats.map((b) =>
        `<i class="${b === turn.targetMs ? 'target' : b < turn.targetMs ? 'cat' : 'rest'}"></i>`).join('');
    }
    const dots = this.ui.querySelector('.hill-beats')!.children;
    let beat = -1;
    turn.beats.forEach((time, i) => {
      if (ms >= time) beat = i;
      dots[i].classList.toggle('lit', ms >= time);
    });
    if (beat >= 0) {
      f.beat = (ms - turn.beats[beat]) / ((turn.beats[beat + 1] ?? turn.endMs) - turn.beats[beat]);
    }
    f.demo = ms - turn.startMs;
    const target = turn.targetMs;
    const event = this.lastEvent;
    const reaction = f.reaction = songReaction(event, ms);
    f.cue = flowerCue(ms, turn, reaction);
    const verdict = this.ui.querySelector<HTMLElement>('.hill-verdict')!;
    const showing = event && reaction.face && reaction.age < 1800;
    const timing = this.timing?.index === turn.index && f.puff < 740 ? this.timing.side : null;
    const word = timing ? (timing === 'early' ? '早了' : '晚了') : showing ? event.verdict.toUpperCase() : '';
    if (verdict.textContent !== word) {
      verdict.textContent = word;
      verdict.dataset.grade = timing ? 'timing' : word;
    }
    const count = this.ui.querySelector('.hill-count')!;
    const number = counting ? String(Math.min(4, Math.ceil(-elapsed / HILL_BEAT_MS))) : '';
    if (count.textContent !== number) count.textContent = number;
    const hint = this.ui.querySelector('.baton strong')!;
    const restLabel = turn.beats.length === 4 ? '歇一拍' : '休息一下';
    const label = counting ? '准备接拍' : showing || ms > target + HILL_GOOD_MS ? restLabel
      : ms >= target ? '轻吹' : ms >= turn.handoffMs ? '下一拍，轻吹' : '看猫猫示范';
    if (hint.textContent !== label) hint.textContent = label;
  }
}

import '@fontsource/pixelify-sans/latin-700.css';
import './style.css';
import './hill.css';
import './practice.css';
import { HillGame } from './hill-game.ts';
import { SportsGame } from './sports-game.ts';
import { Town, Crossing } from './town.ts';
import { catUrl, decodeArt, greetingUrl, workshopTitle } from './cat-art.ts';
import { present, connectPad, setHoldVisual, setCountingVisual } from './pocket.ts';
import './town.css';
import './pocket.css';
import './advanced.css';
import './polish.css';
import { advancedControls, SceneGuide } from './scene-signals.ts';
import { WorkshopAudio, playbackHint, playGreetingSound } from './audio.ts';
import type { Sport } from './sports-rhythm.ts';
import {
  BAR_MS, BEAT_MS, CALIBRATION_BEATS, CALIBRATION_DURATION_MS, CHALLENGE, COUNT_IN_BEATS, EASY_CHALLENGE, Judge, MAX_CALIBRATION_MS,
  HIT_WINDOW_MS, MISS_GRACE_MS, PRACTICE, PRACTICE_ADVANCED, PRACTICE_BAR, PRACTICE_FILL, PRACTICE_PAIR, PRACTICE_STOP,
  barStartMs, calibrationOffset, calibrationTimes, phraseAt, reviewPattern, summarize, turnAt,
} from './rhythm.ts';
import type { BeatEvent, Chart, Decision, Difficulty, Phrase, Turn } from './rhythm.ts';
import { guideState, instructions } from './guidance.ts';
import {
  PREPARE_MS, REBOUND_MS, REST, callAge, countInTile, ease, grooveTile, idleTile, poseTile, reactionAge,
  reactionTile, recoil, resultTile,
} from './motion.ts';
import type { Resolution, Strike } from './motion.ts';
import { createShowFrame, sampleMenu, sampleShow } from './show.ts';
import { WorkshopStage } from './stage.ts';
import { windLamp } from './lamp-signals.ts';
import { workshopMove } from './workshop-moves.ts';
import type { Frame } from './stage.ts';
import { BeatFeedback } from './feedback.ts';
import { gradeFor, recordBest, recordSceneBest, scoreBeats } from './score.ts';
import {
  formatSignedMs, getSettings, resetOffset, stepOffset, subscribeSettings, updateSettings,
  isCat, type Cat, type GameSettings,
} from './settings.ts';
import {
  button, challengeResult, difficultyMenu, difficultyNames, panel, practiceResult, scenesMenu,
  sceneImage, settingsModalHtml, settingsTriggerButton, titleMenu,
} from './menus.ts';

const charts = {
  practice: PRACTICE, 'practice-pair': PRACTICE_PAIR, 'practice-bar': PRACTICE_BAR,
  'practice-fill': PRACTICE_FILL, 'practice-stop': PRACTICE_STOP,
  easy: EASY_CHALLENGE, advanced: CHALLENGE,
  'advanced-drill': PRACTICE_ADVANCED, 'advanced-pair': PRACTICE_PAIR, 'advanced-bar': PRACTICE_BAR,
  'advanced-fill': PRACTICE_FILL, 'advanced-stop': PRACTICE_STOP,
};
type RoundMode = keyof typeof charts;
type Mode = RoundMode | 'calibration';
type ChartRound = { mode: RoundMode; chart: Chart; judge: Judge; from: Phrase };
type Round = ChartRound | { mode: 'calibration'; taps: number[] };
type Screen = 'home' | 'scenes' | 'hill' | 'sports' | 'loading' | 'welcome' | 'difficulty' | 'arming' | 'playing' | 'paused' | 'practice-done'
  | 'result' | 'calibrated' | 'error';

const isChallenge = (mode: Mode): mode is Difficulty => mode === 'easy' || mode === 'advanced';

const stageElement = document.querySelector<HTMLElement>('.stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#workshop')!;
const overlay = document.querySelector<HTMLElement>('.overlay')!;
const controls = document.querySelector<HTMLElement>('.controls')!;
const songProgress = document.querySelector<HTMLElement>('.stage > .song-progress')!;
const songProgressFill = songProgress.querySelector<HTMLElement>('i')!;
const settingsBackdrop = document.querySelector<HTMLElement>('.settings-backdrop')!;
const feedback = new BeatFeedback(controls);
const countIn = document.querySelector<HTMLElement>('.count-in')!;
const practiceTip = document.querySelector<HTMLElement>('.practice-tip')!;
const beatGuide = document.querySelector<HTMLElement>('.beat-guide')!;
const guideMarks = Array.from(beatGuide.querySelectorAll<HTMLElement>('i'));
const streetScore = document.querySelector<HTMLElement>('.street-score')!;
const litCount = streetScore.querySelector('b')!;
const streetWindows = streetScore.querySelector('.street-windows')!;
const panes = CHALLENGE.phrases.map(() => streetWindows.appendChild(document.createElement('i')));
const calibrationHud = document.createElement('div');
calibrationHud.className = 'calibration-hud';
calibrationHud.hidden = true;
calibrationHud.setAttribute('aria-hidden', 'true');
const calibrationDotsWrap = document.createElement('div');
calibrationDotsWrap.className = 'calibration-dots';
const calibrationDots = Array.from({ length: CALIBRATION_BEATS }, () => {
  const dot = document.createElement('i');
  dot.dataset.state = 'idle';
  calibrationDotsWrap.appendChild(dot);
  return dot;
});
const calibrationLive = document.createElement('div');
calibrationLive.className = 'calibration-live';
calibrationHud.append(calibrationDotsWrap, calibrationLive);
controls.appendChild(calibrationHud);
let lastCalibrationLiveHtml = '';
const audio = new WorkshopAudio();
let preview: AbortController | null = null;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const town = new Town(stageElement, reducedMotion, () => playGreetingSound());
const crossing = new Crossing(reducedMotion);
const hill = new HillGame(document.querySelector<HTMLElement>('#hill')!, selectScene, reducedMotion, () => openSettings());

const windowLevels = CHALLENGE.phrases.map(() => 0);
const windowStarts = CHALLENGE.phrases.map(() => Infinity);
const windowGlints = CHALLENGE.phrases.map(() => -1);
const workshopShow = createShowFrame();
const titleShow = createShowFrame();
const frame: Frame = {
  poseFrame: REST, move: null, lamp: 0.45, press: 0, touch: 0,
  cueOne: 0, cueTwo: 0, echoCue: false, waitCue: false, sparkMs: null, sparkGrade: 'great', missLight: 0,
  windows: windowLevels, windowGlints, show: null, reducedMotion: false,
};

type CalibrationOrigin =
  | { screen: 'welcome' | 'paused' | 'scenes' | 'hill' }
  | { screen: 'sports'; sport: Sport };

let stage: WorkshopStage;
let screen: Screen = 'loading';
let menuStart = 0;
let round: Round | null = null;
let checkpoint: ChartRound | null = null;
let strike: Strike | null = null;
let resolution: Resolution | null = null;
let restartMode: Mode = 'practice';
let lastGameMode: RoundMode = restartMode;
let calibrationOrigin: CalibrationOrigin = { screen: 'welcome' };
let resultShow: { at: number; hits: number; chart: Chart; lastBeat?: BeatEvent } | null = null;
let sequence = 0;
let contextLost = false;
let interruptedPanel: { screen: Screen; content: string } | null = null;
let settingsOpen = false;
let settingsTriggerFocus: HTMLElement | null = null;
const initialSettings = getSettings();
stageElement.dataset.cat = initialSettings.cat;
town.setCat(initialSettings.cat);
let offsetMs = initialSettings.offsetMs;
stageElement.dataset.hillKey = String(initialSettings.hillKeyMode);
const sports = new SportsGame(
  document.querySelector<HTMLElement>('#sports')!,
  selectScene,
  reducedMotion,
  () => getSettings().offsetMs,
  () => openSettings(),
);
let lastScene = 'workshop';
let signals: SceneGuide | undefined;
connectPad(stageElement, stamp => {
  if (screen === 'sports') sports.tap(stamp);
  else if (screen === 'hill') hill.tap(stamp);
  else if (screen === 'playing') tap(stamp);
}, stamp => {
  if (screen === 'sports') sports.release(stamp);
  else if (screen === 'hill') hill.release(stamp);
  else if (screen === 'playing' && round && round.mode !== 'calibration') round.judge.release(audio.position(stamp));
});

function syncSettingsModal(s: GameSettings) {
  if (!settingsOpen) return;
  for (const button of settingsBackdrop.querySelectorAll<HTMLButtonElement>('[data-settings="cat"]')) {
    button.setAttribute('aria-pressed', String(button.dataset.cat === s.cat));
  }
  const muteBtn = settingsBackdrop.querySelector<HTMLButtonElement>('[data-settings="mute"]');
  if (muteBtn) {
    muteBtn.setAttribute('aria-pressed', String(s.muted));
    muteBtn.textContent = s.muted ? '已静音' : '关闭';
  }
  const bgmInput = settingsBackdrop.querySelector<HTMLInputElement>('[data-settings="bgm"]');
  const bgmPct = String(Math.round(s.bgmVolume * 100));
  if (bgmInput && bgmInput.value !== bgmPct) bgmInput.value = bgmPct;
  const bgmOut = settingsBackdrop.querySelector<HTMLElement>('[data-settings-out="bgm"]');
  if (bgmOut) bgmOut.textContent = `${bgmPct}%`;
  const sfxInput = settingsBackdrop.querySelector<HTMLInputElement>('[data-settings="sfx"]');
  const sfxPct = String(Math.round(s.sfxVolume * 100));
  if (sfxInput && sfxInput.value !== sfxPct) sfxInput.value = sfxPct;
  const sfxOut = settingsBackdrop.querySelector<HTMLElement>('[data-settings-out="sfx"]');
  if (sfxOut) sfxOut.textContent = `${sfxPct}%`;
  const offsetOut = settingsBackdrop.querySelector<HTMLElement>('[data-settings-out="offset"]');
  if (offsetOut) offsetOut.textContent = formatSignedMs(s.offsetMs);
  const hillBtn = settingsBackdrop.querySelector<HTMLButtonElement>('[data-settings="hill-key"]');
  if (hillBtn) {
    hillBtn.setAttribute('aria-pressed', String(s.hillKeyMode));
    hillBtn.textContent = s.hillKeyMode ? '已开启' : '关闭';
  }
}

function openSettings() {
  if (settingsOpen) return;
  preview?.abort();
  settingsTriggerFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  settingsOpen = true;
  stageElement.inert = true;
  const canCalibrate = !contextLost && screen !== 'home' && screen !== 'playing' && screen !== 'arming' && screen !== 'loading';
  settingsBackdrop.innerHTML = settingsModalHtml(getSettings(), canCalibrate);
  settingsBackdrop.hidden = false;
  settingsBackdrop.querySelector<HTMLElement>('.settings-close, button, input')?.focus({ preventScroll: true });
}

function closeSettings(restoreFocus = true) {
  if (!settingsOpen) return;
  if (changingCat && restoreFocus && !changingCat.close) {
    changingCat.close = true;
    return;
  }
  changingCat = undefined;
  stageElement.inert = false;
  settingsOpen = false;
  settingsBackdrop.hidden = true;
  settingsBackdrop.innerHTML = '';
  if (restoreFocus && settingsTriggerFocus?.isConnected) {
    settingsTriggerFocus.focus({ preventScroll: true });
  }
  settingsTriggerFocus = null;
}

function calibrationReturnLabel(): string {
  switch (calibrationOrigin.screen) {
    case 'paused': return '返回暂停';
    case 'scenes': return '返回选关';
    case 'hill': return '返回山丘';
    case 'sports': return '返回运动场';
    default: return '回到标题';
  }
}

function returnFromCalibration() {
  restartMode = lastGameMode;
  switch (calibrationOrigin.screen) {
    case 'paused': paused(); break;
    case 'scenes': selectScene(); break;
    case 'hill': enterScene('hill'); break;
    case 'sports': enterScene(calibrationOrigin.sport); break;
    default: welcome(); break;
  }
}

async function startCalibrationFromModal() {
  if (screen === 'scenes') calibrationOrigin = { screen: 'scenes' };
  else if (screen === 'hill') calibrationOrigin = { screen: 'hill' };
  else if (screen === 'sports') {
    const sport = (document.querySelector<HTMLElement>('#sports')?.dataset.sport ?? lastScene) as Sport;
    calibrationOrigin = { screen: 'sports', sport };
  } else if (screen === 'paused') calibrationOrigin = { screen: 'paused' };
  else calibrationOrigin = { screen: 'welcome' };
  closeSettings(false);
  if (screen === 'hill' || screen === 'sports') {
    hill.leave();
    sports.leave();
  }
  if (!ready || !stage.currentCat) {
    void audio.unlock().catch(() => {});
    const ok = await initialize(false);
    if (!ok) return;
  }
  void start('calibration');
}

let changingCat: { cat: Cat; close: boolean } | undefined;

async function chooseCat(cat: Cat) {
  if (changingCat?.cat === cat || (!changingCat && getSettings().cat === cat)) return;
  const status = settingsBackdrop.querySelector<HTMLElement>('.cat-status')!;
  const buttons = settingsBackdrop.querySelectorAll<HTMLButtonElement>('[data-settings="cat"]');
  const calibrate = settingsBackdrop.querySelector<HTMLButtonElement>('[data-settings="calibrate"]');
  const request = { cat, close: false };
  changingCat = request;
  if (calibrate) calibrate.disabled = true;
  for (const button of buttons) button.toggleAttribute('data-loading', button.dataset.cat === cat);
  status.textContent = '';
  const notice = window.setTimeout(() => {
    if (changingCat === request) status.textContent = '正在准备猫猫的动作…';
  }, 350);
  let timeout: number | undefined;
  try {
    const cards = Array.from(overlay.querySelectorAll<HTMLImageElement>('.scene-view img'));
    const covers = cards.map(img => sceneImage(img.closest<HTMLElement>('.scene-card')!.dataset.action!, cat));
    const plaque = overlay.querySelector<HTMLImageElement>('.title-menu .plaque-art');
    // Only the visible screen needs artwork. Cached stages check the selected
    // cat on re-entry. Never reload an audio engine or ask for mic access here.
    const prepare = screen === 'sports' ? sports.prepareCat(cat)
      : screen === 'hill' ? hill.prepareCat(cat)
      : !outsideWorkshop() && ready ? stage.prepareCat(cat) : undefined;
    const [apply] = await Promise.race([
      Promise.all([prepare, ...covers.map(decodeArt), decodeArt(catUrl(cat, 'wordmark')),
        screen === 'home' ? decodeArt(greetingUrl(cat)) : undefined,
        plaque ? decodeArt(catUrl(cat, 'title-plaque')) : undefined]),
      new Promise<never>((_, reject) => { timeout = window.setTimeout(reject, 10000); }),
    ]);
    if (changingCat !== request) return;
    apply?.();
    status.textContent = '';
    cards.forEach((img, i) => { img.src = covers[i]; });
    if (plaque) {
      plaque.src = catUrl(cat, 'title-plaque');
      overlay.querySelector('#game-title')!.textContent = workshopTitle(cat);
    }
    stageElement.dataset.cat = cat;
    town.setCat(cat);
    updateSettings({ cat });
    requestPaint();
  } catch {
    if (changingCat === request) {
      status.textContent = '猫猫暂时没来，检查网络后再试试。';
      request.close = false;
    }
  } finally {
    window.clearTimeout(timeout);
    window.clearTimeout(notice);
    if (changingCat === request) {
      changingCat = undefined;
      if (calibrate) calibrate.disabled = false;
      for (const button of buttons) button.removeAttribute('data-loading');
      if (request.close) closeSettings();
    }
  }
}

settingsBackdrop.addEventListener('click', (event) => {
  if (event.target === settingsBackdrop) {
    closeSettings();
    return;
  }
  const btn = (event.target as Element).closest<HTMLButtonElement>('[data-settings]');
  switch (btn?.dataset.settings) {
    case 'cat': if (isCat(btn.dataset.cat)) void chooseCat(btn.dataset.cat); break;
    case 'close': closeSettings(); break;
    case 'mute': updateSettings({ muted: !getSettings().muted }); break;
    case 'hill-key': updateSettings({ hillKeyMode: !getSettings().hillKeyMode }); break;
    case 'offset-minus': stepOffset(-5); break;
    case 'offset-plus': stepOffset(5); break;
    case 'offset-reset': resetOffset(); break;
    case 'calibrate': void startCalibrationFromModal(); break;
  }
});

settingsBackdrop.addEventListener('input', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.dataset.settings === 'bgm') updateSettings({ bgmVolume: Number(target.value) / 100 });
  else if (target.dataset.settings === 'sfx') updateSettings({ sfxVolume: Number(target.value) / 100 });
});

subscribeSettings((s) => {
  offsetMs = s.offsetMs;
  stageElement.dataset.hillKey = String(s.hillKeyMode);
  syncSettingsModal(s);
  if (screen === 'paused') {
    const readout = overlay.querySelector<HTMLElement>('[data-offset-readout]');
    if (readout) readout.textContent = formatSignedMs(s.offsetMs);
  }
  if (screen === 'scenes') {
    const hillTag = overlay.querySelector<HTMLElement>('.scene-card[data-action="hill"] .scene-mic-tag');
    if (hillTag) {
      const svg = hillTag.querySelector('svg');
      hillTag.textContent = '';
      if (svg) hillTag.appendChild(svg);
      hillTag.append(s.hillKeyMode ? '按键/麦' : '麦克风');
    }
  }
});

function paintCalibrationHud(taps: readonly number[], currentBeat: number) {
  const offsets = new Map<number, number>();
  for (const time of taps) {
    const beat = calibrationTimes.findIndex(at => Math.abs(time - at) <= BEAT_MS * 0.45);
    if (beat < 0 || offsets.has(beat)) continue;
    offsets.set(beat, time - calibrationTimes[beat]);
  }
  for (let i = 0; i < calibrationDots.length; i += 1) {
    const state = offsets.has(i) ? 'hit' : i === currentBeat ? 'now' : 'idle';
    if (calibrationDots[i].dataset.state !== state) calibrationDots[i].dataset.state = state;
  }
  const matched = offsets.size;
  let liveHtml = `已跟拍 <b>${matched} / ${CALIBRATION_BEATS}</b>`;
  if (matched >= 3) {
    const sorted = [...offsets.values()].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
    const clamped = Math.round(Math.max(-MAX_CALIBRATION_MS, Math.min(MAX_CALIBRATION_MS, median)));
    liveHtml += ` · 预估 <b>${formatSignedMs(clamped)}</b>`;
  }
  if (liveHtml !== lastCalibrationLiveHtml) {
    lastCalibrationLiveHtml = liveHtml;
    calibrationLive.innerHTML = liveHtml;
  }
}

function setHint(element: HTMLElement, value: string, phase?: 'call' | 'reply') {
  if (element.dataset.phase !== phase) {
    if (phase) element.dataset.phase = phase;
    else delete element.dataset.phase;
  }
  const hidden = value.length === 0;
  if (element.hidden !== hidden) element.hidden = hidden;
  if (element.textContent !== value) element.textContent = value;
}

async function togglePreview(button: HTMLButtonElement) {
  if (preview) {
    preview.abort();
    return;
  }
  const session = new AbortController();
  preview = session;
  const reset = () => {
    preview = null;
    button.textContent = '试听';
    button.setAttribute('aria-pressed', 'false');
  };
  session.signal.addEventListener('abort', reset, { once: true });
  button.textContent = '停止';
  button.setAttribute('aria-pressed', 'true');
  try {
    await audio.preview(session.signal);
    if (!session.signal.aborted) reset();
  } catch (error) {
    if (session.signal.aborted) return;
    reset();
    button.textContent = '重试';
    console.error('Music preview failed', error);
  }
}

function show(next: Screen, content = '', focus = true) {
  preview?.abort();
  screen = next;
  stageElement.dataset.screen = next;
  town.visible(next === 'home');
  stageElement.toggleAttribute('data-curtain', next === 'result' && !reducedMotion.matches);
  stageElement.dataset.keyDown = 'false';
  controls.hidden = next !== 'playing';
  overlay.hidden = content.length === 0;
  overlay.innerHTML = content;
  if (next !== 'sports' && next !== 'hill') {
    const calibrating = round?.mode === 'calibration'
      || (restartMode === 'calibration' && (next === 'arming' || next === 'paused' || next === 'calibrated'));
    present(stageElement, next, calibrating ? '延迟校准' : '夜灯工坊');
  }
  setHint(countIn, '');
  setHint(practiceTip, '');
  beatGuide.hidden = true;
  calibrationHud.hidden = next !== 'playing' || round?.mode !== 'calibration';
  if (!calibrationHud.hidden) paintCalibrationHud([], -1);
  if (next !== 'sports' && next !== 'hill') {
    songProgress.hidden = next !== 'playing' || !round || round.mode === 'calibration';
    songProgressFill.style.setProperty('--progress', '0');
  } else {
    songProgress.hidden = true;
    songProgressFill.style.setProperty('--progress', '0');
  }
  streetScore.hidden = next !== 'playing' || !round || !isChallenge(round.mode);
  if (!streetScore.hidden) {
    litCount.textContent = String(windowLevels.filter(level => level > 0).length).padStart(2, '0');
    panes.forEach((pane, index) => pane.dataset.state = windowLevels[index] ? 'lit' : 'dark');
  }
  if (focus) (overlay.querySelector<HTMLButtonElement>('button.gold, .panel button') ?? stageElement).focus({ preventScroll: true });
  requestPaint();
}

function home() {
  show('home');
}

function selectScene() {
  closeSettings(false);
  preview?.abort();
  void crossing.travel(async () => {
    hill.leave();
    sports.leave();
    show('scenes', scenesMenu(), false);
    overlay.querySelector<HTMLButtonElement>(`[data-action="${lastScene}"]`)?.focus({ preventScroll: true });
    await Promise.allSettled([...overlay.querySelectorAll('img')].map(img => img.decode()));
  }, screen !== 'home');
}

function enterScene(action: string) {
  closeSettings(false);
  lastScene = action;
  void crossing.travel(() => {
    if (action === 'aerobics' || action === 'ski' || action === 'surf') {
      show('sports');
      return sports.enter(action);
    }
    if (action === 'hill') {
      show('hill');
      return hill.enter();
    }
    if (contextLost) show('error', panel('工坊暂时无法打开', '<p>图形设备正在恢复。</p>', button('scenes', '切换场景')));
    else if (ready && stage.currentCat) welcome();
    else return initialize().then(() => {});
  });
}

function welcome() {
  checkpoint = null;
  menuStart = performance.now();
  clearWindows();
  resultShow = null;
  show('welcome', titleMenu());
}

function paused() {
  const next = restartMode === 'calibration' ? '重做校准' : '重开本轮';
  const difficulty = isChallenge(restartMode) ? `${difficultyNames[restartMode]} · ` : '';
  const resume = checkpoint?.mode === restartMode ? checkpoint : null;
  const detail = resume ? `倒数四拍，从第 ${resume.from.index + 1} 句开头继续` : '可重新开始';
  const back = restartMode === 'calibration' && calibrationOrigin.screen !== 'welcome'
    ? button('calibration-return', calibrationReturnLabel(), true) : '';
  show('paused', panel('已暂停', `<p>${difficulty}${detail} · 延迟补偿 <span class="digits" data-offset-readout>${formatSignedMs(offsetMs)}</span></p>`,
    (resume ? button('resume', '继续游戏') : '') + button('restart', next, !!resume)
      + (restartMode === 'calibration' ? back : button('settings', '设置 / 校准', true))
      + button('title', '回到标题', true)));
}

function clearWindows() {
  windowStarts.fill(Infinity);
  windowLevels.fill(0);
  windowGlints.fill(-1);
}

function clearMotion() {
  strike = null;
  resolution = null;
}

async function start(mode: Mode, resume = false) {
  if (screen === 'arming' || screen === 'playing' || contextLost) return;
  const attempt = ++sequence;
  restartMode = mode;
  if (mode !== 'calibration') {
    lastGameMode = mode;
    if (!resume) checkpoint = null;
  }
  const saved = checkpoint?.mode === mode ? checkpoint : null;
  clearWindows();
  clearMotion();
  feedback.reset();
  resultShow = null;
  show('arming', panel('准备开灯', '<p>正在启动音频…</p>'), false);

  try {
    await audio.unlock();
    if (attempt !== sequence) return;
    const music = await audio.prepareMusic();
    if (attempt !== sequence) return;
    if (document.hidden) {
      paused();
      return;
    }
    if (mode === 'calibration') {
      audio.play(music, { sourceStartMs: 0, durationMs: CALIBRATION_DURATION_MS });
      round = { mode, taps: [] };
    } else {
      const chart = charts[mode];
      const from = saved?.from ?? chart.phrases[0];
      const judge = saved?.judge ?? new Judge(chart, offsetMs, mode.startsWith('advanced'));
      if (saved) {
        judge.rewind(from, offsetMs);
        feedback.reset(judge.beats(from.startMs));
        if (isChallenge(mode)) {
          judge.decisions.forEach((decision, index) => {
            if (decision?.verdict !== 'hit') return;
            windowStarts[index] = 0;
            windowLevels[index] = 1;
          });
        }
      }
      audio.play(music, chart, from.startMs);
      round = { mode, chart, judge, from };
      checkpoint = null;
    }
    show('playing');
    const fromMs = round.mode === 'calibration' ? 0 : round.from.startMs;
    signals = mode.startsWith('advanced') && round.mode !== 'calibration'
      ? new SceneGuide(round.judge.notes, fromMs, BEAT_MS, HIT_WINDOW_MS + MISS_GRACE_MS)
      : undefined;
    if (signals) advancedControls(stageElement, 'workshop');
    stageElement.focus({ preventScroll: true });
  } catch (error) {
    if (attempt !== sequence) return;
    if (typeof AudioContext === 'function') console.error('Mallow audio setup failed', error);
    audio.stop();
    round = null;
    show('error', panel('音频暂时无法播放', `<p>${playbackHint()}</p>`,
      button('retry-audio', '重试') + button('title', '回到标题', true)));
  }
}

function interrupt() {
  if (screen === 'sports') return sports.interrupt();
  if (screen === 'hill') return hill.interrupt();
  preview?.abort();
  if (!round && screen !== 'arming') return;
  sequence += 1;
  if (round && round.mode !== 'calibration') {
    const time = Math.max(round.from.startMs, audio.position());
    const from = phraseAt(round.chart, time) ?? round.chart.phrases.at(-1)!;
    checkpoint = { ...round, from };
  }
  audio.stop();
  round = null;
  clearMotion();
  paused();
}

function finish(run: Round, now: number) {
  audio.stop();
  round = null;
  clearMotion();

  if (run.mode === 'calibration') {
    const measured = calibrationOffset(run.taps);
    if (measured !== null) {
      updateSettings({ offsetMs: measured });
    }
    const detail = measured === null
      ? '<p>跟拍次数不足。请跟着低音和刷鼓，每拍轻点一次。</p>'
      : `<p>本轮延迟补偿 <span class="digits">${formatSignedMs(offsetMs)}</span></p>`;
    show('calibrated', panel('跟拍校准', detail,
      button('calibration-return', calibrationReturnLabel()) + button('restart', '再校准', true)));
    return;
  }

  const { total, patterns } = summarize(run.judge.decisions);
  const beats = run.judge.beats(run.chart.durationMs);
  const score = scoreBeats(beats);
  resultShow = { at: now, hits: total.hit, chart: run.chart, lastBeat: beats.at(-1) };
  if (!isChallenge(run.mode)) {
    show('practice-done', practiceResult(patterns, score, run.mode.startsWith('advanced')));
    return;
  }

  windowLevels.forEach((_, index) => {
    windowLevels[index] = run.judge.decisions[index]?.verdict === 'hit' ? 1 : 0;
  });
  const best = recordBest(run.mode, score.score);
  recordSceneBest(
    'workshop',
    run.mode,
    score.score,
    score.counts.miss === 0 && score.counts.extra === 0,
    score.score === 100000,
  );
  show('result', challengeResult(run.mode, total, run.chart.phrases.length, patterns, reviewPattern(patterns), score, best));
}

function tap(eventMs: number) {
  if (!round) return;
  const songMs = audio.position(eventMs);
  if (round.mode === 'calibration') {
    if (songMs >= -BEAT_MS * 0.45 && songMs < CALIBRATION_DURATION_MS) round.taps.push(songMs);
    return;
  }

  if (songMs < round.from.startMs || songMs >= round.chart.durationMs) return;
  // Feedback belongs to the physical key press, independent of timing or score.
  audio.playTap();
  const decision = round.judge.tap(songMs);
  if (!decision) return;
  strike = { turn: decision.turn, impactMs: songMs, verdict: decision.verdict,
    grade: decision.verdict === 'hit' ? gradeFor(decision.errorMs) : undefined };
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const missFade = (age: number) => ease(age / 44) * (1 - ease((age - 74) / 185));

function applyDecision(decision: Decision, active: Turn | null, mode: RoundMode, songMs: number) {
  const { phrase, verdict } = decision;
  const turn = phrase.turns.at(-1)!;
  if (verdict === 'hit' && isChallenge(mode)) windowStarts[phrase.index] = songMs;
  if (turn !== active) return;
  const startedMs = strike?.turn === turn ? Math.max(songMs, strike.impactMs + REBOUND_MS) : songMs;
  resolution = { turn, verdict, startedMs };
}

let ready = false;
let pendingFrame: number | null = null;
let nextMenuFrame = 0;

function requestPaint() {
  if (!ready || contextLost || document.hidden || pendingFrame !== null || outsideWorkshop()) return;
  pendingFrame = requestAnimationFrame(renderFrame);
}

function outsideWorkshop() {
  return screen === 'home' || screen === 'scenes' || screen === 'hill' || screen === 'sports';
}

function renderFrame(now: number) {
  pendingFrame = null;
  if (contextLost || document.hidden || outsideWorkshop()) return;
  const menu = screen === 'welcome' || screen === 'difficulty';
  if (menu && !reducedMotion.matches) {
    if (now < nextMenuFrame - 1) return requestPaint();
    const interval = 1000 / 30;
    nextMenuFrame = (now - nextMenuFrame >= interval ? now : nextMenuFrame) + interval;
  } else nextMenuFrame = 0;
  paint(now);
  // Stop drawing once the last drill reaction or the final bow has settled.
  if (round || (menu && !reducedMotion.matches)
      || (screen === 'practice-done' && resultShow?.lastBeat)
      || (resultShow && screen === 'result' && now - resultShow.at < 2100)) requestPaint();
}

function paint(now: number) {
  if (contextLost) return;
  frame.poseFrame = REST;
  frame.move = null;
  frame.signals = undefined;
  frame.lamp = screen === 'welcome' ? 0.47 : screen === 'result' ? 0.56 : 0.17;
  frame.press = 0;
  frame.touch = 0;
  frame.cueOne = 0;
  frame.cueTwo = 0;
  frame.echoCue = false;
  frame.waitCue = false;
  frame.sparkMs = null;
  frame.missLight = 0;
  frame.show = null;
  frame.reducedMotion = reducedMotion.matches;
  if (screen === 'welcome' || screen === 'difficulty') {
    const age = Math.max(0, now - menuStart);
    sampleMenu(titleShow, age, frame.reducedMotion);
    frame.show = titleShow;
    frame.poseFrame = idleTile(age, frame.reducedMotion);
    if (!frame.reducedMotion) frame.lamp += 0.057 * Math.sin(age / 1140);
  }

  if (round) {
    if (!audio.running) {
      interrupt();
      stage.render(frame);
      return;
    }
    const songMs = audio.position();
    const elapsed = songMs - (round.mode === 'calibration' ? 0 : round.from.startMs);
    const count = Math.ceil(-elapsed / BEAT_MS);
    const counting = count > 0 && count <= COUNT_IN_BEATS;
    setHint(countIn, counting ? String(count) : '');
    setCountingVisual(stageElement, counting);
    if (round.mode === 'calibration') {
      setHoldVisual(stageElement, false, 0);
      if (songMs >= CALIBRATION_DURATION_MS) {
        finish(round, now);
      } else {
        let beat = CALIBRATION_BEATS - 1;
        while (beat >= 0 && songMs < calibrationTimes[beat]) beat--;
        setHint(practiceTip, `听着音乐每拍按一下  ${beat + 1} / ${CALIBRATION_BEATS}`);
        paintCalibrationHud(round.taps, beat);
        if (counting) frame.poseFrame = countInTile(elapsed, frame.reducedMotion);
        if (beat >= 0) frame.cueTwo = recoil(songMs - calibrationTimes[beat]);
      }
    } else if (songMs >= round.chart.durationMs) {
      setHoldVisual(stageElement, false, 0);
      songProgressFill.style.setProperty('--progress', '1');
      for (const decision of round.judge.advance(songMs)) applyDecision(decision, null, round.mode, songMs);
      if (isChallenge(round.mode)) frame.lamp = 0.56;
      finish(round, now);
    } else if (elapsed >= 0) {
      songProgressFill.style.setProperty('--progress', clamp(songMs / round.chart.durationMs).toFixed(4));
      const { chart, judge, mode } = round;
      const phrase = phraseAt(chart, songMs)!;
      const turn = turnAt(phrase, songMs)!;
      for (const decision of judge.advance(songMs)) applyDecision(decision, turn, mode, songMs);
      frame.signals = signals?.sample(songMs, judge.sustain, offsetMs);
      const prop = frame.signals?.prop;
      setHoldVisual(stageElement, prop?.state === 'hold', prop?.progress ?? 0);
      const beats = judge.beats(songMs);
      feedback.paint(beats, songMs);
      if (!signals) paintGuide(turn, songMs, judge);
      if (isChallenge(mode)) {
        sampleShow(workshopShow, songMs, turn, offsetMs, frame.reducedMotion);
        frame.show = workshopShow;
        frame.lamp += 0.085 * ease((songMs - barStartMs(9)) / (4 * BAR_MS))
          + 0.13 * ease((songMs - barStartMs(13)) / (8 * BAR_MS))
          + 0.095 * ease((songMs - barStartMs(21)) / (4 * BAR_MS));
        let lit = 0;
        for (let i = 0; i < windowStarts.length; i += 1) {
          const windowAge = songMs - windowStarts[i];
          windowLevels[i] = windowAge >= 0 ? 0.78 + 0.22 * clamp(windowAge / 65) : 0;
          windowGlints[i] = windowAge / 480;
          if (windowAge >= 0) lit++;
          const state = windowAge >= 0 ? 'lit' : judge.decisions[i] && judge.decisions[i]?.verdict !== 'hit'
            ? 'out' : i === phrase.index ? 'current' : 'dark';
          if (panes[i].dataset.state !== state) panes[i].dataset.state = state;
        }
        const score = String(lit).padStart(2, '0');
        if (litCount.textContent !== score) litCount.textContent = score;
      }
      const next = turn.endMs - songMs < PREPARE_MS && turn.endMs < chart.durationMs
        ? turnAt(phraseAt(chart, turn.endMs)!, turn.endMs) : undefined;
      paintExchange(turn, songMs, next);
      // Match the latest judgement even during the next windup. Ignore pre-pause history.
      const latest = beats.at(-1);
      frame.move = workshopMove(turn, chart.sourceStartMs, songMs, frame.press,
        latest && latest.atMs >= round.from.startMs ? latest : undefined, offsetMs, frame.reducedMotion);
      if (latest && latest.atMs >= round.from.startMs) {
        const age = reactionAge(latest, songMs, offsetMs);
        frame.poseFrame = reactionTile(frame.poseFrame, latest, age, frame.reducedMotion);
        if (latest.verdict === 'miss') frame.missLight = missFade(age);
      }
      if (frame.signals?.prop) windLamp(frame, frame.signals.prop);
    } else if (counting) {
      songProgressFill.style.setProperty('--progress', '0');
      setHoldVisual(stageElement, false, 0);
      const first = round.from.turns[0];
      frame.signals = signals?.sample(songMs, round.judge.sustain, offsetMs);
      if (!signals) setHint(practiceTip, instructions[first.pattern].call, 'call');
      frame.poseFrame = countInTile(elapsed, frame.reducedMotion);
      if (!frame.reducedMotion && first.callMs[0] - songMs < PREPARE_MS) {
        frame.poseFrame = grooveTile(first, songMs, null, false);
      }
    }
  }
  if (screen === 'practice-done' && resultShow?.lastBeat) {
    // The last triplet can be judged just milliseconds before the drill ends.
    // Let its face finish on the report without delaying the controls.
    const { lastBeat, chart, at } = resultShow;
    const age = reactionAge(lastBeat, chart.durationMs + now - at, offsetMs);
    const resting = poseTile('listen', 0);
    frame.poseFrame = reactionTile(resting, lastBeat, age, frame.reducedMotion);
    if (frame.poseFrame === resting) resultShow = null;
  }
  if (screen === 'result' && resultShow) {
    const age = Math.max(0, now - resultShow.at);
    const full = resultShow.hits === resultShow.chart.phrases.length;
    // Let the sweep reach the last two windows before the report covers them.
    if (frame.reducedMotion || age >= (full ? 1540 : 620)) stageElement.removeAttribute('data-curtain');
    frame.poseFrame = resultTile(age, resultShow.hits, resultShow.chart.phrases.length, frame.reducedMotion);
    const songMs = resultShow.chart.durationMs + age;
    sampleShow(workshopShow, songMs, null, offsetMs, frame.reducedMotion);
    if (!frame.reducedMotion && full && age < 1540) {
      workshopShow.comet = (age - 350) / 1190;
    }
    frame.show = workshopShow;
    for (let i = 0; i < windowStarts.length; i += 1) windowGlints[i] = (songMs - windowStarts[i]) / 480;
  }
  stage.render(frame);
}

function paintGuide(turn: Turn, songMs: number, judge: Judge) {
  const phase = songMs < turn.handoffMs ? 'call' : 'reply';
  setHint(practiceTip, instructions[turn.pattern][phase], phase);
  if (beatGuide.hidden) beatGuide.hidden = false;
  if (beatGuide.dataset.pattern !== turn.pattern) beatGuide.dataset.pattern = turn.pattern;
  for (const [index, marker] of guideMarks.entries()) {
    const note = index >= 4 && index - 4 < turn.targetsMs.length ? judge.replyNote(turn, index - 4, songMs) : null;
    const state = guideState(turn, index, songMs, note);
    const hidden = state === 'hidden';
    if (marker.hidden !== hidden) marker.hidden = hidden;
    if (marker.dataset.beat !== state) marker.dataset.beat = state;
  }
}

function paintExchange(turn: Turn, songMs: number, next?: Turn) {
  const call = recoil(callAge(turn, songMs));
  const live = strike?.turn === turn ? strike : null;
  const impact = live ? songMs - live.impactMs : Infinity;
  const player = recoil(impact);
  frame.poseFrame = grooveTile(turn, songMs, live, frame.reducedMotion, next);
  frame.press = Math.max(call, player);
  frame.echoCue = true;
  frame.cueOne = songMs < turn.handoffMs ? 0.21 + 0.79 * call : 0;
  frame.cueTwo = songMs >= turn.handoffMs ? 0.36 + 0.64 * player : 0;
  frame.waitCue = turn.restMs !== undefined && songMs >= turn.restMs;

  if (live?.verdict === 'hit' && impact >= 0) {
    const grade = live.grade!;
    const weight = grade === 'perfect' ? 1 : grade === 'great' ? 0.72 : 0.43;
    frame.lamp += (1 - frame.lamp) * weight * 0.46 * (1 - ease(impact / 205));
    frame.touch = 1 - ease(impact / 125);
    if (!frame.reducedMotion && grade !== 'good') {
      frame.sparkGrade = grade;
      frame.sparkMs = impact;
    }
  }

  if (resolution?.turn !== turn || songMs < resolution.startedMs) return;
  const age = songMs - resolution.startedMs;
  frame.cueTwo *= 1 - ease(age / 190);
  if (resolution.verdict === 'hit') frame.lamp += (1 - frame.lamp) * 0.65 * (1 - ease(age / 370));
}

stageElement.addEventListener('click', event => {
  if (crossing.busy) event.stopPropagation();
}, true);

stageElement.addEventListener('click', (event) => {
  if (screen === 'result' && stageElement.hasAttribute('data-curtain')) {
    stageElement.removeAttribute('data-curtain');
    if (!(event.target as Element).closest('button')) return;
  }
  const target = (event.target as Element).closest<HTMLButtonElement>('[data-action]');
  const action = target?.dataset.action;
  if (action === 'settings') return openSettings();
  if (screen === 'hill' || screen === 'sports') return;
  if (action === 'enter' || action === 'scenes') return selectScene();
  if (action === 'home') return void crossing.travel(home, true);
  if (action && screen === 'scenes') return enterScene(action);
  if (target && action === 'preview') void togglePreview(target);
  if (action === 'pause') interrupt();
  if (action === 'challenge') show('difficulty', settingsTriggerButton('音频与延迟设置') + difficultyMenu());
  if (action && Object.hasOwn(charts, action)) void start(action as RoundMode);
  if (action === 'restart') void start(restartMode);
  if (action === 'resume' || action === 'retry-audio') void start(restartMode, true);
  if (action === 'calibrate') {
    calibrationOrigin = { screen: screen === 'paused' ? 'paused' : 'welcome' };
    void start('calibration');
  }
  if (action === 'calibration-return') {
    returnFromCalibration();
  }
  if (action === 'title') welcome();
  if (action === 'reload') location.reload();
});

window.addEventListener('keydown', (event) => {
  if (event.defaultPrevented) return;
  if (settingsOpen) {
    if (event.code === 'Escape') {
      event.preventDefault();
      closeSettings();
    }
    return;
  }
  if (crossing.busy) {
    if (['Escape', 'Enter', 'Space'].includes(event.code)) event.preventDefault();
    return;
  }
  if (screen === 'home' && ['Enter', 'Space'].includes(event.code) && !(event.target instanceof HTMLButtonElement)) {
    event.preventDefault();
    if (!event.repeat) selectScene();
    return;
  }
  if (event.code === 'Escape' && screen === 'scenes') return void crossing.travel(home, true);
  if (screen === 'sports') return sports.key(event);
  if (screen === 'hill') return hill.key(event);
  if (screen === 'scenes' && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.code)) {
    event.preventDefault();
    const cards = Array.from(overlay.querySelectorAll<HTMLButtonElement>('.scene-card'));
    const index = Math.max(0, cards.findIndex(card => card === document.activeElement));
    const step = event.code === 'ArrowLeft' || event.code === 'ArrowUp' ? -1 : 1;
    let next = (index + step + cards.length) % cards.length;
    if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
      // Follow the nearest card in the next visual row in either orientation.
      const point = cards[index].getBoundingClientRect();
      let best = Infinity;
      cards.forEach((card, i) => {
        const rect = card.getBoundingClientRect();
        const dy = (rect.top - point.top) * step;
        if (dy < point.height / 2) return;
        const distance = dy + Math.abs(rect.left + rect.width / 2 - point.left - point.width / 2);
        if (distance < best) { best = distance; next = i; }
      });
    }
    cards[next].focus({ preventScroll: true });
    return;
  }
  if (event.code === 'Escape' && preview) {
    preview.abort();
    return;
  }
  if (event.code === 'Escape' && screen === 'welcome') return selectScene();
  if (event.code === 'Escape' && screen === 'difficulty') {
    event.preventDefault();
    welcome();
    stageElement.querySelector<HTMLElement>('[data-action="challenge"]')?.focus({ preventScroll: true });
    return;
  }
  if (event.code === 'Escape' && screen === 'paused') {
    event.preventDefault();
    if (event.repeat) return;
    if (checkpoint?.mode === restartMode) void start(restartMode, true);
    else if (restartMode === 'calibration') returnFromCalibration();
    else welcome();
    return;
  }
  if (event.code === 'Escape' && (round || screen === 'arming')) {
    event.preventDefault();
    interrupt();
    return;
  }
  if (event.code === 'KeyR' && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey
      && (screen === 'paused' || screen === 'result' || screen === 'practice-done')) {
    event.preventDefault();
    if (!event.repeat) void start(restartMode);
    return;
  }
  if (event.code === 'Space' && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey
      && !(event.target instanceof HTMLButtonElement)
      && !(event.target instanceof HTMLInputElement)
      && !(event.target instanceof HTMLSelectElement)
      && !(event.target instanceof HTMLTextAreaElement)
      && (screen === 'welcome' || screen === 'paused' || screen === 'result' || screen === 'practice-done' || screen === 'difficulty')) {
    event.preventDefault();
    if (!event.repeat) overlay.querySelector<HTMLButtonElement>('button.gold, .panel button')?.click();
  }
});
window.addEventListener('blur', interrupt);
reducedMotion.addEventListener('change', requestPaint);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (pendingFrame !== null) cancelAnimationFrame(pendingFrame);
    pendingFrame = null;
    interrupt();
  } else requestPaint();
});

canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  contextLost = true;
  if (outsideWorkshop()) return;
  interrupt();
  interruptedPanel = { screen, content: overlay.innerHTML };
  show('error', panel('画面暂时断开', '<p>等待图形设备恢复，或重新加载游戏。</p>', button('reload', '重新加载')));
});
canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  const previous = interruptedPanel;
  interruptedPanel = null;
  if (outsideWorkshop()) return;
  if (previous && previous.screen !== 'loading') show(previous.screen, previous.content);
  else if (ready) welcome();
});

async function initialize(showWelcome = true): Promise<boolean> {
  show('loading', panel(workshopTitle(getSettings().cat), '<p>正在布置工作台…</p>'), false);
  try {
    if (ready) {
      await stage.loadCat();
    } else {
      stage = new WorkshopStage(canvas);
      await stage.load();
    }
    ready = true;
    if (!contextLost && showWelcome) welcome();
    return !contextLost;
  } catch (error) {
    console.error('Mallow workshop setup failed', error);
    show('error', panel('工坊暂时无法打开', '<p>请检查资源是否加载，并在支持 WebGL 2 的浏览器中重试。</p>',
      button('scenes', '切换场景') + button('reload', '重新加载')));
    return false;
  }
}

home();

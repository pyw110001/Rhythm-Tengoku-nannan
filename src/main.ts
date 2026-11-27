import '@fontsource/pixelify-sans/latin-700.css';
import './style.css';
import { WorkshopAudio } from './audio.ts';
import {
  BAR_MS, BEAT_MS, CALIBRATION_BEATS, CHALLENGE, COUNT_IN_BEATS, Judge, MAX_CALIBRATION_MS,
  MISS_GRACE_MS, PRACTICE, PRACTICE_A, PRACTICE_B, PRACTICE_ECHO,
  calibrationOffset, echoHandoffMs, phraseAt, reviewPattern, summarize,
} from './rhythm.ts';
import type { Chart, Decision, Phrase, Verdict } from './rhythm.ts';
import {
  CONTACT_MS, ECHO_HOLD_MS, ECHO_REBOUND_MS, REST, ease, echoBody, echoDemoStrike, echoTile,
  mallowFrame, reactionTile, strikeDuration, victoryTile,
} from './motion.ts';
import type { EchoResolution, EchoStrike, Reaction } from './motion.ts';
import { createShowFrame, sampleShow } from './show.ts';
import { WorkshopStage } from './stage.ts';
import type { Frame } from './stage.ts';
import { button, challengeResult, panel, patternNames, practiceResult, titleMenu } from './menus.ts';

const charts = {
  practice: PRACTICE, 'practice-a': PRACTICE_A, 'practice-b': PRACTICE_B,
  'practice-echo': PRACTICE_ECHO, challenge: CHALLENGE,
};
type RoundMode = keyof typeof charts;
type Mode = RoundMode | 'calibration';
type ChartRound = { mode: RoundMode; chart: Chart; judge: Judge };
type Round = ChartRound | { mode: 'calibration'; taps: number[] };
type Screen = 'loading' | 'welcome' | 'arming' | 'playing' | 'paused' | 'practice-done'
  | 'result' | 'calibrated' | 'error';
type EchoPhase = 'listen' | 'ready' | 'answer' | 'result';

const stageElement = document.querySelector<HTMLElement>('.stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#workshop')!;
const overlay = document.querySelector<HTMLElement>('.overlay')!;
const controls = document.querySelector<HTMLElement>('.controls')!;
const countIn = document.querySelector<HTMLElement>('.count-in')!;
const practiceTip = document.querySelector<HTMLElement>('.practice-tip')!;
const audio = new WorkshopAudio();
const storageKey = 'mallow-workshop/offset-ms';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const windowLevels = CHALLENGE.phrases.map(() => 0);
const windowStarts = CHALLENGE.phrases.map(() => Infinity);
const windowGlints = CHALLENGE.phrases.map(() => -1);
const workshopShow = createShowFrame();
const frame: Frame = {
  poseFrame: REST, lamp: 0.45, press: 0, touch: 0,
  cueOne: 0, cueTwo: 0, echoCue: false, guide: 0, sparkMs: null, missLight: 0,
  windows: windowLevels, windowGlints, show: null, reducedMotion: false,
};

let stage: WorkshopStage;
let screen: Screen = 'loading';
let round: Round | null = null;
let reaction: Reaction | null = null;
const echoStrikes: EchoStrike[] = [];
let echoResolution: EchoResolution | null = null;
let premature: { phrase: Phrase; untilMs: number } | null = null;
let restartMode: Mode = 'practice';
let lastGameMode: RoundMode = 'practice';
let calibrationReturn: 'welcome' | 'paused' = 'welcome';
let resultAt = Infinity;
let victoryAt = Infinity;
let sequence = 0;
let contextLost = false;
let offsetMs = readOffset();

function readOffset(): number {
  try {
    const saved = Number(localStorage.getItem(storageKey));
    return Number.isFinite(saved) && Math.abs(saved) <= MAX_CALIBRATION_MS ? saved : 0;
  } catch {
    return 0;
  }
}

function signed(value: number) {
  return value > 0 ? `+${value}` : String(value);
}

function setHint(element: HTMLElement, value: string, phase?: EchoPhase) {
  if (element.dataset.phase !== phase) {
    if (phase) element.dataset.phase = phase;
    else delete element.dataset.phase;
  }
  element.hidden = value.length === 0;
  if (element.textContent !== value) element.textContent = value;
}

function show(next: Screen, content = '', focus = true) {
  screen = next;
  stageElement.dataset.screen = next;
  stageElement.dataset.keyDown = 'false';
  controls.hidden = next !== 'playing';
  overlay.hidden = content.length === 0;
  overlay.innerHTML = content;
  setHint(countIn, '');
  setHint(practiceTip, '');
  if (focus) (overlay.querySelector<HTMLButtonElement>('button.gold, .panel button') ?? stageElement).focus({ preventScroll: true });
}

function welcome() {
  clearWindows();
  show('welcome', titleMenu());
}

function paused() {
  const next = restartMode === 'calibration' ? '重做校准' : '重开本轮';
  show('paused', panel('已暂停', `<p>延迟补偿 <span class="digits">${signed(offsetMs)} ms</span></p>`,
    button('restart', next) + (restartMode === 'calibration' ? '' : button('calibrate', '延迟校准', true))
      + button('title', '回到标题', true)));
}

function clearWindows() {
  windowStarts.fill(Infinity);
  windowLevels.fill(0);
  windowGlints.fill(-1);
}

function clearMotion() {
  reaction = null;
  echoStrikes.length = 0;
  echoResolution = null;
  premature = null;
}

async function start(mode: Mode) {
  if (screen === 'arming' || screen === 'playing' || contextLost) return;
  const attempt = ++sequence;
  restartMode = mode;
  if (mode !== 'calibration') lastGameMode = mode;
  clearWindows();
  clearMotion();
  resultAt = Infinity;
  victoryAt = Infinity;
  show('arming', panel('准备开灯', '<p>正在启动音频…</p>'), false);

  try {
    await audio.unlock();
    if (attempt !== sequence) return;
    const recording = mode === 'challenge' ? await audio.loadChallengeMusic() : undefined;
    if (attempt !== sequence) return;
    if (document.hidden) {
      paused();
      return;
    }
    if (mode === 'calibration') {
      audio.playCalibration();
      round = { mode, taps: [] };
    } else {
      const chart = charts[mode];
      audio.playChart(chart, recording);
      round = { mode, chart, judge: new Judge(chart, offsetMs) };
    }
    show('playing');
    stageElement.focus({ preventScroll: true });
  } catch (error) {
    if (attempt !== sequence) return;
    console.error('Mallow audio setup failed', error);
    audio.stop();
    round = null;
    show('error', panel('音频暂时无法播放', '<p>检查配乐文件和浏览器的声音输出后重试。</p>', button('retry-audio', '重试')));
  }
}

function interrupt() {
  if (!round && screen !== 'arming') return;
  sequence += 1;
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
      offsetMs = measured;
      try {
        localStorage.setItem(storageKey, String(offsetMs));
      } catch {
        // The offset still applies to this tab when browser storage is disabled.
      }
    }
    const detail = measured === null
      ? '<p>跟拍次数不足。跟着节拍声再试一次。</p>'
      : `<p>本轮延迟补偿 <span class="digits">${signed(offsetMs)} ms</span></p>`;
    show('calibrated', panel('跟拍校准', detail,
      button('calibration-return', calibrationReturn === 'welcome' ? '回到标题' : '返回暂停') + button('restart', '再校准', true)));
    return;
  }

  const { total, patterns } = summarize(run.judge.decisions);
  if (run.mode !== 'challenge') {
    show('practice-done', practiceResult(patterns));
    return;
  }

  windowLevels.forEach((_, index) => {
    windowLevels[index] = run.judge.decisions[index]?.verdict === 'hit' ? 1 : 0;
  });
  const totalWindows = CHALLENGE.phrases.length;
  resultAt = now;
  victoryAt = total.hit === totalWindows ? now : Infinity;
  show('result', challengeResult(total, totalWindows, patterns, reviewPattern(patterns)));
}

function tap(eventMs: number) {
  if (!round) return;
  const songMs = audio.position(eventMs);
  if (round.mode === 'calibration') {
    if (songMs >= -BEAT_MS * 0.45 && songMs < BEAT_MS * CALIBRATION_BEATS) round.taps.push(songMs);
    return;
  }

  const decision = round.judge.tap(songMs);
  if (!decision) {
    const phrase = round.mode === 'challenge' ? null : round.judge.beforeAnswer(songMs);
    if (phrase) premature = { phrase, untilMs: audio.position() + 540 };
    return;
  }
  premature = null;
  const { phrase, verdict } = decision;
  const now = audio.position();
  if (phrase.pattern === 'echo') {
    const previous = echoStrikes.at(-1);
    const prior = previous?.phrase === phrase ? previous : null;
    if (!prior) echoStrikes.length = 0;
    // Keep each audible strike visible when two real presses arrive during the same downstroke.
    const startedMs = prior ? Math.max(now, prior.impactMs + ECHO_HOLD_MS) : now;
    const requestedImpact = Math.max(now + CONTACT_MS, startedMs + ECHO_HOLD_MS);
    const impactMs = audio.feedbackAt(verdict === 'hit' ? 'tap' : 'echo-extra', requestedImpact);
    const from = echoBody(phrase, startedMs, prior, echoResolution);
    echoStrikes.push({ phrase, verdict: verdict === 'hit' ? 'hit' : 'extra', from, startedMs, impactMs });
  } else {
    const impactMs = audio.feedbackAt(verdict === 'hit' ? 'lamp' : 'wrong', now + strikeDuration(verdict));
    reaction = { phrase, verdict, startedMs: now, impactMs };
    if (verdict === 'hit' && round.mode === 'challenge') windowStarts[phrase.index] = impactMs;
  }
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const cuePulse = (age: number) => age >= 0 && age < 155 ? clamp((155 - age) / 55) : 0;
const missFade = (age: number) => ease(age / 44) * (1 - ease((age - 74) / 185));
const feedbackWords: Record<Verdict, string> = {
  hit: '点亮了', early: '按早了', late: '按晚了', miss: '漏拍', extra: '多按',
};

function applyDecision(decision: Decision, active: Phrase, mode: RoundMode, songMs: number) {
  const { phrase, verdict } = decision;
  if (phrase.pattern !== 'echo') {
    if (phrase === active && verdict === 'miss') reaction = { phrase, verdict, startedMs: songMs };
    return;
  }
  if (verdict === 'early' || verdict === 'late') return;
  const last = echoStrikes.at(-1);
  const reboundEnd = last?.phrase === phrase ? last.impactMs + ECHO_REBOUND_MS : songMs;
  const readyMs = Math.max(songMs, reboundEnd);
  const visible = phrase === active && readyMs < phrase.endMs;
  const startedMs = visible && verdict === 'hit' ? audio.feedbackAt('lamp', readyMs) : visible ? readyMs : songMs;
  if (verdict === 'hit' && mode === 'challenge') windowStarts[phrase.index] = startedMs;
  if (visible && startedMs < phrase.endMs) {
    const from = echoBody(phrase, startedMs, last ?? null, null);
    echoResolution = { phrase, verdict, from, startedMs, outcome: decision.echo };
  }
}

function paint(now: number) {
  if (contextLost) return;
  frame.poseFrame = screen === 'result' && now > victoryAt ? victoryTile(now - victoryAt) : REST;
  frame.lamp = screen === 'welcome' ? 0.47 : screen === 'result' ? 0.56 : 0.17;
  frame.press = 0;
  frame.touch = 0;
  frame.cueOne = 0;
  frame.cueTwo = 0;
  frame.echoCue = false;
  frame.guide = 0;
  frame.sparkMs = null;
  frame.missLight = 0;
  frame.show = null;
  frame.reducedMotion = reducedMotion.matches;

  if (round) {
    if (!audio.running) {
      interrupt();
      stage.render(frame);
      return;
    }
    const songMs = audio.position(now);
    const count = Math.ceil(-songMs / BEAT_MS);
    const counting = count > 0 && count <= COUNT_IN_BEATS;
    setHint(countIn, counting ? String(count) : '');
    if (round.mode === 'calibration') {
      const beat = Math.floor(songMs / BEAT_MS);
      if (beat >= CALIBRATION_BEATS) {
        finish(round, now);
      } else {
        setHint(practiceTip, `跟着每一声按空格  ${Math.max(0, beat + 1)} / ${CALIBRATION_BEATS}`);
        if (beat >= 0) frame.cueTwo = cuePulse(songMs - beat * BEAT_MS);
      }
    } else if (songMs >= round.chart.durationMs) {
      round.judge.advance(songMs);
      if (round.mode === 'challenge') frame.lamp = 0.56;
      finish(round, now);
    } else if (songMs >= 0) {
      const { chart, judge, mode } = round;
      const phrase = phraseAt(chart, songMs)!;
      for (const decision of judge.advance(songMs)) applyDecision(decision, phrase, mode, songMs);
      if (mode === 'challenge') {
        sampleShow(workshopShow, songMs, phrase, offsetMs, frame.reducedMotion);
        frame.show = workshopShow;
        frame.lamp += 0.085 * ease((songMs - 8 * BAR_MS) / (4 * BAR_MS))
          + 0.13 * ease((songMs - 12 * BAR_MS) / (8 * BAR_MS))
          + 0.095 * ease((songMs - 20 * BAR_MS) / (4 * BAR_MS));
        for (let i = 0; i < windowStarts.length; i += 1) {
          const windowAge = songMs - windowStarts[i];
          windowLevels[i] = windowAge >= 0 ? 0.78 + 0.22 * clamp(windowAge / 65) : 0;
          windowGlints[i] = windowAge / 480;
        }
      }
      if (phrase.pattern === 'echo') paintEcho(phrase, mode, songMs);
      else setHint(practiceTip, paintSingle(phrase, mode, songMs));
    }
  }
  if (screen === 'result') {
    const songMs = CHALLENGE.durationMs + Math.max(0, now - resultAt);
    sampleShow(workshopShow, songMs, null, offsetMs, frame.reducedMotion);
    frame.show = workshopShow;
    for (let i = 0; i < windowStarts.length; i += 1) windowGlints[i] = (songMs - windowStarts[i]) / 480;
  }
  stage.render(frame);
}

function paintSingle(phrase: Phrase, mode: RoundMode, songMs: number): string {
  const active = reaction?.phrase === phrase ? reaction : null;
  frame.cueOne = cuePulse(songMs - phrase.cuesMs[0]);
  frame.cueTwo = cuePulse(songMs - phrase.cuesMs[1]);
  const target = phrase.targetsMs[0];
  const demoStartsMs = target - CONTACT_MS;
  const visible: Reaction | null = phrase.demonstration && songMs >= demoStartsMs
    ? { phrase, verdict: 'hit', startedMs: demoStartsMs, impactMs: target } : active;
  const body = mallowFrame(phrase, songMs, visible);
  frame.poseFrame = reactionTile(body, songMs, visible);
  if (visible?.verdict === 'miss') frame.missLight = missFade(songMs - visible.startedMs);
  else if (visible) paintImpact(songMs - visible.impactMs, visible.verdict === 'hit', false);
  if (mode === 'challenge') return '';
  if (!phrase.demonstration && !active) frame.guide = cuePulse(songMs - target);
  if (active && songMs - active.startedMs < 520) return feedbackWords[active.verdict];
  if (premature?.phrase === phrase && songMs <= premature.untilMs) return '先听完两声';
  const pattern = patternNames[phrase.pattern];
  return phrase.demonstration ? `${pattern} · 示范` : `${pattern} · 跟练 ${phrase.index % 4}/3`;
}

function echoResultText({ verdict, outcome }: EchoResolution): string {
  if (verdict === 'hit') return '复奏完成';
  const parts: string[] = [];
  if (outcome?.missedIndices.length) parts.push(`漏第 ${outcome.missedIndices.map((index) => index + 1).join('、')} 拍`);
  if (outcome?.extraCount) parts.push(`多按 ${outcome.extraCount} 次`);
  return parts.join(' · ') || feedbackWords[verdict];
}

function paintEcho(phrase: Phrase, mode: RoundMode, songMs: number) {
  const practicing = mode !== 'challenge';
  const sinceHandoff = songMs - echoHandoffMs(phrase);
  const answerAge = songMs - phrase.answerMs;
  let phase: EchoPhase = answerAge >= 0 ? 'answer' : sinceHandoff >= 0 ? 'ready' : 'listen';
  frame.echoCue = true;
  if (phase === 'listen') {
    let pulse = 0;
    for (const cue of phrase.cuesMs) pulse = Math.max(pulse, cuePulse(songMs - cue));
    frame.cueOne = 0.22 + 0.78 * pulse;
  } else {
    frame.cueTwo = phase === 'ready' ? 0.14 + 0.3 * ease(sinceHandoff / BEAT_MS) : 0.32 + 0.68 * cuePulse(answerAge);
  }
  while (echoStrikes.length > 1 && echoStrikes[1].startedMs <= songMs) echoStrikes.shift();
  const strike = phrase.demonstration ? echoDemoStrike(phrase, songMs)
    : echoStrikes[0]?.phrase === phrase ? echoStrikes[0] : null;
  const resolution: EchoResolution | null = phrase.demonstration
    ? { phrase, verdict: 'hit', from: REST, startedMs: phrase.closeMs + MISS_GRACE_MS }
    : echoResolution?.phrase === phrase ? echoResolution : null;
  frame.poseFrame = echoTile(phrase, songMs, strike, resolution);
  if (strike) paintImpact(songMs - strike.impactMs, strike.verdict === 'hit', true);
  if (resolution && songMs >= resolution.startedMs) {
    phase = 'result';
    const age = songMs - resolution.startedMs;
    frame.cueTwo *= 1 - ease(age / 190);
    if (resolution.verdict === 'hit') {
      frame.lamp += (1 - frame.lamp) * 0.65 * (1 - ease(age / 370));
    } else if (resolution.verdict === 'miss' || resolution.outcome?.missedIndices.length) {
      frame.missLight = missFade(age);
    }
  }

  if (practicing || phrase.section === 'transition') {
    for (const target of phrase.targetsMs) frame.guide = Math.max(frame.guide, cuePulse(songMs - target));
  }
  if (resolution && phase === 'result') {
    setHint(practiceTip, echoResultText(resolution), phase);
    return;
  }
  if (practicing && phase === 'listen' && premature?.phrase === phrase && songMs <= premature.untilMs) {
    setHint(practiceTip, '先听完整句', phase);
    return;
  }
  let label = phase === 'listen' ? '听木铃' : phase === 'ready' ? '准备' : phrase.demonstration ? '看 Mallow 复奏' : '轮到你';
  if (!practicing && phrase.section === 'transition') {
    if (phase === 'listen') label += ' · 下一小节复奏';
    if (phase === 'answer') label += ' · 用空格照原节拍打';
  }
  if (practicing && phase === 'answer' && phrase.targetsMs[0] > phrase.answerMs) label += ' · 先空半拍';
  const step = practicing ? `复奏 ${Math.floor(phrase.index / 2) + 1}/4 · ` : '';
  setHint(practiceTip, step + label, phase);
}

function paintImpact(impact: number, hit: boolean, quick: boolean) {
  if (impact < 0) return;
  frame.press = (0.77 + 0.23 * ease(impact / 14)) * (1 - ease((impact - (quick ? ECHO_HOLD_MS : 38)) / (quick ? 74 : 100)));

  if (hit) {
    const flash = quick ? 0.14 * (1 - ease(impact / 138)) : clamp(1 - Math.max(0, impact - 100) / 300);
    frame.lamp += (1 - frame.lamp) * flash;
    if (quick) frame.touch = 1 - ease(impact / 125);
    if (!frame.reducedMotion) frame.sparkMs = impact;
  }
}

stageElement.addEventListener('click', (event) => {
  const action = (event.target as Element).closest<HTMLButtonElement>('[data-action]')?.dataset.action;
  if (action === 'pause') interrupt();
  if (action && Object.hasOwn(charts, action)) void start(action as RoundMode);
  if (action === 'restart' || action === 'retry-audio') void start(restartMode);
  if (action === 'calibrate') {
    calibrationReturn = screen === 'welcome' ? 'welcome' : 'paused';
    void start('calibration');
  }
  if (action === 'calibration-return') {
    restartMode = lastGameMode;
    if (calibrationReturn === 'welcome') welcome();
    else paused();
  }
  if (action === 'title') welcome();
  if (action === 'reload') location.reload();
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Escape' && (round || screen === 'arming')) {
    event.preventDefault();
    interrupt();
  }
  if (event.code !== 'Space' || !round || event.altKey || event.ctrlKey || event.metaKey
      || event.isComposing || event.target instanceof HTMLButtonElement) return;
  event.preventDefault();
  if (event.repeat) return;
  stageElement.dataset.keyDown = 'true';
  tap(event.timeStamp);
});

window.addEventListener('keyup', (event) => {
  if (event.code === 'Space') stageElement.dataset.keyDown = 'false';
});
window.addEventListener('blur', interrupt);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) interrupt();
});

canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  contextLost = true;
  interrupt();
  show('error', panel('画面暂时断开', '<p>等待图形设备恢复，或重新加载游戏。</p>', button('reload', '重新加载')));
});
canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  paused();
});

async function initialize() {
  show('loading', panel('Mallow 的夜灯工坊', '<p>正在布置工作台…</p>'), false);
  try {
    stage = new WorkshopStage(canvas);
    await stage.load();
    stage.renderer.setAnimationLoop(paint);
    welcome();
  } catch (error) {
    console.error('Mallow workshop setup failed', error);
    show('error', panel('工坊暂时无法打开', '<p>请检查资源是否加载，并在支持 WebGL 2 的浏览器中重试。</p>',
      button('reload', '重新加载')));
  }
}

void initialize();

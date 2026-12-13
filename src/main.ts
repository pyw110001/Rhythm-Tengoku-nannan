import '@fontsource/pixelify-sans/latin-700.css';
import './style.css';
import { WorkshopAudio } from './audio.ts';
import {
  BAR_MS, BEAT_MS, CALIBRATION_BEATS, CHALLENGE, COUNT_IN_BEATS, EASY_CHALLENGE, Judge, MAX_CALIBRATION_MS,
  MISS_GRACE_MS, PRACTICE, PRACTICE_A, PRACTICE_B, PRACTICE_EASY_ECHO, PRACTICE_ECHO, PRACTICE_RELAY,
  calibrationOffset, isReply, phraseAt, reviewPattern, summarize, turnAt,
} from './rhythm.ts';
import type { Chart, Decision, Difficulty, Phrase, ReplyTurn, SingleTurn, Turn, Verdict } from './rhythm.ts';
import { GUIDE_LEAD_MS, guideMark, replyPhase, showTargets } from './guidance.ts';
import type { ReplyPhase } from './guidance.ts';
import {
  CONTACT_MS, ECHO_HOLD_MS, ECHO_REBOUND_MS, REST, countInTile, ease, echoDemoStrike, echoTile, echoTravel,
  idleTile, mallowFrame, reactionTile, resultTile, strikeDuration,
} from './motion.ts';
import type { EchoResolution, EchoStrike, Reaction } from './motion.ts';
import { createShowFrame, sampleMenu, sampleShow } from './show.ts';
import { WorkshopStage } from './stage.ts';
import type { Frame } from './stage.ts';
import { button, challengeResult, difficultyMenu, difficultyNames, panel, patternNames, practiceResult, titleMenu } from './menus.ts';

const charts = {
  practice: PRACTICE, 'practice-a': PRACTICE_A, 'practice-b': PRACTICE_B,
  'practice-echo': PRACTICE_ECHO, 'practice-easy-echo': PRACTICE_EASY_ECHO, 'practice-relay': PRACTICE_RELAY,
  easy: EASY_CHALLENGE, advanced: CHALLENGE,
};
type RoundMode = keyof typeof charts;
type Mode = RoundMode | 'calibration';
type ChartRound = { mode: RoundMode; chart: Chart; judge: Judge };
type Round = ChartRound | { mode: 'calibration'; taps: number[] };
type Screen = 'loading' | 'welcome' | 'difficulty' | 'arming' | 'playing' | 'paused' | 'practice-done'
  | 'result' | 'calibrated' | 'error';

const isChallenge = (mode: Mode): mode is Difficulty => mode === 'easy' || mode === 'advanced';

const stageElement = document.querySelector<HTMLElement>('.stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#workshop')!;
const overlay = document.querySelector<HTMLElement>('.overlay')!;
const controls = document.querySelector<HTMLElement>('.controls')!;
const countIn = document.querySelector<HTMLElement>('.count-in')!;
const practiceTip = document.querySelector<HTMLElement>('.practice-tip')!;
const beatGuide = document.querySelector<HTMLElement>('.beat-guide')!;
const guideMarks = Array.from(beatGuide.querySelectorAll<HTMLElement>('i'));
const streetScore = document.querySelector<HTMLElement>('.street-score')!;
const litCount = streetScore.querySelector('b')!;
const streetWindows = streetScore.querySelector('.street-windows')!;
const panes = CHALLENGE.phrases.map(() => streetWindows.appendChild(document.createElement('i')));
const audio = new WorkshopAudio();
const storageKey = 'mallow-workshop/offset-ms';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const windowLevels = CHALLENGE.phrases.map(() => 0);
const windowStarts = CHALLENGE.phrases.map(() => Infinity);
const windowGlints = CHALLENGE.phrases.map(() => -1);
const workshopShow = createShowFrame();
const titleShow = createShowFrame();
const frame: Frame = {
  poseFrame: REST, lamp: 0.45, press: 0, touch: 0,
  cueOne: 0, cueTwo: 0, echoCue: false, waitCue: false, sparkMs: null, missLight: 0,
  windows: windowLevels, windowGlints, show: null, reducedMotion: false,
};

let stage: WorkshopStage;
let screen: Screen = 'loading';
let menuStart = 0;
let round: Round | null = null;
let reaction: Reaction | null = null;
const echoStrikes: EchoStrike[] = [];
let echoResolution: (EchoResolution & { text: string }) | null = null;
let premature: { turn: Turn; untilMs: number } | null = null;
let restartMode: Mode = 'practice';
let lastGameMode: RoundMode = restartMode;
let calibrationReturn: 'welcome' | 'paused' = 'welcome';
let resultShow: { at: number; hits: number; chart: Chart } | null = null;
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

function setHint(element: HTMLElement, value: string, phase?: ReplyPhase) {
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
  beatGuide.hidden = true;
  streetScore.hidden = next !== 'playing' || !round || !isChallenge(round.mode);
  if (!streetScore.hidden) {
    litCount.textContent = '00';
    for (const pane of panes) pane.removeAttribute('data-state');
  }
  if (focus) (overlay.querySelector<HTMLButtonElement>('button.gold, .panel button') ?? stageElement).focus({ preventScroll: true });
}

function welcome() {
  menuStart = performance.now();
  clearWindows();
  resultShow = null;
  show('welcome', titleMenu());
}

function paused() {
  const next = restartMode === 'calibration' ? '重做校准' : '重开本轮';
  const difficulty = isChallenge(restartMode) ? `${difficultyNames[restartMode]} · ` : '';
  show('paused', panel('已暂停', `<p>${difficulty}延迟补偿 <span class="digits">${signed(offsetMs)} ms</span></p>`,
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
  resultShow = null;
  show('arming', panel('准备开灯', '<p>正在启动音频…</p>'), false);

  try {
    await audio.unlock();
    if (attempt !== sequence) return;
    const recording = isChallenge(mode) ? await audio.loadChallengeMusic() : undefined;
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
  if (!isChallenge(run.mode)) {
    show('practice-done', practiceResult(patterns, run.mode === 'practice-easy-echo'));
    return;
  }

  windowLevels.forEach((_, index) => {
    windowLevels[index] = run.judge.decisions[index]?.verdict === 'hit' ? 1 : 0;
  });
  resultShow = { at: now, hits: total.hit, chart: run.chart };
  show('result', challengeResult(run.mode, total, run.chart.phrases.length, patterns, reviewPattern(patterns)));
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
    const turn = isChallenge(round.mode) ? null : round.judge.beforeAnswer(songMs);
    if (turn) premature = { turn, untilMs: audio.position() + 540 };
    return;
  }
  premature = null;
  const { phrase, turn, verdict } = decision;
  const now = audio.position();
  if (isReply(turn)) {
    const previous = echoStrikes.at(-1);
    const prior = previous?.turn === turn ? previous : null;
    if (!prior) echoStrikes.length = 0;
    // Keep each audible strike visible when two real presses arrive during the same downstroke.
    const startedMs = prior ? Math.max(now, prior.impactMs + ECHO_HOLD_MS) : now;
    const requestedImpact = Math.max(now + CONTACT_MS, startedMs + ECHO_HOLD_MS);
    const impactMs = audio.feedbackAt(verdict === 'hit' ? 'tap' : 'echo-extra', requestedImpact);
    const from = echoTravel(turn, startedMs, prior);
    echoStrikes.push({ turn, verdict: verdict === 'hit' ? 'hit' : 'extra',
      targetIndex: decision.targetIndex, from, startedMs, impactMs });
  } else {
    const impactMs = audio.feedbackAt(verdict === 'hit' ? 'lamp' : 'wrong', now + strikeDuration(verdict));
    reaction = { turn, verdict, startedMs: now, impactMs };
    if (verdict === 'hit' && isChallenge(round.mode)) windowStarts[phrase.index] = impactMs;
  }
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const cuePulse = (age: number) => age >= 0 && age < 155 ? clamp((155 - age) / 55) : 0;
const missFade = (age: number) => ease(age / 44) * (1 - ease((age - 74) / 185));
const feedbackWords: Record<Verdict, string> = {
  hit: '点亮了', early: '按早了', late: '按晚了', miss: '漏拍', extra: '多按',
};

function applyDecision(decision: Decision, active: Turn | null, mode: RoundMode, songMs: number) {
  const { phrase, verdict } = decision;
  const turn = phrase.turns.at(-1)!;
  if (!isReply(turn)) {
    if (turn === active && verdict === 'miss') reaction = { turn, verdict, startedMs: songMs };
    return;
  }
  if (verdict === 'early' || verdict === 'late') return;
  const last = echoStrikes.at(-1);
  const reboundEnd = last?.turn === turn ? last.impactMs + ECHO_REBOUND_MS : songMs;
  const readyMs = Math.max(songMs, reboundEnd);
  const visible = turn === active && readyMs < turn.endMs;
  const startedMs = visible && verdict === 'hit' ? audio.feedbackAt('lamp', readyMs) : visible ? readyMs : songMs;
  if (verdict === 'hit' && isChallenge(mode)) windowStarts[phrase.index] = startedMs;
  if (visible && startedMs < turn.endMs) {
    const missed = decision.replies?.some(({ missedIndices }) => missedIndices.length > 0) ?? false;
    echoResolution = { turn, verdict, startedMs, missed, text: echoResultText(decision) };
  }
}

function paint(now: number) {
  if (contextLost) return;
  frame.poseFrame = REST;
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
      for (const decision of round.judge.advance(songMs)) applyDecision(decision, null, round.mode, songMs);
      if (isChallenge(round.mode)) frame.lamp = 0.56;
      finish(round, now);
    } else if (songMs >= 0) {
      const { chart, judge, mode } = round;
      const phrase = phraseAt(chart, songMs)!;
      const turn = turnAt(phrase, songMs)!;
      for (const decision of judge.advance(songMs)) applyDecision(decision, turn, mode, songMs);
      paintGuide(turn, mode, songMs, judge);
      if (isChallenge(mode)) {
        sampleShow(workshopShow, songMs, turn, offsetMs, frame.reducedMotion);
        frame.show = workshopShow;
        frame.lamp += 0.085 * ease((songMs - 8 * BAR_MS) / (4 * BAR_MS))
          + 0.13 * ease((songMs - 12 * BAR_MS) / (8 * BAR_MS))
          + 0.095 * ease((songMs - 20 * BAR_MS) / (4 * BAR_MS));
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
      if (isReply(turn)) paintEcho(phrase, turn, mode, songMs);
      else paintSingle(phrase, turn, mode, songMs);
    } else if (counting) {
      frame.poseFrame = countInTile(songMs, frame.reducedMotion);
    }
  }
  if (screen === 'result' && resultShow) {
    const age = Math.max(0, now - resultShow.at);
    frame.poseFrame = resultTile(age, resultShow.hits, resultShow.chart.phrases.length, frame.reducedMotion);
    const songMs = resultShow.chart.durationMs + age;
    sampleShow(workshopShow, songMs, null, offsetMs, frame.reducedMotion);
    if (!frame.reducedMotion && resultShow.hits === resultShow.chart.phrases.length && age < 1540) {
      workshopShow.comet = (age - 350) / 1190;
    }
    frame.show = workshopShow;
    for (let i = 0; i < windowStarts.length; i += 1) windowGlints[i] = (songMs - windowStarts[i]) / 480;
  }
  stage.render(frame);
}

function paintGuide(turn: Turn, mode: RoundMode, songMs: number, judge: Judge) {
  const guided = showTargets(turn, isChallenge(mode) ? mode : null);
  const reply = isReply(turn);
  if (beatGuide.hidden) beatGuide.hidden = false;
  for (const [index, marker] of guideMarks.entries()) {
    const hidden = reply && index >= turn.targetsMs.length;
    if (marker.hidden !== hidden) marker.hidden = hidden;
    if (hidden) continue;
    const note = reply ? judge.replyNote(turn, index, songMs)
      : reaction?.turn !== turn ? null : reaction.verdict === 'hit' ? 'hit' : 'miss';
    const state = guideMark(turn, index, songMs, guided, note);
    if (marker.dataset.beat !== state) marker.dataset.beat = state;
    if (state === 'lead') {
      const age = songMs - turn.targetsMs[reply ? index : 0];
      const scale = frame.reducedMotion ? 1.4 : 1 + 0.74 * -age / GUIDE_LEAD_MS;
      marker.style.setProperty('--ring-scale', scale.toFixed(2));
    }
  }
}

function paintSingle(phrase: Phrase, turn: SingleTurn, mode: RoundMode, songMs: number) {
  const active = reaction?.turn === turn ? reaction : null;
  frame.cueOne = cuePulse(songMs - turn.cuesMs[0]);
  frame.cueTwo = cuePulse(songMs - turn.cuesMs[1]);
  const target = turn.targetsMs[0];
  const demoStartsMs = target - CONTACT_MS;
  const visible: Reaction | null = turn.demonstration && songMs >= demoStartsMs
    ? { turn, verdict: 'hit', startedMs: demoStartsMs, impactMs: target } : active;
  const body = mallowFrame(turn, songMs, visible);
  frame.poseFrame = reactionTile(body, songMs, visible);
  if (visible?.verdict === 'miss') frame.missLight = missFade(songMs - visible.startedMs);
  else if (visible) paintImpact(songMs - visible.impactMs, visible.verdict === 'hit', false);
  if (active) {
    const word = active.verdict === 'hit' && !isChallenge(mode) ? '跟上了' : feedbackWords[active.verdict];
    return setHint(practiceTip, word, active.verdict === 'hit' ? 'result' : 'extra');
  }
  if (premature?.turn === turn && songMs <= premature.untilMs) return setHint(practiceTip, '先听完两声', 'listen');
  const listening = songMs < turn.cuesMs[1];
  const pattern = patternNames[turn.pattern];
  const text = isChallenge(mode) ? listening ? '听两声' : '等一拍 · 按空格'
    : turn.demonstration ? `${pattern} · 示范` : `${pattern} · 跟练 ${phrase.index % 4}/3`;
  setHint(practiceTip, text, listening ? 'listen' : 'answer');
}

function echoResultText({ verdict, phrase, replies = [] }: Decision): string {
  if (verdict === 'hit') return phrase.pattern === 'relay' ? '接拍完成' : '复奏完成';
  const parts: string[] = [];
  replies.forEach(({ missedIndices, extraCount }, index) => {
    const round = replies.length > 1 ? `第 ${index + 1} 轮` : '';
    if (missedIndices.length) parts.push(`${round}漏第 ${missedIndices.map((note) => note + 1).join('、')} 拍`);
    if (extraCount) parts.push(`${round}多按 ${extraCount} 次`);
  });
  return parts.join(' · ') || feedbackWords[verdict];
}

function paintEcho(phrase: Phrase, turn: ReplyTurn, mode: RoundMode, songMs: number) {
  const practicing = !isChallenge(mode);
  const short = turn.pattern === 'relay';
  const sinceHandoff = songMs - turn.handoffMs;
  let phase = replyPhase(turn, songMs);
  frame.echoCue = true;
  if (phase === 'listen') {
    let pulse = 0;
    for (const cue of turn.cuesMs) pulse = Math.max(pulse, cuePulse(songMs - cue));
    frame.cueOne = 0.22 + 0.78 * pulse;
  } else if (phase === 'ready') {
    frame.cueTwo = 0.14 + 0.3 * ease(sinceHandoff / (turn.answerMs - turn.handoffMs));
  } else if (phase === 'waiting') {
    frame.waitCue = true;
    frame.cueTwo = 0.82;
  } else {
    frame.cueTwo = 0.32 + 0.68 * cuePulse(songMs - turn.targetsMs[0]);
  }
  while (echoStrikes.length > 1 && echoStrikes[1].startedMs <= songMs) echoStrikes.shift();
  const strike = turn.demonstration ? echoDemoStrike(turn, songMs)
    : echoStrikes[0]?.turn === turn ? echoStrikes[0] : null;
  const resolution = turn.demonstration
    ? { turn, verdict: 'hit' as const, missed: false, startedMs: turn.closeMs + MISS_GRACE_MS, text: '示范完成' }
    : echoResolution?.turn === turn ? echoResolution : null;
  frame.poseFrame = echoTile(turn, songMs, strike, resolution, frame.reducedMotion);
  if (strike) paintImpact(songMs - strike.impactMs, strike.verdict === 'hit', true);
  if (resolution && songMs >= resolution.startedMs) {
    phase = 'result';
    const age = songMs - resolution.startedMs;
    frame.cueTwo *= 1 - ease(age / 190);
    if (resolution.verdict === 'hit' && !turn.demonstration) {
      frame.lamp += (1 - frame.lamp) * 0.65 * (1 - ease(age / 370));
    } else if (resolution.missed) {
      frame.missLight = missFade(age);
    }
  }

  if (resolution && phase === 'result') {
    setHint(practiceTip, resolution.text, resolution.verdict === 'hit' ? phase : 'extra');
    return;
  }
  if (strike?.verdict === 'extra' && songMs >= strike.impactMs && songMs < strike.impactMs + 190) {
    setHint(practiceTip, '多按了', 'extra');
    return;
  }
  if (practicing && phase === 'listen' && premature?.turn === turn && songMs <= premature.untilMs) {
    setHint(practiceTip, '先听完整句', phase);
    return;
  }
  const notes = `${turn.targetsMs.length} 下`;
  const timing = short ? '本小节接' : '下小节接';
  const twoTurns = phrase.turns.length > 1 && !phrase.turns.some((item) => item.demonstration);
  const turnLabel = twoTurns ? `第 ${phrase.turns.indexOf(turn) + 1} 轮 · ` : '';
  const listen = twoTurns ? `听完接 ${notes}` : `${turn.demonstration ? '示范' : '听木铃'} · ${timing} ${notes}`;
  const ready = turn.targetsMs[0] > turn.answerMs ? '准备 · 先空半拍' : `准备 · 接 ${notes}`;
  const label = phase === 'listen' ? listen
    : phase === 'ready' ? ready
    : phase === 'waiting' ? `等半拍 · ${notes}`
    : turn.demonstration ? `看 Mallow ${short ? '接拍' : '复奏'}` : `接拍 · ${notes}`;
  setHint(practiceTip, turnLabel + label, phase);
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
  if (action === 'challenge') show('difficulty', difficultyMenu());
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
  if (event.code === 'Escape' && screen === 'difficulty') {
    event.preventDefault();
    welcome();
    stageElement.querySelector<HTMLElement>('[data-action="challenge"]')?.focus({ preventScroll: true });
    return;
  }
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

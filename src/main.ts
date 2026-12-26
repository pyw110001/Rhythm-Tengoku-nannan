import '@fontsource/pixelify-sans/latin-700.css';
import './style.css';
import './hill.css';
import { HillGame } from './hill-game.ts';
import { WorkshopAudio } from './audio.ts';
import {
  BAR_MS, BEAT_MS, CALIBRATION_BEATS, CALIBRATION_DURATION_MS, CHALLENGE, COUNT_IN_BEATS, EASY_CHALLENGE, Judge, MAX_CALIBRATION_MS,
  PRACTICE, PRACTICE_BAR, PRACTICE_FILL, PRACTICE_PAIR, PRACTICE_STOP,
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
import type { Frame } from './stage.ts';
import { BeatFeedback } from './feedback.ts';
import { gradeFor, recordBest, scoreBeats } from './score.ts';
import { button, challengeResult, difficultyMenu, difficultyNames, panel, practiceResult, scenesMenu, titleMenu } from './menus.ts';

const charts = {
  practice: PRACTICE, 'practice-pair': PRACTICE_PAIR, 'practice-bar': PRACTICE_BAR,
  'practice-fill': PRACTICE_FILL, 'practice-stop': PRACTICE_STOP,
  easy: EASY_CHALLENGE, advanced: CHALLENGE,
};
type RoundMode = keyof typeof charts;
type Mode = RoundMode | 'calibration';
type ChartRound = { mode: RoundMode; chart: Chart; judge: Judge; from: Phrase };
type Round = ChartRound | { mode: 'calibration'; taps: number[] };
type Screen = 'scenes' | 'hill' | 'loading' | 'welcome' | 'difficulty' | 'arming' | 'playing' | 'paused' | 'practice-done'
  | 'result' | 'calibrated' | 'error';

const isChallenge = (mode: Mode): mode is Difficulty => mode === 'easy' || mode === 'advanced';

const stageElement = document.querySelector<HTMLElement>('.stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#workshop')!;
const overlay = document.querySelector<HTMLElement>('.overlay')!;
const controls = document.querySelector<HTMLElement>('.controls')!;
const feedback = new BeatFeedback(controls);
const countIn = document.querySelector<HTMLElement>('.count-in')!;
const practiceTip = document.querySelector<HTMLElement>('.practice-tip')!;
const beatGuide = document.querySelector<HTMLElement>('.beat-guide')!;
const guideMarks = Array.from(beatGuide.querySelectorAll<HTMLElement>('i'));
const streetScore = document.querySelector<HTMLElement>('.street-score')!;
const litCount = streetScore.querySelector('b')!;
const streetWindows = streetScore.querySelector('.street-windows')!;
const panes = CHALLENGE.phrases.map(() => streetWindows.appendChild(document.createElement('i')));
const audio = new WorkshopAudio();
let preview: AbortController | null = null;
const storageKey = 'mallow-workshop/offset-ms';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const hill = new HillGame(document.querySelector<HTMLElement>('#hill')!, selectScene, reducedMotion);

const windowLevels = CHALLENGE.phrases.map(() => 0);
const windowStarts = CHALLENGE.phrases.map(() => Infinity);
const windowGlints = CHALLENGE.phrases.map(() => -1);
const workshopShow = createShowFrame();
const titleShow = createShowFrame();
const frame: Frame = {
  poseFrame: REST, lamp: 0.45, press: 0, touch: 0,
  cueOne: 0, cueTwo: 0, echoCue: false, waitCue: false, sparkMs: null, sparkGrade: 'great', missLight: 0,
  windows: windowLevels, windowGlints, show: null, reducedMotion: false,
};

let stage: WorkshopStage;
let screen: Screen = 'loading';
let menuStart = 0;
let round: Round | null = null;
let checkpoint: ChartRound | null = null;
let strike: Strike | null = null;
let resolution: Resolution | null = null;
let restartMode: Mode = 'practice';
let lastGameMode: RoundMode = restartMode;
let calibrationReturn: 'welcome' | 'paused' = 'welcome';
let resultShow: { at: number; hits: number; chart: Chart; lastBeat?: BeatEvent } | null = null;
let sequence = 0;
let contextLost = false;
let interruptedPanel: { screen: Screen; content: string } | null = null;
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
  stageElement.toggleAttribute('data-curtain', next === 'result' && !reducedMotion.matches);
  stageElement.dataset.keyDown = 'false';
  controls.hidden = next !== 'playing';
  overlay.hidden = content.length === 0;
  overlay.innerHTML = content;
  setHint(countIn, '');
  setHint(practiceTip, '');
  beatGuide.hidden = true;
  streetScore.hidden = next !== 'playing' || !round || !isChallenge(round.mode);
  if (!streetScore.hidden) {
    litCount.textContent = String(windowLevels.filter(level => level > 0).length).padStart(2, '0');
    panes.forEach((pane, index) => pane.dataset.state = windowLevels[index] ? 'lit' : 'dark');
  }
  if (focus) (overlay.querySelector<HTMLButtonElement>('button.gold, .panel button') ?? stageElement).focus({ preventScroll: true });
  requestPaint();
}

function selectScene() {
  hill.leave();
  show('scenes', scenesMenu());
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
  const back = restartMode === 'calibration' && calibrationReturn === 'paused'
    ? button('calibration-return', '返回暂停', true) : '';
  show('paused', panel('已暂停', `<p>${difficulty}${detail} · 延迟补偿 <span class="digits">${signed(offsetMs)} ms</span></p>`,
    (resume ? button('resume', '继续游戏') : '') + button('restart', next, !!resume)
      + (restartMode === 'calibration' ? back : button('calibrate', '延迟校准', true))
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
      const judge = saved?.judge ?? new Judge(chart, offsetMs);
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
      offsetMs = measured;
      try {
        localStorage.setItem(storageKey, String(offsetMs));
      } catch {
        // The offset still applies to this tab when browser storage is disabled.
      }
    }
    const detail = measured === null
      ? '<p>跟拍次数不足。请跟着低音和刷鼓，每拍按一次空格。</p>'
      : `<p>本轮延迟补偿 <span class="digits">${signed(offsetMs)} ms</span></p>`;
    show('calibrated', panel('跟拍校准', detail,
      button('calibration-return', calibrationReturn === 'welcome' ? '回到标题' : '返回暂停') + button('restart', '再校准', true)));
    return;
  }

  const { total, patterns } = summarize(run.judge.decisions);
  const beats = run.judge.beats(run.chart.durationMs);
  const score = scoreBeats(beats);
  resultShow = { at: now, hits: total.hit, chart: run.chart, lastBeat: beats.at(-1) };
  if (!isChallenge(run.mode)) {
    show('practice-done', practiceResult(patterns, score));
    return;
  }

  windowLevels.forEach((_, index) => {
    windowLevels[index] = run.judge.decisions[index]?.verdict === 'hit' ? 1 : 0;
  });
  const best = recordBest(run.mode, score.score);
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
  if (!ready || contextLost || document.hidden || pendingFrame !== null || screen === 'scenes' || screen === 'hill') return;
  pendingFrame = requestAnimationFrame(renderFrame);
}

function renderFrame(now: number) {
  pendingFrame = null;
  if (contextLost || document.hidden || screen === 'scenes' || screen === 'hill') return;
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
    if (round.mode === 'calibration') {
      if (songMs >= CALIBRATION_DURATION_MS) {
        finish(round, now);
      } else {
        let beat = CALIBRATION_BEATS - 1;
        while (beat >= 0 && songMs < calibrationTimes[beat]) beat--;
        setHint(practiceTip, `听着音乐每拍按一下  ${beat + 1} / ${CALIBRATION_BEATS}`);
        if (counting) frame.poseFrame = countInTile(elapsed, frame.reducedMotion);
        if (beat >= 0) frame.cueTwo = recoil(songMs - calibrationTimes[beat]);
      }
    } else if (songMs >= round.chart.durationMs) {
      for (const decision of round.judge.advance(songMs)) applyDecision(decision, null, round.mode, songMs);
      if (isChallenge(round.mode)) frame.lamp = 0.56;
      finish(round, now);
    } else if (elapsed >= 0) {
      const { chart, judge, mode } = round;
      const phrase = phraseAt(chart, songMs)!;
      const turn = turnAt(phrase, songMs)!;
      for (const decision of judge.advance(songMs)) applyDecision(decision, turn, mode, songMs);
      const beats = judge.beats(songMs);
      feedback.paint(beats, songMs);
      paintGuide(turn, songMs, judge);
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
      if (latest && latest.atMs >= round.from.startMs) {
        const age = reactionAge(latest, songMs, offsetMs);
        frame.poseFrame = reactionTile(frame.poseFrame, latest, age, frame.reducedMotion);
        if (latest.verdict === 'miss') frame.missLight = missFade(age);
      }
    } else if (counting) {
      const first = round.from.turns[0];
      setHint(practiceTip, instructions[first.pattern].call, 'call');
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

stageElement.addEventListener('click', (event) => {
  if (screen === 'hill') return;
  const target = (event.target as Element).closest<HTMLButtonElement>('[data-action]');
  const action = target?.dataset.action;
  if (action === 'scenes') return selectScene();
  if (action === 'workshop') {
    if (ready && !contextLost) welcome();
    else if (contextLost) show('error', panel('工坊暂时无法打开', '<p>图形设备正在恢复。</p>', button('scenes', '切换场景')));
    else void initialize();
    return;
  }
  if (action === 'hill') {
    show('hill');
    void hill.enter();
    return;
  }
  if (target && action === 'preview') void togglePreview(target);
  if (action === 'pause') interrupt();
  if (action === 'challenge') show('difficulty', difficultyMenu());
  if (action && Object.hasOwn(charts, action)) void start(action as RoundMode);
  if (action === 'restart') void start(restartMode);
  if (action === 'resume' || action === 'retry-audio') void start(restartMode, true);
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
  if (screen === 'hill') {
    if (event.code === 'Escape') hill.escape();
    return;
  }
  if (screen === 'scenes' && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.code)) {
    event.preventDefault();
    const first = event.code === 'ArrowLeft' || event.code === 'ArrowUp';
    overlay.querySelectorAll<HTMLButtonElement>('.scene-card')[first ? 0 : 1].focus();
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
  if (screen === 'hill' || screen === 'scenes') return;
  interrupt();
  interruptedPanel = { screen, content: overlay.innerHTML };
  show('error', panel('画面暂时断开', '<p>等待图形设备恢复，或重新加载游戏。</p>', button('reload', '重新加载')));
});
canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  const previous = interruptedPanel;
  interruptedPanel = null;
  if (screen === 'hill' || screen === 'scenes') return;
  if (previous && previous.screen !== 'loading') show(previous.screen, previous.content);
  else if (ready) welcome();
});

async function initialize() {
  show('loading', panel('Mallow 的夜灯工坊', '<p>正在布置工作台…</p>'), false);
  try {
    stage = new WorkshopStage(canvas);
    await stage.load();
    ready = true;
    if (!contextLost) welcome();
  } catch (error) {
    console.error('Mallow workshop setup failed', error);
    show('error', panel('工坊暂时无法打开', '<p>请检查资源是否加载，并在支持 WebGL 2 的浏览器中重试。</p>',
      button('scenes', '切换场景') + button('reload', '重新加载')));
  }
}

selectScene();

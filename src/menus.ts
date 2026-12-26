import { BPM, PATTERNS, TRACK, phraseCount } from './rhythm.ts';
import type { Difficulty, Pattern, VerdictCounts } from './rhythm.ts';
import type { PersonalBest, Score } from './score.ts';

export const patternNames = { pair: '两拍', bar: '四拍', stop: '顿奏', fill: '加花' } as const;
export const difficultyNames: Record<Difficulty, string> = { easy: '轻松', advanced: '进阶' };
const art = `${import.meta.env.BASE_URL}art/`;

export function button(action: string, label: string, secondary = false) {
  return `<button type="button" class="menu-button${secondary ? ' secondary' : ''}" data-action="${action}">${label}</button>`;
}

export function panel(title: string, body: string, actions = '') {
  return `<section class="panel" aria-label="${title}"><h1>${title}</h1>${body}${actions ? `<div class="actions">${actions}</div>` : ''}</section>`;
}

function woodButton(action: string, label: string, variant = 'dark') {
  return `<button type="button" class="wood-button ${variant}" data-action="${action}">${label}</button>`;
}

export function scenesMenu() {
  return `<section class="scene-picker" aria-label="选择场景">
    <h1 class="screen-reader">选择场景</h1>
    <img class="scene-art" src="${art}scenes.webp" alt="" draggable="false">
    <button class="scene-card" data-action="workshop" type="button" aria-label="夜灯工坊 · 空格敲击">
      <span class="screen-reader">夜灯工坊</span>
    </button>
    <button class="scene-card" data-action="hill" type="button" aria-label="蒲公英山丘 · 麦克风轻吹">
      <span class="screen-reader">蒲公英山丘</span>
    </button>
  </section>`;
}

export function titleMenu() {
  return `<section class="wood-plaque title-menu" aria-labelledby="game-title">
    <img class="plaque-art" src="${art}title-plaque.webp" alt="">
    <h1 id="game-title" class="screen-reader">Mallow 的夜灯工坊</h1>
    <p class="opening-rule">猫拍一、二，你按空格接三、四。</p>
    <div class="title-actions">
      ${woodButton('practice', '开始练习', 'gold')}
      ${woodButton('challenge', '正式挑战')}
      ${woodButton('calibrate', '延迟校准', 'plain')}
    </div>
  </section>
  <button class="scene-back" type="button" data-action="scenes">切换场景</button>
  <p class="music-credit">
    <button type="button" data-action="preview" aria-label="试听${TRACK.title}" aria-pressed="false">试听</button>
    <span>${TRACK.title}</span> · Suno · ${BPM} BPM
  </p>`;
}

export function difficultyMenu() {
  return `<section class="panel difficulty-menu" aria-labelledby="difficulty-title">
    <h1 id="difficulty-title">选择难度</h1>
    <div class="difficulty-options">
      <button type="button" class="menu-button gold" data-action="easy" aria-label="轻松" aria-describedby="easy-rule">
        <strong>轻松</strong><span id="easy-rule">轮流两拍或四拍，顿奏时拍三下</span>
      </button>
      <button type="button" class="menu-button secondary" data-action="advanced" aria-label="进阶" aria-describedby="advanced-rule">
        <strong>进阶</strong><span id="advanced-rule">加花时，两拍均匀打三下</span>
      </button>
    </div>
    ${button('title', '回到标题', true)}
  </section>`;
}

function tally(counts: VerdictCounts) {
  return `<span>漏拍 <b class="digits">${counts.miss}</b></span><span>多按 <b class="digits">${counts.extra}</b></span>`;
}

function report({ rating, score, counts, maxCombo, bins, total }: Score, best?: PersonalBest) {
  const peak = Math.max(1, ...bins);
  const bars = bins.map((count, i) => {
    const ms = (i - 10) * 10;
    return `<i title="${ms} ms · ${count} 拍" style="--level:${100 * count / peak}%"></i>`;
  }).join('');
  const record = best
    ? best.improved ? '<span class="record new-best">个人新纪录</span>'
      : `<span class="record">个人最佳 <b>${best.score}</b></span>`
    : `<span class="record">练习 · ${total} 拍</span>`;
  return `<section class="beat-report" aria-label="逐拍成绩">
    <div class="report-summary">
      <strong class="rating" data-rating="${rating}" aria-label="评级 ${rating}" title="S ≥ 95000 · A ≥ 85000 · B ≥ 70000 · C ＜ 70000">${rating}</strong>
      <div class="score-column">
        <strong class="points" aria-label="得分 ${score}">${score}</strong>
        ${record}
        <span>最高连击 <b>${maxCombo}</b></span>
      </div>
      <figure class="timing-chart">
        <figcaption>命中偏差 <span>/ ms</span></figcaption>
        <div class="timing-bars">${bars}</div>
        <div class="timing-axis"><span>快 −100</span><span>0</span><span>+100 慢</span></div>
      </figure>
    </div>
    <div class="grade-totals">
      <span>PERFECT <b>${counts.perfect}</b></span>
      <span>GREAT <b>${counts.great}</b></span>
      <span>GOOD <b>${counts.good}</b></span>
      <span>MISS <b>${counts.miss}</b></span>
      <span>多按 <b>${counts.extra}</b></span>
    </div>
  </section>`;
}

export function challengeResult(difficulty: Difficulty, counts: VerdictCounts, total: number,
  patterns: Record<Pattern, VerdictCounts>, review: Pattern, score: Score, best: PersonalBest) {
  const breakdown = PATTERNS.filter((pattern) => phraseCount(patterns[pattern]) > 0).map((pattern) => {
    const scores = patterns[pattern];
    return `<span>${patternNames[pattern]} <b class="digits">${scores.hit}/${phraseCount(scores)}</b></span>`;
  }).join('');
  return `${report(score, best)}<section class="wood-plaque score-menu" aria-labelledby="score-title">
    <img class="plaque-art" src="${art}score-plaque.webp" alt="">
    <div class="score-details">
      <div class="score-overview">
        <h1 id="score-title">夜班结束</h1>
        <p class="result-label">点亮 <strong class="result-score">${counts.hit}/${total}</strong> 扇窗</p>
        <div class="tally" aria-label="失误乐句">${tally(counts)}</div>
      </div>
      <div class="pattern-scores" aria-label="各拍型完成情况">
        <span class="result-difficulty">${difficultyNames[difficulty]}</span>${breakdown}
      </div>
    </div>
    <div class="score-actions">
      ${woodButton(difficulty, '再挑战', 'gold')}
      ${woodButton('practice-' + review, '重练' + patternNames[review])}
      ${woodButton('title', '回到标题')}
    </div>
  </section>`;
}

export function practiceResult(patterns: Record<Pattern, VerdictCounts>, score: Score) {
  let rows = '';
  for (const pattern of PATTERNS) {
    const counts = patterns[pattern];
    const attempts = phraseCount(counts);
    if (!attempts) continue;
    rows += `<li><h2>${patternNames[pattern]}</h2><strong class="digits">${counts.hit}/${attempts}</strong>
      <div class="tally">${tally(counts)}</div>${woodButton('practice-' + pattern, '重练' + patternNames[pattern])}</li>`;
  }
  return `${report(score)}<section class="wood-plaque practice-menu" aria-labelledby="practice-title">
    <img class="plaque-art" src="${art}score-plaque.webp" alt="">
    <h1 id="practice-title">练习完成</h1>
    <ul>${rows}</ul>
    <div class="score-actions">
      ${woodButton('challenge', '正式挑战', 'gold')}
      ${phraseCount(patterns.stop) ? '' : woodButton('practice-stop', '顿奏练习')}
      ${phraseCount(patterns.fill) ? '' : woodButton('practice-fill', '加花练习')}
      ${woodButton('title', '回到标题')}
    </div>
  </section>`;
}

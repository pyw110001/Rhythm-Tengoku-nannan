import { PATTERNS, phraseCount } from './rhythm.ts';
import type { Pattern, VerdictCounts } from './rhythm.ts';

export const patternNames = { A: '基础型', B: '半拍型', echo: '复奏' } as const;
const practiceActions = { A: 'practice-a', B: 'practice-b', echo: 'practice-echo' } as const;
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

export function titleMenu() {
  return `<section class="wood-plaque title-menu" aria-labelledby="game-title">
    <img class="plaque-art" src="${art}title-plaque.png" alt="">
    <h1 id="game-title" class="screen-reader">Mallow 的夜灯工坊</h1>
    <p class="opening-rule">听到第二声，等一拍按空格。</p>
    <div class="title-actions">
      ${woodButton('practice', '开始练习', 'gold')}
      ${woodButton('challenge', '正式挑战')}
      ${woodButton('calibrate', '延迟校准', 'plain')}
    </div>
  </section>
  <p class="music-credit">音乐 <a href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1500068" target="_blank" rel="noopener noreferrer">The Show Must Be Go · Kevin MacLeod</a>
    · 24 小节剪辑 · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a></p>`;
}

const errors = [ ['early', '早按'], ['late', '晚按'], ['miss', '漏拍'], ['extra', '多按'] ] as const;

function tally(counts: VerdictCounts, pattern?: Pattern) {
  const columns = pattern === 'echo' ? errors.slice(2) : pattern ? errors.slice(0, 3) : errors;
  return columns.map(([key, label]) => `<span>${label} <b class="digits">${counts[key]}</b></span>`).join('');
}

export function challengeResult(counts: VerdictCounts, total: number, patterns: Record<Pattern, VerdictCounts>, review: Pattern) {
  const breakdown = PATTERNS.map((pattern) => {
    const scores = patterns[pattern];
    return `<span>${patternNames[pattern]} <b class="digits">${scores.hit}/${phraseCount(scores)}</b></span>`;
  }).join('');
  return `<section class="wood-plaque score-menu" aria-labelledby="score-title">
    <img class="plaque-art" src="${art}score-plaque.png" alt="">
    <div class="score-details">
      <div class="score-overview">
        <h1 id="score-title">夜班结束</h1>
        <p class="result-label">点亮 <strong class="result-score">${counts.hit}/${total}</strong> 扇窗</p>
        <div class="tally">${tally(counts)}</div>
      </div>
      <div class="pattern-scores" aria-label="各拍型完成情况">${breakdown}</div>
    </div>
    <div class="score-actions">
      ${woodButton('challenge', '再挑战', 'gold')}
      ${woodButton(practiceActions[review], '重练' + patternNames[review])}
      ${woodButton('title', '回到标题')}
    </div>
  </section>`;
}

export function practiceResult(patterns: Record<Pattern, VerdictCounts>) {
  let rows = '';
  for (const pattern of PATTERNS) {
    const counts = patterns[pattern];
    const attempts = phraseCount(counts);
    if (!attempts) continue;
    rows += `<li><h2>${patternNames[pattern]}</h2><strong class="digits">${counts.hit}/${attempts}</strong>
      <div class="tally">${tally(counts, pattern)}</div>${woodButton(practiceActions[pattern], '重练' + patternNames[pattern])}</li>`;
  }
  return `<section class="wood-plaque practice-menu" aria-labelledby="practice-title">
    <img class="plaque-art" src="${art}score-plaque.png" alt="">
    <h1 id="practice-title">练习完成</h1>
    <ul>${rows}</ul>
    <div class="score-actions">
      ${woodButton('challenge', '正式挑战', 'gold')}
      ${phraseCount(patterns.echo) ? '' : woodButton('practice-echo', '复奏练习')}
      ${woodButton('title', '回到标题')}
    </div>
  </section>`;
}

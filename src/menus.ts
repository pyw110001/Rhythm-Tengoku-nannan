import { sceneRules } from './scene-signals.ts';
import type { CourseName } from './practice.ts';
import { timingChart } from './timing-chart.ts';
import { BPM, HIT_WINDOW_MS, PATTERNS, TRACK, phraseCount } from './rhythm.ts';
import type { Difficulty, Pattern, VerdictCounts } from './rhythm.ts';
import { getAllSceneBests } from './score.ts';
import type { PersonalBest, SceneBest, SceneId, Score } from './score.ts';
import { catNames, formatSignedMs, getSettings } from './settings.ts';
import { catUrl, workshopTitle } from './cat-art.ts';
import type { Cat, GameSettings } from './settings.ts';

export const patternNames = { pair: '两拍', bar: '四拍', stop: '顿奏', fill: '加花' } as const;
export const difficultyNames: Record<Difficulty, string> = { easy: '轻松', advanced: '进阶' };
const art = `${import.meta.env?.BASE_URL ?? './'}art/`;

const gearSvg = '<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" shape-rendering="crispEdges" aria-hidden="true"><path d="M10 2h4v3h2v1h1V4h3v3h-2v1h1v2h3v4h-3v2h-1v1h2v3h-3v-2h-1v1h-2v3h-4v-3H8v-1H7v2H4v-3h2v-1H5v-2H2v-4h3V8h1V7H4V4h3v2h1V5h2z M9 9v6h6V9z"/></svg>';
const micTagSvg = '<svg viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="M10 2h4v1h2v2h1v7h-1v2h-2v1h-4v-1H8v-2H7V5h1V3h2z M4 11h2v3h2v2h2v1h4v-1h2v-2h2v-3h2v4h-2v2h-2v1h-3v2h3v2H8v-2h3v-2H8v-1H6v-2H4z"/></svg>';

export function settingsTriggerButton(label = '设置与延迟校准') {
  return `<button class="settings-trigger" data-action="settings" type="button" aria-label="${label}" title="${label}">${gearSvg}</button>`;
}

export function button(action: string, label: string, secondary = false) {
  return `<button type="button" class="menu-button${secondary ? ' secondary' : ''}" data-action="${action}">${label}</button>`;
}

export function panel(title: string, body: string, actions = '') {
  return `<section class="panel" aria-label="${title}"><h1>${title}</h1>${body}${actions ? `<div class="actions">${actions}</div>` : ''}</section>`;
}

function woodButton(action: string, label: string, variant = 'dark') {
  return `<button type="button" class="wood-button ${variant}" data-action="${action}">${label}</button>`;
}

function sceneBadgesMarkup(records: Partial<Record<Difficulty, SceneBest>> | undefined): string {
  if (!records) return '';
  const pills: string[] = [];
  for (const mode of ['easy', 'advanced'] as const) {
    const best = records[mode];
    if (!best) continue;
    const medal = best.ap ? 'ap' : best.fc ? 'fc' : '';
    const medalText = best.ap ? ' AP' : best.fc ? ' FC' : '';
    pills.push(`<span class="scene-badge" data-rating="${best.rating}" data-medal="${medal}">${difficultyNames[mode]} <b>${best.rating}</b>${medalText}</span>`);
  }
  return pills.length ? `<span class="scene-badges">${pills.join('')}</span>` : '';
}

export function sceneImage(action: string, cat: Cat) {
  if (cat === 'milk') return `${art}milk/card-${action}.webp`;
  return `${art}${action === 'workshop' || action === 'hill' ? 'scenes' : action}.webp`;
}

export function scenesMenu() {
  const bests = getAllSceneBests();
  const { hillKeyMode, cat } = getSettings();
  const scenes: readonly [SceneId, string, string, string][] = [
    ['workshop', '夜灯工坊', ' · 轻点或空格敲击', 'M2 6h20v2h2v9h-2v2H2v-2H0V8h2z M2 8v6h20V8z M2 16v1h20v-1z'],
    ['hill', '蒲公英山丘', hillKeyMode ? ' · 按键或麦克风' : ' · 麦克风轻吹', 'M10 0h4v1h2v2h1v9h-1v2h-2v1h-4v-1H8v-2H7V3h1V1h2z M3 10h2v4h2v2h3v1h4v-1h3v-2h2v-4h2v5h-2v2h-2v1h-3v4h3v2H7v-2h3v-4H7v-1H5v-2H3z'],
    ['aerobics', '肉垫节拍操', '', 'M6 3h1V1h3v2h1v4h-1v2H7V7H6z M13 3h1V1h3v2h1v4h-1v2h-3V7h-1z M0 9h1V7h3v2h1v4H4v1H1v-1H0z M19 9h1V7h3v2h1v4h-1v1h-3v-1h-1z M9 11h6v2h2v2h2v2h1v4h-2v1h-4v-1h-4v1H6v-1H4v-4h1v-2h2v-2h2z'],
    ['ski', '极光雪道', '', 'M0 20 10 4l5 8 3-5 6 13v1H0z M5 16l4-2 3 2 2-1-4-7z M15 17l3-2 3 2-3-6z M18 0h2v2h2v2h-2v2h-2V4h-2V2h2z'],
    ['surf', '芒果湾冲浪', '', 'M0 18h3v-2h2v-3h2V9h2V6h3V4h4V3h4v1h2v2h2v5h-2V9h-2V8h-3v1h-2v2h-1v3h2v2h3v1h3v-1h2v3h-3v1h-5v-1h-3v-1h-3v2H7v1H2v-1H0z'],
  ];
  return `<section class="scene-picker" aria-labelledby="scene-title">
    <picture>
      <source media="(orientation: portrait)" srcset="${art}valley.webp">
      <img class="scene-art" src="${art}town.webp" alt="" draggable="false">
    </picture>
    <button class="to-town" data-action="home" type="button" aria-label="回到首页" title="回到首页">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M1 10h2V8h2V6h2V4h3V2h4v2h3v2h2v2h2v2h2v3h-3v8h-6v-7h-4v7H4v-8H1z"/></svg>
    </button>
    ${settingsTriggerButton('设置与延迟校准')}
    <h1 id="scene-title">选择场景</h1>
    <div class="scene-grid">
      ${scenes.map(([action, title, control, icon]) => `
        <button class="scene-card" data-action="${action}" type="button" aria-label="${title}${control}">
          <span class="scene-frame">
            <span class="scene-view"><img src="${sceneImage(action, cat)}" alt="" draggable="false"></span>
            ${action === 'hill' ? `<span class="scene-mic-tag">${micTagSvg}${hillKeyMode ? '按键/麦' : '麦克风'}</span>` : ''}
            ${sceneBadgesMarkup(bests[action])}
          </span>
          <span class="scene-plaque">
            <svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" shape-rendering="crispEdges" aria-hidden="true"><path d="${icon}"/></svg>
            ${title}
          </span>
        </button>`).join('')}
    </div>
  </section>`;
}

export function titleMenu(cat = getSettings().cat) {
  return `<button class="scene-back" type="button" data-action="scenes">切换场景</button>
  ${settingsTriggerButton('音频与延迟设置')}
  <div class="level-intro">
  <section class="wood-plaque title-menu" aria-labelledby="game-title">
    <img class="plaque-art" src="${catUrl(cat, 'title-plaque')}" alt="">
    <h1 id="game-title" class="screen-reader">${workshopTitle(cat)}</h1>
    <p class="opening-rule"><span class="key-rule">猫拍一、二，你按空格接三、四。</span><span class="touch-rule">猫拍一、二，你轻点接三、四。</span></p>
    <div class="pocket-only sport-keys" aria-hidden="true"><span><b>1</b><b>2</b><b class="accent">3</b><b class="accent">4</b></span></div>
    <div class="title-actions">
      ${woodButton('practice', '开始练习', 'gold')}
      ${woodButton('challenge', '正式挑战')}
      ${woodButton('calibrate', '延迟校准', 'plain')}
    </div>
  </section>
  <p class="music-credit">
    <button type="button" data-action="preview" aria-label="试听${TRACK.title}" aria-pressed="false">试听</button>
    <span>${TRACK.title}</span> · Suno · ${BPM} BPM
  </p></div>`;
}

const gestureLegends: Record<CourseName | 'workshop', {
  tapTitle: string; tapHint: string; tapIcon: string;
  holdTitle: string; holdHint: string; holdIcon: string;
}> = {
  workshop: {
    tapTitle: '流萤轻点',
    tapHint: '落到铜钮时轻点',
    tapIcon: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2 14.4 9.2 22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z"/></svg>',
    holdTitle: '发条钥匙长按',
    holdHint: '按住蓄力，灯亮松开',
    holdIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="12" r="4.5"/><path d="M12.5 12H21M17.5 12v3.5M20.5 12v2.5"/></svg>',
  },
  hill: {
    tapTitle: '花心短吹',
    tapHint: '花心亮起时短吹',
    tapIcon: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M19.1 4.9l-2.8 2.8M7.7 16.3l-2.8 2.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    holdTitle: '风车持续吹',
    holdHint: '持续送风直到花开',
    holdIcon: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 12V3c3.2 0 5 2 5 4.5S15 12 12 12Zm0 0h9c0 3.2-2 5-4.5 5S12 15 12 12Zm0 0v9c-3.2 0-5-2-5-4.5S9 12 12 12Zm0 0H3c0-3.2 2-5 4.5-5S12 9 12 12Z"/></svg>',
  },
  aerobics: {
    tapTitle: '爪印轻点',
    tapHint: '爪印亮起时轻点',
    tapIcon: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="7.5" cy="7.5" r="2.1"/><circle cx="12" cy="5.8" r="2.1"/><circle cx="16.5" cy="7.5" r="2.1"/><path d="M12 11c-3.2 0-5.6 2.5-5.6 5.2 0 2 1.5 3.3 3.4 3.3 1.1 0 1.6-.4 2.2-.4s1.1.4 2.2.4c1.9 0 3.4-1.3 3.4-3.3 0-2.7-2.4-5.2-5.6-5.2Z"/></svg>',
    holdTitle: '毛线球长按',
    holdHint: '按住拉伸，爱心成形松开',
    holdIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><circle cx="11.5" cy="11.5" r="7"/><path d="M6.5 9c3.5-.8 7.5.6 10.2 3.2M5.5 13.5c3.5-1.5 7.8-.6 10.6 1.8M17.2 15.8c1.5 1.8 3.2 2.4 4.8 1.7"/></svg>',
  },
  ski: {
    tapTitle: '过旗轻点',
    tapHint: '滑过旗门时轻点',
    tapIcon: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3h2v18H6zM8 4l11 4.2L8 12.5z"/></svg>',
    holdTitle: '跳台长按',
    holdHint: '碰到跳台按住，落地松开',
    holdIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18h18M4 18c5.5 0 9.5-2.6 14-8v8"/><path d="M14 5l4 1-1 4"/></svg>',
  },
  surf: {
    tapTitle: '星光轻点',
    tapHint: '星光碰板头时轻点',
    tapIcon: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 2.5 2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.4 6.4 19.5l1.3-6.2L3 9l6.3-.7z"/></svg>',
    holdTitle: '卷浪长按',
    holdHint: '按住穿浪，穿出再松开',
    holdIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17c2.5-6 6.8-10 12-10 3.2 0 5.5 1.8 5.5 4.4 0 2-1.5 3.4-3.4 3.4-1.6 0-2.6-1-2.6-2.3 0-1.1.8-1.9 1.9-1.9"/><path d="M3 19c4 0 8-1 18-1"/></svg>',
  },
};

export function difficultyMenu(scene: CourseName | 'workshop' = 'workshop') {
  const attr = scene === 'workshop' ? 'data-action' : scene === 'hill' ? 'data-hill' : 'data-sport-action';
  const [easy, advanced] = {
    workshop: ['两拍、四拍和顿奏', '连敲和发条点灯'],
    hill: ['只看起吹时机', '双吹和风车送风'],
    aerobics: ['第三、四拍踩垫', '连踩和毛线伸展'],
    ski: ['第二、四拍转弯', '连续过旗和飞越跳台'],
    surf: ['第三拍起跳', '连续划水和穿越卷浪'],
  }[scene];
  const legend = gestureLegends[scene];
  return `<section class="panel difficulty-menu" aria-labelledby="difficulty-title">
    <h1 id="difficulty-title">选择难度</h1>
    <div class="difficulty-options">
      <button type="button" class="menu-button gold" ${attr}="easy" aria-label="轻松" aria-describedby="easy-rule">
        <strong>轻松</strong><span id="easy-rule">${easy}</span>
      </button>
      <button type="button" class="menu-button secondary" ${attr}="advanced" aria-label="进阶" aria-describedby="advanced-rule">
        <strong>进阶</strong><span id="advanced-rule">${advanced}</span>
      </button>
    </div>
    <div class="gesture-legend" aria-label="进阶道具手势说明">
      <div class="gesture-chip" data-kind="tap">
        <span class="gesture-icon" aria-hidden="true">${legend.tapIcon}</span>
        <div><strong>${legend.tapTitle}</strong><span>${legend.tapHint}</span></div>
      </div>
      <div class="gesture-chip" data-kind="hold">
        <span class="gesture-icon" aria-hidden="true">${legend.holdIcon}</span>
        <div><strong>${legend.holdTitle}</strong><span>${legend.holdHint}</span></div>
      </div>
    </div>
    <div class="scene-rule">${sceneRules[scene]}</div>
    <div class="difficulty-actions">
      <button type="button" class="menu-button secondary" ${attr}="advanced-drill">进阶练习</button>
      <button type="button" class="menu-button secondary" ${attr}="title">回到标题</button>
    </div>
  </section>`;
}

export function settingsModalHtml(settings: GameSettings, canCalibrate: boolean): string {
  const bgmPct = Math.round(settings.bgmVolume * 100);
  const sfxPct = Math.round(settings.sfxVolume * 100);
  return `<section class="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <h2 id="settings-title">设置与校准</h2>
    <button type="button" class="settings-close" data-settings="close" aria-label="关闭设置">×</button>
    <div class="cat-picker" role="group" aria-label="选择猫猫">
      ${(Object.keys(catNames) as Cat[]).map(cat => `
        <button type="button" data-settings="cat" data-cat="${cat}" aria-pressed="${settings.cat === cat}">
          <img src="${art}portraits/${cat}.webp" alt="" draggable="false">
          <span>${catNames[cat]}<small>${cat === 'milk' ? '白色长毛猫' : '蓝眼布偶'}</small></span>
          <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M1 7h3v2h2v2h1V9h2V7h2V5h2V3h3v4h-2v2h-2v2h-2v2H8v2H5v-2H3v-2H1z"/></svg>
        </button>`).join('')}
    </div>
    <div class="cat-status" role="status"></div>
    <div class="settings-row">
      <label for="setting-mute">全部静音<small>关闭配乐与按键音效</small></label>
      <button id="setting-mute" type="button" class="settings-toggle" data-settings="mute" aria-pressed="${settings.muted}">${settings.muted ? '已静音' : '关闭'}</button>
    </div>
    <div class="settings-row">
      <label for="setting-bgm">配乐音量<small>调节各关卡背景音乐</small></label>
      <div class="settings-slider">
        <input id="setting-bgm" type="range" min="0" max="100" step="1" value="${bgmPct}" data-settings="bgm" aria-label="配乐音量">
        <output data-settings-out="bgm">${bgmPct}%</output>
      </div>
    </div>
    <div class="settings-row">
      <label for="setting-sfx">音效音量<small>调节敲击、吹气与互动音效</small></label>
      <div class="settings-slider">
        <input id="setting-sfx" type="range" min="0" max="100" step="1" value="${sfxPct}" data-settings="sfx" aria-label="音效音量">
        <output data-settings-out="sfx">${sfxPct}%</output>
      </div>
    </div>
    <div class="settings-row">
      <span class="settings-label">延迟补偿<small>蓝牙耳机或外接音响可微调</small></span>
      <div class="offset-stepper">
        <button type="button" data-settings="offset-minus" aria-label="减少 5 毫秒">-5ms</button>
        <output class="offset-value" data-settings-out="offset">${formatSignedMs(settings.offsetMs)}</output>
        <button type="button" data-settings="offset-plus" aria-label="增加 5 毫秒">+5ms</button>
        <button type="button" data-settings="offset-reset">归零</button>
        ${canCalibrate ? '<button type="button" class="gold" data-settings="calibrate">听拍校准</button>' : ''}
      </div>
    </div>
    <div class="settings-row">
      <label for="setting-hill-key">山丘无麦模式（按键/触屏）<small>蒲公英山丘用空格或轻点替代吹气</small></label>
      <button id="setting-hill-key" type="button" class="settings-toggle" data-settings="hill-key" aria-pressed="${settings.hillKeyMode}">${settings.hillKeyMode ? '已开启' : '关闭'}</button>
    </div>
  </section>`;
}

function tally(counts: VerdictCounts) {
  return `<span>漏拍 <b class="digits">${counts.miss}</b></span><span>多按 <b class="digits">${counts.extra}</b></span>`;
}

function report({ rating, score, counts, maxCombo, bins, total }: Score, best?: PersonalBest) {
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
      ${timingChart(bins, HIT_WINDOW_MS)}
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
      </div>
      <div class="pattern-scores" aria-label="各拍型完成情况">
        <span class="result-difficulty">${difficultyNames[difficulty]}</span>${breakdown}
      </div>
    </div>
    <div class="score-actions">
      ${woodButton(difficulty, '再挑战', 'gold')}
      ${woodButton((difficulty === 'advanced' ? 'advanced-' : 'practice-') + review, '重练' + patternNames[review])}
      ${woodButton('title', '回到标题')}
    </div>
  </section>`;
}

export function practiceResult(patterns: Record<Pattern, VerdictCounts>, score: Score, advanced = false) {
  let rows = '';
  for (const pattern of PATTERNS) {
    const counts = patterns[pattern];
    const attempts = phraseCount(counts);
    if (!attempts) continue;
    rows += `<li><h2>${patternNames[pattern]}</h2><strong class="digits">${counts.hit}/${attempts}</strong>
      <div class="tally">${tally(counts)}</div>${woodButton((advanced ? 'advanced-' : 'practice-') + pattern, '重练' + patternNames[pattern])}</li>`;
  }
  return `${report(score)}<section class="wood-plaque practice-menu" aria-labelledby="practice-title">
    <img class="plaque-art" src="${art}score-plaque.webp" alt="">
    <h1 id="practice-title">练习完成</h1>
    <ul>${rows}</ul>
    <div class="score-actions">
      ${woodButton(advanced ? 'advanced' : 'challenge', '正式挑战', 'gold')}
      ${phraseCount(patterns.stop) ? '' : woodButton(advanced ? 'advanced-stop' : 'practice-stop', '顿奏练习')}
      ${phraseCount(patterns.fill) ? '' : woodButton(advanced ? 'advanced-fill' : 'practice-fill', '加花练习')}
      ${woodButton('title', '回到标题')}
    </div>
  </section>`;
}

import { timingChart } from './timing-chart.ts';
import type { Course, Lesson, review } from './practice.ts';

type Report = ReturnType<typeof review>;

export function reviewButton({ weakest: { part } }: Report) {
  return `<button class="wood-button" type="button" data-part="${part.selection}">重练 ${part.label}</button>`;
}

export function drillButtons(report: Report) {
  const { parts, mean } = report;
  const timing = mean === null ? '先听示范，再接拍' : mean === 0 ? '平均偏差 0 ms'
    : '平均' + (mean < 0 ? '早 ' : '晚 ') + Math.abs(mean) + ' ms';
  return `<div class="drill-list">
    ${mean === null ? '' : timingChart(report.bins, report.windowMs)}
    <div class="drill-heading"><strong>分段重练</strong><span>${timing}</span></div>
    <div class="drill-parts">${parts.map(({ part, played, count, hits }) =>
      `<button class="drill-part" type="button" data-part="${part.selection}"
        aria-label="重练第${part.label}" data-state="${played ? (count === hits ? 'full' : 'played') : 'fresh'}">
        <span>${part.label}</span><small>${played ? hits + ' / ' + count : '练这段'}</small>
      </button>`).join('')}</div>
  </div>`;
}

export function drillProgress(course: Course, lesson: Lesson, index: number) {
  return '练习 · ' + (index - lesson.first + 1) + ' / ' + (lesson.until - lesson.first) + ' ' + course.unit;
}

export function trainingGuide() {
  return `<div class="training-guide">
    <div class="training-steps" aria-hidden="true"><i>1</i><i>2</i><i>3</i><i>4</i></div>
    <strong></strong>
  </div>`;
}

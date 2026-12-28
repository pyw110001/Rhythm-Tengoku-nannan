export function timingChart(bins: readonly number[], windowMs: number) {
  const peak = Math.max(1, ...bins);
  const center = (bins.length - 1) / 2;
  const bars = bins.map((count, i) => {
    const ms = Math.round((i - center) * windowMs / center);
    return `<i title="${ms} ms · ${count} 拍" style="--level:${100 * count / peak}%"></i>`;
  }).join('');
  return `<figure class="timing-chart">
    <figcaption>命中偏差 <span>/ ms</span></figcaption>
    <div class="timing-bars">${bars}</div>
    <div class="timing-axis"><span>快 −${windowMs}</span><span>0</span><span>+${windowMs} 慢</span></div>
  </figure>`;
}

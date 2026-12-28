// Shared inline SVG line/payoff chart builder used by Derivatives payoff charts and Sensitivity 1-var curves.
const LineChartSvg = (() => {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function build({
    points, breakevenX, xLabel, yLabel,
    includeZero = true, markX, xFmt, yFmt,
  }) {
    if (!points || points.length < 2) return "";
    const fmtX = typeof xFmt === "function" ? xFmt : v => Num.fmt(v, 0);
    const fmtY = typeof yFmt === "function" ? yFmt : v => Num.fmt(v, 0);
    const W = 520, H = 190, PL = 56, PR = 18, PT = 16, PB = 30;
    const iw = W - PL - PR, ih = H - PT - PB;
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = includeZero ? Math.min(0, ...ys) : Math.min(...ys);
    const maxY = includeZero ? Math.max(0, ...ys) : Math.max(...ys);
    const padY = includeZero
      ? Math.max((maxY - minY) * 0.12, 1)
      : Math.max((maxY - minY) * 0.12, Math.abs(maxY || minY) * 1e-4, 1e-6);
    const yLo = minY - padY, yHi = maxY + padY;
    const sx = x => PL + ((x - minX) / (maxX - minX || 1)) * iw;
    const sy = y => PT + (1 - (y - yLo) / (yHi - yLo || 1)) * ih;
    const y0 = sy(0);
    const poly = points.map(p => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ");
    const beMark = Number.isFinite(breakevenX) && breakevenX >= minX && breakevenX <= maxX
      ? `<line x1="${sx(breakevenX).toFixed(1)}" y1="${PT}" x2="${sx(breakevenX).toFixed(1)}" y2="${H - PB}" stroke="var(--warn)" stroke-dasharray="4 3" stroke-width="1.2"/>
         <circle cx="${sx(breakevenX).toFixed(1)}" cy="${y0.toFixed(1)}" r="4" fill="var(--warn)"/>
         <text x="${sx(breakevenX).toFixed(1)}" y="${PT - 4}" text-anchor="middle" font-size="10" fill="var(--warn)">${esc(fmtX(breakevenX))}</text>`
      : "";
    const curMark = (() => {
      if (!Number.isFinite(markX) || markX < minX || markX > maxX) return "";
      const near = points.reduce((best, p) => Math.abs(p.x - markX) < Math.abs(best.x - markX) ? p : best, points[0]);
      const cx = sx(near.x).toFixed(1), cy = sy(near.y).toFixed(1);
      return `<line x1="${cx}" y1="${PT}" x2="${cx}" y2="${H - PB}" stroke="var(--warn)" stroke-dasharray="4 3" stroke-width="1.2"/>
         <circle cx="${cx}" cy="${cy}" r="4" fill="var(--acc)" stroke="var(--panel)" stroke-width="1.5"/>
         <text x="${cx}" y="${PT - 4}" text-anchor="middle" font-size="10" fill="var(--warn)">${esc(fmtX(near.x))}</text>`;
    })();
    const hasZero = includeZero || (yLo <= 0 && yHi >= 0);
    const zeroLine = hasZero
      ? `<line x1="${PL}" y1="${y0.toFixed(1)}" x2="${W - PR}" y2="${y0.toFixed(1)}" stroke="var(--muted)" stroke-dasharray="3 3" stroke-width="1"/>`
      : `<line x1="${PL}" y1="${H - PB}" x2="${W - PR}" y2="${H - PB}" stroke="var(--line)" stroke-width="1"/>`;
    const midY = (yLo + yHi) / 2;
    const midTick = hasZero
      ? `<text x="${PL - 6}" y="${y0 + 3}" text-anchor="end" font-size="10" fill="var(--muted)">0</text>`
      : `<text x="${PL - 6}" y="${sy(midY) + 3}" text-anchor="end" font-size="10" fill="var(--muted)">${esc(fmtY(midY))}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(yLabel || "Payoff")}">
      <line x1="${PL}" y1="${PT}" x2="${PL}" y2="${H - PB}" stroke="var(--line)" stroke-width="1"/>
      ${zeroLine}
      <polyline fill="none" stroke="var(--acc)" stroke-width="2.4" points="${poly}"/>
      ${beMark}${curMark}
      <text x="${PL - 6}" y="${PT + 8}" text-anchor="end" font-size="10" fill="var(--muted)">${esc(fmtY(yHi))}</text>
      ${midTick}
      <text x="${PL - 6}" y="${H - PB}" text-anchor="end" font-size="10" fill="var(--muted)">${esc(fmtY(yLo))}</text>
      <text x="${PL}" y="${H - 10}" text-anchor="start" font-size="10" fill="var(--muted)">${esc(fmtX(minX))}</text>
      <text x="${(PL + W - PR) / 2}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(xLabel || "")}</text>
      <text x="${W - PR}" y="${H - 10}" text-anchor="end" font-size="10" fill="var(--muted)">${esc(fmtX(maxX))}</text>
    </svg>`;
  }

  return { build, esc };
})();

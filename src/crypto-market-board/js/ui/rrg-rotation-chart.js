// Relative Rotation Graph (RRG) SVG & quadrant breakdown vs BTC, mounted inside the Correlation tab (reuses loaded daily bars).
const RrgView = (() => {
  const e = s => Dom.esc(s ?? "");
  const QUADS = [
    ["leading", "Dẫn dắt (Leading)", "#22c55e", "Mạnh hơn BTC & động lượng tăng"],
    ["weakening", "Suy yếu (Weakening)", "#eab308", "Mạnh hơn BTC nhưng động lượng giảm"],
    ["improving", "Cải thiện (Improving)", "#3b82f6", "Yếu hơn BTC nhưng động lượng đang tăng"],
    ["lagging", "Tụt hậu (Lagging)", "#ef4444", "Yếu hơn BTC & động lượng giảm"],
  ];
  const COLOR = Object.fromEntries(QUADS.map(q => [q[0], q[2]]));

  function html(seriesMap, syms) {
    const rrg = SeasonRrg.computeRrg(seriesMap, syms, "BTC");
    if (!rrg) return "";
    const W = 520, H = 360, P = 30, min = 92, max = 108;
    const sx = v => (P + (v - min) / (max - min) * (W - P * 2)).toFixed(1);
    const sy = v => (H - P - (v - min) / (max - min) * (H - P * 2)).toFixed(1);
    const cx = sx(100), cy = sy(100);
    const trails = rrg.items.map(it => {
      const c = COLOR[it.quad], pts = it.trail.map(p => `${sx(p.x)},${sy(p.y)}`).join(" ");
      const hx = sx(it.x), hy = sy(it.y);
      const dots = it.trail.slice(0, -1).map((p, i) => `<circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="${2 + i * 0.4}" fill="${c}" fill-opacity=".45"/>`).join("");
      return `<g data-coin="${e(it.sym)}" class="rrg-pt"><title>${e(it.sym)} · RS-Ratio ${Fmt.en(it.x, 2)} · RS-Mom ${Fmt.en(it.y, 2)}</title>`
        + `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="1.5" stroke-opacity=".75"/>${dots}`
        + `<circle cx="${hx}" cy="${hy}" r="4.5" fill="${c}" stroke="var(--panel)" stroke-width="1.2"/>`
        + `<text x="${(+hx + 6).toFixed(1)}" y="${(+hy + 3).toFixed(1)}" class="rrg-lbl">${e(it.sym)}</text></g>`;
    }).join("");

    const svg = `<svg viewBox="0 0 ${W} ${H}" class="rrg-svg" role="img">`
      + `<rect x="${P}" y="${P}" width="${cx - P}" height="${cy - P}" fill="#3b82f6" fill-opacity=".07"/>`
      + `<rect x="${cx}" y="${P}" width="${W - P - cx}" height="${cy - P}" fill="#22c55e" fill-opacity=".08"/>`
      + `<rect x="${P}" y="${cy}" width="${cx - P}" height="${H - P - cy}" fill="#ef4444" fill-opacity=".07"/>`
      + `<rect x="${cx}" y="${cy}" width="${W - P - cx}" height="${H - P - cy}" fill="#eab308" fill-opacity=".08"/>`
      + `<line x1="${P}" y1="${cy}" x2="${W - P}" y2="${cy}" stroke="var(--line)" stroke-dasharray="4 3"/>`
      + `<line x1="${cx}" y1="${P}" x2="${cx}" y2="${H - P}" stroke="var(--line)" stroke-dasharray="4 3"/>`
      + `<text x="${W - P - 4}" y="${P + 13}" text-anchor="end" class="rrg-q" fill="#22c55e">${e(T("Dẫn dắt"))}</text>`
      + `<text x="${P + 4}" y="${P + 13}" class="rrg-q" fill="#3b82f6">${e(T("Cải thiện"))}</text>`
      + `<text x="${W - P - 4}" y="${H - P - 5}" text-anchor="end" class="rrg-q" fill="#eab308">${e(T("Suy yếu"))}</text>`
      + `<text x="${P + 4}" y="${H - P - 5}" class="rrg-q" fill="#ef4444">${e(T("Tụt hậu"))}</text>`
      + `<text x="${W / 2}" y="${H - 6}" text-anchor="middle" class="rrg-ax">${e(T("Sức mạnh tương đối so với BTC (RS-Ratio) →"))}</text>`
      + `${trails}</svg>`;

    const groups = QUADS.map(([q, label, color, tip]) => {
      const list = rrg.items.filter(x => x.quad === q);
      return `<div class="rrg-g" title="${e(T(tip))}"><b style="color:${color}">● ${e(T(label))} (${list.length})</b><div>`
        + (list.length ? list.map(x => `<button class="rchip" data-coin="${e(x.sym)}">${e(x.sym)}</button>`).join("") : `<span class="muted">—</span>`)
        + `</div></div>`;
    }).join("");

    return `<div class="dsec"><b>🔄 ${e(T("Xoay tua dòng tiền so với BTC (RRG)"))}</b></div>`
      + `<div class="rrg-wrap">${svg}<div class="rrg-groups">${groups}</div></div>`
      + `<p class="sc-note">${e(T("Vòng xoay điển hình theo chiều kim đồng hồ: Cải thiện → Dẫn dắt → Suy yếu → Tụt hậu. Mỗi đuôi gồm 5 mốc gần nhất (cách nhau 5 ngày); bấm mã coin để mở chi tiết."))}</p>`;
  }

  return { html };
})();

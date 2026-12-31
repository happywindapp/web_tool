// Giao diện Đồ hình Lá số Tử Vi Đẩu Số 4×4 truyền thống + Tam phương Tứ chính SVG + luận giải cung + chế độ danh sách mobile + xuất SVG vector.
const TuViView = (() => {
  const esc = s => Dom.esc(s);
  const pad = n => String(n).padStart(2, "0");
  const mod = (a, n) => ((a % n) + n) % n;
  const cc = p => T(CanChi.CAN[p.can]) + " " + T(CanChi.CHI[p.chi]);
  // Standard 4x4 layout: row,col (0..3) per Earthly Branch 0=Tý..11=Hợi.
  const POS = {
    5: [0, 0], 6: [0, 1], 7: [0, 2], 8: [0, 3],
    4: [1, 0],                       9: [1, 3],
    3: [2, 0],                       10: [2, 3],
    2: [3, 0], 1: [3, 1], 0: [3, 2], 11: [3, 3],
  };
  const ORDER = [5, 6, 7, 8, 4, 9, 3, 10, 2, 1, 0, 11];
  const HOA_CLS = { "Lộc": "Loc", "Quyền": "Quyen", "Khoa": "Khoa", "Kỵ": "Ky" };
  let selChi = -1, listMode = false, lastChart = null, lastCtx = null;

  const anchor = chi => {
    const [r, c] = POS[chi];
    const x = c === 0 ? 100 : c === 3 ? 300 : c * 100 + 50;
    const y = r === 0 ? 100 : r === 3 ? 300 : r * 100 + 50;
    return [x, y];
  };

  function trineSvg(chi) {
    if (chi < 0) return "";
    const opp = mod(chi + 6, 12), t1 = mod(chi + 4, 12), t2 = mod(chi + 8, 12);
    const [x0, y0] = anchor(chi), [xo, yo] = anchor(opp), [x1, y1] = anchor(t1), [x2, y2] = anchor(t2);
    return `<svg class="tv-lines" viewBox="0 0 400 400" preserveAspectRatio="none" aria-hidden="true">`
      + `<polygon points="${x0},${y0} ${x1},${y1} ${x2},${y2}" fill="none" stroke="var(--first)" stroke-width="1.2" stroke-dasharray="4 3" opacity=".65"/>`
      + `<line x1="${x0}" y1="${y0}" x2="${xo}" y2="${yo}" stroke="var(--acc)" stroke-width="1.2" stroke-dasharray="3 3" opacity=".7"/></svg>`;
  }

  function cellHtml(tv, p) {
    const tri = selChi >= 0 && [mod(selChi + 4, 12), mod(selChi + 6, 12), mod(selChi + 8, 12)].includes(p.chi);
    const cls = ["tv-cell", p.chi === selChi && "sel", tri && "tri", p.chi === tv.curDaiVan && "dv-now"].filter(Boolean).join(" ");
    const than = p.isThan ? `<span class="tv-than">${esc(T("THÂN"))}</span>` : "";
    const majors = p.major.length
      ? p.major.map(s => `<span class="tv-maj">${esc(s.name)} <small>(${esc(s.br)})</small>${s.hoa ? `<span class="tv-hoa ${HOA_CLS[s.hoa] || ""}">${esc(T(s.hoa))}</span>` : ""}</span>`).join("")
      : `<span class="tv-empty">${esc(T("Vô chính diệu (mượn cung đối chiếu {p})", { p: T(tv.palaces[mod(p.chi + 6, 12)].name) }))}</span>`;
    const badges = [
      tv.tuan.includes(p.chi) ? `<span class="tv-badge tuan">${esc(T("TUẦN"))}</span>` : "",
      tv.triet.includes(p.chi) ? `<span class="tv-badge triet">${esc(T("TRIỆT"))}</span>` : "",
      p.tieuVan ? `<span class="tv-badge tv">${esc(T("TV"))}</span>` : "",
      p.luuNien ? `<span class="tv-badge ln">${esc(T("LN"))}</span>` : "",
    ].join("");
    const [r, c] = POS[p.chi];
    return `<button type="button" class="${cls}" data-tv-chi="${p.chi}" style="grid-row:${r + 1};grid-column:${c + 1}">`
      + `<div class="tv-head"><span>${esc(cc(p))}</span><b>${esc(T(p.name))}${than}</b><span class="tv-dv">${p.daiVan}</span></div>`
      + `<div class="tv-majors">${majors}</div>`
      + `<div class="tv-cols"><div class="tv-good">${p.goodStars.map(esc).join("<br>")}</div><div class="tv-bad">${p.badStars.map(esc).join("<br>")}</div></div>`
      + `<div class="tv-foot"><span>${esc(p.trangSinh)}</span><span class="tv-badges">${badges}</span></div></button>`;
  }

  function centerHtml(tv, ctx) {
    const l = ctx.chart.lunar, s = ctx.birth;
    const rows = [
      ["Họ tên:", ctx.name || T("(chưa nhập tên)")],
      ["Âm Dương:", tv.yinYangLabel + (ctx.chart.late ? " · " + T("Sinh giờ Tý muộn (23–24h): trụ ngày tính sang hôm sau.") : "")],
      ["Dương lịch:", `${pad(s.d)}/${pad(s.m)}/${s.y}${ctx.time ? " " + ctx.time : ""}`],
      ["Âm lịch:", `${pad(l.d)}/${pad(l.m)}${l.leap ? T("n") : ""}/${l.y} (${cc(ctx.chart.pillars.year)})`],
      ["Bản mệnh:", `${T(ctx.chart.napAm)} (${T(ctx.chart.elName)})`],
      ["Ngũ hành Cục:", T(tv.cucName)],
      ["Chủ Mệnh:", tv.chuMenh],
      ["Chủ Thân:", tv.chuThan],
      ["Năm xem:", `${tv.viewYear} (${cc(CanChi.year(tv.viewYear))}) · ${tv.age} ${T("tuổi")}`],
    ];
    return `<div class="tv-center"><h3>${esc(T("TỬ VI ĐẨU SỐ"))}</h3>`
      + `<dl>${rows.map(([k, v]) => `<dt>${esc(T(k))}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`
      + `<p class="tv-note">${esc(T("Quy ước Nam phái phổ biến tại VN (tháng nhuận >15 tính tháng sau). Chỉ mang tính tham khảo, giải trí."))}</p></div>`;
  }

  function detailHtml(tv) {
    if (selChi < 0) return `<div class="tv-detail"><p class="muted" style="margin:0">${esc(T("Bấm vào bất kỳ cung nào trên lá số để xem Tam phương Tứ chính và luận giải chi tiết."))}</p></div>`;
    const p = tv.palaces[selChi];
    const triNames = [mod(selChi + 4, 12), mod(selChi + 8, 12), mod(selChi + 6, 12)].map(i => T(tv.palaces[i].name)).join(" · ");
    const majDesc = p.major.length
      ? p.major.map(s => `<b>${esc(s.name)}</b> (${esc(T(TuViTexts.BR_LABEL[s.br]))})${s.hoa ? ` [${esc(T(s.hoa))}]` : ""}: ${esc(T(TuViTexts.STAR[s.name]))}`).join("<br>")
      : esc(T("Vô chính diệu (mượn cung đối chiếu {p})", { p: T(tv.palaces[mod(selChi + 6, 12)].name) }));
    return `<div class="tv-detail"><h4>${esc(T("Cung {name} ({cc})", { name: T(p.name), cc: cc(p) }))}${p.isThan ? ` <span class="tv-than">${esc(T("THÂN"))}</span>` : ""}</h4>`
      + `<p style="margin:0 0 6px">${esc(T(TuViTexts.PALACE[p.name]))}</p>`
      + `<dl><dt>${esc(T("Tam hợp & Xung chiếu:"))}</dt><dd>${esc(triNames)}</dd>`
      + `<dt>${esc(T("Chính tinh:"))}</dt><dd>${majDesc}</dd>`
      + `<dt>${esc(T("Cát tinh & Quý tinh:"))}</dt><dd>${esc(p.goodStars.join(", ") || "—")}</dd>`
      + `<dt>${esc(T("Sát & Bại tinh:"))}</dt><dd>${esc(p.badStars.join(", ") || "—")}</dd>`
      + `<dt>${esc(T("Đại vận:"))}</dt><dd>${p.daiVan}–${p.daiVan + 9} ${esc(T("tuổi"))}</dd>`
      + `<dt>${esc(T("Tràng sinh:"))}</dt><dd>${esc(p.trangSinh)}</dd></dl></div>`;
  }

  function exportSvg(tv, ctx) {
    const W = 960, H = 960, CW = W / 4, CH = H / 4;
    const xesc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
      `<rect width="${W}" height="${H}" fill="#ffffff"/><style>text{font-family:Segoe UI,Arial,sans-serif;fill:#0f172a}</style>`];
    for (const p of tv.palaces) {
      const [r, c] = POS[p.chi], x = c * CW, y = r * CH;
      parts.push(`<rect x="${x}" y="${y}" width="${CW}" height="${CH}" fill="#ffffff" stroke="#0e7490" stroke-width="1.5"/>`);
      parts.push(`<text x="${x + 8}" y="${y + 18}" font-size="11" fill="#475569">${xesc(cc(p))}</text>`);
      const thanTag = p.isThan ? " [" + T("THÂN") + "]" : "";
      parts.push(`<text x="${x + CW / 2}" y="${y + 18}" font-size="12" font-weight="700" text-anchor="middle" fill="#0e7490">${xesc(T(p.name))}${xesc(thanTag)}</text>`);
      parts.push(`<text x="${x + CW - 8}" y="${y + 18}" font-size="11" text-anchor="end" fill="#475569">${p.daiVan}</text>`);
      const maj = p.major.map(s => `${s.name}(${s.br})${s.hoa ? "[" + T(s.hoa) + "]" : ""}`).join(" · ") || T("Vô chính diệu");
      parts.push(`<text x="${x + CW / 2}" y="${y + 40}" font-size="12" font-weight="700" text-anchor="middle" fill="#b45309">${xesc(maj)}</text>`);
      p.goodStars.slice(0, 7).forEach((s, i) => parts.push(`<text x="${x + 10}" y="${y + 62 + i * 16}" font-size="10.5" fill="#15803d">${xesc(s)}</text>`));
      p.badStars.slice(0, 7).forEach((s, i) => parts.push(`<text x="${x + CW / 2 + 4}" y="${y + 62 + i * 16}" font-size="10.5" fill="#b91c1c">${xesc(s)}</text>`));
      parts.push(`<text x="${x + 8}" y="${y + CH - 10}" font-size="10.5" fill="#475569">${xesc(p.trangSinh)}</text>`);
    }
    const cx = CW * 2, cy = CH * 2;
    parts.push(`<rect x="${CW}" y="${CH}" width="${CW * 2}" height="${CH * 2}" fill="#f8fafc" stroke="#0e7490" stroke-width="2"/>`);
    parts.push(`<text x="${cx}" y="${cy - 90}" font-size="22" font-weight="700" text-anchor="middle" fill="#164e63">${xesc(T("TỬ VI ĐẨU SỐ"))}</text>`);
    const lines = [
      ctx.name || T("(chưa nhập tên)"),
      `${tv.yinYangLabel} · ${T(tv.cucName)}`,
      `DL: ${pad(ctx.birth.d)}/${pad(ctx.birth.m)}/${ctx.birth.y} ${ctx.time || ""}`,
      `AL: ${pad(ctx.chart.lunar.d)}/${pad(ctx.chart.lunar.m)}/${ctx.chart.lunar.y} (${cc(ctx.chart.pillars.year)})`,
      T("Bản mệnh:") + " " + T(ctx.chart.napAm) + " · " + T("Năm xem:") + " " + tv.viewYear,
      T("Chủ Mệnh:") + " " + tv.chuMenh + " · " + T("Chủ Thân:") + " " + tv.chuThan,
    ];
    lines.forEach((ln, i) => parts.push(`<text x="${cx}" y="${cy - 40 + i * 28}" font-size="14" text-anchor="middle">${xesc(ln)}</text>`));
    parts.push(`</svg>`);
    const url = URL.createObjectURL(new Blob([parts.join("\n")], { type: "image/svg+xml;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `la-so-tu-vi-${ctx.birth.y}.svg`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderMissingHour(box) {
    const hours = Array.from({ length: 12 }, (_, i) => `<option value="${pad(i === 0 ? 0 : i * 2 - 1)}:30">${esc(T(CanChi.CHI[i]))} (${i === 0 ? "23–1" : (i * 2 - 1) + "–" + (i * 2 + 1)}h)</option>`).join("");
    box.innerHTML = `<div class="td-card"><p style="margin:0">${esc(T("Lá số Tử Vi Đẩu Số cần có giờ sinh (chi giờ Tý…Hợi). Hãy nhập giờ sinh ở thanh trên hoặc chọn nhanh canh giờ dưới đây:"))}</p>`
      + `<div class="td-row"><label class="chk">${esc(T("Chọn nhanh giờ sinh"))} <select id="tvQuickHour">${hours}</select></label>`
      + `<button type="button" id="tvQuickGo" class="main">${esc(T("Lập lá số"))}</button></div></div>`;
    $("tvQuickGo").onclick = () => { $("hTime").value = $("tvQuickHour").value; $("hGo").click(); };
  }

  function render(box, ctx, note) {
    lastCtx = ctx;
    if (!ctx) { box.innerHTML = `<p class="muted">${esc(T("Nhập ngày sinh rồi bấm “Xem tử vi”, hoặc chọn một hồ sơ mẫu."))}</p>`; return; }
    if (!ctx.chart.pillars.hour) { lastChart = null; return renderMissingHour(box); }
    const tv = TuViStars.buildFull(ctx.chart, ctx.year);
    lastChart = tv;
    if (selChi < 0) selChi = tv.menh;
    const bar = `<div class="tv-toolbar"><span class="seg">`
      + `<button type="button" id="tvModeGrid" class="${!listMode ? "on" : ""}">${esc(T("Dạng bảng 4×4"))}</button>`
      + `<button type="button" id="tvModeList" class="${listMode ? "on" : ""}">${esc(T("Dạng danh sách"))}</button></span>`
      + `<button type="button" id="tvDlSvg">${esc(T("🖼️ Tải ảnh SVG"))}</button></div>`;
    if (listMode) {
      const cards = tv.palaces.map(p => `<div class="tv-list-card${p.chi === selChi ? " sel" : ""}" data-tv-chi="${p.chi}">`
        + `<b>${esc(T(p.name))} (${esc(cc(p))})</b>${p.isThan ? ` <span class="tv-than">${esc(T("THÂN"))}</span>` : ""} · <small>${p.daiVan}–${p.daiVan + 9}</small>`
        + `<div>${p.major.map(s => `<b>${esc(s.name)}</b>(${s.br})${s.hoa ? "[" + esc(T(s.hoa)) + "]" : ""}`).join(", ") || esc(T("Vô chính diệu (mượn cung đối chiếu {p})", { p: T(tv.palaces[mod(p.chi + 6, 12)].name) }))}</div>`
        + `<small class="tv-good">${esc(p.goodStars.join(", "))}</small><br><small class="tv-bad">${esc(p.badStars.join(", "))}</small></div>`).join("");
      box.innerHTML = bar + `<div class="tv-list">${cards}</div>` + detailHtml(tv);
    } else {
      const cells = ORDER.map(chi => cellHtml(tv, tv.palaces[chi])).join("");
      box.innerHTML = bar + `<div class="tv-wrap"><div class="tv-grid">${cells}${centerHtml(tv, ctx)}${trineSvg(selChi)}</div></div>` + detailHtml(tv);
    }
    $("tvModeGrid").onclick = () => { listMode = false; render(box, ctx, note); };
    $("tvModeList").onclick = () => { listMode = true; render(box, ctx, note); };
    $("tvDlSvg").onclick = () => { exportSvg(tv, ctx); if (note) note(() => T("✔ Đã tải file SVG lá số Tử Vi."), "good"); };
    box.onclick = e => {
      const c = e.target.closest("[data-tv-chi]");
      if (c) { selChi = +c.dataset.tvChi; render(box, ctx, note); }
    };
  }

  return { render };
})();

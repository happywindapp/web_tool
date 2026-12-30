// Biểu đồ hoạt động 14/30/90 ngày (Heatmap) và bảng Lịch sử thi gần đây cho study.html.
const StudyHubChart = (() => {
  const S = StudyHubStats;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const fmtDate = s => s.split("-").reverse().join("/");

  function renderChart(byDay, now, range) {
    if (range === "90") {
      const cells = S.heatmapCells(byDay, 90, now);
      const wrap = el("div", "hm-wrap");
      const grid = el("div", "heatmap");
      const detail = el("div", "hm-detail", "Chạm hoặc bấm vào ô để xem chi tiết ngày.");
      if (cells.length) {
        const [y, m, d] = cells[0].key.split("-").map(Number);
        const leadPads = (new Date(y, m - 1, d).getDay() + 6) % 7;
        for (let i = 0; i < leadPads; i++) {
          const pad = el("div", "hm-pad");
          pad.setAttribute("aria-hidden", "true");
          grid.append(pad);
        }
      }
      for (const d of cells) {
        const text = `${fmtDate(d.key)}: ${d.answered} câu · ${d.attempts} lượt` + (d.avgScore != null ? ` · Điểm TB ${d.avgScore}` : "");
        const c = el("button", `hm-cell lv-${d.level}`);
        c.type = "button";
        c.title = text;
        c.setAttribute("aria-label", text);
        c.onclick = () => {
          grid.querySelectorAll(".hm-cell.is-sel").forEach(n => n.classList.remove("is-sel"));
          c.classList.add("is-sel");
          detail.textContent = text;
        };
        grid.append(c);
      }
      const foot = el("div", "hm-foot");
      const legend = el("div", "hm-legend");
      legend.append(el("span", "", "Ít"));
      [0, 1, 2, 3, 4].forEach(lv => {
        const sw = el("span", `hm-cell lv-${lv}`);
        sw.setAttribute("aria-hidden", "true");
        legend.append(sw);
      });
      legend.append(el("span", "", "Nhiều"));
      foot.append(detail, legend);
      wrap.append(grid, foot);
      return wrap;
    }
    const n = Number(range) || 14;
    const days = S.lastDays(byDay, n, now), max = Math.max(1, ...days.map(d => d.answered));
    const chart = el("div", "chart" + (n === 30 ? " is-30" : ""));
    for (const d of days) {
      const col = el("div", "chart-col");
      const scoreTag = el("span", "chart-sc" + (d.avgScore == null ? "" : d.avgScore >= S.PASS ? " is-pass" : " is-fail"), n === 30 || d.avgScore == null ? "" : String(d.avgScore));
      const bar = el("div", "chart-bar" + (d.attempts ? (d.avgScore == null ? "" : d.avgScore >= S.PASS ? " is-pass" : " is-fail") : " is-empty"));
      bar.style.height = `${d.answered ? Math.max(8, Math.round(d.answered / max * 100)) : 2}%`;
      col.title = `${fmtDate(d.key)}: ${d.answered} câu · ${d.attempts} lượt` + (d.avgScore != null ? ` · Điểm TB ${d.avgScore}` : "");
      col.append(scoreTag, bar, el("span", "chart-day", n === 30 && d.day % 2 !== 0 ? "" : String(d.day)));
      chart.append(col);
    }
    return chart;
  }

  function renderRecent(items) {
    const recs = S.recentRecords(items, 15);
    if (!recs.length) return null;
    const det = el("details", "recent-box");
    const sum = el("summary", "", `📋 Lịch sử thi gần đây (${recs.length})`);
    const wrap = el("div", "recent-wrap");
    const tbl = el("table", "recent-tbl");
    const thead = document.createElement("thead"), htr = document.createElement("tr");
    htr.append(el("th", "", "Thời gian"), el("th", "", "Môn"), el("th", "", "Chế độ"), el("th", "", "Điểm"), el("th", "", ""));
    thead.append(htr);
    const tbody = document.createElement("tbody");
    const modeLabel = r => r.mode === "drill" ? "Ôn câu sai" : r.mode === "practice" ? "Luyện tập" : r.mode === "custom" ? "Tùy chỉnh" : (r.part === "law" ? "Thi · Luật" : r.part === "pro" ? "Thi · Chuyên môn" : "Thi thử");
    for (const r of recs) {
      const tr = document.createElement("tr");
      const dt = new Date(r.endedAt);
      const when = `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")} ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
      const scTd = document.createElement("td");
      if (r.score != null) scTd.append(el("span", "sc " + (r.score >= S.PASS ? "pass" : "fail"), String(r.score)));
      else scTd.textContent = "—";
      const actTd = document.createElement("td");
      const a = el("a", "btn sm", "Xem lại →");
      a.href = `study/${encodeURIComponent(r.code)}.html#review=${encodeURIComponent(r.startAt)}`;
      actTd.append(a);
      tr.append(el("td", "", when), el("td", "recent-code", r.code), el("td", "", modeLabel(r)), scTd, actTd);
      tbody.append(tr);
    }
    tbl.append(thead, tbody);
    wrap.append(tbl);
    det.append(sum, wrap);
    return det;
  }

  return { renderChart, renderRecent };
})();

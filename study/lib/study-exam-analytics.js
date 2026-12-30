// Phân tích sâu trang đề: biểu đồ xu hướng điểm SVG, bảng độ phủ mọi chủ đề và thống kê tốc độ từng câu.
const StudyExamAnalytics = (() => {
  const SVG_NS = "http://www.w3.org/2000/svg", SLOW_SEC = 120, PASS = 5;
  const isStdExam = r => Boolean(r) && r.mode !== "drill" && r.mode !== "practice" && r.mode !== "custom";
  const round1 = n => Math.round(n * 10) / 10;

  function scoreOf(rec) {
    if (!rec || !Array.isArray(rec.qs) || !rec.qs.length || !Array.isArray(rec.answers)) return null;
    let ok = 0;
    for (let i = 0; i < rec.qs.length; i++) if (rec.qs[i] && rec.answers[i] === rec.qs[i].answer) ok++;
    return round1((ok / rec.qs.length) * 10);
  }

  function buildTrend(hist, multi) {
    const std = (hist || []).filter(isStdExam).map(r => ({
      startAt: r.startAt || 0, part: r.part || "all", score: scoreOf(r),
      right: Array.isArray(r.qs) ? r.qs.filter((q, i) => q && r.answers?.[i] === q.answer).length : 0,
      total: Array.isArray(r.qs) ? r.qs.length : 0
    })).filter(x => x.score !== null).slice(0, 20).reverse();
    if (std.length < 2) return null;
    const scores = std.map(x => x.score);
    const last3 = scores.slice(-3), prev3 = scores.slice(-6, -3);
    const avg3 = round1(last3.reduce((a, b) => a + b, 0) / last3.length);
    const delta = prev3.length === 3 ? round1(avg3 - prev3.reduce((a, b) => a + b, 0) / 3) : null;
    const series = multi
      ? [{ id: "law", label: "Luật", color: "var(--acc)", pts: std.filter(x => x.part === "law") },
         { id: "pro", label: "Chuyên môn", color: "var(--warn-solid)", pts: std.filter(x => x.part === "pro") }].filter(s => s.pts.length)
      : [{ id: "all", label: "Điểm thi", color: "var(--acc)", pts: std }];
    return { count: std.length, best: Math.max(...scores), avg3, delta, series };
  }

  function buildTopicBoard(bank, keys, seen, wrongMap) {
    const map = new Map();
    for (let i = 0; i < bank.length; i++) {
      const t = bank[i].topic, k = keys[i];
      if (!map.has(t)) map.set(t, { topic: t, total: 0, seen: 0, right: 0, wrongCount: 0 });
      const row = map.get(t); row.total++;
      const v = seen[k];
      if (v !== undefined) { row.seen++; if (StudySeen.stateOf(v) !== "w") row.right++; }
      if (wrongMap[k] && Number(wrongMap[k].miss) > 0) row.wrongCount++;
    }
    return [...map.values()].map(r => ({
      ...r, accPct: r.seen ? Math.round((r.right / r.seen) * 100) : null, coverPct: Math.round((r.seen / r.total) * 100)
    })).sort((a, b) => ((a.accPct ?? 101) - (b.accPct ?? 101)) || (b.wrongCount - a.wrongCount) || (a.coverPct - b.coverPct));
  }

  function paceStats(timeSpent) {
    if (!Array.isArray(timeSpent) || !timeSpent.length) return null;
    const nums = timeSpent.map(t => Math.max(0, Math.round(Number(t) || 0)));
    const total = nums.reduce((a, b) => a + b, 0);
    if (!total) return null;
    let maxSec = 0, maxIdx = 0, slowCount = 0;
    nums.forEach((s, i) => { if (s > maxSec) { maxSec = s; maxIdx = i; } if (s > SLOW_SEC) slowCount++; });
    return { avgSec: Math.round(total / nums.length), maxSec, maxIdx, slowCount, slowThreshold: SLOW_SEC };
  }

  const svgEl = (tag, attrs = {}, text) => {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (text != null) e.textContent = text;
    return e;
  };

  function renderTrendSvg(trend) {
    const W = 680, H = 176, x0 = 38, x1 = W - 18, y0 = 14, y1 = H - 26;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "trend-svg", role: "img", "aria-label": "Biểu đồ xu hướng điểm thi" });
    const sy = sc => y1 - (Math.max(0, Math.min(10, sc)) / 10) * (y1 - y0);

    [0, 5, 10].forEach(v => {
      const y = sy(v);
      svg.append(svgEl("line", { x1: x0, y1: y, x2: x1, y2: y, stroke: v === PASS ? "var(--ok-solid)" : "var(--line)", "stroke-width": v === PASS ? 1.4 : 1, "stroke-dasharray": v === PASS ? "5 4" : "none" }));
      svg.append(svgEl("text", { x: x0 - 6, y: y + 4, "text-anchor": "end", fill: v === PASS ? "var(--ok)" : "var(--muted)", "font-size": 11, "font-weight": 600 }, String(v)));
    });

    trend.series.forEach(ser => {
      const n = ser.pts.length, sx = i => n <= 1 ? (x0 + x1) / 2 : x0 + (i / (n - 1)) * (x1 - x0);
      if (n >= 2) {
        svg.append(svgEl("polyline", { points: ser.pts.map((p, i) => `${sx(i).toFixed(1)},${sy(p.score).toFixed(1)}`).join(" "), fill: "none", stroke: ser.color, "stroke-width": 2.4, "stroke-linejoin": "round" }));
      }
      ser.pts.forEach((p, i) => {
        const cx = sx(i), cy = sy(p.score), c = svgEl("circle", { cx, cy, r: 4.5, fill: ser.color, stroke: "var(--panel)", "stroke-width": 1.6 });
        c.append(svgEl("title", {}, `${ser.label} · ${StudyExamUi.fmtDate(p.startAt)}: ${p.score} điểm (${p.right}/${p.total})`));
        svg.append(c);
      });
    });
    return svg;
  }

  function renderStart(core, { onPractice }) {
    const { $, el } = StudyExamUi;
    // 1. Xu hướng điểm trong #history
    const histBox = $("history");
    let tWrap = document.getElementById("trend-box");
    const trend = buildTrend(core.history(), core.multi);
    if (!trend) { if (tWrap) tWrap.remove(); }
    else {
      if (!tWrap) { tWrap = el("div", "trend-box"); tWrap.id = "trend-box"; histBox.querySelector("h3").after(tWrap); }
      const dTxt = trend.delta == null ? "" : ` · Xu hướng: ${trend.delta > 0 ? "+" : ""}${trend.delta} so với 3 lần trước`;
      const head = el("div", "trend-head");
      head.append(el("span", "muted", `TB 3 lần gần nhất: ${trend.avg3} · Cao nhất: ${trend.best}${dTxt}`));
      if (trend.series.length > 1) {
        const leg = el("span", "trend-leg");
        trend.series.forEach(s => { const sp = el("span", null, "● " + s.label); sp.style.color = s.color; leg.append(sp); });
        head.append(leg);
      }
      tWrap.replaceChildren(head, renderTrendSvg(trend));
    }

    // 2. Bảng độ phủ & tỷ lệ đúng đủ mọi chủ đề ở #start
    const anchor = document.querySelector(".cover");
    if (!anchor) return;
    let board = document.getElementById("topic-board");
    const rows = buildTopicBoard(core.bank, core.keys, StudySeen.load().seen, core.loadWrong());
    const metTopics = rows.filter(r => r.seen > 0).length;
    const wasOpen = board?.open || false;
    if (!board) { board = el("details", "topic-board"); board.id = "topic-board"; anchor.after(board); }
    board.open = wasOpen;
    const tbl = el("table", "tb-table"), tbody = el("tbody");
    rows.forEach(r => {
      const tr = el("tr"), tdName = el("td"), tdStat = el("td", "tb-stat"), tdAct = el("td", "topic-go");
      tdName.append(document.createTextNode(r.topic));
      const trk = el("div", "bar-track"), fill = el("i");
      fill.style.width = `${r.coverPct}%`; fill.style.background = r.accPct == null ? "var(--line-strong)" : r.accPct >= 70 ? "var(--ok-solid)" : r.accPct >= 50 ? "var(--warn-solid)" : "var(--bad-solid)";
      trk.append(fill); tdName.append(trk);
      tdStat.append(el("span", "muted", `${r.seen}/${r.total}`), r.accPct == null ? el("span", "muted", " · chưa gặp") : el("strong", r.accPct >= 50 ? "pass" : "fail", ` · ${r.accPct}%`));
      if (r.wrongCount) tdStat.append(" ", el("span", "wrong-chip", `${r.wrongCount} sai`));
      const btn = el("button", "sm", "Luyện 20 câu"); btn.type = "button"; btn.onclick = () => onPractice(r.topic);
      tdAct.append(btn);
      tr.append(tdName, tdStat, tdAct); tbody.append(tr);
    });
    tbl.append(tbody);
    board.replaceChildren(el("summary", null, `📊 Tiến độ đủ ${rows.length} chủ đề (đã chạm ${metTopics}/${rows.length} chủ đề)`), tbl);
  }

  return { SLOW_SEC, buildTrend, buildTopicBoard, paceStats, renderStart };
})();

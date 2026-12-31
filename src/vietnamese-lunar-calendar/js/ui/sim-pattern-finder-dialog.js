// UI hộp thoại "✨ Tìm dãy SIM đẹp theo mẫu" (chạy theo mẻ, có ■ Dừng, hủy sạch khi đóng dialog, ghim thẳng sang SimCompare).
const SimPatternView = (() => {
  const esc = s => Dom.esc(s);
  let o, job = null, jobSeq = 0, timer = 0, lastResults = [];

  function stop() {
    jobSeq++;
    if (timer) { clearTimeout(timer); timer = 0; }
    job = null;
    if ($("spStop")) $("spStop").hidden = true;
    if ($("spRun")) $("spRun").disabled = false;
  }

  function ownerContext() {
    const snap = o.snapshot();
    if (!snap.birth) return { chart: null, pillars: null, label: T("Chưa nhập ngày sinh — chỉ chấm riêng dãy số") };
    const b = DateText.parse(snap.birth, { lunar: snap.lunar });
    if (b.error || b.jd > o.today) return { chart: null, pillars: null, label: T("Ngày sinh ở tab SIM chưa hợp lệ — chỉ chấm riêng dãy số") };
    const t = HoroApp.parseTime(snap.time), s = LunarCal.jdToDate(b.jd);
    const chart = BirthChart.compute({ male: snap.male, d: s.d, m: s.m, y: s.y, hour: t && !t.error ? t.hour : undefined, minute: t && !t.error ? t.minute : undefined });
    const pillars = BaziUseful.solarPillars(chart, t && !t.error ? t : null);
    const cc = T(CanChi.CAN[chart.pillars.year.can]) + " " + T(CanChi.CHI[chart.pillars.year.chi]);
    return { chart, pillars, label: T("Chủ SIM: {sex} · {date} · tuổi {cc} · mệnh {na}", { sex: T(snap.male ? "Nam giới" : "Nữ giới"), date: snap.birth, cc, na: T(chart.napAm) }) };
  }

  function renderResults(curJob) {
    lastResults = curJob.top;
    const prog = curJob.done
      ? T("Đã quét xong {total} tổ hợp — khớp {m} số (hiện top {s}).", { total: I18n.num(curJob.total), m: I18n.num(curJob.matched), s: curJob.top.length })
      : T("Đang quét {done}/{total}… (khớp {m})", { done: I18n.num(curJob.cursor), total: I18n.num(curJob.total), m: I18n.num(curJob.matched) });
    $("spProg").textContent = prog;
    $("spPinTop").hidden = !curJob.top.length;
    if (!curJob.top.length) {
      $("spOut").innerHTML = curJob.done ? `<p class="muted">${esc(T("Không có dãy số nào đạt bộ lọc — thử hạ điểm tối thiểu hoặc bỏ bớt lọc."))}</p>` : "";
      return;
    }
    const el = i => T(CanChi.ELEMENTS[i]);
    const rows = curJob.top.map((it, idx) => {
      const r = it.res, yy = r.criteria.find(c => c.id === "yinyang").yy;
      const role = r.bazi ? " · " + T(r.bazi.role[r.el]) : "";
      const vCls = r.verdict === "Rất tốt" || r.verdict === "Tốt" ? "good" : r.verdict === "Chưa hợp" ? "bad" : "";
      return `<tr><td>${idx + 1}</td><td><button type="button" class="lnk" data-sp-pick="${esc(it.sim)}"><b>${esc(SimNumber.pretty(it.sim))}</b></button></td>`
        + `<td><b>${esc(I18n.num(r.score))}</b>/10 <span class="tag ${vCls}">${esc(T(r.verdict))}</span></td>`
        + `<td>${esc(SimScoreView.hexName(r.hex.main))}</td><td>${esc(el(r.el) + role)}</td>`
        + `<td>${yy.even}:${yy.odd}</td><td>${r.nut} · ${r.goodPairs}/${r.pairs.length}</td>`
        + `<td><button type="button" data-sp-pin="${esc(it.sim)}" title="${esc(T("Thêm số này vào danh sách so sánh SIM"))}">📌</button></td></tr>`;
    }).join("");
    $("spOut").innerHTML = `<div class="wx-table"><table class="hours"><thead><tr><th>#</th><th>${esc(T("Số SIM"))}</th><th>${esc(T("Điểm"))}</th><th>${esc(T("Quẻ chủ"))}</th><th>${esc(T("Ngũ hành"))}</th><th>${esc(T("Âm:Dương"))}</th><th>${esc(T("Nút · Cát"))}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function start() {
    stop();
    const parsed = SimPattern.parsePattern($("spInput").value);
    if (parsed.error) { $("spErr").textContent = "✖ " + T(parsed.error, parsed.params); return; }
    $("spErr").textContent = "";
    const own = ownerContext();
    $("spOwner").textContent = own.label;
    const mySeq = ++jobSeq;
    job = SimPattern.createJob(parsed, {
      chart: own.chart, pillars: own.pillars, year: LunarCal.jdToDate(o.today).y,
      excludeHung: $("spNoHung").checked,
      avoidBadTail: $("spNoBadTail").checked,
      matchUseful: !!own.chart && $("spUseful").checked,
      minScore: parseFloat($("spMinScore").value) || 7,
      limit: 30,
    });
    $("spStop").hidden = false;
    $("spRun").disabled = true;
    const pump = () => {
      if (mySeq !== jobSeq || !$("spDlg").open || !job) return stop();
      SimPattern.step(job, 12, 400);
      renderResults(job);
      if (job.done) { $("spStop").hidden = true; $("spRun").disabled = false; timer = 0; }
      else timer = setTimeout(pump, 0);
    };
    pump();
  }

  function open() {
    stop();
    const own = ownerContext();
    $("spOwner").textContent = own.label;
    $("spUseful").disabled = !own.chart;
    if (!own.chart) $("spUseful").checked = false;
    if (!$("spInput").value.trim()) $("spInput").value = "0912 xxx 688";
    $("spErr").textContent = ""; $("spProg").textContent = ""; $("spPinTop").hidden = true; $("spOut").innerHTML = "";
    $("spDlg").showModal();
  }

  function init(opts) {
    o = opts;
    $("spClose").onclick = () => { stop(); $("spDlg").close(); };
    $("spDlg").addEventListener("close", stop);
    $("spStop").onclick = stop;
    $("spRun").onclick = start;
    $("spInput").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); start(); } };
    $("spPinTop").onclick = () => {
      let added = 0;
      for (const it of lastResults.slice(0, 10)) if (SimCompare.pinCurrent(it.sim)) added++;
      o.note(() => T("✔ Đã ghim {n} số SIM vào danh sách so sánh.", { n: added }), "good");
    };
    $("spDlg").addEventListener("click", e => {
      const pre = e.target.closest("[data-sp-pre]");
      if (pre) { $("spInput").value = pre.dataset.spPre; return; }
      const pick = e.target.closest("[data-sp-pick]");
      if (pick) { stop(); $("spDlg").close(); o.onPick(pick.dataset.spPick); return; }
      const pin = e.target.closest("[data-sp-pin]");
      if (pin && SimCompare.pinCurrent(pin.dataset.spPin)) {
        o.note(() => T("✔ Đã thêm {sim} vào danh sách so sánh SIM.", { sim: SimNumber.pretty(pin.dataset.spPin) }), "good");
      }
    });
  }

  function relabel() { if ($("spDlg").open && job) renderResults(job); }

  return { init, open, stop, relabel };
})();

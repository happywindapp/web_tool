// Hộp thoại "⇄ Đổi & Tính ngày": đổi nhanh Dương ↔ Âm (có tháng nhuận) + tính khoảng cách giữa 2 ngày + cộng/trừ ngày (49, 100 ngày, 1 năm âm).
const DateCalcDialog = (() => {
  const esc = s => Dom.esc(s);
  const pad = n => String(n).padStart(2, "0");
  const WD = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
  const dmy = s => `${pad(s.d)}/${pad(s.m)}/${s.y}`;
  const cc = p => T(CanChi.CAN[p.can]) + " " + T(CanChi.CHI[p.chi]);
  let o, mode = "conv";

  function setMode(m) {
    mode = m;
    $("dcTabs").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.dcTab === m));
    $("dcConvBox").hidden = m !== "conv";
    $("dcCalcBox").hidden = m !== "calc";
  }

  function runSolarToLunar() {
    const r = DateText.parse($("dcSolarIn").value);
    const out = $("dcConvOut");
    if (r.error) { out.innerHTML = `<p class="bad">✖ ${esc(T(r.error, r.params))}</p>`; return; }
    const s = LunarCal.jdToDate(r.jd), res = DateCalc.solarToLunar(s.d, s.m, s.y);
    if (res.error) { out.innerHTML = `<p class="bad">✖ ${esc(T(res.error, res.params))}</p>`; return; }
    const l = res.lunar;
    const leapTxt = l.leap ? " (" + T("tháng nhuận") + ")" : "";
    out.innerHTML = `<div class="dc-res"><p><b>${esc(T(WD[res.weekday]))}, ${esc(dmy(res.solar))}</b> → `
      + `<b>${esc(T("Âm lịch {d}/{m}/{y}", { d: l.d, m: l.m + (l.leap ? T("n") : ""), y: l.y }))}</b>${esc(leapTxt)}</p>`
      + `<p class="muted">${esc(T("Ngày {day} · năm {year}", { day: cc(res.pair), year: cc(CanChi.year(l.y)) }))}</p>`
      + `<button type="button" class="main" data-dc-jd="${res.jd}">${esc(T("→ Xem ngày này trên lịch"))}</button></div>`;
  }

  function runLunarToSolar() {
    const d = parseInt($("dcLD").value, 10), m = parseInt($("dcLM").value, 10), y = parseInt($("dcLY").value, 10);
    const leap = $("dcLLeap").checked;
    const out = $("dcConvOut");
    const res = DateCalc.lunarToSolar(d, m, y, leap);
    if (res.error) { out.innerHTML = `<p class="bad">✖ ${esc(T(res.error, res.params))}</p>`; return; }
    const l = res.lunar;
    out.innerHTML = `<div class="dc-res"><p><b>${esc(T("Âm lịch {d}/{m}/{y}", { d: l.d, m: l.m + (l.leap ? T("n") : ""), y: l.y }))}</b> → `
      + `<b>${esc(T(WD[res.weekday]))}, ${esc(dmy(res.solar))}</b></p>`
      + `<p class="muted">${esc(T("Ngày {day} · năm {year}", { day: cc(res.pair), year: cc(CanChi.year(l.y)) }))}</p>`
      + `<button type="button" class="main" data-dc-jd="${res.jd}">${esc(T("→ Xem ngày này trên lịch"))}</button></div>`;
  }

  function syncLeapHint() {
    const y = parseInt($("dcLY").value, 10);
    const lm = y >= LunarCal.MIN_YEAR && y <= LunarCal.MAX_YEAR ? LunarCal.leapMonthOf(y) : 0;
    $("dcLeapHint").textContent = lm ? T("Năm {y} nhuận tháng {m}.", { y, m: lm }) : T("Năm {y} không có tháng nhuận.", { y: isNaN(y) ? "—" : y });
  }

  function runDiff() {
    const a = DateText.parse($("dcFrom").value), b = DateText.parse($("dcTo").value), out = $("dcDiffOut");
    if (a.error) { out.innerHTML = `<p class="bad">✖ ${esc(T(a.error, a.params))}</p>`; return; }
    if (b.error) { out.innerHTML = `<p class="bad">✖ ${esc(T(b.error, b.params))}</p>`; return; }
    const d = DateCalc.diff(a.jd, b.jd);
    if (!d) return;
    const sign = d.days > 0 ? "+" : d.days < 0 ? "−" : "";
    const parts = [];
    if (d.span.y) parts.push(T("{n} năm", { n: d.span.y }));
    if (d.span.m) parts.push(T("{n} tháng", { n: d.span.m }));
    parts.push(T("{n} ngày", { n: d.span.d }));
    const trd = d.trading !== null ? ` · ${esc(T("{n} phiên giao dịch", { n: I18n.num(Math.abs(d.trading)) }))}` : "";
    out.innerHTML = `<div class="dc-res"><p><b>${esc(sign)}${esc(T("{n} ngày", { n: I18n.num(d.abs) }))}</b> `
      + `(${esc(parts.join(" "))} · ${esc(T("{w} tuần {r} ngày", { w: I18n.num(d.weeks), r: d.remDays }))})</p>`
      + `<p class="muted">${esc(T("{n} ngày trong tuần (T2–T6)", { n: I18n.num(Math.abs(d.weekdays)) }))}${trd}</p></div>`;
  }

  function renderOffsetResult(res, label) {
    const out = $("dcOffOut");
    if (!res) { out.innerHTML = `<p class="bad">✖ ${esc(T("Vượt phạm vi năm hỗ trợ."))}</p>`; return; }
    const l = res.lunar;
    const adj = res.adjusted ? ` <small class="muted">(${esc(T("điều chỉnh tháng thiếu"))})</small>` : "";
    out.innerHTML = `<div class="dc-res"><p><span class="muted">${esc(label)}:</span> <b>${esc(T(WD[res.weekday]))}, ${esc(dmy(res.solar))}</b> `
      + `(${esc(T("Âm {d}/{m}/{y}", { d: l.d, m: l.m + (l.leap ? T("n") : ""), y: l.y }))})${adj}</p>`
      + `<button type="button" class="lnk" data-dc-jd="${res.jd}">${esc(T("→ Xem ngày này trên lịch"))}</button></div>`;
  }

  function runOffset() {
    const base = DateText.parse($("dcBase").value);
    if (base.error) { $("dcOffOut").innerHTML = `<p class="bad">✖ ${esc(T(base.error, base.params))}</p>`; return; }
    const n = parseInt($("dcDelta").value, 10);
    if (!Number.isInteger(n)) { $("dcOffOut").innerHTML = `<p class="bad">✖ ${esc(T("Nhập số nguyên."))}</p>`; return; }
    renderOffsetResult(DateCalc.offsetDays(base.jd, n), n >= 0 ? T("Sau {n} ngày", { n }) : T("Trước {n} ngày", { n: -n }));
  }

  function runPreset(kind, val) {
    const base = DateText.parse($("dcBase").value);
    if (base.error) { $("dcOffOut").innerHTML = `<p class="bad">✖ ${esc(T(base.error, base.params))}</p>`; return; }
    if (kind === "ly") {
      const lbl = val === 1 ? T("Giỗ đầu (+1 năm âm)") : T("Giỗ hết (+2 năm âm)");
      renderOffsetResult(DateCalc.offsetLunarYears(base.jd, val), lbl);
    } else {
      $("dcDelta").value = String(val);
      const lbl = val === 49 ? T("Chung thất (+49 ngày)") : val === 100 ? T("Tốt khốc (+100 ngày)") : T("Sau {n} ngày", { n: val });
      renderOffsetResult(DateCalc.offsetDays(base.jd, val), lbl);
    }
  }

  function open(initialMode = "conv") {
    const s = LunarCal.jdToDate(o.sel()), l = LunarCal.fromJd(o.sel());
    $("dcSolarIn").value = dmy(s);
    $("dcLD").value = String(l.d); $("dcLM").value = String(l.m); $("dcLY").value = String(l.y);
    $("dcLLeap").checked = !!l.leap;
    syncLeapHint();
    $("dcFrom").value = dmy(LunarCal.jdToDate(o.today));
    $("dcTo").value = dmy(s);
    $("dcBase").value = dmy(s);
    setMode(initialMode);
    $("dcDlg").showModal();
    runSolarToLunar();
    runDiff();
    runOffset();
  }

  function init(opts) {
    o = opts;
    $("dcClose").onclick = () => $("dcDlg").close();
    $("dcTabs").onclick = e => { const b = e.target.closest("[data-dc-tab]"); if (b) setMode(b.dataset.dcTab); };
    $("dcS2LBtn").onclick = runSolarToLunar;
    $("dcL2SBtn").onclick = runLunarToSolar;
    $("dcLY").oninput = syncLeapHint;
    $("dcDiffBtn").onclick = runDiff;
    $("dcOffBtn").onclick = runOffset;
    $("dcSolarIn").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); runSolarToLunar(); } };
    for (const id of ["dcLD", "dcLM", "dcLY"]) $(id).onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); runLunarToSolar(); } };
    for (const id of ["dcFrom", "dcTo"]) $(id).onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); runDiff(); } };
    for (const id of ["dcBase", "dcDelta"]) $(id).onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); runOffset(); } };
    BirthPickers.attach({ text: "dcSolarIn", pick: "dcSolarPick" }, null, runSolarToLunar);
    BirthPickers.attach({ text: "dcFrom", pick: "dcFromPick" }, null, runDiff);
    BirthPickers.attach({ text: "dcTo", pick: "dcToPick" }, null, runDiff);
    BirthPickers.attach({ text: "dcBase", pick: "dcBasePick" }, null, runOffset);
    $("dcDlg").addEventListener("click", e => {
      const go = e.target.closest("[data-dc-jd]");
      if (go) { $("dcDlg").close(); o.onJump(+go.dataset.dcJd); return; }
      const pre = e.target.closest("[data-dc-pre]");
      if (pre) runPreset(pre.dataset.dcKind || "d", +pre.dataset.dcPre);
    });
  }

  function relabel() { if ($("dcDlg").open) { syncLeapHint(); runSolarToLunar(); runDiff(); runOffset(); } }

  return { init, open, relabel };
})();

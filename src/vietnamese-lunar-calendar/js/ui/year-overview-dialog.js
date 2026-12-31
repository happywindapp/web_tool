// Hộp thoại "📅 Xem cả năm" 3 tab: Lưới 12 tháng (có lọc ★/⚠ hợp tuổi 👤 Tôi) · 24 Tiết khí kèm giờ giao · Kỳ nghỉ lễ & gợi ý nghỉ phép dài + In PDF.
const YearOverview = (() => {
  const esc = s => Dom.esc(s);
  const pad = n => String(n).padStart(2, "0");
  const dmy = jd => { const s = LunarCal.jdToDate(jd); return `${pad(s.d)}/${pad(s.m)}/${s.y}`; };
  const dm = jd => { const s = LunarCal.jdToDate(jd); return `${pad(s.d)}/${pad(s.m)}`; };
  const WEEK = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
  const WD_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  let o, viewYear = 0, mode = "grid", showMe = false;

  function buildMonth(y, m, ctx) {
    const first = LunarCal.jdFromDate(1, m, y), nextFirst = LunarCal.jdFromDate(1, m % 12 + 1, y + (m === 12 ? 1 : 0));
    const days = nextFirst - first, lead = (LunarCal.weekday(first) + 6) % 7;
    const title = I18n.lang === "en" ? new Date(2000, m - 1, 1).toLocaleString("en", { month: "long" }) : T("Tháng {m}", { m });
    let cells = WEEK.map((w, i) => `<i class="ym-wd${i === 6 ? " sun" : ""}">${esc(T(w))}</i>`).join("");
    for (let i = 0; i < lead; i++) cells += `<i class="ym-pad"></i>`;
    for (let d = 1; d <= days; d++) {
      const jd = first + d - 1, wd = LunarCal.weekday(jd), l = LunarCal.fromJd(jd);
      const hol = Holidays.of(d, m, l, y), isOff = hol.some(h => h.off);
      const tr = ctx.trd ? TradingDays.isTradingDay(jd) : null;
      const exp = ctx.trd ? TradingDays.isFuturesExpiry(jd) : null;
      const ae = ctx.aeMap.get(jd);
      const pf = ctx.pf ? PersonalDay.day(ctx.pf, jd) : null;
      const meCls = pf && pf.verdict === "great" ? "me-great" : pf && pf.verdict === "careful" ? "me-careful" : "";
      const cls = ["ym-d", wd === 0 && "sun", isOff && "off", l.d === 1 && "first", jd === ctx.today && "today", jd === ctx.sel && "sel",
        tr && !tr.ok && "ntrd", exp && "fexp", ae && ae.length && "has-ae", meCls].filter(Boolean).join(" ");
      const tip = [
        `${d}/${m}/${y} · ${T("Âm {d}/{m}", { d: l.d, m: l.m + (l.leap ? T("n") : "") })}`,
        ...hol.map(h => T(h.name)),
        ...(ae || []).map(x => x.ev.title),
        exp ? T("Đáo hạn {c}", { c: exp.contract }) : "",
        pf ? T(PersonalText.VERDICT[pf.verdict]) : "",
      ].filter(Boolean).join(" · ");
      cells += `<button type="button" class="${cls}" data-yo-jd="${jd}" title="${esc(tip)}">${d}</button>`;
    }
    return `<section class="ym-card"><h4>${esc(title)}</h4><div class="ym-grid">${cells}</div></section>`;
  }

  function renderTerms(y) {
    const terms = YearAnalytics.solarTermsOfYear(y), selJd = o.sel();
    const curTerm = CanChi.solarTerm(selJd).idx;
    const rows = terms.map((t, i) => {
      const lunar = `${t.lunar.d}/${t.lunar.m}${t.lunar.leap ? T("n") : ""}`;
      return `<tr class="${t.idx === curTerm && LunarCal.jdToDate(selJd).y === y ? "hd" : ""}">`
        + `<td>${i + 1}</td><td><b>${esc(T(t.name))}</b></td><td>${esc(T(t.season))}</td>`
        + `<td><button type="button" class="lnk" data-yo-jd="${t.jd}">${esc(dmy(t.jd))}</button> <small class="muted">${esc(T(WD_SHORT[LunarCal.weekday(t.jd)]))}</small></td>`
        + `<td>≈${esc(t.hm)}</td><td>${esc(lunar)}</td></tr>`;
    }).join("");
    $("yoTermsBox").innerHTML = `<div class="wx-table"><table class="hours"><thead><tr><th>#</th><th>${esc(T("Tiết khí"))}</th><th>${esc(T("Mùa"))}</th><th>${esc(T("Dương lịch"))}</th><th>${esc(T("Giờ giao"))}</th><th>${esc(T("Âm lịch"))}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function renderHolidays(y) {
    const res = YearAnalytics.holidayBreaks(y);
    const note = res.estimated
      ? T("Năm {y} tính dự kiến (*) theo luật — đối chiếu thông báo nghỉ lễ chính thức.", { y })
      : T("Các năm có bảng nghỉ sàn chính thức HOSE/HNX được lấy trực tiếp kèm ngày nghỉ bù/hoán đổi.");
    const brRows = res.breaks.map(b => {
      const span = b.startJd === b.endJd ? dmy(b.startJd) : `${dm(b.startJd)} – ${dmy(b.endJd)}`;
      const lbl = b.names.map(n => T(n)).join(" / ") + (b.estimated ? "*" : "");
      return `<li class="af-item"><div class="af-top"><button type="button" class="lnk" data-yo-jd="${b.startJd}"><b>${esc(lbl)}</b></button>`
        + ` <span class="tag good">${esc(T("{n} ngày nghỉ liền", { n: b.totalDays }))}</span>`
        + ` <small class="muted">${esc(span)} · ${esc(T("({h} ngày lễ)", { h: b.offDays }))}</small></div></li>`;
    }).join("");
    const ptoRows = res.bridges.length ? res.bridges.map(p => {
      const leaveTxt = p.leaveJds.map(jd => `${T(WD_SHORT[LunarCal.weekday(jd)])} ${dm(jd)}`).join(", ");
      return `<li class="af-item"><div class="af-top"><button type="button" class="lnk" data-yo-jd="${p.spanStart}"><b>${esc(T("Nghỉ phép {k} ngày", { k: p.leaveCount }))}: ${esc(leaveTxt)}</b></button>`
        + ` <span class="tag term">${esc(T("→ nghỉ liền {n} ngày", { n: p.totalDays }))}</span>`
        + ` <small class="muted">${esc(dm(p.spanStart))} – ${esc(dmy(p.spanEnd))} (${esc(T(p.breakName))})</small></div></li>`;
    }).join("") : `<li class="muted">${esc(T("Không có gợi ý ghép phép nổi bật trong năm này."))}</li>`;
    $("yoHolidaysBox").innerHTML = `<div class="td-card"><h4>${esc(T("Các kỳ nghỉ lễ trong năm"))}</h4><ul class="af-list">${brRows}</ul></div>`
      + `<div class="td-card"><h4>${esc(T("Gợi ý xin nghỉ phép ghép kỳ nghỉ dài"))}</h4><ul class="af-list">${ptoRows}</ul></div>`
      + `<p class="muted" style="margin:4px 0 0">${esc(note)}</p>`;
  }

  function syncTabs() {
    $("yoTabs").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.yoTab === mode));
    $("yoGridWrap").hidden = mode !== "grid";
    $("yoTermsBox").hidden = mode !== "terms";
    $("yoHolidaysBox").hidden = mode !== "holidays";
    const meChk = $("yoShowMe");
    if (meChk) { meChk.disabled = !Me.has(); meChk.checked = showMe && Me.has(); }
  }

  function render() {
    if (!$("yoDlg").open) return;
    syncTabs();
    const y = viewYear, trd = TradingView.on(), aeMap = AnnualEventsView.yearMap(y);
    $("yoTitle").textContent = T("📅 Lịch năm {y}", { y });
    $("yoPrev").disabled = y <= LunarCal.MIN_YEAR;
    $("yoNext").disabled = y >= LunarCal.MAX_YEAR;
    const lm = LunarCal.leapMonthOf(y);
    let offCount = 0, trdCount = 0;
    const from = LunarCal.jdFromDate(1, 1, y), to = LunarCal.jdFromDate(31, 12, y);
    for (let jd = from; jd <= to; jd++) {
      const s = LunarCal.jdToDate(jd), l = LunarCal.fromJd(jd);
      if (Holidays.of(s.d, s.m, l, y).some(h => h.off)) offCount++;
      if (trd && TradingDays.isTradingDay(jd).ok) trdCount++;
    }
    const cc = T(CanChi.CAN[CanChi.year(y).can]) + " " + T(CanChi.CHI[CanChi.year(y).chi]);
    const parts = [T("Năm âm {cc}", { cc }), lm ? T("Nhuận tháng {m}", { m: lm }) : T("Không nhuận"), T("{n} ngày lễ chính thức", { n: offCount })];
    if (trd) parts.push(T("{n} phiên giao dịch", { n: trdCount }));
    $("yoSummary").textContent = parts.join(" · ");
    if (mode === "grid") {
      const ctx = { today: o.today, sel: o.sel(), trd, aeMap, pf: showMe && Me.has() ? Me.profile() : null };
      $("yoGrid").innerHTML = Array.from({ length: 12 }, (_, i) => buildMonth(y, i + 1, ctx)).join("");
    } else if (mode === "terms") renderTerms(y);
    else renderHolidays(y);
  }

  function open(year, initialMode = "grid") {
    viewYear = Number.isInteger(year) ? year : LunarCal.jdToDate(o.sel()).y;
    if (["grid", "terms", "holidays"].includes(initialMode)) mode = initialMode;
    $("yoDlg").showModal();
    render();
  }

  function printCurrent(isYear) {
    document.body.classList.toggle("print-year", !!isYear);
    const cleanup = () => document.body.classList.remove("print-year");
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
  }

  function init(opts) {
    o = opts;
    $("yoClose").onclick = () => $("yoDlg").close();
    $("yoPrev").onclick = () => { if (viewYear > LunarCal.MIN_YEAR) { viewYear--; render(); } };
    $("yoNext").onclick = () => { if (viewYear < LunarCal.MAX_YEAR) { viewYear++; render(); } };
    $("yoPrint").onclick = () => printCurrent(true);
    $("yoTabs").onclick = e => { const b = e.target.closest("[data-yo-tab]"); if (b) { mode = b.dataset.yoTab; render(); } };
    $("yoShowMe").onchange = () => { showMe = $("yoShowMe").checked; render(); };
    $("yoDlg").addEventListener("click", e => {
      const b = e.target.closest("[data-yo-jd]");
      if (b) { $("yoDlg").close(); o.onJump(+b.dataset.yoJd); }
    });
  }

  function relabel() { if ($("yoDlg").open) render(); }

  return { init, open, printCurrent, relabel };
})();

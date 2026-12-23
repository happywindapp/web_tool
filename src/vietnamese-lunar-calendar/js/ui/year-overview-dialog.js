// Chế độ "📅 Xem cả năm" (12 tháng thu gọn 3×4): tô nghỉ lễ, mùng 1 âm, sự kiện cá nhân, ngày hợp/xung và lịch giao dịch/đáo hạn phái sinh + nút In.
const YearOverview = (() => {
  const esc = s => Dom.esc(s);
  const WEEK = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
  let o, viewYear = 0;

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
      const cls = ["ym-d", wd === 0 && "sun", isOff && "off", l.d === 1 && "first", jd === ctx.today && "today", jd === ctx.sel && "sel",
        tr && !tr.ok && "ntrd", exp && "fexp", ae && ae.length && "has-ae"].filter(Boolean).join(" ");
      const tip = [
        `${d}/${m}/${y} · ${T("Âm {d}/{m}", { d: l.d, m: l.m + (l.leap ? T("n") : "") })}`,
        ...hol.map(h => T(h.name)),
        ...(ae || []).map(x => x.ev.title),
        exp ? T("Đáo hạn {c}", { c: exp.contract }) : "",
      ].filter(Boolean).join(" · ");
      cells += `<button type="button" class="${cls}" data-yo-jd="${jd}" title="${esc(tip)}">${d}</button>`;
    }
    return `<section class="ym-card"><h4>${esc(title)}</h4><div class="ym-grid">${cells}</div></section>`;
  }

  function render() {
    if (!$("yoDlg").open) return;
    const y = viewYear, trd = TradingView.on(), aeMap = AnnualEventsView.yearMap(y);
    const ctx = { today: o.today, sel: o.sel(), trd, aeMap };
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
    $("yoGrid").innerHTML = Array.from({ length: 12 }, (_, i) => buildMonth(y, i + 1, ctx)).join("");
  }

  function open(year) {
    viewYear = year || LunarCal.jdToDate(o.sel()).y;
    $("yoDlg").showModal();
    render();
  }

  function printCurrent(isYear) {
    document.body.classList.toggle("print-year", !!isYear);
    const cleanup = () => document.body.classList.remove("print-year");
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
  }

  // opts: { today, sel, onJump }
  function init(opts) {
    o = opts;
    $("yoClose").onclick = () => $("yoDlg").close();
    $("yoPrev").onclick = () => { if (viewYear > LunarCal.MIN_YEAR) { viewYear--; render(); } };
    $("yoNext").onclick = () => { if (viewYear < LunarCal.MAX_YEAR) { viewYear++; render(); } };
    $("yoPrint").onclick = () => printCurrent(true);
    $("yoGrid").addEventListener("click", e => {
      const b = e.target.closest("[data-yo-jd]");
      if (b) { $("yoDlg").close(); o.onJump(+b.dataset.yoJd); }
    });
  }

  function relabel() { if ($("yoDlg").open) render(); }

  return { init, open, printCurrent, relabel };
})();

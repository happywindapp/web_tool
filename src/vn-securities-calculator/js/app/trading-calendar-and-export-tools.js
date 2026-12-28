// Quick Trading Calendar (T+n / session count / ex-rights / futures expiry), Excel TSV copy, Print/PDF.
const SecUtil = (() => {
  function buildTsv(title, res, outBox) {
    const lines = [SecTable.guard(T(title || ""))];
    for (const r of (res && res.results) || []) {
      const val = r.text != null ? r.text : r.pct ? Num.pct(r.v, r.d) : Num.fmt(r.v, r.d) + (r.unit ? " " + T(r.unit) : "");
      lines.push(`${SecTable.guard(T(r.label))}\t${SecTable.guard(val)}`);
    }
    const tables = outBox ? [...outBox.querySelectorAll("table.grid")] : [];
    for (const tbl of tables) {
      lines.push("");
      for (const tr of tbl.querySelectorAll("tr")) {
        const cols = [...tr.children].map(td => SecTable.guard(td.textContent.trim().replace(/\s+/g, " ")));
        lines.push(cols.join("\t"));
      }
    }
    return lines.join("\n");
  }

  function printSheet() {
    if (typeof window !== "undefined" && typeof window.print === "function") window.print();
  }

  // Standalone expiry helpers (works even before deriv tab scripts load).
  function thirdThursdayJd(y, m) {
    const first = LunarCal.jdFromDate(1, m, y);
    const dow = (first + 1) % 7;
    const offset = (4 - dow + 7) % 7;
    return first + offset + 14;
  }
  function futuresExpiryOfMonth(contract, y, m) {
    const raw = contract === "VGB5" ? LunarCal.jdFromDate(15, m, y)
      : contract === "VGB10" ? LunarCal.jdFromDate(25, m, y)
      : thirdThursdayJd(y, m);
    return TradingDays.adjust(raw, "preceding");
  }
  function yearExpirySchedule(year) {
    const rows = [];
    for (let m = 1; m <= 12; m++) {
      const idx = futuresExpiryOfMonth("VN30F", year, m);
      const isQ = m % 3 === 0;
      const vgb5 = isQ ? futuresExpiryOfMonth("VGB5", year, m) : null;
      const vgb10 = isQ ? futuresExpiryOfMonth("VGB10", year, m) : null;
      rows.push({
        month: `${String(m).padStart(2, "0")}/${year}`,
        idxDate: DayCount.toVn(idx),
        vgb5Date: vgb5 ? DayCount.toVn(vgb5) : "—",
        vgb10Date: vgb10 ? DayCount.toVn(vgb10) : "—",
      });
    }
    return rows;
  }

  // Latest trading day T such that T+n <= target date X (if X is closed, anchor to preceding trading day first).
  function reverseTPlus(targetInput, n) {
    const xJd = DayCount.toJd(targetInput);
    if (!Number.isInteger(xJd) || !Number.isInteger(n) || n < 1 || n > 10) return null;
    const anchor = TradingDays.adjust(xJd, "preceding");
    if (!Number.isInteger(anchor)) return null;
    return TradingDays.addTradingDays(anchor, -n);
  }

  function reverseLookup(targetStr) {
    const xJd = DayCount.toJd(targetStr);
    if (!Number.isInteger(xJd)) return null;
    const st = TradingDays.isTradingDay(xJd);
    const anchor = TradingDays.adjust(xJd, "preceding");
    const t1 = TradingDays.addTradingDays(anchor, -1);
    const t2 = TradingDays.addTradingDays(anchor, -2);
    const t3 = TradingDays.addTradingDays(anchor, -3);
    return {
      target: DayCount.toVn(xJd),
      ok: Boolean(st && st.ok),
      holiday: st && st.label ? st.label : "",
      anchor: DayCount.toVn(anchor),
      t1: DayCount.toVn(t1),
      t2: DayCount.toVn(t2),
      t3: DayCount.toVn(t3),
    };
  }

  function lookupCalendar(tradeStr, fromStr, toStr, recordStr, revStr) {
    const tJd = DayCount.toJd(tradeStr);
    let tInfo = null;
    if (Number.isInteger(tJd)) {
      const st = TradingDays.isTradingDay(tJd);
      tInfo = {
        date: DayCount.toVn(tJd), ok: st.ok, reason: st.reason, holiday: st.label || "", estimated: Boolean(st.estimated),
        t0: DayCount.toVn(TradingDays.adjust(tJd, "following")),
        t1: DayCount.toVn(TradingDays.addTradingDays(tJd, 1)),
        t2: DayCount.toVn(TradingDays.addTradingDays(tJd, 2)),
        t3: DayCount.toVn(TradingDays.addTradingDays(tJd, 3)),
      };
    }
    const fJd = DayCount.toJd(fromStr), eJd = DayCount.toJd(toStr);
    let spanInfo = null;
    if (Number.isInteger(fJd) && Number.isInteger(eJd)) {
      spanInfo = { calDays: eJd - fJd, tradingDays: TradingDays.countTradingDays(fJd, eJd) };
    }
    const rJd = DayCount.toJd(recordStr);
    let recInfo = null;
    if (Number.isInteger(rJd)) {
      const exJd = TradingDays.addTradingDays(rJd, -1);
      const lastCumJd = TradingDays.addTradingDays(exJd, -1);
      recInfo = { record: DayCount.toVn(rJd), exDate: DayCount.toVn(exJd), lastCum: DayCount.toVn(lastCumJd) };
    }
    const revInfo = revStr != null ? reverseLookup(revStr) : null;
    return { tInfo, spanInfo, recInfo, revInfo };
  }

  const expiryYear = (year = new Date().getFullYear()) => Math.max(2025, Math.min(2027, year));

  function openCalendarDialog() {
    const dlg = $("toolDlg");
    if (!dlg) return;
    const today = new Date();
    const todayStr = `${String(today.getDate()).padStart(2, "0")}/${String(today.getMonth() + 1).padStart(2, "0")}/${today.getFullYear()}`;
    const defDate = today.getFullYear() >= 2025 && today.getFullYear() <= 2027 ? todayStr : "13/02/2026";
    dlg.innerHTML = "";
    const h3 = document.createElement("h3"); h3.textContent = T("📅 Tra cứu nhanh lịch giao dịch T+n (2025–2027)");
    const sub = document.createElement("p"); sub.className = "dlg-sub";
    sub.textContent = T("Dùng bảng ngày nghỉ sàn chính thức HOSE / HNX 2025–2027 (Thứ Bảy làm bù không giao dịch).");

    const grid = document.createElement("div"); grid.className = "form";
    const mkInput = (label, val, ph = "dd/mm/yyyy") => {
      const lab = document.createElement("label"); lab.textContent = T(label);
      const fld = document.createElement("div"); fld.className = "fld";
      const inp = document.createElement("input"); inp.type = "text"; inp.value = val; inp.placeholder = ph;
      fld.append(inp); grid.append(lab, fld);
      return inp;
    };
    const inTrade = mkInput("Ngày giao dịch (T)", defDate);
    const inRev = mkInput("Cần về chậm nhất ngày (X)", "20/06/2026");
    const inFrom = mkInput("Đếm phiên từ ngày", "13/02/2026");
    const inTo = mkInput("Đếm phiên đến ngày", "27/02/2026");
    const inRec = mkInput("Ngày ĐKCC (suy GDKHQ)", "24/06/2026");
    const yrLab = document.createElement("label"); yrLab.textContent = T("Lịch đáo hạn HĐTL năm");
    const yrFld = document.createElement("div"); yrFld.className = "fld";
    const yrSel = document.createElement("select");
    for (const y of [2025, 2026, 2027]) yrSel.add(new Option(String(y), String(y)));
    yrSel.value = String(expiryYear()); yrFld.append(yrSel); grid.append(yrLab, yrFld);

    const out = document.createElement("div"); out.className = "cal-out";
    const render = () => {
      out.innerHTML = "";
      const lk = lookupCalendar(inTrade.value, inFrom.value, inTo.value, inRec.value, inRev.value);
      const cards = document.createElement("div"); cards.className = "results";
      const addCard = (lbl, val, main, cls = "", raw = false) => {
        const c = document.createElement("div"); c.className = "res" + (main ? " main" : "") + (cls ? " " + cls : "");
        c.innerHTML = `<div class="lbl"></div><div class="val"></div>`;
        c.firstChild.textContent = raw ? lbl : T(lbl); c.lastChild.textContent = val; cards.append(c);
      };
      if (lk.tInfo) {
        const stTxt = lk.tInfo.ok ? T("Phiên giao dịch") : (lk.tInfo.holiday ? T("Nghỉ lễ: {h}", { h: lk.tInfo.holiday }) : T("Cuối tuần (nghỉ)"));
        addCard("Trạng thái ngày T · T+1 · T+2", `${stTxt} · T+1: ${lk.tInfo.t1} · T+2: ${lk.tInfo.t2}`, true);
        addCard("T+0 (điều chỉnh)", lk.tInfo.t0);
        addCard("T+3", lk.tInfo.t3);
      }
      if (lk.revInfo) {
        const revLbl = lk.revInfo.ok ? "GD chậm nhất để về ≤ {x}" : "GD chậm nhất để về ≤ {x} (phiên trước {a})";
        addCard(T(revLbl, { x: lk.revInfo.target, a: lk.revInfo.anchor }), `T+1: ${lk.revInfo.t1} · T+2: ${lk.revInfo.t2} · T+3: ${lk.revInfo.t3}`, false, "wide", true);
      }
      if (lk.spanInfo) addCard("Số phiên GD / Số ngày lịch", `${lk.spanInfo.tradingDays} / ${lk.spanInfo.calDays}`);
      if (lk.recInfo) addCard("Ngày GDKHQ · GD cuối hưởng quyền", `${lk.recInfo.exDate} · ${lk.recInfo.lastCum}`);
      out.append(cards);

      const yr = Number(yrSel.value) || expiryYear();
      const rows = yearExpirySchedule(yr);
      const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
      const tbl = document.createElement("table"); tbl.className = "grid";
      tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
      for (const h of ["Tháng", "VN30F / VN100F", "VGB 5Y (ngày 15)", "VGB 10Y (ngày 25)"]) {
        const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
      }
      for (const r of rows) {
        const tr = document.createElement("tr");
        for (const txt of [r.month, r.idxDate, r.vgb5Date, r.vgb10Date]) {
          const td = document.createElement("td"); td.className = "l"; td.textContent = txt; tr.append(td);
        }
        tbl.tBodies[0].append(tr);
      }
      wrap.append(tbl); out.append(wrap);
    };
    for (const el of [inTrade, inRev, inFrom, inTo, inRec, yrSel]) el.addEventListener("input", render);
    yrSel.addEventListener("change", render);

    const acts = document.createElement("div"); acts.className = "dlg-acts";
    const icsBtn = document.createElement("button"); icsBtn.type = "button"; icsBtn.textContent = T("📅 Xuất lịch .ics");
    icsBtn.onclick = () => {
      if (typeof SecIcs === "undefined") return;
      const yr = Number(yrSel.value) || expiryYear();
      SecIcs.download(`futures-expiry-${yr}.ics`, SecIcs.futuresExpiryEvents(yr, yearExpirySchedule(yr)));
    };
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "push main"; closeBtn.textContent = T("Đóng");
    closeBtn.onclick = () => dlg.close();
    acts.append(icsBtn, closeBtn);
    dlg.append(h3, sub, grid, out, acts);
    render();
    dlg.showModal();
  }

  return { expiryYear, buildTsv, printSheet, futuresExpiryOfMonth, yearExpirySchedule, reverseTPlus, reverseLookup, lookupCalendar, openCalendarDialog, ...SecBatch };
})();

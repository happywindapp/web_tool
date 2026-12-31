// Lớp "📈 Lịch giao dịch" (bật/tắt, localStorage …trading): hiển thị trạng thái phiên, T+1/T+2/T+3, T±n tuỳ ý và đếm số ngày giao dịch đến ngày đích.
const TradingView = (() => {
  const esc = s => Dom.esc(s);
  const pad = n => String(n).padStart(2, "0");
  const WD_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const MIN_N = -365, MAX_N = 365;
  let o, active = false, showEvents = false, customN = "5", toText = "", revMode = "t2", revText = "";

  const dmy = jd => { const s = LunarCal.jdToDate(jd); return `${pad(s.d)}/${pad(s.m)}/${s.y}`; };
  const wdOf = jd => T(WD_SHORT[LunarCal.weekday(jd)]);

  function rangeHasEstimated(a, b) {
    const lo = LunarCal.jdToDate(Math.min(a, b)).y, hi = LunarCal.jdToDate(Math.max(a, b)).y;
    for (let y = lo; y <= hi; y++) if (!TradingDays.isOfficialYear(y)) return true;
    return false;
  }

  function holidayLabel(info) {
    const base = T(info.label);
    if (info.swap) return T("{name} (hoán đổi)", { name: base });
    if (info.comp) return T("{name} (nghỉ bù)", { name: base });
    return base;
  }

  function reasonText(info) {
    if (info.ok) return info.estimated ? T("Phiên giao dịch dự kiến*") : T("Phiên giao dịch bình thường");
    if (info.reason === "weekend") return T("Cuối tuần ({wd})", { wd: T(info.label) });
    const name = holidayLabel(info);
    return info.reason === "holiday-estimated" ? T("Nghỉ lễ dự kiến* · {name}", { name }) : T("Nghỉ sàn · {name}", { name });
  }

  function shortReason(info) {
    if (!info || info.ok || info.reason === "weekend") return "";
    return info.swap ? T("Hoán đổi nghỉ sàn") : info.comp ? T("Nghỉ bù sàn") : T(info.label);
  }

  function syncBtn() {
    const b = $("trdBtn");
    if (!b) return;
    b.classList.toggle("on", active);
    b.setAttribute("aria-pressed", String(active));
  }

  function set(val, persist = true) {
    active = !!val;
    if (persist && o) o.store.set("trading", active);
    syncBtn();
    if (o) o.onChange();
  }

  function customError() {
    const raw = String(customN).trim();
    if (!raw) return null;
    if (!/^[+-]?\d+$/.test(raw)) return T("Nhập số nguyên.");
    const n = parseInt(raw, 10);
    if (n < MIN_N || n > MAX_N) return T("n trong khoảng {min}…{max}.", { min: MIN_N, max: MAX_N });
    return null;
  }

  function renderCustomOut(jd) {
    const raw = String(customN).trim();
    if (!raw) return "";
    const err = customError();
    if (err) return `<span class="bad">${esc(err)}</span>`;
    const n = parseInt(raw, 10);
    const target = TradingDays.addTradingDays(jd, n);
    if (target === null) return `<span class="bad">${esc(T("Vượt phạm vi năm hỗ trợ."))}</span>`;
    const est = rangeHasEstimated(jd, target) ? "*" : "";
    const tag = n >= 0 ? `T+${n}` : `T−${Math.abs(n)}`;
    const calDiff = target - jd;
    const calNote = calDiff === 0 ? "" : ` · ${T("{n} ngày lịch", { n: I18n.num(Math.abs(calDiff)) })}`;
    return `${esc(tag)} = <button type="button" class="lnk" data-jd="${target}">${esc(dmy(target))}${est}</button> <small class="muted">(${esc(wdOf(target))}${esc(calNote)})</small>`;
  }

  function renderToOut(jd) {
    const raw = String(toText).trim();
    if (!raw) return `<span class="muted">${esc(T("Nhập ngày đích để đếm số phiên."))}</span>`;
    const parsed = DateText.parse(raw);
    if (parsed.error) return `<span class="bad">${esc(T(parsed.error, parsed.params))}</span>`;
    const n = TradingDays.countTradingDays(jd, parsed.jd);
    if (n === null) return `<span class="bad">${esc(T("Vượt phạm vi năm hỗ trợ."))}</span>`;
    const est = rangeHasEstimated(jd, parsed.jd) ? "*" : "";
    const sign = n > 0 ? "+" : n < 0 ? "−" : "";
    const calDiff = Math.abs(parsed.jd - jd);
    return `<b>${esc(T("{s}{n} phiên", { s: sign, n: I18n.num(Math.abs(n)) }))}${est}</b> <small class="muted">(${esc(T("{n} ngày lịch", { n: I18n.num(calDiff) }))})</small>`;
  }

  function liveLine() {
    const s = MarketSchedule.sessionStatus(Date.now());
    const dot = s.open ? "🟢 " : s.phase === "lunch" ? "🟡 " : "⚪ ";
    const tail = s.countdown ? " · " + T("còn {t} → {next}", { t: s.countdown, next: T(s.nextLabel) }) : (s.nextJd !== null ? " · " + T(s.nextLabel) + ": " + dmy(s.nextJd) : "");
    return dot + T(s.label) + tail;
  }

  function tickLive() {
    const el = $("trdLiveText");
    if (!el || !active) return;
    const text = liveLine();
    if (el.textContent !== text) el.textContent = text;
  }

  function renderRevOut(jd) {
    const parsed = revText.trim() ? DateText.parse(revText) : { jd };
    if (parsed.error) return `<span class="bad">${esc(T(parsed.error, parsed.params))}</span>`;
    if (revMode === "t2") {
      const r = MarketSchedule.latestTradeToSettleBy(parsed.jd, 2);
      if (!r) return `<span class="bad">${esc(T("Vượt phạm vi năm hỗ trợ."))}</span>`;
      return `${esc(T("Bán chậm nhất ngày"))} <button type="button" class="lnk" data-jd="${r.tradeJd}"><b>${esc(dmy(r.tradeJd))}</b> (${esc(wdOf(r.tradeJd))})</button> → ${esc(T("tiền về"))} ${esc(dmy(r.settleJd))}`;
    }
    if (revMode === "rec2ex") {
      const r = MarketSchedule.exDateFromRecord(parsed.jd);
      if (!r) return `<span class="bad">${esc(T("Vượt phạm vi năm hỗ trợ."))}</span>`;
      return `${esc(T("Ngày GDKHQ"))} <button type="button" class="lnk" data-jd="${r.exJd}"><b>${esc(dmy(r.exJd))}</b> (${esc(wdOf(r.exJd))})</button>` + (r.warnHoliday ? ` <small class="bad">${esc(T("(ngày nhập là ngày nghỉ)"))}</small>` : "");
    }
    const r = MarketSchedule.recordDateFromEx(parsed.jd);
    if (!r) return `<span class="bad">${esc(T("Vượt phạm vi năm hỗ trợ."))}</span>`;
    return `${esc(T("Ngày ĐKCC"))} <button type="button" class="lnk" data-jd="${r.recordJd}"><b>${esc(dmy(r.recordJd))}</b> (${esc(wdOf(r.recordJd))})</button>` + (r.warnHoliday ? ` <small class="bad">${esc(T("(ngày nhập là ngày nghỉ)"))}</small>` : "");
  }

  function section(jd) {
    if (!active) return "";
    const info = TradingDays.isTradingDay(jd);
    if (!info) return "";
    const badge = info.ok
      ? `<span class="tag good">${esc(T("Giao dịch"))}${info.estimated ? "*" : ""}</span>`
      : `<span class="tag bad">${esc(T("Nghỉ giao dịch"))}${info.estimated ? "*" : ""}</span>`;
    let near = "";
    if (!info.ok) {
      const prev = TradingDays.adjust(jd, "preceding"), next = TradingDays.adjust(jd, "following");
      const pBtn = prev !== null ? `<button type="button" class="lnk" data-jd="${prev}">← ${esc(dmy(prev))} (${esc(wdOf(prev))})</button>` : "";
      const nBtn = next !== null ? `<button type="button" class="lnk" data-jd="${next}">${esc(dmy(next))} (${esc(wdOf(next))}) →</button>` : "";
      near = `<p class="trd-near"><span class="muted">${esc(T("Phiên gần nhất:"))}</span> ${pBtn}${pBtn && nBtn ? " · " : ""}${nBtn}</p>`;
    }
    const chips = [1, 2, 3].map(k => {
      const t = TradingDays.addTradingDays(jd, k);
      if (t === null) return "";
      const est = rangeHasEstimated(jd, t) ? "*" : "";
      return `<button type="button" class="trd-chip" data-jd="${t}"><b>T+${k}</b><span>${esc(dmy(t))}${est}</span><small>${esc(wdOf(t))}</small></button>`;
    }).join("");
    const exp = TradingDays.isFuturesExpiry(jd);
    const nextExp = !exp ? TradingDays.nextFuturesExpiry(jd) : null;
    const expHtml = exp
      ? `<p class="trd-exp"><span class="tag term">⏱ ${esc(T("Đáo hạn phái sinh {c}", { c: exp.contract }))}</span>`
        + (exp.shifted ? ` <small class="muted">${esc(T("(lùi do trùng ngày nghỉ)"))}</small>` : "") + `</p>`
      : nextExp
        ? `<p class="trd-near"><span class="muted">${esc(T("Đáo hạn phái sinh kế tiếp:"))}</span> <button type="button" class="lnk" data-jd="${nextExp.jd}">${esc(nextExp.contract)} · ${esc(dmy(nextExp.jd))}</button></p>`
        : "";
    const mktEvs = showEvents ? MarketSchedule.eventsOnJd(jd) : [];
    const nextEtf = showEvents ? MarketSchedule.nextEtfEvent(jd) : null;
    const mktLbl = e => e.kind === "etf" ? T("Cơ cấu ETF Q{q}/{y}", { q: e.q, y: e.y }) : T(e.label);
    const mktHtml = showEvents
      ? (mktEvs.map(e => `<p class="trd-exp"><span class="tag term">${e.code} · ${esc(mktLbl(e))}</span></p>`).join("")
        + (nextEtf && !mktEvs.some(e => e.kind === "etf") ? `<p class="trd-near"><span class="muted">${esc(T("Cơ cấu ETF kế tiếp:"))}</span> <button type="button" class="lnk" data-jd="${nextEtf.jd}">${esc(mktLbl(nextEtf))} · ${esc(dmy(nextEtf.jd))}</button></p>` : ""))
      : "";
    const todayVn = MarketSchedule.vnNowParts(Date.now()).jd;
    const liveHtml = jd === todayVn ? `<p class="trd-live" id="trdLiveText">${esc(liveLine())}</p>` : "";
    const revHtml = `<details class="trd-rev"><summary>${esc(T("Tính ngược T−2 & ĐKCC ↔ GDKHQ"))}</summary>`
      + `<div class="trd-row"><label for="trdRevMode">${esc(T("Chế độ"))}</label><select id="trdRevMode">`
      + `<option value="t2"${revMode === "t2" ? " selected" : ""}>${esc(T("Bán để tiền về trước ngày X (T−2)"))}</option>`
      + `<option value="rec2ex"${revMode === "rec2ex" ? " selected" : ""}>${esc(T("ĐKCC → GDKHQ (T−1 phiên)"))}</option>`
      + `<option value="ex2rec"${revMode === "ex2rec" ? " selected" : ""}>${esc(T("GDKHQ → ĐKCC (T+1 phiên)"))}</option></select></div>`
      + `<div class="trd-row"><input type="text" id="trdRevDate" class="date-in" placeholder="dd/mm/yyyy" value="${esc(revText || dmy(jd))}">`
      + `<span id="trdRevOut" class="trd-out">${renderRevOut(jd)}</span></div></details>`;
    const note = T("Lịch nghỉ chính thức: HOSE/HNX {from}–{to}. Năm khác tính dự kiến theo luật (*) — đối chiếu thông báo Sở.", {
      from: TradingDays.OFFICIAL_YEARS[0], to: TradingDays.LAST_OFFICIAL_YEAR,
    }) + (showEvents ? " " + T("Mốc ETF/BCTC mang tính tham khảo theo quy chế & TT 96/2020 — đối chiếu thông báo cụ thể.") : "");
    const nBad = !!customError(), toBad = !!(toText.trim() && DateText.parse(toText).error);
    return `<section class="trd-sec${info.ok ? "" : " closed"}">`
      + `<div class="trd-head"><h3>${esc(T("📈 Lịch giao dịch"))}</h3><span>${badge} <label class="chk trd-ev-chk"><input type="checkbox" id="trdEvChk"${showEvents ? " checked" : ""}>${esc(T("Mốc ETF & BCTC"))}</label> <button type="button" class="wx-more" data-trd-calc title="${esc(T("Mở Máy tính chứng khoán chuyên nghiệp với ngày giao dịch này"))}">${esc(T("🧮 Máy tính CK"))}</button></span></div>`
      + liveHtml + `<p class="trd-why">${esc(reasonText(info))}</p>${near}${expHtml}${mktHtml}`
      + `<div class="trd-chips">${chips}</div>`
      + `<div class="trd-row"><label for="trdN">${esc(T("T ± n"))}</label>`
      + `<input type="number" id="trdN" class="trd-n${nBad ? " bad" : ""}" min="${MIN_N}" max="${MAX_N}" step="1" value="${esc(customN)}" title="${esc(T("Số ngày giao dịch cộng thêm (âm = lùi lại)"))}">`
      + `<span id="trdNOut" class="trd-out">${renderCustomOut(jd)}</span></div>`
      + `<div class="trd-row"><label for="trdTo">${esc(T("Đến ngày"))}</label>`
      + `<span class="trd-date"><input type="text" id="trdTo" class="${toBad ? "bad" : ""}" autocomplete="off" placeholder="dd/mm/yyyy" value="${esc(toText)}" title="${esc(T("Ngày đích (dd/mm/yyyy) để đếm số ngày giao dịch"))}">`
      + `<span class="pick-wrap"><span aria-hidden="true">📅</span><input type="date" id="trdToPick" min="${LunarCal.MIN_YEAR}-01-01" max="${LunarCal.MAX_YEAR}-12-31" title="${esc(T("Chọn ngày đích trên lịch"))}"></span></span>`
      + `<span id="trdToOut" class="trd-out">${renderToOut(jd)}</span></div>`
      + revHtml + `<p class="muted trd-note">${esc(note)}</p></section>`;
  }

  async function openProCalc(jd) {
    const tradeDate = dmy(jd);
    const payload = { v: 1, tab: "equity", calc: "eq-trade-fee", inputs: { tradeDate } };
    try {
      const hash = await ShareCodec.encode(payload);
      window.open("vn-securities-calculator.html?tab=equity#" + hash, "_blank", "noopener");
    } catch {
      window.open("vn-securities-calculator.html?tab=equity", "_blank", "noopener");
    }
  }

  // opts: { store, sel: () => jd, onChange }
  function init(opts) {
    o = opts;
    active = !!o.store.get("trading", false);
    showEvents = !!o.store.get("trdEvents", false);
    syncBtn();
    $("trdBtn").onclick = () => set(!active, true);
    const box = $("detail");
    box.addEventListener("input", e => {
      if (e.target.id === "trdN") {
        customN = e.target.value;
        e.target.classList.toggle("bad", !!customError());
        const out = $("trdNOut"); if (out) out.innerHTML = renderCustomOut(o.sel());
      } else if (e.target.id === "trdTo") {
        toText = e.target.value;
        const parsed = toText.trim() ? DateText.parse(toText) : null;
        e.target.classList.toggle("bad", !!(parsed && parsed.error));
        const out = $("trdToOut"); if (out) out.innerHTML = renderToOut(o.sel());
      } else if (e.target.id === "trdRevDate") {
        revText = e.target.value;
        const out = $("trdRevOut"); if (out) out.innerHTML = renderRevOut(o.sel());
      }
    });
    box.addEventListener("pointerdown", e => {
      if (e.target.id !== "trdToPick") return;
      const r = DateText.parse($("trdTo")?.value);
      if (!r.error) e.target.value = TradingDays.toIso(r.jd);
    });
    box.addEventListener("click", e => {
      if (e.target.id === "trdToPick") { try { e.target.showPicker(); } catch { /* native tap opens it */ } return; }
      if (e.target.closest("[data-trd-calc]")) openProCalc(o.sel());
    });
    box.addEventListener("change", e => {
      if (e.target.id === "trdEvChk") {
        showEvents = e.target.checked;
        o.store.set("trdEvents", showEvents);
        o.onChange();
        return;
      }
      if (e.target.id === "trdRevMode") {
        revMode = e.target.value;
        const out = $("trdRevOut"); if (out) out.innerHTML = renderRevOut(o.sel());
        return;
      }
      if (e.target.id !== "trdToPick") return;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.target.value);
      if (!m) return;
      toText = `${m[3]}/${m[2]}/${m[1]}`;
      const inp = $("trdTo");
      if (inp) { inp.value = toText; inp.classList.remove("bad"); }
      const out = $("trdToOut"); if (out) out.innerHTML = renderToOut(o.sel());
    });
  }

  function reload() {
    active = !!o.store.get("trading", false);
    showEvents = !!o.store.get("trdEvents", false);
    syncBtn();
  }

  return { init, set, reload, on: () => active, showEvents: () => showEvents, tickLive, section, reasonText, shortReason };
})();

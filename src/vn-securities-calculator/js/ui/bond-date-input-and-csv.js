// Bond tab form renderer (dd/mm/yyyy text + calendar picker + trading-day preview + T+n settlement), field error sync, and locale-aware CSV export.
const BondForm = (() => {
  const WEEKDAYS = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
  const MIN_JD = LunarCal.jdFromDate(1, 1, LunarCal.MIN_YEAR);
  const MAX_JD = LunarCal.jdFromDate(31, 12, LunarCal.MAX_YEAR);

  function parseDate(raw) {
    const s = String(raw ?? "").trim();
    if (!s) return { empty: true, jd: NaN };
    const jd = DayCount.toJd(s);
    if (!Number.isInteger(jd) || jd < MIN_JD || jd > MAX_JD) return { empty: false, jd: NaN };
    return { empty: false, jd };
  }

  function dateStatus(jd) {
    if (!Number.isInteger(jd)) return null;
    const wd = WEEKDAYS[LunarCal.weekday(jd)];
    const td = TradingDays.isTradingDay(jd);
    const vn = DayCount.toVn(jd);
    if (!td) return { ok: true, warn: false, text: T("{wd}, {d}", { wd: T(wd), d: vn }), td: null };
    if (td.ok) {
      const key = td.estimated ? "{wd}, {d} · Ngày giao dịch (dự kiến*)" : "{wd}, {d} · Ngày giao dịch";
      return { ok: true, warn: false, text: T(key, { wd: T(wd), d: vn }), td };
    }
    const nextJd = TradingDays.adjust(jd, "following");
    const reason = td.label ? T(td.label) : T("Ngày nghỉ");
    return {
      ok: false, warn: true, td, nextJd,
      text: T("⚠ {wd}, {d} · Nghỉ ({reason}) — GD kế tiếp: {next}", {
        wd: T(wd), d: vn, reason, next: nextJd ? DayCount.toVn(nextJd) : "—",
      }),
    };
  }

  // Resolve settlement JD from either direct settlement date or tradeDate + T+n trading days.
  function resolveSettlement(vals) {
    const mode = vals.settleMode === "trade" ? "trade" : "direct";
    const warnings = [];
    if (mode === "direct") {
      const p = parseDate(vals.settlement);
      if (p.empty || !Number.isInteger(p.jd)) {
        return { jd: NaN, mode, badFields: ["settlement"], error: T("✖ Ngày thanh toán chưa đúng định dạng dd/mm/yyyy."), warnings };
      }
      const st = dateStatus(p.jd);
      if (st && st.warn) warnings.push(T("Ngày thanh toán {d} rơi vào ngày nghỉ ({reason}).", { d: DayCount.toVn(p.jd), reason: T(st.td.label || "Ngày nghỉ") }));
      return { jd: p.jd, mode, badFields: [], error: null, warnings, status: st };
    }
    const tp = parseDate(vals.tradeDate);
    if (tp.empty || !Number.isInteger(tp.jd)) {
      return { jd: NaN, mode, badFields: ["tradeDate"], error: T("✖ Ngày giao dịch chưa đúng định dạng dd/mm/yyyy."), warnings };
    }
    const n = Number(vals.tPlus);
    if (!Number.isInteger(n) || n < 0 || n > 10) {
      return { jd: NaN, mode, badFields: ["tPlus"], error: T("✖ Chu kỳ thanh toán T+n phải là số nguyên từ 0 đến 10."), warnings };
    }
    const tst = dateStatus(tp.jd);
    if (tst && tst.warn) warnings.push(T("Ngày giao dịch {d} rơi vào ngày nghỉ ({reason}).", { d: DayCount.toVn(tp.jd), reason: T(tst.td.label || "Ngày nghỉ") }));
    const settleJd = TradingDays.addTradingDays(tp.jd, n);
    if (!Number.isInteger(settleJd)) {
      return { jd: NaN, mode, badFields: ["tradeDate"], error: T("✖ Không tính được ngày thanh toán từ ngày giao dịch đã nhập."), warnings };
    }
    const sst = dateStatus(settleJd);
    if (sst && sst.warn) warnings.push(T("Ngày thanh toán {d} (T+{n}) rơi vào ngày nghỉ ({reason}).", { d: DayCount.toVn(settleJd), n, reason: T(sst.td.label || "Ngày nghỉ") }));
    return { jd: settleJd, tradeJd: tp.jd, tPlus: n, mode, badFields: [], error: null, warnings, status: sst };
  }

  function shownVal(f, x) {
    if (f.type === "list") return Array.isArray(x) ? x.map(Num.plain).join("  ") : String(x ?? "");
    if (f.type === "date" || f.type === "sel" || f.type === "text" || f.type === "lines" || typeof x !== "number") return String(x ?? "");
    return Num.fmt(f.type === "pct" ? x * 100 : x, 10);
  }

  function storedVal(f, text) {
    if (f.type === "list") { if (f.opt && !String(text).trim()) return ""; const a = PasteTable.series(text, "rate").values; return a.length && !a.some(Number.isNaN) ? a : text; }
    if (f.type === "date" || f.type === "sel" || f.type === "text" || f.type === "lines") return text;
    if (!String(text).trim()) return f.opt ? "" : text;
    const r = Num.read(text);
    return Number.isNaN(r.value) ? text : f.type === "pct" ? r.value / 100 : r.value;
  }

  function buildDateControl(f, id, vals, onSync) {
    const wrap = document.createElement("div"); wrap.className = "date-wrap";
    const el = document.createElement("input");
    el.id = id; el.type = "text"; el.inputMode = "numeric"; el.autocomplete = "off"; el.placeholder = "dd/mm/yyyy";
    el.value = shownVal(f, vals[f.k]);
    const pickLab = document.createElement("label"); pickLab.className = "pick-wrap"; pickLab.title = T("Chọn ngày trên lịch");
    const ico = document.createElement("span"); ico.setAttribute("aria-hidden", "true"); ico.textContent = "📅";
    const picker = document.createElement("input");
    picker.type = "date"; picker.setAttribute("aria-label", T("Chọn ngày trên lịch"));
    picker.min = `${LunarCal.MIN_YEAR}-01-01`; picker.max = `${LunarCal.MAX_YEAR}-12-31`;
    const syncPicker = () => { const p = parseDate(el.value); picker.value = Number.isInteger(p.jd) ? DayCount.toIso(p.jd) : ""; };
    picker.addEventListener("pointerdown", syncPicker);
    picker.addEventListener("click", () => { try { picker.showPicker(); } catch { /* native tap opens */ } });
    picker.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { syncPicker(); try { picker.showPicker(); } catch { /* unsupported */ } } });
    picker.addEventListener("change", () => {
      if (!picker.value) return;
      const jd = DayCount.toJd(picker.value);
      if (!Number.isInteger(jd)) return;
      el.value = DayCount.toVn(jd);
      vals[f.k] = el.value;
      onSync(true);
    });
    pickLab.append(ico, picker);
    wrap.append(el, pickLab);
    return { wrap, el };
  }

  function renderForm(box, spec, vals, onChange) {
    if (typeof BondBookUi !== "undefined") BondBookUi.maybeAutoFill(spec, vals);
    box.innerHTML = `<h2 class="calc-title"></h2><p class="calc-src"></p><div class="bond-book-slot"></div><div class="form"></div>`;
    box.querySelector(".calc-title").textContent = T(spec.title);
    box.querySelector(".calc-src").textContent = spec.source ? T("Nguồn: {s}", { s: T(spec.source) }) : "";
    const bookSlot = box.querySelector(".bond-book-slot");
    if (typeof BondBookUi !== "undefined") {
      bookSlot.append(BondBookUi.createBar(spec, vals, onChange, () => renderForm(box, spec, vals, onChange)));
    }
    const grid = box.querySelector(".form");
    const rows = [], settleBox = spec.hasSettlement ? document.createElement("div") : null;
    if (settleBox) settleBox.className = "settle-box";

    const updateVisibility = () => {
      for (const r of rows) {
        const hide = typeof r.f.showWhen === "function" && !r.f.showWhen(vals);
        r.nodes.forEach(n => n.classList.toggle("fld-row-hidden", hide));
      }
      if (settleBox) {
        const rs = resolveSettlement(vals);
        if (rs.mode !== "trade") { settleBox.classList.add("fld-row-hidden"); return; }
        settleBox.classList.remove("fld-row-hidden", "warn", "bad");
        if (rs.error) { settleBox.classList.add("bad"); settleBox.textContent = rs.error; }
        else {
          if (rs.warnings.length) settleBox.classList.add("warn");
          settleBox.textContent = T("→ Ngày thanh toán (T+{n}): {info}", { n: rs.tPlus, info: rs.status ? rs.status.text : DayCount.toVn(rs.jd) });
        }
      }
    };

    for (const f of spec.fields || []) {
      const id = "f_" + f.k, lab = document.createElement("label"), fld = document.createElement("div");
      lab.htmlFor = id; lab.textContent = T(f.label); fld.className = "fld";
      const echo = document.createElement("span"); echo.className = "echo"; echo.id = "e_" + f.k;
      let el;

      const syncField = () => {
        const x = vals[f.k];
        el.classList.remove("bad"); echo.className = "echo";
        if (f.type === "date") {
          const p = parseDate(x);
          if (p.empty) {
            if (f.opt) { echo.textContent = ""; return; }
            el.classList.add("bad"); echo.className = "echo bad"; echo.textContent = T("✖ Chưa nhập ngày (dd/mm/yyyy)"); return;
          }
          if (!Number.isInteger(p.jd)) {
            el.classList.add("bad"); echo.className = "echo bad"; echo.textContent = T("✖ Ngày không hợp lệ (dd/mm/yyyy)"); return;
          }
          const st = dateStatus(p.jd);
          echo.className = st && st.warn ? "echo warn" : "echo ok";
          echo.textContent = st ? st.text : DayCount.toVn(p.jd);
          return;
        }
        if (f.type === "sel" || f.type === "text" || f.type === "lines") { echo.textContent = ""; return; }
        const bad = f.type === "list" ? (!Array.isArray(x) && !(f.opt && x === "")) : (typeof x !== "number" && !(f.opt && x === ""));
        el.classList.toggle("bad", bad);
        if (bad) { echo.className = "echo bad"; echo.textContent = T("✖ Chưa đọc được số"); }
        else if (f.type === "list" && Array.isArray(x)) echo.textContent = T("đọc là {x}", { x: x.map(v => Num.fmt(v, 10)).join(" · ") });
        else if (f.type === "pct" && typeof x === "number") echo.textContent = T("đọc là {x}", { x: Num.pct(x, 6) });
        else if (typeof x === "number" && Num.fmt(x, 10) !== el.value.trim()) echo.textContent = T("đọc là {x}", { x: Num.fmt(x, 10) });
        else echo.textContent = "";
      };

      const fire = trigger => { syncField(); updateVisibility(); if (typeof BondBookUi !== "undefined") BondBookUi.refreshDiff(box); if (trigger) onChange(); };
      if (f.type === "date") {
        const ctrl = buildDateControl(f, id, vals, fire);
        el = ctrl.el;
        el.addEventListener("input", () => { vals[f.k] = el.value; fire(true); });
        fld.append(ctrl.wrap, echo);
      } else {
        if (f.type === "sel") {
          el = document.createElement("select");
          for (const [val, text] of f.options) el.add(new Option(T(text), val));
        } else if (f.type === "list" || f.type === "lines") {
          el = document.createElement("textarea"); el.rows = f.rows || 2;
          el.placeholder = T(f.placeholder || "Cách nhau bằng dấu cách hoặc xuống dòng");
        } else {
          el = document.createElement("input"); el.type = "text"; el.autocomplete = "off";
          el.inputMode = f.type === "text" ? "text" : "decimal";
          if (f.placeholder) el.placeholder = T(f.placeholder);
        }
        el.id = id; el.value = shownVal(f, vals[f.k]);
        el.addEventListener(f.type === "sel" ? "change" : "input", () => { vals[f.k] = storedVal(f, el.value); fire(true); });
        if (f.type === "pct" || f.unit) {
          const w = document.createElement("div"), u = document.createElement("span");
          w.className = "unit-wrap"; u.className = "unit"; u.textContent = f.type === "pct" ? "%" : T(f.unit);
          w.append(el, u); fld.append(w, echo);
        } else fld.append(el, echo);
      }

      const nodes = [lab, fld];
      grid.append(lab, fld);
      if (f.hint) { const h = document.createElement("div"); h.className = "hint"; h.textContent = T(f.hint); grid.append(h); nodes.push(h); }
      if (f.k === "tPlus" && settleBox) grid.append(settleBox);
      rows.push({ f, nodes });
      syncField();
    }
    updateVisibility();
  }

  function syncBadFields(spec, badFields, fieldErrors, summaryText) {
    const badSet = new Set(badFields || []);
    for (const f of spec.fields || []) {
      const el = $("f_" + f.k), echo = $("e_" + f.k);
      if (!el) continue;
      if (badSet.has(f.k)) {
        el.classList.add("bad");
        if (echo && fieldErrors && fieldErrors[f.k]) { echo.className = "echo bad"; echo.textContent = fieldErrors[f.k]; }
      } else if (el.dataset.crossBad === "1") {
        el.classList.remove("bad");
        if (echo) {
          if (f.type === "date") {
            const p = parseDate(el.value);
            const st = Number.isInteger(p.jd) ? dateStatus(p.jd) : null;
            echo.className = st && st.warn ? "echo warn" : st ? "echo ok" : "echo";
            echo.textContent = st ? st.text : "";
          } else { echo.className = "echo"; echo.textContent = ""; }
        }
      }
      el.dataset.crossBad = badSet.has(f.k) ? "1" : "";
    }
    const meta = $("inMeta");
    if (!meta) return;
    if (badSet.size > 0) { meta.className = "bad"; meta.textContent = T("✖ {n} lỗi cần sửa", { n: badSet.size }); }
    else if (summaryText) { meta.className = "good"; meta.textContent = summaryText; }
    else { meta.className = "muted"; meta.textContent = ""; }
  }

  function buildCsv(headers, rows) {
    const sep = I18n.lang === "vi" ? ";" : ",";
    const escCell = v => {
      if (typeof v === "number") return Number.isFinite(v) ? Num.plain(v).replace(/−/g, "-") : "";
      let s = v == null ? "" : String(v);
      if (/^[=+@]/.test(s) || /^-(?![\d.])/.test(s)) s = "'" + s;
      return s.includes(sep) || s.includes('"') || /[\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.map(escCell).join(sep), ...rows.map(r => r.map(escCell).join(sep))];
    return "\uFEFF" + lines.join("\r\n");
  }

  function downloadCsv(filename, headers, rows) {
    Dom.download(buildCsv(headers, rows), filename, "text/csv;charset=utf-8");
    SecApp.say("good", "✔ Đã tải tệp CSV: {name}", { name: filename });
  }

  function renderWarningsAndSource(box, res, spec) {
    if (res.warnings && res.warnings.length) {
      const w = document.createElement("div"); w.className = "bond-warn";
      w.innerHTML = `<strong></strong><ul></ul>`;
      w.firstChild.textContent = T("⚠ Lưu ý lịch giao dịch / điều khoản:");
      const ul = w.lastChild;
      for (const msg of res.warnings) { const li = document.createElement("li"); li.textContent = msg; ul.append(li); }
      box.append(w);
    }
    if (spec && spec.docRef) {
      const foot = document.createElement("div"); foot.className = "bond-src-foot";
      foot.textContent = T("Nguồn luật: {law} — xem {doc}", { law: T(spec.source || ""), doc: spec.docRef });
      box.append(foot);
    }
  }

  function sanitize(spec, raw) {
    const out = typeof spec.defaults === "function" ? spec.defaults({ profile: SecApp.profile() }) : Calc.defaults(spec);
    if (!raw || typeof raw !== "object") return out;
    for (const f of spec.fields || []) {
      const x = raw[f.k];
      const cap = f.type === "lines" || f.type === "list" ? 200000 : 120;
      if (f.type === "sel") { if (typeof x === "string" && f.options.some(o => o[0] === x)) out[f.k] = x; }
      else if (f.type === "date" || f.type === "text" || f.type === "lines") { if (typeof x === "string") out[f.k] = x.slice(0, cap); }
      else if (f.type === "list") {
        if (Array.isArray(x) && x.length <= 200 && x.every(n => typeof n === "number" && Number.isFinite(n))) out[f.k] = x;
        else if (typeof x === "string") out[f.k] = x.slice(0, cap);
      } else if (typeof x === "number" && Number.isFinite(x)) out[f.k] = x;
      else if (typeof x === "string") out[f.k] = x.slice(0, cap);
    }
    return out;
  }

  return { WEEKDAYS, parseDate, dateStatus, resolveSettlement, storedVal, renderForm, syncBadFields, buildCsv, downloadCsv, renderWarningsAndSource, sanitize };
})();

// Derivatives & CW tab form renderer: dd/mm/yyyy + calendar picker + TradingDays preview, broker profile defaults, price-series input, CSV export, and validation sync.
const DerivForm = (() => {
  const WEEKDAYS = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
  const { toJd, toVn, toIso, parseNumberSeries } = DerivFutures;

  function dateStatus(jd) {
    if (!Number.isInteger(jd)) return null;
    const wd = WEEKDAYS[LunarCal.weekday(jd)], td = TradingDays.isTradingDay(jd), vn = toVn(jd);
    if (!td) return { ok: true, warn: false, text: T("{wd}, {d}", { wd: T(wd), d: vn }), td: null };
    if (td.ok) {
      const key = td.estimated ? "{wd}, {d} · Ngày giao dịch (dự kiến*)" : "{wd}, {d} · Ngày giao dịch";
      return { ok: true, warn: false, text: T(key, { wd: T(wd), d: vn }), td };
    }
    const prevJd = TradingDays.adjust(jd, "preceding"), reason = td.label ? T(td.label) : T("Ngày nghỉ");
    return {
      ok: false, warn: true, td, prevJd,
      text: T("⚠ {wd}, {d} · Nghỉ ({reason}) — GD liền trước: {prev}", {
        wd: T(wd), d: vn, reason, prev: prevJd ? toVn(prevJd) : "—",
      }),
    };
  }

  function shownVal(f, x) {
    if (f.type === "date" || f.type === "sel" || f.type === "text" || f.type === "series" || typeof x !== "number") return String(x ?? "");
    return Num.fmt(f.type === "pct" ? x * 100 : x, 10);
  }

  function storedVal(f, text) {
    if (f.type === "date" || f.type === "sel" || f.type === "text" || f.type === "series") return text;
    if (!String(text).trim()) return f.opt ? "" : text;
    const r = Num.read(text);
    return Number.isNaN(r.value) ? text : f.type === "pct" ? r.value / 100 : r.value;
  }

  function buildDateControl(f, id, vals, onSync) {
    const wrap = document.createElement("div"); wrap.className = "dv-date-wrap";
    const el = document.createElement("input");
    el.id = id; el.type = "text"; el.inputMode = "numeric"; el.autocomplete = "off"; el.placeholder = "dd/mm/yyyy";
    el.value = shownVal(f, vals[f.k]);
    const pickLab = document.createElement("label"); pickLab.className = "dv-pick-wrap"; pickLab.title = T("Chọn ngày trên lịch");
    const ico = document.createElement("span"); ico.setAttribute("aria-hidden", "true"); ico.textContent = "📅";
    const picker = document.createElement("input");
    picker.type = "date"; picker.setAttribute("aria-label", T("Chọn ngày trên lịch"));
    picker.min = `${LunarCal.MIN_YEAR}-01-01`; picker.max = `${LunarCal.MAX_YEAR}-12-31`;
    const syncPicker = () => { const jd = toJd(el.value); picker.value = Number.isInteger(jd) ? toIso(jd) : ""; };
    picker.addEventListener("pointerdown", syncPicker);
    picker.addEventListener("click", () => { try { picker.showPicker(); } catch { /* native tap opens */ } });
    picker.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { syncPicker(); try { picker.showPicker(); } catch { /* unsupported */ } } });
    picker.addEventListener("change", () => {
      if (!picker.value) return;
      const jd = toJd(picker.value);
      if (!Number.isInteger(jd)) return;
      el.value = toVn(jd); vals[f.k] = el.value; onSync(true);
    });
    pickLab.append(ico, picker); wrap.append(el, pickLab);
    return { wrap, el };
  }

  function renderProfileBanner(box, spec, profile) {
    if (!spec.profileSummary || !profile) return;
    const bar = document.createElement("div"); bar.className = "dv-prof-bar";
    const txt = document.createElement("span"); txt.className = "dv-prof-txt";
    const shareNote = profile.shareIncludeCfg ? T("Kèm link chia sẻ") : T("Không kèm link chia sẻ");
    txt.textContent = T("⚙ Tham số CTCK (ví dụ): {s} · {n}", { s: spec.profileSummary(profile), n: shareNote });
    const btn = document.createElement("button"); btn.type = "button"; btn.textContent = T("Sửa / Đặt lại");
    btn.onclick = () => { const c = $("cfgBtn"); if (c) c.click(); };
    bar.append(txt, btn);
    box.append(bar);
  }

  function defaultFromField(f, vals, profile) {
    if (typeof f.dynamicDefault === "function") return f.dynamicDefault(vals, profile);
    if (f.profileKey && profile && Number.isFinite(profile[f.profileKey])) return profile[f.profileKey];
    return null;
  }

  function renderForm(box, spec, vals, onChange, ctx) {
    const profile = (ctx && ctx.profile) || SecApp.profile();
    box.innerHTML = `<h2 class="calc-title"></h2><p class="calc-src"></p>`;
    box.querySelector(".calc-title").textContent = T(spec.title);
    box.querySelector(".calc-src").textContent = spec.source ? T("Nguồn: {s}", { s: T(spec.source) }) : "";
    renderProfileBanner(box, spec, profile);
    const grid = document.createElement("div"); grid.className = "form";
    box.append(grid);
    const rows = [];

    const syncAll = () => {
      for (const r of rows) {
        const hide = typeof r.f.showWhen === "function" && !r.f.showWhen(vals);
        r.nodes.forEach(n => n.classList.toggle("dv-hidden", hide));
        if (r.syncField) r.syncField();
      }
    };

    for (const f of spec.fields || []) {
      const id = "f_" + f.k, lab = document.createElement("label"), fld = document.createElement("div");
      lab.htmlFor = id; lab.textContent = T(f.label); fld.className = "fld";
      const echo = document.createElement("span"); echo.className = "echo"; echo.id = "e_" + f.k;
      let el, unitEl = null;

      const syncField = () => {
        const x = vals[f.k];
        el.classList.remove("bad"); echo.className = "echo";
        if (unitEl && typeof f.dynamicUnit === "function") unitEl.textContent = T(f.dynamicUnit(vals));
        if (f.type === "date") {
          const s = String(x ?? "").trim();
          if (!s) {
            if (f.opt) { echo.textContent = ""; return; }
            el.classList.add("bad"); echo.className = "echo bad"; echo.textContent = T("✖ Chưa nhập ngày (dd/mm/yyyy)"); return;
          }
          const jd = toJd(s);
          if (!Number.isInteger(jd)) { el.classList.add("bad"); echo.className = "echo bad"; echo.textContent = T("✖ Ngày không hợp lệ (dd/mm/yyyy)"); return; }
          const st = dateStatus(jd);
          echo.className = st && st.warn ? "echo warn" : "echo ok";
          echo.textContent = st ? st.text : toVn(jd);
          return;
        }
        if (f.type === "series") {
          const s = String(x ?? "").trim();
          if (!s) {
            if (f.opt) { echo.textContent = ""; return; }
            el.classList.add("bad"); echo.className = "echo bad"; echo.textContent = T("✖ Chưa nhập chuỗi giá"); return;
          }
          if (f.table) { echo.textContent = ""; return; }
          const parsed = parseNumberSeries(s);
          if (parsed.error) { el.classList.add("bad"); echo.className = "echo bad"; echo.textContent = "✖ " + parsed.error; return; }
          echo.className = "echo ok"; echo.textContent = T("Đã đọc {n} giá trị", { n: parsed.values.length });
          return;
        }
        if (f.type === "sel" || f.type === "text") { echo.textContent = ""; return; }
        const dynDef = defaultFromField(f, vals, profile);
        if (dynDef != null) el.placeholder = Num.fmt(f.type === "pct" ? dynDef * 100 : dynDef, 4);
        if ((f.profileKey || typeof f.dynamicDefault === "function") && (x === "" || x == null) && dynDef != null) {
          echo.textContent = T("Mặc định: {v}", { v: f.type === "pct" ? Num.pct(dynDef, 2) : Num.fmt(dynDef, 2) });
          return;
        }
        const bad = typeof x !== "number" && !(f.opt && x === "");
        el.classList.toggle("bad", bad);
        if (bad) { echo.className = "echo bad"; echo.textContent = T("✖ Chưa đọc được số"); }
        else if (f.type === "pct" && typeof x === "number") echo.textContent = T("đọc là {x}", { x: Num.pct(x, 6) });
        else if (typeof x === "number" && Num.fmt(x, 10) !== el.value.trim()) echo.textContent = T("đọc là {x}", { x: Num.fmt(x, 10) });
        else echo.textContent = "";
      };

      const fire = trigger => { syncAll(); if (trigger) onChange(); };
      if (f.type === "date") {
        const ctrl = buildDateControl(f, id, vals, fire);
        el = ctrl.el; el.addEventListener("input", () => { vals[f.k] = el.value; fire(true); });
        fld.append(ctrl.wrap, echo);
      } else {
        if (f.type === "sel") {
          el = document.createElement("select");
          for (const [val, text] of f.options) el.add(new Option(T(text), val));
        } else if (f.type === "series") {
          el = document.createElement("textarea"); el.rows = f.rows || 2; el.className = "dv-series";
          if (f.placeholder) el.placeholder = T(f.placeholder);
        } else {
          el = document.createElement("input"); el.type = "text"; el.autocomplete = "off";
          el.inputMode = f.type === "text" ? "text" : "decimal";
          if (f.placeholder) el.placeholder = T(f.placeholder);
        }
        el.id = id; el.value = shownVal(f, vals[f.k]);
        el.addEventListener(f.type === "sel" ? "change" : "input", () => { vals[f.k] = storedVal(f, el.value); fire(true); });
        if (f.type === "pct" || f.unit || typeof f.dynamicUnit === "function") {
          const w = document.createElement("div"); unitEl = document.createElement("span");
          w.className = "unit-wrap"; unitEl.className = "unit";
          unitEl.textContent = f.type === "pct" ? "%" : T(typeof f.dynamicUnit === "function" ? f.dynamicUnit(vals) : f.unit);
          w.append(el, unitEl); fld.append(w, echo);
        } else fld.append(el, echo);
      }
      const nodes = [lab, fld];
      grid.append(lab, fld);
      if (f.link) {
        const tip = document.createElement("div"); tip.className = "dv-field-link";
        const sp = document.createElement("span"); sp.textContent = T(f.link.text) + " ";
        const btn = document.createElement("button"); btn.type = "button"; btn.className = "dv-link-btn";
        btn.textContent = T(f.link.label);
        btn.onclick = () => { if (typeof SecApp.openCalc === "function") SecApp.openCalc(f.link.calc); };
        tip.append(sp, btn); fld.append(tip);
      }
      if (f.hint) { const h = document.createElement("div"); h.className = "hint"; h.textContent = T(f.hint); grid.append(h); nodes.push(h); }
      rows.push({ f, nodes, syncField });
    }
    syncAll();
  }

  function syncBadFields(spec, badFields, fieldErrors, summaryText) {
    const badSet = new Set(badFields || []);
    const profile = SecApp.profile();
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
            const jd = toJd(el.value), st = Number.isInteger(jd) ? dateStatus(jd) : null;
            echo.className = st && st.warn ? "echo warn" : st ? "echo ok" : "echo";
            echo.textContent = st ? st.text : "";
          } else if (f.type === "series" && !f.table && el.value.trim()) {
            const parsed = parseNumberSeries(el.value);
            echo.className = parsed.error ? "echo bad" : "echo ok";
            echo.textContent = parsed.error ? "✖ " + parsed.error : T("Đã đọc {n} giá trị", { n: parsed.values.length });
          } else if ((f.profileKey || typeof f.dynamicDefault === "function") && !el.value.trim()) {
            const dv = f.profileKey && Number.isFinite(profile[f.profileKey]) ? profile[f.profileKey] : null;
            echo.className = "echo";
            echo.textContent = dv != null ? T("Mặc định: {v}", { v: f.type === "pct" ? Num.pct(dv, 2) : Num.fmt(dv, 2) }) : el.placeholder ? T("Mặc định: {v}", { v: el.placeholder + (f.type === "pct" ? "%" : "") }) : "";
          } else { echo.className = "echo"; echo.textContent = ""; }
        }
      }
      el.dataset.crossBad = badSet.has(f.k) ? "1" : "";
    }
    const meta = $("inMeta");
    if (!meta) return;
    if (badSet.size > 0) { meta.className = "bad"; meta.textContent = T("✖ {n} lỗi cần sửa", { n: badSet.size }); }
    else if (summaryText) {
      meta.className = summaryText.startsWith("✖") ? "bad" : summaryText.startsWith("⚠") ? "warn" : "good";
      meta.textContent = summaryText;
    } else { meta.className = "muted"; meta.textContent = ""; }
  }

  function buildCsv(headers, rows) {
    const sep = I18n.lang === "vi" ? ";" : ",";
    const esc = v => {
      if (typeof v === "number") return Number.isFinite(v) ? Num.plain(v).replace(/−/g, "-") : "";
      let s = v == null ? "" : String(v);
      if (/^[=+@]/.test(s) || /^-(?![\d.])/.test(s)) s = "'" + s;
      return s.includes(sep) || s.includes('"') || /[\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return "\uFEFF" + [headers.map(esc).join(sep), ...rows.map(r => r.map(esc).join(sep))].join("\r\n");
  }

  function downloadCsv(filename, headers, rows) {
    Dom.download(buildCsv(headers, rows), filename, "text/csv;charset=utf-8");
    SecApp.say("good", "✔ Đã tải tệp CSV: {name}", { name: filename });
  }

  function renderWarningsAndSource(box, res, spec) {
    if (res.warnings && res.warnings.length) {
      const w = document.createElement("div"); w.className = "dv-warn";
      w.innerHTML = `<strong></strong><ul></ul>`;
      w.firstChild.textContent = T("⚠ Lưu ý nghiệp vụ:");
      for (const msg of res.warnings) { const li = document.createElement("li"); li.textContent = msg; w.lastChild.append(li); }
      box.append(w);
    }
    if (spec && spec.docRef) {
      const foot = document.createElement("div"); foot.className = "dv-src-foot";
      foot.textContent = T("Nguồn luật: {law} — xem {doc}", { law: T(spec.source || ""), doc: spec.docRef });
      box.append(foot);
    }
  }

  const defaults = spec => Object.fromEntries((spec.fields || []).map(f => [f.k, f.type === "pct" && typeof f.def === "number" ? f.def / 100 : f.def]));

  function sanitize(spec, raw) {
    const out = typeof spec.defaults === "function" ? spec.defaults({ profile: SecApp.profile() }) : defaults(spec);
    if (!raw || typeof raw !== "object") return out;
    for (const f of spec.fields || []) {
      const x = raw[f.k], cap = f.type === "series" ? 200000 : 120;
      if (f.type === "sel") { if (typeof x === "string" && f.options.some(o => o[0] === x)) out[f.k] = x; }
      else if (f.type === "date" || f.type === "text" || f.type === "series") { if (typeof x === "string") out[f.k] = x.slice(0, cap); }
      else if (typeof x === "number" && Number.isFinite(x)) out[f.k] = x;
      else if (typeof x === "string") out[f.k] = x.slice(0, cap);
    }
    return out;
  }

  const resolveOptProfile = (raw, profile, key, fallback) => (raw === "" || raw == null ? (profile && Number.isFinite(profile[key]) ? profile[key] : fallback) : raw);
  const failRes = (badField, msg) => ({ results: [], steps: [], formula: [], errors: ["✖ " + msg], warnings: [], badFields: badField ? [badField] : [], fieldErrors: badField ? { [badField]: "✖ " + msg } : {} });

  return { defaults, renderForm, syncBadFields, buildCsv, downloadCsv, renderWarningsAndSource, sanitize, resolveOptProfile, failRes };
})();

// Pure helpers for practice mode (vary/grade + mistake diagnosis), order-book paste & random generator, chip sub-groups, conditional field visibility and dynamic labels.
const ExamHelper = (() => {
  const TYPES = new Set(["LO", "ATO", "ATC", "MP", "MTL", "MOK", "MAK"]);

  function decimalsOf(n) {
    const s = String(n), i = s.indexOf(".");
    return i < 0 ? 0 : Math.min(4, s.length - i - 1);
  }

  function varyNumber(base, rng) {
    if (typeof base !== "number" || !Number.isFinite(base) || base === 0) return base;
    const raw = base * (0.8 + rng() * 0.4);
    if (Number.isInteger(base)) {
      const step = Math.abs(base) >= 10000 && base % 1000 === 0 ? 1000 : Math.abs(base) >= 1000 && base % 100 === 0 ? 100 : 1;
      const r = Math.round(raw / step) * step;
      return r === 0 ? (base > 0 ? step : -step) : r;
    }
    return Number(raw.toFixed(Math.max(1, decimalsOf(base))));
  }

  // Generate a fresh valid input set (±20% on numeric fields) that passes Calc.run without errors, preserving selected variants from base.
  function generatePractice(spec, rng = Math.random, base = null) {
    const defs = Calc.defaults(spec);
    const keep = base && typeof base === "object" ? base : defs;
    const sels = Object.fromEntries(spec.fields.filter(f => f.type === "sel" && f.k in keep).map(f => [f.k, keep[f.k]]));
    for (let attempt = 0; attempt < 10; attempt++) {
      const vals = { ...defs, ...sels };
      for (const f of spec.fields) {
        if (f.type === "sel" || f.type === "date" || !fieldVisible(spec, f, vals)) continue;
        if (f.type === "list") {
          const arr = Array.isArray(f.def) ? f.def : Num.list(f.def);
          if (arr.length) vals[f.k] = arr.map(x => varyNumber(x, rng));
          continue;
        }
        if (typeof f.def !== "number" || !Number.isFinite(f.def)) continue;
        if (f.k === "m" || f.k === "basis" || f.k === "b") continue;
        const v = varyNumber(f.def, rng);
        vals[f.k] = f.type === "pct" ? v / 100 : v;
      }
      const res = Calc.run(spec, vals);
      if (!res.errors.length && res.results && res.results.length) return { vals, res, varied: true };
    }
    const fallback = base && typeof base === "object" ? { ...defs, ...base } : defs;
    return { vals: fallback, res: Calc.run(spec, fallback), varied: false };
  }

  function numericResults(res) {
    return (res && res.results || []).map((r, idx) => ({ r, idx })).filter(x => x.r && x.r.text == null && Number.isFinite(x.r.v));
  }

  function primaryNumericResult(res) {
    const first = numericResults(res)[0];
    return first ? first.r : null;
  }

  // Unit key shown next to the answer box; askUnit is set when the result card itself prints no unit.
  const answerUnit = target => !target || target.pct ? "" : target.askUnit || target.unit || "";

  // Detect classic exam mistakes (percent/decimal 100x, opposite sign, forgot (1+g), forgot compounding m, early rounding).
  function diagnoseMistake(got, expected, target, tol, spec, vals) {
    const near = (a, b) => Number.isFinite(b) && Math.abs(a - b) <= Math.max(tol * 2, Math.abs(b) * 0.015, Math.min(0.02, Math.abs(b) * 0.05));
    const unit = answerUnit(target);
    if (target.exact && unit === "nghìn đồng" && Math.abs(got / 1000 - expected) <= tol) return T("Gợi ý lỗi: giá khớp tính theo nghìn đồng — bạn đang nhập theo đồng.");
    if (target.exact && unit === "đồng" && Math.abs(got * 1000 - expected) <= tol) return T("Gợi ý lỗi: giá khớp tính theo đồng — bạn đang nhập theo nghìn đồng.");
    if (Math.abs(expected) > 1e-6 && near(got, -expected)) {
      return T("Gợi ý lỗi: bạn bị ngược dấu (+ / −) so với đáp án.");
    }
    if (!target.pct && Math.abs(expected) > 1e-6 && (near(got * 100, expected) || near(got / 100, expected))) {
      return T("Gợi ý lỗi: lệch đúng hệ số 100 — kiểm tra đơn vị % hoặc nghìn đồng / đồng.");
    }
    if (target.pct && Math.abs(expected) > 1e-6 && (near(got * 100, expected) || near(got / 100, expected))) {
      return T("Gợi ý lỗi: lệch hệ số 100 — kiểm tra lại cách đổi giữa % và số thập phân.");
    }
    if (spec && vals && (spec.id === "eq-gordon" || spec.id === "eq-fcfe-value") && (vals.basis === "d0" || vals.basis === "cf0") && Number.isFinite(vals.g)) {
      if (near(got, expected / (1 + vals.g))) {
        return T("Gợi ý lỗi: đề cho năm vừa qua (D0 / CF0) — có vẻ bạn quên nhân thêm (1 + g) để ra D1 / CF1.");
      }
    }
    if (spec && vals && vals.m && Number(vals.m) > 1 && Number.isFinite(expected)) {
      const m = Number(vals.m);
      if (near(got, expected / m) || near(got, expected * m)) {
        return T("Gợi ý lỗi: kiểm tra lại bước quy đổi theo số kỳ trả lãi/ghép lãi m = {m} lần/năm.", { m });
      }
      try {
        const alt = Calc.run(spec, { ...vals, m: "1" });
        const altR = alt.results && alt.results[0];
        if (altR && altR.text == null) {
          const altExp = altR.pct ? altR.v * 100 : altR.v;
          if (near(got, altExp)) return T("Gợi ý lỗi: có vẻ bạn tính theo kỳ năm (m = 1) thay vì chia theo m = {m} kỳ/năm.", { m });
        }
      } catch { /* ignore */ }
    }
    if (Math.abs(expected) > 1e-6 && Math.abs(got - expected) <= Math.abs(expected) * 0.025) {
      if (target.exact) return T("Giá và khối lượng khớp phải đúng tuyệt đối — kiểm tra lại bước giá và thứ tự ưu tiên.");
      return T("Khá sát đáp án (lệch < 2,5%) — kiểm tra xem bạn có làm tròn quá sớm ở bước trung gian không.");
    }
    return "";
  }

  // Grade user's typed answer against result[targetIdx] (defaults to first numeric result).
  function gradeAnswer(rawText, res, targetIdx = null, spec = null, vals = null) {
    const nums = numericResults(res);
    const chosen = targetIdx != null ? nums.find(x => x.idx === targetIdx) : nums[0];
    const target = chosen ? chosen.r : null;
    if (!target) return { ok: false, reason: "no-target" };
    const parsed = Num.read(rawText);
    if (Number.isNaN(parsed.value)) return { ok: false, reason: "invalid" };
    const d = typeof target.d === "number" ? target.d : 2;
    const expected = target.pct ? target.v * 100 : target.v;
    const got = target.pct && !parsed.pct && Math.abs(parsed.value) <= 1 && Math.abs(expected) > 1 && Math.abs(parsed.value * 100 - expected) < Math.abs(parsed.value - expected)
      ? parsed.value * 100 : parsed.value;
    // Discrete match results must be exact; the 0.01 rounding floor is capped at 2% for tiny metrics.
    const tol = target.exact ? 1e-6 : Math.max(0.5 * 10 ** -Math.min(d, 4), Math.abs(expected) * 0.005, Math.min(0.01, Math.abs(expected) * 0.02));
    const diff = Math.abs(got - expected);
    const ok = diff <= tol;
    const hint = ok ? "" : diagnoseMistake(got, expected, target, tol, spec, vals);
    return { ok, diff, expected, got, target, pct: !!target.pct, d, hint };
  }

  // Generate a valid random order book (ATO/ATC or continuous) obeying PriceRule ticks, limits, and lot-100.
  function generateOrderBook(mode = "call", exch = "HOSE", rng = Math.random, rule = "old") {
    const pick = arr => arr[Math.floor(rng() * arr.length)];
    const effRule = rule === "krx" && exch !== "UPCOM" ? "krx" : "old";
    const refPool = exch === "HOSE" ? [15, 22.5, 28, 33, 42, 54, 68] : [18, 25, 32, 40];
    const ref = pick(refPool), unit = 1000;
    const lim = PriceRule.limits(ref * unit, exch);
    const tick = PriceRule.tick(ref * unit, exch);
    const levels = [];
    for (let p = lim.floor; p <= lim.ceil + 1e-6; p += tick) levels.push(Math.round(p) / unit);
    const mid = Math.floor(levels.length / 2);
    const slice = levels.slice(Math.max(0, mid - 4), Math.min(levels.length, mid + 5));
    const lot = () => (1 + Math.floor(rng() * 6)) * 500;
    const rows = [];
    if (mode === "call") {
      if (effRule === "krx" && rng() < 0.35 && slice.length >= 5) {
        const mkt = exch === "HOSE" ? (rng() < 0.6 ? "ATO" : "ATC") : "ATC";
        const useCeil = rng() < 0.5;
        rows.push({ t: "09:01", name: "M1", side: "B", type: "LO", price: useCeil ? lim.ceil / unit : slice[slice.length - 1], qty: lot() });
        if (exch === "HOSE" || exch === "HNX") rows.push({ t: "09:02", name: "M2", side: "B", type: mkt, price: "", qty: lot() });
        rows.push({ t: "09:03", name: "M3", side: "B", type: "LO", price: slice[0], qty: lot() });
        rows.push({ t: "09:04", name: "B1", side: "S", type: "LO", price: useCeil ? ref : slice[slice.length - 2], qty: lot() });
        rows.push({ t: "09:05", name: "B2", side: "S", type: "LO", price: slice[1], qty: lot() });
        if (exch === "HOSE" || exch === "HNX") rows.push({ t: "09:06", name: "B3", side: "S", type: mkt, price: "", qty: lot() });
        return { mode: "call", exch, rule: effRule, unit, ref, last: "", minImb: false, rows };
      }
      if (exch === "HOSE" || exch === "HNX") {
        const mkt = exch === "HOSE" ? (rng() < 0.6 ? "ATO" : "ATC") : "ATC";
        rows.push({ t: "09:01", name: "M1", side: "B", type: mkt, price: "", qty: lot() });
        rows.push({ t: "09:02", name: "B1", side: "S", type: mkt, price: "", qty: lot() });
      }
      for (let i = 0; i < 4; i++) {
        const bp = slice[Math.min(slice.length - 1, Math.max(0, Math.floor(slice.length / 2) + (i - 1)))];
        const sp = slice[Math.min(slice.length - 1, Math.max(0, Math.floor(slice.length / 2) + (1 - i)))];
        rows.push({ t: `09:0${i + 3}`, name: `M${i + 2}`, side: "B", type: "LO", price: bp, qty: lot() });
        rows.push({ t: `09:0${i + 3}`, name: `B${i + 2}`, side: "S", type: "LO", price: sp, qty: lot() });
      }
      return { mode: "call", exch, rule: effRule, unit, ref, last: ref, minImb: false, rows };
    }
    // Continuous book: seed resting bids/asks then incoming crossing LO & market order.
    const low = slice[Math.max(0, Math.floor(slice.length / 2) - 2)];
    const midP = slice[Math.floor(slice.length / 2)];
    const hi = slice[Math.min(slice.length - 1, Math.floor(slice.length / 2) + 2)];
    const hi2 = slice[Math.min(slice.length - 1, Math.floor(slice.length / 2) + 3)];
    rows.push({ t: "09:31", name: "A", side: "B", type: "LO", price: low, qty: lot() });
    rows.push({ t: "09:32", name: "B", side: "B", type: "LO", price: midP, qty: lot() });
    rows.push({ t: "09:33", name: "C", side: "S", type: "LO", price: hi, qty: lot() });
    rows.push({ t: "09:34", name: "D", side: "S", type: "LO", price: hi2, qty: lot() });
    const crossSide = rng() < 0.5 ? "B" : "S";
    const mktType = exch === "HOSE" ? (effRule === "krx" ? "MTL" : "MP") : pick(["MTL", "MAK", "MOK"]);
    rows.push({ t: "09:35", name: "E", side: crossSide, type: "LO", price: crossSide === "B" ? hi : midP, qty: lot() });
    rows.push({ t: "09:36", name: "F", side: crossSide === "B" ? "S" : "B", type: mktType, price: "", qty: lot() + 1500 });
    return { mode: "cont", exch, rule: effRule, unit, ref, last: "", minImb: false, rows };
  }

  // Parse pasted order-book text (tab/CSV/space lines: [time] [name] side [type] [price] qty).
  function parseOrderBookText(text) {
    const rows = [], skipped = [];
    const lines = String(text || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const isTime = s => /^\d{1,2}\s*[h:.]\s*\d{1,2}$/i.test(s);
    const viMB = /(^|[\s,\t])(m|mua)([\s,\t]|$)/i.test(text) && !/(^|[\s,\t])(s|sell)([\s,\t]|$)/i.test(text);
    const sideOf = s => {
      const k = String(s).trim().normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/[.,;:()]+$/g, "");
      if (["M", "MUA", "BUY"].includes(k)) return "B";
      if (["BAN", "S", "SELL"].includes(k)) return "S";
      if (k === "B") return viMB ? "S" : "B";
      return null;
    };

    lines.forEach((line, idx) => {
      if (idx === 0 && /giờ|gio|time|bên|ben|side|khối lượng|qty/i.test(line) && !/\d{2,}/.test(line)) return;
      const parts = line.includes("\t") ? line.split("\t").map(s => s.trim()).filter(Boolean)
        : line.includes(",") && !/^\d+,\d+$/.test(line) && line.split(",").length >= 3 ? line.split(",").map(s => s.trim()).filter(Boolean)
        : line.split(/\s+/).filter(Boolean);
      let t = "", name = "", side = null, type = "LO";
      const nums = [], rest = [];
      for (const p of parts) {
        if (!t && isTime(p)) { t = p; continue; }
        const up = p.toUpperCase();
        if (TYPES.has(up)) { type = up; continue; }
        if (!side) {
          const sd = sideOf(p);
          if (sd) { side = sd; continue; }
        }
        const n = Num.read(p).value;
        if (!Number.isNaN(n)) nums.push(n);
        else rest.push(p);
      }
      if (!side) { skipped.push(line); return; }
      name = rest.join(" ").slice(0, 30);
      let price = "", qty = "";
      if (type !== "LO") {
        qty = nums.length ? nums[nums.length - 1] : "";
      } else if (nums.length >= 2) {
        price = nums[0]; qty = nums[1];
      } else { skipped.push(line); return; }
      if (!(typeof qty === "number" && qty > 0)) { skipped.push(line); return; }
      rows.push({ t, name, side, type, price, qty });
    });
    return { rows, skipped };
  }

  // Sub-groups for dense tabs (margin, bond, equity, risk) so 20–38 chips stay scannable.
  const GROUPS = {
    margin: [
      ["margin-stock", "Ký quỹ cổ phiếu", id => id.startsWith("mg-")],
      ["futures", "HĐTL & Ký quỹ PS", id => /^(dv-futures|ps-mtm|ps-margin|ps-default|ps-open|ps-forward|ps-futures|hedge-)/.test(id)],
      ["options", "Quyền chọn & CW", id => /^(dv-option|dv-cw|ps-binomial|ps-bsm|ps-option)/.test(id)],
      ["otc", "OTC (FRA · Swap · Repo)", () => true],
    ],
    bond: [
      ["price-yield", "Định giá & Lợi suất", id => /^bond-(price|ytm|ytc|current|zero|quote|floating|convertible|accrued)/.test(id)],
      ["duration", "Duration · Độ lồi · Phòng vệ", () => true],
    ],
    equity: [
      ["ddm", "Chiết khấu cổ tức (DDM)", id => /^eq-(gordon|two-stage|dividend|delayed|preferred|implied|sustainable|justified)/.test(id)],
      ["multiples", "Hệ số & Dòng tiền (P/E · FCFE)", id => /^eq-(ps|multiples|pvgo|fcfe|wacc|residual|net-asset|hpr)/.test(id)],
      ["per-share", "Chỉ tiêu CP & Beta", () => true],
    ],
    risk: [
      ["tvm", "Giá trị tiền tệ (TVM · NPV · IRR)", id => id.startsWith("tvm-")],
      ["ret-risk", "Lợi suất & Rủi ro", id => /^(ret-|risk-(scenarios|sample|two-asset|beta|time|normal|var|portfolio))/.test(id)],
      ["capm-pt", "CAPM · CML · Mô hình chỉ số", id => /^(capm|risk-(cml|index|apt|utility)|prospect)/.test(id)],
      ["perf-alloc", "Hiệu suất & Phân bổ quỹ", () => true],
    ],
  };

  function subGroups(tab, specs) {
    const defs = GROUPS[tab];
    if (!defs || specs.length <= 10) return null;
    const buckets = defs.map(([id, label]) => ({ id, label, specs: [] }));
    for (const s of specs) {
      const idx = defs.findIndex(([, , fn]) => fn(s.id));
      buckets[idx < 0 ? buckets.length - 1 : idx].specs.push(s);
    }
    const nonEmpty = buckets.filter(b => b.specs.length);
    return nonEmpty.length > 1 ? nonEmpty : null;
  }

  // Centralized conditional field visibility (keeps spec files untouched and exam-calculator-engine lean).
  const SHOW_RULES = {
    "bond-zero": { p: v => v.mode === "y", y: v => v.mode === "p" },
    "bond-price-change": { y: v => v.kind === "mac", m: v => v.kind === "mac" },
    "dv-repo": { a2: v => v.find === "rate", r: v => v.find !== "rate", hc: v => v.find === "leg1" },
    "eq-fcfe-value": { debt: v => v.kind === "fcff" },
    "law-ctck-capital-staff": { bl: v => v.mkt === "base", cur: v => v.mkt === "base" },
    "ps-option-strategy": {
      s0: v => v.kind === "covered" || v.kind === "protective",
      k2: v => v.kind === "bull" || v.kind === "bear" || v.kind === "strangle",
      p2: v => v.kind !== "covered" && v.kind !== "protective",
    },
    "adv-eoq-baumol-miller": {
      d: v => v.model !== "miller", s: v => v.model !== "miller",
      h: v => v.model === "eoq", i: v => v.model !== "eoq",
      lo: v => v.model === "miller", sp: v => v.model === "miller", var: v => v.model === "miller",
    },
    "adv-ma-total-assets": { own: v => v.mode === "prop", cost: v => v.pay === "cash" },
    "law-underwriting-limit": {
      eq: v => v.rule === "now", ca: v => v.rule === "now", cl: v => v.rule === "now",
      eqo: v => v.rule === "old",
    },
    "fsa-prat-growth": {
      P: v => v.find !== "P", R: v => v.find !== "R", A: v => v.find !== "A", T: v => v.find !== "T", g: v => v.find !== "g",
    },
    "adv-commitment-outcome": { floor: v => v.kind === "minmax" || v.kind === "minmax-cancel" },
    "adv-syndicate-spread": { mgmt: v => v.role === "lead" },
  };

  // Dynamic field labels that adapt to select mode (returns VI key for T()).
  const DYNAMIC_LABELS = {
    "tvm-annuity": { amt: v => v.find === "pmt" ? "Khoản vay / giá trị hiện tại PV" : "Dòng tiền đều mỗi kỳ CF" },
    "capm": { mv: v => v.mk === "mrp" ? "Phần bù rủi ro thị trường (Rm − Rf)" : "Lợi suất thị trường Rm" },
    "eq-gordon-capm": { mv: v => v.mk === "mrp" ? "Phần bù rủi ro thị trường (Rm − Rf)" : "Lợi suất thị trường Rm" },
    "eq-gordon": { d: v => v.basis === "d0" ? "Cổ tức năm vừa qua D0" : "Cổ tức năm tới D1" },
    "eq-fcfe-value": {
      cf: v => v.basis === "cf0" ? "Dòng tiền năm vừa qua CF0 (tỷ đồng)" : "Dòng tiền năm tới CF1 (tỷ đồng)",
      k: v => v.kind === "fcff" ? "Chi phí vốn bình quân WACC" : "Chi phí vốn CSH kE",
    },
    "px-settle-dates": { d: v => v.mode === "trade" ? "Ngày giao dịch (T)" : "Ngày đăng ký cuối cùng (ĐKCC)" },
    "fsa-leverage-identity": { x: v => v.basis === "da" ? "Hệ số Nợ / Tổng tài sản (D/A)" : v.basis === "de" ? "Hệ số Nợ / VCSH (D/E)" : "Đòn bẩy Tổng tài sản / VCSH (EM)" },
    "tvm-prepaid-rate": { r: v => v.mode === "pre" ? "Lãi suất trả trước / kỳ" : "Lãi suất trả sau / kỳ" },
    "dv-repo": { a1: v => v.find === "leg1" ? "Giá trị trái phiếu thế chấp" : "Giá trị giao dịch lần 1 (V1)" },
  };

  function fieldVisible(spec, field, vals) {
    if (typeof field.showWhen === "function") return !!field.showWhen(vals);
    const rules = spec && SHOW_RULES[spec.id];
    const fn = rules && rules[field.k];
    return fn ? !!fn(vals) : true;
  }

  function fieldLabel(spec, field, vals) {
    const map = spec && DYNAMIC_LABELS[spec.id];
    const fn = map && map[field.k];
    return fn ? fn(vals) : field.label;
  }

  return { generatePractice, numericResults, primaryNumericResult, answerUnit, gradeAnswer, generateOrderBook, parseOrderBookText, subGroups, fieldVisible, fieldLabel };
})();

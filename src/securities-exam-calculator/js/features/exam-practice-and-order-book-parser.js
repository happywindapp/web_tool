// Pure helpers for practice mode (vary/grade), order-book text paste, chip sub-groups, and conditional field visibility.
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

  // Generate a fresh valid input set (±20% on numeric fields) that passes Calc.run without errors.
  function generatePractice(spec, rng = Math.random) {
    const defs = Calc.defaults(spec);
    for (let attempt = 0; attempt < 10; attempt++) {
      const vals = { ...defs };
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
    return { vals: defs, res: Calc.run(spec, defs), varied: false };
  }

  function primaryNumericResult(res) {
    return (res && res.results || []).find(r => r && r.text == null && Number.isFinite(r.v)) || null;
  }

  // Grade user's typed answer against the primary numeric result.
  function gradeAnswer(rawText, res) {
    const target = primaryNumericResult(res);
    if (!target) return { ok: false, reason: "no-target" };
    const parsed = Num.read(rawText);
    if (Number.isNaN(parsed.value)) return { ok: false, reason: "invalid" };
    const d = typeof target.d === "number" ? target.d : 2;
    const expected = target.pct ? target.v * 100 : target.v;
    const got = target.pct && !parsed.pct && Math.abs(parsed.value) <= 1 && Math.abs(expected) > 1 && Math.abs(parsed.value * 100 - expected) < Math.abs(parsed.value - expected)
      ? parsed.value * 100 : parsed.value;
    const tol = Math.max(0.5 * 10 ** -Math.min(d, 4), Math.abs(expected) * 0.005, 0.01);
    const diff = Math.abs(got - expected);
    return { ok: diff <= tol, diff, expected, got, target, pct: !!target.pct, d };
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

  function fieldVisible(spec, field, vals) {
    if (typeof field.showWhen === "function") return !!field.showWhen(vals);
    const rules = spec && SHOW_RULES[spec.id];
    const fn = rules && rules[field.k];
    return fn ? !!fn(vals) : true;
  }

  return { generatePractice, primaryNumericResult, gradeAnswer, parseOrderBookText, subGroups, fieldVisible };
})();

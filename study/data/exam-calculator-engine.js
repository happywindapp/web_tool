// File sinh tự động bởi scripts/build-study-calculator-engine.js — đừng sửa tay, chạy lại script khi sửa spec calculator.
(function () {
const I18n = {
  lang: "vi",
  t: (vi, params) => params ? String(vi).replace(/\{(\w+)\}/g, (m, k) => Object.hasOwn(params, k) ? String(params[k]) : m) : String(vi),
  num: n => new Intl.NumberFormat("vi").format(n),
  add() {}, has: () => false, onChange() {}, set() {}, init() {}
};
const T = I18n.t;
// --- js/core/calculator-registry-and-steps.js ---
// Registry of exercise calculators: spec = { id, tab, title, kw, fields, solve(v, S), expect:[value, tol], src }; run() parses inputs and collects steps.
const Calc = (() => {
  const TABS = [
    ["match", "Khớp lệnh"], ["price", "Giá & quyền"], ["margin", "Ký quỹ & phái sinh"], ["bond", "Trái phiếu"],
    ["equity", "Định giá cổ phiếu"], ["risk", "Lợi suất & rủi ro"], ["tech", "Kỹ thuật & vĩ mô"], ["issue", "Phát hành & quỹ"], ["fsa", "Phân tích BCTC"], ["advise", "Tư vấn TC & BLPH"], ["law", "Luật CK"],
  ];
  // Subject filter: code = study/<code>.html; spec.src is one code or an array of codes.
  const SUBJECTS = [
    ["CBTTCK", "Cơ bản về chứng khoán và TTCK"], ["PL-CK-TTCK", "Pháp luật về chứng khoán và TTCK"],
    ["MG-DT-CK", "Môi giới và Tư vấn đầu tư CK"], ["PT-DT-CK", "Phân tích và đầu tư chứng khoán"],
    ["QLQ", "Quản lý quỹ và tài sản"], ["PS", "Chứng khoán phái sinh và thị trường chứng khoán phái sinh"],
    ["PT-BC-TC-DN", "Phân tích Báo Cáo Tài Chính Doanh Nghiệp"], ["TVTC-BLPHCK", "Tư vấn Tài Chính và Bảo Lãnh Phát Hành Chứng Khoán"],
    ["CCHN-MGCK", "Chứng chỉ hành nghề Môi giới chứng khoán"], ["CCHN-QLQ", "Chứng chỉ hành nghề Quản lý quỹ"],
    ["CCHN-PTTC", "Thi sát hạch chứng chỉ hành nghề Phân tích tài chính"],
  ];
  // Tab without specs (order-book editor) declares its subjects here.
  const TAB_SRC = { match: ["CBTTCK", "MG-DT-CK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"] };
  const all = [], byId = new Map();
  const add = (...specs) => specs.forEach(s => { all.push(s); byId.set(s.id, s); });
  const get = id => byId.get(id);
  const srcOf = s => [].concat(s.src);
  const inSubject = (s, subj) => !subj || subj === "all" || srcOf(s).includes(subj);
  const inTab = (tab, subj) => all.filter(s => s.tab === tab && inSubject(s, subj));
  const tabHas = (tab, subj) => tab in TAB_SRC ? inSubject({ src: TAB_SRC[tab] }, subj) : inTab(tab, subj).length > 0;
  const count = subj => all.filter(s => inSubject(s, subj)).length + Object.keys(TAB_SRC).filter(t => tabHas(t, subj)).length;
  const resolveSubject = raw => {
    const code = String(raw || "").trim();
    if (!code) return null;
    if (code.toLowerCase() === "all") return "all";
    const found = SUBJECTS.find(([c]) => c.toLowerCase() === code.toLowerCase());
    return found && count(found[0]) ? found[0] : null;
  };

  class InputError extends Error {}

  // Step builder handed to solve(): S.step("… {x} …", { x }) + number/percent formatters; S.fail() reports bad input.
  function steps() {
    const out = [], formula = [];
    return {
      out, formula,
      step: (vi, params) => { out.push(T(vi, params)); formula.push(false); },
      raw: s => { out.push(s); formula.push(true); },
      f: (n, d = 4) => Num.fmt(n, d),
      p: (x, d = 2) => Num.pct(x, d),
      fail: (vi, params) => { throw new InputError(T(vi, params)); },
    };
  }

  // fieldValue: number (num/pct as fraction) | string (sel) | number[] (list) ; vals = { k: stored value }.
  function parseField(f, raw) {
    if (f.type === "sel") return raw ?? f.def;
    if (f.type === "list") return Array.isArray(raw) ? raw : Num.list(raw);
    if (f.type === "date") return Num.day(raw);
    if (typeof raw === "number") return raw;
    const r = Num.read(raw);
    return f.type === "pct" ? r.value / 100 : r.value;
  }

  function run(spec, vals) {
    const v = {}, S = steps(), errors = [];
    for (const f of spec.fields) {
      const x = f.k in vals ? vals[f.k] : f.type === "pct" ? f.def / 100 : f.def;
      v[f.k] = parseField(f, x);
      const bad = f.type === "list" ? !v[f.k].length || v[f.k].some(Number.isNaN) : f.type === "sel" ? !f.options.some(o => o[0] === v[f.k]) : Number.isNaN(v[f.k]);
      const typed = typeof x === "string" ? x.trim() !== "" : Array.isArray(x) ? x.length > 0 : x != null;
      if (bad && (!f.opt || typed)) errors.push(T("Ô \"{f}\" chưa phải số hợp lệ.", { f: T(f.label) }));
    }
    if (errors.length) return { errors, steps: [] };
    try {
      const results = spec.solve(v, S) || [];
      const nf = results.some(r => r.text == null && !Number.isFinite(r.v));
      return { results, steps: S.out, formula: S.formula, errors: nf ? [T("Có kết quả không xác định (chia cho 0 hoặc dữ liệu không đủ) — kiểm tra lại số liệu.")] : [] };
    } catch (e) {
      if (e instanceof InputError) return { errors: [e.message], steps: S.out, formula: S.formula };
      if (e instanceof RangeError) return { errors: [T("Số năm × số lần trả lãi / năm phải là số nguyên kỳ.")], steps: S.out, formula: S.formula };
      throw e;
    }
  }

  // Default values as stored numbers (pct as fraction) — the form keeps numbers so VI/EN switching never re-reads text.
  const defaults = spec => Object.fromEntries(spec.fields.map(f => [f.k, f.type === "pct" ? f.def / 100 : f.def]));

  return { TABS, SUBJECTS, TAB_SRC, add, get, all, srcOf, inSubject, inTab, tabHas, count, resolveSubject, run, defaults, InputError };
})();

// Result row: R("Giá", 106733.2, 0, "đ") · RP("YTM", 0.1012) for percents · RT("Kết luận", "text") for verdicts.
const R = (label, v, d = 2, unit = "") => ({ label, v, d, unit });
const RP = (label, v, d = 2) => ({ label, v, d, pct: true });
const RT = (label, text) => ({ label, text });
;
// --- js/core/number-input-parse-and-format.js ---
// Number parsing for VI ("10,3" · "1.000") and EN ("10.3" · "1,000") input + locale formatting for answers and step formulas.
const Num = (() => {
  const lang = () => (typeof I18n === "undefined" ? "vi" : I18n.lang);

  const UNIT_RE = /(bps|bp|triệu|trieu|tr|tỷ|ty|bn|k)$/i;
  function splitUnit(s) {
    const m = UNIT_RE.exec(s);
    if (!m) return { body: s, mult: 1, pct: false };
    const u = m[1].toLowerCase(), body = s.slice(0, -u.length);
    if (u === "bp" || u === "bps") return { body, mult: 0.01, pct: true };
    if (u === "k") return { body, mult: 1e3, pct: false };
    if (u === "tr" || u === "trieu" || u === "triệu") return { body, mult: 1e6, pct: false };
    return { body, mult: 1e9, pct: false };
  }

  function parsePlain(raw) {
    let s = String(raw ?? "").trim().replace(/[\s\u00a0_]/g, "").replace(/[−–]/g, "-");
    let pct = false, mult = 1;
    if (s.endsWith("%")) { pct = true; s = s.slice(0, -1); }
    else {
      const u = splitUnit(s);
      s = u.body; mult = u.mult; pct = u.pct;
    }
    if (!s) return { value: NaN, pct };
    const c = s.includes(","), d = s.includes(".");
    if (c && d) {
      const dec = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
      s = s.split(dec === "," ? "." : ",").join("").replace(",", ".");
    } else if (c) {
      s = lang() === "en" && /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : /^-?\d{1,3}(,\d{3}){2,}$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
    } else if (d && lang() !== "en" && /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    if (!/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return { value: NaN, pct };
    return { value: Number(s) * mult, pct };
  }

  // Safe recursive-descent arithmetic parser for simple expressions (+ - * / () and unit suffixes k/tr/ty/bp/%), no eval.
  function evalExpr(raw) {
    const s = String(raw ?? "").trim().replace(/[−–]/g, "-").replace(/[×]/g, "*").replace(/[÷:]/g, "/");
    if (!s || !/^[0-9.,%\s+\-*/()eEkKtTrRyYbBpPsSnNiIuUệỆỷỶ]+$/.test(s)) return NaN;
    const tokens = [];
    for (let i = 0; i < s.length;) {
      if (/\s/.test(s[i])) { i++; continue; }
      if ("+-*/()".includes(s[i])) { tokens.push(s[i++]); continue; }
      let j = i;
      while (j < s.length && !/[\s+\-*/()]/.test(s[j])) {
        if ((s[j] === "e" || s[j] === "E") && (s[j + 1] === "+" || s[j + 1] === "-")) j += 2;
        else j++;
      }
      const p = parsePlain(s.slice(i, j));
      if (Number.isNaN(p.value)) return NaN;
      tokens.push(p.pct ? p.value / 100 : p.value);
      i = j;
    }
    if (!tokens.length) return NaN;
    let pos = 0;
    const peek = () => tokens[pos];
    const parseAdd = () => {
      let v = parseMul();
      while (peek() === "+" || peek() === "-") v = tokens[pos++] === "+" ? v + parseMul() : v - parseMul();
      return v;
    };
    const parseMul = () => {
      let v = parseUnary();
      while (peek() === "*" || peek() === "/") {
        const op = tokens[pos++], r = parseUnary();
        v = op === "*" ? v * r : r === 0 ? NaN : v / r;
      }
      return v;
    };
    const parseUnary = () => {
      if (peek() === "+") { pos++; return parseUnary(); }
      if (peek() === "-") { pos++; return -parseUnary(); }
      if (peek() === "(") {
        pos++;
        const v = parseAdd();
        if (tokens[pos++] !== ")") return NaN;
        return v;
      }
      const t = tokens[pos++];
      return typeof t === "number" ? t : NaN;
    };
    const res = parseAdd();
    return pos === tokens.length && Number.isFinite(res) ? res : NaN;
  }

  // → { value, pct, expr? } ; value NaN when the text is not a number or valid arithmetic expression.
  function read(raw) {
    const plain = parsePlain(raw);
    if (!Number.isNaN(plain.value)) return plain;
    const str = String(raw ?? "").trim();
    if (/[+\-*/×÷:()]/.test(str)) {
      const val = evalExpr(str);
      if (!Number.isNaN(val)) return { value: val, pct: false, expr: true };
    }
    return plain;
  }

  // Whitespace / semicolon / newline separated list (comma stays a decimal mark in VI).
  const list = raw => String(raw ?? "").split(lang() === "en" ? /[\s;]+|,\s+/ : /[\s;]+/).filter(Boolean).map(x => read(x).value);
  const plain = n => new Intl.NumberFormat(lang(), { maximumFractionDigits: 8, useGrouping: false }).format(n).replace(/^-/, "−");

  const fmtCache = new Map();
  function fmt(n, max = 2, min = 0) {
    if (n == null || Number.isNaN(n)) return "—";
    if (!Number.isFinite(n)) return n > 0 ? "∞" : "−∞";
    const key = lang() + max + "/" + min;
    if (!fmtCache.has(key)) fmtCache.set(key, new Intl.NumberFormat(lang(), { maximumFractionDigits: max, minimumFractionDigits: min }));
    const out = fmtCache.get(key).format(Math.abs(n) < 10 ** -(max + 1) ? 0 : n);
    return out.replace(/^-/, "−");
  }
  const pct = (x, d = 2) => fmt(x * 100, d, Math.min(d, 2)) + "%";
  const fix = (n, d) => fmt(n, d, d);

  // "dd/mm/yyyy" (also - or .) → day number since epoch (UTC); NaN when invalid.
  function day(raw) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(String(raw ?? "").trim());
    if (!m) return NaN;
    const t = Date.UTC(+m[3], +m[2] - 1, +m[1]), dt = new Date(t);
    return dt.getUTCDate() === +m[1] && dt.getUTCMonth() === +m[2] - 1 ? t / 864e5 : NaN;
  }
  // 30/360 (US) day count between two day numbers.
  function days360(a, b) {
    const x = new Date(a * 864e5), y = new Date(b * 864e5);
    const d1 = Math.min(x.getUTCDate(), 30), d2 = y.getUTCDate() === 31 && d1 === 30 ? 30 : y.getUTCDate();
    return (y.getUTCFullYear() - x.getUTCFullYear()) * 360 + (y.getUTCMonth() - x.getUTCMonth()) * 30 + d2 - d1;
  }

  return { read, list, plain, fmt, pct, fix, day, days360 };
})();
;
// --- js/model/bond-price-yield-duration.js ---
// Plain-vanilla bond math: price, yield (YTM/YTC), Macaulay/modified duration, convexity; m = coupons per year, rates annual.
const Bond = (() => {
  // Whole coupon periods only; a fractional count would silently change the bond.
  const periods = (years, m) => { const n = Math.round(years * m); if (Math.abs(n - years * m) > 1e-9 || n < 1) throw new RangeError("periods"); return n; };

  function price(face, cRate, y, years, m, redeem = face) {
    const n = periods(years, m), c = face * cRate / m, r = y / m;
    const pvC = Fin.annuityPV(c, r, n), pvF = redeem / (1 + r) ** n;
    return { n, c, r, pvC, pvF, p: pvC + pvF };
  }

  // Annual yield quoted as per-period rate × m (bond-equivalent convention used in the course).
  function yieldOf(p, face, cRate, years, m, redeem = face) {
    const n = periods(years, m), c = face * cRate / m;
    const r = Fin.solve(x => Fin.annuityPV(c, x, n) + redeem / (1 + x) ** n - p, -0.5, 1);
    return r == null ? null : { n, c, r, y: r * m, eff: (1 + r) ** m - 1 };
  }

  // D in years, MD = D / (1 + y/m), K (years²) for ΔP/P ≈ −MD·Δy + ½·K·Δy².
  function duration(face, cRate, y, years, m) {
    const n = periods(years, m), c = face * cRate / m, r = y / m, rows = [];
    let p = 0, wt = 0, cv = 0;
    for (let t = 1; t <= n; t++) {
      const cf = c + (t === n ? face : 0), pv = cf / (1 + r) ** t;
      rows.push({ t, cf, pv });
      p += pv; wt += t * pv; cv += t * (t + 1) * pv;
    }
    const mac = wt / p / m;
    return { n, c, r, rows, p, mac, mod: mac / (1 + r), conv: cv / (p * (1 + r) ** 2) / (m * m) };
  }

  return { periods, price, yieldOf, duration };
})();
;
// --- js/model/exchange-price-rules-tick-and-limits.js ---
// Exchange price rules (prices in VND): tick size by exchange / price band, ceiling/floor rounded toward the reference price.
const PriceRule = (() => {
  const BAND = { HOSE: 0.07, HNX: 0.1, UPCOM: 0.15 };
  const FIRST_DAY = { HOSE: 0.2, HNX: 0.3, UPCOM: 0.4 };

  // HOSE stocks / closed-end funds: < 10.000 → 10; < 50.000 → 50; else 100. HNX, UPCoM: 100. ETF / CW on HOSE: 10.
  function tick(p, exch = "HOSE", kind = "stock") {
    if (exch !== "HOSE") return 100;
    if (kind === "etf") return 10;
    return p < 10000 ? 10 : p < 50000 ? 50 : 100;
  }
  const EPS = 1e-7;
  const down = (x, t) => Math.floor(x / t + EPS) * t;
  const up = (x, t) => Math.ceil(x / t - EPS) * t;
  const onTick = (p, exch, kind) => Math.abs(p / tick(p, exch, kind) - Math.round(p / tick(p, exch, kind))) < 1e-6;

  // Ceiling rounds down, floor rounds up, each with the tick of its own price band; never collapses onto the reference.
  function limits(ref, exch = "HOSE", firstDay = false, kind = "stock", band) {
    const b = band ?? (firstDay ? FIRST_DAY : BAND)[exch];
    const rawC = ref * (1 + b), rawF = ref * (1 - b);
    let ceil = down(rawC, tick(rawC, exch, kind)), floor = up(rawF, tick(rawF, exch, kind));
    if (ceil <= ref) ceil = ref + tick(ref, exch, kind);
    if (floor >= ref) floor = Math.max(ref - tick(ref, exch, kind), tick(0, exch, kind));
    return { b, rawC, rawF, ceil, floor };
  }

  return { BAND, FIRST_DAY, tick, limits, onTick, down, up };
})();
;
// --- js/model/order-matching-call-auction-and-continuous.js ---
// Order matching (prices in VND). Orders: { id, side "B"|"S", type LO|ATO|ATC|MP|MTL|MOK|MAK, price, qty }, array order = time priority.
const Book = (() => {
  const MKT_CALL = new Set(["ATO", "ATC"]);

  // Periodic call auction: max volume → (optional) min imbalance → closest to anchor (last price, else reference) → higher price.
  function callAuction(orders, { anchor, minImbalance = false } = {}) {
    const buys = orders.filter(o => o.side === "B"), sells = orders.filter(o => o.side === "S");
    const mB = buys.filter(o => MKT_CALL.has(o.type)).reduce((s, o) => s + o.qty, 0), mS = sells.filter(o => MKT_CALL.has(o.type)).reduce((s, o) => s + o.qty, 0);
    const prices = [...new Set(orders.filter(o => o.type === "LO").map(o => o.price))].sort((a, b) => b - a);
    if (!prices.length && mB && mS && Number.isFinite(anchor)) prices.push(anchor);
    const table = prices.map(p => {
      const cb = mB + buys.filter(o => o.type === "LO" && o.price >= p).reduce((s, o) => s + o.qty, 0);
      const cs = mS + sells.filter(o => o.type === "LO" && o.price <= p).reduce((s, o) => s + o.qty, 0);
      return { p, cb, cs, match: Math.min(cb, cs), imb: Math.abs(cb - cs) };
    });
    const max = Math.max(0, ...table.map(r => r.match));
    if (!max) return { table, price: null, volume: 0, fills: [], reason: "none" };
    let cand = table.filter(r => r.match === max), reason = "max";
    if (cand.length > 1 && minImbalance) { const mi = Math.min(...cand.map(r => r.imb)); if (cand.some(r => r.imb !== mi)) reason = "imb"; cand = cand.filter(r => r.imb === mi); }
    if (cand.length > 1 && Number.isFinite(anchor)) {
      const d = Math.min(...cand.map(r => Math.abs(r.p - anchor)));
      if (cand.some(r => Math.abs(r.p - anchor) !== d)) reason = "anchor";
      cand = cand.filter(r => Math.abs(r.p - anchor) === d);
    }
    if (cand.length > 1) reason = "higher";
    const price = Math.max(...cand.map(r => r.p));
    const seq = new Map(orders.map((o, i) => [o, i]));
    const pri = (o, sign) => [MKT_CALL.has(o.type) ? 0 : 1, sign * o.price];
    const cmp = sign => (a, b) => { const x = pri(a, sign), y = pri(b, sign); return x[0] - y[0] || x[1] - y[1] || seq.get(a) - seq.get(b); };
    const eB = buys.filter(o => MKT_CALL.has(o.type) || o.price >= price).sort(cmp(-1));
    const eS = sells.filter(o => MKT_CALL.has(o.type) || o.price <= price).sort(cmp(1));
    return { table, price, volume: max, reason, fills: pair(eB, eS, max, () => price) };
  }

  function pair(eB, eS, volume, priceOf) {
    const fills = [], lb = eB.map(o => ({ o, left: o.qty })), ls = eS.map(o => ({ o, left: o.qty }));
    let i = 0, j = 0, v = volume;
    while (v > 0 && i < lb.length && j < ls.length) {
      const q = Math.min(lb[i].left, ls[j].left, v);
      fills.push({ buy: lb[i].o.id, sell: ls[j].o.id, qty: q, price: priceOf(lb[i].o, ls[j].o) });
      lb[i].left -= q; ls[j].left -= q; v -= q;
      if (!lb[i].left) i++;
      if (!ls[j].left) j++;
    }
    return fills;
  }

  // Continuous matching: incoming order trades at the resting order's price; MP/MTL remainder → LO, MOK all-or-cancel, MAK cancel rest.
  function continuous(orders, { exch = "HOSE", ceil = Infinity, floor = 0, tickOf = p => PriceRule.tick(p, exch), rule = "old" } = {}) {
    const book = { B: [], S: [] }, trades = [], events = [];
    let last = null;
    for (const o of orders) {
      const opp = book[o.side === "B" ? "S" : "B"], buy = o.side === "B", ev = { id: o.id, type: o.type, filled: 0, rest: 0, cancel: 0, conv: null };
      events.push(ev);
      if (MKT_CALL.has(o.type)) { ev.cancel = o.qty; ev.note = "call-only"; continue; }
      const market = o.type !== "LO", crosses = r => market || (buy ? r.price <= o.price : r.price >= o.price);
      if (o.type === "MOK" && opp.filter(crosses).reduce((s, r) => s + r.left, 0) < o.qty) { ev.cancel = o.qty; continue; }
      let left = o.qty;
      while (left > 0 && opp.length && crosses(opp[0])) {
        const r = opp[0], q = Math.min(left, r.left);
        trades.push({ buy: buy ? o.id : r.id, sell: buy ? r.id : o.id, qty: q, price: r.price, by: o.id });
        last = r.price; left -= q; r.left -= q; ev.filled += q;
        if (!r.left) opp.shift();
      }
      if (!left) continue;
      if (o.type === "LO") { rest(book, o, o.price, left); ev.rest = left; continue; }
      if (o.type === "MOK" || o.type === "MAK" || !ev.filled) { ev.cancel = left; continue; }
      // MP (HOSE) and KRX MTL: last price ± 1 tick, capped at ceiling/floor; old HNX MTL: last matched price.
      let p = last;
      if (o.type === "MP" || (o.type === "MTL" && rule === "krx")) p = buy ? Math.min(last + tickOf(last), ceil) : Math.max(last - tickOf(last - 1), floor);
      ev.conv = p; ev.rest = left;
      rest(book, o, p, left);
    }
    return { trades, events, book, last };
  }

  function rest(book, o, price, left) {
    const side = book[o.side], better = o.side === "B" ? (a, b) => a > b : (a, b) => a < b;
    const k = side.findIndex(r => better(price, r.price));
    side.splice(k < 0 ? side.length : k, 0, { id: o.id, price, left });
  }

  return { callAuction, continuous };
})();
;
// --- js/model/order-matching-krx-call-auction.js ---
// KRX periodic call auction (HOSE/HNX since 05/2025). Prices normalized to integer VND before comparisons.
const BookKrx = (() => {
  const MKT_CALL = new Set(["ATO", "ATC"]);
  const sum = arr => arr.reduce((s, o) => s + o.qty, 0);
  const vnd = p => Math.round(p);

  function pair(eB, eS, volume, price) {
    const fills = [], lb = eB.map(o => ({ o, left: o.qty })), ls = eS.map(o => ({ o, left: o.qty }));
    let i = 0, j = 0, v = volume;
    while (v > 0 && i < lb.length && j < ls.length) {
      const q = Math.min(lb[i].left, ls[j].left, v);
      fills.push({ buy: lb[i].o.id, sell: ls[j].o.id, qty: q, price });
      lb[i].left -= q; ls[j].left -= q; v -= q;
      if (!lb[i].left) i++;
      if (!ls[j].left) j++;
    }
    return fills;
  }

  function priceMarketOrder(o, { lo, lb, ls, mB, mS, ref, last, ceil, floor, up1, dn1 }) {
    const base = o.type === "ATC" && Number.isFinite(last) ? last : (Number.isFinite(ref) ? ref : last);
    if (!Number.isFinite(base)) return NaN;
    if (!lo.length) {
      if (!mB || !mS || mB === mS) return base;
      return mB > mS ? Math.min(up1(base), ceil) : Math.max(dn1(base), floor);
    }
    if (o.side === "B") {
      const cands = [base];
      if (lb.length) cands.push(Math.min(up1(Math.max(...lb)), ceil));
      if (ls.length) cands.push(Math.max(...ls));
      return Math.max(...cands);
    }
    const cands = [base];
    if (ls.length) cands.push(Math.max(dn1(Math.min(...ls)), floor));
    if (lb.length) cands.push(Math.min(...lb));
    return Math.min(...cands);
  }

  function callAuction(orders, { ref, last, ceil = Infinity, floor = 0, exch = "HOSE", tickOf = p => PriceRule.tick(p, exch) } = {}) {
    const rRef = Number.isFinite(ref) ? vnd(ref) : NaN;
    const rLast = Number.isFinite(last) ? vnd(last) : NaN;
    const rCeil = Number.isFinite(ceil) ? vnd(ceil) : Infinity;
    const rFloor = Number.isFinite(floor) ? vnd(floor) : 0;
    const up1 = p => vnd(p + tickOf(p));
    const dn1 = p => vnd(p - tickOf(p - 1));

    const norm = orders.map(o => ({ ...o, price: MKT_CALL.has(o.type) ? NaN : vnd(o.price) }));
    const lo = norm.filter(o => o.type === "LO");
    const lb = lo.filter(o => o.side === "B").map(o => o.price);
    const ls = lo.filter(o => o.side === "S").map(o => o.price);
    const mB = sum(norm.filter(o => MKT_CALL.has(o.type) && o.side === "B"));
    const mS = sum(norm.filter(o => MKT_CALL.has(o.type) && o.side === "S"));
    const ctx = { lo, lb, ls, mB, mS, ref: rRef, last: rLast, ceil: rCeil, floor: rFloor, up1, dn1 };

    const rec = norm.map(o => (MKT_CALL.has(o.type) ? { ...o, price: priceMarketOrder(o, ctx) } : o));
    const recorded = rec.filter(o => MKT_CALL.has(o.type) && Number.isFinite(o.price))
      .map(o => ({ id: o.id, side: o.side, type: o.type, price: o.price, qty: o.qty }));

    if (rec.some(o => !Number.isFinite(o.price))) {
      return { table: [], price: null, volume: 0, fills: [], reason: "none", recorded };
    }
    const buys = rec.filter(o => o.side === "B"), sells = rec.filter(o => o.side === "S");
    if (!buys.length || !sells.length) {
      return { table: [], price: null, volume: 0, fills: [], reason: "none", recorded };
    }

    const allPrices = rec.map(o => o.price);
    const loP = Math.min(...allPrices), hiP = Math.max(...allPrices);
    const grid = [];
    for (let p = loP; p <= hiP; ) {
      grid.push(p);
      const step = tickOf(p);
      if (!(step > 0)) break;
      p = vnd(p + step);
    }
    grid.reverse();

    const rawRows = grid.map(p => {
      const cb = sum(buys.filter(o => o.price >= p));
      const cs = sum(sells.filter(o => o.price <= p));
      const match = Math.min(cb, cs);
      const xb = sum(buys.filter(o => o.price > p));
      const xs = sum(sells.filter(o => o.price < p));
      const bAt = cb - xb, sAt = cs - xs;
      const eb = match - xb, es = match - xs;
      return { p, cb, cs, match, imb: Math.abs(cb - cs), xb, xs, bAt, sAt, eb, es };
    });

    const max = Math.max(0, ...rawRows.map(r => r.match));
    if (!max) {
      return { table: rawRows.map(({ p, cb, cs, match, imb }) => ({ p, cb, cs, match, imb, a: false, b: false })), price: null, volume: 0, fills: [], reason: "none", recorded };
    }

    const table = rawRows.map(r => {
      const a = r.match === max && r.xb <= r.match && r.xs <= r.match;
      const b = a && ((r.eb === r.bAt && (!r.sAt || r.es > 0)) || (r.es === r.sAt && (!r.bAt || r.eb > 0)));
      return { p: r.p, cb: r.cb, cs: r.cs, match: r.match, imb: r.imb, a, b };
    });

    const setA = table.filter(r => r.a);
    const setB = setA.filter(r => r.b);
    let pool = setB.length ? setB : setA;
    let reason = setA.length === 1 ? "a" : (setB.length === 1 ? "b" : (setB.length ? "c" : "d"));

    const anchor = Number.isFinite(rLast) ? rLast : rRef;
    let near = pool;
    if (pool.length > 1 && Number.isFinite(anchor)) {
      const d = Math.min(...pool.map(r => Math.abs(r.p - anchor)));
      near = pool.filter(r => Math.abs(r.p - anchor) === d);
    }
    const tie = near.length > 1;
    if (tie) reason = "higher";
    const price = Math.max(...near.map(r => r.p));

    const seq = new Map(rec.map((o, i) => [o, i]));
    const eB = buys.filter(o => o.price >= price).sort((x, y) => y.price - x.price || seq.get(x) - seq.get(y));
    const eS = sells.filter(o => o.price <= price).sort((x, y) => x.price - y.price || seq.get(x) - seq.get(y));
    return {
      table,
      price,
      volume: max,
      reason,
      fills: pair(eB, eS, max, price),
      recorded,
      aCount: setA.length,
      bCount: setB.length,
      tie,
    };
  }

  return { callAuction };
})();
;
// --- js/model/question-link-values.js ---
// Pure helpers to fill, solve, match options, and encode share links for study quiz <-> calculator links.
const QuestionLink = (() => {
  const NEG_RE = /(?<![\p{L}\p{N}])(giảm|lỗ|âm)(?![\p{L}\p{N}])/iu;
  const NONE_RE = /không\s+(có\s+)?(phương\s+án|đáp\s+án|câu)(\s+trả\s+lời|\s+nào)?(\s+nào)?\s+(chính\s+xác|đúng)|tất\s+cả\s+đều\s+sai/iu;
  const SCALES = [1, 1e3, 1e6, 1e9, 1e-3, 1e-6, 1e-9];
  const NUM_RE = /([+\-−–]?\s*\d[\d.,]*)\s*(%|điểm\s*phần\s*trăm|điểm\s*cơ\s*bản|diem\s*co\s*ban|bps?|triệu|trieu|nghìn|nghin|ngàn|ngan|trđ|tỷ|tỉ|ty|tr(?![\p{L}]))?/giu;
  const LEAD_UNIT_RE = /^\s*(%|điểm\s*phần\s*trăm|điểm\s*cơ\s*bản|diem\s*co\s*ban|bps?|triệu|trieu|nghìn|nghin|ngàn|ngan|trđ|tỷ|tỉ|ty|tr(?![\p{L}]))/iu;

  function parseNumberToken(raw, isPct = false) {
    let s = String(raw || "").trim().replace(/[\s\u00a0]/g, "").replace(/[−–]/g, "-").replace(/[.,]+$/, "");
    const neg = s.startsWith("-");
    if (neg || s.startsWith("+")) s = s.slice(1);
    const c = s.includes(","), d = s.includes(".");
    let decimals = 0;
    if (c && d) {
      const dec = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
      s = s.split(dec === "," ? "." : ",").join("").replace(",", ".");
      const dot = s.indexOf(".");
      decimals = dot >= 0 ? s.length - dot - 1 : 0;
    } else if (d) {
      if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
      else { const dot = s.indexOf("."); decimals = dot >= 0 ? s.length - dot - 1 : 0; }
    } else if (c) {
      const multi = /^[1-9]\d{0,2}(,\d{3}){2,}$/.test(s);
      if (multi || (!isPct && /^[1-9]\d{0,2},\d{3}$/.test(s))) s = s.replace(/,/g, "");
      else { s = s.replace(",", "."); const dot = s.indexOf("."); decimals = dot >= 0 ? s.length - dot - 1 : 0; }
    }
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    const v = Number(s);
    return Number.isFinite(v) ? { v: neg ? -v : v, decimals, neg } : null;
  }

  function unitInfo(uRaw) {
    const u = String(uRaw || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (u === "%" || /^điểm phần trăm$/i.test(u)) return { pct: true, div: 100, mul: 1 };
    if (/^(bps?|điểm cơ bản|diem co ban)$/i.test(u)) return { pct: true, div: 10000, mul: 1 };
    if (/^tri|^trđ$|^tr$/.test(u)) return { pct: false, div: 1, mul: 1e6 };
    if (/^t[ỷỉy]/.test(u)) return { pct: false, div: 1, mul: 1e9 };
    if (/^ng/.test(u)) return { pct: false, div: 1, mul: 1e3 };
    return { pct: false, div: 1, mul: 1 };
  }

  const isNoneOption = text => NONE_RE.test(String(text || ""));

  // Parse a single-number option string into { value, pct, halfUlp, mul, rawVal } or null.
  function parseOption(text) {
    const s = String(text || "").trim();
    if (!s || isNoneOption(s)) return null;
    const cleaned = s.replace(/^[A-F][.)]\s+/i, "").replace(/^(từ|khoảng|xấp xỉ|gần|≈|~)\s+/iu, "").trim();
    const hits = [];
    NUM_RE.lastIndex = 0;
    for (let m; (m = NUM_RE.exec(cleaned));) {
      const isPctTok = unitInfo(m[2]).pct;
      const p = parseNumberToken(m[1], isPctTok);
      if (p) hits.push({ ...p, u: m[2] || "", end: m.index + m[0].length });
    }
    if (hits.length !== 1) return null;
    const h = hits[0], after = cleaned.slice(h.end).trim();
    if (/^[/\-–—]\s*\d/.test(after)) return null;
    const um = !h.u && LEAD_UNIT_RE.exec(after);
    const info = unitInfo(h.u || (um ? um[1] : ""));
    const rawVal = !h.neg && NEG_RE.test(cleaned) ? -h.v : h.v;
    const halfUlp = 0.5 * Math.pow(10, -h.decimals);
    return { value: info.pct ? rawVal / info.div : rawVal, pct: info.pct, halfUlp: info.pct ? halfUlp / info.div : halfUlp, mul: info.mul, rawVal };
  }

  function extractNumbers(text) {
    const out = [];
    const t = String(text || "")
      .replace(/\d{1,2}\/\d{1,2}\/\d{4}/g, " ")
      .replace(/(T\s*\+\s*\d)|(VN\s?30)|(HNX\s?30)|(Q[1-4]\b)|(năm\s+(19|20)\d\d)/gi, " ");
    NUM_RE.lastIndex = 0;
    for (let m; (m = NUM_RE.exec(t));) {
      const info = unitInfo(m[2]);
      const p = parseNumberToken(m[1], info.pct);
      if (!p) continue;
      out.push({ v: info.pct ? p.v / info.div : p.v, pct: info.pct, mul: info.mul, raw: m[0].trim() });
    }
    return out;
  }

  function bestScaleError(value, opt) {
    if (opt.value === 0) {
      const tol = Math.max(opt.halfUlp, 1e-9);
      const diff = Math.abs(value);
      return diff <= tol ? { diff, rel: diff, scale: 1 } : null;
    }
    if (opt.pct) {
      const tol = Math.max(opt.halfUlp, Math.abs(opt.value) * 0.003, 1e-9);
      const diff = Math.abs(value - opt.value);
      return diff <= tol ? { diff, rel: diff / Math.max(Math.abs(opt.value), Math.abs(value), 1e-12), scale: 1 } : null;
    }
    const scales = opt.mul > 1 ? [opt.mul, 1, ...SCALES.filter(k => k !== 1 && k !== opt.mul)] : SCALES;
    let best = null;
    for (const k of scales) {
      const ov = opt.value * k;
      const tol = Math.max(opt.halfUlp * k, Math.abs(ov) * 0.003, 1e-9);
      const diff = Math.abs(value - ov);
      if (diff <= tol) {
        const rel = diff / Math.max(Math.abs(ov), Math.abs(value), 1e-12);
        if (!best || rel < best.rel - 1e-12 || (Math.abs(rel - best.rel) <= 1e-12 && k === 1)) best = { diff, rel, scale: k };
      }
    }
    return best;
  }

  // Return matching option index or -1. When 2+ options fall within tolerance, closest must be >= 2x closer.
  function matchOption(value, pct, options) {
    if (!Number.isFinite(value) || !Array.isArray(options)) return -1;
    const wantPct = Boolean(pct), hits = [];
    for (let i = 0; i < options.length; i++) {
      const o = parseOption(options[i]);
      if (!o || o.pct !== wantPct) continue;
      const e = bestScaleError(value, o);
      if (e) hits.push({ i, ...e });
    }
    if (hits.length <= 1) return hits.length ? hits[0].i : -1;
    hits.sort((a, b) => a.rel - b.rel);
    if (hits[0].rel <= 1e-12 && hits[1].rel > 1e-12) return hits[0].i;
    return hits[0].rel * 2 <= hits[1].rel ? hits[0].i : -1;
  }

  // Omitted non-sel fields become "" so Calc.run/App.apply never fill example defaults.
  function fill(spec, v) {
    const out = {}, src = v && typeof v === "object" ? v : {};
    for (const f of spec.fields) {
      out[f.k] = Object.hasOwn(src, f.k) && src[f.k] !== undefined && src[f.k] !== null ? src[f.k] : (f.type === "sel" ? f.def : "");
    }
    return out;
  }

  function solveMatch(book, pickKey) {
    const key = typeof pickKey === "string" && pickKey ? pickKey : "price";
    const unit = book.unit === 1 ? 1 : 1000;
    const exch = ["HOSE", "HNX", "UPCOM"].includes(book.exch) ? book.exch : "HOSE";
    const krx = book.rule === "krx" && exch !== "UPCOM";
    const lim = typeof book.ref === "number" ? PriceRule.limits(book.ref * unit, exch) : null;
    const hhmm = t => { const m = /^(\d{1,2})\s*[h:.]\s*(\d{1,2})?/i.exec(t || ""); return m ? m[1].padStart(2, "0") + ":" + (m[2] || "0").padStart(2, "0") : null; };
    const rows = (book.rows || []).map((r, i) => ({ ...r, n: i + 1 }));
    if (rows.length && rows.every(r => hhmm(r.t))) rows.sort((a, b) => hhmm(a.t).localeCompare(hhmm(b.t)) || a.n - b.n);
    const list = [], errors = [];
    for (const r of rows) {
      const mkt = r.type !== "LO", p = mkt ? NaN : Math.round(r.price * unit * 1000) / 1000;
      if (!(typeof r.qty === "number" && r.qty > 0) || r.qty % 100) continue;
      if (!mkt && (typeof r.price !== "number" || !PriceRule.onTick(p, exch))) continue;
      if (!mkt && lim && (p > lim.ceil + 1e-6 || p < lim.floor - 1e-6)) continue;
      if (book.mode !== "cont" && !["LO", "ATO", "ATC"].includes(r.type)) continue;
      list.push({ id: "#" + r.n + (r.name ? " " + r.name : ""), name: String(r.name || ""), side: r.side === "S" ? "S" : "B", type: r.type || "LO", price: p, qty: r.qty });
    }
    if (!list.length) return { spec: null, vals: book, res: { results: [], steps: [], errors: ["Empty order book"] }, value: NaN, pct: false, result: null };
    const ref = typeof book.ref === "number" ? book.ref * unit : NaN;
    const last = typeof book.last === "number" ? book.last * unit : NaN;
    let price = null, volume = 0, fills = [];
    if (book.mode === "cont") {
      const r = Book.continuous(list, { exch, ceil: lim ? lim.ceil : Infinity, floor: lim ? lim.floor : 0, rule: krx ? "krx" : "old" });
      price = r.last; fills = r.trades; volume = fills.reduce((s, t) => s + t.qty, 0);
    } else if (krx) {
      ({ price, volume, fills } = BookKrx.callAuction(list, { ref, last, ceil: lim ? lim.ceil : Infinity, floor: lim ? lim.floor : 0, exch }));
    } else {
      ({ price, volume, fills } = Book.callAuction(list, { anchor: Number.isFinite(last) ? last : ref, minImbalance: book.minImb === true }));
    }
    let value = NaN, label = "";
    if (key === "price") { value = price == null ? NaN : price / unit; label = T("Giá khớp"); }
    else if (key === "volume") { value = volume; label = T("Khối lượng khớp"); }
    else if (key.startsWith("qty:") || key.startsWith("value:")) {
      const want = key.slice(key.indexOf(":") + 1).trim();
      const target = list.find(o => o.name === want || o.id === want || o.id.startsWith("#" + want + " ") || o.id === "#" + want);
      if (!target) errors.push("Order not found: " + want);
      else {
        const hit = fills.filter(f => f.buy === target.id || f.sell === target.id);
        value = hit.reduce((s, f) => s + (key.startsWith("qty:") ? f.qty : f.qty * f.price), 0);
        label = key + " " + target.id;
      }
    } else errors.push("Unknown match key: " + key);
    const result = Number.isFinite(value) ? { label, v: value, d: key === "price" ? 4 : 0 } : null;
    return { spec: null, vals: book, res: { results: result ? [result] : [], steps: [], errors }, value, pct: false, result };
  }

  function solve(link) {
    if (!Array.isArray(link) || link.length < 2) return { spec: null, vals: {}, res: { results: [], steps: [], errors: ["Invalid link"] }, value: NaN, pct: false, result: null };
    const [id, rawVals, resIdx = 0] = link;
    if (id === "match") return solveMatch(rawVals || {}, resIdx);
    const spec = Calc.get(id);
    if (!spec) return { spec: null, vals: {}, res: { results: [], steps: [], errors: ["Unknown calc: " + id] }, value: NaN, pct: false, result: null };
    const vals = fill(spec, rawVals), res = Calc.run(spec, vals);
    const result = res.results && res.results[Number.isInteger(resIdx) ? resIdx : 0] || null;
    const ok = !res.errors.length && result && result.text == null && Number.isFinite(result.v);
    return { spec, vals, res, value: ok ? result.v : NaN, pct: Boolean(ok && result.pct), result };
  }

  function payload(link) {
    const [id, rawVals] = link;
    if (id === "match") return { tab: "match", book: JSON.parse(JSON.stringify(rawVals || {})) };
    const spec = Calc.get(id);
    return spec ? { tab: spec.tab, calc: spec.id, v: fill(spec, rawVals) } : null;
  }

  function encodePayload(obj) {
    const json = JSON.stringify(obj);
    let b64;
    if (typeof Buffer !== "undefined") b64 = Buffer.from(json, "utf8").toString("base64");
    else {
      const u8 = new TextEncoder().encode(json);
      let bin = "";
      for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
      b64 = btoa(bin);
    }
    return "base64:" + b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  return { isNoneOption, parseOption, extractNumbers, matchOption, fill, solve, payload, encodePayload };
})();
;
// --- js/model/time-value-and-rate-solver.js ---
// Time value of money primitives + a bracketing root finder for IRR / YTM / YTC (rates per period, fractions not %).
const Fin = (() => {
  const pv = (fv, r, n) => fv / (1 + r) ** n;
  const fv = (pv0, r, n) => pv0 * (1 + r) ** n;
  const annuityPV = (c, r, n) => (r === 0 ? c * n : c * (1 - (1 + r) ** -n) / r);
  const annuityFV = (c, r, n) => (r === 0 ? c * n : c * ((1 + r) ** n - 1) / r);
  const npv = (r, cfs) => cfs.reduce((s, cf, t) => s + cf / (1 + r) ** t, 0);

  // Root of f on (lo, hi) by bisection after widening; null when no sign change (no real solution).
  function solve(f, lo = -0.99, hi = 1) {
    let flo = f(lo), fhi = f(hi);
    if (flo === 0) return lo;
    if (!(flo * fhi <= 0)) {
      // Scan for the first sign change (handles several roots, e.g. IRR of non-conventional cash flows), then widen upward.
      const step = (hi - lo) / 400, start = lo;
      let a = lo, fa = flo, found = false;
      for (let k = 1; k <= 400 && !found; k++) { const x = start + k * step, fx = f(x); if (fa * fx <= 0) { lo = a; flo = fa; hi = x; fhi = fx; found = true; } else { a = x; fa = fx; } }
      for (let i = 0; i < 60 && !found; i++) { lo = hi; flo = fhi; hi = hi * 2 + 1; fhi = f(hi); found = flo * fhi <= 0; }
    }
    if (!(flo * fhi <= 0)) return null;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2, fm = f(mid);
      if (Math.abs(fm) < 1e-12 || hi - lo < 1e-14) return mid;
      if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
    }
    return (lo + hi) / 2;
  }
  // cfs[0] is the outlay at t=0 (negative); rate per period.
  const irr = cfs => solve(r => npv(r, cfs), -0.9999, 1);

  return { pv, fv, annuityPV, annuityFV, npv, solve, irr };
})();
;
// --- js/calcs/shared-field-presets.js ---
// Reusable field definitions for calculator specs (labels are Vietnamese i18n keys).
const FP = {
  face: (def = 100000) => ({ k: "face", label: "Mệnh giá (M)", def }),
  coupon: (def = 10) => ({ k: "cr", label: "Lãi suất coupon / năm", type: "pct", def }),
  yld: (def = 8, label = "Lợi suất yêu cầu / năm") => ({ k: "y", label, type: "pct", def }),
  years: (def = 4, label = "Số năm còn lại đến đáo hạn") => ({ k: "years", label, def }),
  price: (def, label = "Giá hiện tại (P)") => ({ k: "p", label, def }),
  freq: (def = 1) => ({ k: "m", label: "Số lần trả lãi / năm", type: "sel", def: String(def),
    options: [["1", "1 — hằng năm"], ["2", "2 — nửa năm"], ["4", "4 — hằng quý"], ["12", "12 — hằng tháng"]] }),
  rate: (k, label, def) => ({ k, label, type: "pct", def }),
  num: (k, label, def, extra) => ({ k, label, def, ...extra }),
  list: (k, label, def, hint) => ({ k, label, type: "list", def, hint }),
  sel: (k, label, def, options) => ({ k, label, type: "sel", def, options }),
};
;
// --- js/calcs/advisory-project-appraisal-and-capital-structure-calculators.js ---
// Financial advisory (TVTC-BLPHCK): payback & B/C, NPV crossover, revenue break-even, leverage ROE, M&M value, EPS–EBIT indifference, SOE goodwill, post-M&A total assets.
const ADV_YM = y => { const m = Math.round(y * 120) / 10; return T("{y} năm {m} tháng", { y: Math.floor(m / 12), m: Num.fmt(m % 12, 1) }); };

// Year (fractional) of the LAST crossing to a non-negative cumulative flow (later negative flows can undo recovery); null if never.
function advPayback(flows) {
  let cum = flows[0], at = null;
  for (let t = 1; t < flows.length; t++) {
    if (cum < 0 && cum + flows[t] >= 0) at = t - 1 + -cum / flows[t];
    cum += flows[t];
  }
  return cum >= 0 ? at : null;
}

Calc.add({
  id: "adv-payback-bc", tab: "advise", title: "Thời gian hoàn vốn (giản đơn, có chiết khấu) & tỷ số B/C", kw: "thoi gian hoan von pp payback chiet khau b/c pi ty so loi ich chi phi du an",
  fields: [FP.list("cfs", "Dòng tiền CF0, CF1, … (CF0 âm)", [-800, 300, 250, 220, 180]), FP.rate("k", "Tỷ lệ chiết khấu", 12)],
  expect: [[0, 3.166667, 1e-6], [1, 0.922676, 1e-6], [2, -61.86, 0.005]], src: ["TVTC-BLPHCK", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.cfs.length < 2 || !(v.cfs[0] < 0)) S.fail("Cần ít nhất 2 dòng tiền và CF0 phải âm (vốn đầu tư).");
    const pvs = v.cfs.map((c, t) => c / (1 + v.k) ** t), npv = pvs.reduce((a, b) => a + b, 0);
    // B/C = PV of inflows / PV of outlays; negative flows after t0 count as outlays.
    const inflow = pvs.reduce((a, p) => a + (p > 0 ? p : 0), 0), outlay = -pvs.reduce((a, p) => a + (p < 0 ? p : 0), 0);
    const pp = advPayback(v.cfs), dpp = advPayback(pvs);
    S.step("PP = số năm trước năm hoàn vốn + phần vốn còn thiếu / dòng tiền năm hoàn vốn (cộng dồn dòng tiền).");
    S.raw(`${T("Cộng dồn")}: ` + v.cfs.map((_, t) => S.f(v.cfs.slice(0, t + 1).reduce((a, b) => a + b, 0), 2)).join(" → "));
    S.raw(`${T("Cộng dồn hiện giá")}: ` + pvs.map((_, t) => S.f(pvs.slice(0, t + 1).reduce((a, b) => a + b, 0), 2)).join(" → "));
    S.raw(`B/C = ${S.f(inflow, 2)} / ${S.f(outlay, 2)} = ${S.f(inflow / outlay, 4)};  NPV = ${S.f(npv, 2)}`);
    const out = [pp == null ? RT("Thời gian hoàn vốn giản đơn PP (năm)", T("Không hoàn vốn trong vòng đời dự án")) : R("Thời gian hoàn vốn giản đơn PP (năm)", pp, 4), R("Tỷ số B/C (PV dòng thu / vốn đầu tư)", inflow / outlay, 4), R("NPV", npv, 2)];
    if (pp != null) out.push(RT("PP quy đổi", ADV_YM(pp)));
    out.push(dpp == null ? RT("Thời gian hoàn vốn có chiết khấu", T("Không hoàn vốn trong vòng đời dự án")) : RT("Thời gian hoàn vốn có chiết khấu", ADV_YM(dpp)));
    return out;
  },
}, {
  id: "adv-npv-crossover", tab: "advise", title: "Hai dự án loại trừ: NPV, IRR & điểm giao đường NPV", kw: "du an loai tru nhau npv irr mau thuan diem giao fisher crossover marr",
  fields: [FP.list("a", "Dòng tiền dự án A (CF0 âm)", [-100, 60, 60]), FP.list("b", "Dòng tiền dự án B (CF0 âm)", [-100, 0, 125]), FP.rate("k", "Tỷ lệ chiết khấu (MARR)", 5)],
  expect: [[0, 11.5646, 0.0001], [1, 13.3787, 0.0001], [4, 0.083333, 1e-5]], src: ["TVTC-BLPHCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const n = Math.max(v.a.length, v.b.length), a = [...v.a, ...Array(n - v.a.length).fill(0)], b = [...v.b, ...Array(n - v.b.length).fill(0)];
    const diff = a.map((c, t) => c - b[t]), same = diff.every(d => d === 0);
    const na = Fin.npv(v.k, a), nb = Fin.npv(v.k, b), ia = Fin.irr(a), ib = Fin.irr(b), x = same ? null : Fin.irr(diff);
    S.raw(`NPV(A) = ${S.f(na, 4)};  NPV(B) = ${S.f(nb, 4)}`);
    S.step("Điểm giao r* là IRR của dòng tiền chênh lệch (A − B): tại r* hai dự án có NPV bằng nhau.");
    const pick = Math.max(na, nb) < 0 ? T("Loại cả hai dự án (NPV < 0)") : na === nb ? T("Hai dự án như nhau") : T(na > nb ? "Chọn dự án A (NPV lớn hơn)" : "Chọn dự án B (NPV lớn hơn)");
    S.step("Dự án loại trừ nhau: chọn theo NPV tại suất chiết khấu yêu cầu, không theo IRR ⇒ {p}", { p: pick });
    return [R("NPV dự án A", na, 4), R("NPV dự án B", nb, 4), ia == null ? RT("IRR dự án A", T("Không xác định")) : RP("IRR dự án A", ia, 4),
      ib == null ? RT("IRR dự án B", T("Không xác định")) : RP("IRR dự án B", ib, 4), x == null ? RT("Điểm giao r*", T("Không xác định")) : RP("Điểm giao r*", x, 4), RT("Kết luận", pick)];
  },
}, {
  id: "adv-breakeven-revenue", tab: "advise", title: "Doanh thu hòa vốn & mức hoạt động hòa vốn", kw: "doanh thu hoa von muc hoat dong hoa von dinh phi bien phi du an",
  fields: [FP.num("rev", "Doanh thu", 30535720), FP.num("fc", "Định phí", 12994410), FP.num("vc", "Biến phí", 1221459)],
  expect: [[0, 13535857.6, 0.5], [1, 0.443279, 1e-6]], src: ["TVTC-BLPHCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.rev > 0 && v.vc < v.rev)) S.fail("Doanh thu phải dương và lớn hơn biến phí.");
    const be = v.fc / (1 - v.vc / v.rev);
    S.raw(`${T("DT hòa vốn")} = ${S.f(v.fc)} / (1 − ${S.f(v.vc)} / ${S.f(v.rev)}) = ${S.f(be, 2)}`);
    S.raw(`${T("Mức hoạt động hòa vốn")} = ${S.f(be, 2)} / ${S.f(v.rev)} = ${S.p(be / v.rev)}`);
    return [R("Doanh thu hòa vốn", be, 2), RP("Mức hoạt động hòa vốn", be / v.rev)];
  },
}, {
  id: "adv-leverage-roe", tab: "advise", title: "ROE theo cấu trúc vốn (đòn bẩy, lá chắn thuế)", kw: "cau truc von don bay tai chinh roe roa lai vay la chan thue m&m menh de 2",
  fields: [FP.num("v", "Tổng vốn (nợ + vốn chủ)", 100), FP.num("d", "Nợ vay", 60), FP.rate("rd", "Lãi suất vay", 20), FP.num("ebit", "EBIT", 50), FP.rate("t", "Thuế suất TNDN", 25)],
  expect: [[0, 0.7125, 1e-9], [1, 3, 1e-9], [2, 40.5, 1e-9]], src: ["TVTC-BLPHCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const e = v.v - v.d;
    if (!(e > 0 && v.d >= 0)) S.fail("Vốn chủ sở hữu (tổng vốn − nợ) phải dương.");
    // A loss (EBIT < interest) pays no tax, so the shield only covers interest actually offset by EBIT.
    const i = v.d * v.rd, ebt = v.ebit - i, ni = ebt - Math.max(0, ebt) * v.t, roa = v.ebit / v.v, shield = Math.min(i, Math.max(0, v.ebit)) * v.t;
    S.raw(`${T("Lãi vay")} = ${S.f(v.d)} × ${S.p(v.rd)} = ${S.f(i, 2)};  ${T("LNST")} = (${S.f(v.ebit)} − ${S.f(i, 2)}) × (1 − ${S.p(ebt > 0 ? v.t : 0)}) = ${S.f(ni, 2)}`);
    S.raw(`ROE = ${S.f(ni, 2)} / ${S.f(e)} = ${S.p(ni / e)}`);
    if (ebt >= 0) S.raw(`ROE = [ROA + (ROA − rD) × D/E] × (1 − t) = [${S.p(roa)} + (${S.p(roa)} − ${S.p(v.rd)}) × ${S.f(v.d / e, 4)}] × (1 − ${S.p(v.t)}) = ${S.p((roa + (roa - v.rd) * v.d / e) * (1 - v.t))}`);
    S.step("Lá chắn thuế = lãi vay × thuế suất; thu nhập cho cổ đông và chủ nợ = LNST + lãi vay.");
    return [RP("ROE", ni / e), R("Lá chắn thuế từ lãi vay", shield, 2), R("Thu nhập cho cổ đông và chủ nợ", ni + i, 2), RP("ROA (EBIT / tổng vốn)", roa)];
  },
}, {
  id: "adv-mm-value", tab: "advise", title: "M&M có thuế: giá trị doanh nghiệp có vay nợ", kw: "modigliani miller m&m vl vu t d la chan thue gia tri doanh nghiep",
  fields: [FP.num("vu", "Giá trị DN không vay nợ VU", 800), FP.num("d", "Nợ vay D (vĩnh viễn)", 300), FP.rate("t", "Thuế suất TNDN", 20)],
  expect: [[0, 860, 1e-9], [1, 60, 1e-9]], src: ["TVTC-BLPHCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    S.raw(`VL = VU + t × D = ${S.f(v.vu)} + ${S.p(v.t)} × ${S.f(v.d)} = ${S.f(v.vu + v.t * v.d, 2)}`);
    S.step("Không có thuế (t = 0) ⇒ VL = VU: cấu trúc vốn không ảnh hưởng giá trị doanh nghiệp.");
    return [R("Giá trị DN có vay nợ VL", v.vu + v.t * v.d, 2), R("Hiện giá lá chắn thuế t × D", v.t * v.d, 2)];
  },
}, {
  id: "adv-eps-ebit", tab: "advise", title: "Điểm bàng quan EPS – EBIT (tài trợ bằng cổ phiếu hay nợ)", kw: "diem bang quan eps ebit phuong an tai tro co phieu no vay",
  fields: [FP.num("n1", "Số cổ phiếu — phương án 1", 30), FP.num("i1", "Lãi vay — phương án 1", 0), FP.num("n2", "Số cổ phiếu — phương án 2", 20),
    FP.num("i2", "Lãi vay — phương án 2", 20), FP.rate("t", "Thuế suất TNDN", 20), FP.num("ebit", "EBIT dự kiến", 120)],
  expect: [[0, 60, 1e-9], [1, 3.2, 1e-9], [2, 4, 1e-9]], src: ["TVTC-BLPHCK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.n1 > 0 && v.n2 > 0) || v.n1 === v.n2) S.fail("Số cổ phiếu hai phương án phải dương và khác nhau.");
    const x = (v.i2 * v.n1 - v.i1 * v.n2) / (v.n1 - v.n2), eps = (i, n) => (v.ebit - i) * (1 - v.t) / n;
    S.raw(`(EBIT* − ${S.f(v.i1)}) × (1 − t) / ${S.f(v.n1)} = (EBIT* − ${S.f(v.i2)}) × (1 − t) / ${S.f(v.n2)} ⇒ EBIT* = ${S.f(x, 4)}`);
    S.step("EBIT dự kiến lớn hơn EBIT* ⇒ phương án nhiều nợ hơn cho EPS cao hơn và ngược lại.");
    S.raw(`EPS1 = (${S.f(v.ebit)} − ${S.f(v.i1)}) × (1 − ${S.p(v.t)}) / ${S.f(v.n1)} = ${S.f(eps(v.i1, v.n1), 4)};  EPS2 = ${S.f(eps(v.i2, v.n2), 4)}`);
    return [R("EBIT bàng quan EBIT*", x, 4), R("EPS phương án 1", eps(v.i1, v.n1), 4), R("EPS phương án 2", eps(v.i2, v.n2), 4)];
  },
}, {
  id: "adv-soe-goodwill", tab: "advise", title: "Giá trị lợi thế kinh doanh khi cổ phần hóa (NĐ 126/2017)", kw: "loi the kinh doanh tiem nang phat trien co phan hoa xac dinh gia tri doanh nghiep trai phieu chinh phu 5 nam",
  fields: [FP.num("cap", "Vốn nhà nước theo sổ kế toán tại thời điểm định giá", 200), FP.list("ni", "LNST 3 năm liền kề trước", [40, 42, 44]),
    FP.list("eq", "Vốn chủ sở hữu 3 năm tương ứng", [290, 300, 310]), FP.rate("gov", "Lãi suất TPCP kỳ hạn 5 năm", 6)],
  expect: [[0, 0.14, 1e-9], [1, 16, 1e-9]], src: "TVTC-BLPHCK",
  solve(v, S) {
    const avg = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
    if (!v.ni.length || v.ni.length !== v.eq.length) S.fail("Nhập cùng số năm cho LNST và vốn chủ sở hữu.");
    const r = avg(v.ni) / avg(v.eq), gw = Math.max(0, v.cap * (r - v.gov));
    S.raw(`${T("Tỷ suất LNST / VCSH bình quân")} = ${S.f(avg(v.ni), 4)} / ${S.f(avg(v.eq), 4)} = ${S.p(r)}`);
    S.raw(`${T("Lợi thế kinh doanh")} = ${S.f(v.cap)} × (${S.p(r)} − ${S.p(v.gov)}) = ${S.f(v.cap * (r - v.gov), 2)}`);
    if (r <= v.gov) S.step("Tỷ suất lợi nhuận không cao hơn lãi suất TPCP 5 năm ⇒ không tính giá trị tiềm năng phát triển.");
    S.step("Từ 13/2/2026, NĐ 57/2026/NĐ-CP không còn tính giá trị tiềm năng phát triển vào giá trị doanh nghiệp cổ phần hóa.");
    return [RP("Tỷ suất LNST / VCSH bình quân 3 năm", r), R("Giá trị lợi thế kinh doanh (tiềm năng phát triển)", gw, 2)];
  },
}, {
  id: "adv-eoq-baumol-miller", tab: "advise", title: "Tồn kho & tiền mặt tối ưu: EOQ, Baumol, Miller–Orr",
  kw: "eoq luong dat hang toi uu ton kho baumol tien mat toi uu chi phi chuyen doi miller orr gioi han duoi tren so du muc tieu",
  fields: [FP.sel("model", "Mô hình", "eoq", [["eoq", "EOQ — lượng đặt hàng tối ưu"], ["baumol", "Baumol — tiền mặt mỗi lần chuyển đổi"], ["miller", "Miller–Orr — giới hạn tiền mặt"]]),
    FP.num("d", "Nhu cầu cả kỳ (hàng hóa / tiền chi)", 2000), FP.num("s", "Chi phí mỗi lần đặt hàng / chuyển đổi", 1),
    FP.num("h", "Chi phí lưu kho 1 đơn vị / năm (EOQ)", 2.25), FP.rate("i", "Lãi suất cơ hội cả kỳ (Baumol) / mỗi ngày (Miller–Orr)", 8),
    FP.num("lo", "Giới hạn dưới L (Miller–Orr)", 100), FP.num("sp", "Khoảng dao động (Miller–Orr; 0 = tính từ phương sai)", 900),
    { ...FP.num("var", "Phương sai dòng tiền ròng mỗi ngày (Miller–Orr)", 0), opt: true }],
  expect: [[0, 42.163702, 0.000001]], src: "CCHN-QLQ",
  solve(v, S) {
    if (v.model === "miller") {
      let sp = v.sp;
      if (!(sp > 0)) {
        if (!(v.s > 0 && v.var > 0 && v.i > 0)) S.fail("Nhập khoảng dao động, hoặc chi phí chuyển đổi, phương sai và lãi suất ngày lớn hơn 0.");
        sp = 3 * Math.cbrt(0.75 * v.s * v.var / v.i);
        S.raw(`${T("Khoảng dao động")} = 3 × (¾ × F × σ² / i)^(1/3) = 3 × (¾ × ${S.f(v.s)} × ${S.f(v.var)} / ${S.p(v.i, 4)})^(1/3) = ${S.f(sp, 2)}`);
      }
      const z = v.lo + sp / 3, hi = v.lo + sp;
      S.raw(`Z = L + ${T("khoảng dao động")} / 3 = ${S.f(v.lo)} + ${S.f(sp)} / 3 = ${S.f(z, 2)};  H = L + ${T("khoảng dao động")} = ${S.f(hi, 2)}`);
      S.step("Số dư chạm H ⇒ mua chứng khoán đưa về Z; chạm L ⇒ bán chứng khoán đưa về Z.");
      return [R("Số dư tiền mục tiêu Z", z, 2), R("Giới hạn trên H", hi, 2), R("Số dư tiền bình quân (4Z − L)/3", (4 * z - v.lo) / 3, 2)];
    }
    const h = v.model === "eoq" ? v.h : v.i;
    if (!(v.d > 0 && v.s > 0 && h > 0)) S.fail("Nhu cầu, chi phí mỗi lần và chi phí lưu giữ / lãi suất phải lớn hơn 0.");
    const q = Math.sqrt(2 * v.d * v.s / h), n = v.d / q, cost = n * v.s + q / 2 * h;
    S.raw(`Q* = √(2 × D × S / ${v.model === "eoq" ? "H" : "i"}) = √(2 × ${S.f(v.d)} × ${S.f(v.s)} / ${v.model === "eoq" ? S.f(h) : S.p(h)}) = ${S.f(q, 2)}`);
    S.raw(`${T("Số lần")} = D / Q* = ${S.f(n, 2)};  ${T("Tổng chi phí")} = (D / Q*) × S + (Q* / 2) × ${v.model === "eoq" ? "H" : "i"} = ${S.f(cost, 2)}`);
    S.step("Q* tỷ lệ với √S: chi phí mỗi lần tăng gấp đôi ⇒ Q* tăng √2 ≈ 41%.");
    return [R(v.model === "eoq" ? "Lượng đặt hàng tối ưu Q*" : "Tiền mặt mỗi lần chuyển đổi Q*", q, 2), R("Số lần đặt hàng / chuyển đổi", n, 2), R("Tổng chi phí", cost, 2)];
  },
}, {
  id: "adv-cash-cycle-trade-credit", tab: "advise", title: "Chu kỳ chuyển đổi tiền mặt & chi phí tín dụng thương mại",
  kw: "chu ky chuyen doi tien mat ccc vong quay hang ton kho ky thu tien ky tra tien chi phi tin dung thuong mai chiet khau thanh toan 2/10 net 30",
  fields: [FP.num("it", "Vòng quay hàng tồn kho (lần/năm)", 8), FP.num("dso", "Kỳ thu tiền bình quân (ngày)", 45), FP.num("dpo", "Kỳ trả tiền bình quân (ngày)", 30),
    FP.rate("disc", "Tỷ lệ chiết khấu thanh toán d", 3), FP.num("dd", "Số ngày được hưởng chiết khấu", 10), FP.num("net", "Thời hạn thanh toán (net)", 45), FP.num("yr", "Số ngày / năm", 360)],
  expect: [[0, 60, 1e-9], [1, 0.318115, 0.000001]], src: "CCHN-QLQ",
  solve(v, S) {
    if (!(v.it > 0 && v.yr > 0 && v.net > v.dd && v.disc >= 0 && v.disc < 1)) S.fail("Vòng quay HTK > 0, thời hạn thanh toán phải dài hơn số ngày chiết khấu, tỷ lệ chiết khấu trong [0; 100%).");
    const dio = v.yr / v.it, ccc = dio + v.dso - v.dpo, k = v.disc / (1 - v.disc), per = v.yr / (v.net - v.dd), cost = k * per, ear = (1 + k) ** per - 1;
    S.raw(`CCC = ${S.f(v.yr)} / ${S.f(v.it)} + ${S.f(v.dso)} − ${S.f(v.dpo)} = ${S.f(dio, 2)} + ${S.f(v.dso)} − ${S.f(v.dpo)} = ${S.f(ccc, 2)}`);
    S.raw(`${T("Chi phí tín dụng thương mại")} = d / (1 − d) × ${S.f(v.yr)} / (${S.f(v.net)} − ${S.f(v.dd)}) = ${S.f(k, 6)} × ${S.f(per, 4)} = ${S.p(cost)}`);
    S.raw(`EAR = (1 + ${S.f(k, 6)})^${S.f(per, 4)} − 1 = ${S.p(ear)}`);
    S.step("Chi phí bỏ chiết khấu cao hơn lãi vay ngân hàng ⇒ nên vay để trả sớm, hưởng chiết khấu.");
    return [R("Chu kỳ chuyển đổi tiền mặt (ngày)", ccc, 2), RP("Chi phí tín dụng thương mại (đơn)", cost), RP("Chi phí tín dụng thương mại (EAR)", ear)];
  },
}, {
  id: "adv-ma-total-assets", tab: "advise", title: "Tổng tài sản sau M&A / hợp nhất",
  kw: "tong tai san sau sap nhap hop nhat m&a mua lai cong ty con lien doanh hop nhat theo ty le gia phi loi the thuong mai",
  fields: [FP.sel("mode", "Cách hợp nhất", "prop", [["prop", "Theo tỷ lệ sở hữu (liên doanh)"], ["full", "Toàn bộ (công ty con / sáp nhập)"]]),
    FP.sel("pay", "Bên mua thanh toán bằng", "cash", [["cash", "Tiền / tài sản"], ["shares", "Phát hành cổ phiếu"]]),
    FP.num("ta", "Tổng tài sản bên mua trước giao dịch", 10), FP.num("tb", "Tổng tài sản bên bị mua (giá trị hợp lý)", 5),
    FP.rate("own", "Tỷ lệ sở hữu", 50), FP.num("cost", "Giá phí mua (số đã trả)", 1), FP.num("gw", "Lợi thế thương mại ghi nhận (0 nếu đề không cho)", 0)],
  expect: [[0, 11.5, 1e-9]], src: ["CCHN-PTTC", "CCHN-MGCK"],
  solve(v, S) {
    if (!(v.ta >= 0 && v.tb >= 0 && v.own > 0 && v.own <= 1 && v.cost >= 0 && v.gw >= 0)) S.fail("Tài sản, giá phí, lợi thế thương mại không âm; tỷ lệ sở hữu trong (0; 100%].");
    const cash = v.pay === "cash" ? v.cost : 0, k = v.mode === "prop" ? v.own : 1;
    if (cash > v.ta) S.fail("Số tiền trả không thể lớn hơn tổng tài sản bên mua.");
    const tot = v.ta - cash + k * v.tb + v.gw;
    S.step(v.pay === "cash" ? "Tiền trả cho bên bán rời khỏi tài sản bên mua; khoản đầu tư được thay bằng tài sản của bên bị mua." : "Trả bằng cổ phiếu mới phát hành ⇒ tài sản bên mua không giảm, vốn chủ sở hữu tăng.");
    S.step(v.mode === "prop" ? "Hợp nhất theo tỷ lệ: chỉ cộng phần tài sản tương ứng tỷ lệ sở hữu." : "Hợp nhất toàn bộ: cộng 100% tài sản bên bị mua; phần không sở hữu ghi lợi ích cổ đông không kiểm soát bên nguồn vốn.");
    S.raw(`${T("Tổng tài sản sau hợp nhất")} = ${S.f(v.ta)} − ${S.f(cash)} + ${S.p(k)} × ${S.f(v.tb)} + ${S.f(v.gw)} = ${S.f(tot, 2)}`);
    return [R("Tổng tài sản sau hợp nhất", tot, 2), R("Tài sản bên bị mua được cộng vào", k * v.tb, 2)];
  },
});
;
// --- js/calcs/bond-duration-and-horizon-return-calculators.js ---
// Bond exercises: accrued interest, duration/convexity, price change, portfolio duration, reinvestment, horizon return, spot rates.
Calc.add({
  id: "bond-accrued", tab: "bond", title: "Lãi tích gộp (lãi dồn tích)", kw: "accrued interest lai tich gop actual 30/360",
  fields: [FP.face(100000), FP.coupon(6), FP.freq(2), { k: "d0", label: "Ngày trả lãi liền trước", type: "date", def: "01/03/2025" },
    { k: "d1", label: "Ngày thanh toán (giao dịch)", type: "date", def: "20/05/2025" }, { k: "d2", label: "Ngày trả lãi kế tiếp", type: "date", def: "01/09/2025" }],
  expect: [[0, 1304.35, 0.01], [1, 1316.67, 0.01]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.d0 < v.d1 && v.d1 <= v.d2)) S.fail("Ngày phải theo thứ tự: trả lãi trước < thanh toán ≤ trả lãi kế tiếp.");
    const c = v.face * v.cr / +v.m, t = v.d1 - v.d0, T = v.d2 - v.d0, t3 = Num.days360(v.d0, v.d1), T3 = Num.days360(v.d0, v.d2);
    S.step("Coupon mỗi kỳ C = {f} × {cr} / {m} = {c}", { f: S.f(v.face), cr: S.p(v.cr), m: v.m, c: S.f(c, 2) });
    S.step("Ngày thực tế/ngày thực tế: t = {t} ngày, T = {T} ngày ⇒ AI = t/T × C = {a}", { t, T, a: S.f(t / T * c, 2) });
    S.step("Quy ước 30/360: t = {t} ngày, T = {T} ngày ⇒ AI = {a}", { t: t3, T: T3, a: S.f(t3 / T3 * c, 2) });
    S.step("Giá thanh toán (giá bẩn) = giá yết (giá sạch) + AI.");
    return [R("Lãi tích gộp (thực tế/thực tế)", t / T * c, 2), R("Lãi tích gộp (30/360)", t3 / T3 * c, 2), R("Số ngày t", t, 0)];
  },
}, {
  id: "bond-duration", tab: "bond", title: "Duration (D, MD) & độ lồi", kw: "duration macaulay modified md convexity do loi",
  fields: [FP.face(1000), FP.coupon(8), FP.yld(10, "Lợi suất đáo hạn / năm"), FP.years(3), FP.freq(1)],
  expect: [[1, 2.525, 0.0005], [0, 2.777, 0.0005]], src: ["PT-DT-CK", "QLQ", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, d = Bond.duration(v.face, v.cr, v.y, v.years, m);
    S.step("Bảng dòng tiền (r = {r}/kỳ):", { r: S.p(d.r, 4) });
    for (const x of d.rows) S.raw(`t = ${x.t}: CF = ${S.f(x.cf, 2)};  PV = ${S.f(x.pv, 2)};  t × PV = ${S.f(x.t * x.pv, 2)}`);
    S.raw(`P = Σ PV = ${S.f(d.p, 2)}`);
    S.step("D = Σ(t × PV) / P{per} = {d} năm", { per: m > 1 ? " / " + m : "", d: S.f(d.mac, 4) });
    S.step("MD = D / (1 + y/m) = {d} / {k} = {md}", { d: S.f(d.mac, 4), k: S.f(1 + d.r, 6), md: S.f(d.mod, 4) });
    S.step("Độ lồi K = Σ t(t + 1) × PV / [P × (1 + r)² × m²] = {k}", { k: S.f(d.conv, 4) });
    return [R("Duration Macaulay D (năm)", d.mac, 4), R("Duration điều chỉnh MD", d.mod, 4), R("Độ lồi K", d.conv, 4), R("Giá trái phiếu", d.p, 2)];
  },
}, {
  id: "bond-price-change", tab: "bond", title: "% thay đổi giá theo duration & độ lồi", kw: "duration convexity bien dong gia diem co ban bp",
  fields: [FP.num("dur", "Duration", 2.857), FP.sel("kind", "Loại duration đã cho", "mac", [["mac", "Macaulay D"], ["mod", "Điều chỉnh MD"]]),
    FP.yld(6, "Lợi suất hiện tại / năm (để đổi D → MD)"), FP.freq(1), FP.num("conv", "Độ lồi K (tuỳ chọn)", "", { opt: true }), FP.num("bp", "Lợi suất thay đổi (điểm cơ bản, âm nếu giảm)", 50)],
  expect: [[0, -0.01348, 0.00005]], src: ["PT-DT-CK", "QLQ", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const md = v.kind === "mod" ? v.dur : v.dur / (1 + v.y / +v.m), dy = v.bp / 10000;
    if (v.kind === "mac") S.step("MD = D / (1 + y/m) = {d} / {k} = {md}", { d: S.f(v.dur), k: S.f(1 + v.y / +v.m, 6), md: S.f(md, 4) });
    let ch = -md * dy;
    S.raw(`−MD × Δy = −${S.f(md, 4)} × ${S.f(dy, 6)} = ${S.p(ch, 4)}`);
    if (Number.isFinite(v.conv)) {
      const add = 0.5 * v.conv * dy * dy;
      S.raw(`+ ½ × K × Δy² = ${S.f(0.5)} × ${S.f(v.conv)} × ${S.f(dy, 6)}² = +${S.p(add, 4)}`);
      ch += add;
    }
    S.step("% thay đổi giá ≈ {x} (lợi suất tăng thì giá giảm).", { x: S.p(ch) });
    return [RP("% thay đổi giá ước tính", ch), R("MD", md, 4)];
  },
}, {
  id: "bond-portfolio-duration", tab: "bond", title: "Duration danh mục trái phiếu", kw: "duration danh muc portfolio",
  fields: [FP.list("vals", "Giá trị thị trường từng trái phiếu", [20, 50, 30]), FP.list("durs", "Duration D từng trái phiếu (năm)", [3, 6, 8]),
    FP.yld(7, "Lợi suất hiện tại / năm"), FP.num("bp", "Lợi suất thay đổi (điểm cơ bản)", 50)],
  expect: [[0, -0.02804, 0.00005]], src: ["PT-DT-CK", "QLQ", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.vals.length !== v.durs.length) S.fail("Hai danh sách phải cùng số phần tử.");
    const tot = v.vals.reduce((a, b) => a + b, 0), D = v.vals.reduce((s, x, i) => s + x / tot * v.durs[i], 0), md = D / (1 + v.y), ch = -md * v.bp / 10000;
    S.raw("D_P = Σ wᵢ × Dᵢ = " + v.vals.map((x, i) => `${S.f(x / tot, 4)} × ${S.f(v.durs[i])}`).join(" + ") + ` = ${S.f(D, 4)}`);
    S.raw(`MD = ${S.f(D, 4)} / ${S.f(1 + v.y, 4)} = ${S.f(md, 4)};  ΔP/P ≈ −MD × Δy = ${S.p(ch)}`);
    return [RP("% thay đổi giá trị danh mục", ch), R("Duration danh mục D", D, 4), R("MD danh mục", md, 4)];
  },
}, {
  id: "bond-reinvest", tab: "bond", title: "Coupon + lãi trên lãi (tái đầu tư)", kw: "tai dau tu lai tren lai reinvestment interest on interest",
  fields: [FP.face(1000), FP.coupon(8), FP.freq(2), FP.years(10, "Số năm nhận coupon"), FP.rate("rr", "Lãi suất tái đầu tư / năm", 9)],
  expect: [[0, 1254.86, 0.01]], src: ["PT-DT-CK", "QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, n = Bond.periods(v.years, m), c = v.face * v.cr / m, r = v.rr / m, tot = Fin.annuityFV(c, r, n);
    S.raw(`C = ${S.f(c, 2)}; r = ${S.p(r, 4)}; n = ${n}`);
    S.raw(`C × [(1 + r)^n − 1] / r = ${S.f(c, 2)} × [${S.f(1 + r, 6)}^${n} − 1] / ${S.f(r, 6)} = ${S.f(tot, 2)}`);
    S.step("Lãi trên lãi = {t} − {n} × {c} = {ii}", { t: S.f(tot, 2), n, c: S.f(c, 2), ii: S.f(tot - n * c, 2) });
    return [R("Tổng coupon + lãi trên lãi", tot, 2), R("Lãi trên lãi", tot - n * c, 2), R("Tổng coupon", n * c, 2)];
  },
}, {
  id: "bond-horizon-return", tab: "bond", title: "Tổng lợi tức kỳ đầu tư", kw: "total return horizon tong loi tuc ky dau tu",
  fields: [FP.face(1000), FP.coupon(7), FP.freq(2), FP.price(900, "Giá mua"), FP.num("h", "Kỳ đầu tư (năm)", 4), FP.rate("rr", "Lãi suất tái đầu tư / năm", 5),
    FP.num("left", "Số năm còn lại khi bán (0 = giữ đến đáo hạn)", 11), FP.yld(8, "Lợi suất yêu cầu khi bán / năm")],
  expect: [[0, 0.0804, 0.0001], [1, 927.74, 0.01]], src: ["PT-DT-CK", "QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, n = Bond.periods(v.h, m), c = v.face * v.cr / m, cpn = Fin.annuityFV(c, v.rr / m, n);
    const sale = v.left > 0 ? Bond.price(v.face, v.cr, v.y, v.left, m).p : v.face;
    S.step("1) Coupon + lãi trên lãi = C × [(1 + r)^n − 1]/r = {x}", { x: S.f(cpn, 2) });
    S.step(v.left > 0 ? "2) Giá bán dự kiến = PV dòng tiền còn lại chiết khấu ở {y} = {p}" : "2) Giữ đến đáo hạn: nhận mệnh giá {p}", { y: S.p(v.y), p: S.f(sale, 2) });
    const tot = cpn + sale, r = (tot / v.p) ** (1 / n) - 1;
    S.step("3) Tổng giá trị cuối kỳ = {t}; lợi tức mỗi kỳ = ({t} / {p})^(1/{n}) − 1 = {r}", { t: S.f(tot, 2), p: S.f(v.p), n, r: S.p(r, 4) });
    if (m > 1) S.step("Tính theo năm = {r} × {m} = {y} (lợi suất thực năm {e})", { r: S.p(r, 4), m, y: S.p(r * m), e: S.p((1 + r) ** m - 1) });
    return [RP("Tổng lợi tức kỳ đầu tư (năm)", r * m), R("Giá bán dự kiến", sale, 2), R("Coupon + lãi trên lãi", cpn, 2), R("Tổng giá trị cuối kỳ", tot, 2)];
  },
}, {
  id: "bond-spot-price", tab: "bond", title: "Định giá theo lãi suất giao ngay", kw: "spot rate giao ngay khong chenh lech arbitrage",
  fields: [FP.face(100000), FP.coupon(5), FP.list("spots", "Lãi suất giao ngay kỳ hạn 1, 2, … năm (%)", [4, 5.5])],
  expect: [[0, 99145.19, 0.01]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const c = v.face * v.cr, n = v.spots.length;
    let p = 0;
    v.spots.forEach((z, i) => {
      const cf = c + (i === n - 1 ? v.face : 0), pv = cf / (1 + z / 100) ** (i + 1);
      p += pv; S.raw(`${S.f(cf, 2)} / ${S.f(1 + z / 100, 6)}^${i + 1} = ${S.f(pv, 2)}`);
    });
    S.raw(`P = ${S.f(p, 2)}`);
    return [R("Giá trái phiếu", p, 2)];
  },
}, {
  id: "bond-required-yield", tab: "bond", title: "Lãi suất yêu cầu & chênh lệch G/I", kw: "lai suat yeu cau muc bu rui ro g-spread i-spread",
  fields: [FP.rate("base", "Lãi suất cơ bản", 3.2), FP.list("prem", "Các mức bù rủi ro (%)", [1.5, 0.8, 0.7, 0.5, 0]),
    FP.num("ytm", "YTM trái phiếu (%, tuỳ chọn)", "", { opt: true }), FP.num("gov", "Lợi suất TP kho bạc (%, tuỳ chọn)", "", { opt: true }), FP.num("swap", "Lãi suất hoán đổi (%, tuỳ chọn)", "", { opt: true })],
  expect: [[0, 0.067, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const r = v.base + v.prem.reduce((a, b) => a + b, 0) / 100, out = [RP("Lãi suất yêu cầu", r)];
    S.raw(`${S.p(v.base)} + ` + v.prem.map(x => S.f(x) + "%").join(" + ") + ` = ${S.p(r)}`);
    if (Number.isFinite(v.ytm) && Number.isFinite(v.gov)) { out.push(RP("Chênh lệch G", (v.ytm - v.gov) / 100)); S.step("Chênh lệch G = YTM − lợi suất TP kho bạc = {x}", { x: S.p((v.ytm - v.gov) / 100) }); }
    if (Number.isFinite(v.ytm) && Number.isFinite(v.swap)) { out.push(RP("Chênh lệch I", (v.ytm - v.swap) / 100)); S.step("Chênh lệch I = YTM − lãi suất hoán đổi = {x}", { x: S.p((v.ytm - v.swap) / 100) }); }
    return out;
  },
});
;
// --- js/calcs/bond-pricing-and-yield-calculators.js ---
// Bond exercises: price, YTM (exact + approximate), YTC, current yield, zero-coupon, quotes, floating / convertible.
Calc.add({
  id: "bond-price", tab: "bond", title: "Giá trái phiếu có coupon", kw: "dinh gia trai phieu price coupon",
  fields: [FP.face(100000), FP.coupon(10), FP.yld(8), FP.years(4), FP.freq(2)],
  expect: [[0, 106733, 1]], src: ["PT-DT-CK", "QLQ", "CBTTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, b = Bond.price(v.face, v.cr, v.y, v.years, m);
    S.step("Số kỳ n = {y} × {m} = {n}; coupon mỗi kỳ C = M × c / m = {c}; lợi suất mỗi kỳ r = {yy} / {m} = {r}",
      { y: S.f(v.years), m, n: b.n, c: S.f(b.c), yy: S.p(v.y), r: S.p(b.r, 4) });
    S.raw("P = C × [1 − (1 + r)^−n] / r + M / (1 + r)^n");
    S.raw(`P = ${S.f(b.c)} × [1 − ${S.f(1 + b.r, 6)}^−${b.n}] / ${S.f(b.r, 6)} + ${S.f(v.face)} / ${S.f(1 + b.r, 6)}^${b.n}`);
    S.raw(`P = ${S.f(b.pvC, 2)} + ${S.f(b.pvF, 2)} = ${S.f(b.p, 2)}`);
    S.step(b.p > v.face ? "Lợi suất < coupon ⇒ trái phiếu bán cao hơn mệnh giá (premium)." : b.p < v.face ? "Lợi suất > coupon ⇒ trái phiếu bán dưới mệnh giá (chiết khấu)." : "Lợi suất = coupon ⇒ giá bằng mệnh giá.");
    return [R("Giá trái phiếu", b.p, 2), R("PV các khoản coupon", b.pvC, 2), R("PV mệnh giá", b.pvF, 2)];
  },
}, {
  id: "bond-ytm", tab: "bond", title: "Lợi suất đáo hạn YTM", kw: "ytm loi suat dao han bey",
  fields: [FP.face(1000), FP.coupon(8), FP.price(920), FP.years(5), FP.freq(1)],
  expect: [[0, 0.1012, 0.0001]], src: ["PT-DT-CK", "QLQ", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, r = Bond.yieldOf(v.p, v.face, v.cr, v.years, m);
    if (!r) S.fail("Không tìm được lợi suất với giá này.");
    S.step("Giải phương trình {p} = Σ C/(1 + r)^t + M/(1 + r)^n với C = {c}, n = {n} kỳ (thử dần / nội suy).", { p: S.f(v.p), c: S.f(r.c), n: r.n });
    S.step("Lợi suất mỗi kỳ r = {r}", { r: S.p(r.r, 4) });
    if (m > 1) S.step("YTM năm theo quy ước tương đương trái phiếu (BEY) = r × {m} = {y}; lợi suất thực năm = (1 + r)^{m} − 1 = {e}", { m, y: S.p(r.y), e: S.p(r.eff) });
    S.step("Lợi suất hiện hành CY = coupon năm / giá = {c} / {p} = {cy}", { c: S.f(v.face * v.cr), p: S.f(v.p), cy: S.p(v.face * v.cr / v.p) });
    return [RP("YTM (năm)", r.y), RP("Lợi suất mỗi kỳ", r.r, 4), RP("Lợi suất thực năm (EAR)", r.eff), RP("Lợi suất hiện hành", v.face * v.cr / v.p)];
  },
}, {
  id: "bond-ytm-approx", tab: "bond", title: "YTM xấp xỉ (công thức nhanh)", kw: "ytm xap xi gan dung approximate",
  fields: [FP.face(1000), FP.coupon(10), FP.price(1080), FP.years(8)],
  expect: [[0, 0.0865, 0.0001]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const c = v.face * v.cr, y = (c + (v.face - v.p) / v.years) / ((v.face + v.p) / 2);
    S.raw("YTM ≈ [C + (M − P) / n] / [(M + P) / 2]");
    S.raw(`YTM ≈ [${S.f(c)} + (${S.f(v.face)} − ${S.f(v.p)}) / ${S.f(v.years)}] / [(${S.f(v.face)} + ${S.f(v.p)}) / 2] = ${S.p(y)}`);
    return [RP("YTM xấp xỉ", y)];
  },
}, {
  id: "bond-ytc", tab: "bond", title: "Lợi suất đến khi mua lại YTC", kw: "ytc callable mua lai",
  fields: [FP.face(1000), FP.coupon(9), FP.price(1050), FP.years(3, "Số năm đến ngày được mua lại"), FP.num("call", "Giá mua lại", 1030), FP.freq(1)],
  expect: [[0, 0.0798, 0.0001]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, r = Bond.yieldOf(v.p, v.face, v.cr, v.years, m, v.call);
    if (!r) S.fail("Không tìm được lợi suất với giá này.");
    S.step("Giải {p} = Σ C/(1 + r)^t + Giá mua lại/(1 + r)^n với C = {c}, n = {n}, giá mua lại = {call}", { p: S.f(v.p), c: S.f(r.c), n: r.n, call: S.f(v.call) });
    S.step("r = {r} mỗi kỳ ⇒ YTC năm = {y}", { r: S.p(r.r, 4), y: S.p(r.y) });
    return [RP("YTC (năm)", r.y), RP("Lợi suất mỗi kỳ", r.r, 4)];
  },
}, {
  id: "bond-current-yield", tab: "bond", title: "Lợi suất hiện hành (CY)", kw: "current yield loi suat hien hanh yet gia phan tram",
  fields: [FP.face(1000000), FP.coupon(7.5), FP.rate("pp", "Giá yết theo % mệnh giá", 95.5)],
  expect: [[0, 0.0785, 0.0001]], src: ["PT-DT-CK", "CBTTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const p = v.face * v.pp, c = v.face * v.cr;
    S.step("Giá = {pp} × {f} = {p}; coupon năm = {c}", { pp: S.p(v.pp), f: S.f(v.face), p: S.f(p), c: S.f(c) });
    S.raw(`CY = ${S.f(c)} / ${S.f(p)} = ${S.p(c / p)}`);
    return [RP("Lợi suất hiện hành", c / p), R("Giá trái phiếu", p, 2)];
  },
}, {
  id: "bond-zero", tab: "bond", title: "Trái phiếu zero coupon", kw: "zero coupon chiet khau khong tra lai",
  fields: [FP.sel("mode", "Tìm", "y", [["y", "Lợi suất từ giá"], ["p", "Giá từ lợi suất"]]), FP.face(1000000), FP.num("p", "Giá (khi tìm lợi suất)", 790000), FP.yld(6.8, "Lợi suất (khi tìm giá)"), FP.years(4), FP.freq(1)],
  expect: [[0, 0.0607, 0.0001]], src: ["PT-DT-CK", "QLQ", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, n = Bond.periods(v.years, m);
    if (v.mode === "p") {
      const p = v.face / (1 + v.y / m) ** n;
      S.raw(`P = M / (1 + y/m)^(n·m) = ${S.f(v.face)} / ${S.f(1 + v.y / m, 6)}^${n} = ${S.f(p, 2)}`);
      return [R("Giá trái phiếu", p, 2)];
    }
    const r = (v.face / v.p) ** (1 / n) - 1;
    S.raw(`r = (M / P)^(1/${n}) − 1 = (${S.f(v.face)} / ${S.f(v.p)})^(1/${n}) − 1 = ${S.p(r, 4)}`);
    if (m > 1) S.step("Lợi suất năm = r × {m} = {y}", { m, y: S.p(r * m) });
    return [RP("Lợi suất (năm)", r * m), RP("Lợi suất mỗi kỳ", r, 4)];
  },
}, {
  id: "bond-quote-32", tab: "bond", title: "Giá yết kiểu Mỹ (phần 32)", kw: "98-24 32nds quote",
  fields: [FP.num("whole", "Phần nguyên (% mệnh giá)", 98), FP.num("t32", "Số phần 1/32", 24), FP.face(1000)],
  expect: [[0, 987.5, 0.001]], src: "QLQ",
  solve(v, S) {
    const pct = v.whole + v.t32 / 32;
    S.raw(`${S.f(v.whole)}-${S.f(v.t32)} = ${S.f(v.whole)} + ${S.f(v.t32)}/32 = ${S.f(pct, 5)}%`);
    return [R("Giá trái phiếu", v.face * pct / 100, 2)];
  },
}, {
  id: "bond-floating-coupon", tab: "bond", title: "Coupon thả nổi", kw: "floating tha noi tham chieu bien do",
  fields: [FP.face(100000), FP.rate("ref", "Lãi suất tham chiếu / năm", 6.2), FP.rate("mg", "Biên độ / năm", 3.5), FP.freq(2)],
  expect: [[0, 4850, 0.01]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const cr = v.ref + v.mg, c = v.face * cr / +v.m;
    S.raw(`c = ${S.p(v.ref)} + ${S.p(v.mg)} = ${S.p(cr)};  C = ${S.f(v.face)} × ${S.p(cr)} / ${v.m} = ${S.f(c, 2)}`);
    return [R("Tiền lãi mỗi kỳ", c, 2), RP("Lãi suất coupon năm", cr)];
  },
}, {
  id: "bond-convertible", tab: "bond", title: "Trái phiếu chuyển đổi", kw: "chuyen doi convertible ty le gia tri",
  fields: [FP.face(100000), FP.num("cp", "Giá chuyển đổi / cổ phiếu", 25000), FP.num("s", "Thị giá cổ phiếu", 28000), FP.num("bp", "Giá trái phiếu (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 112000, 0.01], [1, 4, 0]], src: ["PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const ratio = v.face / v.cp, cv = ratio * v.s, out = [R("Giá trị chuyển đổi", cv, 2), R("Tỷ lệ chuyển đổi (cổ phiếu)", ratio, 4)];
    S.raw(`CR = ${S.f(v.face)} / ${S.f(v.cp)} = ${S.f(ratio)};  CV = ${S.f(v.s)} × ${S.f(ratio)} = ${S.f(cv, 2)}`);
    if (Number.isFinite(v.bp)) {
      const prem = v.bp / cv - 1;
      S.step("Mức bù chuyển đổi = giá trái phiếu / giá trị chuyển đổi − 1 = {x}", { x: S.p(prem) });
      out.push(RP("Mức bù chuyển đổi", prem));
    }
    return out;
  },
});
;
// --- js/calcs/capm-and-fund-performance-calculators.js ---
// CAPM / SML verdict, portfolio performance (Sharpe, Treynor, Jensen alpha, abnormal return), prospect-theory value.
Calc.add({
  id: "capm", tab: "risk", title: "CAPM & đường SML", kw: "capm sml muc sinh loi yeu cau dinh gia thap",
  fields: [FP.rate("rf", "Lãi suất phi rủi ro Rf", 5), FP.num("beta", "Beta β", 1.3), FP.sel("mk", "Số liệu thị trường là", "rm", [["rm", "Lợi suất thị trường Rm"], ["mrp", "Mức bù rủi ro thị trường"]]),
    FP.rate("mv", "Giá trị (%)", 12), FP.num("er", "Lợi suất dự báo của CP (%, tuỳ chọn)", "", { opt: true })],
  expect: [[0, 0.141, 1e-9]], src: ["PT-DT-CK", "QLQ", "CBTTCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const mrp = v.mk === "rm" ? v.mv - v.rf : v.mv, r = v.rf + v.beta * mrp, out = [RP("Mức sinh lời yêu cầu", r)];
    S.raw(`E(Ri) = Rf + β × (Rm − Rf) = ${S.p(v.rf)} + ${S.f(v.beta)} × ${S.p(mrp)} = ${S.p(r)}`);
    if (Number.isFinite(v.er)) {
      const e = v.er / 100, txt = e > r ? T("Nằm trên SML — bị định giá thấp, nên mua") : e < r ? T("Nằm dưới SML — bị định giá cao, nên bán") : T("Nằm trên SML — định giá hợp lý");
      S.step("So sánh lợi suất dự báo {e} với yêu cầu {r}: {t}", { e: S.p(e), r: S.p(r), t: txt });
      out.push(RT("Kết luận", txt), RP("Alpha", e - r));
    }
    return out;
  },
}, {
  id: "perf-ratios", tab: "risk", title: "Sharpe, Treynor, Jensen alpha", kw: "sharpe treynor jensen alpha hieu qua danh muc quy",
  fields: [FP.rate("rp", "Lợi suất danh mục Rp", 14), FP.rate("rf", "Lãi suất phi rủi ro Rf", 4), FP.rate("sd", "Độ lệch chuẩn σp", 6), FP.num("beta", "Beta βp", 1.2), FP.rate("rm", "Lợi suất thị trường Rm", 10)],
  expect: [[0, 1 + 2 / 3, 1e-9], [2, 0.028, 1e-9]], src: ["CBTTCK", "QLQ", "PL-CK-TTCK", "PT-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const ex = v.rp - v.rf, sh = ex / v.sd, tr = ex / v.beta, a = v.rp - (v.rf + v.beta * (v.rm - v.rf));
    S.raw(`Sharpe = (Rp − Rf) / σp = ${S.p(ex)} / ${S.p(v.sd)} = ${S.f(sh, 4)}`);
    S.raw(`Treynor = (Rp − Rf) / βp = ${S.p(ex)} / ${S.f(v.beta)} = ${S.p(tr)}`);
    S.raw(`α = Rp − [Rf + βp(Rm − Rf)] = ${S.p(v.rp)} − ${S.p(v.rf + v.beta * (v.rm - v.rf))} = ${S.p(a)}`);
    S.step("α > 0: danh mục vượt trội so với mức CAPM yêu cầu; dùng α làm suất sinh lợi bất thường khi nghiên cứu sự kiện.");
    return [R("Sharpe", sh, 4), RP("Treynor", tr), RP("Jensen alpha / lợi suất bất thường", a)];
  },
}, {
  id: "prospect", tab: "risk", title: "Lý thuyết triển vọng (ngại thua lỗ)", kw: "ly thuyet trien vong ngai thua lo prospect loss aversion",
  fields: [FP.rate("p", "Xác suất lãi", 50), FP.num("gain", "Khoản lãi", 100), FP.num("loss", "Khoản lỗ (số dương)", 60), FP.num("lam", "Hệ số ngại lỗ λ", 2.5)],
  expect: [[0, -25, 1e-9], [1, 20, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const ev = v.p * v.gain - (1 - v.p) * v.loss, pv = v.p * v.gain - (1 - v.p) * v.lam * v.loss;
    S.raw(`EV = ${S.f(v.p)} × ${S.f(v.gain)} − ${S.f(1 - v.p)} × ${S.f(v.loss)} = ${S.f(ev, 2)}`);
    S.raw(`V = ${S.f(v.p)} × ${S.f(v.gain)} − ${S.f(1 - v.p)} × ${S.f(v.lam)} × ${S.f(v.loss)} = ${S.f(pv, 2)}`);
    return [R("Giá trị triển vọng", pv, 2), R("Giá trị kỳ vọng", ev, 2), RT("Kết luận", pv < 0 ? T("Từ chối cơ hội") : T("Chấp nhận cơ hội"))];
  },
}, {
  id: "perf-ir-roy", tab: "risk", title: "Hệ số thông tin (IR) & hệ số an toàn Roy", kw: "information ratio he so thong tin tracking error sai so theo doi roy safety first an toan muc loi suat toi thieu",
  fields: [FP.rate("rp", "Lợi suất danh mục Rp", 12), FP.rate("rb", "Lợi suất danh mục chuẩn Rb", 10), FP.rate("te", "Sai số theo dõi (tracking error)", 4),
    FP.rate("sp", "Độ lệch chuẩn danh mục σp", 16), FP.rate("rl", "Lợi suất tối thiểu chấp nhận RL", 4)],
  expect: [[0, 0.5, 1e-9], [1, 0.5, 1e-9]], src: "CCHN-QLQ",
  solve(v, S) {
    if (!v.te || !v.sp) S.fail("Sai số theo dõi và độ lệch chuẩn phải khác 0.");
    const ir = (v.rp - v.rb) / v.te, roy = (v.rp - v.rl) / v.sp;
    S.raw(`IR = (Rp − Rb) / TE = (${S.p(v.rp)} − ${S.p(v.rb)}) / ${S.p(v.te)} = ${S.f(ir, 4)}`);
    S.raw(`SFR = (E(Rp) − RL) / σp = (${S.p(v.rp)} − ${S.p(v.rl)}) / ${S.p(v.sp)} = ${S.f(roy, 4)}`);
    S.step("IR đo lợi suất vượt chuẩn trên mỗi đơn vị rủi ro chủ động; theo tiêu chí Roy chọn danh mục có SFR cao nhất (xác suất rơi dưới RL thấp nhất).");
    return [R("Hệ số thông tin IR", ir, 4), R("Hệ số an toàn Roy (SFR)", roy, 4)];
  },
});
;
// --- js/calcs/capm-reverse-cml-and-portfolio-return-calculators.js ---
// CAPM solved backwards (beta, year-end price), CML / CAL mix with the risk-free asset, value-weighted portfolio return.
Calc.add({
  id: "capm-beta", tab: "risk", title: "CAPM: tính ngược hệ số beta", kw: "capm tinh nguoc beta danh muc",
  fields: [FP.rate("er", "Mức sinh lời kỳ vọng E(Ri)", 15), FP.rate("rf", "Lãi suất phi rủi ro Rf", 5), FP.rate("rm", "Lợi suất thị trường Rm", 12)],
  expect: [[0, 10 / 7, 1e-9]], src: ["PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.rm === v.rf) S.fail("Rm phải khác Rf.");
    const b = (v.er - v.rf) / (v.rm - v.rf);
    S.raw(`β = (E(Ri) − Rf) / (Rm − Rf) = (${S.p(v.er)} − ${S.p(v.rf)}) / (${S.p(v.rm)} − ${S.p(v.rf)}) = ${S.f(b, 4)}`);
    return [R("Beta β", b, 4)];
  },
}, {
  id: "capm-price", tab: "risk", title: "CAPM: giá cổ phiếu dự kiến cuối kỳ", kw: "capm gia ban cuoi nam co tuc gia du kien",
  fields: [FP.rate("rf", "Lãi suất phi rủi ro Rf", 6), FP.rate("rm", "Lợi suất thị trường Rm", 16), FP.num("beta", "Beta β", 1.2),
    FP.num("p0", "Giá hiện tại P0", 50), FP.num("d1", "Cổ tức cuối kỳ D1", 6)],
  expect: [[0, 0.18, 1e-9], [1, 53, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const r = v.rf + v.beta * (v.rm - v.rf), p1 = v.p0 * (1 + r) - v.d1;
    S.raw(`r = Rf + β(Rm − Rf) = ${S.p(v.rf)} + ${S.f(v.beta)} × ${S.p(v.rm - v.rf)} = ${S.p(r)}`);
    S.step("Giá dự kiến cuối kỳ: r = (D1 + P1 − P0) / P0 ⇒ P1 = P0 × (1 + r) − D1.");
    S.raw(`P1 = ${S.f(v.p0)} × (1 + ${S.p(r)}) − ${S.f(v.d1)} = ${S.f(p1, 4)}`);
    return [RP("Mức sinh lời yêu cầu", r), R("Giá dự kiến cuối kỳ P1", p1, 2)];
  },
}, {
  id: "risk-cml-cal", tab: "risk", title: "CML / CAL: kết hợp tài sản phi rủi ro", kw: "cml cal duong thi truong von phan bo von tai san phi rui ro ty trong",
  fields: [FP.rate("rf", "Lãi suất phi rủi ro Rf", 5), FP.rate("e", "Lợi suất kỳ vọng tài sản rủi ro / thị trường", 13), FP.rate("sd", "Độ lệch chuẩn tài sản rủi ro / thị trường", 20),
    FP.num("sdp", "Độ lệch chuẩn danh mục σp (%, tuỳ chọn)", 15, { opt: true }), FP.num("w", "Tỷ trọng vào tài sản rủi ro W (tuỳ chọn, 1,25 = vay thêm)", "", { opt: true })],
  expect: [[1, 0.11, 1e-9], [3, 0.75, 1e-9]], src: ["PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.sd > 0)) S.fail("Độ lệch chuẩn tài sản rủi ro phải > 0.");
    let w = v.w;
    if (Number.isFinite(w) && Number.isFinite(v.sdp)) S.step("Đã nhập tỷ trọng W ⇒ bỏ qua σp, tính σp = W × σ.");
    if (!Number.isFinite(w)) {
      if (!Number.isFinite(v.sdp)) S.fail("Nhập σp hoặc tỷ trọng W.");
      w = v.sdp / 100 / v.sd;
      S.raw(`W = σp / σ = ${S.p(v.sdp / 100)} / ${S.p(v.sd)} = ${S.f(w, 4)}`);
    }
    if (w < 0) S.fail("Tỷ trọng W và σp không được âm.");
    const slope = (v.e - v.rf) / v.sd, ep = v.rf + w * (v.e - v.rf), sp = w * v.sd;
    S.raw(`${T("Độ dốc")} = (E − Rf) / σ = (${S.p(v.e)} − ${S.p(v.rf)}) / ${S.p(v.sd)} = ${S.f(slope, 4)}`);
    S.raw(`E(Rp) = Rf + W × (E − Rf) = ${S.p(v.rf)} + ${S.f(w, 4)} × ${S.p(v.e - v.rf)} = ${S.p(ep)};  σp = W × σ = ${S.p(sp)}`);
    if (w > 1) S.step("W > 1: vay thêm theo lãi suất phi rủi ro để đầu tư vào tài sản rủi ro.");
    return [R("Độ dốc (tỷ số Sharpe)", slope, 4), RP("Lợi suất kỳ vọng danh mục E(Rp)", ep), RP("Độ lệch chuẩn danh mục σp", sp), R("Tỷ trọng vào tài sản rủi ro W", w, 4)];
  },
}, {
  id: "risk-portfolio-value", tab: "risk", title: "Lợi suất danh mục theo giá trị từng cổ phiếu", kw: "loi suat danh muc ty trong gia tri nhieu co phieu",
  fields: [FP.list("val", "Giá trị đầu tư từng cổ phiếu", [100000, 80000, 60000, 90000], "Giá × số lượng; đề chỉ cho giá (mỗi mã 1 cổ phiếu) thì nhập giá."), FP.list("ret", "Mức sinh lời từng cổ phiếu (%)", [8, 14, 16, 15])],
  expect: [[0, 42.3 / 330, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    if (v.val.length !== v.ret.length) S.fail("Số giá trị và số mức sinh lời phải bằng nhau.");
    const tot = v.val.reduce((s, x) => s + x, 0);
    if (!(tot > 0)) S.fail("Tổng giá trị phải > 0.");
    const e = v.val.reduce((s, x, i) => s + x / tot * v.ret[i] / 100, 0);
    S.raw(`Σ = ${S.f(tot)};  ${v.val.map((x, i) => `w${i + 1} = ${S.f(x / tot, 4)}`).join(", ")}`);
    S.raw(`E(Rp) = Σ wᵢ × Rᵢ = ${v.val.map((x, i) => `${S.f(x / tot, 4)} × ${S.f(v.ret[i])}%`).join(" + ")} = ${S.p(e, 4)}`);
    S.step("Dùng tỷ trọng chính xác, không làm tròn trước khi nhân (làm tròn sớm dễ lệch kết quả).");
    return [RP("Lợi suất danh mục E(Rp)", e, 4)];
  },
});
;
// --- js/calcs/derivatives-and-repo-calculators.js ---
// Derivatives & repo: index futures margin / P&L, option payoff, covered warrant value & break-even, forward, repo legs, day count.
Calc.add({
  id: "dv-futures", tab: "margin", title: "Hợp đồng tương lai chỉ số (VN30)", kw: "hop dong tuong lai vn30 ky quy ban dau he so nhan futures",
  fields: [FP.sel("side", "Vị thế", "long", [["long", "Mua (long)"], ["short", "Bán (short)"]]), FP.num("f0", "Giá mở vị thế (điểm)", 1200), FP.num("mult", "Hệ số nhân (đồng/điểm)", 100000),
    FP.num("n", "Số hợp đồng", 2), FP.rate("im", "Tỷ lệ ký quỹ ban đầu", 17), FP.num("f1", "Giá đóng vị thế / thanh toán (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 40.8e6, 1e-6]], src: ["CBTTCK", "QLQ", "PS", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const val = v.f0 * v.mult * v.n, im = val * v.im, out = [R("Ký quỹ ban đầu IM", im, 0), R("Giá trị hợp đồng", val, 0)];
    S.raw(`IM = ${S.f(v.f0)} × ${S.f(v.mult)} × ${S.f(v.n)} × ${S.p(v.im)} = ${S.f(im)}`);
    if (Number.isFinite(v.f1)) {
      const pl = (v.f1 - v.f0) * v.mult * v.n * (v.side === "long" ? 1 : -1);
      S.raw(`${T("Lãi/lỗ")} = (${S.f(v.f1)} − ${S.f(v.f0)}) × ${S.f(v.mult)} × ${S.f(v.n)}${v.side === "short" ? " × (−1)" : ""} = ${S.f(pl)}`);
      out.push(R("Lãi / lỗ", pl, 0), RP("Lãi / lỗ trên ký quỹ", pl / im));
    }
    return out;
  },
}, {
  id: "dv-option", tab: "margin", title: "Lãi / lỗ quyền chọn khi đáo hạn", kw: "quyen chon mua ban call put phi quyen chon",
  fields: [FP.sel("type", "Loại", "call", [["call", "Quyền chọn mua (call)"], ["put", "Quyền chọn bán (put)"]]), FP.sel("pos", "Vị thế", "long", [["long", "Người mua quyền"], ["short", "Người bán quyền"]]),
    FP.num("k", "Giá thực hiện", 50000), FP.num("prem", "Phí quyền chọn / cp", 3000), FP.num("q", "Số cổ phiếu", 100), FP.num("s", "Giá cổ phiếu khi đáo hạn", 58000)],
  expect: [[0, 500000, 1e-9]], src: ["CBTTCK", "QLQ", "PS", "PL-CK-TTCK", "PT-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const iv = v.type === "call" ? Math.max(v.s - v.k, 0) : Math.max(v.k - v.s, 0), ex = iv > 0, sign = v.pos === "long" ? 1 : -1, pl = sign * (iv - v.prem) * v.q;
    S.step(ex ? "Quyền có lợi ⇒ thực hiện quyền; giá trị nội tại = {iv}/cp" : "Quyền không có lợi ⇒ không thực hiện; người mua mất phí", { iv: S.f(iv) });
    S.raw(`(${S.f(iv)} − ${S.f(v.prem)}) × ${S.f(v.q)}${sign < 0 ? " × (−1)" : ""} = ${S.f(pl)}`);
    const be = v.type === "call" ? v.k + v.prem : v.k - v.prem;
    S.step("Điểm hoà vốn = {be}", { be: S.f(be) });
    return [R("Lãi / lỗ ròng", pl, 0), R("Điểm hoà vốn", be, 2), RT("Thực hiện quyền?", ex ? T("Có") : T("Không"))];
  },
}, {
  id: "dv-option-value", tab: "margin", title: "Giá trị nội tại, giá trị thời gian & ngang giá quyền chọn", kw: "gia tri noi tai gia tri thoi gian cao gia ngang gia kiet gia put call parity phi quyen chon",
  fields: [FP.sel("type", "Loại", "put", [["call", "Quyền chọn mua (call)"], ["put", "Quyền chọn bán (put)"]]), FP.num("s", "Giá cổ phiếu hiện tại S", 36500), FP.num("k", "Giá thực hiện K", 40000),
    FP.num("prem", "Phí quyền chọn / cp", 5000), FP.num("pvk", "PV(K) — giá trị hiện tại của giá thực hiện (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 3500, 1e-9], [1, 1500, 1e-9]], src: ["CBTTCK"],
  solve(v, S) {
    const d = v.type === "call" ? v.s - v.k : v.k - v.s, iv = Math.max(d, 0), tv = v.prem - iv;
    S.raw(`${T("Giá trị nội tại")} = max(${v.type === "call" ? "S − K" : "K − S"}, 0) = ${S.f(iv)};  ${T("Giá trị thời gian")} = ${S.f(v.prem)} − ${S.f(iv)} = ${S.f(tv)}`);
    if (tv < 0) S.step("Phí thấp hơn giá trị nội tại ⇒ có cơ hội kinh doanh chênh lệch (với quyền kiểu Mỹ).");
    const out = [R("Giá trị nội tại / cp", iv, 2), R("Giá trị thời gian / cp", tv, 2), RT("Trạng thái", T(d > 0 ? "Cao giá (ITM)" : d < 0 ? "Kiệt giá (OTM)" : "Ngang giá (ATM)"))];
    if (Number.isFinite(v.pvk)) {
      const other = v.type === "call" ? v.prem + v.pvk - v.s : v.prem + v.s - v.pvk;
      S.step("Ngang giá quyền chọn châu Âu: c + PV(K) = p + S ⇒ {x} = {y}", { x: v.type === "call" ? "p = c + PV(K) − S" : "c = p + S − PV(K)", y: S.f(other, 2) });
      out.push(R(v.type === "call" ? "Giá quyền chọn bán p (ngang giá)" : "Giá quyền chọn mua c (ngang giá)", other, 2));
    }
    return out;
  },
}, {
  id: "dv-cw", tab: "margin", title: "Chứng quyền có bảo đảm", kw: "chung quyen cw ty le chuyen doi hoa von gia tri noi tai",
  fields: [FP.sel("type", "Loại", "call", [["call", "Chứng quyền mua"], ["put", "Chứng quyền bán"]]), FP.num("k", "Giá thực hiện", 50000), FP.num("ratio", "Tỷ lệ chuyển đổi (n CW : 1 CP)", 5),
    FP.num("cw", "Giá chứng quyền", 2000), FP.num("s", "Giá cổ phiếu cơ sở", 56000), FP.num("q", "Số chứng quyền nắm giữ", 1000)],
  expect: [[0, 1200, 1e-9], [1, 60000, 1e-9], [3, 5.6, 1e-9]], src: ["MG-DT-CK", "PT-DT-CK", "CBTTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const iv = Math.max(v.type === "call" ? v.s - v.k : v.k - v.s, 0) / v.ratio, be = v.type === "call" ? v.k + v.cw * v.ratio : v.k - v.cw * v.ratio;
    S.raw(`${T("Giá trị nội tại")} = ${v.type === "call" ? `(S − K)` : `(K − S)`} / ${S.f(v.ratio)} = ${S.f(iv, 2)}`);
    S.raw(`${T("Hoà vốn")} = K ${v.type === "call" ? "+" : "−"} ${S.f(v.cw)} × ${S.f(v.ratio)} = ${S.f(be)}`);
    S.step("Khi đáo hạn nhận tiền thanh toán = {q} × {iv} = {t}; lãi/lỗ so với giá mua = {pl}", { q: S.f(v.q), iv: S.f(iv, 2), t: S.f(v.q * iv), pl: S.f((iv - v.cw) * v.q) });
    const per = v.cw * v.ratio, lev = v.s / per, prem = (v.type === "call" ? be - v.s : v.s - be) / v.s;
    S.step("Giá CW cho 1 CP = {c} × {n} = {p}; đòn bẩy = S / {p} = {l} lần; phí mua chứng quyền = khoảng cách từ S tới giá hoà vốn / S = {m}", { c: S.f(v.cw), n: S.f(v.ratio), p: S.f(per), l: S.f(lev, 2), m: S.p(prem) });
    return [R("Giá trị nội tại / CW", iv, 2), R("Giá hoà vốn cổ phiếu", be, 2), R("Lãi / lỗ nếu đáo hạn tại giá này", (iv - v.cw) * v.q, 0), R("Đòn bẩy (lần)", lev, 2), RP("Phí mua chứng quyền (% giá CP)", prem)];
  },
}, {
  id: "dv-repo", tab: "margin", title: "Giao dịch Repo trái phiếu", kw: "repo mua ban lai lan 1 lan 2 chiet giam",
  fields: [FP.sel("find", "Tìm", "leg2", [["leg2", "Giá trị lần 2 từ lãi suất"], ["rate", "Lãi suất từ 2 lần thanh toán"], ["leg1", "Giá lần 1 từ tỷ lệ chiết giảm"]]),
    FP.num("a1", "Giá trị lần 1 (hoặc giá gộp lãi)", 10), FP.num("a2", "Giá trị lần 2 (khi tìm lãi suất)", 10.1), FP.rate("r", "Lãi suất repo / năm", 5),
    FP.num("days", "Số ngày", 73), FP.num("basis", "Số ngày quy ước / năm", 365), FP.rate("hc", "Tỷ lệ chiết giảm (haircut)", 5)],
  expect: [[0, 10.1, 1e-9]], src: "MG-DT-CK",
  solve(v, S) {
    if (v.find === "leg2") { const i = v.a1 * v.r * v.days / v.basis; S.raw(`${T("Lãi")} = ${S.f(v.a1)} × ${S.p(v.r)} × ${S.f(v.days)}/${S.f(v.basis)} = ${S.f(i, 6)};  ${T("Lần 2")} = ${S.f(v.a1 + i, 6)}`); return [R("Giá trị lần 2", v.a1 + i, 6), R("Lãi repo", i, 6)]; }
    if (v.find === "rate") { const r = (v.a2 - v.a1) / v.a1 * v.basis / v.days; S.raw(`r = (${S.f(v.a2)} − ${S.f(v.a1)}) / ${S.f(v.a1)} × ${S.f(v.basis)}/${S.f(v.days)} = ${S.p(r)}`); S.step("Coupon nhận trong kỳ thuộc bên bán ⇒ không tính vào thu nhập bên mua."); return [RP("Lãi suất repo / năm", r), R("Lãi repo", v.a2 - v.a1, 6)]; }
    const p = v.a1 * (1 - v.hc); S.raw(`${S.f(v.a1)} × (1 − ${S.p(v.hc)}) = ${S.f(p, 4)}`); return [R("Giá thực hiện lần 1", p, 4)];
  },
}, {
  id: "dv-days", tab: "margin", title: "Đếm số ngày giữa 2 ngày", kw: "so ngay thuc te thoi han repo actual 30/360",
  fields: [{ k: "a", label: "Từ ngày", type: "date", def: "10/03/2025" }, { k: "b", label: "Đến ngày", type: "date", def: "09/04/2025" }],
  expect: [[0, 30, 0]], src: ["MG-DT-CK", "PL-CK-TTCK", "CCHN-MGCK"],
  solve(v, S) {
    if (!(v.b >= v.a)) S.fail("Ngày sau phải không sớm hơn ngày trước.");
    S.step("Ngày thực tế = {d}; theo 30/360 = {e}", { d: v.b - v.a, e: Num.days360(v.a, v.b) });
    return [R("Số ngày thực tế", v.b - v.a, 0), R("Số ngày 30/360", Num.days360(v.a, v.b), 0)];
  },
});
;
// --- js/calcs/derivatives-futures-margin-and-pricing-calculators.js ---
// Futures & clearing: daily mark-to-market margin, margin-usage ratio, defaulting-member waterfall, forward value, compounded futures prices (index, currency, bond/CF).
const CARRY_COMP = () => FP.sel("comp", "Cách gộp lãi", "disc", [["disc", "Rời rạc (1 + r)^T"], ["cont", "Liên tục e^(rT)"]]);
const carryGrowth = (comp, r, t) => comp === "cont" ? Math.exp(r * t) : (1 + r) ** t;

Calc.add({
  id: "ps-mtm-margin", tab: "margin", title: "Ký quỹ HĐTL điều chỉnh theo giá thị trường hàng ngày", kw: "mark to market ky quy ban dau duy tri bo sung so du tai khoan ky quy gia thanh toan cuoi ngay",
  fields: [FP.sel("side", "Vị thế", "short", [["long", "Mua (long)"], ["short", "Bán (short)"]]), FP.num("f0", "Giá mở vị thế", 85), FP.num("n", "Số hợp đồng", 20),
    FP.num("mult", "Hệ số nhân / quy mô hợp đồng", 1), FP.num("im", "Ký quỹ ban đầu / hợp đồng", 7.5), FP.num("mm", "Ký quỹ duy trì / hợp đồng", 7),
    FP.list("prices", "Giá thanh toán cuối từng ngày", [86, 84.25, 85.5])],
  expect: [[0, 160, 1e-9], [1, 20, 1e-9], [2, -10, 1e-9]], src: ["PS", "PT-DT-CK"],
  solve(v, S) {
    const sign = v.side === "long" ? 1 : -1, k = v.n * v.mult, im = v.im * v.n, mm = v.mm * v.n;
    if (!(mm <= im)) S.fail("Ký quỹ duy trì phải không lớn hơn ký quỹ ban đầu.");
    S.raw(`IM = ${S.f(v.im)} × ${S.f(v.n)} = ${S.f(im)};  MM = ${S.f(v.mm)} × ${S.f(v.n)} = ${S.f(mm)}`);
    let bal = im, prev = v.f0, added = 0, pl = 0;
    v.prices.forEach((p, i) => {
      const d = sign * (p - prev) * k; bal += d; pl += d;
      S.raw(`${T("Ngày {i}", { i: i + 1 })}: ${sign > 0 ? "(" + S.f(p) + " − " + S.f(prev) + ")" : "(" + S.f(prev) + " − " + S.f(p) + ")"} × ${S.f(k)} = ${S.f(d)} ⇒ ${T("số dư")} ${S.f(bal)}`);
      if (bal < mm - 1e-9 * Math.max(1, Math.abs(mm))) { const add = im - bal; added += add; bal = im; S.step("Số dư < ký quỹ duy trì ⇒ nộp bổ sung {a} để về mức ký quỹ ban đầu {im}.", { a: S.f(add), im: S.f(im) }); }
      prev = p;
    });
    return [R("Số dư tài khoản ký quỹ cuối kỳ", bal, 4), R("Tổng tiền ký quỹ bổ sung", added, 4), R("Tổng lãi / lỗ vị thế", pl, 4)];
  },
}, {
  id: "ps-margin-usage", tab: "margin", title: "Tỷ lệ sử dụng tài sản ký quỹ & số tiền nộp bổ sung", kw: "ty le su dung tai san ky quy tskq canh bao ngung giao dich vsd nop bo sung",
  fields: [FP.num("req", "Giá trị ký quỹ yêu cầu", 63e6), FP.num("assets", "Giá trị tài sản ký quỹ hợp lệ", 70e6),
    FP.rate("target", "Tỷ lệ mục tiêu sau khi nộp", 80), FP.list("levels", "Ngưỡng cảnh báo 1, cảnh báo 2, ngừng giao dịch (%)", [70, 80, 90])],
  expect: [[0, 0.9, 1e-12], [1, 8.75e6, 0.001]], src: "PS",
  solve(v, S) {
    if (!(v.assets > 0 && v.target > 0)) S.fail("Giá trị tài sản ký quỹ và tỷ lệ mục tiêu phải lớn hơn 0.");
    if (v.levels.length !== 3) S.fail("Cần đúng 3 ngưỡng: cảnh báo 1, cảnh báo 2, ngừng giao dịch.");
    const u = v.req / v.assets, need = Math.max(v.req / v.target - v.assets, 0), lv = v.levels.map(x => x / 100);
    S.raw(`${T("Tỷ lệ sử dụng")} = ${S.f(v.req)} / ${S.f(v.assets)} = ${S.p(u)}`);
    const hit = lv.filter(x => u >= x).length;
    S.step(["Dưới ngưỡng cảnh báo ⇒ giao dịch bình thường.", "Đạt ngưỡng cảnh báo 1.", "Đạt ngưỡng cảnh báo 2.", "Đạt ngưỡng ngừng giao dịch ⇒ phải nộp bổ sung tài sản ký quỹ hoặc đóng bớt vị thế."][Math.min(hit, 3)]);
    if (need > 0) S.raw(`${T("Nộp bổ sung")} = ${S.f(v.req)} / ${S.p(v.target)} − ${S.f(v.assets)} = ${S.f(need, 2)}`);
    else S.step("Tỷ lệ sử dụng đã không vượt tỷ lệ mục tiêu ⇒ không cần nộp bổ sung.");
    return [RP("Tỷ lệ sử dụng tài sản ký quỹ", u), R("Số tiền nộp bổ sung để về tỷ lệ mục tiêu", need, 2)];
  },
}, {
  id: "ps-default-waterfall", tab: "margin", title: "Thứ tự bù đắp khi thành viên bù trừ mất khả năng thanh toán", kw: "thanh vien bu tru mat kha nang thanh toan quy bu tru quy du phong thu tu xu ly",
  fields: [FP.num("loss", "Tổn thất cần bù đắp", 50), FP.num("margin", "Tài sản ký quỹ của thành viên", 30), FP.num("own", "Đóng góp quỹ bù trừ của thành viên", 8),
    FP.num("others", "Đóng góp quỹ bù trừ của thành viên khác", 20), FP.num("reserve", "Quỹ dự phòng rủi ro của CCP", 15)],
  expect: [[2, 12, 1e-9], [3, 0, 1e-9]], src: "PS",
  solve(v, S) {
    if ([v.loss, v.margin, v.own, v.others, v.reserve].some(x => x < 0)) S.fail("Các khoản tiền không được âm.");
    let left = v.loss;
    const take = (cap, name) => { const x = Math.min(Math.max(left, 0), cap); left -= x; S.step("{n}: dùng {x}, còn thiếu {l}", { n: T(name), x: S.f(x), l: S.f(left) }); return x; };
    const r = [take(v.margin, "Tài sản ký quỹ của thành viên"), take(v.own, "Đóng góp quỹ bù trừ của thành viên"),
      take(v.others, "Đóng góp quỹ bù trừ của thành viên khác"), take(v.reserve, "Quỹ dự phòng rủi ro của CCP")];
    if (left > 0) S.step("Phần còn lại {l} bù đắp bằng vốn của CCP.", { l: S.f(left) });
    return [R("Từ tài sản ký quỹ của thành viên", r[0], 4), R("Từ đóng góp quỹ bù trừ của thành viên", r[1], 4), R("Từ quỹ bù trừ của thành viên khác", r[2], 4),
      R("Từ quỹ dự phòng của CCP", r[3], 4), R("Từ vốn của CCP", Math.max(left, 0), 4)];
  },
}, {
  id: "ps-open-interest", tab: "margin", title: "Khối lượng mở (OI) & khối lượng giao dịch", kw: "khoi luong mo open interest oi vi the mo khoi luong giao dich mo moi dong vi the",
  fields: [FP.list("q", "Khối lượng từng giao dịch khớp", [3, 2, 2, 2]), FP.list("bo", "Bên mua mở mới? (1 = mở, 0 = đóng) từng giao dịch", [1, 1, 0, 0]),
    FP.list("so", "Bên bán mở mới? (1 = mở, 0 = đóng) từng giao dịch", [1, 1, 0, 1]), FP.num("oi0", "Khối lượng mở ban đầu", 0)],
  expect: [[0, 3, 1e-9], [1, 9, 1e-9]], src: "PS",
  solve(v, S) {
    if (v.bo.length !== v.q.length || v.so.length !== v.q.length) S.fail("Ba danh sách phải có cùng số giao dịch.");
    if ([...v.bo, ...v.so].some(x => x !== 0 && x !== 1)) S.fail("Trạng thái mở/đóng chỉ nhận 1 (mở mới) hoặc 0 (đóng vị thế).");
    if (v.q.some(x => !(x > 0))) S.fail("Khối lượng mỗi giao dịch phải lớn hơn 0.");
    let oi = v.oi0;
    v.q.forEach((q, i) => {
      const d = (v.bo[i] + v.so[i] - 1) * q; oi += d;
      S.step("Giao dịch {i} ({q} HĐ): {b}, {s} ⇒ OI {d} = {oi}", { i: i + 1, q: S.f(q), b: T(v.bo[i] ? "mua mở mới" : "mua đóng vị thế"),
        s: T(v.so[i] ? "bán mở mới" : "bán đóng vị thế"), d: (d >= 0 ? "+" : "") + S.f(d), oi: S.f(oi) });
    });
    if (oi < 0) S.fail("Khối lượng mở âm — kiểm tra lại trạng thái mở/đóng.");
    S.step("Hai bên cùng mở mới ⇒ OI tăng; cùng đóng ⇒ OI giảm; một bên mở, một bên đóng (chuyển vị thế) ⇒ OI không đổi. Khối lượng giao dịch đếm mỗi cặp khớp 1 lần.");
    return [R("Khối lượng mở (OI) cuối kỳ", oi, 0), R("Tổng khối lượng giao dịch", v.q.reduce((a, x) => a + x, 0), 0)];
  },
}, {
  id: "ps-forward-value", tab: "margin", title: "Giá trị hợp đồng kỳ hạn trước / khi đáo hạn", kw: "hop dong ky han forward gia tri truoc dao han vt(0,t)",
  fields: [FP.num("st", "Giá giao ngay hiện tại St", 53000), FP.num("f0", "Giá kỳ hạn đã ký F(0,T)", 52000), FP.rate("r", "Lãi suất phi rủi ro / năm", 6),
    FP.num("left", "Thời gian còn lại T − t (năm, 0 = đáo hạn)", 0.5)],
  expect: [[0, 2493.14, 0.01]], src: ["PS", "CCHN-PTTC"],
  solve(v, S) {
    const pv = v.f0 / (1 + v.r) ** v.left, val = v.st - pv;
    S.raw(`Vt(0,T) = St − F(0,T) / (1 + r)^(T − t) = ${S.f(v.st)} − ${S.f(v.f0)} / (1 + ${S.p(v.r)})^${S.f(v.left)} = ${S.f(v.st)} − ${S.f(pv, 2)} = ${S.f(val, 2)}`);
    S.step(val >= 0 ? "Giá trị dương với bên mua (bên bán có giá trị âm tương ứng)." : "Giá trị âm với bên mua (bên bán có giá trị dương tương ứng).");
    return [R("Giá trị với bên mua", val, 2), R("Giá trị với bên bán", -val, 2)];
  },
}, {
  id: "ps-futures-carry", tab: "margin", title: "Giá HĐTL chỉ số / hàng hóa (chi phí lưu giữ, gộp lãi)", kw: "gia ly thuyet hop dong tuong lai chi phi luu giu loi suat co tuc vn30 vn-index lien tuc roi rac",
  fields: [CARRY_COMP(), FP.num("s", "Giá giao ngay / mức chỉ số S0", 680), FP.rate("r", "Lãi suất phi rủi ro / năm", 5), FP.num("t", "Thời hạn T (năm)", 0.5),
    FP.num("u", "PV chi phí lưu kho U", 0), FP.num("i", "PV thu nhập / cổ tức I (D)", 0), FP.rate("q", "Lợi suất cổ tức q / năm", 1.5)],
  expect: [[0, 691.80, 0.01]], src: ["PS", "CCHN-PTTC"],
  solve(v, S) {
    const base = v.s + v.u - v.i, g = carryGrowth(v.comp, v.r - v.q, v.t), f = base * g;
    S.raw(`S0 + U − I = ${S.f(v.s)} + ${S.f(v.u)} − ${S.f(v.i)} = ${S.f(base)}`);
    S.raw(v.comp === "cont" ? `f = ${S.f(base)} × e^((${S.p(v.r)} − ${S.p(v.q)}) × ${S.f(v.t)}) = ${S.f(f)}` : `f = ${S.f(base)} × (1 + ${S.p(v.r)} − ${S.p(v.q)})^${S.f(v.t)} = ${S.f(f)}`);
    if (v.i > 0 && v.q > 0) S.step("Cảnh báo: đã nhập cả PV cổ tức I lẫn lợi suất cổ tức q ⇒ cổ tức bị tính hai lần; thường chỉ dùng một trong hai (để ô còn lại = 0).");
    S.step("Giá HĐTL thị trường cao hơn giá lý thuyết ⇒ mua giao ngay, bán HĐTL (cash-and-carry); thấp hơn ⇒ bán khống giao ngay, mua HĐTL (reverse cash-and-carry).");
    return [R("Giá HĐTL lý thuyết", f, 4), R("Cơ sở (basis) S0 − f", v.s - f, 4)];
  },
}, {
  id: "ps-futures-currency", tab: "margin", title: "Giá HĐTL tiền tệ (ngang giá lãi suất)", kw: "hop dong tuong lai tien te ty gia ngang gia lai suat noi te ngoai te usd vnd",
  fields: [CARRY_COMP(), FP.num("s", "Tỷ giá giao ngay S0 (nội tệ / 1 ngoại tệ)", 19000), FP.rate("rd", "Lãi suất nội tệ / kỳ", 1), FP.rate("rf", "Lãi suất ngoại tệ / kỳ", 0.4),
    FP.num("n", "Số kỳ đến đáo hạn T", 12)],
  expect: [[0, 20408.24, 0.01]], src: ["PS", "CCHN-PTTC"],
  solve(v, S) {
    const f = v.s * carryGrowth(v.comp, v.rd, v.n) / carryGrowth(v.comp, v.rf, v.n);
    S.raw(v.comp === "cont" ? `f = S0 × e^((rd − rf) × T) = ${S.f(v.s)} × e^((${S.p(v.rd)} − ${S.p(v.rf)}) × ${S.f(v.n)}) = ${S.f(f, 2)}`
      : `f = S0 × (1 + rd)^T / (1 + rf)^T = ${S.f(v.s)} × (1 + ${S.p(v.rd)})^${S.f(v.n)} / (1 + ${S.p(v.rf)})^${S.f(v.n)} = ${S.f(f, 2)}`);
    S.step("Lãi suất nội tệ cao hơn ngoại tệ ⇒ giá HĐTL cao hơn tỷ giá giao ngay (ngoại tệ có điểm kỳ hạn dương).");
    return [R("Giá HĐTL tiền tệ", f, 2), R("Chênh lệch so với giao ngay", f - v.s, 2)];
  },
}, {
  id: "ps-futures-bond", tab: "margin", title: "Giá HĐTL trái phiếu (CTD, hệ số chuyển đổi)", kw: "hop dong tuong lai trai phieu ctd he so chuyen doi cf fv lai coupon",
  fields: [FP.num("p0", "Giá giao ngay trái phiếu B0", 96007), FP.rate("r", "Lãi suất kỳ hạn 0 → T / năm", 6.5), FP.num("t", "Thời hạn HĐTL T (năm)", 1.5),
    FP.list("cpn", "Các khoản coupon nhận trước T", [7000]), FP.list("tc", "Thời điểm nhận từng coupon (năm)", [1]), FP.num("cf", "Hệ số chuyển đổi CF (1 nếu không có)", 1)],
  expect: [[0, 98294.27, 1]], src: ["PS", "CCHN-PTTC"],
  solve(v, S) {
    if (v.cpn.length !== v.tc.length) S.fail("Số khoản coupon và số thời điểm phải bằng nhau.");
    if (!(v.cf > 0)) S.fail("Hệ số chuyển đổi phải lớn hơn 0.");
    if (v.tc.some(x => x < 0 || x > v.t)) S.fail("Thời điểm coupon phải nằm trong [0, T].");
    const fvc = v.cpn.reduce((a, c, k) => a + c * (1 + v.r) ** (v.t - v.tc[k]), 0), gross = v.p0 * (1 + v.r) ** v.t, f = (gross - fvc) / v.cf;
    S.raw(`B0 × (1 + r)^T = ${S.f(v.p0)} × (1 + ${S.p(v.r)})^${S.f(v.t)} = ${S.f(gross, 2)}`);
    S.raw(`FV(CI) = ${v.cpn.map((c, k) => `${S.f(c)} × (1 + ${S.p(v.r)})^${S.f(v.t - v.tc[k])}`).join(" + ")} = ${S.f(fvc, 2)}`);
    S.raw(`f = (${S.f(gross, 2)} − ${S.f(fvc, 2)}) / ${S.f(v.cf)} = ${S.f(f, 2)}`);
    return [R("Giá HĐTL trái phiếu", f, 2), R("FV các khoản coupon", fvc, 2)];
  },
});
;
// --- js/calcs/derivatives-option-pricing-and-otc-rate-calculators.js ---
// Option pricing (binomial, Black-Scholes-Merton), bounds & put-call parity, option strategies, FRA, interest-rate swap, cap/floor.
const normCdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  const p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x >= 0 ? 1 - p : p; };
const OPT_TYPE = () => FP.sel("type", "Loại", "call", [["call", "Quyền chọn mua (call)"], ["put", "Quyền chọn bán (put)"]]);
const payoff = (type, s, k) => Math.max(type === "call" ? s - k : k - s, 0);

Calc.add({
  id: "ps-binomial", tab: "margin", title: "Định giá quyền chọn kiểu Châu Âu — mô hình nhị thức", kw: "nhi thuc binomial xac suat trung lap rui ro u d quyen chon chau au 1 2 giai doan",
  fields: [OPT_TYPE(), FP.num("s", "Giá tài sản cơ sở S0", 40000), FP.num("su", "Giá sau 1 kỳ nếu tăng (Su)", 42000), FP.num("sd", "Giá sau 1 kỳ nếu giảm (Sd)", 38000),
    FP.num("k", "Giá thực hiện K", 39000), FP.rate("r", "Lãi suất phi rủi ro gộp liên tục / năm", 8), FP.num("dt", "Độ dài 1 kỳ (tháng)", 1),
    FP.sel("n", "Số giai đoạn", "1", [["1", "1 giai đoạn"], ["2", "2 giai đoạn"]])],
  expect: [[0, 1689.7, 0.5]], src: ["PS", "PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const u = v.su / v.s, d = v.sd / v.s, t = v.dt / 12, g = Math.exp(v.r * t), n = Number(v.n);
    if (!(d < g && g < u)) S.fail("Cần d < e^(r×t) < u, nếu không sẽ có cơ hội kinh doanh chênh lệch giá.");
    const p = (g - d) / (u - d);
    S.raw(`u = ${S.f(v.su)} / ${S.f(v.s)} = ${S.f(u)};  d = ${S.f(v.sd)} / ${S.f(v.s)} = ${S.f(d)}`);
    S.raw(`π = (e^(r×t) − d) / (u − d) = (${S.f(g, 6)} − ${S.f(d)}) / (${S.f(u)} − ${S.f(d)}) = ${S.f(p, 6)}`);
    let f;
    if (n === 1) {
      const fu = payoff(v.type, v.su, v.k), fd = payoff(v.type, v.sd, v.k);
      S.raw(`fu = ${S.f(fu)};  fd = ${S.f(fd)}`);
      f = (p * fu + (1 - p) * fd) / g;
      S.raw(`f = e^(−r×t) × [π × fu + (1 − π) × fd] = ${S.f(f, 4)}`);
    } else {
      const fuu = payoff(v.type, v.s * u * u, v.k), fud = payoff(v.type, v.s * u * d, v.k), fdd = payoff(v.type, v.s * d * d, v.k);
      S.raw(`Suu = ${S.f(v.s * u * u)} → fuu = ${S.f(fuu)};  Sud = ${S.f(v.s * u * d)} → fud = ${S.f(fud)};  Sdd = ${S.f(v.s * d * d)} → fdd = ${S.f(fdd)}`);
      f = (p * p * fuu + 2 * p * (1 - p) * fud + (1 - p) ** 2 * fdd) / (g * g);
      S.raw(`f = e^(−2r×t) × [π² × fuu + 2π(1 − π) × fud + (1 − π)² × fdd] = ${S.f(f, 4)}`);
    }
    return [R("Giá quyền chọn", f, 2), R("Xác suất trung lập rủi ro π", p, 6), R("Hệ số tăng u", u, 4), R("Hệ số giảm d", d, 4)];
  },
}, {
  id: "ps-bsm", tab: "margin", title: "Định giá quyền chọn Black-Scholes-Merton", kw: "black scholes merton bsm d1 d2 n(d1) delta quyen chon chau au khong tra co tuc",
  fields: [FP.num("s0", "Giá tài sản cơ sở S0", 92500), FP.num("k", "Giá thực hiện K", 100000), FP.rate("r", "Lãi suất phi rủi ro gộp liên tục / năm", 12),
    FP.rate("sigma", "Độ biến động σ / năm", 52.3), FP.num("months", "Thời hạn T (tháng)", 1),
    { ...FP.list("divs", "Cổ tức trong thời hạn (tuỳ chọn)", []), opt: true }, { ...FP.list("tdivs", "Thời điểm trả từng cổ tức (tháng)", []), opt: true }],
  expect: [[0, 3082.06, 0.01]], src: ["PS", "PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    v.t = v.months / 12;
    if (!(v.s0 > 0 && v.k > 0 && v.sigma > 0 && v.t > 0)) S.fail("S0, K, σ và T phải lớn hơn 0.");
    if (v.divs.length !== v.tdivs.length) S.fail("Số khoản cổ tức và số thời điểm phải bằng nhau.");
    if (v.tdivs.some(x => x < 0 || x > v.months)) S.fail("Thời điểm trả cổ tức phải nằm trong thời hạn quyền chọn.");
    const pvd = v.divs.reduce((a, d, i) => a + d * Math.exp(-v.r * v.tdivs[i] / 12), 0), sn = pvd ? "S*" : "S0";
    v.s = v.s0 - pvd;
    if (!(v.s > 0)) S.fail("PV cổ tức phải nhỏ hơn S0.");
    if (pvd) S.raw(`S* = S0 − PV(${T("cổ tức")}) = ${S.f(v.s0)} − ${S.f(pvd, 2)} = ${S.f(v.s, 2)}`);
    const sq = v.sigma * Math.sqrt(v.t), d1 = (Math.log(v.s / v.k) + (v.r + v.sigma ** 2 / 2) * v.t) / sq, d2 = d1 - sq, pk = v.k * Math.exp(-v.r * v.t);
    const c = v.s * normCdf(d1) - pk * normCdf(d2), p = pk * normCdf(-d2) - v.s * normCdf(-d1);
    S.raw(`d1 = [ln(${sn}/K) + (r + σ²/2)T] / (σ√T) = ${S.f(d1)};  d2 = d1 − σ√T = ${S.f(d2)}`);
    S.raw(`N(d1) = ${S.f(normCdf(d1))};  N(d2) = ${S.f(normCdf(d2))};  K·e^(−rT) = ${S.f(pk)}`);
    S.raw(`C = ${sn}·N(d1) − K·e^(−rT)·N(d2) = ${S.f(c)};  P = K·e^(−rT)·N(−d2) − ${sn}·N(−d1) = ${S.f(p)}`);
    S.step(pvd ? "Kiểm tra ngang giá: C + K·e^(−rT) = P + S*." : "Kiểm tra ngang giá: C + K·e^(−rT) = P + S0.");
    return [R("Giá quyền chọn mua C", c, 4), R("Giá quyền chọn bán P", p, 4), R("d1", d1, 4), R("d2", d2, 4), R("Delta quyền chọn mua N(d1)", normCdf(d1), 4), R("Delta quyền chọn bán N(d1) − 1", normCdf(d1) - 1, 4)];
  },
}, {
  id: "ps-option-bounds", tab: "margin", title: "Cận dưới giá quyền chọn & ngang giá put–call (kinh doanh chênh lệch)", kw: "ngang gia quyen chon put call parity can duoi arbitrage co tuc ban khong",
  fields: [FP.num("s", "Giá cổ phiếu S0", 64), FP.num("k", "Giá thực hiện K", 60), FP.rate("r", "Lãi suất phi rủi ro gộp liên tục / năm", 10), FP.num("t", "Thời hạn (tháng)", 4),
    FP.num("div", "Cổ tức trong thời hạn", 0.8), FP.num("tdiv", "Cổ tức trả sau (tháng)", 3), FP.num("c", "Giá quyền chọn mua C", 5), FP.num("p", "Giá quyền chọn bán P (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 5.186786, 0.000001]], src: ["PS", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.div && !(v.tdiv >= 0 && v.tdiv <= v.t)) S.fail("Thời điểm trả cổ tức phải nằm trong thời hạn quyền chọn.");
    const pk = v.k * Math.exp(-v.r * v.t / 12), pd = v.div * Math.exp(-v.r * v.tdiv / 12), lowC = v.s - pd - pk;
    S.raw(`PV(K) = ${S.f(v.k)} × e^(−${S.p(v.r)} × ${S.f(v.t)}/12) = ${S.f(pk)};  PV(D) = ${S.f(v.div)} × e^(−${S.p(v.r)} × ${S.f(v.tdiv)}/12) = ${S.f(pd)}`);
    S.raw(`${T("Cận dưới")} C ≥ S0 − PV(D) − PV(K) = ${S.f(v.s)} − ${S.f(pd)} − ${S.f(pk)} = ${S.f(lowC)}`);
    const out = [R("Cận dưới giá quyền chọn mua", Math.max(lowC, 0), 4)];
    if (v.c < lowC) { S.step("C = {c} < cận dưới ⇒ có arbitrage: bán khống cổ phiếu, mua quyền chọn mua, mua trái phiếu (cho vay) kỳ hạn bằng thời hạn quyền chọn.", { c: S.f(v.c) }); out.push(RT("Arbitrage?", T("Có"))); }
    else { S.step("C = {c} ≥ cận dưới ⇒ không có arbitrage theo cận dưới.", { c: S.f(v.c) }); out.push(RT("Arbitrage?", T("Không"))); }
    const fairP = v.c + pk + pd - v.s;
    if (fairP >= 0) { S.raw(`P = C + PV(K) + PV(D) − S0 = ${S.f(fairP)}`); out.push(R("Giá quyền chọn bán theo ngang giá", fairP, 4)); }
    if (Number.isFinite(v.p)) S.step(v.p > fairP ? "P thị trường đắt hơn ngang giá ⇒ bán quyền chọn bán, bán khống cổ phiếu, mua quyền chọn mua, cho vay PV(K) + PV(D)." : v.p < fairP ? "P thị trường rẻ hơn ngang giá ⇒ mua quyền chọn bán, mua cổ phiếu, bán quyền chọn mua, vay PV(K) + PV(D)." : "P khớp ngang giá ⇒ không có arbitrage.");
    return out;
  },
}, {
  id: "ps-option-strategy", tab: "margin", title: "Chiến lược quyền chọn: lãi/lỗ, lãi tối đa, lỗ tối đa, hoà vốn", kw: "chien luoc quyen chon covered call protective put bull spread bear spread straddle strangle hoa von",
  fields: [FP.sel("kind", "Chiến lược", "bull", [["covered", "Covered call: mua CP + bán call K1"], ["protective", "Protective put: mua CP + mua put K1"],
    ["bull", "Bull spread: mua call K1, bán call K2"], ["bear", "Bear spread: mua put K2, bán put K1"], ["straddle", "Straddle: mua call + put cùng K1"], ["strangle", "Strangle: mua put K1 + call K2"]]),
    FP.num("s0", "Giá mua cổ phiếu (covered / protective)", 50000), FP.num("k1", "Giá thực hiện K1", 50000), FP.num("p1", "Phí quyền chọn theo K1", 3000),
    FP.num("k2", "Giá thực hiện K2 (K2 > K1)", 55000), FP.num("p2", "Phí quyền chọn thứ 2 (theo K2; put của straddle)", 1200), FP.num("st", "Giá cổ phiếu khi đáo hạn ST", 54000)],
  expect: [[1, 3200, 1e-9], [2, -1800, 1e-9]], src: ["PS", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const L = { covered: [["stock", 1, 0, v.s0], ["call", -1, v.k1, v.p1]], protective: [["stock", 1, 0, v.s0], ["put", 1, v.k1, v.p1]],
      bull: [["call", 1, v.k1, v.p1], ["call", -1, v.k2, v.p2]], bear: [["put", 1, v.k2, v.p2], ["put", -1, v.k1, v.p1]],
      straddle: [["call", 1, v.k1, v.p1], ["put", 1, v.k1, v.p2]], strangle: [["put", 1, v.k1, v.p1], ["call", 1, v.k2, v.p2]] }[v.kind];
    if (["bull", "bear", "strangle"].includes(v.kind) && !(v.k2 > v.k1)) S.fail("Cần K2 > K1.");
    const leg = ([t, q, k, c], x) => q * ((t === "stock" ? x : payoff(t, x, k)) - c), eps = 1e-9 * Math.max(1, v.s0, v.k1, v.k2);
    const pl = x => L.reduce((a, l) => a + leg(l, x), 0), kinks = [...new Set([0, v.k1, v.k2, ...L.map(l => l[2])])].filter(x => x >= 0).sort((a, b) => a - b);
    const top = kinks[kinks.length - 1], slope = pl(top + 1) - pl(top), vals = kinks.map(pl);
    const max = slope > 1e-9 ? Infinity : Math.max(...vals), min = Math.min(...vals), be = [];
    const pts = [...kinks, top + 1e9];
    for (let i = 0; i + 1 < pts.length; i++) { const a = pl(pts[i]), b = pl(pts[i + 1]); if (Math.abs(a) < eps) { if (!be.includes(pts[i])) be.push(pts[i]); } else if (Math.abs(b) >= eps && a * b < 0) be.push(pts[i] + (pts[i + 1] - pts[i]) * a / (a - b)); }
    S.step("Các vị thế: {l}", { l: L.map(([t, q, k, c]) => (q > 0 ? T("mua") : T("bán")) + " " + (t === "stock" ? T("cổ phiếu") + " " + S.f(c) : t + " K = " + S.f(k) + ", " + T("phí") + " " + S.f(c))).join("; ") });
    S.raw(`${T("Lãi/lỗ tại")} ST = ${S.f(v.st)}: ${L.map(l => S.f(leg(l, v.st))).join(" + ")} = ${S.f(pl(v.st))}`);
    S.step("Lãi/lỗ là hàm tuyến tính từng đoạn, cực trị nằm tại các giá thực hiện hoặc khi ST → 0 / ST → ∞.");
    return [R("Lãi / lỗ tại ST", pl(v.st), 2), max === Infinity ? RT("Lãi tối đa", T("Không giới hạn")) : R("Lãi tối đa", max, 2), R("Lỗ tối đa (âm)", min, 2),
      RT("Điểm hoà vốn", be.map(x => S.f(x, 2)).join("; ") || "—")];
  },
}, {
  id: "ps-fra-rate", tab: "margin", title: "Lãi suất kỳ hạn (FRA) từ lãi suất ngắn hạn & dài hạn", kw: "fra lai suat ky han forward rate agreement ngan han dai han so ngay",
  fields: [FP.rate("rs", "Lãi suất ngắn hạn rS / năm", 5), FP.num("ds", "Số ngày ngắn hạn DS", 90), FP.rate("rl", "Lãi suất dài hạn rL / năm", 6), FP.num("dl", "Số ngày dài hạn DL", 270), FP.num("b", "Số ngày quy ước / năm (B)", 360)],
  expect: [[0, 0.064198, 0.000001]], src: "PS",
  solve(v, S) {
    if (!(v.dl > v.ds)) S.fail("Số ngày dài hạn phải lớn hơn số ngày ngắn hạn.");
    const fr = ((1 + v.rl * v.dl / v.b) / (1 + v.rs * v.ds / v.b) - 1) * v.b / (v.dl - v.ds);
    S.raw(`FR = [(1 + rL×DL/B) / (1 + rS×DS/B) − 1] × B/(DL − DS) = [(1 + ${S.p(v.rl)}×${S.f(v.dl)}/${S.f(v.b)}) / (1 + ${S.p(v.rs)}×${S.f(v.ds)}/${S.f(v.b)}) − 1] × ${S.f(v.b)}/${S.f(v.dl - v.ds)} = ${S.p(fr, 4)}`);
    return [RP("Lãi suất kỳ hạn FR", fr, 4)];
  },
}, {
  id: "ps-fra-value", tab: "margin", title: "Giá trị FRA khi đáo hạn (bên mua)", kw: "fra thanh toan dao han ben mua lai suat tham chieu thoa thuan chiet khau",
  fields: [FP.rate("rref", "Lãi suất tham chiếu rtc", 9), FP.rate("rfra", "Lãi suất thoả thuận rFRA", 8.5), FP.num("m", "Giá trị danh nghĩa M", 10e6),
    FP.num("days", "Số ngày kỳ hạn khoản vay cơ sở T", 180), FP.num("b", "Số ngày quy ước / năm (B)", 360)],
  expect: [[0, 23923.444976, 0.000001]], src: "PS",
  solve(v, S) {
    const diff = (v.rref - v.rfra) * v.m * v.days / v.b, val = diff / (1 + v.rref * v.days / v.b);
    S.raw(`${T("Chênh lệch lãi")} = (${S.p(v.rref)} − ${S.p(v.rfra)}) × ${S.f(v.m)} × ${S.f(v.days)}/${S.f(v.b)} = ${S.f(diff, 2)}`);
    S.raw(`VF = ${S.f(diff, 2)} / (1 + ${S.p(v.rref)} × ${S.f(v.days)}/${S.f(v.b)}) = ${S.f(val, 2)}`);
    S.step(val >= 0 ? "VF > 0 ⇒ bên mua FRA nhận tiền (lãi suất thị trường cao hơn mức thoả thuận)." : "VF < 0 ⇒ bên mua FRA trả tiền cho bên bán.");
    return [R("Giá trị FRA VF (thanh toán đầu kỳ)", val, 2), R("Chênh lệch lãi cuối kỳ", diff, 2)];
  },
}, {
  id: "ps-cap-floor", tab: "margin", title: "Quyền chọn lãi suất trần / sàn (cap, floor)", kw: "cap floor quyen chon lai suat tran san collar",
  fields: [FP.sel("type", "Loại", "cap", [["cap", "Lãi suất trần (cap)"], ["floor", "Lãi suất sàn (floor)"]]), FP.rate("l", "Lãi suất thị trường L", 7), FP.rate("x", "Lãi suất thực hiện R", 6),
    FP.num("p", "Vốn gốc danh nghĩa P", 30e6), FP.num("d", "Số ngày trong kỳ D", 92), FP.num("b", "Số ngày quy ước / năm (B)", 360)],
  expect: [[0, 76666.666667, 0.000001]], src: "PS",
  solve(v, S) {
    const gap = v.type === "cap" ? v.l - v.x : v.x - v.l, val = Math.max(gap, 0) * v.d / v.b * v.p;
    S.raw(`V = max(${v.type === "cap" ? "L − R" : "R − L"}, 0) × D/B × P = max(${S.p(gap)}, 0) × ${S.f(v.d)}/${S.f(v.b)} × ${S.f(v.p)} = ${S.f(val, 2)}`);
    S.step(val > 0 ? "Quyền có lợi ⇒ người mua nhận khoản chênh lệch." : "Quyền không có lợi ⇒ người mua không nhận gì, chỉ mất phí.");
    return [R("Giá trị quyền chọn khi thực hiện", val, 2)];
  },
}, {
  id: "ps-irs-swap", tab: "margin", title: "Hoán đổi lãi suất — thanh toán ròng mỗi kỳ", kw: "hoan doi lai suat swap co dinh tha noi thanh toan rong",
  fields: [FP.num("p", "Giá trị danh nghĩa", 200e9), FP.rate("fixed", "Lãi suất cố định", 7), FP.rate("float", "Lãi suất thả nổi kỳ này", 6.2),
    FP.num("d", "Số ngày trong kỳ D", 180), FP.num("b", "Số ngày quy ước / năm (B)", 360)],
  expect: [[0, 800e6, 0.001]], src: "PS",
  solve(v, S) {
    const fix = v.p * v.fixed * v.d / v.b, flo = v.p * v.float * v.d / v.b, net = fix - flo;
    S.raw(`${T("Lãi cố định")} = ${S.f(v.p)} × ${S.p(v.fixed)} × ${S.f(v.d)}/${S.f(v.b)} = ${S.f(fix, 0)}`);
    S.raw(`${T("Lãi thả nổi")} = ${S.f(v.p)} × ${S.p(v.float)} × ${S.f(v.d)}/${S.f(v.b)} = ${S.f(flo, 0)}`);
    S.step(net >= 0 ? "Chỉ thanh toán phần chênh lệch: bên trả lãi cố định trả {n} cho bên trả lãi thả nổi." : "Chỉ thanh toán phần chênh lệch: bên trả lãi thả nổi trả {n} cho bên trả lãi cố định.", { n: S.f(Math.abs(net), 0) });
    return [R("Bên trả cố định trả ròng (âm = nhận)", net, 0), R("Lãi cố định", fix, 0), R("Lãi thả nổi", flo, 0)];
  },
});
;
// --- js/calcs/equity-beta-sales-multiple-and-net-asset-calculators.js ---
// Equity extras: adjusted (long-term) beta, bottom-up beta, P/S valuation, EPS from EBITDA margin, net-asset + goodwill share value.
Calc.add({
  id: "eq-beta-adjusted", tab: "equity", title: "Beta dài hạn (điều chỉnh về 1)", kw: "beta dai han dieu chinh blume ols",
  fields: [FP.num("b", "Beta hồi quy β OLS", 1.3)],
  expect: [[0, 1.2, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const b = v.b * 2 / 3 + 1 / 3;
    S.raw(`β = β OLS × 2/3 + 1 × 1/3 = ${S.f(v.b)} × 2/3 + 1/3 = ${S.f(b, 4)}`);
    return [R("Beta dài hạn", b, 4)];
  },
}, {
  id: "eq-beta-bottom-up", tab: "equity", title: "Beta Bottom-up (bình quân beta ngành)", kw: "beta bottom up binh quan gia quyen linh vuc chua niem yet",
  fields: [FP.list("w", "Tỷ trọng giá trị từng lĩnh vực (%)", [60, 40]), FP.list("b", "Beta ngành của từng lĩnh vực", [0.8, 1.4])],
  expect: [[0, 1.04, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    if (v.w.length !== v.b.length) S.fail("Số tỷ trọng và số beta phải bằng nhau.");
    const tot = v.w.reduce((s, x) => s + x, 0);
    if (!(tot > 0)) S.fail("Tổng tỷ trọng phải > 0.");
    if (Math.abs(tot - 100) > 1e-9) S.step("Tổng tỷ trọng = {t}% ≠ 100% ⇒ chuẩn hoá theo tổng.", { t: S.f(tot) });
    const b = v.w.reduce((s, x, i) => s + x / tot * v.b[i], 0);
    S.raw(`β = Σ wᵢ × βᵢ = ${v.w.map((x, i) => `${S.f(x / tot, 4)} × ${S.f(v.b[i])}`).join(" + ")} = ${S.f(b, 4)}`);
    return [R("Beta doanh nghiệp", b, 4)];
  },
}, {
  id: "eq-ps", tab: "equity", title: "Định giá theo P/S", kw: "ps p/s doanh thu moi co phieu so sanh",
  fields: [FP.num("rev", "Doanh thu (tỷ đồng)", 5000), FP.num("sh", "Số cổ phiếu lưu hành (triệu cp)", 200), FP.num("ps", "P/S so sánh", 1.2)],
  expect: [[0, 30000, 1e-6]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.sh > 0)) S.fail("Số cổ phiếu phải > 0.");
    const sps = v.rev * 1e9 / (v.sh * 1e6), p = v.ps * sps;
    S.raw(`SPS = ${S.f(v.rev)} ${T("tỷ")} / ${S.f(v.sh)} ${T("triệu")} = ${S.f(sps, 2)};  P = ${S.f(v.ps)} × ${S.f(sps, 2)} = ${S.f(p, 2)}`);
    return [R("Giá theo P/S", p, 0, "đ"), R("Doanh thu mỗi cổ phiếu", sps, 0, "đ")];
  },
}, {
  id: "eq-eps-ebitda", tab: "equity", title: "EPS từ doanh thu và tỷ lệ EBITDA", kw: "eps ebitda khau hao lai vay thue nganh",
  fields: [FP.num("sps", "Doanh thu mỗi cổ phiếu", 60000), FP.rate("m", "Tỷ lệ EBITDA / doanh thu", 20), FP.num("dep", "Khấu hao mỗi cổ phiếu", 4000),
    FP.num("int", "Lãi vay mỗi cổ phiếu", 5000), FP.rate("t", "Thuế suất thuế TNDN", 25)],
  expect: [[0, 2250, 1e-6]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const ebitda = v.sps * v.m, ebt = ebitda - v.dep - v.int, eps = ebt > 0 ? ebt * (1 - v.t) : ebt;
    S.raw(`EBITDA = ${S.f(v.sps)} × ${S.p(v.m)} = ${S.f(ebitda, 2)};  EBT = ${S.f(ebitda, 2)} − ${S.f(v.dep)} − ${S.f(v.int)} = ${S.f(ebt, 2)}`);
    if (ebt > 0) S.raw(`EPS = ${S.f(ebt, 2)} × (1 − ${S.p(v.t)}) = ${S.f(eps, 2)}`);
    else S.step("Lợi nhuận trước thuế ≤ 0 ⇒ không phải nộp thuế.");
    return [R("EPS", eps, 0, "đ"), R("EBITDA mỗi cổ phiếu", ebitda, 0, "đ")];
  },
}, {
  id: "eq-net-asset-goodwill", tab: "equity", title: "Định giá theo tài sản ròng + lợi thế", kw: "tai san rong loi the ty suat loi nhuan binh quan gia co phieu",
  fields: [FP.num("na", "Giá trị tài sản ròng (tỷ đồng)", 500), FP.num("gw", "Giá trị lợi thế (tỷ đồng)", 100), FP.num("sh", "Tổng số cổ phiếu đăng ký phát hành (triệu cp)", 20),
    { ...FP.list("pr", "Lợi nhuận các năm (tuỳ chọn)", [30, 36, 42]), opt: true }, { ...FP.list("cap", "Vốn kinh doanh các năm (tuỳ chọn)", [300, 320, 380]), opt: true }],
  expect: [[0, 30000, 1e-6], [1, 0.108, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.sh > 0)) S.fail("Số cổ phiếu phải > 0.");
    const p = (v.na + v.gw) * 1e9 / (v.sh * 1e6), out = [R("Giá cổ phiếu", p, 0, "đ")];
    S.raw(`P = (${S.f(v.na)} + ${S.f(v.gw)}) ${T("tỷ")} / ${S.f(v.sh)} ${T("triệu")} = ${S.f(p, 2)}`);
    if (v.pr.length || v.cap.length) {
      if (v.pr.length !== v.cap.length) S.fail("Số năm lợi nhuận và vốn kinh doanh phải bằng nhau.");
      const sp = v.pr.reduce((s, x) => s + x, 0), sc = v.cap.reduce((s, x) => s + x, 0);
      if (!(sc > 0)) S.fail("Tổng vốn kinh doanh phải > 0.");
      S.raw(`${T("Tỷ suất lợi nhuận bình quân")} = Σ ${T("lợi nhuận")} / Σ ${T("vốn")} = ${S.f(sp)} / ${S.f(sc)} = ${S.p(sp / sc)}`);
      S.step("Lấy tổng lợi nhuận chia tổng vốn, không lấy trung bình các tỷ suất từng năm.");
      out.push(RP("Tỷ suất lợi nhuận bình quân", sp / sc));
    }
    return out;
  },
});
;
// --- js/calcs/equity-dividend-discount-calculators.js ---
// Stock valuation by dividends: Gordon (D0/D1, CAPM r), two-stage, delayed first dividend, explicit dividends + terminal growth, preferred.
const gordonGuard = (r, g, S) => { if (!(r > g)) S.fail("Mô hình Gordon cần r > g (r = {r}, g = {g}).", { r: S.p(r), g: S.p(g) }); };

Calc.add({
  id: "eq-gordon", tab: "equity", title: "Mô hình Gordon (tăng trưởng đều)", kw: "gordon ddm co tuc tang truong deu d0 d1",
  fields: [FP.sel("basis", "Cổ tức đã cho là", "d0", [["d0", "D0 — vừa trả"], ["d1", "D1 — năm tới"]]), FP.num("d", "Cổ tức (đồng/cp)", 2000),
    FP.rate("g", "Tốc độ tăng trưởng g", 5), FP.rate("r", "Mức sinh lời yêu cầu r", 13), FP.num("mp", "Giá thị trường (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 26250, 0.01]], src: ["PT-DT-CK", "QLQ", "TVTC-BLPHCK", "CBTTCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    gordonGuard(v.r, v.g, S);
    const d1 = v.basis === "d0" ? v.d * (1 + v.g) : v.d, p = d1 / (v.r - v.g), out = [R("Giá trị nội tại P0", p, 2), R("D1", d1, 2)];
    if (v.basis === "d0") S.raw(`D1 = D0 × (1 + g) = ${S.f(v.d)} × ${S.f(1 + v.g, 4)} = ${S.f(d1, 2)}`);
    S.raw(`P0 = D1 / (r − g) = ${S.f(d1, 2)} / (${S.p(v.r)} − ${S.p(v.g)}) = ${S.f(p, 2)}`);
    verdict(v.mp, p, S, out);
    return out;
  },
}, {
  id: "eq-gordon-capm", tab: "equity", title: "Gordon + CAPM (r từ beta)", kw: "capm beta gordon dinh gia thap cao",
  fields: [FP.rate("rf", "Lãi suất phi rủi ro Rf", 4), FP.num("beta", "Beta β", 1.25), FP.sel("mk", "Số liệu thị trường là", "mrp", [["mrp", "Mức bù rủi ro thị trường"], ["rm", "Lợi suất thị trường Rm"]]),
    FP.rate("mv", "Giá trị (%)", 8), FP.num("d1", "Cổ tức năm tới D1", 1800), FP.rate("g", "Tốc độ tăng trưởng g", 6), FP.num("mp", "Giá thị trường (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 22500, 0.01]], src: ["PT-DT-CK", "QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const mrp = v.mk === "mrp" ? v.mv : v.mv - v.rf, r = v.rf + v.beta * mrp;
    S.raw(`r = Rf + β × (Rm − Rf) = ${S.p(v.rf)} + ${S.f(v.beta)} × ${S.p(mrp)} = ${S.p(r)}`);
    gordonGuard(r, v.g, S);
    const p = v.d1 / (r - v.g), out = [R("Giá trị nội tại P0", p, 2), RP("Mức sinh lời yêu cầu r", r)];
    S.raw(`P0 = ${S.f(v.d1)} / (${S.p(r)} − ${S.p(v.g)}) = ${S.f(p, 2)}`);
    verdict(v.mp, p, S, out);
    return out;
  },
}, {
  id: "eq-two-stage", tab: "equity", title: "Cổ tức tăng trưởng 2 giai đoạn", kw: "hai giai doan tang truong nong two stage ddm",
  fields: [FP.num("d0", "Cổ tức vừa trả D0", 4000), FP.rate("g1", "Tăng trưởng giai đoạn đầu g1", 15), FP.num("n", "Số năm giai đoạn đầu", 2),
    FP.rate("g2", "Tăng trưởng ổn định g2", 6), FP.rate("r", "Mức sinh lời yêu cầu r", 14)],
  expect: [[0, 62039, 1]], src: ["PT-DT-CK", "QLQ", "PT-BC-TC-DN", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    gordonGuard(v.r, v.g2, S);
    if (!(Number.isInteger(v.n) && v.n >= 1)) S.fail("Số năm giai đoạn đầu phải là số nguyên ≥ 1.");
    let d = v.d0, p = 0;
    for (let t = 1; t <= v.n; t++) {
      d *= 1 + v.g1; const pv = d / (1 + v.r) ** t; p += pv;
      S.raw(`D${t} = ${S.f(d, 2)};  PV = ${S.f(d, 2)} / ${S.f(1 + v.r, 4)}^${t} = ${S.f(pv, 2)}`);
    }
    const dn1 = d * (1 + v.g2), pn = dn1 / (v.r - v.g2), pvn = pn / (1 + v.r) ** v.n;
    S.raw(`D${v.n + 1} = ${S.f(dn1, 2)};  P${v.n} = D${v.n + 1} / (r − g2) = ${S.f(pn, 2)};  PV = ${S.f(pvn, 2)}`);
    S.raw(`P0 = ${S.f(p + pvn, 2)}`);
    return [R("Giá trị nội tại P0", p + pvn, 2), R(T("Giá cuối giai đoạn đầu P{n}", { n: v.n }), pn, 2)];
  },
}, {
  id: "eq-dividend-list", tab: "equity", title: "Dòng cổ tức tuỳ ý + tăng trưởng đều", kw: "nhieu giai doan multi stage co tuc tung nam",
  fields: [FP.list("divs", "Cổ tức D1, D2, … Dn (đồng)", [3600, 4320, 5184]), FP.rate("g", "Tăng trưởng đều sau năm n", 5), FP.rate("r", "Mức sinh lời yêu cầu r", 15)],
  expect: [[1, 54432, 0.01]], src: ["PT-DT-CK", "TVTC-BLPHCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    gordonGuard(v.r, v.g, S);
    const n = v.divs.length; let p = 0;
    v.divs.forEach((d, i) => { const pv = d / (1 + v.r) ** (i + 1); p += pv; S.raw(`D${i + 1} = ${S.f(d, 2)} → PV = ${S.f(pv, 2)}`); });
    const pn = v.divs[n - 1] * (1 + v.g) / (v.r - v.g), pvn = pn / (1 + v.r) ** n;
    S.raw(`P${n} = D${n} × (1 + g) / (r − g) = ${S.f(pn, 2)} → PV = ${S.f(pvn, 2)}`);
    return [R("Giá trị nội tại P0", p + pvn, 2), R(T("Giá cuối năm {n}", { n }), pn, 2)];
  },
}, {
  id: "eq-delayed-dividend", tab: "equity", title: "Cổ tức bắt đầu trả sau N năm", kw: "chua tra co tuc co tuc dau tien nam thu",
  fields: [FP.num("d", "Cổ tức đầu tiên (đồng)", 3000), FP.num("t", "Trả vào cuối năm thứ", 4), FP.rate("g", "Tăng trưởng đều sau đó", 5), FP.rate("r", "Mức sinh lời yêu cầu r", 12)],
  expect: [[0, 30505, 1]], src: ["PT-DT-CK", "QLQ", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    gordonGuard(v.r, v.g, S);
    const pt = v.d / (v.r - v.g), p0 = pt / (1 + v.r) ** (v.t - 1);
    S.raw(`P${v.t - 1} = D${v.t} / (r − g) = ${S.f(v.d)} / (${S.p(v.r)} − ${S.p(v.g)}) = ${S.f(pt, 2)}`);
    S.raw(`P0 = P${v.t - 1} / (1 + r)^${v.t - 1} = ${S.f(p0, 2)}`);
    S.step("Lưu ý: Gordon cho giá tại năm trước năm trả cổ tức đầu tiên nên chỉ chiết khấu {k} năm.", { k: v.t - 1 });
    return [R("Giá trị nội tại P0", p0, 2), R(T("Giá năm {n}", { n: v.t - 1 }), pt, 2)];
  },
}, {
  id: "eq-preferred", tab: "equity", title: "Cổ phiếu ưu đãi / không tăng trưởng", kw: "uu dai co tuc co dinh zero growth",
  fields: [FP.num("d", "Cổ tức cố định (đồng/năm)", 1200), FP.rate("r", "Mức sinh lời yêu cầu", 10)],
  expect: [[0, 12000, 0.01]], src: ["PT-DT-CK", "TVTC-BLPHCK", "CBTTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) { S.raw(`P0 = D / r = ${S.f(v.d)} / ${S.p(v.r)} = ${S.f(v.d / v.r, 2)}`); return [R("Giá trị cổ phiếu", v.d / v.r, 2)]; },
}, {
  id: "eq-implied-return", tab: "equity", title: "Mức sinh lời ngụ ý kE = D1/P0 + g", kw: "loi suat co tuc ngu y implied required return",
  fields: [FP.num("p", "Giá thị trường P0", 50000), FP.num("d0", "Cổ tức vừa trả D0", 2000), FP.rate("g", "Tăng trưởng g", 7)],
  expect: [[0, 0.1128, 1e-9]], src: ["PT-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const d1 = v.d0 * (1 + v.g), k = d1 / v.p + v.g;
    S.raw(`D1 = ${S.f(d1, 2)};  kE = ${S.f(d1, 2)} / ${S.f(v.p)} + ${S.p(v.g)} = ${S.p(d1 / v.p)} + ${S.p(v.g)} = ${S.p(k)}`);
    return [RP("Mức sinh lời yêu cầu kE", k), RP("Lợi suất cổ tức", d1 / v.p)];
  },
});

// Pushes "undervalued / overvalued" comparison when a market price was given.
function verdict(mp, value, S, out) {
  if (!Number.isFinite(mp)) return;
  const txt = value > mp ? T("Bị định giá thấp — nên mua") : value < mp ? T("Bị định giá cao — nên bán / không mua") : T("Định giá hợp lý");
  S.step("So với giá thị trường {m}: {t}", { m: S.f(mp), t: txt });
  out.push(RT("Kết luận", txt));
}
;
// --- js/calcs/equity-multiples-cashflow-and-ratio-calculators.js ---
// Stock valuation by multiples, free cash flow, residual income + financial ratios, EPS / BV / dividend per share.
Calc.add({
  id: "eq-sustainable-growth", tab: "equity", title: "g = ROE × b và giá cổ phiếu", kw: "tang truong ben vung roe ty le giu lai payout",
  fields: [FP.num("eps1", "EPS năm tới", 5000), FP.rate("pay", "Tỷ lệ chi trả cổ tức", 60), FP.rate("roe", "ROE", 15), FP.rate("r", "Mức sinh lời yêu cầu r", 12)],
  expect: [[0, 50000, 0.01], [1, 0.06, 1e-9]], src: ["PT-DT-CK", "PT-BC-TC-DN", "TVTC-BLPHCK", "CBTTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const b = 1 - v.pay, g = v.roe * b, d1 = v.eps1 * v.pay;
    S.raw(`b = 1 − ${S.p(v.pay)} = ${S.p(b)};  g = ROE × b = ${S.p(v.roe)} × ${S.p(b)} = ${S.p(g)}`);
    S.raw(`D1 = EPS1 × ${S.p(v.pay)} = ${S.f(d1, 2)}`);
    if (!(v.r > g)) S.fail("Mô hình Gordon cần r > g (r = {r}, g = {g}).", { r: S.p(v.r), g: S.p(g) });
    S.raw(`P0 = ${S.f(d1, 2)} / (${S.p(v.r)} − ${S.p(g)}) = ${S.f(d1 / (v.r - g), 2)}`);
    return [R("Giá trị nội tại P0", d1 / (v.r - g), 2), RP("Tăng trưởng bền vững g", g), R("D1", d1, 2)];
  },
}, {
  id: "eq-justified-pe", tab: "equity", title: "P/E hợp lý (từ Gordon)", kw: "pe hop ly justified p/e",
  fields: [FP.rate("pay", "Tỷ lệ chi trả cổ tức", 35), FP.rate("g", "Tăng trưởng g", 8), FP.rate("r", "Mức sinh lời yêu cầu r", 13)],
  expect: [[0, 7, 1e-9], [1, 7.56, 1e-9]], src: ["PT-DT-CK", "PT-BC-TC-DN", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.r > v.g)) S.fail("Mô hình Gordon cần r > g (r = {r}, g = {g}).", { r: S.p(v.r), g: S.p(v.g) });
    const pe1 = v.pay / (v.r - v.g);
    S.raw(`P0/EPS1 = ${S.p(v.pay)} / (${S.p(v.r)} − ${S.p(v.g)}) = ${S.f(pe1, 4)}`);
    S.raw(`P0/EPS0 = ${S.p(v.pay)} × (1 + g) / (r − g) = ${S.f(pe1 * (1 + v.g), 4)}`);
    return [R("P/E theo EPS năm tới", pe1, 4), R("P/E theo EPS hiện tại", pe1 * (1 + v.g), 4)];
  },
}, {
  id: "eq-multiples", tab: "equity", title: "Định giá theo P/E, P/B", kw: "pe pb so sanh bvps eps nhan he so",
  fields: [FP.num("eq", "Vốn chủ sở hữu (tỷ đồng)", 1200), FP.num("sh", "Số cổ phiếu lưu hành (triệu cp)", 80), FP.num("pb", "P/B so sánh", 1.6),
    FP.num("eps", "EPS (tuỳ chọn)", "", { opt: true }), FP.num("pe", "P/E so sánh (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 24000, 0.01]], src: ["PT-DT-CK", "TVTC-BLPHCK", "MG-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const bv = v.eq * 1e9 / (v.sh * 1e6), out = [R("Giá theo P/B", v.pb * bv, 0, "đ"), R("BVPS", bv, 0, "đ")];
    S.raw(`BVPS = ${S.f(v.eq)} ${T("tỷ")} / ${S.f(v.sh)} ${T("triệu")} = ${S.f(bv, 2)};  P = ${S.f(v.pb)} × ${S.f(bv, 2)} = ${S.f(v.pb * bv, 2)}`);
    if (Number.isFinite(v.eps) && Number.isFinite(v.pe)) { S.raw(`P = P/E × EPS = ${S.f(v.pe)} × ${S.f(v.eps)} = ${S.f(v.pe * v.eps, 2)}`); out.push(R("Giá theo P/E", v.pe * v.eps, 0, "đ")); }
    return out;
  },
}, {
  id: "eq-pvgo-peg", tab: "equity", title: "PVGO & PEG", kw: "pvgo co hoi tang truong peg",
  fields: [FP.num("p", "Giá thị trường", 75000), FP.num("eps1", "EPS năm tới", 6000), FP.rate("r", "Mức sinh lời yêu cầu", 12), FP.num("pe", "P/E (cho PEG)", 15), FP.num("gp", "Tăng trưởng EPS (số %, cho PEG)", 12)],
  expect: [[0, 25000, 0.01], [1, 1.25, 1e-9]], src: ["PT-DT-CK", "MG-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const nog = v.eps1 / v.r;
    S.raw(`PVGO = P0 − EPS1/r = ${S.f(v.p)} − ${S.f(v.eps1)} / ${S.p(v.r)} = ${S.f(v.p)} − ${S.f(nog, 2)} = ${S.f(v.p - nog, 2)}`);
    S.raw(`PEG = P/E ÷ g(%) = ${S.f(v.pe)} / ${S.f(v.gp)} = ${S.f(v.pe / v.gp, 4)}`);
    return [R("PVGO", v.p - nog, 2), R("PEG", v.pe / v.gp, 4)];
  },
}, {
  id: "eq-fcfe", tab: "equity", title: "FCFE & định giá theo FCFE", kw: "fcfe dong tien tu do von co phan",
  fields: [FP.num("ni", "Lợi nhuận ròng", 200), FP.num("dep", "Khấu hao", 50), FP.num("wc", "Tăng vốn lưu động", 30), FP.num("capex", "Đầu tư TSCĐ", 120),
    FP.num("nb", "Vay nợ mới", 60), FP.num("rp", "Trả nợ gốc", 20), { ...FP.rate("g", "Tăng trưởng FCFE (tuỳ chọn)", 0), opt: true }, { ...FP.rate("ke", "Chi phí vốn CSH (tuỳ chọn)", 0), opt: true }, FP.num("sh", "Số cổ phiếu (tuỳ chọn, cùng đơn vị)", "", { opt: true })],
  expect: [[0, 140, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const f = v.ni + v.dep - v.wc - v.capex + (v.nb - v.rp), out = [R("FCFE", f, 2)];
    S.raw(`FCFE = ${S.f(v.ni)} + ${S.f(v.dep)} − ${S.f(v.wc)} − ${S.f(v.capex)} + (${S.f(v.nb)} − ${S.f(v.rp)}) = ${S.f(f, 2)}`);
    if (v.ke > 0) {
      const g = v.g || 0;
      if (!(v.ke > g)) S.fail("Mô hình Gordon cần r > g (r = {r}, g = {g}).", { r: S.p(v.ke), g: S.p(g) });
      const eq = f * (1 + g) / (v.ke - g);
      S.step("FCFE coi là năm vừa qua ⇒ FCFE1 = {f1}; Giá trị vốn CSH = FCFE1 / (kE − g) = {e}", { f1: S.f(f * (1 + g), 2), e: S.f(eq, 2) });
      out.push(R("Giá trị vốn chủ sở hữu", eq, 2));
      if (Number.isFinite(v.sh) && v.sh > 0) out.push(R("Giá trị mỗi cổ phiếu", eq / v.sh, 2));
    }
    return out;
  },
}, {
  id: "eq-fcfe-value", tab: "equity", title: "Định giá FCFE / FCFF tăng trưởng đều", kw: "fcff wacc gia tri doanh nghiep fcfe tang truong",
  fields: [FP.sel("kind", "Dòng tiền", "fcfe", [["fcfe", "FCFE (chiết khấu kE)"], ["fcff", "FCFF (chiết khấu WACC)"]]), FP.sel("basis", "Số liệu đã cho là", "cf0", [["cf0", "Năm vừa qua (CF0)"], ["cf1", "Năm tới (CF1)"]]),
    FP.num("cf", "Dòng tiền (tỷ đồng)", 90), FP.rate("g", "Tăng trưởng g", 4), FP.rate("k", "Tỷ lệ chiết khấu (kE hoặc WACC)", 12),
    FP.num("debt", "Nợ vay (chỉ FCFF, tỷ đồng)", 0), FP.num("sh", "Số cổ phiếu (triệu cp)", 10)],
  expect: [[0, 117000, 0.01]], src: ["PT-DT-CK", "TVTC-BLPHCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.k > v.g)) S.fail("Mô hình Gordon cần r > g (r = {r}, g = {g}).", { r: S.p(v.k), g: S.p(v.g) });
    const cf1 = v.basis === "cf0" ? v.cf * (1 + v.g) : v.cf, val = cf1 / (v.k - v.g), eq = v.kind === "fcff" ? val - v.debt : val;
    if (v.basis === "cf0") S.raw(`CF1 = ${S.f(v.cf)} × ${S.f(1 + v.g, 4)} = ${S.f(cf1, 4)}`);
    S.raw(`V = CF1 / (k − g) = ${S.f(cf1, 4)} / (${S.p(v.k)} − ${S.p(v.g)}) = ${S.f(val, 2)}`);
    if (v.kind === "fcff") S.step("Giá trị vốn CSH = giá trị doanh nghiệp − nợ = {v} − {d} = {e}", { v: S.f(val, 2), d: S.f(v.debt), e: S.f(eq, 2) });
    S.step("Mỗi cổ phiếu = {e} tỷ / {sh} triệu cp = {p} đồng", { e: S.f(eq, 2), sh: S.f(v.sh), p: S.f(eq * 1000 / v.sh, 2) });
    return [R("Giá trị mỗi cổ phiếu", eq * 1000 / v.sh, 0, "đ"), R("Giá trị vốn chủ sở hữu (tỷ)", eq, 2)];
  },
}, {
  id: "eq-wacc", tab: "equity", title: "Chi phí vốn bình quân WACC", kw: "wacc chi phi von binh quan",
  fields: [FP.num("e", "Giá trị vốn CSH E", 600), FP.num("d", "Giá trị nợ D", 400), FP.rate("ke", "Chi phí vốn CSH kE", 15), FP.rate("kd", "Lãi vay kD", 10), FP.rate("t", "Thuế suất TNDN", 20)],
  expect: [[0, 0.122, 1e-9]], src: ["PT-DT-CK", "TVTC-BLPHCK", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const tot = v.e + v.d, w = v.e / tot * v.ke + v.d / tot * v.kd * (1 - v.t);
    S.raw(`WACC = E/V × kE + D/V × kD × (1 − t) = ${S.f(v.e / tot, 4)} × ${S.p(v.ke)} + ${S.f(v.d / tot, 4)} × ${S.p(v.kd)} × ${S.f(1 - v.t, 4)} = ${S.p(w)}`);
    return [RP("WACC", w)];
  },
}, {
  id: "eq-residual-ev", tab: "equity", title: "Thu nhập thặng dư RI & EV/EBITDA", kw: "residual income ri ev ebitda",
  fields: [FP.num("ni", "Lợi nhuận sau thuế", 180), FP.num("bv", "Vốn CSH đầu kỳ", 1200), FP.rate("re", "Chi phí vốn CSH", 12),
    FP.num("cap", "Vốn hoá thị trường", 8000), FP.num("debt", "Nợ vay", 3000), FP.num("cash", "Tiền & tương đương", 1000), FP.num("ebitda", "EBITDA", 1250)],
  expect: [[0, 36, 1e-9], [1, 8, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const ri = v.ni - v.bv * v.re, ev = v.cap + v.debt - v.cash;
    S.raw(`RI = NI − BV0 × re = ${S.f(v.ni)} − ${S.f(v.bv)} × ${S.p(v.re)} = ${S.f(ri, 2)}`);
    S.raw(`EV = ${S.f(v.cap)} + ${S.f(v.debt)} − ${S.f(v.cash)} = ${S.f(ev)};  EV/EBITDA = ${S.f(ev / v.ebitda, 4)}`);
    return [R("Thu nhập thặng dư RI", ri, 2), R("EV/EBITDA", ev / v.ebitda, 4), R("EV", ev, 2)];
  },
});
;
// --- js/calcs/equity-per-share-and-financial-ratio-calculators.js ---
// Per-share figures (BV, EPS, DPS, outstanding shares, split) + liquidity, DuPont and one-year return at constant P/E.
Calc.add({
  id: "eq-book-value", tab: "equity", title: "Giá trị sổ sách mỗi cổ phiếu (BV)", kw: "bv book value gia tri so sach",
  fields: [FP.num("ta", "Tổng tài sản", 500), FP.num("std", "Nợ ngắn hạn", 100), FP.num("ltd", "Nợ dài hạn", 150), FP.num("pref", "Giá trị cổ phần ưu đãi", 50), FP.num("sh", "Số CP phổ thông lưu hành", 20, { hint: "cùng thang đơn vị: tỷ đồng / triệu cp ⇒ × 1.000 ra đồng" }), FP.num("scale", "Hệ số đổi đơn vị (tỷ/triệu = 1000)", 1000)],
  expect: [[0, 10000, 1e-9]], src: ["CBTTCK", "PT-BC-TC-DN", "MG-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const bv = (v.ta - v.std - v.ltd - v.pref) / v.sh * v.scale;
    S.raw(`BV = (${S.f(v.ta)} − ${S.f(v.std)} − ${S.f(v.ltd)} − ${S.f(v.pref)}) / ${S.f(v.sh)} × ${S.f(v.scale)} = ${S.f(bv, 2)}`);
    return [R("BV mỗi cổ phiếu", bv, 2)];
  },
}, {
  id: "eq-eps-dps", tab: "equity", title: "Cổ phiếu lưu hành, EPS, cổ tức/cp", kw: "co phieu quy luu hanh eps co tuc moi co phan",
  fields: [FP.num("issued", "Số CP đã phát hành", 600000), FP.num("treasury", "Cổ phiếu quỹ", 40000), FP.num("ni", "Lợi nhuận ròng (đồng)", 800e6),
    FP.num("prefd", "Cổ tức ưu đãi (đồng)", 0), FP.num("div", "Tổng cổ tức chi trả (đồng)", 560e6)],
  expect: [[0, 1000, 1e-9], [1, 560000, 0]], src: ["CBTTCK", "PT-BC-TC-DN", "PL-CK-TTCK", "MG-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const out = v.issued - v.treasury, eps = (v.ni - v.prefd) / out, dps = v.div / out;
    S.step("CP lưu hành = đã phát hành − cổ phiếu quỹ = {a} − {b} = {o} (cổ phiếu quỹ không nhận cổ tức)", { a: S.f(v.issued), b: S.f(v.treasury), o: S.f(out) });
    S.raw(`EPS = (${S.f(v.ni)} − ${S.f(v.prefd)}) / ${S.f(out)} = ${S.f(eps, 2)};  DPS = ${S.f(v.div)} / ${S.f(out)} = ${S.f(dps, 2)}`);
    S.step("Tỷ lệ chi trả cổ tức = DPS / EPS = {x}", { x: S.p(dps / eps) });
    return [R("Cổ tức mỗi cổ phần", dps, 2), R("Cổ phiếu lưu hành", out, 0), R("EPS", eps, 2), RP("Tỷ lệ chi trả", dps / eps)];
  },
}, {
  id: "eq-split", tab: "equity", title: "Tách / gộp cổ phiếu", kw: "tach gop co phieu split menh gia",
  fields: [FP.num("sh", "Số CP lưu hành", 10e6), FP.num("par", "Mệnh giá", 10000), FP.num("a", "Tỷ lệ tách a (a:b)", 1), FP.num("b", "Tỷ lệ tách b", 2), FP.num("p", "Giá trước tách (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 20e6, 0], [1, 5000, 1e-9]], src: "CBTTCK",
  solve(v, S) {
    const k = v.b / v.a, out = [R("Số CP sau tách", v.sh * k, 0), R("Mệnh giá mới", v.par / k, 2), R("Vốn điều lệ (không đổi)", v.sh * v.par, 0)];
    S.step("Tách {a}:{b} ⇒ số cổ phiếu × {k}, mệnh giá ÷ {k}; vốn điều lệ giữ nguyên {c}.", { a: S.f(v.a), b: S.f(v.b), k: S.f(k), c: S.f(v.sh * v.par) });
    if (Number.isFinite(v.p)) { out.push(R("Giá lý thuyết sau tách", v.p / k, 2)); S.raw(`P = ${S.f(v.p)} / ${S.f(k)} = ${S.f(v.p / k, 2)}`); }
    return out;
  },
}, {
  id: "eq-ownership", tab: "equity", title: "Tỷ lệ sở hữu sau phát hành thêm (pha loãng)", kw: "ty le so huu pha loang co tuc co phieu thuong quyen mua phat hanh rieng le",
  fields: [FP.num("n", "Số CP đang lưu hành", 40e6), FP.num("h", "Số CP nhà đầu tư nắm giữ", 2.4e6), FP.num("add", "Số CP phát hành thêm", 8e6),
    FP.num("got", "Số CP mới nhà đầu tư nhận / mua", 0, { hint: "cổ tức CP, thưởng, quyền mua thực hiện đủ: = nắm giữ × tỷ lệ; phát hành riêng lẻ hoặc bán quyền: 0" })],
  expect: [[1, 0.05, 1e-9]], src: ["CBTTCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.n > 0 && v.h >= 0 && v.h <= v.n)) S.fail("Số CP nắm giữ phải từ 0 đến số CP đang lưu hành.");
    if (!(v.add >= 0 && v.got >= 0 && v.got <= v.add)) S.fail("Số CP nhà đầu tư nhận không vượt số CP phát hành thêm.");
    const a = v.h / v.n, b = (v.h + v.got) / (v.n + v.add);
    S.raw(`${S.f(v.h)} / ${S.f(v.n)} = ${S.p(a, 4)}  →  (${S.f(v.h)} + ${S.f(v.got)}) / (${S.f(v.n)} + ${S.f(v.add)}) = ${S.p(b, 4)}`);
    S.step("Phát hành chia theo tỷ lệ sở hữu (cổ tức cổ phiếu, thưởng, tách) không đổi tỷ lệ sở hữu; chỉ cổ phiếu bán cho người khác mới pha loãng.");
    return [RP("Tỷ lệ sở hữu trước", a, 4), RP("Tỷ lệ sở hữu sau", b, 4)];
  },
}, {
  id: "eq-liquidity", tab: "equity", title: "Tỷ số thanh toán", kw: "thanh toan hien hanh nhanh tien mat current quick cash ratio",
  fields: [FP.num("cash", "Tiền", 80), FP.num("sec", "Chứng khoán ngắn hạn", 40), FP.num("ar", "Các khoản phải thu", 150), FP.num("inv", "Hàng tồn kho", 230),
    FP.num("ca", "Tổng tài sản ngắn hạn", 500), FP.num("cl", "Nợ ngắn hạn", 250)],
  expect: [[0, 1.08, 1e-9], [1, 2, 1e-9]], src: ["PT-DT-CK", "PT-BC-TC-DN", "MG-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const q = (v.cash + v.sec + v.ar) / v.cl;
    S.raw(`${T("Thanh toán nhanh")} = (${S.f(v.cash)} + ${S.f(v.sec)} + ${S.f(v.ar)}) / ${S.f(v.cl)} = ${S.f(q, 4)}`);
    S.raw(`${T("Thanh toán hiện hành")} = ${S.f(v.ca)} / ${S.f(v.cl)} = ${S.f(v.ca / v.cl, 4)};  ${T("Tiền mặt")} = (${S.f(v.cash)} + ${S.f(v.sec)}) / ${S.f(v.cl)} = ${S.f((v.cash + v.sec) / v.cl, 4)}`);
    return [R("Tỷ suất thanh toán nhanh", q, 4), R("Tỷ suất thanh toán hiện hành", v.ca / v.cl, 4), R("Tỷ suất tiền mặt", (v.cash + v.sec) / v.cl, 4)];
  },
}, {
  id: "eq-dupont", tab: "equity", title: "DuPont: ROE = biên LN × vòng quay × đòn bẩy", kw: "dupont roe roa bien loi nhuan vong quay don bay",
  fields: [FP.rate("npm", "Biên lợi nhuận ròng", 8), FP.num("tat", "Vòng quay tổng tài sản", 1.5), FP.num("lev", "Đòn bẩy (Tổng TS / VCSH)", 2)],
  expect: [[0, 0.24, 1e-9], [1, 0.12, 1e-9]], src: ["PT-DT-CK", "PT-BC-TC-DN", "TVTC-BLPHCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const roa = v.npm * v.tat;
    S.raw(`ROA = ${S.p(v.npm)} × ${S.f(v.tat)} = ${S.p(roa)};  ROE = ROA × ${S.f(v.lev)} = ${S.p(roa * v.lev)}`);
    return [RP("ROE", roa * v.lev), RP("ROA", roa)];
  },
}, {
  id: "eq-hpr-constant-pe", tab: "equity", title: "Lợi suất 1 năm khi P/E không đổi", kw: "pe khong doi tong muc sinh loi ky dau tu co phieu",
  fields: [FP.num("p", "Giá hiện tại", 30000), FP.num("eps1", "EPS năm tới", 2500), FP.rate("pay", "Tỷ lệ chi trả cổ tức", 40), FP.rate("g", "Tăng trưởng EPS & cổ tức", 8)],
  expect: [[0, 0.11333, 0.00001]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const pe = v.p / v.eps1, eps2 = v.eps1 * (1 + v.g), p1 = pe * eps2, d1 = v.eps1 * v.pay, r = (p1 - v.p + d1) / v.p;
    S.raw(`P/E = ${S.f(v.p)} / ${S.f(v.eps1)} = ${S.f(pe, 4)};  EPS2 = ${S.f(eps2, 2)};  P1 = ${S.f(p1, 2)};  D1 = ${S.f(d1, 2)}`);
    S.raw(`R = (${S.f(p1, 2)} − ${S.f(v.p)} + ${S.f(d1, 2)}) / ${S.f(v.p)} = ${S.p(r)}`);
    return [RP("Tổng mức sinh lời", r), R("Giá cuối năm P1", p1, 2)];
  },
});
;
// --- js/calcs/financial-statement-cashflow-forecast-and-growth-calculators.js ---
// Cash flow & forecasting (PT-BC-TC-DN): indirect CFO (TT200), goodwill, chain substitution, PRAT growth solved for any factor, AFN, financing feedback.
const FSA_PRAT = { g: "Tăng trưởng bền vững g", P: "Hệ số lãi ròng P", R: "Tỷ lệ lợi nhuận giữ lại R", A: "Vòng quay tổng tài sản A", T: "Đòn bẩy tài chính T" };
const FSA_EFFECTS = ["Ảnh hưởng nhân tố 1", "Ảnh hưởng nhân tố 2", "Ảnh hưởng nhân tố 3", "Ảnh hưởng nhân tố 4", "Ảnh hưởng nhân tố 5"];

Calc.add({
  id: "fsa-cfo-indirect", tab: "fsa", title: "Lưu chuyển tiền từ HĐKD — phương pháp gián tiếp (TT200)", kw: "luu chuyen tien thuan hoat dong kinh doanh gian tiep ma 08 ma 20 khau hao von luu dong lai vay da tra thue da nop",
  fields: [FP.num("ebt", "Lợi nhuận trước thuế", 3500), FP.num("dep", "Khấu hao TSCĐ", 400), FP.num("prov", "Trích lập dự phòng (hoàn nhập ghi âm)", 0),
    FP.num("invGain", "Lãi từ hoạt động đầu tư (cổ tức, lãi cho vay, lãi thanh lý)", 500), FP.num("intExp", "Chi phí lãi vay", 300),
    FP.num("dAr", "Tăng khoản phải thu (giảm ghi âm)", 600), FP.num("dInv", "Tăng hàng tồn kho (giảm ghi âm)", -800), FP.num("dAp", "Tăng khoản phải trả (giảm ghi âm)", -1200),
    FP.num("dPre", "Tăng chi phí trả trước (giảm ghi âm)", 0), FP.num("intPaid", "Tiền lãi vay đã trả", 250), FP.num("taxPaid", "Thuế TNDN đã nộp", 1200)],
  expect: [[0, 3700, 1e-9], [1, 1250, 1e-9]], src: ["PT-BC-TC-DN", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m08 = v.ebt + v.dep + v.prov - v.invGain + v.intExp, m20 = m08 - v.dAr - v.dInv + v.dAp - v.dPre - v.intPaid - v.taxPaid;
    S.raw(`${T("Mã 08")} = ${S.f(v.ebt)} + ${S.f(v.dep)} + ${S.f(v.prov)} − ${S.f(v.invGain)} + ${S.f(v.intExp)} = ${S.f(m08)}`);
    S.step("Tài sản lưu động tăng ⇒ trừ, nợ phải trả tăng ⇒ cộng; cổ tức, lãi được nhận thuộc hoạt động đầu tư nên loại khỏi HĐKD.");
    S.raw(`${T("Mã 20")} = ${S.f(m08)} − (${S.f(v.dAr)}) − (${S.f(v.dInv)}) + (${S.f(v.dAp)}) − (${S.f(v.dPre)}) − ${S.f(v.intPaid)} − ${S.f(v.taxPaid)} = ${S.f(m20)}`);
    return [R("Lợi nhuận từ HĐKD trước thay đổi vốn lưu động (mã 08)", m08, 2), R("Lưu chuyển tiền thuần từ HĐKD (mã 20)", m20, 2)];
  },
}, {
  id: "fsa-goodwill", tab: "fsa", title: "Lợi thế thương mại khi hợp nhất & phân bổ", kw: "loi the thuong mai hop nhat kinh doanh gia phi gia tri hop ly tai san thuan phan bo vas 11",
  fields: [FP.num("cost", "Giá phí hợp nhất / khoản đầu tư", 600), FP.rate("own", "Tỷ lệ sở hữu", 100), FP.num("fair", "Tài sản thuần theo giá trị hợp lý (TS − nợ phải trả)", 560),
    FP.num("life", "Thời gian phân bổ (năm, tối đa 10)", 10), FP.num("used", "Số năm đã phân bổ", 0)],
  expect: [[0, 40, 1e-9], [1, 4, 1e-9]], src: ["PT-BC-TC-DN", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.life > 0 && v.life <= 10 && v.used >= 0 && v.used <= v.life)) S.fail("Thời gian phân bổ phải từ trên 0 đến 10 năm và số năm đã phân bổ không vượt quá thời gian phân bổ.");
    const gw = v.cost - v.own * v.fair;
    S.raw(`${T("LTTM")} = ${S.f(v.cost)} − ${S.p(v.own)} × ${S.f(v.fair)} = ${S.f(gw)}`);
    if (gw < 0) { S.step("LTTM âm (giá phí thấp hơn phần sở hữu trong tài sản thuần) ⇒ ghi nhận ngay vào thu nhập khác trong kỳ."); return [R("Lợi thế thương mại", gw, 2)]; }
    const yearly = gw / v.life;
    S.raw(`${T("Phân bổ mỗi năm")} = ${S.f(gw)} / ${S.f(v.life)} = ${S.f(yearly)};  ${T("Giá trị còn lại")} = ${S.f(gw)} − ${S.f(yearly)} × ${S.f(v.used)} = ${S.f(gw - yearly * v.used)}`);
    return [R("Lợi thế thương mại", gw, 2), R("Phân bổ mỗi năm", yearly, 2), R("Giá trị còn lại", gw - yearly * v.used, 2)];
  },
}, {
  id: "fsa-chain-substitution", tab: "fsa", title: "Phương pháp thay thế liên hoàn (chỉ tiêu = tích các nhân tố)", kw: "thay the lien hoan phuong phap loai tru anh huong nhan to phan tich bien dong",
  fields: [FP.list("base", "Các nhân tố kỳ gốc (theo thứ tự thay thế)", [1000, 0.54, 120]), FP.list("cur", "Các nhân tố kỳ phân tích (cùng thứ tự)", [1200, 0.52, 125])],
  expect: [[0, 12960, 1e-6], [1, -2880, 1e-6], [2, 3120, 1e-6], [3, 13200, 1e-6]], src: ["PT-BC-TC-DN", "CCHN-PTTC"],
  solve(v, S) {
    const n = v.base.length;
    if (n < 2 || n > 5 || v.cur.length !== n) S.fail("Cần 2–5 nhân tố, kỳ gốc và kỳ phân tích có cùng số nhân tố.");
    const prod = xs => xs.reduce((a, b) => a * b, 1), out = [];
    let prev = prod(v.base);
    S.raw(`Y0 = ${v.base.map(x => S.f(x)).join(" × ")} = ${S.f(prev)}`);
    for (let i = 0; i < n; i++) {
      const mix = v.cur.slice(0, i + 1).concat(v.base.slice(i + 1)), y = prod(mix);
      S.raw(`${T("Thay nhân tố {i}", { i: i + 1 })}: ${mix.map(x => S.f(x)).join(" × ")} = ${S.f(y)} ⇒ Δ = ${S.f(y - prev)}`);
      out.push(R(FSA_EFFECTS[i], y - prev, 4)); prev = y;
    }
    S.raw(`ΔY = ${S.f(prev)} − ${S.f(prod(v.base))} = ${S.f(prev - prod(v.base))}`);
    return [...out, R("Tổng biến động", prev - prod(v.base), 4)];
  },
}, {
  id: "fsa-prat-growth", tab: "fsa", title: "Tăng trưởng bền vững g = P × R × A × T — tìm nhân tố còn thiếu", kw: "tang truong ben vung prat he so lai rong ty le giu lai vong quay tai san don bay tim nguoc",
  fields: [FP.sel("find", "Cần tìm", "A", [["g", "g — tăng trưởng bền vững"], ["P", "P — LNST / doanh thu"], ["R", "R — tỷ lệ lợi nhuận giữ lại"], ["A", "A — vòng quay tổng tài sản"], ["T", "T — Tổng tài sản / VCSH"]]),
    FP.rate("P", "P — LNST / doanh thu", 5), FP.rate("R", "R — tỷ lệ lợi nhuận giữ lại (1 − tỷ lệ cổ tức)", 40), FP.num("A", "A — vòng quay tổng tài sản", 4),
    FP.num("T", "T — Tổng tài sản / VCSH", 1.2), FP.rate("g", "g — tăng trưởng bền vững", 9.6)],
  expect: [[0, 4, 1e-9], [1, 0.24, 1e-9]], src: ["PT-BC-TC-DN", "CCHN-PTTC"],
  solve(v, S) {
    const k = { ...v }, others = ["P", "R", "A", "T"].filter(x => x !== v.find);
    if (v.find !== "g") {
      const den = others.reduce((a, x) => a * k[x], 1);
      if (!(den > 0)) S.fail("Các nhân tố đã biết phải lớn hơn 0.");
      k[v.find] = v.g / den;
      if ((v.find === "P" || v.find === "R") && !(k[v.find] <= 1)) S.fail("{x} tìm được vượt 100% ⇒ số liệu không nhất quán.", { x: v.find });
      S.raw(`${v.find} = g / (${others.join(" × ")}) = ${S.p(v.g)} / ${S.f(den)} = ${S.f(k[v.find])}`);
    } else {
      k.g = v.P * v.R * v.A * v.T;
      S.raw(`g = ${S.p(v.P)} × ${S.p(v.R)} × ${S.f(v.A)} × ${S.f(v.T)} = ${S.p(k.g)}`);
    }
    const roe = k.P * k.A * k.T;
    S.raw(`ROE = P × A × T = ${S.p(roe)};  g = ROE × R = ${S.p(roe * k.R)}`);
    const label = FSA_PRAT[v.find];
    return [v.find === "A" || v.find === "T" ? R(label, k[v.find], 4) : RP(label, k[v.find]), RP("ROE", roe)];
  },
}, {
  id: "fsa-afn", tab: "fsa", title: "Nhu cầu vốn bổ sung từ bên ngoài (AFN) theo % doanh thu", kw: "du bao nhu cau von bo sung afn efn phan tram doanh thu no chu ky loi nhuan giu lai cong suat",
  fields: [FP.num("s0", "Doanh thu năm gốc", 20000), FP.rate("gs", "Tốc độ tăng doanh thu", 20), FP.num("ca", "Tài sản lưu động năm gốc", 8000), FP.num("fa", "Tài sản cố định năm gốc", 6000),
    FP.sel("cap", "Công suất TSCĐ", "spare", [["spare", "Còn công suất — TSCĐ không tăng"], ["full", "Hết công suất — TSCĐ tăng theo doanh thu"]]),
    FP.num("cl", "Nợ phải trả có tính chu kỳ (phải trả người bán, phải trả khác…)", 3000), FP.rate("npm", "Biên LNST / doanh thu", 5), FP.rate("pay", "Tỷ lệ chi trả cổ tức", 40)],
  expect: [[0, 280, 1e-6], [1, 4000, 1e-9]], src: ["PT-BC-TC-DN", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.s0 > 0)) S.fail("Doanh thu năm gốc phải lớn hơn 0.");
    const ds = v.s0 * v.gs, s1 = v.s0 + ds, assets = v.ca + (v.cap === "full" ? v.fa : 0);
    const needA = assets / v.s0 * ds, spont = v.cl / v.s0 * ds, re = s1 * v.npm * (1 - v.pay), afn = needA - spont - re;
    S.raw(`Δ${T("DT")} = ${S.f(v.s0)} × ${S.p(v.gs)} = ${S.f(ds)};  ${T("TS tăng")} = ${S.f(assets)} / ${S.f(v.s0)} × ${S.f(ds)} = ${S.f(needA)}`);
    S.raw(`${T("Nợ chu kỳ tăng")} = ${S.f(v.cl)} / ${S.f(v.s0)} × ${S.f(ds)} = ${S.f(spont)};  ${T("LN giữ lại")} = ${S.f(s1)} × ${S.p(v.npm)} × (1 − ${S.p(v.pay)}) = ${S.f(re)}`);
    S.step(afn > 0 ? "AFN > 0 ⇒ cần huy động thêm vốn bên ngoài." : "AFN ≤ 0 ⇒ thừa vốn, không cần huy động bên ngoài.");
    return [R("Nhu cầu vốn bên ngoài (AFN)", afn, 2), R("Doanh thu tăng thêm", ds, 2), R("Tài sản cần tăng", needA, 2), R("Lợi nhuận giữ lại", re, 2)];
  },
}, {
  id: "fsa-financing-feedback", tab: "fsa", title: "Tác động của vay bổ sung: lãi vay, thuế TNDN, LNST, lợi nhuận giữ lại", kw: "tai tro bo sung vay lai vay giam thue thu nhap la chan thue vong lap du bao",
  fields: [FP.num("gap", "Số vốn còn thiếu", 20000), FP.rate("share", "Tỷ lệ tài trợ bằng vay", 50), FP.rate("i", "Lãi suất vay / năm", 10),
    FP.rate("t", "Thuế suất TNDN", 25), FP.rate("pay", "Tỷ lệ chi trả cổ tức", 0)],
  expect: [[0, 1000, 1e-9], [1, 250, 1e-9], [2, 750, 1e-9]], src: ["PT-BC-TC-DN", "CCHN-PTTC"],
  solve(v, S) {
    const loan = v.gap * v.share, interest = loan * v.i, tax = interest * v.t, ni = interest - tax;
    S.raw(`${T("Vay")} = ${S.f(v.gap)} × ${S.p(v.share)} = ${S.f(loan)};  ${T("Lãi vay tăng")} = ${S.f(loan)} × ${S.p(v.i)} = ${S.f(interest)}`);
    S.raw(`${T("Thuế giảm")} = ${S.f(interest)} × ${S.p(v.t)} = ${S.f(tax)};  ${T("LNST giảm")} = ${S.f(interest)} − ${S.f(tax)} = ${S.f(ni)};  ${T("LN giữ lại giảm")} = ${S.f(ni)} × (1 − ${S.p(v.pay)}) = ${S.f(ni * (1 - v.pay))}`);
    return [R("Lãi vay tăng thêm", interest, 2), R("Thuế TNDN giảm", tax, 2), R("LNST giảm", ni, 2), R("Lợi nhuận giữ lại giảm", ni * (1 - v.pay), 2)];
  },
});
;
// --- js/calcs/financial-statement-ratio-analysis-calculators.js ---
// Financial-statement ratios (PT-BC-TC-DN): reverse liquidity, leverage identities, weighted EPS, profitability & coverage, turnover, 5-factor Dupont.
// fsaAvg: one value as is, or [opening, closing] ⇒ average (textbook ratios use averages).
const fsaAvg = (xs, S, f) => xs.length === 1 ? xs[0] : xs.length === 2 ? (xs[0] + xs[1]) / 2 : S.fail("{f}: nhập 1 số hoặc 2 số (đầu kỳ, cuối kỳ).", { f: T(f) });
Calc.add({
  id: "fsa-reverse-liquidity", tab: "fsa", title: "Tính ngược từ hệ số thanh toán: nợ ngắn hạn, HTK, doanh thu, kỳ thu tiền", kw: "thanh toan nhanh hien hanh vong quay hang ton kho ky thu tien binh quan hieu suat su dung tai san ngan han dai han tinh nguoc",
  fields: [FP.num("quick", "Hệ số thanh toán nhanh", 1.4), FP.num("cur", "Hệ số thanh toán hiện hành", 3), FP.num("it", "Vòng quay HTK (doanh thu thuần / HTK)", 6),
    FP.num("ca", "Tài sản ngắn hạn", 810), FP.num("cash", "Tiền, tương đương tiền & đầu tư tài chính ngắn hạn", 200), FP.num("ta", "Tổng tài sản", 3000), FP.num("days", "Số ngày trong năm", 360)],
  expect: [[0, 270, 1e-9], [1, 432, 1e-9], [2, 2592, 1e-9], [3, 178, 1e-9], [4, 24.72222, 0.00001], [5, 60, 1e-9], [7, 1.18356, 0.00001]], src: ["PT-BC-TC-DN", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.cur > 0 && v.it > 0 && v.ta > v.ca)) S.fail("Hệ số hiện hành, vòng quay HTK phải lớn hơn 0 và tổng tài sản lớn hơn tài sản ngắn hạn.");
    if (!(v.quick >= 0 && v.quick < v.cur)) S.fail("Hệ số thanh toán nhanh phải từ 0 và nhỏ hơn hệ số hiện hành.");
    const cl = v.ca / v.cur, inv = v.ca - v.quick * cl, sales = v.it * inv, ar = v.ca - v.cash - inv, fa = v.ta - v.ca;
    if (ar < 0) S.fail("Tiền & đầu tư ngắn hạn cộng HTK vượt tài sản ngắn hạn ⇒ phải thu âm, kiểm tra lại số liệu.");
    S.raw(`${T("Nợ ngắn hạn")} = ${S.f(v.ca)} / ${S.f(v.cur)} = ${S.f(cl)}`);
    S.raw(`${T("HTK")} = ${S.f(v.ca)} − ${S.f(v.quick)} × ${S.f(cl)} = ${S.f(inv)}`);
    S.raw(`${T("Doanh thu thuần")} = ${S.f(v.it)} × ${S.f(inv)} = ${S.f(sales)}`);
    S.raw(`${T("Phải thu")} = ${S.f(v.ca)} − ${S.f(v.cash)} − ${S.f(inv)} = ${S.f(ar)};  ${T("Kỳ thu tiền")} = ${S.f(v.days)} × ${S.f(ar)} / ${S.f(sales)} = ${S.f(v.days * ar / sales)}`);
    S.raw(`${T("Số ngày tồn kho")} = ${S.f(v.days)} / ${S.f(v.it)} = ${S.f(v.days / v.it)};  ${T("Hiệu suất TSNH")} = ${S.f(sales)} / ${S.f(v.ca)} = ${S.f(sales / v.ca)};  ${T("Hiệu suất TSDH")} = ${S.f(sales)} / ${S.f(fa)} = ${S.f(sales / fa)}`);
    return [R("Nợ ngắn hạn", cl, 2), R("Hàng tồn kho", inv, 2), R("Doanh thu thuần", sales, 2), R("Các khoản phải thu", ar, 2),
      R("Kỳ thu tiền bình quân (ngày)", v.days * ar / sales, 2), R("Số ngày tồn kho bình quân", v.days / v.it, 2),
      R("Hiệu suất sử dụng tài sản ngắn hạn", sales / v.ca, 4), R("Hiệu suất sử dụng tài sản dài hạn", sales / fa, 4)];
  },
}, {
  id: "fsa-leverage-identity", tab: "fsa", title: "Đòn bẩy: Nợ/TS ↔ Nợ/VCSH ↔ TS/VCSH và ROA → ROE, ROS", kw: "ty so no tren tong tai san von chu so huu don bay tai chinh roe roa ros hieu suat su dung tong tai san",
  fields: [FP.sel("basis", "Tỷ số đã biết", "da", [["da", "Nợ phải trả / Tổng tài sản"], ["de", "Nợ phải trả / VCSH"], ["em", "Tổng tài sản / VCSH"]]),
    FP.num("x", "Giá trị tỷ số đã biết (lần, vd Nợ/TS 50% nhập 0,5)", 0.5), FP.rate("roa", "ROA", 15), FP.num("tat", "Hiệu suất sử dụng tổng tài sản (vòng)", 2)],
  expect: [[0, 1, 1e-12], [1, 0.5, 1e-12], [2, 2, 1e-12], [3, 0.3, 1e-12], [4, 0.075, 1e-12]], src: ["PT-BC-TC-DN", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.x > 0) || (v.basis === "da" && v.x >= 1) || (v.basis === "em" && v.x <= 1)) S.fail("Tỷ số không hợp lệ: Nợ/TS phải trong (0; 1), TS/VCSH phải lớn hơn 1.");
    if (!(v.tat > 0)) S.fail("Hiệu suất sử dụng tổng tài sản phải lớn hơn 0.");
    const da = v.basis === "da" ? v.x : v.basis === "de" ? v.x / (1 + v.x) : 1 - 1 / v.x;
    const de = da / (1 - da), em = 1 / (1 - da), roe = v.roa * em;
    S.raw(`${T("Nợ/TS")} = ${S.f(da)};  ${T("Nợ/VCSH")} = ${T("Nợ/TS")} / (1 − ${T("Nợ/TS")}) = ${S.f(de)};  ${T("TS/VCSH")} = 1 / (1 − ${T("Nợ/TS")}) = ${S.f(em)}`);
    S.raw(`ROE = ROA × ${T("TS/VCSH")} = ${S.p(v.roa)} × ${S.f(em)} = ${S.p(roe)};  ROS = ROA / ${T("vòng quay TS")} = ${S.p(v.roa)} / ${S.f(v.tat)} = ${S.p(v.roa / v.tat)}`);
    S.step("Hiệu suất sử dụng VCSH = vòng quay TS × TS/VCSH = {x} vòng.", { x: S.f(v.tat * em) });
    return [R("Nợ phải trả / VCSH", de, 4), R("Nợ phải trả / Tổng tài sản", da, 4), R("Tổng tài sản / VCSH", em, 4), RP("ROE", roe), RP("ROS", v.roa / v.tat), R("Hiệu suất sử dụng VCSH", v.tat * em, 4)];
  },
}, {
  id: "fsa-weighted-eps-pe", tab: "fsa", title: "EPS theo số cổ phiếu lưu hành bình quân & P/E", kw: "eps so co phieu luu hanh binh quan gia quyen phat hanh them tang von p/e",
  fields: [FP.num("sh0", "Số cổ phiếu đầu năm (triệu cp)", 100), FP.num("bonus", "Cổ phiếu thưởng / trả cổ tức bằng cổ phiếu (triệu cp, tính từ đầu năm)", 0), FP.num("add", "Số cổ phiếu phát hành thêm có thu tiền (triệu cp, âm nếu mua cổ phiếu quỹ)", 100),
    FP.num("months", "Số tháng cổ phiếu mới lưu hành trong năm", 9), FP.num("ni", "Lợi nhuận sau thuế (tỷ đồng)", 160), FP.num("prefd", "Cổ tức ưu đãi (tỷ đồng)", 0), FP.num("p", "Giá cổ phiếu hiện tại (đồng)", 25000)],
  expect: [[0, 175, 1e-9], [1, 914.2857, 0.0001], [2, 27.34375, 1e-6]], src: ["PT-BC-TC-DN", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.months >= 0 && v.months <= 12)) S.fail("Số tháng lưu hành phải từ 0 đến 12.");
    const w = v.sh0 + v.bonus + v.add * v.months / 12;
    if (!(w > 0)) S.fail("Số cổ phiếu lưu hành bình quân phải lớn hơn 0.");
    const eps = (v.ni - v.prefd) * 1e9 / (w * 1e6);
    S.step("Cổ phiếu thưởng / cổ tức bằng cổ phiếu không thu tiền ⇒ tính như lưu hành từ đầu năm (VAS 30).");
    S.raw(`${T("CP bình quân")} = ${S.f(v.sh0)} + ${S.f(v.bonus)} + ${S.f(v.add)} × ${S.f(v.months)}/12 = ${S.f(w)} ${T("triệu")}`);
    S.raw(`EPS = (${S.f(v.ni)} − ${S.f(v.prefd)}) ${T("tỷ")} / ${S.f(w)} ${T("triệu")} = ${S.f(eps, 2)}`);
    if (eps > 0) S.raw(`P/E = ${S.f(v.p)} / ${S.f(eps, 2)} = ${S.f(v.p / eps)}`);
    return [R("Số cổ phiếu lưu hành bình quân (triệu)", w, 4), R("EPS", eps, 2, "đ"), eps > 0 ? R("P/E", v.p / eps, 4) : RT("P/E", T("Không xác định (EPS ≤ 0)"))];
  },
}, {
  id: "fsa-adjusted-eps-book-value", tab: "fsa", title: "EPS & thư giá điều chỉnh khi tách, thưởng, quyền mua (HOSE/SMES)", kw: "eps dieu chinh thu gia gia tri so sach gdkhq tach co phieu co tuc co phieu thuong quyen mua smes hose 4 quy gan nhat",
  fields: [FP.num("eps", "EPS 4 quý gần nhất (đồng)", 5000), FP.num("p", "Giá đóng cửa trước ngày GDKHQ (đồng)", 30000),
    FP.num("s", "Tỷ lệ tách / cổ tức CP / thưởng (CP mới / CP cũ)", 0, { hint: "tách 1:3 = 2; cổ tức CP 20% = 0,2" }), FP.num("r", "Tỷ lệ quyền mua (CP mới / CP cũ)", 0.5, { hint: "2:1 (sở hữu 2 được mua 1) = 0,5" }),
    FP.num("pr", "Giá phát hành quyền mua (đồng)", 15000), FP.num("eq", "Vốn chủ sở hữu cuối kỳ (tỷ đồng, tuỳ chọn)", 400, { opt: true }), FP.num("pref", "Cổ phiếu ưu đãi (tỷ đồng)", 0),
    FP.num("sh", "Số CP đang lưu hành cuối kỳ (triệu cp)", 20, { opt: true })],
  expect: [[2, 4166.6667, 0.0001], [4, 18333.3333, 0.0001]], src: ["PT-BC-TC-DN", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.p > 0 && v.s >= 0 && v.r >= 0 && v.pr >= 0)) S.fail("Giá phải lớn hơn 0; tỷ lệ và giá phát hành không âm.");
    if (v.r > 0 && v.pr >= v.p) S.fail("Quyền mua có giá ≥ thị giá không điều chỉnh EPS/thư giá (nhập tỷ lệ quyền mua = 0).");
    const n = 1 + v.s + v.r, adj = (v.p + v.pr * v.r) / n, k = adj / v.p;
    S.step("Theo HOSE (SMES áp dụng): EPS điều chỉnh khi tách/gộp, cổ tức bằng cổ phiếu, cổ phiếu thưởng, quyền mua giá thấp hơn thị giá — cùng tỷ lệ với giá tham chiếu ngày GDKHQ. Phát hành riêng lẻ chưa điều chỉnh đến quý sau; cổ tức tiền không điều chỉnh EPS.");
    S.raw(`P_adj = (${S.f(v.p)} + ${S.f(v.pr)} × ${S.f(v.r)}) / (1 + ${S.f(v.s)} + ${S.f(v.r)}) = ${S.f(adj, 2)};  k = P_adj / P = ${S.f(k, 6)}`);
    S.raw(`EPS' = ${S.f(v.eps)} × ${S.f(k, 6)} = ${S.f(v.eps * k, 2)}`);
    const out = [R("Giá tham chiếu điều chỉnh", adj, 2, "đ"), R("Hệ số điều chỉnh", k, 6), R("EPS điều chỉnh", v.eps * k, 2, "đ")];
    if (Number.isFinite(v.eq)) {
      if (!(v.sh > 0)) S.fail("Số CP đang lưu hành phải lớn hơn 0.");
      if (!(v.pref >= 0 && v.eq > v.pref)) S.fail("Cổ phiếu ưu đãi không âm và nhỏ hơn vốn chủ sở hữu.");
      const cash = v.pr * v.r * v.sh / 1e3, bv0 = (v.eq - v.pref) * 1e3 / v.sh, bv1 = (v.eq - v.pref + cash) * 1e3 / (v.sh * n);
      S.raw(`${T("Tiền quyền mua")} = ${S.f(v.pr)} × ${S.f(v.r)} × ${S.f(v.sh)} ${T("triệu")} = ${S.f(cash, 2)} ${T("tỷ")}`);
      S.raw(`${T("Thư giá")} = (${S.f(v.eq)} − ${S.f(v.pref)} + ${S.f(cash, 2)}) ${T("tỷ")} / (${S.f(v.sh)} × ${S.f(n)}) ${T("triệu")} = ${S.f(bv1, 2)}`);
      S.step("Phát hành không chia cho cổ đông hiện hữu (người lao động, cổ đông chiến lược) chưa điều chỉnh vào thư giá cho đến khi niêm yết.");
      out.push(R("Thư giá trước điều chỉnh", bv0, 2, "đ"), R("Thư giá điều chỉnh", bv1, 2, "đ"));
    }
    return out;
  },
}, {
  id: "fsa-profitability-coverage", tab: "fsa", title: "ROS, ROA, ROE, ROI (EBIT) & khả năng thanh toán lãi vay", kw: "roa roe ros roi bep ebit kha nang thanh toan lai vay loi nhuan truoc thue binh quan",
  fields: [FP.num("ni", "Lợi nhuận sau thuế", 320), FP.rate("t", "Thuế suất TNDN", 20), FP.num("int", "Chi phí lãi vay", 80), FP.num("s", "Doanh thu thuần", 2000),
    FP.list("ta", "Tổng tài sản (1 số, hoặc đầu kỳ + cuối kỳ ⇒ bình quân)", [2400]), FP.list("eq", "Vốn chủ sở hữu (1 số, hoặc đầu kỳ + cuối kỳ ⇒ bình quân)", [1600])],
  expect: [[0, 480, 1e-9], [1, 6, 1e-9], [2, 0.16, 1e-12], [3, 0.133333, 1e-6], [4, 0.2, 1e-12], [5, 0.2, 1e-12], [6, 0.16, 1e-12]], src: ["PT-BC-TC-DN", "PL-CK-TTCK", "MG-DT-CK", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.t < 1 && v.int >= 0 && v.s > 0)) S.fail("Thuế suất phải nhỏ hơn 100%, lãi vay không âm và doanh thu phải lớn hơn 0.");
    const ta = fsaAvg(v.ta, S, "Tổng tài sản"), eq = fsaAvg(v.eq, S, "Vốn chủ sở hữu"), ebt = v.ni / (1 - v.t), ebit = ebt + v.int;
    S.raw(`${T("LNTT")} = ${S.f(v.ni)} / (1 − ${S.p(v.t)}) = ${S.f(ebt)};  EBIT = ${S.f(ebt)} + ${S.f(v.int)} = ${S.f(ebit)}` + (v.int > 0 ? `;  EBIT / ${T("lãi vay")} = ${S.f(ebit / v.int)}` : ""));
    S.raw(`ROS = ${S.f(v.ni)} / ${S.f(v.s)} = ${S.p(v.ni / v.s)};  ROA = ${S.f(v.ni)} / ${S.f(ta)} = ${S.p(v.ni / ta)};  ROE = ${S.f(v.ni)} / ${S.f(eq)} = ${S.p(v.ni / eq)}`);
    S.raw(`ROI = EBIT / ${T("tổng vốn")} = ${S.f(ebit)} / ${S.f(ta)} = ${S.p(ebit / ta)};  ${T("ROA điều chỉnh")} = (${S.f(v.ni)} + ${S.f(v.int)} × (1 − ${S.p(v.t)})) / ${S.f(ta)} = ${S.p((v.ni + v.int * (1 - v.t)) / ta)}`);
    return [R("EBIT", ebit, 2), ...(v.int > 0 ? [R("Khả năng thanh toán lãi vay (lần)", ebit / v.int, 4)] : []), RP("ROS", v.ni / v.s), RP("ROA", v.ni / ta), RP("ROE", v.ni / eq),
      RP("ROI = EBIT / tổng vốn", ebit / ta), RP("ROA điều chỉnh (cộng lãi vay sau thuế)", (v.ni + v.int * (1 - v.t)) / ta)];
  },
}, {
  id: "fsa-activity-turnover", tab: "fsa", title: "Vòng quay tài sản, VCSH, hàng tồn kho, phải thu & số ngày", kw: "hieu suat su dung tong tai san vong quay hang ton kho so ngay ton kho ky thu tien binh quan phai thu chu ky kinh doanh",
  fields: [FP.num("s", "Doanh thu thuần", 2000), FP.num("cogs", "Giá vốn hàng bán", 1500), FP.list("ta", "Tổng tài sản (1 số, hoặc đầu kỳ + cuối kỳ ⇒ bình quân)", [1600]),
    FP.list("ca", "Tài sản ngắn hạn", [600]), FP.list("eq", "Vốn chủ sở hữu", [800]), FP.list("inv", "Hàng tồn kho", [100]),
    { ...FP.list("ar", "Các khoản phải thu (tuỳ chọn)", ""), opt: true }, FP.num("days", "Số ngày trong năm", 360)],
  expect: [[0, 1.25, 1e-12], [1, 2, 1e-12], [2, 2.5, 1e-12], [3, 2.5, 1e-12], [4, 15, 1e-12], [5, 24, 1e-12]], src: ["PT-BC-TC-DN", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const ta = fsaAvg(v.ta, S, "Tổng tài sản"), ca = fsaAvg(v.ca, S, "Tài sản ngắn hạn"), eq = fsaAvg(v.eq, S, "Vốn chủ sở hữu"), inv = fsaAvg(v.inv, S, "Hàng tồn kho"), fa = ta - ca, debt = ta - eq;
    if (!(fa > 0 && debt > 0 && inv > 0)) S.fail("Tổng tài sản phải lớn hơn tài sản ngắn hạn và vốn chủ sở hữu; hàng tồn kho phải lớn hơn 0.");
    S.raw(`${T("Vòng quay TS")} = ${S.f(v.s)} / ${S.f(ta)} = ${S.f(v.s / ta)};  ${T("TSDH")} = ${S.f(v.s)} / ${S.f(fa)} = ${S.f(v.s / fa)};  ${T("VCSH")} = ${S.f(v.s)} / ${S.f(eq)} = ${S.f(v.s / eq)};  ${T("NPT")} = ${S.f(v.s)} / ${S.f(debt)} = ${S.f(v.s / debt)}`);
    S.raw(`${T("Vòng quay HTK")} = ${S.f(v.cogs)} / ${S.f(inv)} = ${S.f(v.cogs / inv)};  ${T("Số ngày tồn kho")} = ${S.f(v.days)} × ${S.f(inv)} / ${S.f(v.cogs)} = ${S.f(v.days * inv / v.cogs)}`);
    const out = [R("Hiệu suất sử dụng tổng tài sản", v.s / ta, 4), R("Hiệu suất sử dụng tài sản dài hạn", v.s / fa, 4), R("Hiệu suất sử dụng VCSH", v.s / eq, 4),
      R("Hiệu suất sử dụng nợ phải trả", v.s / debt, 4), R("Vòng quay hàng tồn kho (giá vốn)", v.cogs / inv, 4), R("Số ngày tồn kho bình quân", v.days * inv / v.cogs, 2)];
    if (v.ar.length) {
      const ar = fsaAvg(v.ar, S, "Các khoản phải thu (tuỳ chọn)"), dso = v.days * ar / v.s;
      S.raw(`${T("Vòng quay phải thu")} = ${S.f(v.s)} / ${S.f(ar)} = ${S.f(v.s / ar)};  ${T("Kỳ thu tiền")} = ${S.f(v.days)} × ${S.f(ar)} / ${S.f(v.s)} = ${S.f(dso)};  ${T("Chu kỳ kinh doanh")} = ${S.f(v.days * inv / v.cogs + dso)}`);
      out.push(R("Vòng quay khoản phải thu", v.s / ar, 4), R("Kỳ thu tiền bình quân (ngày)", dso, 2), R("Chu kỳ kinh doanh (ngày tồn kho + kỳ thu tiền)", v.days * inv / v.cogs + dso, 2));
    }
    return out;
  },
}, {
  id: "fsa-dupont-5", tab: "fsa", title: "Dupont 5 nhân tố: gánh nặng thuế × gánh nặng lãi vay × biên EBIT × vòng quay × đòn bẩy", kw: "dupont 5 nhan to ganh nang thue lai vay bien ebit vong quay tai san don bay roe",
  fields: [FP.num("tb", "LNST / LNTT (gánh nặng thuế)", 0.8), FP.num("ib", "LNTT / EBIT (gánh nặng lãi vay)", 0.75), FP.rate("em", "EBIT / Doanh thu", 16),
    FP.num("tat", "Doanh thu / Tổng tài sản", 1.25), FP.num("lev", "Tổng tài sản / VCSH", 2.4)],
  expect: [[0, 0.288, 1e-12], [1, 0.12, 1e-12]], src: ["PT-BC-TC-DN", "PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const roa = v.tb * v.ib * v.em * v.tat, roe = roa * v.lev;
    S.raw(`ROA = ${S.f(v.tb)} × ${S.f(v.ib)} × ${S.p(v.em)} × ${S.f(v.tat)} = ${S.p(roa)};  ROE = ROA × ${S.f(v.lev)} = ${S.p(roe)}`);
    S.step("Đòn bẩy kép = gánh nặng lãi vay × đòn bẩy tài chính = {x}.", { x: S.f(v.ib * v.lev) });
    return [RP("ROE", roe), RP("ROA", roa), R("Đòn bẩy kép", v.ib * v.lev, 4)];
  },
});
;
// --- js/calcs/fund-performance-allocation-and-immunization-calculators.js ---
// M²/T²/appraisal ratio, time-weighted vs Dietz return, constant-mix rebalancing, two-bond immunization, duration gap.
const tradeSide = n => (Math.abs(n) < 1e-9 ? T("Không giao dịch") : n < 0 ? T("Bán") : T("Mua"));

Calc.add({
  id: "perf-m2-appraisal", tab: "risk", title: "M², T² & tỷ số thẩm định (appraisal ratio)", kw: "m2 modigliani t2 treynor appraisal ratio ty so tham dinh rui ro rieng danh gia hieu qua quy",
  fields: [FP.rate("rp", "Lợi suất danh mục Rp", 35), FP.num("beta", "Beta danh mục", 1.2), FP.rate("sp", "Độ lệch chuẩn danh mục σp", 42), FP.rate("se", "Rủi ro riêng σ(e)", 18),
    FP.rate("rm", "Lợi suất thị trường Rm", 28), FP.rate("sm", "Độ lệch chuẩn thị trường σM", 30), FP.rate("rf", "Lãi suất phi rủi ro Rf", 6)],
  expect: [[0, -0.012857, 0.000001], [2, 0.026, 1e-9], [3, 0.144444, 0.000001]], src: ["QLQ", "CCHN-QLQ"],
  solve(v, S) {
    if (!v.sp || !v.beta || !v.se) S.fail("σp, beta và σ(e) phải khác 0.");
    const m2 = v.rf + (v.rp - v.rf) * v.sm / v.sp - v.rm, t2 = (v.rp - v.rf) / v.beta - (v.rm - v.rf), a = v.rp - (v.rf + v.beta * (v.rm - v.rf));
    S.raw(`M² = Rf + (Rp − Rf) × σM / σp − Rm = ${S.p(v.rf)} + ${S.p(v.rp - v.rf)} × ${S.p(v.sm)} / ${S.p(v.sp)} − ${S.p(v.rm)} = ${S.p(m2)}`);
    S.raw(`T² = (Rp − Rf) / β − (Rm − Rf) = ${S.p((v.rp - v.rf) / v.beta)} − ${S.p(v.rm - v.rf)} = ${S.p(t2)}`);
    S.raw(`α = Rp − [Rf + β(Rm − Rf)] = ${S.p(v.rp)} − ${S.p(v.rf + v.beta * (v.rm - v.rf))} = ${S.p(a)};  AR = α / σ(e) = ${S.f(a / v.se, 4)}`);
    S.step("M², T², α > 0 ⇒ quỹ vượt thị trường sau khi điều chỉnh rủi ro; tỷ số thẩm định đo alpha trên mỗi đơn vị rủi ro riêng.");
    return [RP("M²", m2), RP("T²", t2), RP("Alpha Jensen", a), R("Tỷ số thẩm định α / σ(e)", a / v.se, 4)];
  },
}, {
  id: "perf-twr-dietz", tab: "risk", title: "Lợi suất theo thời gian (TWR) & phương pháp Dietz", kw: "time weighted return twr dietz mwr dong tien vao ra danh gia hieu qua quy nav",
  fields: [FP.num("v0", "Giá trị đầu kỳ", 100), FP.list("ends", "Giá trị cuối từng kỳ con", [104, 130.2]), { ...FP.list("cf", "Dòng tiền vào (+) / ra (−) đầu kỳ con 2, 3…", [20]), opt: true }],
  expect: [[0, 0.092, 1e-9], [1, 0.092727, 0.000001]], src: ["QLQ", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    if (v.cf.length !== v.ends.length - 1) S.fail("Số dòng tiền phải bằng số kỳ con trừ 1.");
    let start = v.v0, g = 1;
    v.ends.forEach((e, i) => {
      const r = e / start - 1;
      S.raw(`r${i + 1} = ${S.f(e)} / ${S.f(start)} − 1 = ${S.p(r)}`);
      g *= 1 + r; start = e + (v.cf[i] || 0);
    });
    const twr = g - 1, flow = v.cf.reduce((s, c) => s + c, 0), end = v.ends[v.ends.length - 1], dz = (end - v.v0 - flow) / (v.v0 + 0.5 * flow);
    S.raw(`TWR = Π(1 + rᵢ) − 1 = ${S.p(twr)}`);
    S.raw(`Dietz = (V₁ − V₀ − ΣCF) / (V₀ + ½ΣCF) = (${S.f(end)} − ${S.f(v.v0)} − ${S.f(flow)}) / (${S.f(v.v0)} + ${S.f(0.5 * flow)}) = ${S.p(dz)}`);
    S.step("TWR loại bỏ ảnh hưởng của dòng tiền nhà đầu tư ⇒ dùng để đánh giá người quản lý quỹ.");
    return [RP("Lợi suất theo thời gian TWR", twr), RP("Lợi suất Dietz", dz)];
  },
}, {
  id: "alloc-rebalance", tab: "risk", title: "Tái cân bằng danh mục tỷ trọng cố định", kw: "tai can bang constant mix phan bo tai san ty trong co dinh co phieu trai phieu",
  fields: [FP.num("val", "Giá trị danh mục đầu kỳ", 30), FP.rate("w", "Tỷ trọng cổ phiếu mục tiêu", 60), FP.rate("rs", "Lợi suất cổ phiếu trong kỳ", 4), FP.rate("rb", "Lợi suất trái phiếu trong kỳ", -0.5)],
  expect: [[1, 18.396, 1e-9], [2, 0.324, 1e-9]], src: ["QLQ", "CCHN-QLQ"],
  solve(v, S) {
    const s1 = v.val * v.w * (1 + v.rs), b1 = v.val * (1 - v.w) * (1 + v.rb), tot = s1 + b1, target = tot * v.w, trade = s1 - target;
    S.raw(`CP = ${S.f(v.val * v.w, 4)} × (1 + ${S.p(v.rs)}) = ${S.f(s1, 4)};  TP = ${S.f(v.val * (1 - v.w), 4)} × (1 + ${S.p(v.rb)}) = ${S.f(b1, 4)};  Σ = ${S.f(tot, 4)}`);
    S.raw(`CP* = ${S.p(v.w)} × ${S.f(tot, 4)} = ${S.f(target, 4)};  ΔCP = ${S.f(s1, 4)} − ${S.f(target, 4)} = ${S.f(trade, 4)}`);
    S.step("Chiến lược tỷ trọng cố định bán tài sản vừa tăng giá, mua tài sản vừa giảm giá.");
    return [R("Giá trị danh mục cuối kỳ", tot, 4), R("Giá trị cổ phiếu mục tiêu", target, 4), R("Giá trị cổ phiếu cần giao dịch", Math.abs(trade), 4),
      RT("Giao dịch cổ phiếu", tradeSide(-trade))];
  },
}, {
  id: "bond-immunize-two", tab: "bond", title: "Phòng vệ lãi suất (immunization) bằng 2 trái phiếu", kw: "immunization phong ve lai suat ky dau tu duration bang thoi han hai trai phieu ty trong",
  fields: [FP.rate("ca", "Lãi suất coupon trái phiếu A", 0), FP.num("ta", "Kỳ hạn A (năm)", 3), FP.rate("cb", "Lãi suất coupon trái phiếu B", 6), FP.num("tb", "Kỳ hạn B (năm)", 2),
    FP.rate("y", "Lợi suất thị trường", 10), FP.num("h", "Kỳ đầu tư / thời hạn nghĩa vụ (năm)", 2.5), FP.num("amt", "Số tiền đầu tư", 100)],
  expect: [[1, 1.941385, 0.000001], [2, 0.527685, 0.000001]], src: ["QLQ", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    let da, db;
    try { da = Bond.duration(100, v.ca, v.y, v.ta, 1).mac; db = Bond.duration(100, v.cb, v.y, v.tb, 1).mac; } catch { S.fail("Kỳ hạn phải là số năm nguyên ≥ 1."); }
    if (Math.abs(da - db) < 1e-12) S.fail("Hai trái phiếu cùng duration — không giải được tỷ trọng.");
    const w = (v.h - db) / (da - db);
    S.raw(`DA = ${S.f(da, 4)};  DB = ${S.f(db, 4)}`);
    S.raw(`wA × DA + (1 − wA) × DB = H ⇒ wA = (H − DB) / (DA − DB) = (${S.f(v.h)} − ${S.f(db, 4)}) / (${S.f(da, 4)} − ${S.f(db, 4)}) = ${S.p(w)}`);
    if (w < 0 || w > 1) S.step("Tỷ trọng ngoài [0; 1] ⇒ phải bán khống một trái phiếu; nên chọn cặp có duration nằm hai phía kỳ đầu tư.");
    S.step("Khi lãi suất thay đổi phải tái cân bằng để duration danh mục luôn bằng kỳ đầu tư còn lại.");
    return [R("Duration A", da, 4), R("Duration B", db, 4), RP("Tỷ trọng A", w), R("Tiền đầu tư vào A", w * v.amt, 4), R("Tiền đầu tư vào B", (1 - w) * v.amt, 4)];
  },
}, {
  id: "bond-duration-gap", tab: "bond", title: "Khe hở duration & biến động vốn chủ sở hữu", kw: "khe ho duration duration gap tai san no phai tra von chu so huu lai suat thay doi alm",
  fields: [FP.num("a", "Tổng tài sản A", 1000), FP.num("da", "Duration tài sản DA", 4), FP.num("l", "Nợ phải trả L", 920), FP.num("dl", "Duration nợ DL", 2),
    FP.rate("y", "Lãi suất hiện tại", 8), FP.rate("dy", "Mức thay đổi lãi suất Δy", 1)],
  expect: [[2, -20, 1e-9], [3, 60, 1e-9], [4, 1.84, 1e-9]], src: ["QLQ", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!v.a) S.fail("Tổng tài sản phải khác 0.");
    const gap = v.da - v.dl * v.l / v.a, de = -gap * v.a * v.dy / (1 + v.y), e = v.a - v.l;
    S.raw(`DGAP = DA − DL × L / A = ${S.f(v.da)} − ${S.f(v.dl)} × ${S.f(v.l)} / ${S.f(v.a)} = ${S.f(gap, 4)}`);
    S.raw(`ΔE = −DGAP × A × Δy / (1 + y) = −${S.f(gap, 4)} × ${S.f(v.a)} × ${S.p(v.dy)} / (1 + ${S.p(v.y)}) = ${S.f(de, 4)}`);
    S.raw(`DA* = DL × L / A = ${S.f(v.dl * v.l / v.a, 4)}`);
    S.step("DGAP > 0: lãi suất tăng làm giảm vốn chủ sở hữu; đưa DGAP về 0 để phòng vệ vốn chủ sở hữu.");
    return [R("Vốn chủ sở hữu ban đầu", e, 4), R("Khe hở duration DGAP", gap, 4), R("Thay đổi vốn chủ sở hữu ΔE", de, 4), R("Vốn chủ sở hữu sau thay đổi", e + de, 4),
      R("Duration tài sản để phòng vệ DA*", v.dl * v.l / v.a, 4)];
  },
});
;
// --- js/calcs/issuance-fund-and-index-calculators.js ---
// Primary market & funds & indices: bond auction (uniform / multiple rate), NAV & premium/discount & expense ratio, price indices, net settlement.
Calc.add({
  id: "is-bond-auction", tab: "issue", title: "Đấu thầu trái phiếu (lãi suất trúng thầu)", kw: "dau thau trai phieu canh tranh phi canh tranh lai suat thong nhat da gia",
  fields: [FP.num("total", "Khối lượng gọi thầu", 200), FP.rate("nc", "Tỷ lệ dành cho không cạnh tranh", 30), FP.list("amt", "Khối lượng đặt thầu cạnh tranh", [70, 20, 60, 90, 80]),
    FP.list("rate", "Lãi suất đặt thầu tương ứng (%)", [8.4, 8.5, 8.6, 8.7, 9]), FP.sel("mode", "Phương thức", "uniform", [["uniform", "Lãi suất thống nhất"], ["multi", "Đa lãi suất"]])],
  expect: [[0, 0.086, 1e-9]], src: ["CBTTCK", "CCHN-QLQ"],
  solve(v, S) {
    if (v.amt.length !== v.rate.length) S.fail("Hai danh sách phải cùng số phần tử.");
    let left = v.total * (1 - v.nc), cut = null, cost = 0, won = 0;
    S.step("Phần cạnh tranh = {t} × (1 − {nc}) = {c}; xét lãi suất từ thấp lên:", { t: S.f(v.total), nc: S.p(v.nc), c: S.f(left) });
    const bids = v.amt.map((a, i) => ({ a, r: v.rate[i] })).sort((x, y) => x.r - y.r);
    for (const r of [...new Set(bids.map(b => b.r))]) {
      if (left <= 0) break;
      const g = bids.filter(b => b.r === r), want = g.reduce((s, b) => s + b.a, 0), give = Math.min(want, left);
      // Bids tied at the cut-off rate share the remainder pro rata.
      for (const b of g) S.raw(`${S.f(r)}%: ${S.f(give * b.a / want, 4)} / ${S.f(b.a)}`);
      left -= give; won += give; cost += give * r; cut = r;
      S.raw(`→ ${T("còn")} ${S.f(left)}`);
    }
    if (cut == null) S.fail("Không có đặt thầu hợp lệ.");
    if (left > 0) S.step("Đặt thầu không đủ khối lượng — còn thiếu {x}.", { x: S.f(left) });
    S.step(v.mode === "uniform" ? "Mọi người trúng thầu (kể cả không cạnh tranh) hưởng lãi suất cao nhất trúng thầu {r}%." : "Đa lãi suất: mỗi người trúng ở lãi suất mình đặt; không cạnh tranh hưởng lãi suất bình quân {a}%.", { r: S.f(cut), a: S.f(cost / won, 4) });
    return [RP("Lãi suất trúng thầu (cao nhất)", cut / 100), RP("Lãi suất bình quân gia quyền", cost / won / 100, 4), R("Khối lượng cạnh tranh trúng", won, 2)];
  },
}, {
  id: "is-nav", tab: "issue", title: "NAV chứng chỉ quỹ, chiết khấu / thặng dư", kw: "nav ccq chung chi quy chiet khau thang du quy dong",
  fields: [FP.num("assets", "Tổng giá trị tài sản", 50e9), FP.num("liab", "Tổng nợ phải trả", 2e9), FP.num("units", "Số chứng chỉ quỹ lưu hành", 4e6), FP.num("mp", "Giá thị trường CCQ (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 12000, 1e-9]], src: ["CBTTCK", "QLQ", "CCHN-QLQ"],
  solve(v, S) {
    const nav = v.assets - v.liab, per = nav / v.units, out = [R("NAV / chứng chỉ quỹ", per, 2), R("NAV của quỹ", nav, 0)];
    S.raw(`NAV = ${S.f(v.assets)} − ${S.f(v.liab)} = ${S.f(nav)};  NAV/CCQ = ${S.f(nav)} / ${S.f(v.units)} = ${S.f(per, 2)}`);
    if (Number.isFinite(v.mp)) {
      const d = (v.mp - per) / per;
      S.step(d < 0 ? "Giá thị trường < NAV ⇒ chiết khấu {x}" : "Giá thị trường ≥ NAV ⇒ thặng dư {x}", { x: S.p(Math.abs(d)) });
      out.push(RP(d < 0 ? "Mức chiết khấu" : "Mức thặng dư", Math.abs(d)));
    }
    return out;
  },
}, {
  id: "is-nav-portfolio", tab: "issue", title: "NAV từ danh mục chứng khoán", kw: "nav danh muc quy dau tu tien mat no",
  fields: [FP.num("cash", "Tiền mặt", 3.3e6), FP.list("q", "Số cổ phiếu từng mã", [1000, 20500, 14000, 4200]), FP.list("p", "Giá từng mã", [35000, 34800, 44000, 31500]),
    FP.num("liab", "Các khoản nợ", 500e6), FP.num("units", "Số chứng chỉ quỹ", 2e6)],
  expect: [[0, 500, 1e-9], [1, 1e9, 1e-3]], src: ["CBTTCK", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    if (v.q.length !== v.p.length) S.fail("Hai danh sách phải cùng số phần tử.");
    const sec = v.q.reduce((s, q, i) => s + q * v.p[i], 0), nav = v.cash + sec - v.liab;
    S.raw(v.q.map((q, i) => `${S.f(q)} × ${S.f(v.p[i])}`).join(" + ") + ` = ${S.f(sec)}`);
    S.raw(`NAV = ${S.f(v.cash)} + ${S.f(sec)} − ${S.f(v.liab)} = ${S.f(nav)};  NAV/CCQ = ${S.f(nav / v.units, 2)}`);
    return [R("NAV / chứng chỉ quỹ", nav / v.units, 2), R("NAV của quỹ", nav, 0)];
  },
}, {
  id: "is-expense", tab: "issue", title: "Tỷ lệ chi phí quỹ", kw: "expense ratio ty le chi phi quy",
  fields: [FP.num("cost", "Tổng chi phí hoạt động", 30), FP.num("aum", "Tổng tài sản quản lý", 1500)],
  expect: [[0, 0.02, 1e-9]], src: "CBTTCK",
  solve(v, S) { S.raw(`${S.f(v.cost)} / ${S.f(v.aum)} = ${S.p(v.cost / v.aum)}`); return [RP("Tỷ lệ chi phí", v.cost / v.aum)]; },
}, {
  id: "is-index", tab: "issue", title: "Chỉ số giá (vốn hoá / bình quân giá)", kw: "chi so gia vn-index binh quan gia quyen gia tri dow jones ngay goc",
  fields: [FP.list("q", "Số CP niêm yết (quyền số) từng mã", [10, 12]), FP.list("p0", "Giá kỳ gốc từng mã", [20, 21]), FP.list("p1", "Giá kỳ tính từng mã", [21, 25]), FP.num("base", "Chỉ số ngày gốc", 100)],
  expect: [[0, 112.8319, 0.0001]], src: ["CBTTCK", "PL-CK-TTCK", "MG-DT-CK", "PT-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.q.length !== v.p0.length || v.q.length !== v.p1.length) S.fail("Các danh sách phải cùng số phần tử.");
    const a = v.q.reduce((s, q, i) => s + q * v.p1[i], 0), b = v.q.reduce((s, q, i) => s + q * v.p0[i], 0), i1 = a / b * v.base;
    S.raw(`Σ q × P1 = ${S.f(a)};  Σ q × P0 = ${S.f(b)};  I = ${S.f(a)} / ${S.f(b)} × ${S.f(v.base)} = ${S.f(i1, 2)}`);
    const pw = v.p1.reduce((s, x) => s + x, 0) / v.p0.reduce((s, x) => s + x, 0) * v.base;
    S.step("Bình quân giá giản đơn (kiểu Dow): Σ P1 / Σ P0 × {b} = {x}", { b: S.f(v.base), x: S.f(pw, 2) });
    S.step("Mã mới niêm yết, giao dịch phiên đầu chưa đưa vào rổ tính chỉ số trong ngày đó.");
    return [R("Chỉ số (bình quân gia quyền giá trị)", i1, 2), R("Chỉ số bình quân giá giản đơn", pw, 2)];
  },
}, {
  id: "is-index-weights", tab: "issue", title: "Chỉ số giá Laspeyres, Paasche, Fisher", kw: "chi so gia laspeyres paasche fisher quyen so khoi luong ky goc ky bao cao",
  fields: [FP.list("q0", "Khối lượng kỳ gốc từng mã", [1, 2]), FP.list("q1", "Khối lượng kỳ báo cáo từng mã", [2, 3]), FP.list("p0", "Giá kỳ gốc từng mã", [10, 20]),
    FP.list("p1", "Giá kỳ báo cáo từng mã", [12, 22]), FP.num("base", "Chỉ số ngày gốc", 100)],
  expect: [[0, 112, 1e-9], [1, 112.5, 1e-9]], src: ["CBTTCK", "PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const n = v.p0.length;
    if (![v.q0, v.q1, v.p1].every(a => a.length === n)) S.fail("Các danh sách phải cùng số phần tử.");
    const dot = (q, p) => q.reduce((s, x, i) => s + x * p[i], 0);
    const l = dot(v.q0, v.p1) / dot(v.q0, v.p0) * v.base, p = dot(v.q1, v.p1) / dot(v.q1, v.p0) * v.base, f = Math.sqrt(l * p);
    S.raw(`Laspeyres = Σ q0 × P1 / Σ q0 × P0 × ${S.f(v.base)} = ${S.f(dot(v.q0, v.p1))} / ${S.f(dot(v.q0, v.p0))} × ${S.f(v.base)} = ${S.f(l, 2)}`);
    S.raw(`Paasche = Σ q1 × P1 / Σ q1 × P0 × ${S.f(v.base)} = ${S.f(dot(v.q1, v.p1))} / ${S.f(dot(v.q1, v.p0))} × ${S.f(v.base)} = ${S.f(p, 2)}`);
    S.raw(`Fisher = √(${S.f(l, 2)} × ${S.f(p, 2)}) = ${S.f(f, 2)}`);
    return [R("Chỉ số Laspeyres", l, 2), R("Chỉ số Paasche", p, 2), R("Chỉ số Fisher", f, 2)];
  },
}, {
  id: "is-index-divisor", tab: "issue", title: "Số chia mới khi thay đổi rổ chỉ số", kw: "so chia he so chia dieu chinh vn-index them bot co phieu niem yet moi ro chi so",
  fields: [FP.num("div", "Số chia hiện tại", 500), FP.num("mv", "Tổng giá trị thị trường của rổ hiện tại", 600), FP.num("chg", "Giá trị thị trường thêm vào (+) / loại ra (−)", 60)],
  expect: [[0, 550, 1e-9], [1, 120, 1e-9]], src: ["CBTTCK", "PT-DT-CK", "CCHN-MGCK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.div > 0) || !(v.mv > 0) || !(v.mv + v.chg > 0)) S.fail("Số chia và giá trị thị trường phải dương.");
    const idx = v.mv / v.div * 100, nd = v.div * (v.mv + v.chg) / v.mv;
    S.raw(`${T("Chỉ số")} = ${S.f(v.mv)} / ${S.f(v.div)} × 100 = ${S.f(idx, 2)}`);
    S.raw(`${T("Số chia mới")} = ${S.f(v.div)} × (${S.f(v.mv)} + ${S.f(v.chg)}) / ${S.f(v.mv)} = ${S.f(nd, 4)}`);
    S.step("Kiểm tra: ({a}) / {d} × 100 = {i} — chỉ số không đổi do sự kiện thay đổi rổ.", { a: S.f(v.mv + v.chg), d: S.f(nd, 4), i: S.f(idx, 2) });
    return [R("Số chia mới", nd, 4), R("Chỉ số (không đổi)", idx, 2)];
  },
}, {
  id: "is-net-settlement", tab: "issue", title: "Bù trừ đa phương (nghĩa vụ ròng)", kw: "bu tru thanh toan nghia vu rong ctck",
  fields: [FP.num("qb", "Khối lượng mua", 50000), FP.num("vb", "Giá trị mua", 1000), FP.num("qs", "Khối lượng bán", 30000), FP.num("vs", "Giá trị bán", 630)],
  expect: [[0, 20000, 0], [1, 370, 1e-9]], src: ["MG-DT-CK", "CBTTCK"],
  solve(v, S) {
    const q = v.qb - v.qs, m = v.vb - v.vs;
    S.step("Chứng khoán: {a} − {b} = {q} ({d}); tiền: {c} − {e} = {m} ({k})", { a: S.f(v.qb), b: S.f(v.qs), q: S.f(Math.abs(q)), d: q >= 0 ? T("nhận") : T("giao"), c: S.f(v.vb), e: S.f(v.vs), m: S.f(Math.abs(m)), k: m >= 0 ? T("trả") : T("nhận") });
    return [R("Chứng khoán ròng (+ nhận / − giao)", q, 0), R("Tiền ròng (+ trả / − nhận)", m, 2)];
  },
});
;
// --- js/calcs/macro-economic-calculators.js ---
// Macro / corporate economics: GDP by expenditure, money multiplier & supply, money aggregates, market price change, break-even & EBIT leverage.
Calc.add({
  id: "mac-gdp", tab: "tech", title: "GDP theo phương pháp chi tiêu", kw: "gdp chi tieu c i g x m",
  fields: [FP.num("c", "Tiêu dùng hộ gia đình C", 600), FP.num("i", "Đầu tư tư nhân I", 200), FP.num("g", "Chi tiêu Chính phủ G", 150), FP.num("x", "Xuất khẩu X", 300), FP.num("m", "Nhập khẩu M", 350)],
  expect: [[0, 900, 1e-9]], src: "PT-DT-CK",
  solve(v, S) { const g = v.c + v.i + v.g + v.x - v.m; S.raw(`GDP = ${S.f(v.c)} + ${S.f(v.i)} + ${S.f(v.g)} + (${S.f(v.x)} − ${S.f(v.m)}) = ${S.f(g)}`); return [R("GDP", g, 2)]; },
}, {
  id: "mac-money-multiplier", tab: "tech", title: "Số nhân tiền & thay đổi cung tiền", kw: "so nhan tien cung tien du tru tien mat co so",
  fields: [FP.rate("cr", "Tỷ lệ tiền mặt / tiền gửi cr", 25), FP.rate("rr", "Tỷ lệ dự trữ thực tế rr", 15), FP.num("dmb", "Thay đổi tiền cơ sở ΔMB (NHTW mua + / bán −)", 8)],
  expect: [[0, 25, 1e-9], [1, 3.125, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const mm = (1 + v.cr) / (v.cr + v.rr);
    S.raw(`mM = (cr + 1) / (cr + rr) = ${S.f(1 + v.cr, 4)} / ${S.f(v.cr + v.rr, 4)} = ${S.f(mm, 4)};  ΔMS = ${S.f(mm, 4)} × ${S.f(v.dmb)} = ${S.f(mm * v.dmb, 2)}`);
    return [R("Thay đổi cung tiền ΔMS", mm * v.dmb, 2), R("Số nhân tiền", mm, 4)];
  },
}, {
  id: "mac-reserve-change", tab: "tech", title: "Cung tiền khi đổi tỷ lệ dự trữ bắt buộc", kw: "du tru bat buoc du thua cung tien thay doi",
  fields: [FP.num("cash", "Tiền mặt người dân nắm giữ", 120), FP.num("res", "Dự trữ của NHTM", 60), FP.rate("req", "Tỷ lệ DTBB cũ", 10), FP.rate("ex", "Tỷ lệ dự trữ dư thừa", 2), FP.rate("req2", "Tỷ lệ DTBB mới", 7)],
  expect: [[0, 56.3636, 0.0001]], src: "PT-DT-CK",
  solve(v, S) {
    const rr = v.req + v.ex, dep = v.res / rr, cr = v.cash / dep, mb = v.cash + v.res, ms1 = (1 + cr) / (cr + rr) * mb, ms2 = (1 + cr) / (cr + v.req2 + v.ex) * mb;
    S.raw(`rr = ${S.p(rr)};  D = ${S.f(v.res)} / ${S.p(rr)} = ${S.f(dep, 2)};  cr = ${S.f(v.cash)} / ${S.f(dep, 2)} = ${S.f(cr, 4)};  MB = ${S.f(mb)}`);
    S.raw(`MS = ${S.f(1 + cr, 4)} / ${S.f(cr + rr, 4)} × ${S.f(mb)} = ${S.f(ms1, 2)}  →  ${S.f(1 + cr, 4)} / ${S.f(cr + v.req2 + v.ex, 4)} × ${S.f(mb)} = ${S.f(ms2, 2)}`);
    return [R("Cung tiền tăng thêm", ms2 - ms1, 2), R("Cung tiền cũ", ms1, 2), R("Cung tiền mới", ms2, 2)];
  },
}, {
  id: "mac-money-aggregates", tab: "tech", title: "Khối tiền MB, M1, M2", kw: "m1 m2 tien co so khoi tien",
  fields: [FP.num("cu", "Tiền mặt trong lưu thông", 200), FP.num("res", "Dự trữ của NHTM", 80), FP.num("dd", "Tiền gửi không kỳ hạn", 500), FP.num("td", "Tiền gửi có kỳ hạn", 900)],
  expect: [[0, 700, 1e-9], [1, 280, 1e-9], [2, 1600, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    S.raw(`MB = ${S.f(v.cu)} + ${S.f(v.res)} = ${S.f(v.cu + v.res)};  M1 = ${S.f(v.cu)} + ${S.f(v.dd)} = ${S.f(v.cu + v.dd)};  M2 = M1 + ${S.f(v.td)} = ${S.f(v.cu + v.dd + v.td)}`);
    return [R("M1", v.cu + v.dd, 2), R("MB", v.cu + v.res, 2), R("M2", v.cu + v.dd + v.td, 2)];
  },
}, {
  id: "mac-market-price", tab: "tech", title: "% thay đổi giá thị trường từ GDP, E/GDP, P/E", kw: "gdp e/gdp p/e thay doi gia thi truong",
  fields: [FP.rate("gdp", "%Δ GDP danh nghĩa", 6), FP.rate("eg", "%Δ E/GDP", 1.5), FP.rate("pe", "%Δ P/E", -0.5)],
  expect: [[0, 0.07, 1e-9]], src: "PT-DT-CK",
  solve(v, S) { const x = v.gdp + v.eg + v.pe; S.raw(`%ΔP ≈ ${S.p(v.gdp)} + ${S.p(v.eg)} + (${S.p(v.pe)}) = ${S.p(x)}`); return [RP("%Δ giá thị trường", x)]; },
}, {
  id: "mac-break-even", tab: "tech", title: "Hoà vốn & biến động EBIT", kw: "hoa von dinh phi bien phi ebit don bay hoat dong dol",
  fields: [FP.num("p", "Giá bán / sản phẩm", 2.5), FP.num("vc", "Biến phí / sản phẩm", 1.5), FP.num("f", "Tổng định phí", 12000), FP.num("q1", "Sản lượng ban đầu", 18000), FP.num("q2", "Sản lượng mới", 21000)],
  expect: [[0, 12000, 1e-9], [1, 0.5, 1e-9]], src: ["PT-DT-CK", "PT-BC-TC-DN", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.p > v.vc)) S.fail("Giá bán phải lớn hơn biến phí.");
    const qbe = v.f / (v.p - v.vc), e1 = v.q1 * (v.p - v.vc) - v.f, e2 = v.q2 * (v.p - v.vc) - v.f;
    S.raw(`QBE = F / (P − v) = ${S.f(v.f)} / ${S.f(v.p - v.vc)} = ${S.f(qbe, 2)}`);
    S.raw(`EBIT₁ = ${S.f(e1, 2)};  EBIT₂ = ${S.f(e2, 2)};  %ΔEBIT = ${S.p((e2 - e1) / Math.abs(e1))};  DOL = ${S.f(v.q1 * (v.p - v.vc) / e1, 4)}`);
    return [R("Sản lượng hoà vốn", qbe, 2), RP("%Δ EBIT", (e2 - e1) / Math.abs(e1)), R("DOL tại sản lượng ban đầu", v.q1 * (v.p - v.vc) / e1, 4)];
  },
});
;
// --- js/calcs/margin-short-sale-calculators.js ---
// Margin trading (actual ratio, call top-up & call price, shares to sell, buying power, CB/PV/DB ratio) + short sale P/L & short-sale margin.
Calc.add({
  id: "mg-ratio", tab: "margin", title: "Tỷ lệ ký quỹ sau khi giá thay đổi", kw: "ty le ky quy thuc te margin vay",
  fields: [FP.num("q", "Số cổ phiếu", 2000), FP.num("p0", "Giá mua", 50000), FP.rate("im", "Tỷ lệ ký quỹ ban đầu", 50), FP.num("p1", "Giá hiện tại", 40000), { ...FP.rate("mm", "Tỷ lệ ký quỹ duy trì (tuỳ chọn)", 0), opt: true }],
  expect: [[0, 0.375, 1e-9]], src: ["MG-DT-CK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const loan = v.q * v.p0 * (1 - v.im), mv = v.q * v.p1, eq = mv - loan, out = [RP("Tỷ lệ ký quỹ thực tế", eq / mv), R("Tài sản thực có", eq, 0), R("Dư nợ vay", loan, 0)];
    S.step("Giá trị mua = {a}; vay = {a} × (1 − {im}) = {l}", { a: S.f(v.q * v.p0), im: S.p(v.im), l: S.f(loan) });
    S.raw(`MV = ${S.f(v.q)} × ${S.f(v.p1)} = ${S.f(mv)};  ${T("Tài sản thực có")} = ${S.f(mv)} − ${S.f(loan)} = ${S.f(eq)};  ${T("Tỷ lệ")} = ${S.f(eq)} / ${S.f(mv)} = ${S.p(eq / mv)}`);
    if (v.mm > 0) {
      const pc = loan / (v.q * (1 - v.mm));
      S.step("Giá bị gọi ký quỹ: (q × P − vay) / (q × P) = {mm} ⇒ P = vay / [q × (1 − {mm})] = {p}", { mm: S.p(v.mm), p: S.f(pc, 2) });
      out.push(R("Giá bị call margin", pc, 0));
      if (eq / mv < v.mm) { const need = v.mm * mv - eq; S.step("Tỷ lệ < duy trì ⇒ nộp thêm tiền tối thiểu {x}", { x: S.f(need) }); out.push(R("Tiền phải nộp thêm", need, 0)); }
    }
    return out;
  },
}, {
  id: "mg-call", tab: "margin", title: "Số tiền nộp thêm khi bị call", kw: "call margin nop them ky quy duy tri",
  fields: [FP.num("mv", "Giá trị chứng khoán theo thị giá", 80), FP.num("debt", "Dư nợ CTCK", 50), FP.rate("mm", "Tỷ lệ ký quỹ duy trì", 40),
    FP.sel("how", "Cách bổ sung", "cash", [["cash", "Nộp tiền (tài sản thực có tăng, thị giá giữ nguyên)"], ["sell", "Bán chứng khoán trả nợ"]])],
  expect: [[0, 2, 1e-9]], src: ["MG-DT-CK", "QLQ", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const eq = v.mv - v.debt, r = eq / v.mv;
    S.raw(`${T("Tài sản thực có")} = ${S.f(v.mv)} − ${S.f(v.debt)} = ${S.f(eq)};  ${T("Tỷ lệ")} = ${S.p(r)}`);
    if (r >= v.mm) { S.step("Tỷ lệ ≥ duy trì {mm} ⇒ chưa bị call.", { mm: S.p(v.mm) }); return [R("Tiền phải nộp thêm", 0, 2), RP("Tỷ lệ ký quỹ hiện tại", r)]; }
    if (v.how === "cash") {
      const x = v.mm * v.mv - eq;
      S.raw(`(${S.f(eq)} + x) / ${S.f(v.mv)} ≥ ${S.p(v.mm)} ⇒ x ≥ ${S.f(v.mm * v.mv)} − ${S.f(eq)} = ${S.f(x, 4)}`);
      return [R("Tiền phải nộp thêm", x, 4), RP("Tỷ lệ ký quỹ hiện tại", r)];
    }
    const s = (v.mm * v.mv - eq) / v.mm;
    S.raw(`${S.f(eq)} / (${S.f(v.mv)} − y) ≥ ${S.p(v.mm)} ⇒ y ≥ ${S.f(v.mv)} − ${S.f(eq)} / ${S.p(v.mm)} = ${S.f(s, 4)}`);
    return [R("Giá trị chứng khoán phải bán", s, 4), RP("Tỷ lệ ký quỹ hiện tại", r)];
  },
}, {
  id: "mg-buying-power", tab: "margin", title: "Sức mua tài khoản ký quỹ", kw: "suc mua du ky quy buying power",
  fields: [FP.num("eq", "Tài sản thực có", 300), FP.num("mv", "Giá trị chứng khoán", 400), FP.rate("im", "Tỷ lệ ký quỹ ban đầu", 50)],
  expect: [[0, 200, 1e-9]], src: ["MG-DT-CK", "CCHN-MGCK"],
  solve(v, S) {
    const req = v.mv * v.im, ex = v.eq - req;
    S.raw(`${T("Ký quỹ yêu cầu")} = ${S.f(v.mv)} × ${S.p(v.im)} = ${S.f(req)};  ${T("Dư ký quỹ")} = ${S.f(v.eq)} − ${S.f(req)} = ${S.f(ex)}`);
    S.raw(`${T("Sức mua")} = ${S.f(ex)} / ${S.p(v.im)} = ${S.f(ex / v.im)}`);
    return [R("Sức mua", ex / v.im, 2), R("Giá trị dư ký quỹ", ex, 2)];
  },
}, {
  id: "mg-cb-pv-db", tab: "margin", title: "Tỷ lệ ký quỹ theo CB, PV, DB", kw: "eb ab cb pv db ty le ky quy hien tai",
  fields: [FP.num("cb", "Tiền + tiền bán chờ về (CB)", 30), FP.num("pv", "Giá trị CK được ký quỹ (PV)", 170), FP.num("db", "Dư nợ ký quỹ (DB)", 80)],
  expect: [[0, 0.6, 1e-9]], src: "MG-DT-CK",
  solve(v, S) {
    const eb = v.cb + v.pv, ab = eb - v.db;
    S.raw(`EB = CB + PV = ${S.f(eb)};  AB = EB − DB = ${S.f(ab)};  ${T("Tỷ lệ")} = AB / EB = ${S.p(ab / eb)}`);
    return [RP("Tỷ lệ ký quỹ", ab / eb), R("EB", eb, 2), R("AB", ab, 2)];
  },
}, {
  id: "mg-short", tab: "margin", title: "Lãi / lỗ bán khống", kw: "ban khong short sale co tuc phai tra",
  fields: [FP.num("q", "Số cổ phiếu vay bán", 10000), FP.num("ps", "Giá bán khống", 50000), FP.num("pb", "Giá mua lại", 45000), FP.num("d", "Cổ tức phải trả bên cho vay / cp", 1000), FP.num("fee", "Phí / lãi vay chứng khoán", 0)],
  expect: [[0, 40e6, 1e-6]], src: ["MG-DT-CK", "CBTTCK", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    const pl = (v.ps - v.pb) * v.q - v.d * v.q - v.fee;
    S.raw(`(${S.f(v.ps)} − ${S.f(v.pb)}) × ${S.f(v.q)} − ${S.f(v.d)} × ${S.f(v.q)} − ${S.f(v.fee)} = ${S.f(pl)}`);
    S.step(pl >= 0 ? "Bán khống lãi khi giá giảm." : "Bán khống lỗ khi giá mua lại cao hơn giá bán.");
    S.step("Lệnh dừng chặn lỗ cho người bán khống là lệnh dừng để MUA, đặt cao hơn giá bán.");
    return [R("Lãi / lỗ", pl, 0)];
  },
}, {
  id: "mg-sell-restore", tab: "margin", title: "Số cổ phiếu phải bán để về tỷ lệ duy trì", kw: "thanh ly ban giai chap call margin so co phieu phai ban nop tien ket hop",
  fields: [FP.num("q", "Số cổ phiếu đang nắm giữ", 1000), FP.num("p", "Giá hiện tại", 18000), FP.num("debt", "Dư nợ vay", 12e6), FP.rate("mm", "Tỷ lệ ký quỹ duy trì", 40), FP.num("c", "Tiền nộp thêm trước khi bán (trả nợ)", 0)],
  expect: [[0, 167, 0]], src: "MG-DT-CK",
  solve(v, S) {
    if (!(v.q > 0 && v.p > 0 && v.mm > 0)) S.fail("Số cổ phiếu, giá và tỷ lệ duy trì phải lớn hơn 0.");
    const mv = v.q * v.p, debt = v.debt - v.c, eq = mv - debt, r = eq / mv;
    S.raw(`MV = ${S.f(v.q)} × ${S.f(v.p)} = ${S.f(mv)};  ${T("Dư nợ vay")} = ${S.f(v.debt)} − ${S.f(v.c)} = ${S.f(debt)};  ${T("Tài sản thực có")} = ${S.f(eq)};  ${T("Tỷ lệ")} = ${S.p(r)}`);
    if (r >= v.mm) { S.step("Tỷ lệ ≥ duy trì {mm} ⇒ chưa bị call.", { mm: S.p(v.mm) }); return [R("Số cổ phiếu phải bán", 0, 0), RP("Tỷ lệ ký quỹ hiện tại", r)]; }
    const y = mv - eq / v.mm, n = Math.ceil(y / v.p - 1e-9);
    S.step("Tiền bán dùng trả nợ nên tài sản thực có không đổi: {eq} / (MV − y) ≥ {mm} ⇒ y ≥ MV − {eq} / {mm} = {y}", { eq: S.f(eq), mm: S.p(v.mm), y: S.f(y, 2) });
    S.raw(`${S.f(y, 2)} / ${S.f(v.p)} = ${S.f(y / v.p, 4)} → ${T("làm tròn lên")} ${S.f(n)}`);
    return [R("Số cổ phiếu phải bán", n, 0), R("Giá trị chứng khoán phải bán", y, 2), RP("Tỷ lệ ký quỹ hiện tại", r)];
  },
}, {
  id: "mg-short-margin", tab: "margin", title: "Ký quỹ bán khống: số dư có, giá bị gọi ký quỹ, tiền nộp thêm", kw: "ban khong ty le bao chung so du co credit balance goi ky quy",
  fields: [FP.num("q", "Số cổ phiếu vay bán", 1000), FP.num("ps", "Giá bán khống", 50000), FP.rate("im", "Tỷ lệ bảo chứng (ký quỹ ban đầu)", 50), FP.rate("mm", "Tỷ lệ ký quỹ duy trì", 30), FP.num("p1", "Giá hiện tại", 60000)],
  expect: [[0, 75e6, 1e-6], [1, 57692.3077, 1e-3], [3, 3e6, 1e-6]], src: ["MG-DT-CK", "CCHN-MGCK"],
  solve(v, S) {
    if (!(v.q > 0 && v.ps > 0 && v.p1 > 0)) S.fail("Số cổ phiếu, giá bán và giá hiện tại phải lớn hơn 0.");
    const sale = v.q * v.ps, cr = sale * (1 + v.im), pmax = cr / (v.q * (1 + v.mm)), mv = v.q * v.p1, eq = cr - mv, r = eq / mv, top = Math.max(0, v.mm * mv - eq);
    S.raw(`CR = ${S.f(sale)} + ${S.f(sale)} × ${S.p(v.im)} = ${S.f(cr)}`);
    S.raw(`(CR − q × P) / (q × P) = ${S.p(v.mm)} ⇒ P = CR / [q × (1 + ${S.p(v.mm)})] = ${S.f(pmax, 2)}`);
    S.raw(`${T("Tài sản thực có")} = ${S.f(cr)} − ${S.f(mv)} = ${S.f(eq)};  ${T("Tỷ lệ")} = ${S.f(eq)} / ${S.f(mv)} = ${S.p(r)}`);
    if (top > 0) S.step("Tỷ lệ < duy trì ⇒ nộp thêm tiền tối thiểu {x}", { x: S.f(top) });
    return [R("Số dư có (CR)", cr, 0), R("Giá tối đa trước khi bị gọi ký quỹ", pmax, 2), RP("Tỷ lệ ký quỹ tại giá hiện tại", r), R("Tiền phải nộp thêm", top, 0)];
  },
});
;
// --- js/calcs/portfolio-hedging-futures-and-var-calculators.js ---
// Hedging with futures (minimum-variance ratio, index beta adjustment, bond duration hedge), cost-of-carry futures price, parametric VaR.
Calc.add({
  id: "hedge-min-variance", tab: "margin", title: "Phòng ngừa phương sai tối thiểu (HR)", kw: "ty le phong ngua phuong sai toi thieu hedge ratio hop dong tuong lai hang hoa",
  fields: [FP.num("rho", "Hệ số tương quan ρ(ΔS, ΔF)", 0.89), FP.num("ss", "Độ lệch chuẩn ΔS", 0.153), FP.num("sf", "Độ lệch chuẩn ΔF", 0.161),
    FP.num("q", "Khối lượng cần phòng ngừa", 4000), FP.num("size", "Quy mô 1 hợp đồng", 100)],
  expect: [[0, 0.845776, 0.000001], [2, 34, 1e-9]], src: ["QLQ", "PS", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const hr = v.rho * v.ss / v.sf, n = hr * v.q / v.size, rest = v.ss * Math.sqrt(1 - v.rho ** 2);
    S.raw(`HR = ρ × σΔS / σΔF = ${S.f(v.rho)} × ${S.f(v.ss)} / ${S.f(v.sf)} = ${S.f(hr, 6)}`);
    S.raw(`N = HR × Q / k = ${S.f(hr, 6)} × ${S.f(v.q)} / ${S.f(v.size)} = ${S.f(n, 4)}`);
    S.step("Làm tròn {n} hợp đồng; người nắm giữ hàng hóa bán HĐTL, người sắp mua hàng hóa mua HĐTL.", { n: S.f(Math.round(Math.abs(n)), 0) });
    if (hr < 0) S.step("HR < 0 (tương quan âm) ⇒ vị thế HĐTL cùng chiều với vị thế giao ngay.");
    S.raw(`σ × √(1 − ρ²) = ${S.f(v.ss)} × √(1 − (${S.f(v.rho)})²) = ${S.f(rest, 6)}`);
    return [R("Tỷ lệ phòng ngừa HR", hr, 6), R("Số hợp đồng (chưa làm tròn)", n, 4), R("Số hợp đồng", Math.round(Math.abs(n)), 0), R("Rủi ro còn lại σ√(1 − ρ²)", rest, 6)];
  },
}, {
  id: "hedge-index-beta", tab: "margin", title: "Điều chỉnh beta bằng HĐTL chỉ số", kw: "hop dong tuong lai chi so beta muc tieu phong ngua toan bo danh muc co phieu",
  fields: [FP.num("val", "Giá trị danh mục", 50e6), FP.num("beta", "Beta hiện tại", 0.8), FP.num("target", "Beta mục tiêu (0 = phòng ngừa toàn bộ)", 1.2),
    FP.num("f", "Giá HĐTL (điểm)", 5400), FP.num("mult", "Hệ số nhân (tiền/điểm)", 50)],
  expect: [[0, 74.074074, 0.000001], [1, 74, 1e-9]], src: ["QLQ", "PS", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const n = (v.target - v.beta) * v.val / (v.f * v.mult);
    S.raw(`N = (β* − β) × V / (F × k) = (${S.f(v.target)} − ${S.f(v.beta)}) × ${S.f(v.val)} / (${S.f(v.f)} × ${S.f(v.mult)}) = ${S.f(n, 4)}`);
    S.step("N > 0 ⇒ mua HĐTL để tăng beta; N < 0 ⇒ bán HĐTL để giảm beta.");
    return [R("Số hợp đồng N", n, 4), R("Số hợp đồng làm tròn", Math.round(Math.abs(n)), 0), RT("Vị thế", tradeSide(n))];
  },
}, {
  id: "hedge-bond-futures", tab: "bond", title: "Phòng ngừa bằng HĐTL trái phiếu (duration)", kw: "hop dong tuong lai trai phieu ctd duration phong ngua lai suat 90-16",
  fields: [FP.num("p", "Giá trị danh mục trái phiếu", 5e6), FP.num("dp", "Duration danh mục", 9), FP.num("dt", "Duration mục tiêu (0 = phòng ngừa toàn bộ)", 0),
    FP.num("quote", "Giá HĐTL (% mệnh giá, 90-16 = 90,5)", 90.5), FP.num("face", "Mệnh giá 1 hợp đồng", 100000), FP.num("df", "Duration trái phiếu rẻ nhất để giao (CTD)", 8)],
  expect: [[1, -62.154696, 0.000001], [2, 62, 1e-9]], src: ["QLQ", "PS", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const f = v.quote / 100 * v.face, n = (v.dt - v.dp) * v.p / (v.df * f);
    S.raw(`F = ${S.f(v.quote)}% × ${S.f(v.face)} = ${S.f(f, 2)}`);
    S.raw(`N = (D* − DP) × P / (DCTD × F) = (${S.f(v.dt)} − ${S.f(v.dp)}) × ${S.f(v.p)} / (${S.f(v.df)} × ${S.f(f, 2)}) = ${S.f(n, 4)}`);
    S.step("Dùng cùng một loại duration (Macaulay hoặc điều chỉnh) cho danh mục và CTD. Phòng ngừa khoản sắp đầu tư (sợ lãi suất giảm) thì mua HĐTL.");
    return [R("Giá trị 1 HĐTL", f, 2), R("Số hợp đồng N", n, 4), R("Số hợp đồng làm tròn", Math.round(Math.abs(n)), 0), RT("Vị thế", tradeSide(n))];
  },
}, {
  id: "dv-cost-of-carry", tab: "margin", title: "Giá HĐTL theo chi phí lưu giữ", kw: "gia hop dong tuong lai chi phi luu giu cost of carry luu kho vang",
  fields: [FP.num("s", "Giá giao ngay S", 250), FP.rate("r", "Lãi suất / năm", 10), FP.num("t", "Thời hạn (năm)", 0.5), FP.num("cost", "Chi phí lưu kho trả khi đáo hạn", 2),
    FP.num("inc", "Thu nhập nhận được khi nắm giữ (cổ tức…)", 0)],
  expect: [[0, 264.5, 1e-9]], src: ["QLQ", "PS", "CCHN-PTTC"],
  solve(v, S) {
    const f = v.s * (1 + v.r * v.t) + v.cost - v.inc;
    S.raw(`F = S × (1 + r × t) + ${T("chi phí lưu kho")} − ${T("thu nhập")} = ${S.f(v.s)} × (1 + ${S.p(v.r)} × ${S.f(v.t)}) + ${S.f(v.cost)} − ${S.f(v.inc)} = ${S.f(f, 4)}`);
    S.step("Giá HĐTL cao hơn giá này ⇒ mua giao ngay, bán HĐTL (kinh doanh chênh lệch); thấp hơn ⇒ ngược lại.");
    return [R("Giá HĐTL lý thuyết", f, 4)];
  },
}, {
  id: "risk-var", tab: "risk", title: "Giá trị chịu rủi ro VaR (tham số)", kw: "var value at risk gia tri chiu rui ro do tin cay can bac hai thoi gian",
  fields: [FP.num("val", "Giá trị danh mục", 100), FP.rate("sd", "Độ lệch chuẩn lợi suất 1 ngày", 2),
    FP.sel("conf", "Độ tin cậy", "1.645", [["1.645", "95% (z = 1,645)"], ["2.326", "99% (z = 2,326)"], ["1.282", "90% (z = 1,282)"]]), FP.num("days", "Số ngày nắm giữ", 10)],
  expect: [[0, 3.29, 1e-9], [1, 10.403894, 0.000001]], src: "QLQ",
  solve(v, S) {
    const z = Number(v.conf), one = z * v.sd * v.val, many = one * Math.sqrt(v.days);
    S.raw(`VaR(1) = z × σ × V = ${S.f(z, 3)} × ${S.p(v.sd)} × ${S.f(v.val)} = ${S.f(one, 4)}`);
    S.raw(`VaR(${S.f(v.days)}) = VaR(1) × √${S.f(v.days)} = ${S.f(many, 4)}`);
    S.step("Với xác suất bằng độ tin cậy, khoản lỗ trong kỳ không vượt quá VaR (giả định lợi suất phân phối chuẩn, kỳ vọng ≈ 0).");
    return [R("VaR 1 ngày", one, 4), R("VaR nhiều ngày", many, 4)];
  },
}, {
  id: "hedge-portfolio-put", tab: "margin", title: "Bảo hiểm danh mục bằng quyền chọn bán chỉ số (số HĐ & giá thực hiện theo beta)",
  kw: "bao hiem danh muc protective put quyen chon ban chi so gia thuc hien beta muc san gia tri toi thieu so hop dong",
  fields: [FP.num("v", "Giá trị danh mục", 9.6e9), FP.num("fl", "Giá trị sàn mong muốn (không kể cổ tức)", 9.2e9), FP.num("beta", "Beta danh mục", 1),
    FP.num("i0", "Chỉ số hiện tại (điểm)", 4800), FP.num("k", "Hệ số nhân (tiền/điểm)", 10000), FP.rate("rf", "Lãi suất phi rủi ro (kỳ bảo hiểm)", 0),
    FP.rate("dp", "Tỷ suất cổ tức danh mục", 0), FP.rate("dm", "Tỷ suất cổ tức chỉ số", 0)],
  expect: [[0, 200, 1e-9], [3, 4600, 1e-6]], src: "CCHN-QLQ",
  solve(v, S) {
    if (!(v.v > 0 && v.fl > 0 && v.i0 > 0 && v.k > 0 && v.beta > 0)) S.fail("Giá trị danh mục, giá trị sàn, chỉ số, hệ số nhân và beta phải lớn hơn 0.");
    const n = v.beta * v.v / (v.i0 * v.k), rp = v.fl / v.v - 1, rm = (rp + v.dp - v.rf) / v.beta + v.rf - v.dm, kx = v.i0 * (1 + rm);
    S.raw(`Np = β × V / (I₀ × k) = ${S.f(v.beta)} × ${S.f(v.v)} / (${S.f(v.i0)} × ${S.f(v.k)}) = ${S.f(n, 4)}`);
    S.raw(`rpC = ${T("Giá trị sàn")} / V − 1 = ${S.f(v.fl)} / ${S.f(v.v)} − 1 = ${S.p(rp)}`);
    S.step("CAPM gồm cả cổ tức: rpC + rpD = rf + β(rmC + rmD − rf) ⇒ rmC = (rpC + rpD − rf)/β + rf − rmD.");
    S.raw(`rmC = (${S.p(rp)} + ${S.p(v.dp)} − ${S.p(v.rf)}) / ${S.f(v.beta)} + ${S.p(v.rf)} − ${S.p(v.dm)} = ${S.p(rm)}`);
    S.raw(`K = I₀ × (1 + rmC) = ${S.f(v.i0)} × (1 + ${S.p(rm)}) = ${S.f(kx, 2)}`);
    S.step("Chỉ số xuống dưới K thì quyền chọn bán bù phần giảm của danh mục; β = 1, không cổ tức ⇒ K = I₀ × sàn / V.");
    return [R("Số hợp đồng quyền chọn bán", n, 4), RP("Mức thay đổi danh mục tối đa rpC", rp), RP("Mức thay đổi chỉ số tương ứng rmC", rm), R("Giá thực hiện K (điểm)", kx, 2)];
  },
}, {
  id: "alloc-cppi", tab: "risk", title: "Bảo toàn vốn theo tỷ lệ cố định (CPPI)", kw: "cppi bao toan von ty le co dinh dem muc san he so nhan m tai san an toan dieu chinh",
  fields: [FP.num("v0", "Giá trị danh mục đầu kỳ", 100), FP.num("s0", "Giá trị cổ phiếu đầu kỳ", 100), FP.num("fl", "Mức sàn F", 80), FP.num("m", "Hệ số nhân M", 5),
    FP.rate("rs", "Lợi suất cổ phiếu trong kỳ", -0.71), FP.rate("rb", "Lợi suất tài sản an toàn trong kỳ", 0)],
  expect: [[0, 99.29, 1e-9], [2, 96.45, 1e-9], [3, 2.84, 1e-9]], src: "CCHN-QLQ",
  solve(v, S) {
    if (v.s0 < 0 || v.s0 > v.v0) S.fail("Giá trị cổ phiếu đầu kỳ phải nằm trong [0; giá trị danh mục].");
    const v1 = v.s0 * (1 + v.rs) + (v.v0 - v.s0) * (1 + v.rb), c = v1 - v.fl, a = Math.min(Math.max(v.m * c, 0), v1);
    S.raw(`V₁ = ${S.f(v.s0)} × (1 + ${S.p(v.rs)}) + ${S.f(v.v0 - v.s0)} × (1 + ${S.p(v.rb)}) = ${S.f(v1, 4)}`);
    S.raw(`${T("Đệm")} C = V₁ − F = ${S.f(v1, 4)} − ${S.f(v.fl)} = ${S.f(c, 4)}`);
    S.raw(`A = M × C = ${S.f(v.m)} × ${S.f(c, 4)} = ${S.f(v.m * c, 4)}${a !== v.m * c ? ` ⇒ ${S.f(a, 4)}` : ""}`);
    S.step("A bị chặn trong [0; V₁] (không vay để mua cổ phiếu); phần còn lại V₁ − A đầu tư tài sản an toàn. Giá giảm ⇒ bán cổ phiếu, giá tăng ⇒ mua thêm.");
    return [R("Giá trị danh mục sau kỳ V₁", v1, 4), R("Đệm C", c, 4), R("Giá trị cần đầu tư vào cổ phiếu", a, 4), R("Giá trị tài sản an toàn", v1 - a, 4)];
  },
});
;
// --- js/calcs/portfolio-theory-index-model-and-apt-calculators.js ---
// Two-asset weights (target return / minimum variance), single-index model risk split, APT expected return, utility & optimal risky share.
Calc.add({
  id: "risk-two-asset-weights", tab: "risk", title: "Tỷ trọng 2 tài sản: lợi suất mục tiêu & phương sai nhỏ nhất", kw: "ty trong danh muc hai tai san loi suat muc tieu phuong sai nho nhat minimum variance tuong quan -1",
  fields: [FP.rate("ea", "Lợi suất kỳ vọng A", 15), FP.rate("eb", "Lợi suất kỳ vọng B", 10), FP.rate("sa", "Độ lệch chuẩn A", 20), FP.rate("sb", "Độ lệch chuẩn B", 18),
    FP.num("cov", "Hiệp phương sai Cov(A, B)", 0.03), FP.rate("target", "Lợi suất mục tiêu của danh mục", 13)],
  expect: [[0, 0.6, 1e-9], [1, 0.033984, 1e-9], [3, 0.193548, 0.000001]], src: ["QLQ", "CCHN-QLQ"],
  solve(v, S) {
    if (v.ea === v.eb) S.fail("Hai tài sản cùng lợi suất kỳ vọng — không suy ra được tỷ trọng theo lợi suất mục tiêu.");
    const vp = w => w * w * v.sa ** 2 + (1 - w) ** 2 * v.sb ** 2 + 2 * w * (1 - w) * v.cov;
    const w = (v.target - v.eb) / (v.ea - v.eb), den = v.sa ** 2 + v.sb ** 2 - 2 * v.cov, wm = (v.sb ** 2 - v.cov) / den;
    S.raw(`wA = (E* − EB) / (EA − EB) = (${S.p(v.target)} − ${S.p(v.eb)}) / (${S.p(v.ea)} − ${S.p(v.eb)}) = ${S.p(w)};  wB = ${S.p(1 - w)}`);
    S.raw(`σp² = wA²σA² + wB²σB² + 2wAwB·Cov = ${S.f(vp(w), 6)};  σp = ${S.p(Math.sqrt(vp(w)))}`);
    S.raw(`wA(min) = (σB² − Cov) / (σA² + σB² − 2Cov) = (${S.f(v.sb ** 2, 6)} − ${S.f(v.cov, 6)}) / ${S.f(den, 6)} = ${S.p(wm)}`);
    S.step("Khi ρ = −1: wA = σB / (σA + σB) và danh mục phương sai nhỏ nhất không còn rủi ro.");
    return [RP("Tỷ trọng A theo lợi suất mục tiêu", w), R("Phương sai danh mục", vp(w), 6), RP("Độ lệch chuẩn danh mục", Math.sqrt(vp(w))),
      RP("Tỷ trọng A của danh mục phương sai nhỏ nhất", wm), RP("Độ lệch chuẩn nhỏ nhất", Math.sqrt(Math.max(vp(wm), 0)))];
  },
}, {
  id: "risk-index-model", tab: "risk", title: "Mô hình chỉ số đơn (Sharpe): rủi ro & hiệp phương sai", kw: "mo hinh chi so don sharpe index model rui ro he thong phi he thong hiep phuong sai",
  fields: [FP.num("ba", "Beta A", 0.9), FP.num("bb", "Beta B", 1.1), FP.rate("sm", "Độ lệch chuẩn thị trường σM", 20),
    FP.rate("ea", "Rủi ro riêng σ(eA)", 20), FP.rate("eb", "Rủi ro riêng σ(eB)", 10), FP.rate("w", "Tỷ trọng A trong danh mục", 50)],
  expect: [[0, 0.269072, 0.000001], [2, 0.0396, 1e-9], [4, 0.229129, 0.000001]], src: ["QLQ", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    const m2 = v.sm ** 2, va = v.ba ** 2 * m2 + v.ea ** 2, vb = v.bb ** 2 * m2 + v.eb ** 2, cov = v.ba * v.bb * m2;
    const bp = v.w * v.ba + (1 - v.w) * v.bb, ep = v.w ** 2 * v.ea ** 2 + (1 - v.w) ** 2 * v.eb ** 2, vp = bp ** 2 * m2 + ep;
    S.raw(`σA² = βA²σM² + σ²(eA) = ${S.f(v.ba ** 2 * m2, 6)} + ${S.f(v.ea ** 2, 6)} = ${S.f(va, 6)};  σA = ${S.p(Math.sqrt(va))}`);
    S.raw(`σB² = ${S.f(v.bb ** 2 * m2, 6)} + ${S.f(v.eb ** 2, 6)} = ${S.f(vb, 6)};  σB = ${S.p(Math.sqrt(vb))}`);
    S.raw(`Cov(A, B) = βA × βB × σM² = ${S.f(cov, 6)};  ρ = ${S.f(cov / Math.sqrt(va * vb), 4)}`);
    S.raw(`βP = ${S.f(bp, 4)};  σ²(eP) = Σwᵢ²σ²(eᵢ) = ${S.f(ep, 6)};  σP² = βP²σM² + σ²(eP) = ${S.f(vp, 6)}`);
    S.step("Tỷ trọng rủi ro hệ thống của A = βA²σM² / σA² = {r}", { r: S.p(v.ba ** 2 * m2 / va) });
    return [RP("Độ lệch chuẩn A", Math.sqrt(va)), RP("Độ lệch chuẩn B", Math.sqrt(vb)), R("Hiệp phương sai Cov(A, B)", cov, 6),
      R("Hệ số tương quan ρ", cov / Math.sqrt(va * vb), 4), RP("Độ lệch chuẩn danh mục", Math.sqrt(vp)), RP("Tỷ trọng rủi ro hệ thống của A", v.ba ** 2 * m2 / va)];
  },
}, {
  id: "risk-apt", tab: "risk", title: "Lợi suất kỳ vọng theo APT", kw: "apt arbitrage pricing theory nhan to phan bu rui ro nhieu nhan to",
  fields: [FP.rate("rf", "Lãi suất phi rủi ro Rf", 4), FP.list("b", "Hệ số nhạy βk với từng nhân tố", [1.2, 0.5]), FP.list("l", "Phần bù rủi ro λk từng nhân tố (%)", [3, 2])],
  expect: [[0, 0.086, 1e-9]], src: ["QLQ", "CCHN-QLQ"],
  solve(v, S) {
    if (v.b.length !== v.l.length) S.fail("Hai danh sách phải cùng số phần tử.");
    const e = v.rf + v.b.reduce((s, b, k) => s + b * v.l[k] / 100, 0);
    S.raw(`E(R) = Rf + Σ βk·λk = ${S.p(v.rf)} + ${v.b.map((b, k) => `${S.f(b)} × ${S.f(v.l[k])}%`).join(" + ")} = ${S.p(e)}`);
    return [RP("Lợi suất kỳ vọng E(R)", e)];
  },
}, {
  id: "risk-utility-cal", tab: "risk", title: "Hàm lợi ích & tỷ trọng tối ưu vào tài sản rủi ro", kw: "ham loi ich he so ngai rui ro cal phan bo von tai san phi rui ro ty trong toi uu",
  fields: [FP.rate("e", "Lợi suất kỳ vọng tài sản rủi ro", 8), FP.rate("sd", "Độ lệch chuẩn tài sản rủi ro", 20), FP.rate("rf", "Lãi suất phi rủi ro", 4), FP.num("a", "Hệ số ngại rủi ro A", 4)],
  expect: [[0, 0.25, 1e-9], [2, 0.045, 1e-9]], src: ["QLQ", "CBTTCK", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const y = (v.e - v.rf) / (v.a * v.sd ** 2), u = v.e - 0.5 * v.a * v.sd ** 2, ec = v.rf + y * (v.e - v.rf), sc = y * v.sd, uc = ec - 0.5 * v.a * sc ** 2;
    S.raw(`U = E(r) − ½·A·σ² = ${S.p(v.e)} − ½ × ${S.f(v.a)} × ${S.f(v.sd ** 2, 4)} = ${S.p(u)}`);
    S.raw(`y* = (E(r) − Rf) / (A·σ²) = ${S.p(v.e - v.rf)} / (${S.f(v.a)} × ${S.f(v.sd ** 2, 4)}) = ${S.p(y)}`);
    S.raw(`E(rC) = ${S.p(ec)};  σC = ${S.p(sc)};  U(C) = ${S.p(uc)}`);
    S.step("Phần còn lại 1 − y* đầu tư vào tài sản phi rủi ro; y* > 100% nghĩa là vay thêm ở lãi suất phi rủi ro.");
    return [RP("Tỷ trọng tối ưu y*", y), RP("Lợi ích U của tài sản rủi ro", u), RP("Lợi ích U của danh mục tối ưu", uc), RP("Độ lệch chuẩn danh mục tối ưu", sc)];
  },
});
;
// --- js/calcs/price-limit-ex-rights-and-auction-calculators.js ---
// Price rules & corporate actions: ceiling/floor/tick, ex-rights reference price + value of a right, share auction allocation, entitlements.
const EXCH = [["HOSE", "HOSE"], ["HNX", "HNX"], ["UPCOM", "UPCoM"]];

Calc.add({
  id: "px-limits", tab: "price", title: "Giá trần, sàn, bước giá", kw: "tran san bien do buoc gia tham chieu hose hnx upcom",
  fields: [FP.sel("exch", "Sàn", "HOSE", EXCH), FP.num("ref", "Giá tham chiếu (đồng)", 78800), FP.sel("day", "Phiên", "normal", [["normal", "Thường"], ["first", "Ngày GD đầu tiên / nghỉ > 25 phiên"]])],
  expect: [[0, 84300, 0], [1, 73300, 0]], src: ["MG-DT-CK", "CBTTCK", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    const l = PriceRule.limits(v.ref, v.exch, v.day === "first");
    S.step("Biên độ {ex}: ±{b}", { ex: v.exch, b: S.p(l.b, 0) });
    S.raw(`${S.f(v.ref)} × (1 + ${S.p(l.b, 0)}) = ${S.f(l.rawC, 2)} → ${T("làm tròn xuống bước")} ${S.f(PriceRule.tick(l.rawC, v.exch))} = ${S.f(l.ceil)}`);
    S.raw(`${S.f(v.ref)} × (1 − ${S.p(l.b, 0)}) = ${S.f(l.rawF, 2)} → ${T("làm tròn lên bước")} ${S.f(PriceRule.tick(l.rawF, v.exch))} = ${S.f(l.floor)}`);
    S.step("Trần/sàn làm tròn về phía giá tham chiếu. HOSE: bước 10đ (< 10.000), 50đ (10.000–49.950), 100đ (≥ 50.000); HNX/UPCoM 100đ. Lô chẵn 100 cổ phiếu.");
    return [R("Giá trần", l.ceil, 0), R("Giá sàn", l.floor, 0), R("Bước giá tại giá tham chiếu", PriceRule.tick(v.ref, v.exch), 0)];
  },
}, {
  id: "px-ex-rights", tab: "price", title: "Giá tham chiếu ngày GDKHQ & giá trị quyền", kw: "gdkhq khong huong quyen co tuc co phieu thuong quyen mua dieu chinh gia",
  fields: [FP.num("p", "Giá đóng cửa phiên trước", 81000), FP.num("cash", "Cổ tức tiền / cp (đồng)", 1000), FP.num("s", "Tỷ lệ cổ tức CP + thưởng (CP mới / CP cũ)", 0.2, { hint: "a:b (sở hữu a được b) ⇒ nhập b/a; ví dụ 10:2 = 0,2; 2:1 = 0,5; cổ tức 7,5% mệnh giá = 750đ" }),
    FP.num("r", "Tỷ lệ quyền mua (CP mới / CP cũ)", 0.8), FP.num("pr", "Giá phát hành cho cổ đông hiện hữu", 30000)],
  expect: [[0, 52000, 1e-9], [1, 22000, 1e-9]], src: ["MG-DT-CK", "CBTTCK", "PL-CK-TTCK", "PT-DT-CK", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    const adj = (v.p - v.cash + v.pr * v.r) / (1 + v.s + v.r);
    S.raw(T("P_adj = (P − D_tiền + P_R × r) / (1 + s + r)"));
    S.raw(`P_adj = (${S.f(v.p)} − ${S.f(v.cash)} + ${S.f(v.pr)} × ${S.f(v.r)}) / (1 + ${S.f(v.s)} + ${S.f(v.r)}) = ${S.f(adj, 2)}`);
    const out = [R("Giá tham chiếu điều chỉnh", adj, 2)];
    if (v.r > 0) {
      S.step("Giá trị 1 quyền (tính cho 1 cổ phiếu mới) = P_adj − P_R = {x}; tính trên 1 cổ phiếu cũ = × r = {y}; cần {k} quyền để mua 1 cổ phiếu mới.", { x: S.f(adj - v.pr, 2), y: S.f((adj - v.pr) * v.r, 2), k: S.f(1 / v.r, 4) });
      out.push(R("Giá trị quyền (theo CP mới)", adj - v.pr, 2), R("Giá trị quyền (theo CP cũ)", (adj - v.pr) * v.r, 2));
    }
    S.step("Đề thi có thể yêu cầu làm tròn theo bước giá rồi mới tính trần/sàn.");
    return out;
  },
}, {
  id: "px-settle-dates", tab: "price", title: "Ngày thanh toán T+n & ngày GDKHQ", kw: "ngay thanh toan t+2 t+3 ngay dang ky cuoi cung gdkhq khong huong quyen ngay giao dich cuoi cung huong quyen",
  fields: [FP.sel("mode", "Ngày đã cho là", "record", [["trade", "Ngày giao dịch T → ngày thanh toán"], ["record", "Ngày đăng ký cuối cùng → ngày GDKHQ"]]),
    { k: "d", label: "Ngày đã cho", type: "date", def: "30/06/2022" }, FP.num("n", "Chu kỳ thanh toán T+n", 2)],
  expect: [[2, 2, 0]], src: ["CBTTCK", "PL-CK-TTCK", "MG-DT-CK", "CCHN-QLQ"],
  solve(v, S) {
    if (!(Number.isInteger(v.n) && v.n >= 0 && v.n <= 10)) S.fail("Chu kỳ thanh toán n phải là số nguyên từ 0 đến 10.");
    const WD = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
    const wd = d => new Date(d * 864e5).getUTCDay(), z = x => String(x).padStart(2, "0");
    const show = d => { const t = new Date(d * 864e5); return `${T(WD[wd(d)])} ${z(t.getUTCDate())}/${z(t.getUTCMonth() + 1)}/${t.getUTCFullYear()}`; };
    const move = (d, k) => { for (let s = Math.sign(k), left = Math.abs(k); left > 0;) { d += s; if (wd(d) % 6) left--; } return d; };
    if (!(wd(v.d) % 6)) S.fail("Ngày đã cho rơi vào cuối tuần — chọn một ngày làm việc.");
    S.step("Đếm theo ngày làm việc, bỏ thứ Bảy, Chủ nhật; có ngày nghỉ lễ thì bỏ thêm ngày đó.");
    if (v.mode === "trade") {
      const t = move(v.d, v.n);
      S.step("Giao dịch ngày {d} ⇒ tiền/chứng khoán về tài khoản ngày T+{n} = {t}.", { d: show(v.d), n: v.n, t: show(t) });
      return [RT("Ngày thanh toán", show(t)), RT("Ngày giao dịch", show(v.d)), R("Số ngày lịch từ T đến ngày thanh toán", t - v.d, 0)];
    }
    const last = move(v.d, -v.n), ex = move(last, 1);
    S.step("Mua ngày {l} ⇒ thanh toán T+{n} đúng ngày đăng ký cuối cùng {d} ⇒ có tên, được hưởng quyền.", { l: show(last), n: v.n, d: show(v.d) });
    S.step("Ngày GDKHQ = ngày làm việc kế tiếp {e}: mua từ ngày này thì thanh toán sau ngày đăng ký cuối cùng ⇒ không được hưởng quyền.", { e: show(ex) });
    return [RT("Ngày giao dịch không hưởng quyền (GDKHQ)", show(ex)), RT("Ngày giao dịch cuối cùng còn hưởng quyền", show(last)), R("Số ngày lịch từ ngày mua cuối cùng đến ngày đăng ký", v.d - last, 0)];
  },
}, {
  id: "is-share-auction", tab: "issue", title: "Đấu giá cổ phần (giá đặt riêng lẻ)", kw: "dau gia co phan ipo gia khoi diem buoc gia phan bo ty le",
  fields: [FP.num("total", "Số cổ phần chào bán", 50000), FP.num("start", "Giá khởi điểm", 105), FP.num("step", "Bước giá", 1),
    FP.list("q", "Khối lượng đặt mua từng NĐT", [10000, 3000, 8000, 14000, 20000, 10000, 2000, 4000, 5000]), FP.list("p", "Giá đặt tương ứng", [145, 107, 110, 138, 107, 125, 108.5, 106, 104])],
  expect: [[0, 50000, 1e-9]], src: "CBTTCK",
  solve(v, S) {
    if (v.q.length !== v.p.length) S.fail("Hai danh sách phải cùng số phần tử.");
    if (!(v.step > 0)) S.fail("Bước giá phải lớn hơn 0.");
    const bids = v.q.map((q, i) => ({ i: i + 1, q, p: v.p[i] }));
    for (const b of bids) {
      if (b.p < v.start) S.step("NĐT #{i}: giá {p} < giá khởi điểm ⇒ loại", { i: b.i, p: S.f(b.p) });
      else if (Math.abs((b.p - v.start) / v.step - Math.round((b.p - v.start) / v.step)) > 1e-9) S.step("NĐT #{i}: giá {p} sai bước giá ⇒ loại", { i: b.i, p: S.f(b.p) });
    }
    const ok = bids.filter(b => b.p >= v.start && Math.abs((b.p - v.start) / v.step - Math.round((b.p - v.start) / v.step)) < 1e-9).sort((a, b) => b.p - a.p);
    let left = v.total, sold = 0, money = 0, cut = null;
    for (const p of [...new Set(ok.map(b => b.p))]) {
      if (left <= 0) break;
      const g = ok.filter(b => b.p === p), want = g.reduce((s, b) => s + b.q, 0), give = Math.min(want, left);
      for (const b of g) {
        const got = want <= left ? b.q : left * b.q / want;
        S.step("NĐT #{i}: giá {p} — nhận {g}{pr}", { i: b.i, p: S.f(p), g: S.f(got, 2), pr: want > left ? T(" (chia theo tỷ lệ đăng ký)") : "" });
        money += got * p;
      }
      left -= give; sold += give; cut = p;
    }
    if (!sold) S.fail("Không có đặt mua hợp lệ.");
    S.step("Mỗi NĐT thanh toán theo giá mình đặt.");
    return [R("Số cổ phần bán được", sold, 2), RT("Giá trúng thấp nhất", cut == null ? "—" : Num.fmt(cut, 2)), R("Giá đấu thành công bình quân", money / sold, 4), R("Tổng tiền thu", money, 2)];
  },
}, {
  id: "mg-initial", tab: "margin", title: "Tiền ký quỹ ban đầu phải nộp", kw: "ky quy ban dau toi thieu nop vay them",
  fields: [FP.num("val", "Giá trị mua", 50), FP.rate("im", "Tỷ lệ ký quỹ ban đầu", 50), FP.num("min", "Mức tài sản thực có tối thiểu", 20)],
  expect: [[0, 25, 1e-9]], src: ["MG-DT-CK", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    const need = Math.max(v.val * v.im, v.min);
    S.raw(`max(${S.f(v.val)} × ${S.p(v.im)}; ${S.f(v.min)}) = ${S.f(need)}`);
    return [R("Tiền phải nộp", need, 2), R("Được vay", v.val - need, 2)];
  },
}, {
  id: "px-entitlements", tab: "price", title: "Thực hiện quyền: cổ tức tiền, cổ phiếu thưởng, quyền mua", kw: "thuc hien quyen co tuc tien co phieu thuong co phieu le quyen mua thue tncn ty le a:b",
  fields: [FP.num("q", "Số cổ phiếu sở hữu tại ngày ĐKCC", 1250), FP.num("par", "Mệnh giá", 10000), FP.rate("cash", "Cổ tức tiền (% mệnh giá)", 15), FP.rate("tax", "Thuế TNCN khấu trừ trên cổ tức", 5),
    FP.num("sa", "Cổ phiếu thưởng / cổ tức CP: sở hữu a", 100), FP.num("sb", "… được nhận b cổ phiếu", 15), FP.num("ra", "Quyền mua: a quyền (1 CP = 1 quyền)", 5), FP.num("rb", "… được mua b cổ phiếu", 2), FP.num("pr", "Giá mua cổ phiếu phát hành thêm", 10000)],
  expect: [[0, 1781250, 1e-6], [1, 187, 0], [3, 500, 0], [4, 5e6, 1e-6]], src: "MG-DT-CK",
  solve(v, S) {
    const gross = v.q * v.par * v.cash, net = gross * (1 - v.tax);
    S.raw(`${S.f(v.q)} × ${S.f(v.par)} × ${S.p(v.cash)} = ${S.f(gross)};  × (1 − ${S.p(v.tax)}) = ${S.f(net)}`);
    const sx = v.sa > 0 ? v.q * v.sb / v.sa : 0, s = Math.floor(sx + 1e-9), rx = v.ra > 0 ? v.q * v.rb / v.ra : 0, r = Math.floor(rx + 1e-9);
    S.raw(`${S.f(v.q)} × ${S.f(v.sb)} / ${S.f(v.sa)} = ${S.f(sx, 4)} → ${S.f(s)}`);
    S.step("Phần cổ phiếu lẻ do làm tròn xuống được thanh toán bằng tiền (theo phương án phát hành).");
    S.raw(`${S.f(v.q)} × ${S.f(v.rb)} / ${S.f(v.ra)} = ${S.f(rx, 4)} → ${S.f(r)};  ${S.f(r)} × ${S.f(v.pr)} = ${S.f(r * v.pr)}`);
    return [R("Cổ tức tiền thực nhận", net, 0), R("Cổ phiếu thưởng / cổ tức nhận được", s, 0), R("Phần cổ phiếu lẻ (trả tiền)", sx - s, 4), R("Số cổ phiếu được mua thêm", r, 0), R("Tiền phải nộp khi mua", r * v.pr, 0)];
  },
});
;
// --- js/calcs/return-and-risk-calculators.js ---
// Holding-period / annualised / net-of-fee / geometric / real returns, scenario & sample risk, two-asset portfolio, beta.
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

Calc.add({
  id: "ret-hpr", tab: "risk", title: "Mức sinh lời kỳ đầu tư HPR & theo năm", kw: "hpr tong muc sinh loi ky nam hoa co tuc",
  fields: [FP.num("p0", "Giá mua P0", 40000), FP.num("p1", "Giá bán P1", 43000), FP.num("d", "Cổ tức nhận được", 2000), FP.num("n", "Thời gian nắm giữ (năm)", 1), FP.num("q", "Số cổ phiếu (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 0.125, 1e-9]], src: ["PT-DT-CK", "QLQ", "CBTTCK", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const hpr = (v.p1 - v.p0 + v.d) / v.p0, ann = (1 + hpr) ** (1 / v.n) - 1, out = [RP("HPR", hpr), RP("Mức sinh lời theo năm", ann)];
    S.raw(`HPR = (P1 − P0 + D) / P0 = (${S.f(v.p1)} − ${S.f(v.p0)} + ${S.f(v.d)}) / ${S.f(v.p0)} = ${S.p(hpr)}`);
    if (v.n !== 1) S.raw(`R = (1 + HPR)^(1/n) − 1 = ${S.f(1 + hpr, 6)}^(1/${S.f(v.n)}) − 1 = ${S.p(ann)}`);
    if (Number.isFinite(v.q)) {
      S.step("Thu nhập = lãi vốn {g} + cổ tức {d} = {t}", { g: S.f((v.p1 - v.p0) * v.q), d: S.f(v.d * v.q), t: S.f((v.p1 - v.p0 + v.d) * v.q) });
      out.push(R("Tổng thu nhập", (v.p1 - v.p0 + v.d) * v.q, 2));
    }
    return out;
  },
}, {
  id: "ret-net-fees", tab: "risk", title: "Lợi nhuận ròng sau phí & thuế", kw: "phi giao dich thue ban loi nhuan rong",
  fields: [FP.num("q", "Số cổ phiếu", 4000), FP.num("pb", "Giá mua", 25000), FP.num("ps", "Giá bán", 28000), FP.rate("fee", "Phí mỗi lần mua/bán", 0.2), FP.rate("tax", "Thuế TNCN trên giá trị bán", 0.1), FP.num("d", "Cổ tức tiền mỗi cp", 0)],
  expect: [[0, 0.1146, 0.00005]], src: ["PT-DT-CK", "MG-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const buy = v.q * v.pb, sell = v.q * v.ps, fb = buy * v.fee, fs = sell * v.fee, tx = sell * v.tax, prof = sell - buy + v.q * v.d - fb - fs - tx;
    S.step("Phí mua {a}; phí bán {b}; thuế bán {c}; tổng chi phí {t}", { a: S.f(fb), b: S.f(fs), c: S.f(tx), t: S.f(fb + fs + tx) });
    S.step("Tiền mua = {b}; tiền bán ròng = {s}", { b: S.f(buy + fb), s: S.f(sell - fs - tx) });
    S.raw(`R = (${S.f(sell - buy + v.q * v.d)} − ${S.f(fb + fs + tx)}) / ${S.f(buy)} = ${S.p(prof / buy)}`);
    return [RP("Mức sinh lời ròng (trên vốn mua)", prof / buy), R("Lợi nhuận ròng", prof, 0), R("Tổng phí + thuế", fb + fs + tx, 0)];
  },
}, {
  id: "ret-geometric", tab: "risk", title: "Bình quân cộng & bình quân nhân", kw: "binh quan nhan cong geometric arithmetic mean",
  fields: [FP.list("rs", "Mức sinh lời từng năm (%)", [25, -20, 10])],
  expect: [[0, 0.032280, 0.000001], [1, 0.05, 1e-9]], src: ["PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const rs = v.rs.map(x => x / 100), prod = rs.reduce((p, r) => p * (1 + r), 1), g = prod ** (1 / rs.length) - 1;
    S.raw(`[${rs.map(r => S.f(1 + r, 4)).join(" × ")}]^(1/${rs.length}) − 1 = ${S.f(prod, 6)}^(1/${rs.length}) − 1 = ${S.p(g)}`);
    S.raw(`(${v.rs.map(x => S.f(x) + "%").join(" + ")}) / ${rs.length} = ${S.p(mean(rs))}`);
    return [RP("Bình quân nhân", g), RP("Bình quân cộng", mean(rs))];
  },
}, {
  id: "ret-real", tab: "risk", title: "Lợi suất thực (Fisher)", kw: "fisher lam phat loi suat thuc",
  fields: [FP.rate("rn", "Lợi suất danh nghĩa", 11), FP.rate("inf", "Lạm phát", 4)],
  expect: [[0, 0.067308, 0.000001]], src: ["PT-DT-CK", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const rr = (1 + v.rn) / (1 + v.inf) - 1;
    S.raw(`Rr = (1 + ${S.p(v.rn)}) / (1 + ${S.p(v.inf)}) − 1 = ${S.p(rr)}  (≈ ${S.p(v.rn - v.inf)})`);
    return [RP("Lợi suất thực (chính xác)", rr), RP("Gần đúng Rn − i", v.rn - v.inf)];
  },
}, {
  id: "risk-scenarios", tab: "risk", title: "Lợi suất kỳ vọng & độ lệch chuẩn (kịch bản)", kw: "xac suat ky vong phuong sai do lech chuan tinh huong",
  fields: [FP.list("p", "Xác suất từng kịch bản", [0.3, 0.4, 0.3]), FP.list("r", "Mức sinh lời từng kịch bản (%)", [-5, 12, 25])],
  expect: [[0, 0.108, 1e-9], [1, 0.116602, 0.000001]], src: ["PT-DT-CK", "QLQ", "PL-CK-TTCK", "MG-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.p.length !== v.r.length) S.fail("Hai danh sách phải cùng số phần tử.");
    const sp = v.p.reduce((a, b) => a + b, 0);
    if (Math.abs(sp - 1) > 1e-6) S.fail("Tổng xác suất phải bằng 1 (đang là {s}).", { s: S.f(sp) });
    const r = v.r.map(x => x / 100), e = r.reduce((s, x, i) => s + v.p[i] * x, 0), vr = r.reduce((s, x, i) => s + v.p[i] * (x - e) ** 2, 0);
    S.raw(`E(R) = Σ pᵢRᵢ = ${r.map((x, i) => `${S.f(v.p[i])} × ${S.p(x)}`).join(" + ")} = ${S.p(e)}`);
    S.raw(`σ² = Σ pᵢ[Rᵢ − E(R)]² = ${S.f(vr, 6)};  σ = ${S.p(Math.sqrt(vr))}`);
    return [RP("Lợi suất kỳ vọng E(R)", e), RP("Độ lệch chuẩn σ", Math.sqrt(vr)), R("Phương sai σ²", vr, 6)];
  },
}, {
  id: "risk-sample", tab: "risk", title: "Trung bình & độ lệch chuẩn từ số liệu quá khứ", kw: "mau lich su do lech chuan phuong sai n-1",
  fields: [FP.list("r", "Mức sinh lời các kỳ (%)", [10, -5, 15, 8])],
  expect: [[0, 0.07, 1e-9], [1, 0.085245, 0.000001]], src: ["PT-DT-CK", "QLQ", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const r = v.r.map(x => x / 100), n = r.length, m = mean(r), ss = r.reduce((s, x) => s + (x - m) ** 2, 0);
    if (n < 2) S.fail("Cần ít nhất 2 số liệu.");
    S.raw(`R̄ = ${S.p(m)};  Σ(Rᵢ − R̄)² = ${S.f(ss, 6)}`);
    S.raw(`σ (n − 1) = √(${S.f(ss, 6)} / ${n - 1}) = ${S.p(Math.sqrt(ss / (n - 1)))};  σ (n) = ${S.p(Math.sqrt(ss / n))}`);
    return [RP("Trung bình", m), RP("Độ lệch chuẩn mẫu (n − 1)", Math.sqrt(ss / (n - 1))), RP("Độ lệch chuẩn tổng thể (n)", Math.sqrt(ss / n))];
  },
}, {
  id: "risk-two-asset", tab: "risk", title: "Danh mục 2 tài sản: lợi suất & rủi ro", kw: "danh muc hai tai san he so tuong quan hiep phuong sai",
  fields: [FP.rate("w", "Tỷ trọng tài sản A", 60), FP.rate("sa", "Độ lệch chuẩn A", 20), FP.rate("sb", "Độ lệch chuẩn B", 10), FP.num("rho", "Hệ số tương quan ρ", 0.2),
    { ...FP.rate("ea", "Lợi suất kỳ vọng A (tuỳ chọn)", 0), opt: true }, { ...FP.rate("eb", "Lợi suất kỳ vọng B (tuỳ chọn)", 0), opt: true }],
  expect: [[0, 0.133866, 0.000001]], src: ["PT-DT-CK", "QLQ", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const wb = 1 - v.w, cov = v.rho * v.sa * v.sb, vr = v.w ** 2 * v.sa ** 2 + wb ** 2 * v.sb ** 2 + 2 * v.w * wb * cov;
    S.raw(`Cov = ρ × σA × σB = ${S.f(cov, 6)}`);
    S.raw(`σp² = ${S.f(v.w)}² × ${S.f(v.sa)}² + ${S.f(wb)}² × ${S.f(v.sb)}² + 2 × ${S.f(v.w)} × ${S.f(wb)} × ${S.f(cov, 6)} = ${S.f(vr, 6)};  σp = ${S.p(Math.sqrt(vr))}`);
    const ep = v.w * v.ea + wb * v.eb;
    if (ep) S.raw(`E(Rp) = ${S.f(v.w)} × ${S.p(v.ea)} + ${S.f(wb)} × ${S.p(v.eb)} = ${S.p(ep)}`);
    const out = [RP("Độ lệch chuẩn danh mục", Math.sqrt(vr)), R("Hiệp phương sai", cov, 6)];
    if (Number.isFinite(ep)) out.push(RP("Lợi suất kỳ vọng danh mục", ep));
    return out;
  },
}, {
  id: "risk-beta", tab: "risk", title: "Hệ số beta", kw: "beta hiep phuong sai thi truong",
  fields: [FP.num("cov", "Cov(i, m)", 0.018), FP.rate("sm", "Độ lệch chuẩn thị trường σm", 15)],
  expect: [[0, 0.8, 1e-9]], src: ["PT-DT-CK", "QLQ", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) { S.raw(`β = Cov / σm² = ${S.f(v.cov, 6)} / ${S.f(v.sm, 4)}² = ${S.f(v.cov / v.sm ** 2, 4)}`); return [R("Beta", v.cov / v.sm ** 2, 4)]; },
}, {
  id: "risk-time-scaling", tab: "risk", title: "Quy đổi độ lệch chuẩn, phương sai & Sharpe theo thời gian (√T)",
  kw: "quy doi do lech chuan theo nam can bac hai thoi gian sqrt 12 52 phuong sai thang tuan sharpe quy nam",
  fields: [FP.rate("s", "Độ lệch chuẩn theo kỳ gốc σ", 5), FP.num("t1", "Độ dài kỳ gốc (tháng, tuần, ngày…)", 1), FP.num("t2", "Độ dài kỳ cần quy đổi (cùng đơn vị)", 12),
    FP.num("sh", "Hệ số Sharpe theo kỳ gốc", 0.2), { ...FP.rate("rp", "Lợi suất kỳ gốc (quy Sharpe kiểu lãi kép)", 0), opt: true }, { ...FP.rate("rf", "Lãi suất phi rủi ro kỳ gốc", 0), opt: true }],
  expect: [[1, 0.173205, 0.000001], [2, 0.03, 1e-9], [3, 0.69282, 0.00001]], src: ["QLQ", "CCHN-QLQ"],
  solve(v, S) {
    if (!(v.t1 > 0 && v.t2 > 0)) S.fail("Độ dài kỳ phải lớn hơn 0.");
    const k = v.t2 / v.t1, sq = Math.sqrt(k), s2 = v.s * sq, out = [R("Hệ số quy đổi √(T₂/T₁)", sq, 4), RP("Độ lệch chuẩn quy đổi", s2), RP("Phương sai quy đổi", s2 ** 2, 4), R("Sharpe quy đổi", v.sh * sq, 4)];
    S.step("Các kỳ độc lập ⇒ phương sai tỷ lệ với thời gian, độ lệch chuẩn tỷ lệ với căn bậc hai thời gian.");
    S.raw(`σ₂ = σ₁ × √(T₂/T₁) = ${S.p(v.s)} × √(${S.f(v.t2)}/${S.f(v.t1)}) = ${S.p(v.s)} × ${S.f(sq, 4)} = ${S.p(s2)}`);
    S.raw(`σ₂² = σ₁² × T₂/T₁ = ${S.f(v.s ** 2, 6)} × ${S.f(k, 4)} = ${S.f(s2 ** 2, 6)}`);
    S.raw(`Sharpe₂ = Sharpe₁ × √(T₂/T₁) = ${S.f(v.sh, 4)} × ${S.f(sq, 4)} = ${S.f(v.sh * sq, 4)}`);
    if (v.rp || v.rf) {
      if (!(Number.isFinite(v.rp) && Number.isFinite(v.rf) && s2 > 0)) S.fail("Sharpe lãi kép cần nhập cả Rp, Rf và độ lệch chuẩn lớn hơn 0.");
      const rp =(1 + v.rp) ** k - 1, rf = (1 + v.rf) ** k - 1, sh = (rp - rf) / s2;
      S.step("Cách quy năm từng thành phần (lãi kép cho lợi suất, √T cho độ lệch chuẩn) rồi mới tính Sharpe:");
      S.raw(`Rp = (1 + ${S.p(v.rp)})^${S.f(k, 4)} − 1 = ${S.p(rp)};  Rf = ${S.p(rf)};  Sharpe = (${S.p(rp)} − ${S.p(rf)}) / ${S.p(s2)} = ${S.f(sh, 4)}`);
      out.push(R("Sharpe quy đổi (lãi kép từng thành phần)", sh, 4));
    }
    return out;
  },
}, {
  id: "risk-normal-interval", tab: "risk", title: "Khoảng lợi suất theo phân phối chuẩn (68–95–99,7)", kw: "phan phoi chuan khoang tin cay 68 95 99.7 sigma xac suat loi suat",
  fields: [FP.rate("mu", "Lợi suất trung bình μ", 12), FP.rate("s", "Độ lệch chuẩn σ", 8),
    FP.sel("z", "Số độ lệch chuẩn (xác suất)", "2", [["1", "±1σ ≈ 68,27%"], ["1.645", "±1,645σ = 90%"], ["1.96", "±1,96σ = 95%"], ["2", "±2σ ≈ 95,45%"], ["2.576", "±2,576σ = 99%"], ["3", "±3σ ≈ 99,73%"]])],
  expect: [[0, -0.04, 1e-9], [1, 0.28, 1e-9]], src: "CCHN-QLQ",
  solve(v, S) {
    const z = Number(v.z), lo = v.mu - z * v.s, hi = v.mu + z * v.s;
    S.raw(`μ ± z × σ = ${S.p(v.mu)} ± ${S.f(z, 3)} × ${S.p(v.s)} ⇒ [${S.p(lo)}; ${S.p(hi)}]`);
    S.step("Quy tắc 68–95–99,7: ±1σ ≈ 68%, ±2σ ≈ 95%, ±3σ ≈ 99,7% các kết quả nằm trong khoảng.");
    return [RP("Cận dưới", lo), RP("Cận trên", hi)];
  },
});
;
// --- js/calcs/securities-law-capital-staff-and-limit-calculators.js ---
// Securities-law exercises (subject PL-CK-TTCK): CTCK charter capital & licensed staff, public fund limits, capital adequacy status & ratio from risk values, operational risk value, debt limit, churning.
const LAW_YN = [["1", "Có"], ["0", "Không"]];
const LAW_OPS = [["mg", "Môi giới", 25], ["td", "Tự doanh", 50], ["bl", "Bảo lãnh phát hành", 165], ["tv", "Tư vấn đầu tư", 10]];

Calc.add({
  id: "law-ctck-capital-staff", tab: "law", title: "Vốn điều lệ tối thiểu & số nhân viên có CCHN của công ty chứng khoán",
  kw: "von dieu le toi thieu cong ty chung khoan nghiep vu moi gioi tu doanh bao lanh tu van bo sung nhan vien chung chi hanh nghe",
  fields: [FP.sel("mkt", "Thị trường", "base", [["base", "Chứng khoán cơ sở"], ["dv", "Chứng khoán phái sinh"]]),
    ...LAW_OPS.map(([k, label]) => FP.sel(k, label, "1", LAW_YN)), FP.num("cur", "Vốn điều lệ hiện có (tỷ đồng)", 30)],
  expect: [[0, 250, 1e-9], [1, 220, 1e-9], [2, 12, 1e-9]], src: ["PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const ops = LAW_OPS.filter(([k]) => v[k] === "1");
    if (!ops.length) S.fail("Chọn ít nhất 1 nghiệp vụ.");
    if (v.mkt === "dv") {
      if (v.bl === "1") S.fail("Chứng khoán phái sinh không có nghiệp vụ bảo lãnh phát hành.");
      S.step("NĐ 158/2020: mỗi nghiệp vụ kinh doanh chứng khoán phái sinh cần tối thiểu 05 nhân viên có CCHN chứng khoán và chứng chỉ chuyên môn về chứng khoán phái sinh.");
      S.step("Vốn riêng từng nghiệp vụ phái sinh: môi giới 800 tỷ, tự doanh 600 tỷ, tư vấn đầu tư 250 tỷ đồng.");
      S.raw(`${ops.length} × 5 = ${S.f(ops.length * 5, 0)}`);
      return [R("Số nhân viên có CCHN tối thiểu", ops.length * 5, 0)];
    }
    const need = ops.reduce((a, [, , c]) => a + c, 0);
    S.step("NĐ 155/2020: vốn điều lệ tối thiểu = tổng mức vốn của các nghiệp vụ đề nghị cấp phép (môi giới 25 tỷ, tự doanh 50 tỷ, bảo lãnh phát hành 165 tỷ, tư vấn đầu tư 10 tỷ).");
    S.raw(`${ops.map(([, , c]) => S.f(c, 0)).join(" + ")} = ${S.f(need, 0)}`);
    S.step("Mỗi nghiệp vụ kinh doanh chứng khoán cần tối thiểu 03 nhân viên có chứng chỉ hành nghề phù hợp.");
    S.raw(`${ops.length} × 3 = ${S.f(ops.length * 3, 0)}`);
    return [R("Vốn điều lệ tối thiểu (tỷ đồng)", need, 0), R("Vốn phải bổ sung (tỷ đồng)", Math.max(0, need - v.cur), 0), R("Số nhân viên có CCHN tối thiểu", ops.length * 3, 0)];
  },
}, {
  id: "law-fund-limits", tab: "law", title: "Hạn mức đầu tư của quỹ đại chúng",
  kw: "han muc dau tu quy dai chung 20% 30% 40% 10% to chuc phat hanh nhom cong ty bat dong san khoan dau tu lon",
  fields: [FP.num("ta", "Tổng giá trị tài sản của quỹ (tỷ đồng)", 800)],
  expect: [[0, 160, 1e-9], [1, 240, 1e-9], [2, 320, 1e-9], [3, 80, 1e-9]], src: ["PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.ta > 0)) S.fail("Tổng giá trị tài sản phải lớn hơn 0.");
    S.step("Luật CK 2019: quỹ đại chúng không đầu tư quá 20% tổng tài sản vào chứng khoán đang lưu hành của 01 tổ chức phát hành (trừ trái phiếu Chính phủ), quá 30% vào các công ty trong cùng nhóm có quan hệ sở hữu, quá 10% tổng tài sản quỹ đóng vào bất động sản; tổng các khoản đầu tư lớn không quá 40%.");
    S.raw(`20% × ${S.f(v.ta)} = ${S.f(0.2 * v.ta)};  30% × ${S.f(v.ta)} = ${S.f(0.3 * v.ta)};  40% × ${S.f(v.ta)} = ${S.f(0.4 * v.ta)};  10% × ${S.f(v.ta)} = ${S.f(0.1 * v.ta)}`);
    return [R("Tối đa vào 01 tổ chức phát hành (20%)", 0.2 * v.ta), R("Tối đa vào nhóm công ty có quan hệ sở hữu (30%)", 0.3 * v.ta),
      R("Tối đa tổng các khoản đầu tư lớn (40%)", 0.4 * v.ta), R("Tối đa quỹ đóng đầu tư bất động sản (10%)", 0.1 * v.ta)];
  },
}, {
  id: "law-capital-adequacy", tab: "law", title: "Tỷ lệ vốn khả dụng: tình trạng, tần suất báo cáo & điều kiện nghiệp vụ",
  kw: "ty le von kha dung canh bao kiem soat dac biet bao cao hang ngay hang tuan 180% 260% phai sinh bu tru",
  fields: [FP.rate("car", "Tỷ lệ vốn khả dụng", 130)],
  expect: [[2, -0.5, 1e-9]], src: ["PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.car >= 0)) S.fail("Tỷ lệ vốn khả dụng không được âm.");
    const st = v.car < 1.2 ? ["Kiểm soát đặc biệt", "Hằng ngày"] : v.car < 1.5 ? ["Kiểm soát", "Hằng tuần"] : v.car < 1.8 ? ["Cảnh báo", "02 lần/tháng"] : ["Bình thường", "Định kỳ"];
    S.step("TT 91/2020: dưới 120% — kiểm soát đặc biệt, báo cáo hằng ngày; 120% đến dưới 150% — kiểm soát, hằng tuần; 150% đến dưới 180% — cảnh báo, 02 lần/tháng; từ 180% — đạt mức an toàn tối thiểu.");
    S.step("NĐ 158/2020: thành viên bù trừ chứng khoán phái sinh cần tỷ lệ vốn khả dụng ≥ 260% liên tục 12 tháng (NĐ 306/2025 đã bỏ mốc 220% khi kinh doanh chứng khoán phái sinh).");
    S.raw(`${S.p(v.car)} − 180% = ${S.p(v.car - 1.8)}`);
    return [RT("Tình trạng", T(st[0])), RT("Tần suất báo cáo UBCKNN", T(st[1])), RP("Chênh lệch so với mức 180%", v.car - 1.8),
      RT("Thành viên bù trừ phái sinh (≥ 260%)", T(v.car >= 2.6 ? "Đủ" : "Chưa đủ"))];
  },
}, {
  id: "law-car-components", tab: "law", title: "Vốn khả dụng ↔ tỷ lệ vốn khả dụng từ các giá trị rủi ro",
  kw: "von kha dung tong gia tri rui ro thi truong thanh toan hoat dong ty le von kha dung",
  fields: [FP.num("mkt", "Giá trị rủi ro thị trường", 25), FP.num("cred", "Giá trị rủi ro thanh toán", 95), FP.num("op", "Giá trị rủi ro hoạt động", 70),
    FP.rate("car", "Tỷ lệ vốn khả dụng", 210), FP.num("cap", "Vốn khả dụng (tuỳ chọn — nhập để tính tỷ lệ)", "", { opt: true })],
  expect: [[0, 190, 1e-9], [1, 399, 1e-9]], src: ["PL-CK-TTCK", "CCHN-MGCK", "CCHN-PTTC"],
  solve(v, S) {
    const risk = v.mkt + v.cred + v.op;
    if (!(v.mkt >= 0 && v.cred >= 0 && v.op >= 0 && risk > 0)) S.fail("Các giá trị rủi ro không được âm và tổng phải lớn hơn 0.");
    if (v.cap < 0) S.fail("Vốn khả dụng không được âm.");
    S.step("TT 91/2020: tỷ lệ vốn khả dụng = vốn khả dụng / tổng giá trị rủi ro (rủi ro thị trường + rủi ro thanh toán + rủi ro hoạt động).");
    S.raw(`${S.f(v.mkt)} + ${S.f(v.cred)} + ${S.f(v.op)} = ${S.f(risk)}`);
    if (v.cap > 0) {
      S.raw(`${S.f(v.cap)} / ${S.f(risk)} = ${S.p(v.cap / risk)}`);
      return [R("Tổng giá trị rủi ro", risk), R("Vốn khả dụng", v.cap), RP("Tỷ lệ vốn khả dụng", v.cap / risk)];
    }
    if (!(v.car > 0)) S.fail("Nhập tỷ lệ vốn khả dụng hoặc vốn khả dụng.");
    S.raw(`${S.p(v.car)} × ${S.f(risk)} = ${S.f(v.car * risk)}`);
    return [R("Tổng giá trị rủi ro", risk), R("Vốn khả dụng", v.car * risk), RP("Tỷ lệ vốn khả dụng", v.car)];
  },
}, {
  id: "law-operational-risk", tab: "law", title: "Giá trị rủi ro hoạt động của tổ chức kinh doanh chứng khoán",
  kw: "gia tri rui ro hoat dong 25% chi phi duy tri 12 thang 20% von dieu le toi thieu von kha dung",
  fields: [FP.num("cost", "Chi phí duy trì hoạt động 12 tháng liền kề", 120), FP.num("cap", "Vốn điều lệ tối thiểu cho các nghiệp vụ kinh doanh", 250)],
  expect: [[0, 50, 1e-9]], src: ["CCHN-MGCK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.cost >= 0 && v.cap >= 0)) S.fail("Chi phí và vốn điều lệ tối thiểu không được âm.");
    const a = 0.25 * v.cost, b = 0.2 * v.cap;
    S.step("TT 91/2020: giá trị rủi ro hoạt động = 25% chi phí duy trì hoạt động 12 tháng liền kề hoặc 20% vốn điều lệ tối thiểu cho các nghiệp vụ kinh doanh, lấy giá trị lớn hơn.");
    S.raw(`max(25% × ${S.f(v.cost)} = ${S.f(a)}; 20% × ${S.f(v.cap)} = ${S.f(b)}) = ${S.f(Math.max(a, b))}`);
    return [R("Giá trị rủi ro hoạt động", Math.max(a, b))];
  },
}, {
  id: "law-ctck-debt-limit", tab: "law", title: "Hạn mức vay nợ của công ty chứng khoán (tổng nợ ≤ 5 lần VCSH)",
  kw: "han che vay no tong no von chu so huu 5 lan cong ty chung khoan vay them toi da",
  fields: [FP.num("eq", "Vốn chủ sở hữu", 500), FP.num("debt", "Tổng nợ hiện tại", 1000),
    FP.num("excl", "Khoản không tính vào nợ (tiền gửi giao dịch của khách hàng, quỹ khen thưởng phúc lợi, dự phòng)", 0)],
  expect: [[0, 2500, 1e-9], [1, 1500, 1e-9]], src: ["PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.eq > 0)) S.fail("Vốn chủ sở hữu phải lớn hơn 0.");
    if (!(v.excl >= 0 && v.excl <= v.debt)) S.fail("Khoản không tính vào nợ phải từ 0 đến tổng nợ hiện tại.");
    const max = 5 * v.eq, cur = v.debt - v.excl;
    S.step("TT 121/2020 Điều 26: tổng nợ / vốn chủ sở hữu không vượt quá 05 lần; tổng nợ không gồm tiền gửi giao dịch của khách hàng, quỹ khen thưởng phúc lợi, dự phòng trợ cấp mất việc làm, dự phòng bồi thường cho nhà đầu tư.");
    S.raw(`5 × ${S.f(v.eq)} = ${S.f(max)};  ${S.f(max)} − (${S.f(v.debt)} − ${S.f(v.excl)}) = ${S.f(max - cur)}`);
    return [R("Tổng nợ tối đa", max), R("Được vay thêm tối đa", Math.max(0, max - cur)), R("Tổng nợ / vốn chủ sở hữu hiện tại", cur / v.eq, 4),
      RT("Tình trạng", T(cur > max ? "Vượt hạn mức 5 lần" : "Trong hạn mức"))];
  },
}, {
  id: "law-churning", tab: "law", title: "Tỷ lệ xoay vòng (churning) tài khoản khách hàng theo năm",
  kw: "xoay vong qua muc churning gia tri giao dich von dau tu binh quan tai khoan moi gioi",
  fields: [FP.list("cap", "Vốn đầu tư đầu mỗi tháng (thêm số cuối kỳ)", "50 55 40 31 39", "n + 1 số: đầu tháng 1 … đầu tháng sau tháng cuối"),
    FP.list("trd", "Giá trị giao dịch từng tháng", "14 18 17 19")],
  expect: [[0, 1.66734, 1e-5], [1, 5.002, 0.001]], src: ["PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const n = v.trd.length;
    if (v.cap.length !== n + 1) S.fail("Cần đúng (số tháng + 1) giá trị vốn đầu tư.");
    if (v.cap.some(x => !(x > 0))) S.fail("Vốn đầu tư phải lớn hơn 0.");
    const per = v.trd.map((t, i) => t / ((v.cap[i] + v.cap[i + 1]) / 2)), sum = per.reduce((a, b) => a + b, 0);
    S.step("Tỷ lệ tháng = giá trị giao dịch tháng / vốn bình quân (đầu tháng + đầu tháng sau) / 2; cộng các tháng rồi quy năm × 12 / số tháng.");
    S.raw(v.trd.map((t, i) => `${S.f(t)} / ${S.f((v.cap[i] + v.cap[i + 1]) / 2)}`).join(" + ") + ` = ${S.f(sum, 4)}`);
    S.raw(`${S.f(sum, 4)} × 12 / ${n} = ${S.f(sum * 12 / n, 4)}`);
    return [R("Tỷ lệ xoay vòng trong kỳ", sum, 4), R("Tỷ lệ xoay vòng theo năm", sum * 12 / n, 4)];
  },
}, {
  id: "mg-call-value", tab: "law", title: "Giá trị một cuộc gọi tìm kiếm khách hàng",
  kw: "gia tri cuoc goi dien thoai tim kiem khach hang tiem nang luong co dinh hoa hong tai khoan moi moi gioi",
  fields: [FP.num("sal", "Lương cố định / năm", 100e6), FP.num("days", "Số ngày làm việc / năm", 263), FP.num("calls", "Số cuộc gọi / ngày", 100),
    FP.num("fee", "Hoa hồng / tài khoản mới", 2e6), FP.num("cpp", "Số cuộc gọi để có 1 khách hàng tiềm năng", 10), FP.num("ppa", "Số khách hàng tiềm năng để có 1 tài khoản", 10)],
  expect: [[0, 3802.2814, 1e-4], [1, 20000, 1e-9]], src: ["MG-DT-CK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const out = [];
    if (v.sal > 0 && v.days > 0 && v.calls > 0) {
      const x = v.sal / v.days / v.calls;
      S.raw(`${T("Theo lương cố định")}: ${S.f(v.sal)} / ${S.f(v.days)} / ${S.f(v.calls)} = ${S.f(x, 2)}`);
      out.push(R("Theo lương cố định", x, 2));
    } else out.push(RT("Theo lương cố định", T("Thiếu dữ liệu")));
    if (v.fee > 0 && v.cpp > 0 && v.ppa > 0) {
      const n = v.cpp * v.ppa;
      S.raw(`${T("Theo hoa hồng tài khoản mới")}: ${S.f(v.fee)} / (${S.f(v.cpp)} × ${S.f(v.ppa)} = ${S.f(n)}) = ${S.f(v.fee / n, 2)}`);
      out.push(R("Theo hoa hồng tài khoản mới", v.fee / n, 2));
    } else out.push(RT("Theo hoa hồng tài khoản mới", T("Thiếu dữ liệu")));
    return out;
  },
}, {
  id: "law-ctck-invest-limits", tab: "law", title: "Hạn mức đầu tư của công ty chứng khoán (TT 121/2020)",
  kw: "han muc dau tu cong ty chung khoan 20% co phieu niem yet 15% chua niem yet 10% von gop tnhh du an 5% ctck khac 70% von chu so huu",
  fields: [FP.sel("kind", "Đối tượng đầu tư", "listed", [["listed", "Cổ phiếu tổ chức niêm yết (≤ 20% CP lưu hành)"], ["unlisted", "Cổ phiếu tổ chức chưa niêm yết (≤ 15% CP lưu hành)"],
    ["llc", "Vốn góp công ty TNHH / dự án kinh doanh (≤ 10% tổng vốn góp)"], ["ctck", "Công ty chứng khoán khác (dưới 5% vốn điều lệ, kể cả người có liên quan)"]]),
    FP.num("size", "Quy mô tổ chức nhận đầu tư (số CP lưu hành / tổng vốn góp / vốn điều lệ)", 30e6), FP.num("eq", "Vốn chủ sở hữu của CTCK (0 = bỏ qua)", 1200)],
  expect: [[0, 6e6, 1e-6], [1, 180, 1e-9], [2, 840, 1e-9]], src: ["CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.size > 0)) S.fail("Quy mô tổ chức nhận đầu tư phải lớn hơn 0.");
    const rate = { listed: 0.2, unlisted: 0.15, llc: 0.1, ctck: 0.05 }[v.kind], cap = rate * v.size;
    S.step("TT 121/2020 Điều 28: CTCK không được đầu tư quá 20% tổng số cổ phiếu đang lưu hành của 01 tổ chức niêm yết, quá 15% của 01 tổ chức chưa niêm yết, quá 10% tổng vốn góp của 01 công ty TNHH hoặc dự án kinh doanh; cùng người có liên quan không được sở hữu từ 5% vốn điều lệ của CTCK khác trở lên.");
    S.step("⚠ Tỷ lệ cần review thêm với luật mới: chưa đối chiếu văn bản hợp nhất sau TT 68/2024 và TT 08/2026.");
    S.raw(`${S.p(rate, 0)} × ${S.f(v.size)} = ${S.f(cap)}`);
    const out = [R(v.kind === "ctck" ? "Mức sở hữu phải nhỏ hơn" : "Mức đầu tư tối đa theo tỷ lệ sở hữu", cap)];
    if (v.eq > 0) {
      S.step("Theo vốn chủ sở hữu: không quá 15% VCSH vào 01 tổ chức hoặc dự án; tổng đầu tư cổ phiếu, phần vốn góp, dự án không quá 70% VCSH, trong đó cổ phiếu chưa niêm yết, phần vốn góp, dự án không quá 20% VCSH.");
      S.raw(`15% × ${S.f(v.eq)} = ${S.f(0.15 * v.eq)};  70% × ${S.f(v.eq)} = ${S.f(0.7 * v.eq)};  20% × ${S.f(v.eq)} = ${S.f(0.2 * v.eq)}`);
      out.push(R("Tối đa vào 01 tổ chức / dự án (15% VCSH)", 0.15 * v.eq), R("Tối đa tổng cổ phiếu, vốn góp, dự án (70% VCSH)", 0.7 * v.eq),
        R("Tối đa nhóm chưa niêm yết, vốn góp, dự án (20% VCSH)", 0.2 * v.eq));
    }
    return out;
  },
}, {
  id: "law-underwriting-limit", tab: "law", title: "Hạn mức bảo lãnh phát hành theo hình thức cam kết chắc chắn",
  kw: "han muc bao lanh phat hanh cam ket chac chan von chu so huu 15 lan tai san ngan han no ngan han 50% to hop",
  fields: [FP.sel("rule", "Quy định áp dụng", "now", [["now", "Hiện hành: ≤ VCSH và ≤ 15 × (TSNH − NNH)"], ["old", "QĐ 27/2007: ≤ 50% VCSH (tổ hợp: 50% tổng VCSH)"]]),
    FP.num("eq", "Vốn chủ sở hữu (BCTC quý gần nhất)", 400), FP.num("ca", "Tài sản ngắn hạn", 900), FP.num("cl", "Nợ ngắn hạn", 860),
    FP.num("eqo", "VCSH các thành viên khác trong tổ hợp (0 = bảo lãnh một mình)", 0)],
  expect: [[0, 400, 1e-9]], src: ["CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.eq > 0)) S.fail("Vốn chủ sở hữu phải lớn hơn 0.");
    if (v.rule === "old") {
      const max = 0.5 * (v.eq + v.eqo);
      S.step("QĐ 27/2007 (đề cũ): tổng giá trị bảo lãnh cam kết chắc chắn không vượt quá 50% vốn chủ sở hữu; lập tổ hợp thì tính trên tổng vốn chủ sở hữu các thành viên.");
      S.raw(`50% × (${S.f(v.eq)} + ${S.f(v.eqo)}) = ${S.f(max)}`);
      return [R("Tổng giá trị bảo lãnh tối đa", max)];
    }
    const nwc = 15 * (v.ca - v.cl), max = Math.max(0, Math.min(v.eq, nwc));
    S.step("Tổng giá trị bảo lãnh phát hành theo hình thức cam kết chắc chắn không vượt quá vốn chủ sở hữu và không quá 15 lần hiệu số tài sản ngắn hạn − nợ ngắn hạn (BCTC quý gần nhất).");
    S.raw(`min(${S.f(v.eq)}; 15 × (${S.f(v.ca)} − ${S.f(v.cl)}) = ${S.f(nwc)}) = ${S.f(max)}`);
    return [R("Tổng giá trị bảo lãnh tối đa", max), R("Giới hạn theo 15 × (TSNH − NNH)", nwc)];
  },
});
;
// --- js/calcs/technical-indicator-calculators.js ---
// Technical analysis: SMA (list / rolling update), EMA, RSI, MACD histogram, Bollinger, OBV, money flow, Fibonacci, chart-pattern targets.
Calc.add({
  id: "ta-sma", tab: "tech", title: "SMA — trung bình động đơn giản", kw: "sma ma trung binh dong",
  fields: [FP.list("px", "Giá đóng cửa các phiên (cũ → mới)", [20.5, 21.2, 22, 21.8, 23.5]), FP.num("n", "Số phiên n", 5)],
  expect: [[0, 21.8, 1e-9]], src: ["PT-DT-CK", "CCHN-MGCK"],
  solve(v, S) {
    if (!(Number.isInteger(v.n) && v.n >= 1)) S.fail("Số phiên n phải là số nguyên ≥ 1.");
    if (v.px.length < v.n) S.fail("Cần ít nhất {n} giá.", { n: v.n });
    const w = v.px.slice(-v.n), s = mean(w);
    S.raw(`SMA(${v.n}) = (${w.map(x => S.f(x)).join(" + ")}) / ${v.n} = ${S.f(s, 4)}`);
    return [R("SMA", s, 4)];
  },
}, {
  id: "ta-sma-roll", tab: "tech", title: "Cập nhật SMA khi có phiên mới", kw: "sma cap nhat gia bi loai",
  fields: [FP.num("old", "SMA hôm qua", 50), FP.num("nw", "Giá mới", 53), FP.num("out", "Giá bị loại khỏi cửa sổ", 47), FP.num("n", "Số phiên n", 10)],
  expect: [[0, 50.6, 1e-9]], src: "PT-DT-CK",
  solve(v, S) { const s = v.old + (v.nw - v.out) / v.n; S.raw(`SMA = ${S.f(v.old)} + (${S.f(v.nw)} − ${S.f(v.out)}) / ${v.n} = ${S.f(s, 4)}`); return [R("SMA mới", s, 4)]; },
}, {
  id: "ta-ema", tab: "tech", title: "EMA — trung bình động hàm mũ", kw: "ema he so lam tron",
  fields: [FP.num("prev", "EMA hôm qua", 40), FP.num("px", "Giá đóng cửa hôm nay", 42.5), FP.num("n", "Số kỳ n", 9)],
  expect: [[0, 40.5, 1e-9], [1, 0.2, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const t = 2 / (v.n + 1), e = v.px * t + v.prev * (1 - t);
    S.raw(`t = 2 / (n + 1) = 2 / ${v.n + 1} = ${S.f(t, 4)}`);
    S.raw(`EMA = ${S.f(v.px)} × ${S.f(t, 4)} + ${S.f(v.prev)} × ${S.f(1 - t, 4)} = ${S.f(e, 4)}`);
    return [R("EMA hôm nay", e, 4), R("Hệ số làm trơn t", t, 4)];
  },
}, {
  id: "ta-rsi", tab: "tech", title: "RSI", kw: "rsi suc manh tuong doi",
  fields: [FP.list("ch", "Mức thay đổi giá từng phiên (+/−)", [1.2, -0.6, 0.9, -0.3, 0.6, -0.3])],
  expect: [[0, 69.2308, 0.0001]], src: "PT-DT-CK",
  solve(v, S) {
    const n = v.ch.length, up = v.ch.filter(x => x > 0), dn = v.ch.filter(x => x < 0).map(x => -x);
    const a = up.reduce((s, x) => s + x, 0) / n, b = dn.reduce((s, x) => s + x, 0) / n;
    S.raw(`A = (${up.map(x => S.f(x)).join(" + ") || 0}) / ${n} = ${S.f(a, 4)};  B = (${dn.map(x => S.f(x)).join(" + ") || 0}) / ${n} = ${S.f(b, 4)}`);
    if (a === 0 && b === 0) S.fail("Giá không đổi trong mọi phiên ⇒ RSI không xác định.");
    if (b === 0) { S.step("Không có phiên giảm ⇒ RSI = 100."); return [R("RSI", 100, 2)]; }
    const rsi = 100 - 100 / (1 + a / b);
    S.raw(`RS = A / B = ${S.f(a / b, 4)};  RSI = 100 − 100 / (1 + RS) = ${S.f(rsi, 2)}`);
    S.step(rsi >= 70 ? "RSI ≥ 70: vùng quá mua." : rsi <= 30 ? "RSI ≤ 30: vùng quá bán." : "RSI giữa 30 và 70: trung tính.");
    return [R("RSI", rsi, 2), R("RS", a / b, 4)];
  },
}, {
  id: "ta-macd-bollinger", tab: "tech", title: "MACD-Histogram & dải Bollinger", kw: "macd histogram tin hieu bollinger",
  fields: [FP.num("e12", "EMA(12)", 25.4), FP.num("e26", "EMA(26)", 24.1), FP.num("sig", "Đường tín hiệu EMA(9) của MACD", 1), FP.num("sma", "SMA (Bollinger)", 50), FP.num("sd", "Độ lệch chuẩn giá", 1.5), FP.num("k", "Số lần độ lệch chuẩn", 2)],
  expect: [[0, 0.3, 1e-9], [2, 53, 1e-9], [3, 47, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const macd = v.e12 - v.e26;
    S.raw(`MACD = ${S.f(v.e12)} − ${S.f(v.e26)} = ${S.f(macd, 4)};  MACD-H = MACD − ${S.f(v.sig)} = ${S.f(macd - v.sig, 4)}`);
    S.raw(`${T("Dải trên")} = ${S.f(v.sma)} + ${S.f(v.k)} × ${S.f(v.sd)} = ${S.f(v.sma + v.k * v.sd, 4)};  ${T("Dải dưới")} = ${S.f(v.sma - v.k * v.sd, 4)}`);
    return [R("MACD-Histogram", macd - v.sig, 4), R("MACD", macd, 4), R("Dải Bollinger trên", v.sma + v.k * v.sd, 4), R("Dải Bollinger dưới", v.sma - v.k * v.sd, 4)];
  },
}, {
  id: "ta-obv-mf", tab: "tech", title: "OBV & dòng tiền MF", kw: "obv on balance volume mfi money flow",
  fields: [FP.num("obv0", "OBV ban đầu", 10000), FP.list("dir", "Hướng giá các phiên (+1 tăng, −1 giảm, 0 đứng)", [1, -1, 0, 1]), FP.list("vol", "Khối lượng các phiên", [3000, 2500, 1800, 4000]),
    FP.num("h", "Giá cao nhất (MF)", 34), FP.num("l", "Giá thấp nhất (MF)", 29), FP.num("c", "Giá đóng cửa (MF)", 33), FP.num("m", "Khối lượng (MF)", 10000)],
  expect: [[0, 14500, 1e-9], [1, 320000, 1e-6]], src: "PT-DT-CK",
  solve(v, S) {
    if (v.dir.length !== v.vol.length) S.fail("Hai danh sách phải cùng số phần tử.");
    const obv = v.dir.reduce((s, d, i) => s + Math.sign(d) * v.vol[i], v.obv0), tp = (v.h + v.l + v.c) / 3;
    S.raw(`OBV = ${S.f(v.obv0)} ${v.dir.map((d, i) => (d > 0 ? "+ " : d < 0 ? "− " : "± 0 × ") + S.f(v.vol[i])).join(" ")} = ${S.f(obv)}`);
    S.raw(`P* = (${S.f(v.h)} + ${S.f(v.l)} + ${S.f(v.c)}) / 3 = ${S.f(tp, 4)};  MF = P* × m = ${S.f(tp * v.m, 2)}`);
    return [R("OBV", obv, 0), R("Dòng tiền MF", tp * v.m, 2)];
  },
}, {
  id: "ta-fibonacci", tab: "tech", title: "Thoái lui Fibonacci", kw: "fibonacci thoai lui 61,8 38,2",
  fields: [FP.num("lo", "Đáy", 20), FP.num("hi", "Đỉnh", 50), FP.sel("dir", "Xu hướng", "up", [["up", "Tăng (đáy → đỉnh)"], ["down", "Giảm (đỉnh → đáy)"]])],
  expect: [[0, 31.46, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const span = v.hi - v.lo, lv = [0.618, 0.236, 0.382, 0.5, 0.786];
    S.step("Biên độ = {h} − {l} = {s}", { h: S.f(v.hi), l: S.f(v.lo), s: S.f(span) });
    return lv.map(k => {
      const p = v.dir === "up" ? v.hi - k * span : v.lo + k * span;
      S.raw(`${S.f(k * 100, 1)}%: ${v.dir === "up" ? `${S.f(v.hi)} − ${S.f(k)} × ${S.f(span)}` : `${S.f(v.lo)} + ${S.f(k)} × ${S.f(span)}`} = ${S.f(p, 2)}`);
      return R(T("Mức {k}%", { k: S.f(k * 100, 1) }), p, 2);
    });
  },
}, {
  id: "ta-pattern", tab: "tech", title: "Giá mục tiêu theo mô hình giá", kw: "dau vai hai dinh hai day co chu nhat muc tieu",
  fields: [FP.sel("kind", "Mô hình", "hs", [["hs", "Đầu – vai (đỉnh)"], ["ihs", "Đầu – vai ngược"], ["dtop", "Hai đỉnh"], ["dbot", "Hai đáy"], ["flag", "Cờ / cờ đuôi nheo (tăng)"], ["rectUp", "Chữ nhật — bứt lên"], ["rectDn", "Chữ nhật — phá xuống"]]),
    FP.num("a", "Đỉnh đầu / đỉnh / đáy mô hình (hoặc chân cột cờ)", 68), FP.num("b", "Đường viền cổ / đáy giữa / đỉnh cột cờ / cạnh kia", 52), FP.num("brk", "Điểm bứt phá (chỉ mô hình cờ)", "", { opt: true })],
  expect: [[0, 36, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const h = Math.abs(v.a - v.b), k = v.kind;
    S.step("Chiều cao mô hình A = |{a} − {b}| = {h}", { a: S.f(v.a), b: S.f(v.b), h: S.f(h) });
    if (k === "flag") {
      if (!Number.isFinite(v.brk)) S.fail("Mô hình cờ cần điểm bứt phá.");
      S.raw(`${S.f(v.brk)} + ${S.f(h)} = ${S.f(v.brk + h)}`); return [R("Giá mục tiêu", v.brk + h, 2)];
    }
    const down = k === "hs" || k === "dtop" || k === "rectDn", base = k === "rectUp" ? Math.max(v.a, v.b) : k === "rectDn" ? Math.min(v.a, v.b) : v.b, t = down ? base - h : base + h;
    S.raw(`${S.f(base)} ${down ? "−" : "+"} ${S.f(h)} = ${S.f(t)}`);
    return [R("Giá mục tiêu", t, 2)];
  },
}, {
  id: "ta-stochastic", tab: "tech", title: "Stochastic %K & Williams %R", kw: "stochastic %k %d williams %r qua mua qua ban",
  fields: [FP.num("hi", "Giá cao nhất n phiên", 60), FP.num("lo", "Giá thấp nhất n phiên", 40), FP.num("c", "Giá đóng cửa hiện hành", 55)],
  expect: [[0, 75, 1e-9], [1, -25, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    if (!(v.hi > v.lo)) S.fail("Giá cao nhất phải lớn hơn giá thấp nhất.");
    if (v.c < v.lo || v.c > v.hi) S.fail("Giá đóng cửa phải nằm trong [giá thấp nhất, giá cao nhất].");
    const k = (v.c - v.lo) / (v.hi - v.lo) * 100, wr = (v.hi - v.c) / (v.hi - v.lo) * -100;
    S.raw(`%K = (C − Ln) / (Hn − Ln) × 100 = (${S.f(v.c)} − ${S.f(v.lo)}) / (${S.f(v.hi)} − ${S.f(v.lo)}) × 100 = ${S.f(k, 2)}`);
    S.raw(`%R = (Hn − C) / (Hn − Ln) × (−100) = ${S.f(wr, 2)}`);
    S.step("%D = trung bình 3 phiên của %K; %K > 80 quá mua, < 20 quá bán.");
    return [R("Stochastic %K", k, 2), R("Williams %R", wr, 2)];
  },
}, {
  id: "ta-fib-projection", tab: "tech", title: "Fibonacci Projection (mở rộng)", kw: "fibonacci projection mo rong 1,618 muc tieu song",
  fields: [FP.num("a", "Điểm A (bắt đầu sóng)", 20), FP.num("b", "Điểm B (kết thúc sóng)", 30), FP.num("c", "Điểm C (kết thúc điều chỉnh)", 26)],
  expect: [[2, 42.18, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const span = v.b - v.a;
    S.step("Biên độ sóng AB = {b} − {a} = {s}", { a: S.f(v.a), b: S.f(v.b), s: S.f(span) });
    return [0.618, 1, 1.618, 2.618].map(k => {
      const p = v.c + k * span;
      S.raw(`${S.f(k * 100, 1)}%: ${S.f(v.c)} + ${S.f(k)} × ${S.f(span)} = ${S.f(p, 2)}`);
      return R(T("Mức {k}%", { k: S.f(k * 100, 1) }), p, 2);
    });
  },
});
;
// --- js/calcs/time-value-of-money-calculators.js ---
// Time value of money: FV/PV (simple, compound m times, continuous), EAR, annuities, saving plan for future spending, years to goal, IRR of a single sum / cash flow list.
const COMPOUND = [["0", "Lãi đơn"], ["1", "Gộp hằng năm"], ["2", "Gộp nửa năm"], ["4", "Gộp hằng quý"], ["12", "Gộp hằng tháng"], ["365", "Gộp hằng ngày"], ["inf", "Gộp liên tục"]];

function growth(r, n, m, S) {
  if (m === "0") { S.raw(`(1 + r × n) = 1 + ${S.p(r)} × ${S.f(n)} = ${S.f(1 + r * n, 6)}`); return 1 + r * n; }
  if (m === "inf") { S.raw(`e^(r × n) = e^(${S.f(r, 6)} × ${S.f(n)}) = ${S.f(Math.exp(r * n), 6)}`); return Math.exp(r * n); }
  const k = +m, f = (1 + r / k) ** (k * n);
  S.raw(`(1 + r/m)^(m × n) = (1 + ${S.p(r)}/${k})^${S.f(k * n)} = ${S.f(f, 6)}`);
  return f;
}

Calc.add({
  id: "tvm-fv", tab: "risk", title: "Giá trị tương lai FV (lãi đơn / gộp / liên tục)", kw: "fv gia tri tuong lai lai don lai gop lien tuc",
  fields: [FP.num("pv", "Số tiền gốc PV", 200), FP.rate("r", "Lãi suất danh nghĩa / năm", 12), FP.num("n", "Số năm", 3), FP.sel("m", "Cách tính lãi", "12", COMPOUND)],
  expect: [[0, 286.15, 0.005]], src: ["PT-DT-CK", "QLQ", "TVTC-BLPHCK", "CBTTCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) { const f = growth(v.r, v.n, v.m, S); S.raw(`FV = ${S.f(v.pv)} × ${S.f(f, 6)} = ${S.f(v.pv * f, 2)}`); return [R("Giá trị tương lai FV", v.pv * f, 2), R("Tiền lãi", v.pv * (f - 1), 2)]; },
}, {
  id: "tvm-fv-varying", tab: "risk", title: "FV khi lãi suất thay đổi từng năm", kw: "fv lai suat thay doi tung nam gui tiet kiem ghep lai",
  fields: [FP.num("pv", "Số tiền gốc PV", 10), FP.list("r", "Lãi suất từng năm (%)", [5, 7, 8]), FP.sel("m", "Số lần ghép lãi / năm", "1", [["1", "1 — hằng năm"], ["2", "2 — nửa năm"], ["4", "4 — hằng quý"], ["12", "12 — hằng tháng"]])],
  expect: [[0, 10 * 1.05 * 1.07 * 1.08, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, f = v.r.reduce((x, r) => x * (1 + r / 100 / m) ** m, 1);
    S.raw(`FV = PV × Π(1 + rᵢ/m)^m = ${S.f(v.pv)} × ${v.r.map(r => `(1 + ${S.f(r)}%/${m})^${m}`).join(" × ")} = ${S.f(v.pv * f, 4)}`);
    return [R("Giá trị tương lai FV", v.pv * f, 4), R("Tiền lãi", v.pv * (f - 1), 4)];
  },
}, {
  id: "tvm-pv", tab: "risk", title: "Giá trị hiện tại PV", kw: "pv gia tri hien tai chiet khau",
  fields: [FP.num("fv", "Số tiền tương lai FV", 500), FP.rate("r", "Lãi suất chiết khấu / năm", 9), FP.num("n", "Số năm", 5), FP.sel("m", "Cách tính lãi", "1", COMPOUND)],
  expect: [[0, 324.97, 0.005]], src: ["PT-DT-CK", "QLQ", "TVTC-BLPHCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) { const f = growth(v.r, v.n, v.m, S); S.raw(`PV = ${S.f(v.fv)} / ${S.f(f, 6)} = ${S.f(v.fv / f, 2)}`); return [R("Giá trị hiện tại PV", v.fv / f, 2)]; },
}, {
  id: "tvm-ear", tab: "risk", title: "Lãi suất thực tế năm EAR", kw: "ear lai suat thuc te hieu dung danh nghia",
  fields: [FP.rate("r", "Lãi suất danh nghĩa / năm", 10), FP.sel("m", "Số lần ghép lãi / năm", "4", COMPOUND.slice(2))],
  expect: [[0, 0.103813, 0.000001]], src: ["PT-DT-CK", "QLQ", "CBTTCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const e = v.m === "inf" ? Math.exp(v.r) - 1 : (1 + v.r / +v.m) ** +v.m - 1;
    S.raw(v.m === "inf" ? `EAR = e^r − 1 = ${S.p(e, 4)}` : `EAR = (1 + ${S.p(v.r)}/${v.m})^${v.m} − 1 = ${S.p(e, 4)}`);
    return [RP("EAR", e, 4)];
  },
}, {
  id: "tvm-prepaid-rate", tab: "risk", title: "Lãi suất trả trước ↔ trả sau", kw: "lai suat tra truoc tra sau tuong duong tiet kiem chiet khau",
  fields: [FP.sel("mode", "Lãi suất đã cho là", "pre", [["pre", "Trả trước (lãi nhận ngay khi gửi)"], ["post", "Trả sau (lãi nhận cuối kỳ)"]]), FP.rate("r", "Lãi suất / kỳ", 10)],
  expect: [[0, 0.111111, 0.000001]], src: ["CBTTCK", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.mode === "pre" && !(v.r < 1)) S.fail("Lãi suất trả trước phải nhỏ hơn 100%.");
    if (v.mode === "post" && !(v.r > -1)) S.fail("Lãi suất trả sau phải lớn hơn −100%.");
    S.step("Gửi 1 đồng, lãi trả trước r ⇒ thực bỏ ra (1 − r) để cuối kỳ nhận 1 ⇒ r_post = r_pre / (1 − r_pre); ngược lại r_pre = r_post / (1 + r_post).");
    const x = v.mode === "pre" ? v.r / (1 - v.r) : v.r / (1 + v.r);
    S.raw(v.mode === "pre" ? `r_post = ${S.p(v.r)} / (1 − ${S.p(v.r)}) = ${S.p(x, 4)}` : `r_pre = ${S.p(v.r)} / (1 + ${S.p(v.r)}) = ${S.p(x, 4)}`);
    return [RP(v.mode === "pre" ? "Lãi suất trả sau tương đương" : "Lãi suất trả trước tương đương", x, 4)];
  },
}, {
  id: "tvm-equivalent-rate", tab: "risk", title: "Lãi suất kép tương đương giữa các kỳ hạn", kw: "lai suat tuong duong ky han thang nam lai kep doi ky",
  fields: [FP.rate("r", "Lãi suất của kỳ đã cho", 0.6), FP.num("n1", "Độ dài kỳ đã cho (tháng)", 1), FP.num("n2", "Độ dài kỳ cần đổi (tháng)", 12)],
  expect: [[0, 1.006 ** 12 - 1, 1e-9]], src: ["PT-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.n1 > 0) || !(v.n2 > 0)) S.fail("Độ dài kỳ phải dương.");
    if (!(v.r > -1)) S.fail("Lãi suất phải lớn hơn −100%.");
    const x = (1 + v.r) ** (v.n2 / v.n1) - 1;
    S.step("Lãi kép: 1 + r₂ = (1 + r₁)^(n₂/n₁).");
    S.raw(`r₂ = (1 + ${S.p(v.r)})^(${S.f(v.n2)}/${S.f(v.n1)}) − 1 = ${S.p(x, 4)}`);
    return [RP("Lãi suất kép tương đương của kỳ cần đổi", x, 4)];
  },
}, {
  id: "tvm-annuity", tab: "risk", title: "Niên kim (trả góp, gửi đều)", kw: "nien kim annuity tra gop gui deu dau ky cuoi ky",
  fields: [FP.sel("find", "Tìm", "pmt", [["pmt", "Số tiền mỗi kỳ từ khoản vay PV"], ["fv", "FV của dòng tiền đều"], ["pv", "PV của dòng tiền đều"]]),
    FP.num("amt", "Số tiền đã biết (PV khoản vay hoặc CF mỗi kỳ)", 600), FP.rate("r", "Lãi suất mỗi kỳ", 8), FP.num("n", "Số kỳ N", 4),
    FP.sel("due", "Thời điểm thanh toán", "end", [["end", "Cuối kỳ"], ["begin", "Đầu kỳ"]])],
  expect: [[0, 181.15, 0.005]], src: ["PT-DT-CK", "QLQ", "TVTC-BLPHCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const k = v.due === "begin" ? 1 + v.r : 1, pvf = Fin.annuityPV(1, v.r, v.n) * k, fvf = Fin.annuityFV(1, v.r, v.n) * k;
    if (v.due === "begin") S.step("Niên kim đầu kỳ = niên kim cuối kỳ × (1 + r).");
    if (v.find === "pmt") { S.raw(`CF = PV / {[1 − (1 + r)^−N] / r} = ${S.f(v.amt)} / ${S.f(pvf, 6)} = ${S.f(v.amt / pvf, 2)}`); return [R("Số tiền mỗi kỳ", v.amt / pvf, 2)]; }
    if (v.find === "fv") { S.raw(`FV = CF × [(1 + r)^N − 1] / r = ${S.f(v.amt)} × ${S.f(fvf, 6)} = ${S.f(v.amt * fvf, 2)}`); return [R("FV niên kim", v.amt * fvf, 2)]; }
    S.raw(`PV = CF × [1 − (1 + r)^−N] / r = ${S.f(v.amt)} × ${S.f(pvf, 6)} = ${S.f(v.amt * pvf, 2)}`);
    return [R("PV niên kim", v.amt * pvf, 2)];
  },
}, {
  id: "tvm-education-saving", tab: "risk", title: "Kế hoạch tiết kiệm: gửi đều để chi đều trong tương lai", kw: "tiet kiem hoc phi dai hoc be minh gui deu sinh nhat chi tieu tuong lai nien kim",
  fields: [FP.num("goal", "Số tiền cần chi mỗi năm (đầu năm)", 30000), FP.num("k", "Số năm chi (số lần chi)", 6),
    FP.num("n", "Số lần gửi (cuối mỗi năm; lần chi đầu trùng lần gửi cuối)", 15), FP.rate("r", "Lãi suất / năm", 5)],
  expect: [[0, 159884.3, 0.05], [1, 7409.4, 0.01]], src: ["CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.r > 0)) S.fail("Lãi suất phải lớn hơn 0.");
    if (!(Number.isInteger(v.k) && v.k >= 1) || !(Number.isInteger(v.n) && v.n >= 1)) S.fail("Số năm chi và số lần gửi phải là số nguyên ≥ 1.");
    const need = v.goal * (1 + Fin.annuityPV(1, v.r, v.k - 1)), fvf = Fin.annuityFV(1, v.r, v.n);
    S.step("Bước 1 — số tiền cần có tại thời điểm chi lần đầu = PV niên kim đầu kỳ của {k} lần chi.", { k: S.f(v.k, 0) });
    S.raw(`C × [1 + (1 − (1 + r)^−(k − 1)) / r] = ${S.f(v.goal)} × [1 + ${S.f(Fin.annuityPV(1, v.r, v.k - 1), 6)}] = ${S.f(need, 2)}`);
    S.step("Bước 2 — số tiền gửi mỗi lần = số tiền cần có / FV niên kim cuối kỳ {n} lần gửi.", { n: S.f(v.n, 0) });
    S.raw(`A = ${S.f(need, 2)} / {[(1 + ${S.p(v.r)})^${S.f(v.n, 0)} − 1] / ${S.p(v.r)}} = ${S.f(need, 2)} / ${S.f(fvf, 6)} = ${S.f(need / fvf, 2)}`);
    return [R("Số tiền cần có khi bắt đầu chi", need, 2), R("Số tiền gửi mỗi lần", need / fvf, 2)];
  },
}, {
  id: "tvm-years-to-goal", tab: "risk", title: "Số năm để khoản tiền đạt mục tiêu", kw: "bao nhieu nam thoi gian dat muc tieu gui tiet kiem nhan doi ln",
  fields: [FP.num("pv", "Số tiền hiện có PV", 200), FP.num("fv", "Số tiền mục tiêu FV", 1000), FP.rate("r", "Lãi suất danh nghĩa / năm", 12), FP.sel("m", "Cách tính lãi", "1", COMPOUND)],
  expect: [[0, Math.log(5) / Math.log(1.12), 1e-9]], src: ["CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.pv > 0) || !(v.fv > v.pv)) S.fail("Cần 0 < PV < FV.");
    if (!(v.r > 0)) S.fail("Lãi suất phải lớn hơn 0.");
    const x = v.fv / v.pv, k = +v.m;
    const n = v.m === "0" ? (x - 1) / v.r : v.m === "inf" ? Math.log(x) / v.r : Math.log(x) / (k * Math.log(1 + v.r / k));
    if (v.m === "0") S.raw(`n = (FV/PV − 1) / r = (${S.f(x, 6)} − 1) / ${S.p(v.r)} = ${S.f(n, 4)}`);
    else if (v.m === "inf") S.raw(`n = ln(FV/PV) / r = ln ${S.f(x, 6)} / ${S.p(v.r)} = ${S.f(n, 4)}`);
    else S.raw(`n = ln(FV/PV) / [m × ln(1 + r/m)] = ln ${S.f(x, 6)} / [${k} × ln(1 + ${S.p(v.r)}/${k})] = ${S.f(n, 4)}`);
    return [R("Số năm cần thiết", n, 4)];
  },
}, {
  id: "tvm-irr-single", tab: "risk", title: "IRR khoản đầu tư 1 lần (mua – bán)", kw: "irr lai suat noi bo mua ban dat",
  fields: [FP.num("pv", "Số tiền bỏ ra", 10000), FP.num("fv", "Số tiền nhận về", 20000), FP.num("n", "Số năm", 8), { ...FP.rate("k", "Chi phí cơ hội (tuỳ chọn)", 8), opt: true }],
  expect: [[0, 0.090508, 0.000001]], src: ["PT-DT-CK", "QLQ", "TVTC-BLPHCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const irr = (v.fv / v.pv) ** (1 / v.n) - 1, out = [RP("IRR", irr)];
    S.raw(`IRR = (${S.f(v.fv)} / ${S.f(v.pv)})^(1/${S.f(v.n)}) − 1 = ${S.p(irr)}`);
    if (v.k > 0) {
      const txt = irr > v.k ? T("IRR > chi phí cơ hội ⇒ nên đầu tư") : T("IRR ≤ chi phí cơ hội ⇒ không nên đầu tư");
      S.step("NPV = {fv} / (1 + {k})^{n} − {pv} = {npv} ⇒ {t}", { fv: S.f(v.fv), k: S.p(v.k), n: S.f(v.n), pv: S.f(v.pv), npv: S.f(v.fv / (1 + v.k) ** v.n - v.pv, 2), t: txt });
      out.push(RT("Kết luận", txt));
    }
    return out;
  },
}, {
  id: "tvm-npv-irr", tab: "risk", title: "NPV & IRR dòng tiền", kw: "npv irr dong tien du an",
  fields: [FP.list("cfs", "Dòng tiền CF0, CF1, … (CF0 âm)", [-1000, 300, 400, 500]), FP.rate("k", "Tỷ lệ chiết khấu", 10)],
  expect: [[1, 0.088963, 0.000001]], src: ["PT-DT-CK", "QLQ", "TVTC-BLPHCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const npv = Fin.npv(v.k, v.cfs), irr = Fin.irr(v.cfs);
    S.raw("NPV = " + v.cfs.map((c, t) => `${S.f(c)}/${S.f(1 + v.k, 4)}^${t}`).join(" + ") + ` = ${S.f(npv, 2)}`);
    if (irr == null) S.fail("Không tìm được IRR (dòng tiền không đổi dấu hoặc không có nghiệm).");
    S.step("IRR là lãi suất làm NPV = 0: {x}", { x: S.p(irr, 4) });
    return [R("NPV", npv, 2), RP("IRR", irr, 4)];
  },
});
;
// --- js/calcs/underwriting-commitment-and-syndicate-calculators.js ---
// Underwriting (TVTC-BLPHCK): firm-commitment profit/loss, commitment-type outcome (all-or-none, min–max, standby, best efforts), syndicate spread split.
Calc.add({
  id: "adv-firm-commitment", tab: "advise", title: "Bảo lãnh cam kết chắc chắn: tiền tổ chức phát hành nhận & lãi/lỗ tổ chức BLPH", kw: "bao lanh cam ket chac chan firm commitment chenh lech gia lai lo to chuc blph",
  fields: [FP.num("n", "Số CP tổ chức BLPH cam kết mua", 2000000), FP.num("pu", "Giá tổ chức BLPH mua của tổ chức phát hành", 9600), FP.num("po", "Giá chào bán ra công chúng", 10000),
    FP.num("sold", "Số CP bán được với giá chào bán", 1700000), FP.num("p2", "Giá bán số CP còn lại", 8800)],
  expect: [[0, 19.2e9, 1e-3], [1, 440e6, 1e-3]], src: ["TVTC-BLPHCK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.n > 0 && v.sold >= 0 && v.sold <= v.n)) S.fail("Số CP bán được phải từ 0 đến số CP cam kết mua.");
    const rest = v.n - v.sold, pl = v.sold * (v.po - v.pu) + rest * (v.p2 - v.pu);
    S.raw(`${T("Tổ chức phát hành nhận")} = ${S.f(v.n)} × ${S.f(v.pu)} = ${S.f(v.n * v.pu)}`);
    S.step("Lãi/Lỗ = Số CP × (Giá bán ra − Giá mua vào), tính riêng từng phần bán ở mỗi mức giá.");
    S.raw(`${S.f(v.sold)} × (${S.f(v.po)} − ${S.f(v.pu)}) + ${S.f(rest)} × (${S.f(v.p2)} − ${S.f(v.pu)}) = ${S.f(pl)}`);
    return [R("Tiền tổ chức phát hành nhận", v.n * v.pu, 0), R("Lãi (+) / lỗ (−) của tổ chức BLPH", pl, 0), R("Chênh lệch bảo lãnh dự kiến", v.n * (v.po - v.pu), 0)];
  },
}, {
  id: "adv-commitment-outcome", tab: "advise", title: "Kết quả đợt phát hành theo hình thức bảo lãnh", kw: "tat ca hoac khong all or none toi thieu toi da min max du phong standby co gang toi da best efforts",
  fields: [FP.sel("kind", "Hình thức bảo lãnh", "minmax", [["minmax", "Tối thiểu – tối đa (cam kết chắc chắn lượng sàn)"], ["minmax-cancel", "Tối thiểu – tối đa (dưới sàn thì hủy cả đợt)"], ["allnone", "Tất cả hoặc không"],
    ["standby", "Dự phòng (mua phần quyền mua không thực hiện)"], ["best", "Cố gắng tối đa"]]),
    FP.num("n", "Số CP chào bán (lượng trần / số CP phát hành thêm)", 5000000), FP.num("floor", "Lượng sàn (tối thiểu – tối đa)", 2000000),
    FP.num("sold", "Số CP nhà đầu tư / cổ đông đăng ký mua", 1600000), FP.num("p", "Giá chào bán", 30000), FP.rate("fee", "Phí bảo lãnh (% giá trị phát hành thành công)", 1.5)],
  expect: [[0, 400000, 1e-9], [1, 2000000, 1e-9]], src: ["TVTC-BLPHCK", "CBTTCK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.n > 0 && v.sold >= 0 && v.sold <= v.n && (!v.kind.startsWith("minmax") || (v.floor >= 0 && v.floor <= v.n)))) S.fail("Số CP đăng ký mua và lượng sàn phải từ 0 đến số CP chào bán.");
    let buy = 0, issued = v.sold;
    if (v.kind === "minmax") { buy = Math.max(0, v.floor - v.sold); issued = v.sold + buy; S.step("Tổ chức BLPH cam kết chắc chắn lượng sàn và cố gắng tối đa đến lượng trần ⇒ mua phần còn thiếu so với lượng sàn."); }
    else if (v.kind === "minmax-cancel") { if (v.sold < v.floor) issued = 0; S.step("Tổ chức BLPH cố gắng tối đa, không cam kết mua; bán được dưới lượng sàn thì hủy cả đợt và hoàn tiền cho nhà đầu tư."); }
    else if (v.kind === "standby") { buy = v.n - v.sold; issued = v.n; S.step("Tổ chức BLPH mua toàn bộ số CP ứng với quyền mua cổ đông hiện hữu không thực hiện."); }
    else if (v.kind === "allnone") { if (v.sold < v.n) issued = 0; S.step("Phải bán hết toàn bộ số CP, nếu không đợt phát hành bị hủy và hoàn tiền cho nhà đầu tư."); }
    else S.step("Tổ chức BLPH chỉ làm đại lý, không mua phần chưa bán được; số CP còn lại trả về tổ chức phát hành.");
    S.raw(`${T("Tổ chức BLPH mua")} = ${S.f(buy)};  ${T("Số CP phát hành thành công")} = ${S.f(issued)}`);
    const gross = issued * v.p, fee = gross * v.fee;
    S.raw(`${T("Tổ chức phát hành nhận")} = ${S.f(issued)} × ${S.f(v.p)} − ${S.p(v.fee)} × ${S.f(gross)} = ${S.f(gross - fee)}`);
    return [R("Số CP tổ chức BLPH phải mua", buy, 0), R("Số CP phát hành thành công", issued, 0),
      R("Tiền tổ chức phát hành nhận (sau phí bảo lãnh)", gross - fee, 0), RT("Kết luận", T(issued ? "Đợt phát hành có hiệu lực" : "Đợt phát hành bị hủy"))];
  },
}, {
  id: "adv-syndicate-spread", tab: "advise", title: "Phân chia chênh lệch bảo lãnh trong tổ hợp BLPH", kw: "to hop bao lanh phat hanh chenh lech phi quan ly phi bao lanh phi ban thanh vien to chuc blph chinh",
  fields: [FP.sel("role", "Vai trò", "lead", [["lead", "Tổ chức BLPH chính (hưởng phí quản lý toàn đợt)"], ["member", "Thành viên tổ hợp"]]),
    FP.num("n", "Tổng số CP của đợt bảo lãnh", 10000000), FP.num("mgmt", "Phí quản lý (đồng/CP)", 200), FP.num("uw", "Phí bảo lãnh (đồng/CP cam kết)", 300),
    FP.num("sell", "Phí bán (đồng/CP tự bán)", 500), FP.num("own", "Số CP cam kết bảo lãnh", 4000000), FP.num("sold", "Số CP tự bán được", 3000000)],
  expect: [[0, 2e9, 1e-3], [3, 4.7e9, 1e-3]], src: ["TVTC-BLPHCK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.n > 0 && v.mgmt >= 0 && v.uw >= 0 && v.sell >= 0 && v.own >= 0 && v.own <= v.n && v.sold >= 0 && v.sold <= v.n))
      S.fail("Các khoản phí không âm; số CP cam kết và số CP tự bán từ 0 đến tổng số CP của đợt.");
    const m = v.role === "lead" ? v.n * v.mgmt : 0, u = v.own * v.uw, s = v.sold * v.sell;
    S.raw(`${T("Chênh lệch bảo lãnh")} = ${S.f(v.mgmt)} + ${S.f(v.uw)} + ${S.f(v.sell)} = ${S.f(v.mgmt + v.uw + v.sell)} ${T("đồng/CP")}`);
    S.raw(`${v.role === "lead" ? `${S.f(v.n)} × ${S.f(v.mgmt)} + ` : ""}${S.f(v.own)} × ${S.f(v.uw)} + ${S.f(v.sold)} × ${S.f(v.sell)} = ${S.f(m + u + s)}`);
    return [R("Phí quản lý", m, 0), R("Phí bảo lãnh", u, 0), R("Phí bán", s, 0), R("Tổng thu nhập", m + u + s, 0)];
  },
});
(typeof window !== "undefined" ? window : globalThis).ExamCalcEngine = { Calc, Num, BookKrx, QuestionLink };
})();

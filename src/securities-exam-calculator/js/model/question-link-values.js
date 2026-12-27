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

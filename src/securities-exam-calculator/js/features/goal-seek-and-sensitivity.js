// Generic Goal Seek (reverse solver), 1D/2D What-If Sensitivity analysis, and Reverse Problem Finder (match by given inputs & asked outputs).
const GoalSeek = (() => {
  const SKIP_KEYS = new Set(["m", "basis"]);

  function numericFields(spec, vals) {
    if (!spec) return [];
    return spec.fields.filter(f =>
      f.type !== "sel" && f.type !== "list" && f.type !== "date" && !SKIP_KEYS.has(f.k) &&
      ExamHelper.fieldVisible(spec, f, vals)
    );
  }

  function numericResults(res) {
    if (!res || !res.results) return [];
    return res.results.map((r, idx) => ({ r, idx })).filter(x => x.r && x.r.text == null && Number.isFinite(x.r.v));
  }

  function evalAt(spec, vals, fieldKey, resultIdx, x) {
    const res = Calc.run(spec, { ...vals, [fieldKey]: x });
    if (res.errors.length || !res.results || !res.results[resultIdx]) return NaN;
    const r = res.results[resultIdx];
    return r.text == null && Number.isFinite(r.v) ? r.v : NaN;
  }

  function refineBracket(fn, a, b, fa, fb) {
    let lo = a, hi = b, flo = fa, fhi = fb;
    for (let i = 0; i < 70; i++) {
      let mid = (lo + hi) / 2;
      if (Math.abs(fhi - flo) > 1e-14) {
        const sec = hi - fhi * (hi - lo) / (fhi - flo);
        if (sec > Math.min(lo, hi) && sec < Math.max(lo, hi)) mid = 0.7 * sec + 0.3 * mid;
      }
      const fm = fn(mid);
      if (!Number.isFinite(fm)) { mid = (lo + hi) / 2; break; }
      if (Math.abs(fm) <= 1e-9 || Math.abs(hi - lo) <= 1e-10 * (1 + Math.abs(mid))) return { x: mid, err: fm, iters: i + 1 };
      if ((flo > 0) === (fm > 0)) { lo = mid; flo = fm; } else { hi = mid; fhi = fm; }
    }
    const mid = (lo + hi) / 2;
    return { x: mid, err: fn(mid), iters: 70 };
  }

  // Solve for fieldKey such that result[resultIdx].v === targetVal (already normalized: pct as fraction).
  function solve(spec, vals, fieldKey, resultIdx, targetVal) {
    const field = spec && spec.fields.find(f => f.k === fieldKey);
    if (!field || !Number.isFinite(targetVal)) return { ok: false, reason: "invalid" };
    const x0 = typeof vals[fieldKey] === "number" && Number.isFinite(vals[fieldKey]) ? vals[fieldKey]
      : (typeof field.def === "number" ? (field.type === "pct" ? field.def / 100 : field.def) : 1);
    const fn = x => {
      const y = evalAt(spec, vals, fieldKey, resultIdx, x);
      return Number.isFinite(y) ? y - targetVal : NaN;
    };

    const f0 = fn(x0);
    if (Number.isFinite(f0) && Math.abs(f0) <= 1e-9) return { ok: true, x: x0, y: targetVal, err: 0, field };

    // Build candidate grid around x0 covering small rates, positive/negative ranges, and geometric multiples.
    const isPct = field.type === "pct";
    const scale = Math.abs(x0) > 1e-6 ? Math.abs(x0) : (isPct ? 0.1 : 10);
    const pts = isPct
      ? [-0.95, -0.5, -0.2, -0.05, 0, 0.005, 0.01, 0.02, 0.04, 0.06, 0.08, 0.1, 0.12, 0.15, 0.2, 0.3, 0.5, 0.8, 1.2, 2, 5]
      : [0, 0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 1.1, 1.25, 1.5, 2, 3, 5, 10, 50, -0.5, -1, -2, -5].map(k => x0 === 0 ? k * scale : x0 * k);
    for (const d of [-0.5, -0.2, -0.1, -0.05, -0.01, 0.01, 0.05, 0.1, 0.2, 0.5, 1, 2]) pts.push(x0 + d * scale);
    const grid = [...new Set(pts.filter(Number.isFinite))].sort((a, b) => a - b);

    const valid = [];
    for (const x of grid) {
      const fx = fn(x);
      if (Number.isFinite(fx)) {
        if (Math.abs(fx) <= 1e-9) return { ok: true, x, y: targetVal, err: 0, field };
        valid.push([x, fx]);
      }
    }

    // Pick the sign-change bracket closest to x0.
    let bestBracket = null, bestDist = Infinity;
    for (let i = 0; i < valid.length - 1; i++) {
      const [a, fa] = valid[i], [b, fb] = valid[i + 1];
      if ((fa > 0) !== (fb > 0)) {
        const dist = Math.abs((a + b) / 2 - x0);
        if (dist < bestDist) { bestDist = dist; bestBracket = [a, b, fa, fb]; }
      }
    }

    if (bestBracket) {
      const r = refineBracket(fn, ...bestBracket);
      const y = evalAt(spec, vals, fieldKey, resultIdx, r.x);
      const tol = Math.max(1e-5, Math.abs(targetVal) * 1e-4);
      if (Number.isFinite(y) && Math.abs(y - targetVal) <= tol) return { ok: true, x: r.x, y, err: y - targetVal, field };
    }

    // Fallback: damped secant from best valid point.
    if (valid.length >= 2) {
      valid.sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]));
      let [xA, fA] = valid[0], [xB, fB] = valid[1];
      for (let i = 0; i < 40; i++) {
        if (Math.abs(fA - fB) < 1e-14) break;
        const xn = xA - fA * (xA - xB) / (fA - fB);
        if (!Number.isFinite(xn)) break;
        const fnx = fn(xn);
        if (!Number.isFinite(fnx)) break;
        xB = xA; fB = fA; xA = xn; fA = fnx;
        const tol = Math.max(1e-5, Math.abs(targetVal) * 1e-4);
        if (Math.abs(fA) <= tol) return { ok: true, x: xA, y: targetVal + fA, err: fA, field };
      }
    }
    return { ok: false, reason: "no-root", field };
  }

  return { numericFields, numericResults, solve };
})();

const Sensitivity = (() => {
  function samplePoints(field, x0, count) {
    const half = Math.floor(count / 2);
    const out = [];
    if (field.type === "pct") {
      const step = Math.abs(x0) >= 0.2 ? 0.02 : Math.abs(x0) >= 0.04 ? 0.01 : 0.005;
      for (let i = -half; i <= half; i++) out.push(Number((x0 + i * step).toFixed(6)));
      return out;
    }
    const base = Math.abs(x0) > 1e-9 ? Math.abs(x0) : 10;
    const step = count <= 5 ? 0.1 : 0.05;
    for (let i = -half; i <= half; i++) {
      const v = x0 + i * step * base;
      out.push(Number.isInteger(x0) && Math.abs(x0) >= 10 ? Math.round(v) : Number(v.toFixed(4)));
    }
    return out;
  }

  function oneVar(spec, vals, fieldKey, resultIdx, count = 9) {
    const field = spec && spec.fields.find(f => f.k === fieldKey);
    if (!field) return null;
    const x0 = typeof vals[fieldKey] === "number" && Number.isFinite(vals[fieldKey]) ? vals[fieldKey] : 0;
    const xs = samplePoints(field, x0, count);
    const rows = xs.map((x, i) => {
      const r = Calc.run(spec, { ...vals, [fieldKey]: x });
      const res = !r.errors.length && r.results && r.results[resultIdx];
      const y = res && res.text == null && Number.isFinite(res.v) ? res.v : NaN;
      return { x, y, isBase: i === Math.floor(count / 2), pct: !!(res && res.pct), d: res ? res.d : 2, unit: res ? res.unit : "" };
    });
    return { field, x0, rows };
  }

  function twoVar(spec, vals, xKey, yKey, resultIdx) {
    const fx = spec && spec.fields.find(f => f.k === xKey);
    const fy = spec && spec.fields.find(f => f.k === yKey);
    if (!fx || !fy || xKey === yKey) return null;
    const x0 = typeof vals[xKey] === "number" && Number.isFinite(vals[xKey]) ? vals[xKey] : 0;
    const y0 = typeof vals[yKey] === "number" && Number.isFinite(vals[yKey]) ? vals[yKey] : 0;
    const xs = samplePoints(fx, x0, 5), ys = samplePoints(fy, y0, 5);
    let pct = false, d = 2;
    const grid = ys.map((yv, ri) => xs.map((xv, ci) => {
      const r = Calc.run(spec, { ...vals, [xKey]: xv, [yKey]: yv });
      const res = !r.errors.length && r.results && r.results[resultIdx];
      if (res && res.text == null) { pct = !!res.pct; d = res.d ?? 2; }
      return { v: res && res.text == null && Number.isFinite(res.v) ? res.v : NaN, isBase: ri === 2 && ci === 2 };
    }));
    return { fx, fy, xs, ys, grid, pct, d };
  }

  return { oneVar, twoVar };
})();

// Reverse Problem Finder: indexes spec field labels (given) and output labels (asked) for natural problem discovery.
const ProblemFinder = (() => {
  const fold = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
  let cacheLang = null, index = null;

  function buildIndex() {
    const lang = typeof I18n === "undefined" ? "vi" : I18n.lang;
    if (index && cacheLang === lang) return index;
    cacheLang = lang;
    index = Calc.all.map(spec => {
      const givenLabels = spec.fields.map(f => T(f.label));
      const givenRaw = spec.fields.map(f => `${f.label} ${T(f.label)} ${f.hint || ""} ${f.hint ? T(f.hint) : ""}`).join(" ");
      let askLabels = [];
      try {
        const r = Calc.run(spec, Calc.defaults(spec));
        askLabels = (r.results || []).map(x => T(x.label));
      } catch { /* ignore */ }
      const askRaw = askLabels.join(" ");
      return {
        spec,
        titleText: fold(`${T(spec.title)} ${spec.title} ${spec.kw} ${spec.id}`),
        givenText: fold(givenRaw),
        askText: fold(askRaw),
        givenLabels,
        askLabels,
      };
    });
    return index;
  }

  const tokens = s => fold(s).trim().split(/\s+/).filter(Boolean);

  // Unified search (used by #find): title/kw matches rank first, followed by field/result label matches.
  function searchAll(query, subject) {
    const kws = tokens(query);
    if (!kws.length) return [];
    const idx = buildIndex(), primary = [], secondary = [];
    for (const item of idx) {
      if (!Calc.inSubject(item.spec, subject)) continue;
      if (kws.every(w => item.titleText.includes(w))) primary.push(item.spec);
      else if (kws.every(w => (item.titleText + " " + item.givenText + " " + item.askText).includes(w))) secondary.push(item.spec);
    }
    return primary.concat(secondary);
  }

  // Structured reverse finder: "Đề cho" (given) + "Đề hỏi" (asked).
  function findByClues(givenQ, askQ, subject) {
    const gTok = tokens(givenQ), aTok = tokens(askQ);
    if (!gTok.length && !aTok.length) return [];
    const idx = buildIndex(), hits = [];
    for (const item of idx) {
      if (!Calc.inSubject(item.spec, subject)) continue;
      const gOk = !gTok.length || gTok.every(w => item.givenText.includes(w) || item.titleText.includes(w));
      const aOk = !aTok.length || aTok.every(w => item.askText.includes(w) || item.titleText.includes(w));
      if (!gOk || !aOk) continue;
      let score = 0;
      gTok.forEach(w => { if (item.givenText.includes(w)) score += 3; else score += 1; });
      aTok.forEach(w => { if (item.askText.includes(w)) score += 4; else score += 1; });
      const matchedGiven = item.givenLabels.filter(l => gTok.some(w => fold(l).includes(w)));
      const matchedAsk = item.askLabels.filter(l => aTok.some(w => fold(l).includes(w)));
      hits.push({ spec: item.spec, score, matchedGiven, matchedAsk });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits;
  }

  return { searchAll, findByClues };
})();

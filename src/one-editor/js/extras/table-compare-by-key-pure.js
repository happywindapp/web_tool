// Compare 2 tables by key, pure (node test; also runs in the compare worker as "(" + tableCompareFactory + ")()"): pairs like SQL INNER JOIN on the key columns, the rest like LEFT / RIGHT JOIN; exact BigInt decimal tolerance, optional VN/EN number + date normalization and column mapping; Match & Fill = VLOOKUP (first match).
function tableCompareFactory() {
  const SEP = String.fromCharCode(1), SHOW = ["all", "diff", "approx", "same", "left", "right", "dup"], KIND = ["same", "diff", "left", "right", "approx"];
  const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
  const VN_NUM = /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/, EN_NUM = /^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/, PLAIN_INT = /^-?\d+$/;
  const LEAD0 = /^[-+]?0\d/;
  const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/;
  const DATE_YMD = /^(\d{4})(\d{2})(\d{2})$/;
  const DATE_SEP = /^(\d{1,2})([/. -])(\d{1,2})\2(\d{4})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;
  const NUM_STYLES = ["auto", "vn", "en"], DATE_STYLES = ["auto", "dmy", "mdy", "ymd", "iso"];
  const names = a => Array.isArray(a) ? [...new Set(a.filter(x => typeof x === "string" && x).map(s => s.slice(0, 200)))].slice(0, 50) : [];

  const pow10 = k => 10n ** BigInt(k);
  const scaleUp = (d, s) => d.s === s ? d.n : d.n * pow10(s - d.s);
  function decParse(raw) {
    const t = String(raw ?? "").trim();
    if (!NUMBER.test(t)) return null;
    let s = t, neg = false, exp = 0;
    if (s[0] === "-") { neg = true; s = s.slice(1); } else if (s[0] === "+") s = s.slice(1);
    const eAt = s.search(/e/i);
    if (eAt >= 0) { exp = Number(s.slice(eAt + 1)); s = s.slice(0, eAt); }
    if (!Number.isFinite(exp) || Math.abs(exp) > 80) return null;
    const [ip = "", fp = ""] = s.split(".");
    if (ip.length + fp.length > 80) return null;
    let n = BigInt((ip + fp) || "0"), sc = fp.length;
    if (exp > 0) { if (exp >= sc) { n *= pow10(exp - sc); sc = 0; } else sc -= exp; }
    else if (exp < 0) sc -= exp;
    if (neg && n !== 0n) n = -n;
    return { n, s: sc };
  }
  const decEq = (a, b) => { const s = Math.max(a.s, b.s); return scaleUp(a, s) === scaleUp(b, s); };
  const decWithin = (a, b, tol) => {
    const s = Math.max(a.s, b.s, tol.s), diff = scaleUp(a, s) - scaleUp(b, s);
    return (diff < 0n ? -diff : diff) <= scaleUp(tol, s);
  };
  function decStr(d) {
    const neg = d.n < 0n, t = (neg ? -d.n : d.n).toString().padStart(d.s + 1, "0");
    const f = d.s ? t.slice(-d.s).replace(/0+$/, "") : "";
    return (neg ? "-" : "") + (d.s ? t.slice(0, -d.s) : t) + (f ? "." + f : "");
  }
  function cleanTolRaw(v) {
    if (v === undefined || v === null || v === "") return "0";
    const s = String(v).trim().replace(",", ".");
    const d = decParse(s);
    if (!d || d.n < 0n) return "0";
    return decStr(d);
  }
  function cleanColTol(obj) {
    const out = {};
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
    for (const k of Object.keys(obj).slice(0, 50)) {
      const r = cleanTolRaw(obj[k]);
      if (k.trim()) out[k.trim().toLowerCase()] = r;
    }
    return out;
  }
  function cleanColMap(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.filter(p => Array.isArray(p) && typeof p[0] === "string" && typeof p[1] === "string" && p[0].trim() && p[1].trim())
      .map(p => [p[0].trim().slice(0, 200), p[1].trim().slice(0, 200)]).slice(0, 50);
  }
  function cleanNorm(n) {
    if (!n || typeof n !== "object") return null;
    return {
      numL: NUM_STYLES.includes(n.numL) ? n.numL : "auto",
      numR: NUM_STYLES.includes(n.numR) ? n.numR : "auto",
      dateL: DATE_STYLES.includes(n.dateL) ? n.dateL : "auto",
      dateR: DATE_STYLES.includes(n.dateR) ? n.dateR : "auto",
    };
  }

  // Options from the pane / a link: known keys, right types, bounded values only (extra keys attached only when passed to keep legacy shape).
  function clean(o) {
    const tolRaw = cleanTolRaw(o?.tolRaw ?? o?.tol);
    const tol = Number(tolRaw);
    const base = {
      right: typeof o?.right === "string" ? o.right.slice(0, 300) : "", keys: names(o?.keys), cols: names(o?.cols), fill: names(o?.fill),
      trim: o?.trim !== false, ci: o?.ci === true, tol: Number.isFinite(tol) && tol >= 0 ? Math.min(tol, 1e12) : 0,
      show: SHOW.includes(o?.show) ? o.show : "all",
    };
    const colTol = cleanColTol(o?.colTol), colMap = cleanColMap(o?.colMap), norm = cleanNorm(o?.norm);
    if (o?.tolRaw !== undefined) base.tolRaw = tolRaw;
    if (Object.keys(colTol).length) base.colTol = colTol;
    if (colMap.length) base.colMap = colMap;
    if (norm) base.norm = norm;
    if (o?.markApprox === true) base.markApprox = true;
    return base;
  }
  const hasExt = o => !!(o.markApprox || o.norm || (o.colMap && o.colMap.length) || (o.colTol && Object.keys(o.colTol).length));

  // Column by name: exact, else ignoring case (orders.Order_ID vs payments.order_id).
  function idx(cols, name) {
    const i = cols.indexOf(name);
    if (i >= 0) return i;
    const low = String(name).toLowerCase();
    return cols.findIndex(c => String(c).toLowerCase() === low);
  }
  const norm = (v, o) => { let s = v == null ? "" : String(v); if (o.trim) s = s.trim(); return o.ci ? s.toLowerCase() : s; };
  function guessNumStyle(rows, ci) {
    let vn = 0, en = 0, both = 0, sample = "";
    for (const r of rows) {
      const v = String(r[ci] ?? "").trim();
      if (!v || PLAIN_INT.test(v)) continue;
      const a = VN_NUM.test(v), b = EN_NUM.test(v);
      if (a && b) { both++; if (!sample) sample = v; } else if (a) vn++; else if (b) en++;
    }
    return { style: vn > en ? "vn" : "en", ambiguous: both > 0 && (vn > 0) === (en > 0), sample, seen: vn + en > 0 };
  }
  function normNumStr(raw, style) {
    const t = String(raw ?? "").trim();
    if (!t || LEAD0.test(t)) return null;
    if (style === "vn" && VN_NUM.test(t)) return decParse(t.replace(/\./g, "").replace(",", "."));
    if (style === "en" && EN_NUM.test(t)) return decParse(t.replace(/,/g, ""));
    return decParse(t);
  }
  function normDateStr(raw, style) {
    const t = String(raw ?? "").trim();
    if (!t) return null;
    let y, mo, d, h = 0, mi = 0, s = 0, hasTime = false, m;
    if ((m = DATE_ISO.exec(t))) {
      y = +m[1]; mo = +m[2]; d = +m[3];
      if (m[4] !== undefined) { hasTime = true; h = +m[4]; mi = +m[5]; s = +(m[6] || 0); }
    } else if ((m = DATE_YMD.exec(t))) {
      y = +m[1]; mo = +m[2]; d = +m[3];
    } else if ((m = DATE_SEP.exec(t))) {
      const a = +m[1], b = +m[3];
      y = +m[4];
      if (style === "dmy") { d = a; mo = b; }
      else if (style === "mdy") { mo = a; d = b; }
      else if (style === "auto") {
        if (a <= 12 && b <= 12 && a !== b) return { ambiguous: true, sample: t };
        if (a > 12 && b <= 12) { d = a; mo = b; }
        else if (b > 12 && a <= 12) { mo = a; d = b; }
        else { d = a; mo = b; }
      } else return null;
      if (m[5] !== undefined) { hasTime = true; h = +m[5]; mi = +m[6]; s = +(m[7] || 0); }
    } else return null;
    const x = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
    if (x.getUTCFullYear() !== y || x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== d) return null;
    const p2 = n => String(n).padStart(2, "0");
    return { val: `${y}-${p2(mo)}-${p2(d)}` + (hasTime ? ` ${p2(h)}:${p2(mi)}:${p2(s)}` : "") };
  }
  function normCell(v, o, numStyle, dateStyle, warnFn) {
    const base = norm(v, o);
    if (!base) return base;
    if (dateStyle) {
      const dr = normDateStr(base, dateStyle);
      if (dr?.ambiguous) { warnFn?.("ambiguous-date", dr.sample); return base; }
      if (dr?.val) return dr.val;
    }
    if (numStyle && !LEAD0.test(base)) {
      const d = normNumStr(base, numStyle);
      if (d) return decStr(d);
    }
    return base;
  }

  // An empty key part never matches (SQL: NULL = NULL is not true).
  function keyOf(row, at, o, styles, warnFn) {
    let k = "";
    for (let j = 0; j < at.length; j++) {
      const raw = row[at[j]];
      const p = styles ? normCell(raw, o, styles[j].num, styles[j].date, warnFn) : norm(raw, o);
      if (p === "") return null;
      k += (j ? SEP : "") + p;
    }
    return k;
  }
  function rawKeyOf(row, at, o) {
    let k = "";
    for (let j = 0; j < at.length; j++) { const p = norm(row[at[j]], o); if (p === "") return null; k += (j ? SEP : "") + p; }
    return k;
  }
  function tolFor(colName, o) {
    const key = String(colName || "").toLowerCase();
    const raw = o.colTol && Object.hasOwn(o.colTol, key) ? o.colTol[key] : (o.tolRaw ?? String(o.tol || 0));
    const d = decParse(raw);
    return d && d.n >= 0n ? d : { n: 0n, s: 0 };
  }
  // Same text, two meanings: "1.234" is 1234 in a VN column and 1.234 in an EN one (05/06 likewise). A guessed, ambiguous style proves nothing.
  const readsDiffer = (a, b) => !!(a && b && ((a.num !== b.num && !a.unsure && !b.unsure) || (a.date !== b.date && a.date !== "auto" && b.date !== "auto")));
  function cmpCell(a, b, o, tolDec, stL, stR, warnFn) {
    const x = norm(a, o), y = norm(b, o);
    const eq = x === y;
    if (eq && !readsDiffer(stL, stR)) return "exact";
    if (x === "" || y === "") return "diff";
    if (stL || stR) {
      const dx = stL?.date ? normDateStr(x, stL.date) : null;
      const dy = stR?.date ? normDateStr(y, stR.date) : null;
      if (dx?.ambiguous) warnFn?.("ambiguous-date", dx.sample);
      if (dy?.ambiguous) warnFn?.("ambiguous-date", dy.sample);
      if (dx?.val && dy?.val) return dx.val !== dy.val ? "diff" : eq ? "exact" : "norm";
      if (!LEAD0.test(x) && !LEAD0.test(y)) {
        const na = normNumStr(x, stL?.num || "en"), nb = normNumStr(y, stR?.num || "en");
        if (na && nb) {
          if (decEq(na, nb)) return eq ? "exact" : "norm";
          if (tolDec.n > 0n && decWithin(na, nb, tolDec)) return "tol";
          return "diff";
        }
      }
      return eq ? "exact" : "diff";
    }
    // 00501 vs 501 are different codes (a leading zero is not a number), 42.10 vs 42.1 are the same exact decimal.
    if (LEAD0.test(x) || LEAD0.test(y)) return "diff";
    const na = decParse(x), nb = decParse(y);
    if (!na || !nb) return "diff";
    if (decEq(na, nb)) return "exact";
    return tolDec.n > 0n && decWithin(na, nb, tolDec) ? "tol" : "diff";
  }
  function same(a, b, o) {
    const tol = tolFor("", o);
    return cmpCell(a, b, o, tol, null, null, null) !== "diff";
  }

  function mapRightName(leftName, colMap) {
    if (!colMap || !colMap.length) return leftName;
    const low = String(leftName).toLowerCase();
    const hit = colMap.find(([l]) => l.toLowerCase() === low);
    return hit ? hit[1] : leftName;
  }
  function keyCols(L, R, o) {
    const kl = o.keys.map(k => idx(L.cols, k));
    const kr = o.keys.map(k => idx(R.cols, mapRightName(k, o.colMap)));
    const missing = o.keys.filter((k, i) => kl[i] < 0 || kr[i] < 0);
    if (!o.keys.length || missing.length) throw Object.assign(new Error(o.keys.length ? "missing key column: " + missing.join(", ") : "no key column"), { code: o.keys.length ? "missing" : "nokey", missing });
    return { kl, kr };
  }
  // Right column of the left column l: a repeated name pairs with the same repeat on the right.
  function rightOf(L, R, l, o) {
    const name = L.cols[l], want = mapRightName(name, o.colMap), low = String(want).toLowerCase();
    let nth = 0;
    for (let i = 0; i < l; i++) if (L.cols[i] === name) nth++;
    const at = test => R.cols.reduce((a, c, i) => { if (test(c)) a.push(i); return a; }, []), exact = at(c => c === want);
    return (exact.length ? exact : at(c => String(c).toLowerCase() === low))[nth] ?? -1;
  }
  // Columns compared: the picked ones, else every column in both tables (incl. colMap pairs) that is not a key.
  function cmpCols(L, R, o, kl, kr) {
    const out = [], seenL = new Set(kl);
    for (const [ln, rn] of (o.colMap || [])) {
      const l = idx(L.cols, ln), r = idx(R.cols, rn);
      if (l >= 0 && r >= 0 && !seenL.has(l)) { out.push({ name: ln === rn ? ln : `${ln}=${rn}`, key: ln, l, r }); seenL.add(l); }
    }
    const wanted = o.cols.length ? o.cols.flatMap(n => { const c = L.cols[idx(L.cols, n)]; return L.cols.flatMap((x, i) => x === c ? [i] : []); }) : L.cols.map((_, i) => i);
    for (const l of wanted) {
      if (seenL.has(l)) continue;
      const r = rightOf(L, R, l, o), name = L.cols[l];
      if (r >= 0 && !kr.includes(r)) { out.push({ name, key: name, l, r }); seenL.add(l); }
    }
    return out;
  }

  // → { kind: [0 same | 1 diff | 2 left | 3 right | 4 approx], li, ri (-1 = none), diff, approxCells, dupRow, stats, dups, cmp, warnings, skipped }.
  function compare(L, R, o) {
    const ext = hasExt(o);
    const { kl, kr } = keyCols(L, R, o), cmp = cmpCols(L, R, o, kl, kr);
    // Columns nobody compared; none when the user picked the columns.
    const left = (cols, used) => o.cols.length ? [] : cols.filter((_, i) => !used.has(i));
    const skipped = { L: left(L.cols, new Set([...kl, ...cmp.map(c => c.l)])), R: left(R.cols, new Set([...kr, ...cmp.map(c => c.r)])) };
    const warnings = [], warnSeen = new Set();
    const addWarn = (side, col, kind, sample) => {
      const k = `${side}|${col}|${kind}|${sample}`;
      if (warnSeen.has(k) || warnings.length >= 40) return;
      warnSeen.add(k); warnings.push({ side, col, kind, sample });
    };
    const styleFor = (tbl, colIdx, sideTag) => {
      if (!o.norm) return null;
      const ns = sideTag === "L" ? o.norm.numL : o.norm.numR;
      const ds = sideTag === "L" ? o.norm.dateL : o.norm.dateR;
      let num = ns, unsure = false;
      if (ns === "auto") {
        const g = guessNumStyle(tbl.rows, colIdx);
        num = g.style; unsure = g.ambiguous || !g.seen;
        if (g.ambiguous) addWarn(sideTag, tbl.cols[colIdx], "ambiguous-num", g.sample);
      }
      return { num, date: ds, unsure };
    };
    const kStyleL = o.norm ? kl.map(c => styleFor(L, c, "L")) : null;
    const kStyleR = o.norm ? kr.map(c => styleFor(R, c, "R")) : null;
    const cStyleL = o.norm ? cmp.map(c => styleFor(L, c.l, "L")) : null;
    const tols = cmp.map(c => tolFor(c.key || c.name, o));
    const cStyleR = o.norm ? cmp.map(c => styleFor(R, c.r, "R")) : null;

    const byKey = new Map(), countL = new Map(), keysL = new Array(L.rows.length);
    let nullL = 0, nullR = 0;
    R.rows.forEach((r, i) => {
      const k = keyOf(r, kr, o, kStyleR, (kd, sp) => addWarn("R", o.keys[0], kd, sp));
      if (k == null) { nullR++; return; }
      const a = byKey.get(k); if (a) a.push(i); else byKey.set(k, [i]);
    });
    L.rows.forEach((r, i) => {
      const k = keysL[i] = keyOf(r, kl, o, kStyleL, (kd, sp) => addWarn("L", o.keys[0], kd, sp));
      if (k == null) nullL++; else countL.set(k, (countL.get(k) || 0) + 1);
    });

    const kind = [], li = [], ri = [], dupRow = [], diff = {}, approxCells = {}, hitR = new Uint8Array(R.rows.length);
    const st = ext ? { same: 0, approx: 0, diff: 0, left: 0, right: 0 } : { same: 0, diff: 0, left: 0, right: 0 };
    let tolMatched = 0, normMatched = 0;
    const dupOf = k => k != null && ((countL.get(k) || 0) > 1 || (byKey.get(k)?.length || 0) > 1);
    const push = (t, l, r, k) => { kind.push(t); li.push(l); ri.push(r); dupRow.push(dupOf(k) ? 1 : 0); st[KIND[t]]++; };
    L.rows.forEach((row, i) => {
      const k = keysL[i], m = k == null ? null : byKey.get(k);
      if (!m) { push(2, i, -1, k); return; }
      for (const j of m) {
        hitR[j] = 1;
        const bad = [], approx = [];
        let rowTol = false, rowNorm = ext && rawKeyOf(row, kl, o) !== rawKeyOf(R.rows[j], kr, o);
        cmp.forEach((c, x) => {
          const status = cmpCell(row[c.l], R.rows[j][c.r], o, tols[x], cStyleL?.[x], cStyleR?.[x], (kd, sp) => addWarn("L/R", c.name, kd, sp));
          if (status === "diff") bad.push(x);
          else if (ext && (status === "tol" || status === "norm")) {
            approx.push(x);
            if (status === "tol") rowTol = true; else rowNorm = true;
          }
        });
        if (bad.length) diff[kind.length] = bad;
        if (approx.length) approxCells[kind.length] = approx;
        if (bad.length) push(1, i, j, k);
        else if (ext && (rowTol || rowNorm)) { if (rowTol) tolMatched++; else normMatched++; push(4, i, j, k); }
        else push(0, i, j, k);
      }
    });
    R.rows.forEach((row, j) => { if (!hitR[j]) push(3, -1, j, keyOf(row, kr, o, kStyleR, null)); });
    const dups = [], show = k => k.split(SEP).join(" | ");
    for (const [k, n] of countL) if (n > 1) dups.push({ side: "L", key: show(k), n });
    for (const [k, a] of byKey) if (a.length > 1) dups.push({ side: "R", key: show(k), n: a.length });
    const stats = ext
      ? { ...st, pairs: st.same + st.approx + st.diff, tolMatched, normMatched, rowsL: L.rows.length, rowsR: R.rows.length, nullL, nullR, dupL: dups.filter(d => d.side === "L").length, dupR: dups.filter(d => d.side === "R").length }
      : { ...st, pairs: st.same + st.diff, rowsL: L.rows.length, rowsR: R.rows.length, nullL, nullR, dupL: dups.filter(d => d.side === "L").length, dupR: dups.filter(d => d.side === "R").length };
    return { kind, li, ri, diff, approxCells, dupRow, stats, dups: dups.slice(0, 500), cmp: cmp.map(c => c.name), cmpAt: cmp, kl, kr, warnings, skipped };
  }

  // Result rows of one filter (indexes into the result).
  function order(res, show) {
    if (show === "all") return res.kind.map((x, i) => i);
    const out = [], t = KIND.indexOf(show);
    for (let i = 0; i < res.kind.length; i++) if (show === "dup" ? res.dupRow[i] : res.kind[i] === t) out.push(i);
    return out;
  }
  // One result row for the grid / CSV: kind, key values, then [left, right] per compared column.
  function rowAt(L, R, res, i) {
    const l = res.li[i] >= 0 ? L.rows[res.li[i]] : null, r = res.ri[i] >= 0 ? R.rows[res.ri[i]] : null;
    const key = l ? res.kl.map(c => l[c]) : res.kr.map(c => r[c]);
    const row = { kind: KIND[res.kind[i]], key, vals: res.cmpAt.map(c => [l ? l[c.l] : null, r ? r[c.r] : null]), diff: res.diff[i] || [], dup: !!res.dupRow[i], line: [l ? res.li[i] + 2 : 0, r ? res.ri[i] + 2 : 0] };
    if (res.approxCells && res.approxCells[i]) row.approx = res.approxCells[i];
    return row;
  }
  const STATUS = { same: "same", approx: "approx", diff: "diff", left: "left_only", right: "right_only" };
  function csvTable(L, R, res, o, ids) {
    const cols = ["_status", ...o.keys, ...res.cmp.flatMap(n => [n + " (L)", n + " (R)"])];
    return { cols, rows: ids.map(i => { const x = rowAt(L, R, res, i); return [STATUS[x.kind], ...x.key, ...x.vals.flat()]; }) };
  }

  // Match & Fill: every left row gets the fill columns of the FIRST right row with its key; a column the left table has is only filled where empty.
  function fill(L, R, o) {
    const { kl, kr } = keyCols(L, R, o), first = new Map();
    let dupR = 0, filled = 0;
    R.rows.forEach((r, i) => { const k = keyOf(r, kr, o); if (k == null) return; if (first.has(k)) dupR++; else first.set(k, i); });
    const isKey = n => o.keys.some(k => String(k).toLowerCase() === String(n).toLowerCase());
    const want = o.fill.length ? o.fill : R.cols.filter(n => idx(L.cols, n) < 0);
    const fc = want.filter(n => !isKey(n)).map(n => ({ n, r: idx(R.cols, n), l: idx(L.cols, n) })).filter(f => f.r >= 0);
    const cols = [...L.cols, ...fc.filter(f => f.l < 0).map(f => R.cols[f.r])], unmatched = [];
    const rows = L.rows.map((row, i) => {
      const k = keyOf(row, kl, o), hit = k == null ? undefined : first.get(k), out = row.slice();
      if (hit === undefined) unmatched.push({ line: i + 2, key: kl.map(c => row[c]).join(" | ") });
      for (const f of fc) {
        const v = hit === undefined ? null : R.rows[hit][f.r];
        if (f.l < 0) { out.push(v); if (v != null && v !== "") filled++; } else if ((out[f.l] ?? "") === "" && v != null && v !== "") { out[f.l] = v; filled++; }
      }
      return out;
    });
    return { cols, rows, filled, unmatched, dupR, added: fc.filter(f => f.l < 0).map(f => R.cols[f.r]), into: fc.filter(f => f.l >= 0).map(f => f.n) };
  }

  // Default key: the first column both tables have, preferring an id-like name.
  function guessKeys(L, R) {
    const both = L.cols.filter(c => idx(R.cols, c) >= 0);
    return [both.find(c => /(^|_)(id|key|code|no)$|id$/i.test(c)) || both[0]].filter(Boolean);
  }

  return { clean, idx, keyOf, same, compare, order, rowAt, csvTable, fill, guessKeys, SHOW, KIND };
}
const TableCmp = tableCompareFactory();

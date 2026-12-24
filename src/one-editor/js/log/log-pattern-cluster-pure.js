// Log pattern clustering, pure (node test; also runs inside the pattern worker as "(" + logPatternPureFactory + ")()", next to LogMerge): log text → entries, variable parts masked, Drain-style grouping (level + token count + first token, then similarity), two logs compared by share of entries.
function logPatternPureFactory() {
  // Private-use mark for a masked value: "<*>" itself may occur in a log.
  const H = String.fromCharCode(0xE000), WILD = "<*>", MAX_TEXT = 2000, MAX_TOKENS = 200, MAX_KEEP = 5000, HARD = 20000, HARD_LEVEL = 5000, MAX_LEAF = 400, BARS = 24, DISTINCT = 10000;
  const TIME = String.raw`\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d(?:[.,]\d{1,9})?)?(?:Z|[+-]\d\d:?\d\d)?)?|\d\d\/\d\d\/\d{4}(?:[T ]\d\d:\d\d:\d\d(?:[.,]\d{1,9})?)?|\d\d:\d\d:\d\d(?:[.,]\d{1,9})?`;
  const EMAIL = String.raw`(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}|`;
  // Every repeat is bounded or cannot overlap its neighbour: linear on hostile lines. A quoted JSON key ("k":) is matched but kept.
  const REST = String.raw`"(?:[^"\\]|\\.){0,500}"(\s?:)?|(?<!\w)'[^']{0,300}'(?!\w)|\b[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}\b|` + TIME
    + String.raw`|\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?(?![\d.])|0x[0-9a-fA-F]+|\b(?=[a-fA-F]{0,64}\d)[0-9a-fA-F]{8,64}\b|(?:(?<=[\s=:(\[,])-)?\d+(?:[.,]\d+)*`;
  const PLAIN = new RegExp(REST, "g"), WITH_EMAIL = new RegExp(EMAIL + REST, "g");
  const STAMP = new RegExp(String.raw`^\s*[\[(]?(?:` + TIME + String.raw`|\d{13}(?!\d))[\])]?\s*`);

  // Line without its leading time; a JSON log line → "LEVEL message".
  function core(line) {
    if (line[0] === "{") try {
      const o = JSON.parse(line), msg = [o.msg, o.message, o.Message, o["@m"], o["@mt"], o.event].find(x => typeof x === "string" && x);
      if (msg) { const l = [o.level, o.Level, o["@l"], o.severity, o.lvl].find(x => typeof x === "string"); return ((l ? l.toUpperCase() + " " : "") + msg).slice(0, MAX_TEXT); }
    } catch { /* not JSON: a plain line */ }
    return line.slice(0, MAX_TEXT).replace(STAMP, "");
  }

  // → { tok: masked tokens, vals: the masked values in order }.
  function mask(text) {
    const vals = [], t = (text.includes(H) ? text.split(H).join("?") : text).replace(text.includes("@") ? WITH_EMAIL : PLAIN, (m, key) => { if (key) return m.replace(/\s/g, "_"); vals.push(m); return H; });
    const tok = t.split(/\s+/).filter(Boolean);
    return { tok: tok.length > MAX_TOKENS ? tok.slice(0, MAX_TOKENS) : tok, vals };
  }
  // A template token: masked text, or { pre } = a word that varies after a shared "key=" / "/path/" (pre may be "").
  const show = tok => tok.map(x => typeof x === "object" ? x.pre + WILD : x.split(H).join(WILD)).join(" ");
  function shared(a, b) {
    let i = 0, cut = 0;
    for (; i < a.length && a[i] === b[i] && a[i] !== H; i++) if (a[i] === "=" || a[i] === "/" || a[i] === ":") cut = i + 1;
    return { pre: a.slice(0, cut) };
  }

  // Level field of a JSON log line ("error", pino's 50); -1 = not such a line.
  function jsonLevel(P, line) {
    const m = line[0] === "{" && /"(?:level|Level|@l|severity|lvl)"\s{0,3}:\s{0,3}(?:"(\w{1,20})"|(\d{2}))/.exec(line.slice(0, MAX_TEXT));
    return !m ? -1 : m[1] ? P.level(m[1].toUpperCase()) : +m[2] >= 50 ? 2 : +m[2] >= 40 ? 1 : 0;
  }

  // Entries of one source (P = LogMerge): a stamped line + the untimed lines under it; without times, each line that is not indented / "Caused by".
  function entries(P, text) {
    const s = P.parseSource(text), n = s.lines.length, start = [], lvl = [];
    let filled = 0;
    for (const l of s.lines) if (l.trim()) filled++;
    const timed = s.hits > 0 && s.hits >= filled * 0.02;
    if (timed) { for (let i = 0; i < n; i++) if (s.head[i]) { start.push(i); lvl.push(s.lvl[i]); } }
    else {
      const first = s.lines.find(l => l.trim()) || "", nest = !/^\s/.test(first);
      for (let i = 0; i < n; i++) { const l = s.lines[i]; if (!l.trim() || start.length && nest && /^(?:\s|Caused by:|\.\.\. \d)/.test(l)) continue; start.push(i); lvl.push(P.level(l)); }
    }
    start.forEach((i, e) => { const l = jsonLevel(P, s.lines[i]); if (l >= 0) lvl[e] = l; });
    return { lines: s.lines, ts: s.ts, timed, dateless: s.dateless, fmt: s.fmt, start, lvl, filled };
  }

  function grouper(th) {
    const list = [], leaves = new Map(), exact = new Map();
    // Similarity = equal tokens / tokens, ≥ th, with at least one shared literal.
    function find(leaf, tok) {
      const n = tok.length, miss = Math.floor(n * (1 - th) + 1e-9);
      let best = -1, top = -1;
      for (const id of leaf) {
        const c = list[id].tok;
        let bad = 0, lit = 0, same = 0;
        for (let i = 0; i < n; i++) { const x = tok[i]; const y = c[i]; if (y === x || y.pre && x.startsWith(y.pre)) { same++; if (x !== H) lit++; } else if (++bad > miss) break; }
        if (bad <= miss && lit && same > top) { top = same; best = id; }
      }
      return best;
    }
    function add(text, lvl) {
      const { tok } = mask(text), key = lvl + tok.join(" ");
      let id = exact.get(key);
      if (id !== undefined) return id;
      if (!tok.length) tok.push("∅");
      const lk = lvl + "|" + tok.length + "|" + (tok[0].includes(H) ? "*" : tok[0]);
      let leaf = leaves.get(lk);
      if (!leaf) leaves.set(lk, leaf = []);
      id = find(leaf, tok);
      if (id >= 0) { const c = list[id].tok; for (let i = 0; i < c.length; i++) if (c[i] !== tok[i]) c[i] = shared(c[i].pre ?? c[i], tok[i]); }
      else if (list.length >= HARD + (lvl ? HARD_LEVEL : 0)) return -1;
      else { id = list.length; list.push({ tok, lvl }); if (leaf.length < MAX_LEAF) leaf.push(id); else leaf[id % MAX_LEAF] = id; }
      exact.set(key, id);
      return id;
    }
    return { list, add };
  }

  // Share of entries in B against A → { kind, ratio }; Up / Down need ×1.5 and a gap that chance does not explain (z ≥ 2.5).
  function change(a, b, nA, nB) {
    if (!a) return { kind: "new", ratio: null };
    if (!b) return { kind: "gone", ratio: 0 };
    const ratio = b / nB / (a / nA), p = (a + b) / (nA + nB), z = (b / nB - a / nA) / Math.sqrt(Math.max(p * (1 - p), 1e-12) * (1 / nA + 1 / nB));
    return { kind: ratio >= 1.5 && z >= 2.5 ? "up" : ratio <= 1 / 1.5 && z <= -2.5 ? "down" : "same", ratio };
  }

  // texts: [current log] or [current, baseline] → state for rows() / values() + list of patterns, most frequent first; the smallest over MAX_KEEP go to id -1.
  function analyse(P, texts, o = {}, progress) {
    const srcs = texts.map(t => entries(P, t)), g = grouper(o.th || 0.5), keep = o.keep || MAX_KEEP, total = srcs.reduce((a, s) => a + s.start.length, 0);
    let done = 0;
    const cl = srcs.map(s => {
      const out = new Int32Array(s.start.length);
      for (let e = 0; e < out.length; e++) { out[e] = g.add(core(s.lines[s.start[e]]), s.lvl[e]); if (++done % 20000 === 0) progress?.(done / total); }
      return out;
    });
    // Patterns that grew into the same template are one pattern.
    const byText = new Map(), to = new Int32Array(g.list.length), rows = [];
    g.list.forEach((c, i) => {
      const tpl = show(c.tok), k = c.lvl + tpl;
      let r = byText.get(k);
      if (!r) { byText.set(k, r = { id: rows.length, tok: c.tok, tpl, lvl: c.lvl, n: srcs.map(() => 0) }); rows.push(r); }
      to[i] = r.id;
    });
    const all = r => r.n.reduce((a, b) => a + b, 0), refused = cl.reduce((a, ids) => a + ids.reduce((n, id) => n + (id < 0), 0), 0);
    cl.forEach((ids, k) => { for (let e = 0; e < ids.length; e++) { if (ids[e] >= 0) { ids[e] = to[ids[e]]; rows[ids[e]].n[k]++; } } });
    // Rare ERROR / WARN patterns outlive rare INFO ones.
    const rank = r => all(r) * (r.lvl ? 1000 : 1), sorted = [...rows].sort((a, b) => rank(b) - rank(a)), cut = new Set(sorted.slice(keep).map(r => r.id));
    const other = { id: -1, tok: null, tpl: "", lvl: 0, n: srcs.map(() => 0), merged: cut.size };
    const list = [...sorted.slice(0, keep)], at = new Map([...list, other].map(r => [r.id, Object.assign(r, { line: srcs.map(() => 0), first: srcs.map(() => NaN), last: srcs.map(() => NaN), bars: srcs.map(() => new Array(BARS).fill(0)) })]));
    srcs.forEach((s, k) => {
      const m = s.start.length;
      let lo = Infinity, hi = -Infinity;
      if (s.timed) for (const i of s.start) { const t = s.ts[i]; if (t < lo) lo = t; if (t > hi) hi = t; }
      s.byTime = hi > lo;
      for (let e = 0; e < m; e++) {
        if (cut.has(cl[k][e])) cl[k][e] = -1;
        const id = cl[k][e], r = at.get(id), t = s.ts[s.start[e]];
        if (id < 0) other.n[k]++;
        if (!r.line[k]) r.line[k] = s.start[e] + 1;
        if (s.timed && !isNaN(t)) { if (!(r.first[k] <= t)) r.first[k] = t; if (!(r.last[k] >= t)) r.last[k] = t; }
        r.bars[k][Math.min(BARS - 1, Math.floor((s.byTime ? (t - lo) / (hi - lo) : e / m) * BARS))]++;
      }
    });
    if (all(other)) list.push(other);
    const [nB, nA] = srcs.map(s => s.start.length);
    list.sort((a, b) => (a.id < 0) - (b.id < 0) || all(b) - all(a));
    for (const r of list) if (srcs.length > 1 && r.id >= 0) Object.assign(r, change(r.n[1], r.n[0], nA, nB));
    return { srcs, cl, list, at, total, refused, other: at.get(-1).merged || 0 };
  }

  // Entries of a pattern in source k → { total, rows: [{ line, more (lines under it), lvl, text }] }.
  function rowsOf(st, id, k, from, n) {
    const s = st.srcs[k], ids = st.cl[k], rows = [];
    let seen = 0;
    for (let e = 0; e < ids.length; e++) {
      if (ids[e] !== id) continue;
      if (seen >= from && rows.length < n) { const i = s.start[e], end = e + 1 < s.start.length ? s.start[e + 1] : s.lines.length; rows.push({ line: i + 1, more: end - i - 1, lvl: s.lvl[e], text: s.lines[i].slice(0, MAX_TEXT) }); }
      seen++;
    }
    return { total: seen, rows };
  }

  // Values behind each <*> of a pattern, in order → [{ distinct, capped, top: [[value, n] …] }].
  function valuesOf(st, id, top = 5) {
    const tpl = st.at.get(id)?.tok, slots = [];
    if (!tpl) return slots;
    const count = (j, x) => { const s = slots[j] ??= { map: new Map(), capped: false }; if (s.map.has(x)) s.map.set(x, s.map.get(x) + 1); else if (s.map.size < DISTINCT) s.map.set(x, 1); else s.capped = true; };
    st.srcs.forEach((s, k) => {
      for (let e = 0; e < s.start.length; e++) {
        if (st.cl[k][e] !== id) continue;
        const { tok, vals } = mask(core(s.lines[s.start[e]]));
        let v = 0, slot = 0;
        for (let i = 0; i < tpl.length; i++) {
          const parts = (tok[i] ?? "").split(H), mine = vals.slice(v, v += parts.length - 1);
          if (typeof tpl[i] === "object") count(slot++, parts.map((x, j) => x + (mine[j] ?? "")).join("").slice(tpl[i].pre.length));
          else for (const x of mine) count(slot++, x);
        }
      }
    });
    return slots.map(s => ({ distinct: s.map.size, capped: s.capped, top: [...s.map].sort((a, b) => b[1] - a[1]).slice(0, top).map(([x, n]) => [x.slice(0, 200), n]) }));
  }

  return { core, mask, show, jsonLevel, entries, change, analyse, rowsOf, valuesOf, WILD, BARS, MAX_KEEP };
}
const LogPattern = logPatternPureFactory();

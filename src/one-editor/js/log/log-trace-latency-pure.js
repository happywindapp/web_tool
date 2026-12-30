// Trace analysis, pure (node test; also runs in its Worker next to LogMerge + LogPattern): every event of ≤ 8 logs → ids by field name → calls per service and request id (retry, timeout by its own sign, no response, repeated, unclear) → latency percentiles from clear pairs only.
function logTraceFactory(P, LP) {
  const DEF = { trace: "traceId, trace_id, correlationId, correlation_id", request: "requestId, request_id, reqId, spanId", order: "orderId, order_id, ClOrdID", service: "service, svc, app",
    start: "\\b(?:start(?:ed|ing)?|begin|received|incoming|sending)\\b|-->", end: "\\b(?:end(?:ed)?|finished|completed|done|responded|response)\\b|<--", timeout: "\\btimed out\\b|\\btimeout\\b(?!\\s*[=:]\\s*\\d)|deadline exceeded", retry: "\\bretr(?:y|ying|ied)\\b(?!\\s*[=:]\\s*0)|\\battempt[ =:#]*[2-9]" };
  const SQL = /\bsp_executesql\b|Executed DbCommand|\bSELECT\s[\s\S]{0,2000}?\sFROM\s|\bINSERT\s+INTO\s|\bUPDATE\s[\s\S]{0,500}?\sSET\s|\bDELETE\s+FROM\s/i;
  const S = 1, E = 2, T = 4, R = 8, F = { err: 1, noresp: 2, timeout: 4, retry: 8, unclear: 16 }, STATUS = ["ok", "noresp", "timeout", "negative", "dup", "orphan", "unclear", "notime"], NONE = /^(?:null|none|undefined|nil|n\/a|-+|0+)$/i;

  // "traceId, trace_id" → regex: name = value / "name": "value".
  function field(names) {
    const l = String(names || "").split(/[,\s]+/).filter(Boolean).slice(0, 20).map(s => s.slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return l.length ? new RegExp("(?:^|[^\\w.-])(?:" + l.join("|") + ")[\"']?\\s{0,3}[=:]\\s{0,3}[\"']?([\\w.:/@+-]{1,128})", "i") : null;
  }
  const pick = (re, head, all) => { if (!re) return ""; const m = re.exec(head) || (all !== head ? re.exec(all) : null), v = m ? m[1].replace(/[.:,]+$/, "") : ""; return NONE.test(v) ? "" : v; };
  const regex = s => s ? new RegExp(s, "i") : null;

  // Nearest rank, 1-based: the ceil(p × n)-th of the sorted values; p in percent keeps the product exact.
  const rank = (sorted, p) => sorted.length ? sorted[Math.max(1, Math.ceil(p * sorted.length / 100)) - 1] : null;
  const round = x => Math.round(x * 1000) / 1000;

  // sources: [{ text, fmt, off, name }] → the state every view below reads.
  function analyse(sources, cfg, progress) {
    const { srcs, m, day0 } = P.open(sources), n = m.gSrc.length, re = { t: field(cfg.trace), r: field(cfg.request), o: field(cfg.order), s: field(cfg.service) }, rx = { S: regex(cfg.start), E: regex(cfg.end), T: regex(cfg.timeout), R: regex(cfg.retry) };
    const st = { srcs, m, day0, kind: new Uint8Array(n), lvl: new Uint8Array(n), sql: new Uint8Array(n), svc: new Uint32Array(n), req: new Int32Array(n), tr: new Int32Array(n).fill(-1), names: [], svcs: [], reqs: [], ids: [], traces: [], calls: [] };
    const intern = (list, map, v) => { let i = map.get(v); if (i === undefined) { map.set(v, i = list.length); list.push(v); } return i; }, svcAt = new Map(), reqAt = new Map(), own = new Array(n), ord = new Array(n), ofReq = new Map(), step = Math.max(5000, Math.floor(n / 50));
    for (let g = 0; g < n; g++) {
      if (g % step === 0) progress?.(g / n * 0.8);
      const src = srcs[m.gSrc[g]], head = src.lines[m.gStart[g]].slice(0, 8000), all = m.gEnd[g] - m.gStart[g] > 1 ? src.lines.slice(m.gStart[g], Math.min(m.gEnd[g], m.gStart[g] + 40)).join("\n").slice(0, 8000) : head;
      const t = own[g] = pick(re.t, head, all), r = pick(re.r, head, all);
      ord[g] = pick(re.o, head, all);
      st.svc[g] = intern(st.svcs, svcAt, pick(re.s, head, head) || sources[m.gSrc[g]].name);
      st.req[g] = r ? intern(st.reqs, reqAt, r) : -1;
      if (t && r) { const was = ofReq.get(r); ofReq.set(r, was === undefined || was === t ? t : null); }
      st.kind[g] = (rx.T?.test(head) ? T : rx.E?.test(head) ? E : rx.S?.test(head) ? S : 0) | (rx.R?.test(head) ? R : 0);
      const jl = LP.jsonLevel(P, head);
      st.lvl[g] = jl >= 0 ? jl : m.gLvl[g];
      st.sql[g] = SQL.test(all) ? 1 : 0;
    }
    // Trace id, else the trace its request id is always seen with, else the request, else the order.
    const at = new Map();
    for (let g = 0; g < n; g++) {
      const r = st.req[g] >= 0 ? st.reqs[st.req[g]] : "", t = own[g] || (r && ofReq.get(r)) || "", k = t ? "trace" : r ? "request" : ord[g] ? "order" : "";
      if (!k) continue;
      const id = t || r || ord[g], key = k + ":" + id;
      let i = at.get(key);
      if (i === undefined) { at.set(key, i = st.traces.length); st.traces.push({ i, id, kind: k, ev: [], calls: [], flags: 0, err: 0 }); }
      st.tr[g] = i;
      st.traces[i].ev.push(g);
    }
    st.traces.forEach((x, i) => { if (i % 5000 === 0) progress?.(0.8 + i / st.traces.length * 0.2); build(st, x); });
    st.order = ord;
    st.stats = stats(st);
    return st;
  }

  function build(st, x) {
    const { m } = st, groups = new Map();
    let lo = Infinity, hi = -Infinity;
    for (const g of x.ev) {
      const t = m.gTs[g], k = st.svc[g] + "|" + st.req[g];
      if (isFinite(t)) { lo = Math.min(lo, t); hi = Math.max(hi, t); }
      if (st.lvl[g] === 2) x.err++;
      const l = groups.get(k);
      if (l) l.push(g); else groups.set(k, [g]);
    }
    x.t0 = isFinite(lo) ? lo : null; x.t1 = isFinite(hi) ? hi : null;
    for (const l of groups.values()) for (const c of pair(st, l)) { c.i = st.calls.length; c.tr = x.i; st.calls.push(c); x.calls.push(c.i); }
    x.svcs = new Set(x.ev.map(g => st.svc[g])).size;
    x.calls.sort((a, b) => (st.calls[a].t0 ?? 0) - (st.calls[b].t0 ?? 0) || a - b);
    if (x.err) x.flags |= F.err;
    for (const i of x.calls) { const c = st.calls[i]; x.flags |= c.st === "ok" ? 0 : F[c.st] || F.unclear; if (c.att > 1) x.flags |= F.retry; }
  }

  // Events of one service + request id in a trace → calls. One file: its line order is the true order; several files: by time.
  function pair(st, list) {
    const { m } = st, one = list.every(g => m.gSrc[g] === m.gSrc[list[0]]), l = one ? list.slice().sort((a, b) => m.gStart[a] - m.gStart[b]) : list, named = st.req[list[0]] >= 0, out = [], ts = g => isFinite(m.gTs[g]) ? m.gTs[g] : null;
    let open = [], amb = false, retry = false, att = 0;
    const text = g => st.srcs[m.gSrc[g]].lines[m.gStart[g]];
    const put = (c, status, g) => {
      const t0 = c ? ts(c.g) : ts(g), t1 = g === undefined ? null : ts(g), a = c ? c.g : -1, b = g === undefined ? -1 : g;
      out.push({ svc: st.svc[list[0]], req: st.req[list[0]], att: c ? c.att : Math.max(1, att), st: status === "ok" && (t0 === null || t1 === null) ? "notime" : status === "ok" && t1 < t0 ? "negative" : status, t0, t1, a, b, d: status === "ok" && t0 !== null && t1 !== null ? round(t1 - t0) : null });
    };
    for (const g of l) {
      const k = st.kind[g];
      if (k & R) retry = true;
      if (k & T) { if (open.length) { put(open.shift(), amb ? "unclear" : "timeout", g); } else put(null, "orphan", g); }
      else if (k & E) { if (open.length) put(open.shift(), amb ? "unclear" : "ok", g); else put(null, out.some(c => c.b >= 0 && c.a >= 0) ? "dup" : "orphan", g); }
      else if (k & S) {
        if (open.some(c => m.gTs[c.g] === m.gTs[g] && text(c.g) === text(g))) { put(null, "dup", g); continue; }
        if (open.length) { if (retry) { open.forEach(c => put(c, amb ? "unclear" : "noresp")); open = []; amb = false; } else amb = true; }
        att = retry || (named && /^(?:timeout|noresp)$/.test(out.findLast(c => c.a >= 0)?.st)) ? att + 1 : 1;
        retry = false;
        open.push({ g, att });
      }
      if (!open.length) amb = false;
    }
    open.forEach(c => put(c, amb ? "unclear" : "noresp"));
    // Two files, one request, the answer stamped before the question: a clock is off.
    if (!one && named && out.length === 2) {
      const a = out.find(c => c.st === "noresp"), b = out.find(c => c.st === "orphan" && st.kind[c.b] & E);
      if (a && b && a.t0 !== null && b.t1 !== null && b.t1 <= a.t0 && m.gSrc[a.a] !== m.gSrc[b.b]) return [{ ...a, st: b.t1 < a.t0 ? "negative" : "ok", t1: b.t1, b: b.b, d: round(b.t1 - a.t0) }];
    }
    return out;
  }

  function stats(st) {
    const by = new Map(), blank = svc => ({ svc, v: [], out: Object.fromEntries(STATUS.slice(1).map(s => [s, 0])), retry: 0 }), all = blank(-1);
    let skew = 0;
    for (const c of st.calls) {
      let b = by.get(c.svc);
      if (!b) by.set(c.svc, b = blank(c.svc));
      for (const x of [b, all]) { if (c.st === "ok") x.v.push(c.d); else x.out[c.st]++; if (c.att > 1) x.retry++; }
      if (c.st === "negative") skew = Math.min(skew, c.d);
    }
    const row = b => { const v = Float64Array.from(b.v).sort(); return { service: b.svc < 0 ? "" : st.svcs[b.svc], n: v.length, p50: rank(v, 50), p95: rank(v, 95), p99: rank(v, 99), min: v.length ? v[0] : null, max: v.length ? v[v.length - 1] : null, out: b.out, excluded: Object.values(b.out).reduce((a, x) => a + x, 0), retry: b.retry }; };
    const rows = [...by.values()].map(row).sort((a, b) => (b.p95 ?? -1) - (a.p95 ?? -1));
    return { all: row(all), rows, skew };
  }

  function summary(st) {
    const f = { all: st.traces.length }, n = st.kind.length;
    for (const k of Object.keys(F)) f[k] = st.traces.filter(x => x.flags & F[k]).length;
    f.slow = slow(st).length;
    let keyed = 0, errors = 0, looseErr = 0, looseSql = 0, sql = 0;
    for (let g = 0; g < n; g++) { const on = st.tr[g] >= 0; if (on) keyed++; if (st.lvl[g] === 2) { errors++; if (!on) looseErr++; } if (st.sql[g]) { sql++; if (!on) looseSql++; } }
    return { events: n, keyed, errors, looseErr, sql, looseSql, flags: f, stats: st.stats, day0: st.day0, sources: st.srcs.map(s => ({ fmt: s.fmt, hits: s.hits, lines: s.lines.length, dateless: s.dateless, rolls: s.rolls })) };
  }
  const slow = st => { const p = st.stats.all.p95, hit = new Set(); if (p !== null) for (const c of st.calls) if (c.st === "ok" && c.d >= p) hit.add(c.tr); return [...hit].map(i => st.traces[i]); };

  const rowOf = (st, x) => ({ i: x.i, id: x.id, kind: x.kind, t0: x.t0, d: x.t0 === null ? null : round(x.t1 - x.t0), events: x.ev.length, err: x.err, svcs: x.svcs, calls: x.calls.length, flags: x.flags });
  // d: { filter: all | err | noresp | timeout | retry | unclear | slow, q, sort: problem | time | long, from, n }
  function traces(st, d) {
    const q = String(d.q || "").toLowerCase(), bad = x => (x.flags & F.err ? 4 : 0) + (x.flags & (F.timeout | F.noresp) ? 2 : 0) + (x.flags & (F.retry | F.unclear) ? 1 : 0);
    let l = d.filter === "slow" ? slow(st) : F[d.filter] ? st.traces.filter(x => x.flags & F[d.filter]) : st.traces.slice();
    if (q) l = l.filter(x => x.id.toLowerCase().includes(q) || x.ev.some(g => st.req[g] >= 0 && st.reqs[st.req[g]].toLowerCase().includes(q) || st.order[g].toLowerCase().includes(q)));
    l.sort(d.sort === "time" ? (a, b) => (a.t0 ?? 0) - (b.t0 ?? 0) || a.i - b.i : d.sort === "long" ? (a, b) => (b.t1 - b.t0 || 0) - (a.t1 - a.t0 || 0) || a.i - b.i : (a, b) => bad(b) - bad(a) || b.err - a.err || a.i - b.i);
    return { total: l.length, rows: l.slice(d.from || 0, (d.from || 0) + d.n).map(x => rowOf(st, x)) };
  }

  function event(st, g, max = 500) {
    const { m } = st, s = m.gSrc[g], t = st.srcs[s].lines[m.gStart[g]];
    return { g, s, line: m.gStart[g] + 1, more: m.gEnd[g] - m.gStart[g] - 1, ts: isFinite(m.gTs[g]) ? m.gTs[g] : null, svc: st.svcs[st.svc[g]], req: st.req[g] >= 0 ? st.reqs[st.req[g]] : "", tr: st.tr[g], kind: st.kind[g], lvl: st.lvl[g], sql: !!st.sql[g], text: t.length > max ? t.slice(0, max) + "…" : t };
  }
  function errors(st, d) {
    const out = [];
    let total = 0;
    for (let g = 0; g < st.lvl.length; g++) if (st.lvl[g] === 2) { if (total >= (d.from || 0) && out.length < d.n) { const e = event(st, g, 300); out.push({ ...e, trace: e.tr >= 0 ? st.traces[e.tr].id : "" }); } total++; }
    return { total, rows: out };
  }
  const callOf = (st, c) => ({ svc: st.svcs[c.svc], req: c.req >= 0 ? st.reqs[c.req] : "", att: c.att, st: c.st, t0: c.t0, t1: c.t1, d: c.d, a: c.a >= 0 ? { s: st.m.gSrc[c.a], line: st.m.gStart[c.a] + 1 } : null, b: c.b >= 0 ? { s: st.m.gSrc[c.b], line: st.m.gStart[c.b] + 1 } : null });
  function trace(st, i, maxCalls = 300, maxEvents = 1000) {
    const x = st.traces[i];
    let late = 0;
    return x && { ...rowOf(st, x), t1: x.t1, callN: x.calls.length, calls: x.calls.slice(0, maxCalls).map(c => callOf(st, st.calls[c])), evs: x.ev.filter((g, k) => k < maxEvents || (st.lvl[g] === 2 && late++ < 200)).map(g => event(st, g)) };
  }
  // Source lines of an event, with the PostgreSQL DETAIL line that belongs to it.
  function sqlText(st, g) {
    const { m } = st, src = st.srcs[m.gSrc[g]], out = src.lines.slice(m.gStart[g], m.gEnd[g]);
    for (let i = m.gEnd[g]; i < Math.min(src.lines.length, m.gEnd[g] + 3); i++) if (/\bDETAIL:/.test(src.lines[i])) { out.push(src.lines[i]); break; }
    return out.join("\n") + "\n";
  }

  // Values out of an SQL line: parameters, string and number literals, the key PostgreSQL quotes.
  function noValues(t, sql) {
    t = t.replace(/(@\w+|\$\d+)(\s*=\s*)(?:N?'(?:[^']|'')*(?:'|$)|[^\s,;)\]]+)/g, "$1$2?");
    return sql ? t.replace(/N?'(?:[^']|'')*(?:'|$)/g, "?").replace(/([=<>(,]\s*)-?\d[\d.]*/g, "$1?") : t.replace(/(\)=\()[^)]*(\)|$)/g, "$1?$2");
  }
  // Report data: every id gets an alias, the same id the same alias; log text only when asked for (d.raw), with its ids replaced. d.bare = as it is in the log.
  function report(st, d) {
    const map = new Map(), n = {}, alias = (kind, v) => { if (d.bare) return v; const k = kind + ":" + v; let a = map.get(k); if (!a) { n[kind] = (n[kind] || 0) + 1; map.set(k, a = kind + "_" + String(n[kind]).padStart(3, "0")); } return a; };
    const list = traces(st, { filter: "all", sort: "problem", n: d.top || 20 }).rows.map(r => {
      const x = trace(st, r.i, 60), id = alias(x.kind.toUpperCase(), x.id);
      const hide = (t, e) => { for (const [k, v] of [[x.kind.toUpperCase(), x.id], ["REQUEST", e.req], ["ORDER", st.order[e.g]]]) if (v) t = t.split(v).join(alias(k, v)); return t; };
      return { ...r, id, t1: x.t1, callN: x.callN, calls: x.calls.map(c => ({ svc: c.svc, req: c.req ? alias("REQUEST", c.req) : "", att: c.att, st: c.st, t0: c.t0, t1: c.t1, d: c.d })), lines: d.raw ? x.evs.filter(e => e.lvl === 2).slice(0, 5).map(e => ({ svc: e.svc, text: d.bare ? e.text : noValues(hide(e.text, e), e.sql) })) : [] };
    });
    return { sum: summary(st), list };
  }

  function csv(st, max) {
    const l = traces(st, { filter: "all", sort: "problem", n: max }).rows, name = f => Object.keys(F).filter(k => f & F[k]).join(" ");
    return [["trace", "id_type", "start", "duration_ms", "events", "errors", "services", "calls", "flags"], ...l.map(x => [x.id, x.kind, x.t0 === null ? "" : new Date(x.t0).toISOString(), x.d ?? "", x.events, x.err, x.svcs, x.calls, name(x.flags)])];
  }

  return { DEF, F, STATUS, analyse, summary, traces, errors, trace, sqlText, report, csv, rank, field };
}
const LogTrace = logTraceFactory(LogMerge, LogPattern);

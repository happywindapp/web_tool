// Pure field search query parser/matcher (substring, case-insensitive, no user regex) + share-link query masking + statistics aggregation from FinRows data.
const FinQuery = (() => {
  const SAFE_MASK_KEYS = new Set(["mt", "type", "rule", "io", "level", "lv"]);
  const SAFE_VAL = /^=?[A-Za-z0-9._-]+$/;
  const DATE_PREF = [["98A", "SETT"], ["98A", "ESET"], ["98C", "TRAD"], ["98A", "PREP"], ["98A"], ["98C"]];
  const cache = new WeakMap();

  function tokenize(raw) {
    const out = [];
    let i = 0, n = raw.length;
    while (i < n) {
      while (i < n && raw[i] <= " ") i++;
      if (i >= n) break;
      let tok = "", q = false;
      while (i < n) {
        const c = raw[i];
        if (c === '"') { q = !q; tok += c; i++; continue; }
        if (!q && c <= " ") break;
        tok += c; i++;
      }
      if (tok) out.push(tok);
    }
    return out;
  }

  const unquote = s => (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"' ? s.slice(1, -1) : s);

  function parse(q) {
    if (typeof q !== "string") return { raw: "", terms: [], free: [], empty: true };
    const raw = q.trim();
    if (!raw) return { raw: "", terms: [], free: [], empty: true };
    const terms = [], free = [];
    for (const tok of tokenize(raw)) {
      const eq = tok.indexOf("=");
      if (eq > 0 && !tok.slice(0, eq).includes('"')) {
        const rawKey = tok.slice(0, eq).trim(), rawValue = unquote(tok.slice(eq + 1).trim());
        if (rawKey && rawValue) terms.push({ key: rawKey.toLowerCase(), value: rawValue.toLowerCase(), rawKey, rawValue });
      } else {
        const v = unquote(tok).trim();
        if (v) free.push(v.toLowerCase());
      }
    }
    return { raw, terms, free, empty: !terms.length && !free.length };
  }

  const ymd = s => /^\d{8}/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
    : /^\d{6}/.test(s) ? `20${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}` : "";

  function b2DateOf(msg) {
    const b2 = msg && msg.b2;
    if (!b2) return "";
    if (/^\d{6}$/.test(b2.outputDate || "")) return ymd(b2.outputDate);
    if (b2.mir && /^\d{6}/.test(b2.mir)) return ymd(b2.mir.slice(0, 6));
    return "";
  }

  // Canonical YYYY-MM-DD date of a message: row.date / 98A / 98C / 32A / ACK 177, falling back to block 2 date.
  function dateOf(msg, row) {
    if (row && typeof row.date === "string") {
      const m = /^(\d{4}-\d{2}-\d{2})/.exec(row.date.trim());
      if (m) return m[1];
    }
    if (msg) {
      // 177 is "YYYYMMDD HH:MM:SS" (gateway) or SWIFT "YYMMDDHHMM".
      const t177 = msg.kind === "ack" && msg.ack ? msg.ack.time || "" : "";
      if (/^\d{10}$/.test(t177)) return ymd(t177.slice(0, 6));
      if (/^\d{8}/.test(t177)) return ymd(t177);
      const fs = msg.fields || [];
      for (const [tag, qual] of DATE_PREF) {
        const f = fs.find(x => x.tag === tag && (qual === undefined || x.qual === qual) && x.text && x.text.trim());
        if (f) { const d = ymd(f.text.trim()); if (d) return d; }
      }
      const f32 = fs.find(x => x.tag === "32A" && x.subfields && x.subfields.length);
      if (f32) { const d = ymd(f32.subfields[0]); if (d) return d; }
      return b2DateOf(msg);
    }
    return "";
  }

  function addKey(map, k, v) {
    let arr = map.get(k);
    if (!arr) { arr = []; map.set(k, arr); }
    arr.push(v);
  }

  function indexOf(msg) {
    if (!msg || typeof msg !== "object") return { all: "", byKey: new Map(), mt: "", io: "", b1: "", b2: "", b3: "", b5: "", b2Date: "" };
    const hit = cache.get(msg);
    if (hit) return hit;
    const byKey = new Map(), parts = [];
    const b1 = (msg.b1 && msg.b1.raw || "").toLowerCase();
    const b2 = (msg.b2 && msg.b2.raw || "").toLowerCase();
    const subText = list => (list || []).map(s => {
      const t = (s.tag || "").toLowerCase(), v = (s.value || "").toLowerCase();
      if (t) addKey(byKey, t, v);
      return t ? `${t}:${v}` : v;
    }).join("\n");
    const b3 = subText(msg.b3), b5 = subText(msg.b5), sys = subText(msg.system);
    if (b1) parts.push(b1);
    if (b2) parts.push(b2);
    if (b3) parts.push(b3);
    if (b5) parts.push(b5);
    if (sys) parts.push(sys);
    for (const f of msg.fields || []) {
      const tag = (f.tag || "").toLowerCase(), qual = (f.qual || "").toLowerCase();
      const val = (f.value || "").toLowerCase(), txt = (f.text || "").toLowerCase();
      parts.push(tag, val);
      if (qual) parts.push(qual);
      if (txt && txt !== val) parts.push(txt);
      if (tag) {
        addKey(byKey, tag, val);
        if (txt && txt !== val) addKey(byKey, tag, txt);
      }
      if (qual) {
        addKey(byKey, qual, val);
        addKey(byKey, `${tag}::${qual}`, val);
        if (txt && txt !== val) { addKey(byKey, qual, txt); addKey(byKey, `${tag}::${qual}`, txt); }
      } else if (/^[a-z0-9]{4}\/\//.test(val)) {
        // Single-colon dialect (e.g. :22H:ACCT//AOPE or :98A:PREP//20260102): also expose qualifier lookup.
        const qk = val.slice(0, 4), qv = val.slice(6);
        addKey(byKey, qk, qv);
        if (tag) addKey(byKey, `${tag}::${qk}`, qv);
      }
    }
    const idx = {
      all: parts.join("\n"), byKey,
      mt: (msg.kind === "ack" ? "f21" : msg.b2 ? msg.b2.mt : "").toLowerCase(),
      io: (msg.kind === "ack" ? "" : msg.b2 ? msg.b2.io : "").toLowerCase(),
      b1, b2, b3, b5, b2Date: b2DateOf(msg),
    };
    cache.set(msg, idx);
    return idx;
  }

  function matchTerm(t, msg, chk, row, idx, issues) {
    const k = t.key, v = t.value;
    if (k === "mt") {
      const sub = (chk && chk.identity && chk.identity.sub || "").toLowerCase();
      const full = sub ? `${idx.mt}.${sub}` : idx.mt;
      const ack = msg && msg.kind === "ack" && msg.ack && msg.ack.status ? msg.ack.status.toLowerCase() : "";
      return full.includes(v) || idx.mt.includes(v) || (idx.io + idx.mt).includes(v) || (ack && ack.includes(v));
    }
    if (k === "type") {
      const tk = (row && row.typeKey || "").toLowerCase(), tl = (row && row.type || "").toLowerCase();
      return tk.includes(v) || tl.includes(v);
    }
    // "rule==id" matches the exact ruleId (Stats drill-down); "rule=part" stays a substring search.
    if (k === "rule") return v.startsWith("=") ? issues.some(x => x.ruleId && x.ruleId.toLowerCase() === v.slice(1))
      : issues.some(x => x.ruleId && x.ruleId.toLowerCase().includes(v));
    if (k === "level" || k === "lv") return issues.some(x => x.level && x.level.toLowerCase().includes(v));
    if (k === "io") return idx.io === v || (row && (row.io || "").toLowerCase() === v);
    if (k === "date") {
      const d = dateOf(msg, row).toLowerCase();
      if (v === "none" || v === "-") return !d;
      if (!d) return false;
      const vc = v.replace(/-/g, "");
      return d.includes(v) || d.replace(/-/g, "").includes(vc);
    }
    if (k === "b1" || k === "b2" || k === "b3" || k === "b5") return idx[k].includes(v);
    const vals = idx.byKey.get(k);
    return !!(vals && vals.some(s => s.includes(v)));
  }

  function match(msg, chk, row, parsed) {
    const q = typeof parsed === "string" ? parse(parsed) : parsed;
    if (!q || q.empty) return true;
    const idx = indexOf(msg);
    const issues = chk && chk.issues ? chk.issues : (msg && msg.issues || []);
    for (const t of q.terms) if (!matchTerm(t, msg, chk, row, idx, issues)) return false;
    for (const v of q.free) {
      if (idx.all.includes(v)) continue;
      const rHit = row && [row.mt, row.type, row.typeKey, row.ref, row.date, row.sec, row.amt].some(x => x && String(x).toLowerCase().includes(v));
      if (rHit || issues.some(x => x.ruleId && x.ruleId.toLowerCase().includes(v))) continue;
      return false;
    }
    return true;
  }

  // Share-link "Che dữ liệu": keep only safe metadata/rule filters, drop free text & field values that could hold PII/accounts/refs.
  function mask(q) {
    const p = parse(q);
    if (p.empty) return "";
    return p.terms.filter(t => SAFE_MASK_KEYS.has(t.key) && SAFE_VAL.test(t.rawValue)).map(t => `${t.rawKey}=${t.rawValue}`).join(" ");
  }

  function summarize(rows, chks, msgs, result) {
    const rs = rows || [], cs = chks || [], ms = msgs || [];
    const typeMap = new Map(), ruleMap = new Map(), dateMap = new Map(), secMap = new Map(), nakMap = new Map();
    const summary = { total: rs.length, clean: 0, withErrors: 0, withWarns: 0, totalErrors: 0, totalWarns: 0, unknown: 0, ack: 0, nak: 0, fileIssues: (result && result.issues ? result.issues.length : 0) };
    const addRule = (x, msgIdx) => {
      const id = x.ruleId || "unknown";
      let e = ruleMap.get(id);
      if (!e) { e = { ruleId: id, level: x.level || "warn", occurrences: 0, msgSet: new Set(), sampleMsg: x.msg || "", sampleParams: x.params || {} }; ruleMap.set(id, e); }
      if (x.level === "error") e.level = "error";
      e.occurrences++;
      if (msgIdx >= 0) e.msgSet.add(msgIdx);
    };
    for (const x of (result && result.issues) || []) addRule(x, -1);

    rs.forEach((r, i) => {
      const m = ms[i], chk = cs[i], idr = chk && chk.identity;
      const sub = idr && idr.sub ? idr.sub : "";
      if (r.e > 0) summary.withErrors++;
      if (r.w > 0) summary.withWarns++;
      if (!r.e && !r.w) summary.clean++;
      summary.totalErrors += r.e || 0;
      summary.totalWarns += r.w || 0;
      if (r.unknown) summary.unknown++;
      if (m && m.kind === "ack" && m.ack) {
        if (m.ack.status === "ACK") summary.ack++;
        else if (m.ack.status === "NAK") {
          summary.nak++;
          const code = (m.ack.code || "").trim() || "(?)";
          let nk = nakMap.get(code);
          if (!nk) { nk = { code, count: 0, meaning: m.ack.code && typeof FinFormats !== "undefined" ? FinFormats.nak(m.ack.code) : null, query: m.ack.code ? `405=${m.ack.code}` : "MT=NAK" }; nakMap.set(code, nk); }
          nk.count++;
        }
      }
      if (r.sec && !(m && m.ackIndex >= 0)) {
        let se = secMap.get(r.sec);
        if (!se) { se = { sec: r.sec, count: 0, errMsgs: 0, warnMsgs: 0, query: `35B=${r.sec}` }; secMap.set(r.sec, se); }
        se.count++;
        if (r.e > 0) se.errMsgs++;
        if (r.w > 0) se.warnMsgs++;
      }

      let t = typeMap.get(r.typeKey);
      if (!t) { t = { key: r.typeKey, mt: r.mt, sub, label: r.type, io: r.io, sampled: r.sampled, unknown: !!r.unknown, count: 0, errMsgs: 0, warnMsgs: 0 }; typeMap.set(r.typeKey, t); }
      t.count++;
      if (r.e > 0) t.errMsgs++;
      if (r.w > 0) t.warnMsgs++;

      for (const x of (chk ? chk.issues : (m && m.issues || []))) addRule(x, i);

      const d = dateOf(m, r);
      let de = dateMap.get(d);
      if (!de) { de = { date: d, count: 0, errMsgs: 0, warnMsgs: 0, query: d ? `date=${d}` : "date=none" }; dateMap.set(d, de); }
      de.count++;
      if (r.e > 0) de.errMsgs++;
      if (r.w > 0) de.warnMsgs++;
    });

    const mtSubCount = new Map();
    for (const t of typeMap.values()) {
      const k = t.sub ? `${t.mt}.${t.sub}` : t.mt;
      mtSubCount.set(k, (mtSubCount.get(k) || 0) + 1);
    }
    const keys = [...typeMap.keys()];
    const byType = [...typeMap.values()].map(t => {
      const mtSub = t.sub ? `${t.mt}.${t.sub}` : t.mt;
      let query;
      if (!t.unknown && mtSub && mtSubCount.get(mtSub) === 1) query = `MT=${mtSub}`;
      else {
        const prefixClash = keys.some(k => k !== t.key && k.toLowerCase().includes(t.key.toLowerCase()));
        query = prefixClash && t.io ? `io=${t.io} type=${t.key}` : `type=${t.key}`;
      }
      return { ...t, query };
    }).sort((a, b) => b.count - a.count || a.mt.localeCompare(b.mt) || a.key.localeCompare(b.key));

    const byRule = [...ruleMap.values()].map(e => ({
      ruleId: e.ruleId, level: e.level, msgCount: e.msgSet.size, occurrences: e.occurrences,
      fileOnly: e.msgSet.size === 0, sampleMsg: e.sampleMsg, sampleParams: e.sampleParams,
      query: e.msgSet.size > 0 ? `rule==${e.ruleId}` : "",
    })).sort((a, b) => (a.level === b.level ? 0 : a.level === "error" ? -1 : 1) || b.msgCount - a.msgCount || b.occurrences - a.occurrences || a.ruleId.localeCompare(b.ruleId));

    const byDate = [...dateMap.values()].sort((a, b) => (!a.date ? 1 : !b.date ? -1 : b.date.localeCompare(a.date)));
    const bySecurity = [...secMap.values()].sort((a, b) => b.count - a.count || a.sec.localeCompare(b.sec));
    const byNak = [...nakMap.values()].sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
    return { summary, byType, byRule, byDate, bySecurity, byNak };
  }

  return { parse, match, mask, dateOf, summarize };
})();

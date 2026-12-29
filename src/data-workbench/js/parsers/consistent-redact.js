// Consistent PII redaction across JSON AST, XML/HTML markup, logs/FIX/plain text, and CSV columns.
// Reuses SmartAnonPure; mapping sessions live strictly in RAM (never persisted or serialized).
const AnonTool = (() => {
  const KINDS = [
    ["email", "Email"],
    ["phone", "SĐT"],
    ["ip", "IP"],
    ["jwt", "JWT"],
    ["secret", "Secret/Token"],
    ["account", "Số TK/FIX 1="],
    ["cccd", "CCCD/CMND"],
  ];

  const EMAIL_KEYS = ["email", "mail"];
  const PHONE_KEYS = ["phone", "mobile", "tel", "sdt", "telephone"];
  const IP_KEYS = ["ip", "clientip", "remoteaddr", "sourceip", "ipaddress"];
  const JWT_KEYS = ["jwt", "idtoken"];
  const SECRET_KEYS = ["password", "passwd", "pwd", "secret", "token", "accesstoken", "refreshtoken", "apikey", "authorization", "auth", "clientsecret", "pin", "cvv"];
  const CCCD_KEYS = ["cccd", "cmnd", "idno", "idcard", "citizenid", "passport", "ssn"];
  const ACCOUNT_KEYS = ["account", "accountno", "accountnumber", "accountid", "acct", "acctno", "acctid", "cardno", "cardnumber", "stk", "sotaikhoan"];
  const SHORT_EXACT = new Set(["ip", "pin", "cvv", "ssn", "pwd", "stk", "tel", "sdt", "auth", "jwt", "mail", "idno", "acct"]);

  const normKey = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const parseKeys = raw => String(raw || "").split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);

  function segHit(rawKey, target) {
    const low = String(rawKey || "").toLowerCase();
    return low === target || new RegExp(`(?:^|[_.-])${target}(?:$|[_.-])`).test(low);
  }

  function matchBuiltIn(key) {
    const n = normKey(key);
    if (!n) return null;
    const groups = [
      ["email", "USER_", EMAIL_KEYS, (_, i) => "user_" + String(i).padStart(2, "0") + "@example.test"],
      ["jwt", "JWT_", JWT_KEYS],
      ["secret", "SECRET_", SECRET_KEYS],
      ["cccd", "ID_", CCCD_KEYS],
      ["account", "ACCT_", ACCOUNT_KEYS],
      ["ip", "IP_", IP_KEYS],
      ["phone", "PHONE_", PHONE_KEYS],
    ];
    for (const [kind, prefix, list, fmt] of groups) {
      if (list.some(p => SHORT_EXACT.has(p) ? (n === p || segHit(key, p)) : n.includes(p))) return { kind, prefix, fmt };
    }
    return null;
  }

  function keyMeta(key, cfg, extraKeys) {
    const hit = matchBuiltIn(key);
    if (hit && cfg[hit.kind]) return hit;
    const low = normKey(key);
    if (low && extraKeys.some(k => low.includes(normKey(k)))) return { kind: "extra", prefix: "KEY_" };
    return null;
  }

  const normalizeOpts = (opts = {}) => {
    const cfg = { ...SmartAnonPure.DEFAULTS };
    for (const [k] of KINDS) if (Object.hasOwn(opts, k)) cfg[k] = !!opts[k];
    const extraKeys = Array.isArray(opts.extraKeys) ? opts.extraKeys.filter(Boolean) : parseKeys(opts.extraKeys);
    return { ...cfg, extraKeys, secondPass: opts.secondPass !== false };
  };

  const sessionEntries = session => [...session.forward.entries()].map(([orig, { token, kind }]) => ({ token, kind, orig }));

  function aliasValue(raw, meta, session, hits) {
    const s = String(raw ?? "");
    if (!s || SmartAnonPure.ALREADY.test(s)) return s;
    hits[meta.kind] = (hits[meta.kind] || 0) + 1;
    return session.alias(s, meta.kind, meta.prefix, meta.fmt);
  }

  // Pass 1 walks the JSON AST (keeps valid JSON); pass 2 replaces known >= 6-char values inside remaining string leaves.
  function redactJson(ast, opts = {}, session = SmartAnonPure.createSession()) {
    const cfg = normalizeOpts(opts), hits = {};
    let numToStr = 0;
    const maskAll = n => {
      if (n.t === "str") {
        if (!n.v) return n;
        if (/[{<"]/.test(n.v) && (n.v.trimStart().startsWith("{") || n.v.trimStart().startsWith("[") || n.v.includes('"'))) {
          const r = SmartAnonPure.anonymize(n.v, { ...cfg, secondPass: false }, session);
          if (r.total > 0) { for (const [k, v] of Object.entries(r.hitCount)) hits[k] = (hits[k] || 0) + v; return { t: "str", v: r.text }; }
        }
        return { t: "str", v: aliasValue(n.v, { kind: "extra", prefix: "KEY_" }, session, hits) };
      }
      if (n.t === "num") { numToStr++; return { t: "str", v: aliasValue(n.raw, { kind: "extra", prefix: "KEY_" }, session, hits) }; }
      if (n.t === "arr") return { t: "arr", items: n.items.map(maskAll) };
      if (n.t === "obj") return { t: "obj", items: n.items.map(it => {
        const sub = keyMeta(it.k, cfg, cfg.extraKeys);
        if (sub && it.v.t === "str") return { k: it.k, v: { t: "str", v: aliasValue(it.v.v, sub, session, hits) } };
        if (sub && it.v.t === "num") { numToStr++; return { k: it.k, v: { t: "str", v: aliasValue(it.v.raw, sub, session, hits) } }; }
        return { k: it.k, v: maskAll(it.v) };
      }) };
      return n;
    };
    const walk1 = n => {
      if (n.t === "obj") {
        return { t: "obj", items: n.items.map(it => {
          const meta = keyMeta(it.k, cfg, cfg.extraKeys);
          if (!meta) return { k: it.k, v: walk1(it.v) };
          if (it.v.t === "str") return { k: it.k, v: { t: "str", v: aliasValue(it.v.v, meta, session, hits) } };
          if (it.v.t === "num") { numToStr++; return { k: it.k, v: { t: "str", v: aliasValue(it.v.raw, meta, session, hits) } }; }
          if (it.v.t === "lit" && it.v.v !== "null") return { k: it.k, v: { t: "str", v: aliasValue(it.v.v, meta, session, hits) } };
          return { k: it.k, v: maskAll(it.v) };
        }) };
      }
      if (n.t === "arr") return { t: "arr", items: n.items.map(walk1) };
      if (n.t === "str") {
        const r = SmartAnonPure.anonymize(n.v, { ...cfg, secondPass: false }, session);
        for (const [k, v] of Object.entries(r.hitCount)) hits[k] = (hits[k] || 0) + v;
        return { t: "str", v: r.text };
      }
      return n;
    };
    const pass1 = walk1(ast);
    const walk2 = n => {
      if (!cfg.secondPass) return n;
      if (n.t === "str") return { t: "str", v: SmartAnonPure.replaceKnown(n.v, session, hits) };
      if (n.t === "arr") return { t: "arr", items: n.items.map(walk2) };
      if (n.t === "obj") return { t: "obj", items: n.items.map(it => ({ k: it.k, v: walk2(it.v) })) };
      return n;
    };
    const out = walk2(pass1);
    const total = Object.values(hits).reduce((a, b) => a + b, 0);
    return { ast: out, count: total, numToStr, entries: sessionEntries(session), session };
  }

  function redactMarkup(root, opts = {}, session = SmartAnonPure.createSession()) {
    const cfg = normalizeOpts(opts), hits = {};
    const walk1 = n => {
      if (n.comment || n.cdata || n.pi || n.doctype) return { ...n };
      if (n.text !== undefined) {
        const r = SmartAnonPure.anonymize(n.text, { ...cfg, secondPass: false }, session);
        for (const [k, v] of Object.entries(r.hitCount)) hits[k] = (hits[k] || 0) + v;
        return { ...n, text: r.text };
      }
      const attrs = (n.attrs || []).map(a => {
        if (a.v === null) return { ...a };
        const meta = keyMeta(a.n, cfg, cfg.extraKeys);
        if (meta) return { n: a.n, v: aliasValue(a.v, meta, session, hits) };
        const r = SmartAnonPure.anonymize(a.v, { ...cfg, secondPass: false }, session);
        for (const [k, v] of Object.entries(r.hitCount)) hits[k] = (hits[k] || 0) + v;
        return { n: a.n, v: r.text };
      });
      const tagMeta = keyMeta(n.name, cfg, cfg.extraKeys);
      const children = (n.children || []).map(c => {
        if (tagMeta && c.text !== undefined && c.text.trim()) {
          const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(c.text);
          return { text: m[1] + aliasValue(m[2], tagMeta, session, hits) + m[3] };
        }
        return walk1(c);
      });
      return { ...n, attrs, children };
    };
    const walk2 = n => {
      if (!cfg.secondPass) return n;
      if (n.text !== undefined) return { ...n, text: SmartAnonPure.replaceKnown(n.text, session, hits) };
      if (n.comment || n.cdata || n.pi || n.doctype) return n;
      return { ...n, attrs: (n.attrs || []).map(a => a.v === null ? a : { n: a.n, v: SmartAnonPure.replaceKnown(a.v, session, hits) }), children: (n.children || []).map(walk2) };
    };
    const out = walk2(walk1(root));
    const total = Object.values(hits).reduce((a, b) => a + b, 0);
    return { root: out, count: total, entries: sessionEntries(session), session };
  }

  function redactText(text, opts = {}, session = SmartAnonPure.createSession()) {
    const cfg = normalizeOpts(opts);
    const r = SmartAnonPure.anonymize(text, cfg, session);
    return { text: r.text, count: r.total, entries: r.entries, hitCount: r.hitCount, session };
  }

  // Masks a full log/text using "***" (same SmartAnonPure matching rules, without creating aliases).
  function maskPlainText(text, opts = {}) {
    const tmp = SmartAnonPure.createSession();
    const r = SmartAnonPure.anonymize(text, normalizeOpts(opts), tmp);
    let out = r.text;
    const tokens = [...tmp.reverse.keys()].sort((a, b) => b.length - a.length);
    if (tokens.length) {
      const esc = tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      out = out.replace(new RegExp(esc.join("|"), "g"), m => FormatExtras.maskText ? FormatExtras.maskText(tmp.reverse.get(m)) : "***");
    }
    return { text: out, count: r.total };
  }

  function redactCsvColumns(head, rows, colIndices, opts = {}, session = SmartAnonPure.createSession()) {
    const cfg = normalizeOpts(opts), picked = new Set(colIndices), hits = {};
    const pass1 = rows.map(r => r.map((cell, c) => {
      const s = String(cell ?? "");
      if (!s.trim()) return s;
      if (!picked.has(c)) return s;
      const inline = SmartAnonPure.anonymize(s, { ...cfg, secondPass: false }, session);
      if (inline.total > 0) { for (const [k, v] of Object.entries(inline.hitCount)) hits[k] = (hits[k] || 0) + v; return inline.text; }
      const meta = matchBuiltIn(head[c]) || { kind: "extra", prefix: "KEY_" };
      return aliasValue(s.trim(), meta, session, hits);
    }));
    const out = cfg.secondPass ? pass1.map(r => r.map(cell => SmartAnonPure.replaceKnown(cell, session, hits))) : pass1;
    const total = Object.values(hits).reduce((a, b) => a + b, 0);
    return { rows: out, count: total, entries: sessionEntries(session), session };
  }

  const restore = (text, session) => SmartAnonPure.restore(text, session);

  return { KINDS, parseKeys, matchBuiltIn, redactJson, redactMarkup, redactText, maskPlainText, redactCsvColumns, restore };
})();

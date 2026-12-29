// Consistent smart anonymizer for logs / JSON / XML / FIX / text before pasting into AI chats or bug reports.
// Pure module: maps real values to deterministic-per-session aliases (user_01@example.test, IP_01, ACCT_01...) and reverses aliases back to originals.
const SmartAnonPure = (() => {
  const DEFAULTS = { email: true, phone: true, ip: true, jwt: true, secret: true, account: true, cccd: true };
  const ALREADY = /^(?:(?:USER|IP|JWT|SECRET|ACCT|ID|PHONE|KEY|CUSTOM\d*)_\d+|user_\d+@example\.test)$/;
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Builds key=value (plain, JSON, escaped JSON \"k\":\"v\", XML attr) + XML tag (<ns:k>v</ns:k>) rules for one kind.
  const keyRules = (kind, prefix, keys, valPat, skip) => [
    { kind, prefix, group: 2, skip, re: new RegExp(`((?:^|(?<=[^\\w]))(?:${keys})(?:\\\\?["'])?\\s*[:=]\\s*(?:\\\\?["'])?)(${valPat})`, "gi") },
    { kind, prefix, group: 2, skip, re: new RegExp(`(<(?:[A-Za-z_][\\w.-]*:)?(?:${keys})(?:\\s+[^<>]*)?>\\s*)(${valPat})(?=\\s*<\\/)`, "gi") },
  ];

  // Order matters: longer structured tokens (JWT, secrets, email) match before short digits (account / phone).
  const RULES = [
    { kind: "jwt", prefix: "JWT_", re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g },
    { kind: "secret", prefix: "SECRET_", re: /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|Bearer\s+[A-Za-z0-9._~+\/-]{16,}=*)/g },
    ...keyRules("secret", "SECRET_", "api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|pwd|authorization|secret|token", "[A-Za-z0-9._~+\\/!@#$%^&*-]{6,}"),
    { kind: "email", prefix: "USER_", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, fmt: (_, n) => "user_" + String(n).padStart(2, "0") + "@example.test" },
    { kind: "ip", prefix: "IP_", re: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g, skip: v => v === "127.0.0.1" || v === "0.0.0.0" },
    ...keyRules("cccd", "ID_", "cccd|cmnd|id[_-]?no|id[_-]?card|citizen[_-]?id|passport|ssn", "\\d{9,12}\\b"),
    ...keyRules("account", "ACCT_", "account(?:no|number|id|_id|_no|_number)?|acct(?:no|id|_id|_no)?|card(?:no|number|_no|_number)?|stk|so[_-]?tai[_-]?khoan", "[A-Za-z0-9_-]{6,24}\\b", v => !/\d/.test(v)),
    { kind: "account", prefix: "ACCT_", group: 2, skip: v => !/\d/.test(v), re: /((?<![A-Za-z0-9_])1=)([A-Za-z0-9_-]{6,24})\b/g },
    { kind: "phone", prefix: "PHONE_", re: /(?<![A-Za-z0-9_])(?:\+84|0)(?:[\s.-]?\d){8,10}\b/g },
  ];

  function createSession() {
    const forward = new Map(), reverse = new Map(), counts = new Map();
    const alias = (raw, kind, prefix, fmt) => {
      if (forward.has(raw)) return forward.get(raw).token;
      const n = (counts.get(kind) || 0) + 1;
      counts.set(kind, n);
      const token = fmt ? fmt(raw, n) : prefix + String(n).padStart(2, "0");
      forward.set(raw, { token, kind });
      reverse.set(token, raw);
      return token;
    };
    return { forward, reverse, counts, alias, clear() { forward.clear(); reverse.clear(); counts.clear(); } };
  }

  function applyRule(text, rule, session, hitCount) {
    return text.replace(rule.re, (...args) => {
      const full = args[0];
      if (rule.group) {
        const head = args[1], val = args[rule.group];
        if (!val || (rule.skip && rule.skip(val)) || ALREADY.test(val)) return full;
        hitCount[rule.kind] = (hitCount[rule.kind] || 0) + 1;
        return head + session.alias(val, rule.kind, rule.prefix, rule.fmt);
      }
      if ((rule.skip && rule.skip(full)) || ALREADY.test(full)) return full;
      hitCount[rule.kind] = (hitCount[rule.kind] || 0) + 1;
      return session.alias(full, rule.kind, rule.prefix, rule.fmt);
    });
  }

  // Second pass: replace any already-aliased value (>= 6 chars) wherever else it appears on word boundaries.
  function replaceKnown(text, session, hitCount = {}) {
    if (!session || !session.forward.size) return String(text || "");
    const origs = [...session.forward.keys()].filter(k => k.length >= 6 && !ALREADY.test(k)).sort((a, b) => b.length - a.length);
    if (!origs.length) return String(text || "");
    const rx = new RegExp(`(?<![A-Za-z0-9_])(?:${origs.map(escRe).join("|")})(?![A-Za-z0-9_])`, "g");
    return String(text || "").replace(rx, m => {
      const info = session.forward.get(m);
      if (!info) return m;
      hitCount[info.kind] = (hitCount[info.kind] || 0) + 1;
      return info.token;
    });
  }

  function anonymize(text, opts = {}, session = createSession()) {
    const cfg = { ...DEFAULTS, ...opts };
    let out = String(text || "");
    const hitCount = {};
    const extraKeys = (Array.isArray(opts.extraKeys) ? opts.extraKeys : []).map(s => String(s || "").trim()).filter(Boolean);
    const extraRules = extraKeys.length ? keyRules("extra", "KEY_", extraKeys.map(escRe).join("|"), "[^\\s\"'\\\\,<>;|]+", v => /^(?:true|false|null)$/i.test(v)) : [];
    for (const rule of [...RULES.slice(0, -1), ...extraRules, RULES[RULES.length - 1]]) {
      if (rule.kind !== "extra" && !cfg[rule.kind]) continue;
      out = applyRule(out, rule, session, hitCount);
    }
    if (Array.isArray(opts.custom)) {
      opts.custom.forEach((c, idx) => {
        if (!c || !c.pattern) return;
        let rx;
        try { rx = new RegExp(c.pattern, c.caseSensitive ? "g" : "gi"); } catch { return; }
        const pfx = (c.prefix || ("CUSTOM" + (idx + 1) + "_")).replace(/[^A-Za-z0-9_]/g, "");
        out = out.replace(rx, m => {
          hitCount.custom = (hitCount.custom || 0) + 1;
          return session.alias(m, "custom_" + idx, pfx);
        });
      });
    }
    if (opts.secondPass !== false) out = replaceKnown(out, session, hitCount);
    const entries = [...session.forward.entries()].map(([orig, { token, kind }]) => ({ token, kind, orig }));
    return { text: out, entries, hitCount, total: Object.values(hitCount).reduce((a, b) => a + b, 0), session };
  }

  function restore(text, session) {
    if (!session || !session.reverse.size) return { text: String(text || ""), restored: 0 };
    const tokens = [...session.reverse.keys()].sort((a, b) => b.length - a.length);
    let restored = 0;
    const out = String(text || "").replace(new RegExp(tokens.map(escRe).join("|"), "g"), m => {
      const orig = session.reverse.get(m);
      if (orig !== undefined) { restored++; return orig; }
      return m;
    });
    return { text: out, restored };
  }

  return { DEFAULTS, RULES, ALREADY, createSession, replaceKnown, anonymize, restore };
})();

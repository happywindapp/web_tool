// Consistent smart anonymizer for logs / JSON / XML / FIX / text before pasting into AI chats or bug reports.
// Pure module: maps real values to deterministic-per-session aliases (user_01@example.test, IP_01, ACCT_01...) and reverses aliases back to originals.
const SmartAnonPure = (() => {
  const DEFAULTS = { email: true, phone: true, ip: true, jwt: true, secret: true, account: true, cccd: true };

  // Order matters: longer structured tokens (JWT, secrets, email) match before short digits (account / phone).
  const RULES = [
    { kind: "jwt", prefix: "JWT_", re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g },
    { kind: "secret", prefix: "SECRET_", re: /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|Bearer\s+[A-Za-z0-9._~+\/-]{16,}=*)/g },
    { kind: "secret", prefix: "SECRET_", re: /((?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|secret|token)\s*[:=]\s*["']?)([A-Za-z0-9._~+\/!@#$%^&*-]{6,})/gi, group: 2 },
    { kind: "email", prefix: "USER_", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, fmt: (_, n) => "user_" + String(n).padStart(2, "0") + "@example.test" },
    { kind: "ip", prefix: "IP_", re: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g, skip: v => v === "127.0.0.1" || v === "0.0.0.0" },
    { kind: "cccd", prefix: "ID_", re: /((?:cccd|cmnd|id[_-]?no|citizen[_-]?id|passport)\s*[:=#]?\s*["']?)(\d{9,12})\b/gi, group: 2 },
    { kind: "account", prefix: "ACCT_", re: /((?:account(?:no|id|_id|_no)?|acct(?:no|id)?|stk|so[_-]?tai[_-]?khoan|1=)\s*[:=]?\s*["']?)([A-Za-z0-9]{6,20})\b/gi, group: 2, skip: v => !/\d/.test(v) },
    { kind: "phone", prefix: "PHONE_", re: /(?:\+84|0)(?:[\s.-]?\d){8,10}\b/g },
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

  function anonymize(text, opts = {}, session = createSession()) {
    const cfg = { ...DEFAULTS, ...opts };
    let out = String(text || "");
    const hitCount = {};
    for (const rule of RULES) {
      if (!cfg[rule.kind]) continue;
      out = out.replace(rule.re, (...args) => {
        const full = args[0];
        if (rule.group) {
          const head = args[1], val = args[rule.group];
          if (!val || (rule.skip && rule.skip(val)) || /^(USER|IP|JWT|SECRET|ACCT|ID|PHONE)_\d+$/.test(val)) return full;
          hitCount[rule.kind] = (hitCount[rule.kind] || 0) + 1;
          return head + session.alias(val, rule.kind, rule.prefix, rule.fmt);
        }
        if (rule.skip && rule.skip(full)) return full;
        hitCount[rule.kind] = (hitCount[rule.kind] || 0) + 1;
        return session.alias(full, rule.kind, rule.prefix, rule.fmt);
      });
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
    const entries = [...session.forward.entries()].map(([orig, { token, kind }]) => ({ token, kind, orig }));
    return { text: out, entries, hitCount, total: Object.values(hitCount).reduce((a, b) => a + b, 0), session };
  }

  function restore(text, session) {
    if (!session || !session.reverse.size) return { text: String(text || ""), restored: 0 };
    const tokens = [...session.reverse.keys()].sort((a, b) => b.length - a.length);
    const esc = tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    let restored = 0;
    const out = String(text || "").replace(new RegExp(esc.join("|"), "g"), m => {
      const orig = session.reverse.get(m);
      if (orig !== undefined) { restored++; return orig; }
      return m;
    });
    return { text: out, restored };
  }

  return { DEFAULTS, RULES, createSession, anonymize, restore };
})();

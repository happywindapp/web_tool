// Consistent smart anonymizer for logs / JSON / XML / FIX / text before pasting into AI chats or bug reports.
// Pure module: maps real values to deterministic-per-session aliases (user_01@example.test, IP_01, ACCT_01...) and reverses aliases back to originals.
const SmartAnonPure = (() => {
  const DEFAULTS = { email: true, phone: true, ip: true, jwt: true, secret: true, account: true, cccd: true };
  const ALREADY = /^(?:(?:USER|IP|JWT|SECRET|ACCT|ID|PHONE|KEY|CUSTOM\d*)_\d+|user_\d+(?:@example\.test)?)$/;
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const TOKEN = /(?:(?:USER|IP|JWT|SECRET|ACCT|ID|PHONE|KEY|CUSTOM\d*)_\d+|user_\d+@example\.test)/g;
  const EMPTY = /^(?:true|false|null|undefined|none)$/i;
  const SCHEME = "(?:(?:Basic|Bearer|Digest|Token|ApiKey)[ \\t]+)?";
  const BARE = "(?:[^\\s\"'\\\\<>,;&|\\x01]|\\\\(?![\"'nrt]))";

  // Key rules by how the value is wrapped: "…", \"…\", bare, <tag>…</tag>. long = also matches prefixed keys (newPassword); short = whole key only.
  // Without quoted, ["a","b"] is masked as one value.
  // bare / quoted = value patterns; without quoted, everything up to the closing quote is the value.
  function keyRules(kind, prefix, { long, short, bare, quoted, skip, skipBare = skip }) {
    const names = [long && "[\\w-]{0,40}?(?:" + long + ")", short && "(?:[\\w-]{0,40}[_-])?(?:" + short + ")"].filter(Boolean).join("|");
    const key = "(?<![\\w-])(?:" + names + ")(?:\\\\*[\"'])?";
    const plain = quoted ? "(" + quoted + ")(?=\\2)" : "((?:\\\\.|(?!\\2)[^\\\\\\r\\n])+)(?=\\2|$)";
    const escaped = quoted ? "(" + quoted + ")(?=\\2)" : "((?:\\\\{3,}[\"']|(?!\\2)[^\\r\\n])+?)(?=\\2|$)";
    const rule = (re, group, not = skip) => ({ kind, prefix, group, skip: v => EMPTY.test(v) || !!(not && not(v)), re: new RegExp(re, "gim") });
    return [
      rule("(" + key + "\\s*[:=]\\s*([\"'])" + SCHEME + ")" + plain, 3),
      rule("(" + key + "\\s*[:=]\\s*(\\\\+[\"'])" + SCHEME + ")" + escaped, 3),
      rule("(" + key + "[ \\t]*[:=][ \\t]*" + SCHEME + ")(" + bare + ")", 2, skipBare),
      ...(quoted ? [] : [rule("(" + key + "\\s*[:=]\\s*\\[\\s*(\\\\*[\"']))([\\s\\S]{1,2000}?)(?=\\2\\s*\\])", 3)]),
      rule("(<(?:[A-Za-z_][\\w.-]*:)?(?:" + names + ")(?:\\s[^<>]*)?>\\s*(?:<!\\[CDATA\\[\\s*)?" + SCHEME + ")(" + (quoted || "[^<\\]]+?") + ")(?=\\s*(?:\\]\\]>\\s*)?<\\/)", 2),
    ];
  }
  const ANY_BARE = "(?![=({\\[])" + BARE + "*(?![)}\\]])" + BARE;
  const noDigit = v => !/\d/.test(v);

  // Order matters: longer structured tokens (JWT, secrets, email) match before short digits (account / phone).
  const RULES = [
    { kind: "jwt", prefix: "JWT_", re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g },
    { kind: "secret", prefix: "SECRET_", re: /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|Bearer\s+[A-Za-z0-9._~+\/-]{16,}=*)/g },
    ...keyRules("secret", "SECRET_", { long: "api[_-]?key|private[_-]?key|client[_-]?secret|password|passwd|passphrase|passcode|authorization|secret|token|m[a\u1ead]t[ _-]?kh[a\u1ea9]u", short: "pwd|jsessionid|phpsessid", bare: ANY_BARE }),
    ...keyRules("secret", "SECRET_", { short: "pass", bare: ANY_BARE, skipBare: v => /^(?:\d{1,5}|yes|no|ok)$/i.test(v) }),
    { kind: "secret", prefix: "SECRET_", group: 2, re: /(\b[a-z][a-z0-9+.-]{0,20}:\/\/[^\s:\/?#@"'<>]{0,200}:)([^\s\/?#"'<>]{1,500})(?=@)/gi },
    { kind: "secret", prefix: "SECRET_", group: 2, re: /((?<![\w-])(?:Set-)?Cookie(?:\\*["'])?\s*[:=]\s*(?:\\*["'])?)([^\s=;,"'\\]+=[^\s;,"'\\]*(?:;[ \t]*[^\s=;,"'\\]+(?:=[^\s;,"'\\]*)?)*)/gi },
    ...keyRules("secret", "SECRET_", { short: "pin|cvv|cvc|otp", bare: "\\d{3,8}\\b", quoted: "\\d{3,8}" }),
    { kind: "email", prefix: "USER_", re: /\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, fmt: (_, n) => "user_" + String(n).padStart(2, "0") + "@example.test" },
    { kind: "ip", prefix: "IP_", re: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g, skip: v => v === "127.0.0.1" || v === "0.0.0.0" },
    ...keyRules("cccd", "ID_", { short: "cccd|cmnd|id[_-]?no|id[_-]?card|citizen[_-]?id|passport|ssn", bare: "[A-Z]?\\d{7,12}\\b", quoted: "[A-Z]?\\d{7,12}" }),
    ...keyRules("account", "ACCT_", { long: "account(?:no|number|id|_id|_no|_number)?|so[_-]?tai[_-]?khoan", short: "acct(?:no|id|_id|_no)?|card(?:no|number|_no|_number)?|stk", bare: "[A-Za-z0-9][\\w.-]{2,}\\w", skip: v => noDigit(v) || v.length < 3 }),
    { kind: "account", prefix: "ACCT_", group: 2, skip: noDigit, re: /((?<![A-Za-z0-9_])1=)([A-Za-z0-9_-]{6,24})\b/g },
    ...keyRules("phone", "PHONE_", { long: "phone|mobile|telephone", short: "tel|sdt", bare: "\\+?\\d{8,15}\\b", quoted: "\\+?\\d[\\d .()-]{6,20}\\d" }),
    { kind: "phone", prefix: "PHONE_", re: /(?<![A-Za-z0-9_])(?:\+84|0)(?:[\s.-]?\d){8,10}\b/g },
  ];

  function createSession() {
    const forward = new Map(), reverse = new Map(), counts = new Map(), known = { list: null, huge: [] };
    const alias = (value, kind, prefix, fmt) => {
      // A value may already hold an alias of an earlier rule: map the real text, so restore needs one pass.
      const raw = reverse.size ? value.replace(TOKEN, t => reverse.get(t) ?? t) : value;
      if (forward.has(raw)) return forward.get(raw).token;
      const n = (counts.get(kind) || 0) + 1;
      counts.set(kind, n);
      const token = fmt ? fmt(raw, n) : prefix + String(n).padStart(2, "0");
      forward.set(raw, { token, kind });
      reverse.set(token, raw);
      known.list = null;
      return token;
    };
    return { forward, reverse, counts, known, alias, clear() { known.list = null; forward.clear(); reverse.clear(); counts.clear(); } };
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

  const HUGE = 5000; // V8 rejects a pattern holding one very long literal
  // Compiled once per change of the session: callers run this for every cell / JSON leaf.
  function knownMatchers(session) {
    if (session.known.list) return session.known.list;
    const origs = [...session.forward.keys()].filter(k => k.length >= 6 && !ALREADY.test(k)).sort((a, b) => b.length - a.length), list = [];
    session.known.huge = origs.filter(k => k.length > HUGE);
    origs.splice(0, session.known.huge.length);
    for (let i = 0; i < origs.length; i += 10000) list.push(new RegExp(`(?<![A-Za-z0-9_])(?:${origs.slice(i, i + 10000).map(escRe).join("|")})(?![A-Za-z0-9_])`, "g"));
    return session.known.list = list;
  }

  // Second pass: replace any already-aliased value (>= 6 chars) wherever else it appears on word boundaries.
  function replaceKnown(text, session, hitCount = {}) {
    if (!session || !session.forward.size) return String(text || "");
    const swap = m => {
      const info = session.forward.get(m);
      if (!info) return m;
      hitCount[info.kind] = (hitCount[info.kind] || 0) + 1;
      return info.token;
    };
    const list = knownMatchers(session);
    let out = String(text || "");
    for (const k of session.known.huge) if (out.length >= k.length) out = out.replaceAll(k, swap);
    return list.reduce((s, rx) => s.replace(rx, swap), out);
  }

  function anonymize(text, opts = {}, session = createSession()) {
    const cfg = { ...DEFAULTS, ...opts };
    let out = String(text || "");
    const hitCount = {};
    const extraKeys = (Array.isArray(opts.extraKeys) ? opts.extraKeys : []).map(s => String(s || "").trim()).filter(Boolean);
    const extraRules = extraKeys.length ? keyRules("extra", "KEY_", { short: extraKeys.map(escRe).join("|"), bare: ANY_BARE }) : [];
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
    return { text: out, get entries() { return [...session.forward.entries()].map(([orig, { token, kind }]) => ({ token, kind, orig })); }, hitCount, total: Object.values(hitCount).reduce((a, b) => a + b, 0), session };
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

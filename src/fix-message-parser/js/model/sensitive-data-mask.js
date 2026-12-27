// Anonymizes chosen categories in the pasted text: same length, one pseudonym per original value (order chains stay linked), 9/10 re-signed for valid messages.
const FixMask = (() => {
  const CATEGORIES = {
    acct: { label: "Tài khoản (1, 79, 440; 2 với Server Sàn)", tags: ["1", "79", "440"], venue: ["2"] },
    cred: { label: "Đăng nhập / mật khẩu (553, 554, 925)", tags: ["553", "554", "925"], stars: true },
    party: { label: "Mã thành viên / party (448, 449, 4488)", tags: ["448", "449", "4488"] },
    comp: { label: "CompID người gửi / nhận (49, 56, 50, 57, 115, 128)", tags: ["49", "56", "50", "57", "115", "128"] },
    ids: { label: "Số hiệu lệnh (11, 41, 37, 17, 526, 548, 551, 117, 131, 171, 693)", tags: ["11", "41", "37", "17", "526", "548", "551", "117", "131", "171", "693"] },
    text: { label: "Text tự do (58)", tags: ["58"], stars: true },
  };
  const DEFAULT = ["acct", "cred"];

  // Keeps a short prefix (firm/account type) and a counter at the end: "001C000101" → "001CXXXX01".
  function pseudonym(map, v) {
    if (map.has(v)) return map.get(v);
    const keep = Math.min(4, Math.floor(v.length / 2)), n = String(map.size + 1), room = v.length - keep;
    const p = v.slice(0, keep) + (n.length >= room ? n.slice(-room) : "X".repeat(room - n.length) + n);
    map.set(v, p);
    return p;
  }

  function replacer(aliases) {
    const keys = [...aliases.keys()].sort((a, b) => b.length - a.length);
    if (!keys.length) return s => s;
    const escape = k => k.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
    // Values under 4 characters match whole tokens only; numbers also skip tag numbers and pieces of a date or time.
    const re = new RegExp(keys.map(k => k.length >= 4 ? escape(k)
      : /\D/.test(k) ? "(?<!\\w)" + escape(k) + "(?!\\w)"
      : "(?<!\\w|\\d[.:/-])" + k + "(?![\\w=<>]|[.:/-]\\d)").join("|"), "g");
    return s => typeof s === "string" ? s.replace(re, k => aliases.get(k)) : s;
  }

  // cats: category keys; extra: more tags to pseudonymize (custom dictionary "sensitive").
  function apply(text, items, dialect, cats = DEFAULT, extra = [], sharing = null) {
    const stars = new Set(), pseudo = new Set(extra);
    for (const k of cats) {
      const c = CATEGORIES[k];
      if (!c) continue;
      for (const t of [...c.tags, ...(dialect === "venue" && c.venue ? c.venue : [])]) (c.stars ? stars : pseudo).add(t);
    }
    const aliases = new Map(), map = new Map(), lines = text.split("\n");
    if (sharing) {
      for (const [value, secret] of sharing.values) {
        const alias = secret ? "" : pseudonym(map, value);
        aliases.set(value, /X{2,}\d+$/.test(alias) ? alias : "*".repeat(value.length));
      }
    }
    const replace = sharing && replacer(aliases);
    const offsets = new Map();
    let count = 0;
    for (const it of items) {
      if (!it.delim) continue;
      const fields = FixCodec.split(it.raw, it.delim);
      const v = FixCodec.verify(fields);
      const valid = v.checkSum.declared !== null && v.checkSum.declared === v.checkSum.actual && v.bodyLength.declared === v.bodyLength.actual;
      let changed = 0;
      const next = fields.map(f => {
        if (sharing) {
          let value = f.value;
          if (sharing.tags.has(f.tag)) value = aliases.get(value) ?? value;
          else if (f.tag === "58" || f.tag === null) value = replace(value);
          if (value !== f.value) changed++;
          return { tag: f.tag, value };
        }
        if (f.tag === null || !f.value || /^\*+$/.test(f.value) || !(stars.has(f.tag) || pseudo.has(f.tag))) return f;
        changed++;
        const value = stars.has(f.tag) ? "*".repeat(f.value.length) : pseudonym(map, f.value);
        aliases.set(f.value, value);
        return { tag: f.tag, value };
      });
      if (!changed && !sharing) continue;
      let raw = it.raw;
      if (changed) {
        raw = FixCodec.toWire(valid ? FixCodec.rebuild(next) : next, it.delim);
        if (!it.raw.endsWith(it.delim)) raw = raw.slice(0, -it.delim.length);
      }
      const i = it.line - 1;
      if (sharing) {
        const start = offsets.get(i) || 0, at = lines[i].indexOf(it.raw, start);
        const prefix = lines[i].slice(0, start) + replace(lines[i].slice(start, at));
        lines[i] = prefix + raw + lines[i].slice(at + it.raw.length);
        offsets.set(i, prefix.length + raw.length);
      } else lines[i] = lines[i].replace(it.raw, () => raw);
      count += changed;
    }
    if (sharing) {
      lines.forEach((line, i) => {
        const start = offsets.get(i) || 0;
        lines[i] = line.slice(0, start) + replace(line.slice(start));
      });
      return { text: lines.join("\n"), count, aliases };
    }
    // Plain log lines ("Created session …FIRM001->…") get the same pseudonyms so nothing leaks around the messages.
    const fixLines = new Set(items.map(it => it.line - 1));
    const keys = [...map.keys()].filter(k => k.length >= 4).sort((a, b) => b.length - a.length);
    if (keys.length) {
      const re = new RegExp(keys.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
      lines.forEach((l, i) => { if (!fixLines.has(i)) lines[i] = l.replace(re, k => { count++; return map.get(k); }); });
    }
    return { text: lines.join("\n"), count, aliases };
  }

  return { apply, replacer, CATEGORIES, DEFAULT };
})();

// Pure (node test): finds credentials by field name in JSON (also broken), XML, header / key=value text and URLs. put(name, value) → what stands there instead; everything else, number digits included, stays as typed.
const SecretText = (() => {
  const TOKEN = /"(?:[^"\\]|\\[^])*(?:"|\\?$)|[{}\[\],:]|[^\s"{}\[\],:]+/g, NUM = /^-?\d/;
  const dec = s => { try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch { return s; } };
  const unq = s => { try { return JSON.parse(s); } catch { return s.slice(1).replace(/"$/, ""); } };

  // "https://user:pass@host", "https://key@host": the last @ before the path ends the user part.
  function userinfo(s, put) {
    return s.replace(/(:\/\/)([^/?#\s"'<>]{1,2000})@/g, (m, a, u) => {
      const c = u.search(/:(?![^{]*\}\})/), name = c < 0 ? u : u.slice(0, c), pass = c < 0 ? "" : u.slice(c + 1);
      return a + (pass ? name + ":" + put("password", pass) : put("token", name) + (c < 0 ? "" : ":")) + "@";
    });
  }
  // A long value under ?key= is an API key; a short one is data.
  const url = (s, is, put) => userinfo(s, put).replace(/([?&]([^=&#\s"'<>]+)=)([^&#\s"'<>]*)/g, (m, a, k, v) => { const n = dec(k), x = dec(v); if (!is(n) && !(/^key$/i.test(n) && x.length >= 16)) return m; const y = put(n, x); return y === x ? m : a + y; });

  // Text in a JSON string: JSON again, a URL, or GraphQL arguments.
  function inner(s, is, put, depth) {
    if (depth < 5 && /^\s*[{[]/.test(s)) return json(s, is, put, depth + 1);
    const t = s.includes("://") || s.includes("?") ? url(s, is, put) : s;
    return t.replace(/\b([\w-]+)(\s*:\s*)"([^"\n]*)"/g, (m, k, sep, v) => v && is(k) ? k + sep + '"' + put(k, v) + '"' : m);
  }
  function json(t, is, put, depth = 0) {
    const stack = [], out = [];
    let f = { obj: true, key: "", sec: "" }, at = 0;
    const write = (m, s) => { out.push(t.slice(at, m.index), s); at = m.index + m[0].length; };
    for (const m of t.matchAll(TOKEN)) {
      const x = m[0], c = x[0], sec = f.key && is(f.key) ? f.key : f.sec;
      if (c === "{" || c === "[") { stack.push(f); f = { obj: c === "{", key: "", sec }; }
      else if (c === "}" || c === "]") f = stack.pop() || { obj: true, key: "", sec: "" };
      else if (c === ",") f.key = "";
      else if (c === ":") continue;
      else if (c === '"') {
        if (f.obj && !f.key && /^\s*:/.test(t.slice(m.index + x.length, m.index + x.length + 50))) { f.key = unq(x) || " "; continue; }
        const v = unq(x), y = sec ? put(sec, v) : inner(v, is, put, depth);
        if (y !== v) write(m, JSON.stringify(y));
      } else if (sec && NUM.test(x)) write(m, JSON.stringify(put(sec, x)));
    }
    return out.join("") + t.slice(at);
  }

  const xml = (t, is, put) => t.replace(/<([\w:.-]+)((?:\s[^<>]*)?)>(<!\[CDATA\[)?([^<>]+?)(\]\]>)?<\//g, (m, k, a, o = "", v, e = "") => { const n = k.replace(/^.*:/, ""); return is(n) && v.trim() ? "<" + k + a + ">" + o + put(n, v) + e + "</" : m; });
  const pairs = (t, is, put) => t.replace(/((?:^|[\s,;&?({<])(["']?)([\w.-]+)\2[ \t]*[:=][ \t]*)("[^"\n]*"|'[^'\n]*'|(?:Bearer|Basic|Token|Digest|ApiKey|JWT)[ \t]+[^\s"',;&<]+|[^\s"',;&<]+)/gi, (m, a, q, k, v) => {
    if (!is(k)) return m;
    const w = /^["']/.test(v) ? v[0] : "", x = w ? v.slice(1, -1) : v;
    return x ? a + w + put(k, x) + w : m;
  });
  const text = (t, is, put) => pairs(xml(url(t, is, put), is, put), is, put);
  const scan = (t, is, put) => /^\s*[{[]/.test(t) ? json(t, is, put) : text(t, is, put);

  return { scan, json, text, url, userinfo };
})();

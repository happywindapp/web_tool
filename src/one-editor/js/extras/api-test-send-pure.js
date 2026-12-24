// API Test Studio, pure (node test): one request + the values of one environment → exactly what fetch() is given, or a coded reason not to send it.
const ApiSendPlan = (() => {
  const M = ApiModel, READ = ["GET", "HEAD", "OPTIONS"], TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
  // Headers a page cannot set: the browser drops them without a word, so they are named before sending.
  const LOCKED = /^(?:accept-charset|accept-encoding|access-control-request-(?:headers|method|private-network)|connection|content-length|cookie2?|date|dnt|expect|host|keep-alive|origin|permissions-policy|referer|set-cookie|te|trailer|transfer-encoding|upgrade|user-agent|via|proxy-.*|sec-.*)$/i;
  const utf8b64 = s => btoa(Array.from(new TextEncoder().encode(s), b => String.fromCharCode(b)).join(""));
  const dec = s => { try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch { return s; } };
  const pct = s => { try { return decodeURIComponent(s); } catch { return s; } };
  const isLocal = h => /^(?:localhost|.*\.localhost|127(?:\.\d+){3}|\[::1\])$/i.test(h);

  function build(req, values) {
    const on = { ...req, query: req.query.filter(q => !q[2]), headers: req.headers.filter(h => !h[2]) };
    const missing = M.fill(M.toRaw(on), values).missing, notes = [], f = s => M.fill(s, values).text;
    if (missing.length) throw M.fail("missing", missing.join(", "));
    if (["CONNECT", "TRACE", "TRACK"].includes(req.method)) throw M.fail("method", req.method);
    const m = M.curlModel(req, values);
    let u;
    try { u = new URL(m.base); } catch { throw M.fail("url"); }
    if (!/^https?:$/.test(u.protocol)) throw M.fail("scheme", u.protocol);
    const qs = m.url.slice(m.base.length + 1);
    if (qs) u.search = u.search ? u.search + "&" + qs : qs;
    u.hash = "";

    const headers = [], locked = [], kind = m.bodyKind;
    for (const [k, v] of m.headers) {
      if (!TOKEN.test(k) || /[^\t\x20-\x7e\x80-\xff]/.test(v)) throw M.fail("header", k.slice(0, 60));
      if (LOCKED.test(k)) locked.push(k); else if (kind !== "multipart" || !/^content-type$/i.test(k)) headers.push([k, v]);
    }
    const has = name => headers.some(([k]) => k.toLowerCase() === name);
    if (u.username || u.password) {
      if (!has("authorization")) headers.push(["Authorization", "Basic " + utf8b64(pct(u.username) + ":" + pct(u.password))]);
      u.username = u.password = "";
    }
    if (locked.length) notes.push({ code: "locked", v: [...new Set(locked)].join(", ") });

    const filled = kind === "multipart" ? m.form.length : m.body;
    if (filled && ["GET", "HEAD"].includes(req.method)) throw M.fail("getBody", req.method);
    if (m.form.some(x => x[2])) throw M.fail("file");
    let body = null;
    if (kind === "form" && filled) body = req.body.text.split("&").filter(Boolean).map(p => { const e = p.indexOf("="); return e < 0 ? encodeURIComponent(f(dec(p))) : encodeURIComponent(f(dec(p.slice(0, e)))) + "=" + encodeURIComponent(f(dec(p.slice(e + 1)))); }).join("&");
    else if (kind !== "multipart" && filled) body = m.body;
    if (body !== null && !has("content-type")) headers.push(["Content-Type", kind === "json" ? "application/json" : kind === "form" ? "application/x-www-form-urlencoded" : "text/plain;charset=UTF-8"]);
    if (kind === "json" && body) try { JSON.parse(body); } catch { notes.push({ code: "json" }); }
    if (u.protocol === "http:" && !isLocal(u.hostname)) notes.push({ code: "plain" });
    return { method: req.method, url: u.href, origin: u.origin, headers, body, form: kind === "multipart" && filled ? m.form.map(([k, v]) => [k, v]) : null, write: !READ.includes(req.method), notes };
  }

  // Bytes → text by the declared charset; null = not text.
  function decode(bytes, type) {
    const cs = /charset\s*=\s*"?([^\s;"]+)/i.exec(type || "")?.[1] || "utf-8";
    let d;
    try { d = new TextDecoder(cs, { fatal: true }); } catch { d = new TextDecoder("utf-8", { fatal: true }); }
    try { const s = d.decode(bytes); return s.includes("\0") ? null : s; } catch { return null; }
  }
  return { build, decode };
})();

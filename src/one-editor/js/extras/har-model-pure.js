// Pure (node test, also runs in a Blob Worker): HAR 1.2 text → slim rows (method · status · type · size · time · waterfall offset), entry detail (headers, query, post data, decoded body), request model for cURL, masked copy for share links.
function harModelFactory(SECRET) {
  const TYPES = ["xhr", "doc", "js", "css", "img", "font", "media", "ws", "other"];
  const RES = { xhr: "xhr", fetch: "xhr", document: "doc", script: "js", stylesheet: "css", image: "img", font: "font", media: "media", websocket: "ws" };
  const MASK = "<hidden>";
  const arr = v => Array.isArray(v) ? v : [];
  const str = v => typeof v === "string" ? v : v == null ? "" : String(v);
  const num = v => typeof v === "number" && isFinite(v) ? v : -1;
  const pairs = list => arr(list).filter(x => x && typeof x === "object").map(x => [str(x.name), str(x.value)]);
  // Names are read as words: "authKey", "X-Session-Id", "user_pwd" match, "author" and "max_tokens" do not.
  const NAMES = /(?:^|_)(?:pwd|passwd|passcode|passphrase|credentials?|otp|cvv|cvc|jwt|auth|authentication|authorization)(?:_|$)|(?:^|_)(?:pass|pin)$|^sig$|^(?:x_)?session|(?:api|access|private|subscription|auth|shared|signing|encryption)_?key(?:_|$)/;
  const COUNTS = /^(?:max|min|total|prompt|completion|input|output|num|cached|reasoning)_(?:\w+_)?tokens$|^tokens?_(?:type|count|limit|usage)$/;
  const isSecret = k => { const w = k.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().replace(/[^a-z0-9]+/g, "_"); return !COUNTS.test(w) && (SECRET.test(k) || NAMES.test(w)); };

  function typeOf(e) {
    const r = RES[str(e._resourceType).toLowerCase()];
    if (r) return r;
    const m = str(e.response?.content?.mimeType).toLowerCase();
    if (/json|xml|protobuf|grpc|x-www-form/.test(m)) return "xhr";
    if (/html/.test(m)) return "doc";
    if (/javascript|ecmascript/.test(m)) return "js";
    if (/css/.test(m)) return "css";
    if (/^image\//.test(m)) return "img";
    if (/font|woff|ttf|otf/.test(m)) return "font";
    if (/^(?:audio|video)\//.test(m)) return "media";
    return "other";
  }

  function parse(text) {
    let o;
    try { o = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text); } catch (e) { throw Object.assign(new Error(e.message), { code: "json" }); }
    if (!o || typeof o !== "object" || !o.log || !Array.isArray(o.log.entries)) throw Object.assign(new Error("notHar"), { code: "notHar" });
    return o;
  }

  // → { rows, total ms, creator, version, notes: [code] }; rows keep the entry index i.
  function rows(o) {
    const list = o.log.entries, t = list.map(e => Date.parse(e?.startedDateTime)), t0 = Math.min(...t.filter(x => !isNaN(x)));
    let end = 0;
    const out = list.map((e, i) => {
      const req = e?.request || {}, res = e?.response || {}, url = str(req.url);
      let host = "", path = url;
      try { const u = new URL(url); host = u.host; path = u.pathname + u.search; } catch { /* keep raw */ }
      const start = isNaN(t[i]) || !isFinite(t0) ? 0 : t[i] - t0, time = Math.max(0, num(e?.time));
      end = Math.max(end, start + time);
      const c = res.content || {}, size = num(c.size) >= 0 ? c.size : num(res.bodySize);
      return { i, method: str(req.method).toUpperCase() || "GET", url, host, path, status: num(res.status) < 0 ? 0 : res.status, statusText: str(res.statusText), type: typeOf(e || {}),
        mime: str(c.mimeType).split(";")[0].trim(), size, time, start, wait: num(e?.timings?.wait), error: str(res._error) };
    });
    const notes = [];
    if (!list.length) notes.push("empty");
    const sized = list.filter(e => e?.response?.content?.size > 0);
    if (sized.length && sized.every(e => e.response.content.text === undefined)) notes.push("noBodies");
    return { rows: out, total: end, creator: str(o.log.creator?.name) + (o.log.creator?.version ? " " + o.log.creator.version : ""), version: str(o.log.version), notes };
  }

  const STATUS = { "2": s => s >= 200 && s < 300, "3": s => s >= 300 && s < 400, "4": s => s >= 400 && s < 500, "5": s => s >= 500, err: s => !s || s < 100 };
  // f: { q (text in method / URL / mime), status: "" | "2" | "3" | "4" | "5" | "err", type: "" | TYPES }.
  function filter(list, f = {}) {
    const q = str(f.q).trim().toLowerCase(), st = STATUS[f.status], ty = TYPES.includes(f.type) ? f.type : "";
    return list.filter(r => (!st || st(r.status)) && (!ty || r.type === ty) && (!q || (r.method + " " + r.url + " " + r.mime + " " + r.status).toLowerCase().includes(q)));
  }

  function b64bytes(b64) {
    const s = atob(b64.replace(/\s+/g, "")), u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }
  const toB64 = u => { let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  const textual = m => /^text\/|json|xml|javascript|ecmascript|css|html|svg|x-www-form-urlencoded|graphql|csv|yaml/i.test(m);
  const charset = m => /charset=["']?([\w.-]+)/i.exec(m)?.[1] || "utf-8";
  // → { text, unknown? } (a charset TextDecoder does not know is read as UTF-8).
  function decode(bytes, mime) { try { return { text: new TextDecoder(charset(mime)).decode(bytes) }; } catch { return { text: new TextDecoder().decode(bytes), unknown: charset(mime) }; } }

  // Response body → { mime, text?, b64?, size, json?, image?, binary?, missing? }; base64 text bodies are decoded, JSON pretty-printed.
  function body(content) {
    const c = content || {}, mime = str(c.mimeType), size = num(c.size), enc = str(c.encoding).toLowerCase();
    if (typeof c.text !== "string") return { mime, size, missing: true };
    const image = /^image\//i.test(mime), out = { mime, size: size >= 0 ? size : c.text.length };
    if (enc === "base64") {
      if (image || !textual(mime)) return { ...out, b64: c.text.replace(/\s+/g, ""), image, binary: !image };
      try { const d = decode(b64bytes(c.text), mime); out.text = d.text; if (d.unknown) out.charset = d.unknown; } catch { return { ...out, b64: c.text, binary: true }; }
    } else out.text = c.text;
    if (image) out.image = true;
    if (/json/i.test(mime) || /^\s*[{[]/.test(out.text)) try { out.text = JSON.stringify(JSON.parse(out.text), null, 2); out.json = true; } catch { /* not JSON */ }
    return out;
  }

  // Entry i → detail shown when a row opens (headers, cookies, query, post data, response body, timings).
  function detail(o, i) {
    const e = o.log.entries[i] || {}, req = e.request || {}, res = e.response || {}, p = req.postData;
    return { i, method: str(req.method).toUpperCase() || "GET", url: str(req.url), httpVersion: str(req.httpVersion), status: num(res.status), statusText: str(res.statusText),
      reqHeaders: pairs(req.headers), resHeaders: pairs(res.headers), query: pairs(req.queryString), reqCookies: pairs(req.cookies), resCookies: pairs(res.cookies),
      post: p && typeof p === "object" ? { mime: str(p.mimeType), text: typeof p.text === "string" ? p.text : null, params: pairs(p.params) } : null,
      body: body(res.content), timings: Object.fromEntries(Object.entries(e.timings || {}).filter(([, v]) => typeof v === "number" && v >= 0)), server: str(e.serverIPAddress) };
  }

  // Detail → request model of CurlConv / CurlGen (no HTTP/2 pseudo headers, no Content-Length); mask ⇒ secret values become <hidden>.
  function request(d, mask) {
    const v = (k, x) => mask && isSecret(k) ? MASK : x;
    const hv = (k, x) => mask && !isSecret(k) && /^https?:\/\//i.test(x) ? maskUrl(x) : v(k, x);
    const headers = d.reqHeaders.filter(([k]) => k && k[0] !== ":" && !/^(content-length|host|connection|accept-encoding)$/i.test(k)).map(([k, x]) => [k, hv(k, x)]);
    let url = d.url;
    try { const u = new URL(d.url); if (mask) for (const k of [...u.searchParams.keys()]) if (isSecret(k)) u.searchParams.set(k, MASK); url = u.href; } catch { /* keep raw */ }
    const q = url.indexOf("?"), base = q < 0 ? url : url.slice(0, q), query = q < 0 ? [] : [...new URLSearchParams(url.slice(q + 1))];
    const p = d.post, form = [];
    let bodyText = null;
    if (p) {
      if (p.text != null) bodyText = p.text;
      else if (p.params.length) { if (/multipart/i.test(p.mime)) p.params.forEach(([k, x]) => form.push([k, v(k, x), false])); else bodyText = p.params.map(([k, x]) => encodeURIComponent(k) + "=" + encodeURIComponent(v(k, x))).join("&"); }
      if (mask && bodyText != null) bodyText = maskBody(bodyText, p.mime);
    }
    const json = bodyText != null && (/json/i.test(p?.mime) || /^\s*[{[]/.test(bodyText)) && (() => { try { return JSON.stringify(JSON.parse(bodyText), null, 2); } catch { return null; } })();
    return { method: d.method, url, base, query, headers, body: form.length ? null : bodyText, form, notes: [], bodyKind: form.length ? "multipart" : bodyText == null ? "" : json ? "json" : /x-www-form-urlencoded/i.test(p?.mime) ? "form" : "text", pretty: json || bodyText };
  }

  // JSON (keys) and urlencoded (names) bodies: secret values → <hidden>; other text unchanged.
  function maskJson(v) {
    if (Array.isArray(v)) return v.map(maskJson);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, isSecret(k) && (typeof x === "string" || typeof x === "number") ? MASK : maskJson(x)]));
    return v;
  }
  function maskBody(t, mime) {
    if (/json/i.test(mime) || /^\s*[{[]/.test(t)) { try { return JSON.stringify(maskJson(JSON.parse(t)), null, /\n/.test(t) ? 2 : 0); } catch { /* not JSON */ } }
    if (/x-www-form-urlencoded/i.test(mime) || /^[^\s=&]+=[^\s&]*(?:&[^\s=&]+=[^\s&]*)*$/.test(t)) return t.split("&").map(kv => { const e = kv.indexOf("="), k = decodeURIComponent((e < 0 ? kv : kv.slice(0, e)).replace(/\+/g, " ")); return e >= 0 && isSecret(k) ? kv.slice(0, e + 1) + MASK : kv; }).join("&");
    return t;
  }
  // Location / Referer / Origin carry a URL: its secret query fields are masked like the request URL.
  const maskPairs = list => arr(list).map(x => x && typeof x === "object" ? isSecret(str(x.name)) ? { ...x, value: MASK } : /^https?:\/\//i.test(str(x.value)) ? { ...x, value: maskUrl(str(x.value)) } : x : x);
  const maskCookies = list => arr(list).map(x => x && typeof x === "object" ? { ...x, value: MASK } : x);
  function maskUrl(u) { try { const x = new URL(u); let hit = false; for (const k of [...x.searchParams.keys()]) if (isSecret(k)) { x.searchParams.set(k, MASK); hit = true; } return hit ? x.href : u; } catch { return u; } }

  // Whole HAR with secret headers / every cookie / secret query + body fields replaced: what a share link may carry.
  function masked(o) {
    const log = { ...o.log, entries: o.log.entries.map(e => {
      if (!e || typeof e !== "object") return e;
      const req = { ...(e.request || {}) }, res = { ...(e.response || {}) };
      req.url = maskUrl(str(req.url));
      req.headers = maskPairs(req.headers); req.queryString = maskPairs(req.queryString); req.cookies = maskCookies(req.cookies);
      res.headers = maskPairs(res.headers); res.cookies = maskCookies(res.cookies);
      if (req.postData && typeof req.postData === "object") req.postData = { ...req.postData, params: maskPairs(req.postData.params), ...(typeof req.postData.text === "string" ? { text: maskBody(req.postData.text, str(req.postData.mimeType)) } : {}) };
      const c = res.content, mime = str(c?.mimeType);
      if (c && typeof c.text === "string") {
        if (str(c.encoding).toLowerCase() !== "base64") res.content = { ...c, text: maskBody(c.text, mime) };
        else if (textual(mime)) { try { const t = new TextDecoder().decode(b64bytes(c.text)), m = maskBody(t, mime); if (m !== t) res.content = { ...c, text: toB64(new TextEncoder().encode(m)) }; } catch { /* keep the original bytes */ } }
      }
      if (str(res.redirectURL)) res.redirectURL = maskUrl(res.redirectURL);
      return { ...e, request: req, response: res };
    }) };
    return JSON.stringify({ ...o, log }, null, 2) + "\n";
  }

  const size = n => n < 0 ? "" : n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB";
  const ms = n => n < 1000 ? Math.round(n) + " ms" : (n / 1000).toFixed(2) + " s";
  // Plain text table of the rows (URL query secrets masked unless hide is false): the text of the result tab.
  function table(list, hide = true) {
    const head = ["#", "Method", "Status", "Type", "Size", "Time", "URL"].join("\t");
    return [head, ...list.map(r => [r.i + 1, r.method, r.status || "—", r.type, size(r.size), ms(r.time), hide ? maskUrl(r.url) : r.url].join("\t"))].join("\n") + "\n";
  }

  return { TYPES, MASK, parse, rows, filter, detail, request, masked, table, size, ms, maskBody, maskUrl, isSecret, b64bytes };
}

// Worker / page handlers around one parsed HAR (kept while the text is the same): load → rows, detail(i), masked text.
function harWorkerHandlers(Har) {
  let last = null, o = null;
  return {
    load(d) { if (d.text !== last || !o) { o = null; o = Har.parse(d.text); last = d.text; } return Har.rows(o); },
    detail(d) { if (!o) throw new Error("not loaded"); return Har.detail(o, d.i); },
    masked() { if (!o) throw new Error("not loaded"); return Har.masked(o); },
  };
}

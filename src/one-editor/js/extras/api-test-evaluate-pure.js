// API Test Studio, pure (node test): a response from HAR / raw HTTP text / a bare body; expectations → pass · fail · skip (missing information is never a pass or a fail); two responses compared; masking of what is shown. No script is ever run.
const ApiEval = (() => {
  const OPS = ["exists", "absent", "eq", "ne", "has", "gt", "lt", "count"], HIDE = "<hidden>", HITS = 100000;
  const VOLATILE = /^(?:date|age|etag|expires|last-modified|set-cookie|x-request-id|x-trace-id|x-correlation-id|traceparent|cf-ray|x-amz-.*|server-timing|via)$/i;
  const JWT = /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{6,}|\b(?:sk-[\w-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})/g;
  const str = v => typeof v === "string" ? v : "";

  // "HTTP/1.1 200 OK" + headers + body (curl -i; the last block after redirects / 100 Continue), else the text is the body and the rest is unknown.
  function parseResponse(text) {
    let s = text.replace(/^\uFEFF/, "");
    const r = { status: null, statusText: "", headers: null, body: null, time: null };
    for (let m; (m = /^\s*HTTP\/[\d.]+[ \t]+(\d{3})[ \t]*([^\r\n]*)(?:\r?\n|$)/.exec(s));) {
      s = s.slice(m[0].length);
      const end = /^(?:[^\r\n]+(?:\r?\n|$))*/.exec(s)[0];
      r.status = +m[1]; r.statusText = m[2].trim();
      r.headers = end.split(/\r?\n/).map(l => /^([^:\s]+)\s*:\s*(.*)$/.exec(l)).filter(Boolean).map(h => [h[1], h[2].trim()]);
      s = s.slice(end.length).replace(/^\r?\n/, "");
    }
    r.body = r.status !== null && !s ? null : s;
    return r;
  }

  // Entry i of a parsed HAR; whatever the file leaves out stays null.
  function fromHar(o, i) {
    const e = o.log.entries[i] || {}, res = e.response || {}, c = res.content || {}, list = Array.isArray(res.headers) ? res.headers : null;
    let body = typeof c.text === "string" ? c.text : null;
    if (body !== null && str(c.encoding).toLowerCase() === "base64") try { body = new TextDecoder("utf-8", { fatal: true }).decode(HarModel.b64bytes(body)); } catch { body = null; }
    return { status: res.status > 0 ? res.status : null, statusText: str(res.statusText), headers: list && list.filter(h => h && typeof h.name === "string").map(h => [h.name, String(h.value ?? "")]), body, time: typeof e.time === "number" && e.time >= 0 && isFinite(e.time) ? e.time : null };
  }

  // HAR rows answering a request: same method, same path ({{x}} = any segment), the same query first.
  const segs = p => p.split(/[?#]/)[0].split("/").filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } });
  function match(method, url, query, rows) {
    const plain = url.replace(/^[a-z][\w+.-]*:\/\/[^/]*/i, ""), open = /^\{\{/.test(plain), want = segs(plain).slice(open ? 1 : 0), any = s => /\{\{/.test(s);
    const hit = rows.filter(r => { if (r.method !== method) return false; const p = segs(r.path || r.url), off = p.length - want.length; return (open ? off >= 0 : !off) && want.every((s, i) => any(s) || s === p[i + off]); });
    const same = hit.filter(r => { const q = ApiModel.readQuery((r.url.split("?")[1] || "").split("#")[0]); return query.every(([k, v]) => q.some(x => x[0] === k && (any(v) || x[1] === v))); });
    return same.length ? same : hit;
  }

  const ast = new WeakMap();
  // → AST, or null when the body is not strict JSON.
  function json(r) {
    if (ast.has(r)) return ast.get(r);
    let n = null;
    try { JSON.parse(r.body); n = JsonTool.parse(r.body).ast; } catch { /* not JSON */ }
    ast.set(r, n);
    return n;
  }
  const show = n => n.t === "str" ? n.v : n.t === "num" ? n.raw : n.t === "lit" ? n.v : JsonTool.stringify(n, "");
  const digits = s => s.replace(/[eE].*$/, "").replace(/\D/g, "").replace(/^0+/, "").length;
  const NUM = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
  function same(n, want) {
    if (n.t === "str") return want === n.v || want === JSON.stringify(n.v);
    if (n.t === "num") return want === n.raw || NUM.test(want) && digits(want) <= 15 && digits(n.raw) <= 15 && Number(want) === Number(n.raw);
    if (n.t === "lit") return want === n.v;
    try { JSON.parse(want); return JsonTool.stringify(JsonTool.parse(want).ast, "") === show(n); } catch { return false; }
  }

  // Exact compare of plain decimals (ids over 2^53); exponents fall back to doubles.
  function order(a, b) {
    if (/e/i.test(a + b)) return Number(a) - Number(b);
    const f = Math.max(...[a, b].map(s => (s.split(".")[1] || "").length)), big = s => { const [i, d = ""] = s.split("."); return BigInt(i + d.padEnd(f, "0")); }, x = big(a), y = big(b);
    return x < y ? -1 : x > y ? 1 : 0;
  }
  // x: expectation with variables filled in; values: what must not show; validate(schema, data) → [message]. → { state, code, v, at? }.
  function evaluate(x, r, validate, values = []) {
    const skip = (code, v = "") => ({ state: "skip", code, v }), res = (ok, code, v = "", at = "") => ({ state: ok ? "pass" : "fail", code, v, at });
    if (!r) return skip("noResponse");
    if (x.type === "status") {
      const list = x.value.split(/[\s,|]+/).filter(Boolean);
      if (!list.length || !list.every(s => /^[1-5](?:\d\d|xx)$/i.test(s))) return skip("badStatus", x.value);
      return r.status === null ? skip("noStatus") : res(list.some(s => /xx$/i.test(s) ? s[0] === String(r.status)[0] : +s === r.status), "status", String(r.status));
    }
    if (x.type === "time") return !(x.max > 0) ? skip("badTime") : r.time === null ? skip("noTime") : res(r.time <= x.max, "time", String(Math.round(r.time * 10) / 10));
    if (r.body === null) return skip("noBody");
    if (x.type === "schema") {
      let schema = x.schema;
      if (typeof schema === "string") try { schema = JSON.parse(schema); } catch (e) { return skip("badSchema", schema.trim() ? e.message : ""); }
      if (schema === null || !["object", "boolean"].includes(typeof schema) || Array.isArray(schema)) return skip("badSchema");
      if (!json(r)) return res(false, "notJson");
      try { const bad = validate(schema, JSON.parse(r.body)); return res(!bad.length, "schema", bad.slice(0, 3).join(" · ") + (bad.length > 3 ? " …+" + (bad.length - 3) : "")); } catch (e) { return skip("badSchema", e.message); }
    }
    let hits;
    try { JsonPath.compile(x.path); } catch (e) { return skip("badPath", e.message); }
    if (x.op === "count" && !/^\d+$/.test(x.value.trim()) || ["gt", "lt"].includes(x.op) && !NUM.test(x.value.trim())) return skip("badNumber", x.value);
    const n = json(r);
    if (!n) return res(false, "notJson");
    try { hits = JsonPath.query(n, x.path, HITS + 1); } catch (e) { return skip("badPath", e.message); }
    if (hits.length > HITS && !["exists", "absent"].includes(x.op)) return skip("tooMany", String(HITS));
    if (x.op === "exists" || x.op === "absent") return res(!hits.length === (x.op === "absent"), "matches", String(hits.length));
    if (x.op === "count") return res(hits.length === +x.value, "matches", String(hits.length));
    if (!hits.length) return res(false, "matches", "0");
    const w = x.value, ok = h => x.op === "eq" ? same(h, w) : x.op === "ne" ? !same(h, w) : x.op === "has" ? show(h).includes(w) : h.t === "num" && (x.op === "gt" ? order(h.raw, w.trim()) > 0 : order(h.raw, w.trim()) < 0);
    const bad = hits.find(h => !ok(h.node));
    const at = bad || hits[0];
    const path = JsonPath.pathText(at.path);
    return res(!bad, "value", on() && secretPath(path) ? HIDE : hideBody(show(at.node), values).slice(0, 200), path);
  }

  // Two responses → { status, time, headers: [{ k, a, b, noisy }] (differences only), body: { kind, diffs?, same?, more? } }; null = one side does not have it.
  function compare(a, b) {
    const two = k => a[k] === null || b[k] === null ? null : { a: a[k], b: b[k], same: a[k] === b[k] }, group = l => { const m = new Map(); for (const [k, v] of l) { const x = k.toLowerCase(); m.set(x, m.has(x) ? m.get(x) + "\n" + v : v); } return m; };
    let headers = null, body = null;
    if (a.headers && b.headers) { const x = group(a.headers), y = group(b.headers); headers = [...new Set([...x.keys(), ...y.keys()])].filter(k => x.get(k) !== y.get(k)).map(k => ({ k, a: x.get(k) ?? null, b: y.get(k) ?? null, noisy: VOLATILE.test(k) })); }
    if (a.body !== null && b.body !== null) { const x = json(a), y = json(b); body = x && y ? { kind: "json", diffs: JsonDiff.compare(Val.fromAst(x), Val.fromAst(y), 301) } : { kind: "text", same: a.body === b.body }; if (body.diffs?.length > 300) { body.diffs.length = 300; body.more = true; } }
    return { status: two("status"), time: two("time"), headers, body };
  }

  // Text for the screen, reports and links: the values typed for this session, token shapes and secret fields replaced.
  const on = () => typeof DataMasking === "undefined" || DataMasking.on();
  const secretPath = p => HarModel.isSecret(/([\w-]+)["'\]]*(?:\[\d+\])*$/.exec(p)?.[1] || "");
  function hide(s, values = [], path = "") {
    if (!on()) return s;
    if (path && secretPath(path)) return HIDE;
    let out = s;
    for (const v of values) if (v && v.length >= 4) out = out.split(v).join(HIDE);
    return out.replace(JWT, HIDE);
  }
  const put = (k, v) => /^\s*(?:\w+\s+)?\{\{[^{}]+\}\}\s*$/.test(v) ? v : HIDE;
  const hideBody = (s, values) => !on() ? s : hide(SecretText.scan(s, HarModel.isSecret, put), values);
  const hideHeader = (k, v, values) => !on() ? v : HarModel.isSecret(k) ? HIDE : hide(SecretText.url(v, HarModel.isSecret, put), values);

  // Any text tab used as a response: header lines and body.
  const hideRaw = (s, values) => { if (!on()) return s; const cut = /^\s*HTTP\/[\d.]+ /.test(s) ? s.search(/\r?\n\r?\n/) : 0, head = cut < 0 ? s : s.slice(0, cut), body = cut < 0 ? "" : s.slice(cut); return head.split("\n").map(l => { const m = /^([^:\s]+)(\s*:\s*)(.*?)(\r?)$/.exec(l); return m ? m[1] + m[2] + hideHeader(m[1], m[3], values) + m[4] : l; }).join("\n") + hideBody(body, values); };

  return { OPS, HIDE, HITS, hideRaw, parseResponse, fromHar, match, evaluate, compare, hide, hideBody, hideHeader, secretPath, json };
})();

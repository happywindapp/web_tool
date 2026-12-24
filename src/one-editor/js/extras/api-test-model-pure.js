// API Test Studio, pure (node test): the *.api.json collection { oneEditorApi, name, secrets, environments, requests }; credentials → {{variables}} before anything is written; variables; request ⇄ raw text; request → model of CurlGen.
const ApiModel = (() => {
  const VERSION = 1, MAX = { requests: 500, rows: 200, envs: 20, expects: 50 }, KINDS = ["", "json", "form", "text", "multipart"];
  const TOP = ["oneEditorApi", "name", "secrets", "environments", "requests"], REQ = ["id", "name", "folder", "method", "url", "query", "headers", "body", "source", "expect"];
  const str = v => typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "";
  const line = v => str(v).replace(/[\r\n]+/g, " ");
  const obj = v => v && typeof v === "object" && !Array.isArray(v) ? v : {};
  // Names from a file become object keys: "__proto__", "constructor"… are never taken.
  const free = k => !(k in Object.prototype), map = () => Object.create(null);
  const arr = v => Array.isArray(v) ? v : [];
  const isSecret = k => HarModel.isSecret(k);
  const VAR = /\{\{\s*([^{}\s]+)\s*\}\}/g, NAME = /^[^{}\s"\\]{1,100}$/;
  const fail = (code, v) => Object.assign(new Error(code), { code, v });

  // Rows are [name, value, off?]: order and repeated names are kept.
  const rows = (list, one) => arr(list).filter(Array.isArray).slice(0, MAX.rows).map(r => { const x = [one(r[0]), one(r[1])]; if (r[2]) x.push(1); return x; });
  // Query text ⇄ rows; {{variables}} are never encoded.
  const dec = s => { try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch { return s; } };
  const enc = s => s.split(/(\{\{[^{}]*\}\})/).map((p, i) => i % 2 ? p : encodeURIComponent(p)).join("");
  const readQuery = s => s.split("&").filter(Boolean).map(p => { const e = p.indexOf("="); return e < 0 ? [dec(p), ""] : [dec(p.slice(0, e)), dec(p.slice(e + 1))]; });
  const queryText = list => list.filter(r => !r[2]).map(([k, v]) => enc(k) + (v !== "" ? "=" + enc(v) : "")).join("&");
  const fullUrl = r => { const q = queryText(r.query); return r.url + (q ? "?" + q : ""); };

  function expects(list) {
    return arr(list).map(obj).slice(0, MAX.expects).map(x => x.type === "status" ? { type: "status", value: line(x.value) }
      : x.type === "json" ? { type: "json", path: line(x.path), op: ApiEval.OPS.includes(x.op) ? x.op : "exists", value: str(x.value) }
      : x.type === "schema" ? { type: "schema", schema: x.schema && typeof x.schema === "object" || typeof x.schema === "boolean" ? x.schema : str(x.schema) }
      : x.type === "time" ? { type: "time", max: Number(x.max) || 0 } : null).filter(Boolean);
  }
  // A raw multipart body (HAR, "Copy as cURL") → [name, value, is a file?] rows, or null.
  function multipart(t) {
    const m = /^\s*(--[^\r\n]{1,200})\r?\n/.exec(t);
    if (!m || !/^content-disposition:\s*form-data/im.test(t.slice(0, 4000))) return null;
    return t.split(m[1]).slice(1).filter(p => !/^--\s*$/.test(p)).map(p => { const cut = /\r?\n\r?\n/.exec(p), head = cut ? p.slice(0, cut.index) : p, val = cut ? p.slice(cut.index + cut[0].length).replace(/\r?\n$/, "") : "", file = /;\s*filename="([^"\r\n]*)"/i.exec(head); return [/;\s*name="([^"\r\n]*)"/i.exec(head)?.[1] || "", file ? file[1] : val, ...(file ? [1] : [])]; });
  }
  function request(x, id) {
    const raw = obj(x.body), parts = raw.kind !== "multipart" && typeof raw.text === "string" ? multipart(raw.text) : null;
    if (parts) x = { ...x, headers: arr(x.headers).filter(h => !/^content-type$/i.test(arr(h)[0])), body: { kind: "multipart", form: parts } };
    const url = line(x.url).trim(), q = url.search(/[?#]/), b = obj(x.body), kind = KINDS.includes(b.kind) ? b.kind : "";
    return { id, name: line(x.name).slice(0, 200), folder: line(x.folder).slice(0, 300), method: /^[A-Za-z]{1,20}$/.test(str(x.method)) ? x.method.toUpperCase() : "GET", url: q < 0 ? url : url.slice(0, q),
      query: [...(q >= 0 && url[q] === "?" ? readQuery(url.slice(q + 1).split("#")[0]) : []), ...rows(x.query, str)].slice(0, MAX.rows), headers: rows(x.headers, line).filter(r => r[0]),
      body: { kind, text: kind && kind !== "multipart" ? str(b.text) : "", form: kind === "multipart" ? arr(b.form).filter(Array.isArray).slice(0, MAX.rows).map(r => [str(r[0]), str(r[1]), ...(r[2] ? [1] : [])]) : [] }, source: line(x.source).slice(0, 20), expect: expects(x.expect) };
  }
  // Anything → a collection with only known fields; `lost` names the fields that were ignored.
  function clean(o) {
    const x = obj(o), ids = new Set(), names = new Set(), lost = new Set(Object.keys(x).filter(k => !TOP.includes(k)));
    const requests = arr(x.requests).map(obj).slice(0, MAX.requests).map(r => {
      Object.keys(r).forEach(k => REQ.includes(k) || lost.add(k));
      let id = str(r.id).slice(0, 40), n = 1;
      while (!id || !free(id) || ids.has(id)) id = "r" + n++;
      ids.add(id);
      return request(r, id);
    });
    const environments = arr(x.environments).map(obj).slice(0, MAX.envs).map((e, i) => {
      const own = line(e.name).trim().slice(0, 80), base = own && free(own) ? own : "Env " + (i + 1); let name = base, n = 2;
      while (names.has(name)) name = base + " " + n++;
      names.add(name);
      return { name, vars: Object.fromEntries(Object.entries(obj(e.vars)).filter(([k]) => NAME.test(k) && free(k)).slice(0, MAX.rows).map(([k, v]) => [k, str(v)])) };
    });
    if (!environments.length) environments.push({ name: "Default", vars: {} });
    return { coll: { name: line(x.name).slice(0, 200), secrets: [...new Set(arr(x.secrets).filter(s => typeof s === "string" && NAME.test(s) && free(s)))].slice(0, MAX.rows), environments, requests }, lost: [...lost], cut: arr(x.requests).length > MAX.requests || arr(x.environments).length > MAX.envs || arr(x.secrets).length > MAX.rows || arr(x.environments).some(e => Object.keys(obj(obj(e).vars)).length > MAX.rows)
      || arr(x.requests).map(obj).some(r => [r.query, r.headers, obj(r.body).form].some(l => arr(l).length > MAX.rows) || arr(r.expect).length > MAX.expects) };
  }

  const isApi = text => /^\uFEFF?\s*\{\s*"oneEditorApi"\s*:/.test(text.slice(0, 200));
  function parse(text) {
    let o;
    try { o = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text); } catch (e) { throw fail("json", e.message); }
    if (!(o?.oneEditorApi >= 1)) throw fail("notApi");
    if (o.oneEditorApi > VERSION) throw fail("newer");
    return clean(o);
  }
  // Two-space JSON with each row on one line.
  function text(coll) {
    const { name, secrets, environments, requests } = coll;
    const slim = requests.map(r => ({ id: r.id, name: r.name, ...(r.folder ? { folder: r.folder } : {}), method: r.method, url: r.url, query: r.query, headers: r.headers, ...(r.body.kind ? { body: r.body.kind === "multipart" ? { kind: r.body.kind, form: r.body.form } : { kind: r.body.kind, text: r.body.text } } : {}), ...(r.source ? { source: r.source } : {}), expect: r.expect }));
    return JSON.stringify({ oneEditorApi: VERSION, name, secrets, environments, requests: slim }, null, 2).replace(/\[\n\s+((?:"(?:[^"\\]|\\.)*"|\d+)(?:,\n\s+(?:"(?:[^"\\]|\\.)*"|\d+))*)\n\s+\]/g, (m, x) => "[" + x.replace(/,\n\s+/g, ", ") + "]") + "\n";
  }

  // ---- credentials ----
  const SCHEME = /^(Bearer|Basic|Token|Digest|ApiKey|JWT)\s+(.+)$/i, ONLY = /^\s*\{\{[^{}]+\}\}\s*$/, HIDDEN = /^(?:<hidden>|<redacted>|\[redacted\]|[•*]{3,}|)$/i;
  const TOKENS = /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{6,}|\b(?:sk-[\w-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16})/g;
  const camel = k => k.replace(/^x-/i, "").replace(/[^A-Za-z0-9]+(.)?/g, (m, c) => (c || "").toUpperCase()).replace(/^[A-Z]+(?=[A-Z][a-z]|$)|^[A-Z]/, m => m.toLowerCase()).replace(/^(?=\d|$)/, "secret");

  // known: values already typed for this environment { name: value } → { coll, found: { name: value }, n = values taken out }. Nothing literal is left in coll.
  function strip(source, known = {}) {
    const coll = structuredClone(source), found = map(), used = new Set([...coll.secrets, ...coll.environments.flatMap(e => Object.keys(e.vars))]);
    let n = 0;
    const take = (base, value) => {
      if (HIDDEN.test(value)) { if (!coll.secrets.includes(base)) coll.secrets.push(base); return "{{" + base + "}}"; }
      n++;
      const had = Object.keys(found).find(k => found[k] === value) || coll.secrets.find(k => known[k] === value);
      if (had) return "{{" + had + "}}";
      let name = base;
      for (let i = 2; found[name] !== undefined || used.has(name) && !(coll.secrets.includes(name) && !known[name]); i++) name = base + i;
      used.add(name); found[name] = value;
      if (!coll.secrets.includes(name)) coll.secrets.push(name);
      return "{{" + name + "}}";
    };
    const scan = s => s.replace(TOKENS, m => take("token", m));
    const secret = (k, v) => {
      if (ONLY.test(v)) return v;
      const m = SCHEME.exec(v), auth = /authorization/i.test(k);
      if (m) return ONLY.test(m[2]) ? v : m[1] + " " + take(/^basic$/i.test(m[1]) ? "basicAuth" : auth ? "token" : camel(k), m[2]);
      return take(auth ? "token" : camel(k), v);
    };
    const inUrl = v => SecretText.url(v, isSecret, secret), body = v => scan(SecretText.scan(v, isSecret, secret));
    const pair = (k, v) => isSecret(k) || /^key$/i.test(k) && v.length >= 16 && !ONLY.test(v) ? secret(k, v) : scan(/^\s*[{[]/.test(v) ? SecretText.scan(v, isSecret, secret) : inUrl(v));
    const row = r => { r[1] = pair(r[0], r[1]); };
    for (const r of coll.requests) {
      r.url = scan(inUrl(r.url)); r.query.forEach(row); r.headers.forEach(row);
      r.body.form.forEach(f => { if (!f[2]) row(f); });
      const b = r.body;
      if (b.kind === "form") b.text = b.text.split("&").map(p => { const e = p.indexOf("="), k = dec(e < 0 ? p : p.slice(0, e)); if (e < 0) return p; const v = dec(p.slice(e + 1)), t = pair(k, v); return t === v ? p : p.slice(0, e + 1) + enc(t); }).join("&");
      else if (b.text) b.text = body(b.text);
      for (const x of r.expect) if (x.type === "json" && x.value && !["count", "exists", "absent"].includes(x.op)) { const last = /([\w-]+)['"\]]*$/.exec(x.path)?.[1] || ""; x.value = isSecret(last) ? secret(last, x.value) : body(x.value); }
    }
    const env = map();
    for (const e of coll.environments) for (const [k, v] of Object.entries(e.vars)) {
      const declared = coll.secrets.includes(k);
      TOKENS.lastIndex = 0;
      if (!declared && !isSecret(k) && !TOKENS.test(v) && SecretText.url(v, isSecret, (k, x) => ONLY.test(x) ? x : "") === v) continue;
      if (!declared) coll.secrets.push(k);
      if (!HIDDEN.test(v)) { (env[e.name] ??= map())[k] = v; n++; }
      delete e.vars[k];
    }
    TOKENS.lastIndex = 0;
    // The same value written anywhere else (a name, a path, an expectation) goes too; whole words only, never part of a longer id.
    const all = [...Object.entries(found), ...Object.entries(known), ...Object.values(env).flatMap(Object.entries)].filter(([, v]) => v && v.length >= 6 && !/^[\d.]+$/.test(v)).sort((a, b) => b[1].length - a[1].length).map(([k, v]) => [k, v, new RegExp("(?<![A-Za-z0-9])" + v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![A-Za-z0-9])", "g")]);
    if (!all.length) return { coll, found, env, n };
    const sub = v => typeof v === "string" ? all.reduce((s, [k, x, re]) => s.includes(x) ? s.replace(re, () => { n++; return "{{" + k + "}}"; }) : s, v) : Array.isArray(v) ? v.map(sub) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sub(x)])) : v;
    return { coll: { ...coll, name: sub(coll.name), requests: coll.requests.map(r => ({ ...sub(r), id: r.id })), environments: coll.environments.map(e => ({ name: e.name, vars: sub(e.vars) })) }, found, env, n };
  }

  // ---- variables ----
  const used = v => [...new Set([...JSON.stringify(v).matchAll(VAR)].map(m => m[1]))];
  // values: Map or object; a value may hold other variables. → { text, missing }.
  function fill(s, values, depth = 0) {
    const missing = [];
    const out = s.replace(VAR, (m, k) => { const v = Object.hasOwn(values, k) ? values[k] : ""; if (v === "" || depth > 4) { missing.push(k); return m; } const r = fill(v, values, depth + 1); missing.push(...r.missing); return r.text; });
    return { text: out, missing: [...new Set(missing)] };
  }

  // ---- raw text ----
  const oneLine = s => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n"), manyLines = s => s.replace(/\\(n|\\)/g, (m, c) => c === "n" ? "\n" : "\\");
  function toRaw(r) {
    const head = [r.method + " " + fullUrl(r), ...r.query.filter(q => q[2]).map(q => "# ?" + enc(q[0]) + "=" + enc(q[1])), ...r.headers.map(h => (h[2] ? "# " : "") + h[0] + ": " + h[1])];
    const body = r.body.kind === "multipart" ? r.body.form.map(([k, v, f]) => k + "=" + (f ? "@" : "") + oneLine(v)).join("\n") : r.body.text;
    return head.join("\n") + "\n" + (body ? "\n" + body : "");
  }
  // First word only: the rest of a mistyped line may be a token.
  const hint = s => { const w = s.trim().split(/[\s=?]/)[0]; return w.slice(0, 40) + (s.trim().length > Math.min(w.length, 40) ? " …" : ""); };
  // Raw text → the edited fields (method, url, query, headers, body); the rest of the request stays.
  function fromRaw(raw, prev) {
    const s = raw.replace(/\r\n?/g, "\n").replace(/^\s*\n/, ""), cut = s.search(/\n[ \t]*\n/), head = (cut < 0 ? s : s.slice(0, cut)).split("\n"), body = cut < 0 ? "" : s.slice(cut).replace(/^\n[ \t]*\n/, "");
    const m = /^\s*([A-Za-z]{1,20})\s+(\S.*?)(?:\s+HTTP\/[\d.]+)?\s*$/.exec(head[0] || "");
    if (!m) throw fail("raw", hint(head[0] || ""));
    const query = [], headers = [];
    for (const l of head.slice(1)) {
      const off = /^#\s*/.exec(l), t = off ? l.slice(off[0].length) : l, h = /^([^:\s]+)\s*:\s*(.*)$/.exec(t);
      if (off && t[0] === "?") query.push(...readQuery(t.slice(1)).map(q => [...q, 1])); else if (h) headers.push(off ? [h[1], h[2].trim(), 1] : [h[1], h[2].trim()]); else if (!off && t.trim()) throw fail("rawHeader", hint(t));
    }
    const type = headers.find(h => !h[2] && /^content-type$/i.test(h[0]))?.[1] || "", multi = prev.body.kind === "multipart" || /multipart\/form-data/i.test(type);
    const kind = !body ? "" : multi ? "multipart" : /x-www-form-urlencoded/i.test(type) || !type && prev.body.kind === "form" && /^[^\s=&]+=/.test(body) ? "form" : !type && prev.body.kind === "text" ? "text" : /json/i.test(type) || /^\s*[{[]/.test(body) ? "json" : "text";
    const form = kind === "multipart" && !multipart(body) ? body.split("\n").filter(Boolean).map(l => { const e = l.indexOf("="), k = e < 0 ? l : l.slice(0, e), v = e < 0 ? "" : l.slice(e + 1); return v[0] === "@" ? [k, manyLines(v.slice(1)), 1] : [k, manyLines(v)]; }) : [];
    return request({ ...prev, method: m[1], url: m[2], query, headers, body: multipart(body) ? { kind: "text", text: body } : { kind, text: body, form } }, prev.id);
  }

  // One environment's plain variables filled in, secrets left as {{name}}: what generated code may show.
  function curlModel(r, values) {
    const f = s => fill(s, values).text, rowsOf = l => l.filter(x => !x[2]).map(([k, v]) => [f(k), f(v)]), query = rowsOf(r.query), base = f(r.url), text = f(r.body.text), kind = r.body.kind, qs = queryText(query);
    let pretty = text;
    if (kind === "json") try { JSON.parse(text); pretty = JsonTool.stringify(JsonTool.parse(text).ast, "  "); } catch { /* not JSON: as typed */ }
    return { method: r.method, url: base + (qs ? "?" + qs : ""), base, query, headers: rowsOf(r.headers), form: kind === "multipart" ? r.body.form.map(([k, v, x]) => [f(k), f(v), !!x]) : [], body: kind && kind !== "multipart" ? text : null, bodyKind: kind, pretty: kind && kind !== "multipart" ? pretty : null, notes: [] };
  }

  return { VERSION, MAX, KINDS, clean, isApi, parse, text, strip, isSecret, used, fill, toRaw, fromRaw, curlModel, fullUrl, readQuery, camel, fail };
})();

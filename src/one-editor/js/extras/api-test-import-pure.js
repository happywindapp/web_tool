// API Test Studio, pure (node test): cURL · .http · HAR · OpenAPI 3 / Swagger 2 · Postman Collection v2.1 → { kind, coll, env, notes, attach }. Scripts are dropped, nothing is fetched, no referenced file is read; what is left out is in notes.
const ApiImport = (() => {
  const obj = v => v && typeof v === "object" && !Array.isArray(v) ? v : {}, arr = v => Array.isArray(v) ? v : [], str = v => typeof v === "string" ? v : v == null || typeof v === "object" ? "" : String(v);
  const M = ApiModel, MAX_DEPTH = 20;
  // Notes with the same code are counted: [{ code, n, v (first few names) }].
  const noter = () => { const m = new Map(); return { add(code, v = "", n = 1) { const x = m.get(code) || { code, n: 0, v: [] }; x.n += n; v = SecretText.url(String(v), M.isSecret, () => "…").slice(0, 80); if (v && x.v.length < 5 && !x.v.includes(v)) x.v.push(v); m.set(code, x); }, list: () => [...m.values()].map(x => ({ ...x, v: x.v.join(", ") })) }; };
  const nameOf = (method, url) => { const p = url.replace(/^[a-z][\w+.-]*:\/\/[^/]*/i, "").replace(/^\{\{[^{}]+\}\}/, ""); return method + " " + (p || "/"); };

  function detect(text) {
    const head = text.slice(0, 8192);
    if (M.isApi(text)) return "api";
    if (/^\uFEFF?\s*\{\s*"log"\s*:/.test(head)) return "har";
    if (/^\uFEFF?\s*\{/.test(head)) {
      let o; try { o = JSON.parse(text.replace(/^\uFEFF/, "")); } catch (e) { throw M.fail("json", e.message); }
      if (o.log && Array.isArray(o.log.entries)) return "har";
      if (o.info && Array.isArray(o.item) || o.collection?.info) return "postman";
      return OpenApiDoc.version(o) ? "openapi" : "";
    }
    if (/^(?:openapi|swagger)\s*:/m.test(head)) return "openapi";
    if (/^\s*(?:#[^\n]*\n\s*)*curl(?:\.exe)?\s/i.test(head)) return "curl";
    return CurlConv.isHttp(text) || /^###/m.test(head) && /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\S/m.test(head) ? "http" : "";
  }

  // CurlConv / HarModel request model → a request of the collection.
  function fromModel(r, source, name = "") {
    const kind = r.form.length ? "multipart" : r.body === null ? "" : r.bodyKind || "text";
    return { name: name || nameOf(r.method, r.base), method: r.method, url: r.base, query: r.query, headers: r.headers, body: { kind, text: r.body ?? "", form: r.form.map(([k, v, f]) => [k, v, f ? 1 : 0]) }, source, expect: [] };
  }
  function curl(text, note) {
    // One command per line that starts with curl (a continued line never does).
    const parts = text.split(/^(?=[ \t]*curl(?:\.exe)?\s)/im).filter(s => /^\s*curl/i.test(s));
    return { requests: parts.map(p => { const r = CurlConv.parse(p.trim()); r.notes.forEach(n => note.add("curl." + n.code, n.v)); return fromModel(r, "curl"); }) };
  }
  function http(text, note) {
    const vars = Object.create(null), requests = [];
    for (const m of text.matchAll(/^[ \t]*@([\w.-]+)[ \t]*=[ \t]*(.*)$/gm)) vars[m[1]] = m[2].trim();
    for (const part of text.replace(/\r\n?/g, "\n").split(/^(?=###)/m)) {
      const name = /^###[ \t]*(.*)/.exec(part)?.[1].trim() || "", body = part.replace(/^###[^\n]*\n?/, "");
      if (!/^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\S/mi.test(body)) continue;
      // Response scripts of REST clients ("> {% … %}") are not part of the request.
      const clean = body.replace(/\n[ \t]+(?=[?&]\S)/g, "").replace(/^[<>] ?\{%[\s\S]*?%\}[ \t]*$/gm, () => { note.add("script"); return ""; }), r = CurlConv.parseHttp(clean);
      if (r.body !== null && /^<[ \t]+\S+\s*$/.test(r.body)) { note.add("file", r.body.slice(1).trim()); r.body = null; r.bodyKind = ""; }
      r.notes.forEach(n => note.add("curl." + n.code, n.v));
      requests.push(fromModel(r, "http", name));
    }
    return { requests, environments: [{ name: "Default", vars }] };
  }

  function har(text, note) {
    const o = HarModel.parse(text), all = HarModel.rows(o).rows, xhr = all.filter(r => ["xhr", "other"].includes(r.type)), rows = (xhr.length ? xhr : all).slice(0, M.MAX.requests);
    if (all.length > rows.length) note.add("harSkipped", "", all.length - rows.length);
    const requests = rows.map(r => { const d = HarModel.detail(o, r.i), q = HarModel.request(d, false); if (q.body !== null && d.post?.text == null) q.bodyKind = "form"; return fromModel(q, "har"); });
    return { requests, entries: rows.map(r => r.i) };
  }

  // ---- OpenAPI ----
  function sample(t, depth = 0) {
    if (!t || depth > 6 || t.circular) return null;
    if (t.enum?.length) try { return JSON.parse(t.enum[0]); } catch { return null; }
    const type = String(t.type).split(" | ")[0];
    if (type === "string") return t.format === "date" ? "2026-01-01" : t.format === "date-time" ? "2026-01-01T00:00:00Z" : "";
    if (type === "integer" || type === "number") return 0;
    if (type === "boolean") return false;
    if (type === "array") { const k = t.kids?.find(x => x.key === "[]"); return k ? [sample(k, depth + 1)] : []; }
    if (type === "oneOf" || type === "anyOf") return sample(t.kids?.[0], depth + 1);
    return Object.fromEntries((t.kids || []).filter(k => !["{*}", "allOf"].includes(k.key)).map(k => [k.key, sample(k, depth + 1)]));
  }
  function auth(spec, op, note) {
    const need = arr(op?.security ?? spec.security)[0], defs = obj(obj(spec.components).securitySchemes || spec.securityDefinitions), headers = [], query = [];
    for (const name of Object.keys(obj(need))) {
      const d = obj(defs[name]), v = "{{" + M.camel(d.name || name) + "}}";
      if (d.type === "basic" || d.type === "http" && /^basic$/i.test(d.scheme)) headers.push(["Authorization", "Basic {{basicAuth}}"]);
      else if (d.type === "http" || d.type === "oauth2" || d.type === "openIdConnect") headers.push(["Authorization", "Bearer {{token}}"]);
      else if (d.type === "apiKey" && d.in === "header") headers.push([d.name, v]); else if (d.type === "apiKey" && d.in === "query") query.push([d.name, v]);
      else note.add("auth", name);
    }
    return { headers, query };
  }
  const braces = s => s.replace(/\{([^{}]+)\}/g, (m, k) => "{{" + k.replace(/[\s"\\]+/g, "_") + "}}");
  function openapi(spec, note) {
    const doc = OpenApiDoc.build(spec), seen = new Set(), requests = [], secrets = [];
    doc.notes.forEach(n => note.add("spec." + n.code, String(n.v)));
    for (const g of doc.groups) for (const e of g.ops) {
      if (seen.has(e)) continue;
      seen.add(e);
      const a = auth(spec, obj(obj(spec.paths)[e.path])[e.method.toLowerCase()], note), val = p => { const s = sample(p.tree); return s === null ? "" : typeof s === "object" ? JSON.stringify(s) : String(s); }, of = where => e.params.filter(p => p.in === where).map(p => p.required ? [p.name, val(p)] : [p.name, val(p), 1]);
      if (e.params.some(p => p.in === "cookie")) note.add("cookieParam", e.params.filter(p => p.in === "cookie").map(p => p.name).join(", "));
      secrets.push(...M.used([a.headers, a.query]));
      const c = e.body?.content || [], pick = c.find(x => /json/i.test(x.type)) || c[0], fields = e.params.filter(p => p.in === "formData"), headers = [...a.headers, ...of("header")];
      let body = { kind: "" };
      if (pick) {
        const s = pick.tree ? sample(pick.tree) : null;
        if (c.length > 1) note.add("contentType", pick.type);
        body = /json/i.test(pick.type) ? { kind: "json", text: JSON.stringify(s, null, 2) } : /multipart/i.test(pick.type) ? { kind: "multipart", form: Object.entries(obj(s)).map(([k, v]) => [k, str(v)]) } : /urlencoded/i.test(pick.type) ? { kind: "form", text: Object.entries(obj(s)).map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(str(v))).join("&") } : { kind: "text", text: str(s) };
        if (body.kind !== "multipart") headers.push(["Content-Type", pick.type]);
      } else if (fields.length) body = { kind: "multipart", form: fields.map(p => [p.name, val(p), p.tree?.type === "file" ? 1 : 0]) };
      const good = e.responses.map(r => r.code).find(x => /^2/.test(x));
      requests.push({ name: e.summary || e.method + " " + e.path, folder: g.tag, method: e.method, url: "{{baseUrl}}" + braces(e.path), query: [...a.query, ...of("query")], headers, body, source: "openapi", expect: good ? [{ type: "status", value: good.toLowerCase() }] : [] });
    }
    const pathVars = Object.fromEntries(requests.flatMap(r => M.used(r.url)).filter(k => k !== "baseUrl").map(k => [k, ""]));
    const environments = (doc.servers.length ? doc.servers : [""]).slice(0, 10).map((s, i) => { if (s && !/^[a-z][\w+.-]*:\/\//i.test(s)) note.add("relativeServer", s); const host = /^[a-z][\w+.-]*:\/\/([^/]+)/i.exec(s)?.[1]; return { name: host || "Server " + (i + 1), vars: { baseUrl: braces(s).replace(/\/$/, ""), ...pathVars } }; });
    return { name: doc.title, requests, environments, secrets };
  }

  // ---- Postman ----
  const kv = list => arr(list).map(obj).filter(x => x.key !== undefined && x.key !== null).map(x => x.disabled === true ? [str(x.key), str(x.value), 1] : [str(x.key), str(x.value)]);
  function postman(o, note) {
    const c = o.collection?.info ? o.collection : o, schema = str(c.info.schema), requests = [];
    if (schema && !/v2\.1/.test(schema)) throw M.fail("postmanVersion", /v\d+\.\d+/.exec(schema)?.[0] || schema.slice(0, 80));
    const vars = Object.create(null), secrets = [];
    const script = x => { const n = arr(x.event).filter(e => e?.script).length; if (n) note.add("script", "", n); };
    // Whatever stands in an auth block is a credential, also under a name that does not look like one.
    const auths = (a, name) => {
      const x = authRows(a, name);
      for (const row of [...x.headers, ...x.query]) {
        if (!/\{\{/.test(row[1]) && !M.isSecret(row[0])) { let k = M.camel(row[0]) || "apiKey", n = 2; const base = k; while (vars[k] !== undefined && vars[k] !== row[1]) k = base + n++; vars[k] = row[1]; row[1] = "{{" + k + "}}"; }
        secrets.push(...M.used(row[1]));
      }
      return x;
    };
    const authRows = (a, name) => {
      const x = obj(a), g = k => { const p = x[x.type]; return str(Array.isArray(p) ? p.find(y => y?.key === k)?.value : obj(p)[k]); };
      if (!x.type || x.type === "noauth") return { headers: [], query: [] };
      if (x.type === "bearer") return { headers: [["Authorization", "Bearer " + (g("token") || "{{token}}")]], query: [] };
      if (x.type === "basic") { const u = g("username"), p = g("password"); return { headers: [["Authorization", "Basic " + (u + p && !/\{\{/.test(u + p) ? btoa(unescape(encodeURIComponent(u + ":" + p))) : "{{basicAuth}}")]], query: [] }; }
      if (x.type === "apikey") { const row = [g("key") || "X-Api-Key", g("value") || "{{apiKey}}"]; return g("in") === "query" ? { headers: [], query: [row] } : { headers: [row], query: [] }; }
      note.add("auth", x.type + " (" + name + ")");
      return { headers: [], query: [] };
    };
    const body = (b, name) => {
      if (b.disabled) return { kind: "" };
      if (b.mode === "raw") return { kind: obj(obj(b.options).raw).language === "json" || /^\s*[{[]/.test(str(b.raw)) ? "json" : "text", text: str(b.raw) };
      if (b.mode === "urlencoded") { const l = kv(b.urlencoded); if (l.some(x => x[2])) note.add("disabledForm", name); return { kind: "form", text: l.filter(x => !x[2]).map(([k, v]) => [k, v].map(s => s.split(/(\{\{[^{}]*\}\})/).map((p, i) => i % 2 ? p : encodeURIComponent(p)).join("")).join("=")).join("&") }; }
      if (b.mode === "formdata") return { kind: "multipart", form: arr(b.formdata).map(obj).filter(x => { if (x.disabled) note.add("disabledForm", name); return !x.disabled; }).map(x => { if (x.type !== "file") return [str(x.key), str(x.value)]; const f = str(Array.isArray(x.src) ? x.src[0] : x.src); note.add("file", f || str(x.key)); return [str(x.key), f, 1]; }) };
      if (b.mode === "graphql") { note.add("graphql", name); return { kind: "json", text: JSON.stringify({ query: str(obj(b.graphql).query), variables: (() => { try { return JSON.parse(str(obj(b.graphql).variables) || "{}"); } catch { return {}; } })() }, null, 2) }; }
      if (b.mode === "file") note.add("file", str(obj(b.file).src) || name); else if (b.mode) note.add("bodyMode", b.mode);
      return { kind: "" };
    };
    const url = u => {
      if (typeof u === "string") return { url: u, query: [] };
      const x = obj(u), raw = str(x.raw) || (x.protocol ? str(x.protocol) + "://" : "") + arr(x.host).map(str).join(".") + "/" + arr(x.path).map(p => str(p) || str(obj(p).value)).join("/");
      // ":id" path parts are variables; their saved values become environment variables.
      const names = new Map(arr(x.variable).map(obj).map(v => [str(v.key), str(v.value)]));
      const base = raw.split(/[?#]/)[0].replace(/\/:([\w-]+)/g, (m, k) => { if (names.get(k) && vars[k] === undefined) vars[k] = names.get(k); else vars[k] ??= ""; return "/{{" + k + "}}"; });
      return { url: base, query: x.query ? kv(x.query) : M.readQuery((raw.split("?")[1] || "").split("#")[0]) };
    };
    const walk = (items, folder, inherited, depth) => {
      if (depth > MAX_DEPTH) { note.add("depth", folder); return; }
      for (const it of arr(items).map(obj)) {
        const name = str(it.name);
        script(it);
        if (Array.isArray(it.item)) { walk(it.item, (folder ? folder + " / " : "") + name, it.auth || inherited, depth + 1); continue; }
        const r = typeof it.request === "string" ? { method: "GET", url: it.request } : obj(it.request);
        if (!it.request) { note.add("noRequest", name); continue; }
        if (arr(it.response).length) note.add("examples", "", it.response.length);
        if (r.proxy || r.certificate) note.add("transport", name);
        const u = url(r.url), a = auths(r.auth || inherited, name), headers = typeof r.header === "string" ? r.header.split(/\r?\n/).map(l => { const k = l.indexOf(":"); return k > 0 ? [l.slice(0, k).trim(), l.slice(k + 1).trim()] : null; }).filter(Boolean) : kv(r.header), b = body(obj(r.body), name);
        if (b.kind === "json" && !headers.some(h => /^content-type$/i.test(h[0]))) headers.push(["Content-Type", "application/json"]);
        if (b.kind === "form" && !headers.some(h => /^content-type$/i.test(h[0]))) headers.push(["Content-Type", "application/x-www-form-urlencoded"]);
        requests.push({ name, folder, method: str(r.method) || "GET", url: u.url, query: [...u.query, ...a.query], headers: [...a.headers.filter(x => !headers.some(h => h[0].toLowerCase() === x[0].toLowerCase() && !h[2])), ...headers], body: b, source: "postman", expect: [] });
      }
    };
    for (const v of arr(c.variable).map(obj)) { const k = str(v.key || v.id); if (k) { vars[k] = str(v.value); if (v.type === "secret") secrets.push(k); } }
    script(c);
    walk(c.item, "", c.auth, 0);
    return { name: str(c.info.name), requests, environments: [{ name: "Default", vars }], secrets };
  }

  // The most common origin becomes {{baseUrl}}, so a second environment only needs another base URL.
  function baseUrl(x) {
    const count = new Map(), of = u => /^https?:\/\/[^/{}?#]+/i.exec(u)?.[0];
    x.requests.forEach(r => { const o = of(r.url); if (o && !o.includes("@")) count.set(o, (count.get(o) || 0) + 1); });
    const best = [...count].sort((a, b) => b[1] - a[1])[0]?.[0], env = x.environments[0];
    if (!best || Object.hasOwn(env.vars, "baseUrl")) return;
    env.vars.baseUrl = best;
    x.requests.forEach(r => { if (of(r.url) === best) r.url = "{{baseUrl}}" + r.url.slice(best.length); });
  }

  // text → { kind, coll (no credential left), env: { name: { secret: value } } (RAM only), notes, attach: [[request id, HAR entry]] }.
  function read(text, readSpec = JSON.parse) {
    const kind = detect(text), note = noter();
    if (!kind || kind === "api") throw M.fail("unknown");
    const bare = text.replace(/^\uFEFF/, ""), x = kind === "curl" ? curl(bare, note) : kind === "http" ? http(bare, note) : kind === "har" ? har(bare, note) : kind === "openapi" ? openapi(readSpec(bare), note) : postman(JSON.parse(bare), note);
    x.environments ??= [{ name: "Default", vars: {} }];
    if (kind === "curl" || kind === "har") baseUrl(x);
    const total = x.requests.length;
    if (!total) throw M.fail("empty");
    const c = M.clean(x);
    if (c.cut) note.add("cut", "", total - c.coll.requests.length);
    const s = M.strip(c.coll), first = s.coll.environments[0].name, env = s.env;
    env[first] = { ...env[first], ...s.found };
    return { kind, coll: s.coll, env, taken: s.n, notes: note.list(), attach: (x.entries || []).slice(0, s.coll.requests.length).map((e, i) => [s.coll.requests[i].id, e]) };
  }

  return { detect, read, sample };
})();

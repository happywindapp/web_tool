// "api-studio" op: a *.api.json tab (collection) → results as masked Markdown + pane; any other API text (cURL, .http, HAR, OpenAPI, Postman) → import preview. Sending is ApiSender's job.
// Typed secrets and pasted responses live in `ram` only; every write to the tab goes through ApiModel.strip first, so undo, hot exit and links never hold a credential.
const ApiStudio = (() => {
  const OP = "api-studio", MAX = 20 * 1048576, PASTE_MAX = 5 * 1048576, ram = new Map(), M = ApiModel, E = ApiEval;
  const str = (v, n = 200) => typeof v === "string" ? v.slice(0, n) : "";
  const warn = msg => Object.assign(new Error(msg), { warn: true });
  // from: { request id: { environment: { tab, entry } } } = which open tab a response comes from (names only).
  const map = () => Object.create(null);
  function clean(o) {
    const from = map();
    for (const [id, m] of Object.entries(o?.from && typeof o.from === "object" ? o.from : {}).slice(0, M.MAX.requests)) for (const [env, x] of Object.entries(m && typeof m === "object" ? m : {})) if (x && typeof x.tab === "string") (from[id] ??= map())[env] = { tab: str(x.tab, 300), ...(["string", "number"].includes(typeof x.id) ? { id: x.id } : {}), entry: Number.isInteger(x.entry) && x.entry >= 0 ? x.entry : -1 };
    return { a: str(o?.a), b: str(o?.b), sel: str(o?.sel, 40), from };
  }
  const opts = srcId => PowerUi.opts(srcId, OP, clean, () => clean({}));
  const save = (srcId, o) => PowerUi.saveOpts(srcId, OP, clean(o));
  function mem(srcId) {
    for (const id of ram.keys()) if (!Docs.get(id)) ram.delete(id);
    if (!ram.has(srcId)) ram.set(srcId, { env: map(), paste: map() });
    return ram.get(srcId);
  }
  const typed = srcId => [...new Set(Object.values(mem(srcId).env).flatMap(Object.values))].filter(Boolean);
  const values = (srcId, coll, name) => ({ ...coll.environments.find(e => e.name === name)?.vars, ...Object.fromEntries(Object.entries(mem(srcId).env[name] || {}).filter(([k]) => coll.secrets.includes(k))) });
  const forget = (srcId, names) => { for (const vars of Object.values(mem(srcId).env)) for (const k of names) delete vars[k]; };
  const need = srcId => { const src = Docs.get(srcId); if (!src) throw warn(T("Tab nguồn của kết quả này đã đóng.")); return src; };

  const ERR = { json: "JSON hỏng: {v}", notApi: "Không phải bộ kiểm thử API của One Editor.", newer: "Bộ kiểm thử do bản One Editor mới hơn tạo — không mở được.", unknown: "Cần cURL, .http, HAR, OpenAPI / Swagger, Postman Collection v2.1 hoặc file .api.json.", empty: "Không có request nào để nhập.",
    postmanVersion: "Postman Collection {v} chưa hỗ trợ — xuất lại dạng Collection v2.1.", raw: "Dòng đầu phải là METHOD URL, đang là “{v}”.", noHttp: "Không thấy dòng METHOD URL của request .http.", rawHeader: "Header phải có dạng Tên: giá trị, đang là “{v}”.", noCurl: "Không thấy lệnh curl — tab cần bắt đầu bằng “curl …” (hoặc 1 request .http: GET https://…).", noUrl: "Lệnh curl không có URL.", notSpec: "Không phải OpenAPI 3.x / Swagger 2.0 — cần khoá openapi: 3.x hoặc swagger: \"2.0\" ở gốc.", notHar: "Không phải HAR — cần JSON có log.entries (DevTools ▸ Network ▸ Save all as HAR)." };
  const say = e => ERR[e.code] ? warn(T(ERR[e.code], { v: e.v || e.message })) : e;
  const NOTE = { script: "Bỏ {n} script (không bao giờ chạy script nhập vào).", file: "Không đọc file được tham chiếu: {v}.", examples: "Bỏ {n} response mẫu của Postman.", auth: "Kiểu xác thực chưa hỗ trợ: {v} — tự thêm header.", harSkipped: "Bỏ {n} request tải trang / ảnh / script trong HAR.", cut: "Quá nhiều request — bỏ {n} request cuối.", cookieParam: "Tham số cookie chưa nhập: {v}.", contentType: "Có nhiều kiểu body — chọn {v}.", relativeServer: "Server là đường dẫn tương đối: {v} — điền đủ baseUrl.", graphql: "GraphQL được đổi thành body JSON: {v}.", bodyMode: "Kiểu body chưa hỗ trợ: {v}.", disabledForm: "Bỏ trường đang tắt trong body: {v}.", noRequest: "Mục không có request: {v}.", transport: "Bỏ cấu hình proxy / chứng chỉ: {v}.", depth: "Thư mục lồng quá sâu — bỏ phần trong: {v}." };
  const noteText = n => n.code.startsWith("curl.") ? CurlOp.noteText({ code: n.code.slice(5), v: n.v }) : n.code.startsWith("spec.") ? OpenApiOp.noteText({ code: n.code.slice(5), v: n.v }) : T(NOTE[n.code] || n.code, { n: I18n.num(n.n), v: n.v });
  const CODE = { noResponse: "chưa có response", badStatus: "điều kiện status sai: “{v}” (vd 200, 2xx)", noStatus: "response không có status", status: "status {v}", badTime: "ngưỡng thời gian phải lớn hơn 0", noTime: "response không có thời gian", time: "{v} ms", noBody: "response không có body", badSchema: "JSON Schema lỗi: {v}", notJson: "body không phải JSON hợp lệ", schema: "{v}", badPath: "{v}", tooMany: "đường dẫn khớp hơn {v} giá trị", badNumber: "cần một số, đang là “{v}”", matches: "{v} kết quả", value: "giá trị là {v}", missingVar: "thiếu giá trị của biến: {v}" };
  const resultText = r => T(CODE[r.code], { v: r.v }).replace(/[:\s]+$/, "") + (r.at ? " (" + r.at + ")" : "");
  const OPNAME = () => ({ exists: T("có kết quả"), absent: T("không có kết quả"), eq: "=", ne: "≠", has: T("chứa"), gt: ">", lt: "<", count: T("số kết quả =") });
  const ruleText = x => x.type === "status" ? "status = " + x.value : x.type === "time" ? T("thời gian ≤ {n} ms", { n: I18n.num(x.max) }) : x.type === "schema" ? "JSON Schema" : x.path + " " + OPNAME()[x.op] + (["exists", "absent"].includes(x.op) ? "" : " " + x.value);

  // ---- responses ----
  const isHar = t => /^\uFEFF?\s*\{\s*"log"\s*:/.test(t.slice(0, 200)), hars = new WeakMap();
  function harOf(doc) {
    const key = doc.state ? doc.state.doc : doc, had = hars.get(key);
    if (had) return had;
    const o = HarModel.parse(Docs.text(doc)), h = { o, rows: HarModel.rows(o).rows };
    if (doc.state) hars.set(key, h);
    return h;
  }
  const usable = d => !!d && !d.hex && !d.big && d.kind !== "output" && !PreviewPane.isPane(d);
  const tabs = srcId => { const out = []; for (const g of Views.groups.slice(0, Views.count)) for (const id of g.tabs) { const d = Docs.get(id); if (usable(d) && d.id !== srcId && !out.includes(d)) out.push(d); } return out; };
  // Two tabs may have one name: the one that was picked, else the first with that name.
  const refTab = (srcId, ref) => { const l = tabs(srcId).filter(d => d.name === ref.tab); return l.find(d => d.id === ref.id) || l[0]; };
  const isHarTab = d => { const t = d.state ? d.state.sliceDoc(0, 200) : d.text.slice(0, 200); return isHar(t); };
  function readTab(srcId, ref, req, vals) {
    const doc = refTab(srcId, ref);
    if (!doc) return { gone: true };
    if (!isHarTab(doc)) { const t = Docs.text(doc); return t.length > MAX ? { gone: true } : { resp: E.parseResponse(t) }; }
    const h = harOf(doc), hits = E.match(req.method, M.fill(req.url, vals).text, req.query.filter(q => !q[2]).map(([k, v]) => [k, M.fill(v, vals).text]), h.rows), entry = h.rows[ref.entry] ? ref.entry : hits[0]?.i;
    return entry === undefined ? { none: true } : { resp: E.fromHar(h.o, entry), entry, hits: hits.map(r => ({ i: r.i, label: "#" + (r.i + 1) + " " + (r.status || "—") + " " + (DataMasking.on() ? HarModel.maskUrl(r.path || r.url) : r.path || r.url).slice(0, 60) })) };
  }

  // One environment of one request: its response and every expectation.
  function side(srcId, coll, req, env, o, validate, hidden) {
    if (!env) return null;
    const vals = values(srcId, coll, env), ref = o.from[req.id]?.[env], pasted = mem(srcId).paste[req.id]?.[env];
    let got = pasted ? { resp: pasted } : {};
    if (ref) try { got = readTab(srcId, ref, req, vals); } catch (e) { got = { bad: say(e).message }; }
    const list = req.expect.map(x => {
      const missing = [], f = s => { const r = M.fill(s, vals); missing.push(...r.missing); return r.text; }, y = { ...x };
      for (const k of ["value", "path"]) if (typeof y[k] === "string") y[k] = f(y[k]);
      if (missing.length) return { state: "skip", code: "missingVar", v: missing.join(", ") };
      const r = E.evaluate(y, got.resp, validate, hidden);
      return { ...r, v: E.hide(r.v, hidden) };
    });
    return { env, resp: got.resp || null, ref, ...got, list, missing: M.fill(M.toRaw({ ...req, query: req.query.filter(q => !q[2]), headers: req.headers.filter(h => !h[2]) }), vals).missing };
  }

  async function run(t, c) {
    if (t.length > MAX) throw warn(T("Tab quá {mb} MB — API Test Studio chỉ đọc tối đa {mb} MB.", { mb: MAX / 1048576 }));
    const n = I18n.num;
    if (!M.isApi(t)) {
      let r;
      try { r = ApiImport.read(t, OpenApiOp.parse); } catch (e) { throw say(e); }
      const { env, ...imp } = r, notes = r.notes.map(noteText), secrets = r.coll.secrets.length;
      return { text: r.coll.requests.map(q => q.method + " " + M.fullUrl(q) + "\t" + q.name).join("\n") + "\n", notes: [T("Đọc được {n} request — bấm “Tạo bộ kiểm thử” ở pane.", { n: n(r.coll.requests.length) }), ...notes], tone: notes.length ? "warn" : "good", view: { kind: "api", mode: "import", srcId: c.id, imp, notes, secrets } };
    }
    let p;
    try { p = M.parse(t); } catch (e) { throw say(e); }
    const coll = p.coll, o = opts(c.id), names = coll.environments.map(e => e.name);
    if (!names.includes(o.a)) o.a = names[0];
    if (!names.includes(o.b) || o.b === o.a) o.b = "";
    if (!coll.requests.some(r => r.id === o.sel)) o.sel = coll.requests[0]?.id || "";
    let lib = null, libErr = null;
    if (coll.requests.some(r => r.expect.some(x => x.type === "schema"))) try { lib = await SchemaOp.load(); } catch (e) { libErr = e; }
    const validate = (schema, data) => { if (!lib) throw libErr; return SchemaCheck.validate(lib, schema, data).errors.map(e => e.ptr + " " + SchemaOp.say(e.msg)); };
    const res = {}, sum = { pass: 0, fail: 0, skip: 0 }, bare = M.strip(coll, mem(c.id).env[o.a]), hidden = [...typed(c.id), ...Object.values(bare.found), ...Object.values(bare.env).flatMap(Object.values)];
    for (const r of coll.requests) {
      const a = side(c.id, coll, r, o.a, o, validate, hidden), b = side(c.id, coll, r, o.b, o, validate, hidden);
      res[r.id] = { a, b, cmp: a?.resp && b?.resp ? E.compare(a.resp, b.resp) : null };
      for (const s of [a, b]) s?.list.forEach(x => sum[x.state]++);
    }
    const literal = bare.n, text = report(hidden, bare.coll, o, res, sum), notes = [T("{n} request · {p} đạt · {f} không đạt · {s} chưa đánh giá.", { n: n(coll.requests.length), p: n(sum.pass), f: n(sum.fail), s: n(sum.skip) })];
    if (literal) notes.push(T("Tab đang chứa {n} giá trị bí mật — bấm “Chuyển thành biến” ở pane.", { n: n(literal) }));
    if (p.lost.length) notes.push(T("Trường lạ sẽ bị bỏ khi sửa bằng form: {list}.", { list: p.lost.slice(0, 5).join(", ") }));
    if (p.cut) notes.push(T("Tab vượt giới hạn ({n} request, 200 dòng mỗi bảng) — chỉ đọc phần đầu, sửa ở pane bị khoá.", { n: n(M.MAX.requests) }));
    // An unmasked report may hold values kept in RAM only: never stored with the session.
    return { text, notes, noKeep: DataMasking.on() ? undefined : "secret", tone: sum.fail || literal || p.lost.length || p.cut ? "warn" : "good", view: { kind: "api", mode: "studio", srcId: c.id, coll, o, res, sum, literal, lost: p.lost, text } };
  }

  // ---- masked report ----
  const cell = s => String(s).replace(/\|/g, "\\|").replace(/\s+/g, " ").slice(0, 300), MARK = { pass: "✔", fail: "✘", skip: "…" };
  function report(vals, coll, o, res, sum) {
    const out = ["# " + (coll.name || "API"), "", T("Môi trường") + ": " + [o.a, o.b].filter(Boolean).join(" ⇄ "), T("{p} đạt · {f} không đạt · {s} chưa đánh giá", { p: sum.pass, f: sum.fail, s: sum.skip }), ""];
    for (const r of coll.requests) {
      const x = res[r.id];
      out.push("## " + cell((r.folder ? r.folder + " / " : "") + (r.name || r.url)), "", "`" + r.method + " " + M.fullUrl(r).replace(/`/g, "'") + "`", "");
      if (r.expect.length) out.push("| " + [T("Kỳ vọng"), o.a, ...(o.b ? [o.b] : [])].map(cell).join(" | ") + " |", "|" + "---|".repeat(o.b ? 3 : 2), ...r.expect.map((e, i) => "| " + [ruleText(e), ...[x.a, x.b].filter(Boolean).map(s => MARK[s.list[i].state] + " " + resultText(s.list[i]))].map(cell).join(" | ") + " |"), "");
      if (x.cmp) out.push(...cmpLines(x.cmp, vals).map(l => "- " + l), "");
    }
    return E.hide(out.join("\n"), vals) + "\n";
  }
  const valText = (v, path, vals) => v === undefined ? "∅" : E.hide(E.hideBody(Val.isScalar(v) ? JsonTool.stringify(Val.toAst(v), "") : JsonTool.stringify(Val.toAst(v), ""), vals), vals, path).slice(0, 200);
  function cmpLines(c, vals) {
    const ms = x => I18n.num(Math.round(x * 10) / 10) + " ms", l = [];
    l.push("status: " + (c.status ? c.status.same ? T("giống nhau ({v})", { v: c.status.a }) : c.status.a + " → " + c.status.b : T("chưa đánh giá")));
    l.push(T("thời gian") + ": " + (c.time ? ms(c.time.a) + " → " + ms(c.time.b) : T("chưa đánh giá")));
    const h = c.headers?.filter(x => !x.noisy);
    l.push("header: " + (h ? h.length ? h.map(x => x.k).join(", ") : T("giống nhau") : T("chưa đánh giá")));
    l.push("body: " + (!c.body ? T("chưa đánh giá") : c.body.kind === "text" ? c.body.same ? T("giống nhau") : T("khác nội dung (không phải JSON)") : c.body.diffs.length ? T("{n} chỗ khác", { n: I18n.num(c.body.diffs.length) + (c.body.more ? "+" : "") }) : T("giống nhau")));
    if (c.body?.diffs) for (const d of c.body.diffs.slice(0, 50)) l.push("`" + d.path + "`: " + valText(d.a, d.path, vals) + " → " + valText(d.b, d.path, vals));
    return l;
  }

  // ---- edits ----
  const rerun = src => OutputLink.run(src, OP, true);
  // f changes a fresh copy of the collection; credentials it brings in go to RAM and leave a {{variable}}.
  function edit(srcId, f) {
    const src = need(srcId), t = Docs.text(src), o = opts(srcId), m = mem(srcId);
    let coll;
    try { const p = M.parse(t); if (p.cut) throw warn(T("Tab vượt giới hạn ({n} request, 200 dòng mỗi bảng) — chỉ đọc phần đầu, sửa ở pane bị khoá.", { n: I18n.num(M.MAX.requests) })); coll = p.coll; f(coll); } catch (e) { throw say(e); }
    const s = M.strip(M.clean(coll).coll, m.env[o.a]), next = M.text(s.coll);
    m.env[o.a] = { ...m.env[o.a], ...s.found };
    for (const [e, v] of Object.entries(s.env)) m.env[e] = { ...m.env[e], ...v };
    if (next !== t) Views.replaceText(src, next, CM.commands.isolateHistory.of("full"));
    if (s.n) StatusBar.msg(T("Đã chuyển {n} giá trị bí mật thành biến — giá trị chỉ giữ trong RAM tới khi tải lại trang.", { n: I18n.num(s.n) }), "warn");
    return rerun(src);
  }
  const choose = (srcId, x) => { save(srcId, { ...opts(srcId), ...x }); return rerun(need(srcId)); };
  function secret(srcId, env, name, value) { const m = mem(srcId); if (value === undefined) return m.env[env]?.[name] || ""; (m.env[env] ??= map())[name] = value; return rerun(need(srcId)); }
  function renameEnv(srcId, from, to) {
    const m = mem(srcId), o = clean(opts(srcId));
    if (m.env[from]) { m.env[to] = m.env[from]; delete m.env[from]; }
    for (const box of [m.paste, o.from]) for (const x of Object.values(box)) if (x[from]) { x[to] = x[from]; delete x[from]; }
    save(srcId, { ...o, a: o.a === from ? to : o.a, b: o.b === from ? to : o.b });
    return edit(srcId, c => { const e = c.environments.find(y => y.name === from); if (e) e.name = to; });
  }
  // x: { text } pasted (RAM) · { tab, entry } an open tab · null = remove.
  function attach(srcId, id, env, x) {
    const m = mem(srcId), o = clean(opts(srcId));
    if (m.paste[id]) delete m.paste[id][env];
    if (o.from[id]) delete o.from[id][env];
    if (x?.text !== undefined) { if (x.text.length > PASTE_MAX) throw warn(T("Response dán vào quá {mb} MB — mở thành tab rồi ghép.", { mb: PASTE_MAX / 1048576 })); (m.paste[id] ??= map())[env] = E.parseResponse(x.text); }
    else if (x) (o.from[id] ??= map())[env] = { tab: x.tab, id: x.id, entry: x.entry ?? -1 };
    return choose(srcId, o);
  }
  // ---- used by ApiSender ----
  const read = (srcId, env) => { const coll = M.parse(Docs.text(need(srcId))).coll; return { coll, values: values(srcId, coll, env) }; };
  const open = srcId => Docs.list().some(d => d.kind === "output" && d.link?.op === OP && d.link.src === srcId);
  const redraw = srcId => { if (open(srcId)) return rerun(need(srcId)); };
  // The request or the environment may be gone by the time the answer is here.
  async function received(srcId, id, env, resp) {
    let coll;
    try { coll = read(srcId, env).coll; } catch { coll = null; }
    if (!coll?.requests.some(r => r.id === id) || !coll.environments.some(e => e.name === env)) { StatusBar.msg(T("Đã có response nhưng request hoặc môi trường không còn trong tab — bỏ qua."), "warn"); return; }
    const m = mem(srcId), o = clean(opts(srcId));
    if (o.from[id]) delete o.from[id][env];
    (m.paste[id] ??= map())[env] = resp;
    save(srcId, o);
    await redraw(srcId);
    return true;
  }
  // Every request takes the HAR entry with its method and path.
  function attachHar(srcId, env, docId) {
    const src = need(srcId), doc = Docs.get(docId), coll = M.parse(Docs.text(src)).coll, o = clean(opts(srcId)), vals = values(srcId, coll, env);
    let ok = 0, many = 0;
    for (const r of coll.requests) { const got = readTab(srcId, { tab: doc.name, id: doc.id, entry: -1 }, r, vals); if (got.entry === undefined) continue; ok++; if (got.hits.length > 1) many++; if (mem(srcId).paste[r.id]) delete mem(srcId).paste[r.id][env]; (o.from[r.id] ??= map())[env] = { tab: doc.name, id: doc.id, entry: got.entry }; }
    const done = choose(srcId, o);
    StatusBar.msg(T("Đã ghép {ok} / {all} request từ “{name}” vào {env}.", { ok: I18n.num(ok), all: I18n.num(coll.requests.length), name: doc.name, env }) + (many ? " " + T("{n} request có nhiều mục khớp — đang lấy mục đầu, chọn lại ở phần Response.", { n: I18n.num(many) }) : ""), ok ? many ? "warn" : "good" : "warn");
    return done;
  }

  // Import preview → a new collection tab; the imported tab is not touched.
  async function create(srcId, gi) {
    const src = need(srcId), r = ApiImport.read(Docs.text(src), OpenApiOp.parse), name = OutputOps.baseName(src.name) + ".api.json", env = r.coll.environments[0].name;
    if (!r.coll.name) r.coll.name = OutputOps.baseName(src.name);
    const doc = Docs.create({ kind: "temp", name, lang: "JSON", text: M.text(r.coll) });
    mem(doc.id).env = r.env;
    const from = Object.fromEntries(r.attach.map(([id, entry]) => [id, { [env]: { tab: src.name, id: src.id, entry } }]));
    PowerTools.state(doc.id, OP).link = clean({ a: env, b: r.coll.environments[1]?.name, from });
    Views.open(doc, gi, true);
    RunOp.pick(doc, OP);
    Toolbar.sync();
    await OutputLink.run(doc, OP);
    save(doc.id, opts(doc.id));
    if (r.taken) StatusBar.msg(T("Đã chuyển {n} giá trị bí mật thành biến — giá trị chỉ giữ trong RAM tới khi tải lại trang.", { n: I18n.num(r.taken) }), "warn");
    return doc;
  }

  const EXT = { fetch: "js", axios: "js", go: "go", csharp: "cs", python: "py", powershell: "ps1", http: "http", curl: "sh" };
  // Secrets stay {{name}} in the code.
  function codeOf(srcId, id, target, env = opts(srcId).a) {
    const coll = M.parse(Docs.text(need(srcId))).coll, s = M.strip(coll).coll, r = s.requests.find(x => x.id === id);
    return { text: CurlGen.gen(M.curlModel(r, s.environments.find(e => e.name === env)?.vars || {}), target), name: "request." + EXT[target], lang: CurlConv.LANG[target] };
  }

  const safeText = t => { try { return M.text(M.strip(M.parse(t).coll).coll); } catch { return T("(Bộ kiểm thử không đọc được — nội dung không đưa vào link để tránh lộ token.)"); } };
  async function share(srcId) {
    const src = need(srcId), { from, ...o } = opts(srcId);
    await PowerUi.shareLink({ v: 1, views: [[{ n: src.name, l: "JSON", t: safeText(Docs.text(src)) }], []], run: OP, opts: o }, n => T("🔗 Đã chép link bộ kiểm thử ({n} ký tự) — không kèm giá trị bí mật và response.", { n }));
  }
  // App 🔗 / QR with a studio open: collections, the tabs they came from and the response tabs go out masked.
  function maskViews(views) {
    const outs = Docs.list().filter(d => d.kind === "output" && d.link?.op === OP), from = new Set(outs.map(d => d.link.src)), names = new Set(outs.flatMap(d => Object.values(clean(d.link.opts).from).flatMap(m => Object.values(m).map(x => x.tab))));
    for (const x of views.flat()) {
      if (M.isApi(x.text)) x.text = safeText(x.text);
      else if (isHar(x.text)) HarOp.maskViews([[x]]);
      else if (from.has(x.doc?.id)) { try { x.text = M.text(ApiImport.read(x.text, OpenApiOp.parse).coll); x.name += ".api.json"; x.lang = "JSON"; } catch { x.text = T("(Bộ kiểm thử không đọc được — nội dung không đưa vào link để tránh lộ token.)"); } }
      else if (names.has(x.name)) x.text = E.hideRaw(x.text, outs.flatMap(d => typed(d.link.src)));
    }
  }

  return { OP, run, edit, forget, choose, secret, renameEnv, attach, attachHar, read, redraw, received, create, codeOf, share, maskViews, tabs, isHarTab, typed, noteText, resultText, ruleText, OPNAME, valText, MARK };
})();

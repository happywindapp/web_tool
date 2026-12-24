// API Test Studio pane, the request part: form (method, URL, query, headers, body, expectations) or the same request as raw text. Every change goes through edit(fn) and is written to the tab.
const ApiForm = {
  create({ edit, state }) {
    const { mk, button } = PowerUi, METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
    const input = (value, label, fn, cls = "", attrs = {}) => { const e = mk("input", cls, null, { type: "text", value, spellcheck: false, autocomplete: "off", "aria-label": label, placeholder: label, ...attrs }); e.onchange = () => fn(e.value); return e; };
    const area = (value, label, fn, rows = 6) => { const e = mk("textarea", "api-area", null, { value, spellcheck: false, rows, "aria-label": label, placeholder: label }); e.onchange = () => fn(e.value); return e; };
    const pick = (list, value, label, fn) => { const s = mk("select", "", null, { "aria-label": label, title: label }); s.append(...list.map(([k, t]) => new Option(t, k))); s.value = value; s.onchange = () => fn(s.value); return s; };
    const cross = (label, fn) => Object.assign(button("✕", fn, label), { ariaLabel: label, className: "api-x" });
    const sec = (key, title, ...kids) => { const d = mk("details", "api-sec", null, { open: !state.shut.has(key) }); d.ontoggle = () => state.shut[d.open ? "delete" : "add"](key); d.append(mk("summary", "", title), ...kids); return d; };

    // [name, value, off?] rows; form fields use the third cell for "is a file".
    function table(list, get, names, file) {
      const box = mk("div", "api-rows");
      list.forEach((r, i) => {
        const line = mk("div", "api-row" + (r[2] && !file ? " off" : "")), set = (k, x) => edit(q => { const l = get(q); if (l[i]) l[i][k] = x; });
        const on = mk("input", "", null, { type: "checkbox", checked: file ? !!r[2] : !r[2], title: file ? T("Là file (chỉ ghi tên, không đọc)") : T("Bật / tắt dòng này"), "aria-label": file ? T("Là file (chỉ ghi tên, không đọc)") : T("Bật / tắt dòng này") });
        on.onchange = () => edit(q => { const x = get(q)[i]; if (!x) return; x.length = 2; if (on.checked === !!file) x.push(1); });
        line.append(on, input(r[0], names[0], x => set(0, x), "api-k"), input(r[1], names[1], x => set(1, x), "api-v"), cross(T("Bỏ dòng này"), () => edit(q => get(q).splice(i, 1))));
        box.append(line);
      });
      box.append(button(T("+ Dòng"), () => edit(q => get(q).push([file ? "field" : "name", ""]))));
      return box;
    }

    function rule(x, i) {
      const line = mk("div", "api-row api-rule"), set = o => edit(q => { if (q.expect[i]) Object.assign(q.expect[i], o); });
      if (x.type === "status") line.append(mk("span", "api-t", "status ="), input(x.value, "200, 2xx", v => set({ value: v }), "api-v"));
      if (x.type === "time") line.append(mk("span", "api-t", T("thời gian ≤")), input(String(x.max || ""), "ms", v => set({ max: Number(v.replace(",", ".")) || 0 }), "api-n", { inputMode: "decimal" }), mk("span", "", "ms"));
      if (x.type === "json") line.append(input(x.path, "JSONPath, $.items[0].id", v => set({ path: v }), "api-k"), pick(Object.entries(ApiStudio.OPNAME()), x.op, T("Phép so"), v => set({ op: v })), ...(["exists", "absent"].includes(x.op) ? [] : [input(x.value, T("Giá trị mong đợi"), v => set({ value: v }), "api-v", { title: T("Đặt trong nháy kép để buộc là chuỗi: \"123\"") })]));
      const del = cross(T("Bỏ kỳ vọng này"), () => edit(q => q.expect.splice(i, 1)));
      if (x.type !== "schema") { line.append(del); return line; }
      const from = pick([["", T("Lấy từ tab…")], ...ApiStudio.tabs(state.srcId()).filter(d => ["JSON", "YAML"].includes(Docs.effectiveLang(d))).map(d => [String(d.id), d.name])], "", T("Lấy JSON Schema từ tab đang mở"), id => { const d = ApiStudio.tabs(state.srcId()).find(y => String(y.id) === id); if (d) set({ schema: SchemaOp.parseText(Docs.text(d), Docs.effectiveLang(d), d.name) }); });
      line.append(mk("span", "api-t", "JSON Schema"), from, del, area(typeof x.schema === "string" ? x.schema : JSON.stringify(x.schema, null, 2), "JSON Schema", v => { let s = v; try { s = JSON.parse(v); } catch { /* kept as typed: shown as a broken schema */ } set({ schema: s }); }, 5));
      return line;
    }

    function body(r) {
      const KIND = { "": T("(không có body)"), json: "JSON", form: "x-www-form-urlencoded", text: T("văn bản"), multipart: "multipart/form-data" }, b = r.body;
      const kind = pick(Object.entries(KIND), b.kind, T("Kiểu body"), k => edit(q => { q.body = { kind: k, text: q.body.text || (k === "json" ? "{}" : ""), form: q.body.form }; }));
      return [kind, ...(b.kind === "multipart" ? [table(b.form, q => q.body.form, [T("Tên"), T("Giá trị")], true)] : b.kind ? [area(b.text, "Body", v => edit(q => { q.body.text = v; }), Math.min(16, Math.max(4, b.text.split("\n").length)))] : [])];
    }

    // r = the selected request.
    function draw(r) {
      const el = mk("div", "api-form"), head = mk("div", "api-row"), names = [T("Tên"), T("Giá trị")];
      const mode = Object.assign(button(state.raw ? T("Xem dạng form") : T("Xem dạng văn bản"), () => { state.raw = !state.raw; state.redraw(); }), { className: "api-mode" });
      head.append(input(r.name, T("Tên request"), v => edit(q => { q.name = v; }), "api-v"), input(r.folder, T("Thư mục"), v => edit(q => { q.folder = v; }), "api-k"), mode);
      el.append(head);
      if (state.raw) el.append(area(ApiModel.toRaw(r), T("METHOD URL, header, dòng trống, body. Dòng bắt đầu bằng # là đang tắt."), v => edit(q => Object.assign(q, ApiModel.fromRaw(v, q))), 14));
      else {
        const line = mk("div", "api-row");
        line.append(pick([...new Set([...METHODS, r.method])].map(m => [m, m]), r.method, "Method", v => edit(q => { q.method = v; })), input(r.url, "URL", v => edit(q => { q.url = v; }), "api-v"));
        el.append(line, sec("q", "Query (" + r.query.length + ")", table(r.query, q => q.query, names)), sec("h", "Header (" + r.headers.length + ")", table(r.headers, q => q.headers, names)), sec("b", "Body", ...body(r)));
      }
      const add = mk("div", "sql-actions");
      add.append(...[["+ status", { type: "status", value: "200" }], ["+ JSONPath", { type: "json", path: "$", op: "exists", value: "" }], ["+ JSON Schema", { type: "schema", schema: { type: "object" } }], ["+ " + T("thời gian"), { type: "time", max: 1000 }]].map(([t, x]) => button(t, () => edit(q => q.expect.push(structuredClone(x))))));
      el.append(sec("e", T("Kỳ vọng") + " (" + r.expect.length + ")", ...r.expect.map(rule), add));
      return el;
    }
    return { draw, input, pick, cross, sec, area };
  },
};

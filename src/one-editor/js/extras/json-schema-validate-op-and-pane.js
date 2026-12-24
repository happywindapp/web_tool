// "schema-validate" op: the JSON (or YAML) tab checked against a JSON Schema tab (draft 4 / 7 / 2019-09 / 2020-12, @cfworker/json-schema — no code generation): errors by JSON pointer → line:col + lint marks; pane: schema tab, draft, error list.
const SchemaOp = (() => {
  const OP = "schema-validate", MAX = 20 * 1048576;
  VendorPaths.PATHS.cfworkerJsonSchema ??= "vendor/cfworker-json-schema-4.1.6/cfworker-json-schema.js";
  let lib = null;
  async function load() {
    if (lib) return lib;
    await VendorPaths.load("cfworkerJsonSchema").catch(e => { throw new Error(T("Không nạp được thư viện ({file}) — cần thư mục vendor nằm cạnh one-editor.html.", { file: e.message })); });
    return lib = globalThis.OEWorkerLibs.cfworkerJsonSchema();
  }
  const clean = o => ({ schema: typeof o?.schema === "string" ? o.schema.slice(0, 300) : "", draft: SchemaCheck.DRAFTS.includes(o?.draft) ? o.draft : "" });
  const opts = srcId => PowerUi.opts(srcId, OP, clean, () => clean({}));
  const warn = (msg, line = 0) => Object.assign(new Error(msg), { warn: true, line });

  function parse(text, lang, name) {
    // JSON_SCHEMA: a YAML timestamp stays a string (the default schema makes it a Date ⇒ false "not a string").
    if (lang === "YAML") { try { return jsyaml.load(text, { schema: jsyaml.JSON_SCHEMA }); } catch (e) { throw warn(T("“{name}” không đọc được (YAML): {msg}", { name, msg: e.reason || e.message }), e.mark ? e.mark.line + 1 : 0); } }
    try { return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text); }
    catch (e) { const pos = /position (\d+)/.exec(e.message); throw warn(T("“{name}” không phải JSON hợp lệ: {msg}", { name, msg: e.message }), pos ? TextUtil.lineCol(text, +pos[1]).line : 0); }
  }
  const usable = d => !!d && !d.hex && !d.big && d.kind !== "output" && !PreviewPane.isPane(d) && ["JSON", "YAML"].includes(Docs.effectiveLang(d));
  function tabs(src) {
    const out = [];
    for (const g of Views.groups.slice(0, Views.count)) for (const id of g.tabs) { const d = Docs.get(id); if (d !== src && usable(d) && !out.includes(d)) out.push(d); }
    return out;
  }
  const parseTab = d => { const t = Docs.text(d); return t.length <= MAX ? parse(t, Docs.effectiveLang(d), d.name) : null; };
  const tryParse = d => { try { return parseTab(d); } catch { return null; } };
  // Named schema tab, else a tab called *schema*, else the first one that looks like a schema.
  function schemaTab(src, o) {
    const list = tabs(src), named = o.schema && list.find(d => d.name === o.schema);
    if (named) return { doc: named, value: parseTab(named), list };
    const ranked = [...list.filter(d => /schema/i.test(d.name)), ...list.filter(d => !/schema/i.test(d.name))];
    for (const d of ranked) { const value = tryParse(d); if (SchemaCheck.looksSchema(value)) return { doc: d, value, list }; }
    // A *schema* tab that does not parse: say why (with its line) instead of "no schema tab".
    const broken = list.find(d => /schema/i.test(d.name) && tryParse(d) == null);
    if (broken) parseTab(broken);
    return { doc: null, value: null, list };
  }

  const MSG = [
    [/^Instance type "(.+)" is invalid\. Expected "(.+)"\.$/, "Sai kiểu: đang là {a}, cần {b}."],
    [/^Instance does not have required property "(.+)"\.$/, "Thiếu thuộc tính bắt buộc “{a}”."],
    [/^Property "(.+)" is not allowed\.$/, "Thuộc tính “{a}” không được phép (additionalProperties: false)."],
    [/^Instance does not match any of (.+)\.$/, "Giá trị không nằm trong enum {a}."],
    [/^Instance does not match exactly one subschema \((\d+) matches\)\.$/, "Không khớp đúng 1 nhánh oneOf ({a} nhánh khớp)."],
    [/^(\S+) is less than (?:or equal to )?\s*(\S+)\.$/, "{a} nhỏ hơn mức tối thiểu {b}."],
    [/^(\S+) is greater than (?:or equal to )?\s*(\S+)\.$/, "{a} lớn hơn mức tối đa {b}."],
    [/^(\S+) is not a multiple of (\S+)\.$/, "{a} không phải bội số của {b}."],
    [/^String is too short \((\d+) < (\d+)\)\.$/, "Chuỗi quá ngắn ({a} < {b} ký tự)."],
    [/^String is too long \((\d+) > (\d+)\)\.$/, "Chuỗi quá dài ({a} > {b} ký tự)."],
    [/^String does not match pattern\.$/, "Chuỗi không khớp pattern."],
    [/^String does not match format "(.+)"\.$/, "Chuỗi không đúng format “{a}”."],
    [/^Array has too few items \((\d+) < (\d+)\)\.$/, "Mảng quá ít phần tử ({a} < {b})."],
    [/^Array has too many items \((\d+) > (\d+)\)\.$/, "Mảng quá nhiều phần tử ({a} > {b})."],
    [/^Duplicate items at indexes (\d+) and (\d+)\.$/, "Phần tử trùng ở vị trí {a} và {b} (uniqueItems)."],
    [/^Instance does not match (?!"(?:then|else)" schema)([[{"\d\-tfn].*)\.$/, "Giá trị phải là {a} (const)."],
  ];
  const say = msg => { for (const [re, vi] of MSG) { const m = re.exec(msg); if (m) return T(vi, { a: m[1], b: m[2] }); } return msg; };

  async function run(t, c) {
    const src = Docs.get(c.id), o = opts(c.id);
    FixMarks.extra(src, t, []);
    if (t.length > MAX) throw warn(T("Tab quá {mb} MB — kiểm schema chỉ đọc tối đa {mb} MB.", { mb: MAX / 1048576 }));
    const data = parse(t, c.lang, c.name), s = schemaTab(src, o);
    if (!s.doc) { FixMarks.extra(src, t, []); throw warn(T("Không thấy tab JSON Schema — mở thêm 1 tab schema (vd order.schema.json) rồi chọn ở pane.")); }
    if (s.value == null || typeof s.value !== "object" && typeof s.value !== "boolean") throw warn(T("“{name}” không phải JSON Schema (cần object hoặc true / false).", { name: s.doc.name }));
    const others = s.list.filter(d => d !== s.doc).map(tryParse).filter(x => x && typeof x.$id === "string");
    let r;
    try { r = SchemaCheck.validate(await load(), s.value, data, o.draft, others); } catch (e) { throw warn(T("Schema “{name}” lỗi: {msg}", { name: s.doc.name, msg: e.message })); }
    const json = c.lang !== "YAML", errors = SchemaCheck.place(r.errors, t, json ? JsonTool.parse(t).ast : null).map(e => ({ ...e, text: say(e.msg) }));
    FixMarks.extra(src, t, json ? errors.map(e => ({ line: e.line, col: e.col, msg: T("Schema: {msg} ({ptr})", { msg: e.text, ptr: e.ptr }), sev: "error" })) : []);
    const n = I18n.num, head = T("{data} ⇢ {schema} (draft {draft}): {n} lỗi", { data: c.name, schema: s.doc.name, draft: r.draft, n: n(errors.length) });
    const lines = errors.map(e => (e.line ? e.line + ":" + e.col : "-") + "\t" + e.ptr + "\t" + e.text);
    const notes = [errors.length ? head : T("✔ Hợp lệ theo “{schema}” (draft {draft}).", { schema: s.doc.name, draft: r.draft })];
    if (errors.length && json) notes.push(T("Lỗi đã đánh dấu ở tab nguồn — bấm 1 dòng ở pane để tới chỗ đó."));
    if (!json) notes.push(T("YAML: chỉ có JSON pointer, không có dòng:cột."));
    return { text: head + "\n" + lines.join("\n") + (lines.length ? "\n" : ""), notes, tone: errors.length ? "warn" : "good", view: { kind: "schema", srcId: c.id, errors, schema: s.doc.name, tabs: s.list.map(d => d.name), draft: r.draft, o } };
  }

  function set(srcId, o) {
    PowerUi.saveOpts(srcId, OP, clean(o));
    const src = Docs.get(srcId);
    if (src) OutputLink.run(src, OP, true);
  }
  async function share(srcId) {
    const src = Docs.get(srcId), o = opts(srcId), s = src && schemaTab(src, o);
    if (!src) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
    if (!s.doc) { StatusBar.msg(T("Chưa có tab schema đang mở — mở / chọn tab schema rồi tạo link."), "warn"); return; }
    const tab = d => ({ n: d.name, l: Docs.effectiveLang(d), t: Docs.text(d) });
    await PowerUi.shareLink({ v: 1, views: [[tab(src), tab(s.doc)], []], run: OP, opts: { ...o, schema: s.doc.name } }, n => T("🔗 Đã chép link kiểm schema ({n} ký tự): dữ liệu + schema.", { n }));
  }
  return { run, set, share, opts, say, load, parseText: parse };
})();

const PvSchema = {
  create(p) {
    const { mk, button } = PowerUi;
    const sel = mk("select", "sc-sel"), draft = mk("select", "sc-sel"), link = button("", () => v.last && SchemaOp.share(v.last.srcId));
    const v = { el: mk("div", "pv-schema"), tools: [sel, draft, link], last: null };
    const info = mk("div", "sql-info"), list = mk("div", "sql-grid sc-list");
    v.el.append(info, list);
    sel.onchange = draft.onchange = () => v.last && SchemaOp.set(v.last.srcId, { schema: sel.value, draft: draft.value });

    function render() {
      const d = v.last, n = I18n.num;
      p.type.textContent = d.errors.length ? T("Schema · {n} lỗi", { n: n(d.errors.length) }) : T("Schema · hợp lệ");
      sel.replaceChildren(...d.tabs.map(name => mk("option", "", name, { value: name })));
      sel.value = d.schema;
      draft.value = d.o.draft;
      info.textContent = T("Kiểm theo “{schema}” · draft {draft}. Thư viện không phủ hết keyword format (vd idn-email).", { schema: d.schema, draft: d.draft });
      if (!d.errors.length) { list.replaceChildren(mk("div", "sc-ok", T("✔ Không có lỗi."))); return; }
      const tb = mk("table", "rx-tab sql-tab sc-tab"), head = mk("tr");
      [T("Dòng:cột"), "JSON pointer", T("Lỗi"), "keyword"].forEach(h => head.append(mk("th", "", h)));
      tb.append(head);
      PowerUi.appendSliced(tb, d.errors, e => {
        const tr = mk("tr", "sc-row", null, { tabIndex: 0 });
        tr.append(mk("td", "har-num", e.line ? e.line + ":" + e.col : "—"), mk("td", "sc-ptr", e.ptr), mk("td", "", SchemaOp.say(e.msg)), mk("td", "sc-kw", e.keyword));
        tr.title = e.schemaPath;
        const go = () => { if (e.at >= 0) PowerUi.select(Docs.get(d.srcId), e.at); };
        tr.onclick = go;
        tr.onkeydown = ev => { if (ev.key === "Enter") go(); };
        return tr;
      }, tb);
      list.replaceChildren(tb);
    }

    v.labels = () => {
      sel.title = T("Tab JSON Schema dùng để kiểm");
      draft.replaceChildren(mk("option", "", T("Draft theo $schema"), { value: "" }), ...SchemaCheck.DRAFTS.map(x => mk("option", "", "draft " + x, { value: x })));
      draft.title = T("Phiên bản JSON Schema (mặc định đọc từ $schema, không có thì 2020-12)");
      link.textContent = T("🔗 Link"); link.title = T("Chép link chia sẻ: dữ liệu + schema + tuỳ chọn");
      if (v.last) render();
    };
    v.show = d => { v.last = d; render(); return true; };
    return v;
  },
};

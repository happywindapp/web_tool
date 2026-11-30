// "openapi-diff" op: this OpenAPI / Swagger tab (new) against another open spec tab (old) → Markdown Breaking / Non-breaking (for the Impact part of a PR); pane: old tab, only breaking, ⧉ / ⬇ Markdown, 🔗 link.
const ApiDiffOp = (() => {
  const OP = "openapi-diff";
  const clean = o => ({ old: typeof o?.old === "string" ? o.old.slice(0, 300) : "", only: o?.only === true });
  const opts = srcId => PowerUi.opts(srcId, OP, clean, () => clean({}));
  const warn = msg => Object.assign(new Error(msg), { warn: true });
  const SPEC = /^(?:openapi:\s*["']?3\.|swagger:\s*["']?2\.)|"(?:openapi"\s*:\s*"3\.|swagger"\s*:\s*"2\.)/m;
  const isSpec = d => !!d && !d.hex && !d.big && d.kind !== "output" && !PreviewPane.isPane(d) && SPEC.test(Docs.text(d).slice(0, 4096));
  function tabs(src) {
    const out = [];
    for (const g of Views.groups.slice(0, Views.count)) for (const id of g.tabs) { const d = Docs.get(id); if (d !== src && isSpec(d) && !out.includes(d)) out.push(d); }
    return out;
  }
  function build(text, name) {
    try { return OpenApiDoc.build(OpenApiOp.parse(text)); }
    catch (e) { throw warn(e.code === "notSpec" ? T("“{name}” không phải OpenAPI 3.x / Swagger 2.0.", { name }) : name + ": " + e.message); }
  }

  const SAY = {
    opRemoved: "Xoá endpoint", opAdded: "Thêm endpoint", deprecated: "Đánh dấu deprecated",
    respRemoved: "Xoá response {status}", respAdded: "Thêm response {status}",
    paramAddedRequired: "Thêm tham số bắt buộc “{name}” ({in})", paramAdded: "Thêm tham số tuỳ chọn “{name}” ({in})", paramRequired: "Tham số “{name}” ({in}) thành bắt buộc",
    paramOptional: "Tham số “{name}” ({in}) thành tuỳ chọn", paramRemoved: "Bỏ tham số “{name}” ({in})",
    bodyRequired: "Request body thành bắt buộc", bodyAddedRequired: "Thêm request body bắt buộc",
    reqFieldAddedRequired: "Request: thêm field bắt buộc “{path}”", reqFieldAdded: "Request: thêm field tuỳ chọn “{path}”", reqFieldRequired: "Request: field “{path}” thành bắt buộc", reqFieldRemoved: "Request: bỏ field “{path}”",
    resFieldRemoved: "Response: xoá field “{path}”", resFieldAdded: "Response: thêm field “{path}”", resFieldOptional: "Response: field “{path}” không còn bắt buộc (có thể thiếu)",
    type: "Đổi kiểu “{path}”: {from} → {to}", enumRemoved: "Bỏ giá trị enum của “{path}”: {values}", enumAdded: "Thêm giá trị enum cho “{path}”: {values}",
  };
  const say = c => T(SAY[c.code] || c.code, { ...c, values: (c.values || []).join(", "), path: c.path || "(body)" });
  const labels = (a, b) => ({ title: T("OpenAPI diff: {old} → {new}", { old: a, new: b }), breaking: "Breaking", safe: "Non-breaking", none: T("Không có thay đổi nào ảnh hưởng hợp đồng API."), cut: T("Có schema lồng quá sâu / tham chiếu vòng ($ref) chưa được so hết — kiểm tay các phần đó.") });

  function run(t, c) {
    const src = Docs.get(c.id), o = opts(c.id), list = tabs(src), old = list.find(d => d.name === o.old) || list[0];
    if (!old) throw warn(T("Mở thêm tab spec bản cũ (OpenAPI / Swagger) để so — tab này là bản mới."));
    const r = ApiDiff.diff(build(Docs.text(old), old.name), build(t, c.name));
    const md = ApiDiff.markdown(r, say, labels(old.name, c.name), o.only);
    const notes = [T("{old} → {new}: {b} breaking · {s} non-breaking.", { old: old.name, new: c.name, b: I18n.num(r.breaking), s: I18n.num(r.safe) })];
    if (r.cut) notes.push(T("Có schema lồng quá sâu / tham chiếu vòng ($ref) chưa được so hết — kiểm tay các phần đó."));
    return { text: md, notes, tone: r.breaking || r.cut ? "warn" : "good", view: { kind: "apidiff", srcId: c.id, r, md, old: old.name, tabs: list.map(d => d.name), o } };
  }
  function set(srcId, o) {
    PowerUi.saveOpts(srcId, OP, clean(o));
    const src = Docs.get(srcId);
    if (src) OutputLink.run(src, OP, true);
  }
  async function share(srcId, oldName) {
    const src = Docs.get(srcId), old = src && tabs(src).find(d => d.name === oldName);
    if (!src || !old) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
    const tab = d => ({ n: d.name, l: d.lang || "", t: Docs.text(d) });
    await PowerUi.shareLink({ v: 1, views: [[tab(src), tab(old)], []], run: OP, opts: { ...opts(srcId), old: old.name } }, n => T("🔗 Đã chép link OpenAPI diff ({n} ký tự): 2 spec + tuỳ chọn.", { n }));
  }
  return { run, set, share, say };
})();

const PvApiDiff = {
  create(p) {
    const { mk, button } = PowerUi;
    const old = mk("select", "sc-sel"), only = mk("input", "", null, { type: "checkbox" }), onlyL = mk("label", "chk");
    const copyB = button("", async () => { const ok = await Dom.copy(v.last.md); StatusBar.msg(ok ? T("⧉ Đã chép Markdown — dán vào mục Impact của PR.") : T("Không chép được vào clipboard."), ok ? "good" : "warn"); });
    const mdB = button("", () => Dom.download(v.last.md, "openapi-diff.md", "text/markdown")), link = button("", () => v.last && ApiDiffOp.share(v.last.srcId, v.last.old));
    const v = { el: mk("div", "pv-apidiff"), tools: [old, onlyL, copyB, mdB, link], last: null };
    const info = mk("div", "sql-info"), list = mk("div", "ad-list");
    v.el.append(info, list);
    const send = () => v.last && ApiDiffOp.set(v.last.srcId, { old: old.value, only: only.checked });
    old.onchange = only.onchange = send;

    function render() {
      const d = v.last, r = d.r, n = I18n.num;
      p.type.textContent = T("OpenAPI diff · {b} breaking", { b: n(r.breaking) });
      old.replaceChildren(...d.tabs.map(name => mk("option", "", name, { value: name })));
      old.value = d.old;
      only.checked = d.o.only;
      info.textContent = T("Bản cũ “{old}” → bản mới (tab nguồn) · endpoint: giữ {kept}, xoá {removed}, thêm {added}.", { old: d.old, kept: n(r.kept), removed: n(r.removed), added: n(r.added) });
      const sec = (lev, title) => {
        const items = r.changes.filter(c => c.level === lev);
        if (!items.length || (lev === "safe" && d.o.only)) return [];
        const ul = mk("ul", "ad-ul");
        for (const c of items) { const li = mk("li", "ad-" + lev); li.append(mk("code", "ad-at", c.at), " — " + ApiDiffOp.say(c)); ul.append(li); }
        return [mk("h5", "ad-h ad-h-" + lev, title + " · " + n(items.length)), ul];
      };
      const parts = [...sec("breaking", "Breaking"), ...sec("safe", "Non-breaking")];
      list.replaceChildren(...(parts.length ? parts : [mk("div", "sc-ok", T("✔ Không có thay đổi nào ảnh hưởng hợp đồng API."))]));
    }
    v.labels = () => {
      old.title = T("Tab spec bản cũ");
      onlyL.replaceChildren(only, T("Chỉ breaking"));
      copyB.textContent = T("⧉ Markdown"); copyB.title = T("Chép Markdown (dán vào mục Impact của PR)");
      mdB.textContent = T("⬇ Markdown"); mdB.title = T("Tải openapi-diff.md");
      link.textContent = T("🔗 Link"); link.title = T("Chép link chia sẻ: 2 spec + tuỳ chọn");
      if (v.last) render();
    };
    v.show = d => { v.last = d; render(); return true; };
    return v;
  },
};

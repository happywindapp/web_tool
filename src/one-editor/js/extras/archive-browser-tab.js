// Interactive archive browser tab (.zip / .tar / .tar.gz / .tgz): browse folders without extracting, filter, preview text/JSON/image, open a file as a tab, or extract selected items.
const ArchiveView = (() => {
  const views = new Map();
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (cls, text, title, run) => { const b = el("button", cls, text); b.type = "button"; b.title = title; b.onclick = run; return b; };

  async function loadEntries(blob, name) {
    const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    if (head[0] === 0x50 && head[1] === 0x4b) return { kind: "zip", items: await Zip.read(blob) };
    return Tar.open(new Uint8Array(await blob.arrayBuffer()), name);
  }

  function build(doc) {
    const rec = ArchiveTab.rec(doc.id);
    const v = { doc, rec, tree: null, folder: "", filter: "", sel: new Set(), busy: false, url: "" };
    const ui = v.ui = {
      root: el("div", "fi arc-view"),
      bar: el("div", "fi-bar"),
      up: btn("fi-nav", "⬆", T("Lên folder cha"), () => go(ArchiveTreePure.parentOf(v.folder))),
      title: el("b", "tr-title", "🗜 " + doc.name),
      path: el("span", "fi-count"),
      q: Object.assign(el("input", "arc-filter"), { type: "text", placeholder: T("Lọc tên file trong gói…"), spellcheck: false }),
      openB: btn("fi-nav", T("↗ Mở tab"), T("Mở file đang chọn thành tab tạm ở view bên cạnh"), () => openSelected()),
      extB: btn("fi-nav", T("⬇ Trích chọn"), T("Giải nén các file đã chọn (tải xuống hoặc vào folder đang mở)"), () => extractSelected()),
      info: el("span", "fi-count"),
      body: el("div", "arc-body"),
      list: el("div", "arc-list"),
      prev: el("div", "arc-prev"),
    };
    ui.bar.append(ui.up, ui.title, ui.path, ui.q, ui.openB, ui.extB, ui.info);
    ui.body.append(ui.list, ui.prev);
    ui.root.dataset.i18nSkip = "";
    ui.root.append(ui.bar, ui.body);
    ui.q.addEventListener("input", () => { v.filter = ui.q.value; paintList(v); });
    views.set(doc.id, v);
    initLoad(v);
    return v;
  }

  async function initLoad(v) {
    if (!v.rec?.blob) {
      if (v.doc.handle) {
        v.ui.list.replaceChildren(btn("imt-ask", T("Bấm để đọc lại “{name}” từ đĩa.", { name: v.doc.name }), async () => {
          try {
            if (v.doc.handle.requestPermission) await v.doc.handle.requestPermission({ mode: "read" });
            v.rec.blob = await v.doc.handle.getFile();
            initLoad(v);
          } catch (e) { StatusBar.msg(e.message, "bad"); }
        }));
      } else v.ui.list.replaceChildren(el("p", "muted", T("Không còn dữ liệu gói nén sau F5 — mở lại file.")));
      return;
    }
    v.ui.list.replaceChildren(el("p", "muted", T("Đang đọc mục lục file nén…")));
    try {
      const r = await loadEntries(v.rec.blob, v.doc.name);
      v.tree = ArchiveTreePure.build(r.items);
      v.ui.info.textContent = T("{n} file · {s}", { n: I18n.num(v.tree.totalFiles), s: FolderFmt.size(v.tree.totalSize) }) + (v.tree.skipped ? " · " + T("bỏ qua {k} liên kết", { k: v.tree.skipped }) : "");
      paintList(v);
    } catch (e) {
      v.ui.list.replaceChildren(el("p", "bad", "✖ " + e.message));
    }
  }

  const go = (v, p) => { v.folder = p; v.sel.clear(); paintList(v); };

  function paintList(v) {
    if (!v.tree) return;
    v.ui.up.disabled = !v.folder;
    v.ui.path.textContent = "/" + v.folder;
    const rows = ArchiveTreePure.list(v.tree, v.folder, v.filter);
    const tb = el("table", "rx-tab arc-tab"), hr = el("tr");
    hr.append(el("th", "", ""), el("th", "", T("Tên")), el("th", "", T("Kích thước")), el("th", "", T("Ngày sửa")));
    tb.append(hr);
    for (const item of rows.slice(0, 1000)) {
      const tr = el("tr", v.sel.has(item.path) ? "on" : "");
      const ck = Object.assign(el("input", ""), { type: "checkbox", checked: v.sel.has(item.path) });
      ck.hidden = !!item.dir;
      ck.onchange = e => { e.stopPropagation(); if (ck.checked) v.sel.add(item.path); else v.sel.delete(item.path); tr.classList.toggle("on", ck.checked); updateBtns(v); };
      const c0 = el("td"); c0.append(ck);
      const nameTxt = item.dir ? "📁 " + item.name : "📄 " + (v.filter ? item.path : item.name);
      tr.append(c0, el("td", "arc-name", nameTxt), el("td", "sql-num", item.dir ? "—" : FolderFmt.size(item.size)), el("td", "", item.date ? item.date.toLocaleDateString(I18n.lang) : "—"));
      tr.onclick = e => {
        if (e.target === ck) return;
        if (item.dir) { go(v, item.path); return; }
        v.sel.clear(); v.sel.add(item.path);
        tb.querySelectorAll("tr.on").forEach(r => r.classList.remove("on"));
        tb.querySelectorAll("input[type=checkbox]").forEach(c => { c.checked = false; });
        tr.classList.add("on"); ck.checked = true;
        updateBtns(v);
        previewItem(v, item);
      };
      tr.ondblclick = () => { if (!item.dir) openItem(v, item); };
      tb.append(tr);
    }
    if (!rows.length) v.ui.list.replaceChildren(el("p", "muted", T("Không có mục nào.")));
    else v.ui.list.replaceChildren(tb);
    updateBtns(v);
  }

  function selectedItems(v) {
    if (!v.tree) return [];
    const out = [];
    for (const f of v.tree.index.values()) for (const it of f.files) if (v.sel.has(it.path)) out.push(it);
    return out;
  }

  function updateBtns(v) {
    const n = selectedItems(v).length;
    v.ui.openB.disabled = n !== 1;
    v.ui.extB.disabled = n === 0;
  }

  async function previewItem(v, item) {
    if (v.url) { URL.revokeObjectURL(v.url); v.url = ""; }
    v.ui.prev.replaceChildren(el("p", "muted", T("Đang nạp xem trước…")));
    try {
      const bytes = await item.entry.bytes();
      if (ImageKit.mimeOf(item.name, bytes.subarray(0, 16))) {
        const b = new Blob([bytes], { type: ImageKit.mimeOf(item.name, bytes.subarray(0, 16)) });
        v.url = URL.createObjectURL(b);
        const im = el("img", "arc-img"); im.src = v.url; im.alt = item.name;
        v.ui.prev.replaceChildren(el("div", "arc-phead", item.path + " · " + FolderFmt.size(bytes.length)), im);
        return;
      }
      if (bytes.subarray(0, 4096).includes(0)) {
        v.ui.prev.replaceChildren(el("div", "arc-phead", item.path + " · " + T("nhị phân")), el("pre", "arc-pre", await HexDump.ofFile(new Blob([bytes]), 8192)));
        return;
      }
      const text = new TextDecoder().decode(bytes.subarray(0, 262144));
      v.ui.prev.replaceChildren(el("div", "arc-phead", item.path + (bytes.length > 262144 ? " · " + T("256 KB đầu") : "")), el("pre", "arc-pre", text));
    } catch (e) { v.ui.prev.replaceChildren(el("p", "bad", "✖ " + e.message)); }
  }

  async function openItem(v, item) {
    try {
      const bytes = await item.entry.bytes();
      const gi = Views.count > 1 ? Views.other(Math.max(0, Views.where(v.doc.id))) : Views.focused;
      const mime = ImageKit.mimeOf(item.name, bytes.subarray(0, 16));
      if (mime) { await ImageTab.open(new Blob([bytes], { type: mime }), { name: item.name, gi }); return; }
      if (PdfTab.isPdf(item.name, bytes.subarray(0, 1024))) { await PdfTab.open(new Blob([bytes], { type: "application/pdf" }), { name: item.name, gi }); return; }
      const text = new TextDecoder().decode(bytes);
      const d = Docs.create({ kind: "temp", name: item.name, text });
      Views.open(d, gi, true);
      PhoneLayout.show(gi + 1);
    } catch (e) { StatusBar.msg(T("Không mở được “{name}”: {msg}", { name: item.name, msg: e.message }), "bad"); }
  }

  const openSelected = v => { const [it] = selectedItems(v); if (it) openItem(v, it); };

  async function extractSelected(v) {
    const list = selectedItems(v);
    if (!list.length) return;
    try {
      if (list.length === 1) {
        const bytes = await list[0].entry.bytes();
        Dom.download(new Blob([bytes]), list[0].name, "application/octet-stream");
        StatusBar.msg(T("Đã trích “{name}”.", { name: list[0].name }), "good");
        return;
      }
      const entries = [];
      for (const it of list) entries.push({ name: it.path, data: await it.entry.bytes(), date: it.date || new Date() });
      Dom.download(await Zip.create(entries), OutputOps.baseName(v.doc.name) + "-selected.zip", "application/zip");
      StatusBar.msg(T("Đã trích {n} file thành ZIP.", { n: list.length }), "good");
    } catch (e) { StatusBar.msg(T("Không trích được: {msg}", { msg: e.message }), "bad"); }
  }

  function mount(g) {
    const doc = Docs.get(g.active), active = doc?.kind === "archive";
    for (const [id, x] of views) if (id !== g.active && x.ui.root.parentNode === g.el) x.ui.root.hidden = true;
    if (!active) return;
    const v = views.get(doc.id) || build(doc);
    g.el.classList.add("is-folder");
    if (g.arcPh) g.arcPh.hidden = true;
    if (v.ui.root.parentNode !== g.el) g.el.append(v.ui.root);
    v.ui.root.hidden = false;
  }

  Docs.on((type, doc) => {
    const v = views.get(doc.id);
    if (type === "remove" && v) { if (v.url) URL.revokeObjectURL(v.url); v.ui.root.remove(); views.delete(doc.id); }
  });
  return { mount };
})();

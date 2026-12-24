// Archive tab (kind "archive", 🗜) entry in the main page: routing, hot exit, mount; the interactive browser lives in one-editor-extras.js (ArchiveView).
const ArchiveTab = (() => {
  const recs = new Map(), KEEP = 20 << 20;
  const isArchive = name => ArchiveTreePure.isArchiveName(name);
  const loaded = () => typeof ArchiveView !== "undefined";

  async function open(nodeOrBlob, o = {}) {
    const isNode = nodeOrBlob && typeof nodeOrBlob.read === "function";
    const name = o.name || (isNode ? nodeOrBlob.name : nodeOrBlob?.name) || "archive.zip";
    const handle = o.handle || (isNode ? nodeOrBlob.handle : null);
    const parent = o.parent || (isNode ? nodeOrBlob.parent : null);
    const gi = o.gi ?? Views.focused;
    if (handle) for (const r of recs.values()) if (r.doc.handle && await r.doc.handle.isSameEntry(handle).catch(() => false)) {
      Views.open(r.doc, Views.where(r.doc.id) >= 0 ? Views.where(r.doc.id) : gi);
      return r.doc;
    }
    const blob = isNode ? (await nodeOrBlob.read()).file : nodeOrBlob;
    const doc = Docs.create({ kind: "archive", name, handle, readOnly: true });
    recs.set(doc.id, { doc, blob, parent });
    if (o.show === false) Views.add(doc, gi); else Views.open(doc, gi);
    return doc;
  }

  function mount(g) {
    if (loaded()) { ArchiveView.mount(g); return; }
    const r = recs.get(g.active);
    g.arcPh ??= Object.assign(document.createElement("div"), { className: "fi pdt-ph" });
    if (!r) { g.arcPh.hidden = true; return; }
    g.el.classList.add("is-folder");
    if (g.arcPh.parentNode !== g.el) g.el.append(g.arcPh);
    g.arcPh.hidden = false;
    g.arcPh.textContent = T("Đang nạp trình duyệt file nén…");
    PowerTools.load().then(() => Views.groups.slice(0, Views.count).forEach(x => ArchiveView.mount(x)), e => {
      g.arcPh.textContent = T("Không nạp được trình duyệt file nén: {msg}", { msg: e.message });
      StatusBar.msg(e.message, "bad");
    });
  }

  const saved = doc => { const r = recs.get(doc.id); return r && !doc.handle && r.blob && r.blob.size <= KEEP ? { blob: r.blob } : {}; };
  const adopt = (doc, s) => { if (!recs.has(doc.id)) recs.set(doc.id, { doc, blob: s?.blob instanceof Blob ? s.blob : null, parent: null }); };
  Docs.on((type, doc) => { if (type === "remove") recs.delete(doc.id); });
  return { open, mount, saved, adopt, isArchive, rec: id => recs.get(id) };
})();

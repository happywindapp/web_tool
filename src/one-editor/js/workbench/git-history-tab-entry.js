// Git history tab (kind "githist", ⎇, read-only) entry in the main page: open for a repo or one file, hot exit, mount; the view lives in one-editor-extras.js (GitHistoryView).
const GitHistoryTab = (() => {
  const recs = new Map();
  const loaded = () => typeof GitHistoryView !== "undefined";

  // Deepest open repo that holds the file of a tab → { repo, rel } or null (a repo may sit inside another one).
  async function find(doc) {
    let best = null;
    if (doc?.handle) for (const r of GitStatus.list()) {
      const rel = await r.node.handle.resolve(doc.handle);
      if (rel?.length && (!best || rel.length < best.n)) best = { repo: r.node, rel: rel.join("/"), n: rel.length };
    }
    return best;
  }

  // repo: the repo's folder node; rel: path of one file ("" = every commit).
  async function open(repo, rel = "") {
    if (!repo?.handle) { StatusBar.msg(T("Chưa mở repo Git có quyền đọc .git."), "warn"); return; }
    let r = [...recs.values()].find(x => x.path === repo.path && x.rel === rel);
    if (!r) {
      const doc = Docs.create({ kind: "githist", name: (rel ? rel.split("/").pop() : repo.name) + " — Git", readOnly: true });
      recs.set(doc.id, r = { doc, path: repo.path, rel });
    }
    // Another folder of the same name is open now: the old tab starts over with it.
    else if (r.handle && !await r.handle.isSameEntry(repo.handle) && loaded()) GitHistoryView.restart(r.doc.id);
    const at = Views.where(r.doc.id), gi = at >= 0 ? at : Views.focused;
    Views.open(r.doc, gi);
    PhoneLayout.show(gi + 1);
  }

  // The file of a tab when it is inside an open repo.
  async function openFile(doc) {
    const hit = await find(doc && Docs.root(doc));
    if (hit) { await open(hit.repo, hit.rel); return; }
    StatusBar.msg(T("File này không nằm trong repo Git đang mở ở Explorer."), "warn");
  }
  const openNode = node => { const r = GitStatus.repoOf(node); if (r) open(r.node, node === r.node ? "" : node.path.slice(r.node.path.length + 1)); };

  function mount(g) {
    if (loaded()) { GitHistoryView.mount(g); return; }
    const r = recs.get(g.active);
    if (!r) { if (g.ghPh) g.ghPh.hidden = true; return; }
    g.ghPh ??= Object.assign(document.createElement("div"), { className: "fi pdt-ph" });
    g.el.classList.add("is-folder");
    if (g.ghPh.parentNode !== g.el) g.el.append(g.ghPh);
    g.ghPh.hidden = false;
    g.ghPh.textContent = T("Đang nạp lịch sử Git…");
    PowerTools.load().then(() => Views.groups.slice(0, Views.count).forEach(x => GitHistoryView.mount(x)), e => { g.ghPh.textContent = e.message; StatusBar.msg(e.message, "bad"); });
  }

  const saved = doc => { const r = recs.get(doc.id); return r ? { path: r.path, rel: r.rel } : undefined; };
  const adopt = (doc, s) => recs.set(doc.id, { doc, path: typeof s?.path === "string" ? s.path : "", rel: typeof s?.rel === "string" ? s.rel : "" });
  Docs.on((type, doc) => { if (type === "remove") recs.delete(doc.id); });
  return { find, open, openFile, openNode, mount, saved, adopt, rec: id => recs.get(id) };
})();

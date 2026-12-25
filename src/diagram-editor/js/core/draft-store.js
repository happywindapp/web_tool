// Drafts shared by every browser tab of this tool: a tab writes only what it changed, and a draft another tab wrote meanwhile goes to the version history instead of being lost.
const DraftStore = (() => {
  const seen = new Map(), unsaved = new Map(), kept = new Map();
  const same = (a, b) => !!a && !!b && a.code === b.code && a.config === b.config;

  // fallback: what the tab shows when nothing is stored yet. A draft that could not be stored is kept in memory while the page is open.
  function load(id, store, fallback) {
    const d = store.get("draft", null), v = { code: d?.code ?? fallback.code, config: d?.config || fallback.config };
    seen.set(id, v);
    return unsaved.get(id) || v;
  }
  // Two tabs edited in turns must not fill the history: each tab keeps only the last draft it set aside.
  function setAside(id, store, d) {
    if (!(d.code ?? "").trim()) return true;
    VersionHistory.add(store, d.code, d.config ?? "", true);
    const top = VersionHistory.list(store)[0];
    if (!same(top, { code: d.code, config: d.config ?? "" })) return false;
    if (kept.has(id) && kept.get(id) !== top.t) VersionHistory.remove(store, kept.get(id));
    kept.set(id, top.t);
    return true;
  }
  // → "same" (nothing to write) | "ok" | "kept" (the other tab's draft is now in the history) | "fail" (nothing was overwritten)
  function save(id, store, code, config) {
    const next = { code, config }, last = seen.get(id);
    if (same(next, last)) { unsaved.delete(id); return "same"; }
    const cur = store.get("draft", null), foreign = !!cur && !!last && !same(cur, last) && !same(cur, next);
    if ((foreign && !setAside(id, store, cur)) || !store.set("draft", next)) { unsaved.set(id, next); return "fail"; }
    seen.set(id, next); unsaved.delete(id);
    return foreign ? "kept" : "ok";
  }
  return { load, save };
})();
if (typeof module !== "undefined") module.exports = { DraftStore };

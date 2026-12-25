// Trade ledger in localStorage ("ledger"), the only source of holdings; the old "positions" key is migrated once and then left untouched as a backup.
const LedgerStore = (() => {
  const VERSION = 1, listeners = [];
  let entries = [], rejected = [], known = new Set(), locked = false, unsaved = false, computed = null;

  const remember = () => { for (const x of entries) known.add(x.id); };
  function read() {
    const v = Prefs.get("ledger", null);
    computed = null;
    // Corrupt or written by a newer version → read-only, so nothing overwrites it.
    locked = v ? v.v !== VERSION || !Array.isArray(v.entries) : Prefs.has("ledger");
    if (locked) { entries = []; rejected = []; return; }
    if (v) { ({ entries, rejected } = Ledger.clean(v.entries)); known = new Set(); remember(); return; }
    entries = LedgerMerge.fromPositions(Prefs.get("positions", {})); rejected = [];
    remember();
    if (entries.length) save();
  }
  // Unsaved changes stay in memory; rows another tab stored meanwhile are taken in, so the next save cannot drop them.
  function mergeStored() {
    const v = Prefs.get("ledger", null);
    if (!v) return;
    if (v.v !== VERSION || !Array.isArray(v.entries)) { locked = true; return; }
    locked = false;
    const c = Ledger.clean(v.entries), fresh = c.entries.filter(x => !known.has(x.id));
    rejected = c.rejected;
    if (fresh.length) { entries = [...entries, ...fresh]; computed = null; remember(); }
  }
  const save = () => (unsaved = !Prefs.set("ledger", { v: VERSION, entries: [...entries, ...rejected] }));
  const reload = () => { if (unsaved) mergeStored(); else read(); };
  const emit = () => listeners.forEach(f => f());
  addEventListener("storage", e => { if (e.key && e.key.endsWith(".vn-stock-price-board.ledger")) { reload(); emit(); } });

  // fn(entries) → next entries. Returns "" or the reason it was not (fully) done: "locked" | "full" | "oversell" | "storage" (kept in memory only).
  function update(fn) {
    reload();
    if (locked) return "locked";
    const next = fn(entries);
    if (next === entries) return "";
    if (next.length > Ledger.MAX) return "full";
    if (Ledger.newErrors(entries, next).length) return "oversell";
    entries = next; computed = null; remember();
    save();
    emit();
    return unsaved ? "storage" : "";
  }

  read();
  const replay = () => computed ||= Ledger.replay(entries);
  return { update, replay, all: () => entries.slice(), of: sym => entries.filter(e => e.sym === sym),
    status: () => ({ locked, unsaved, rejected: rejected.length }), onChange: f => listeners.push(f) };
})();

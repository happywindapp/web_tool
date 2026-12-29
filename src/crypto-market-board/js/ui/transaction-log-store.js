// Transaction log store (localStorage, up to 5,000 entries): multiplicity dedupe, explicit overflow & quota-safe writes.
const TxLog = (() => {
  const MAX = 5000;
  let seq = 0;
  const uid = () => Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);
  const keyOf = x => `${x.sym}|${x.side}|${x.qty}|${x.price}|${x.time}`;
  const clean = (arr, max = MAX) => Array.isArray(arr) ? arr
    .filter(x => x && CoinParse.isSymbol(x.sym) && (x.side === "buy" || x.side === "sell") && Number.isFinite(+x.qty) && +x.qty > 0 && Number.isFinite(+x.price) && +x.price >= 0)
    .slice(0, max)
    .map(x => {
      const out = {
        id: /^[a-z0-9]{4,20}$/.test(x.id || "") ? x.id : uid(),
        sym: x.sym,
        side: x.side,
        qty: +x.qty,
        price: +x.price,
        fee: Number.isFinite(+x.fee) && +x.fee > 0 ? +x.fee : 0,
        time: Number.isFinite(+x.time) && +x.time > 0 ? +x.time : Date.now(),
        note: typeof x.note === "string" ? x.note.slice(0, 200) : "",
      };
      if (typeof x.dateOnly === "boolean") out.dateOnly = x.dateOnly;
      if (typeof x.group === "string" && /^[a-zA-Z0-9_-]{1,40}$/.test(x.group)) out.group = x.group;
      return out;
    }) : [];

  let list = clean(Prefs.get("txLog", []));
  const fns = [];
  const reload = () => { list = clean(Prefs.get("txLog", [])); };
  const commit = next => {
    if (!Prefs.set("txLog", next)) return false;
    list = next;
    fns.forEach(f => f());
    return true;
  };
  addEventListener("storage", e => { if (e.key === Prefs.P + "txLog") { reload(); fns.forEach(f => f()); } });

  function add(tx) {
    reload();
    const item = clean([tx], 1)[0];
    if (!item) return { added: 0, duplicate: 0, overflow: 0, saved: false, invalid: true, ids: [] };
    if (list.length >= MAX) return { added: 0, duplicate: 0, overflow: 1, saved: false, ids: [] };
    const next = [item, ...list];
    if (!commit(next)) return { added: 0, duplicate: 0, overflow: 0, saved: false, ids: [] };
    return { added: 1, duplicate: 0, overflow: 0, saved: true, ids: [item.id] };
  }

  function removeMany(ids) {
    reload();
    const drop = new Set(Array.isArray(ids) ? ids : []);
    if (!drop.size) return { removed: 0, saved: true };
    const next = list.filter(x => !drop.has(x.id));
    const removed = list.length - next.length;
    if (!removed) return { removed: 0, saved: true };
    if (!commit(next)) return { removed: 0, saved: false };
    return { removed, saved: true };
  }

  const remove = id => removeMany([id]);

  // Multiplicity dedupe: 2 identical fills in one import stay 2; re-importing the same file adds 0.
  function merge(raw) {
    reload();
    const have = new Map();
    for (const x of list) { const k = keyOf(x); have.set(k, (have.get(k) || 0) + 1); }
    const toAdd = [];
    let duplicate = 0;
    for (const x of clean(raw, Infinity)) {
      const k = keyOf(x), left = have.get(k) || 0;
      if (left > 0) { have.set(k, left - 1); duplicate++; }
      else toAdd.push(x);
    }
    const room = Math.max(0, MAX - list.length);
    const overflow = Math.max(0, toAdd.length - room);
    const accepted = toAdd.slice(0, room);
    if (!accepted.length) return { added: 0, duplicate, overflow, saved: true, ids: [] };
    const next = [...list, ...accepted].sort((a, b) => (b.time || 0) - (a.time || 0));
    if (!commit(next)) return { added: 0, duplicate, overflow, saved: false, ids: [] };
    return { added: accepted.length, duplicate, overflow, saved: true, ids: accepted.map(x => x.id) };
  }

  return { MAX, all: () => list.slice(), add, remove, removeMany, merge, onChange: f => fns.push(f) };
})();

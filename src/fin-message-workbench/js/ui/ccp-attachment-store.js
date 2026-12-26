// In-memory-only CCP CSV attachment store (per tab, never written to localStorage, IndexedDB, share links, or JSON exports).
const FinAttach = (() => {
  const byTab = new Map();
  const isAllowed = tab => tab === "ccp";

  function normalize(entry) {
    const parsed = entry.parsed || FinCcpCsv.parse(entry.name, entry.text);
    return { name: entry.name, text: entry.text, parsed };
  }

  function set(tab, items) {
    if (!isAllowed(tab)) return [];
    const next = [];
    const seen = new Map();
    for (const raw of items || []) {
      const it = normalize(raw);
      if (!it.parsed.kind) continue;
      if (seen.has(it.name)) next[seen.get(it.name)] = it;
      else { seen.set(it.name, next.length); next.push(it); }
    }
    byTab.set(tab, next);
    return next.slice();
  }

  function add(tab, items) {
    if (!isAllowed(tab)) return [];
    const cur = (byTab.get(tab) || []).slice();
    const seen = new Map(cur.map((x, i) => [x.name, i]));
    for (const raw of items || []) {
      const it = normalize(raw);
      if (!it.parsed.kind) continue;
      if (seen.has(it.name)) cur[seen.get(it.name)] = it;
      else { seen.set(it.name, cur.length); cur.push(it); }
    }
    byTab.set(tab, cur);
    return cur.slice();
  }

  function remove(tab, name) {
    if (!isAllowed(tab)) return;
    byTab.set(tab, (byTab.get(tab) || []).filter(x => x.name !== name));
  }

  function clear(tab) {
    byTab.delete(tab);
  }

  const list = tab => (isAllowed(tab) ? (byTab.get(tab) || []).slice() : []);
  const count = tab => (isAllowed(tab) ? (byTab.get(tab) || []).length : 0);

  // Separates recognized CCP CSVs from .fin entries; Bond/Carbon leave all entries untouched.
  function splitEntries(entries, tab) {
    if (!isAllowed(tab)) return { finEntries: entries.slice(), csvItems: [], ignoredCsv: 0, oversizedCsv: [] };
    const finEntries = [], csvItems = [], oversizedCsv = [];
    let ignoredCsv = 0;
    for (const e of entries) {
      if (!FinCcpCsv.isCsvName(e.name)) { finEntries.push(e); continue; }
      const parsed = FinCcpCsv.parse(e.name, e.text);
      if (parsed.tooLarge) oversizedCsv.push(e.name);
      else if (!parsed.kind) ignoredCsv++;
      else csvItems.push({ name: e.name, text: e.text, parsed });
    }
    return { finEntries, csvItems, ignoredCsv, oversizedCsv };
  }

  return { set, add, remove, clear, list, count, splitEntries };
})();

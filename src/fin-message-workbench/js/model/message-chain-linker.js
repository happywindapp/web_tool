// Groups messages of one parse into chains: shared reference values (:20:/:21:, 20C SEME/PREV/RELA/TRRF/CORP/PCTI) plus ACK/NAK ↔ echoed original.
// → {chains: number[][] (groups of 2+), groups: number[][] (all groups incl. singletons), chainOf: number[] (−1 = alone), links: [{from, to, key, ref}]}.
const FinChain = (() => {
  // own = the message's own reference; ptr = points at another message's reference.
  const REF_KEYS = { "20": "own", "20C::SEME": "own", "20C::CORP": "own", "21": "ptr", "20C::PREV": "ptr", "20C::RELA": "ptr", "20C::TRRF": "ptr", "20C::PCTI": "ptr" };
  const KEY_PRIORITY = ["20C::TRRF", "20C::SEME", "20", "20C::CORP", "20C::RELA", "20C::PREV", "21", "20C::PCTI"];

  function refsOf(m) {
    if (!m || m.kind === "ack") return [];
    const out = [];
    for (const it of FinIdentify.view(m).items) {
      const role = REF_KEYS[it.key], ref = it.value.trim();
      if (!role || !ref || ref.toUpperCase() === "NONREF") continue;
      out.push({ key: it.key, role, ref });
    }
    return out;
  }

  function primaryOwnRef(m) {
    for (const r of refsOf(m)) if (r.role === "own") return r.ref;
    return "";
  }

  // Pick a stable representative reference for a group (prefer trade/message own refs over pointers).
  function groupKey(indexes, messages) {
    const byKey = new Map();
    for (const i of indexes) {
      const m = messages[i];
      if (!m || m.kind === "ack") continue;
      for (const r of refsOf(m)) if (!byKey.has(r.key)) byKey.set(r.key, r.ref);
    }
    for (const k of KEY_PRIORITY) if (byKey.has(k)) return byKey.get(k);
    return `#${(indexes[0] ?? 0) + 1}`;
  }

  function link(messages) {
    const parent = messages.map((_, i) => i);
    const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb); };
    const byRef = new Map(), links = [];
    messages.forEach((m, i) => {
      if (m.kind === "ack") {
        if (m.ack && m.ack.echoIndex >= 0) { union(i, m.ack.echoIndex); links.push({ from: i, to: m.ack.echoIndex, key: "ack", ref: "" }); }
        return;
      }
      for (const { key, role, ref } of refsOf(m)) {
        if (!byRef.has(ref)) byRef.set(ref, []);
        byRef.get(ref).push({ i, key, role });
      }
    });
    for (const [ref, list] of byRef) {
      for (const x of list.slice(1)) union(list[0].i, x.i);
      // One display edge per pointer, to the owner of the reference (else the first message carrying it, e.g. TRRF of MT518).
      const owner = list.find(x => x.role === "own") || list[0];
      for (const p of list) if (p.role === "ptr" && p.i !== owner.i) links.push({ from: p.i, to: owner.i, key: p.key, ref });
    }
    const map = new Map();
    messages.forEach((_, i) => { const r = find(i); if (!map.has(r)) map.set(r, []); map.get(r).push(i); });
    const groups = [...map.values()];
    const chains = groups.filter(g => g.length > 1);
    const chainOf = messages.map(() => -1);
    chains.forEach((g, k) => g.forEach(i => { chainOf[i] = k; }));
    return { chains, groups, chainOf, links };
  }

  return { link, refsOf, primaryOwnRef, groupKey, REF_KEYS };
})();

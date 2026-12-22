// Groups messages of one parse into chains: shared reference values (:20:/:21:, 20C SEME/PREV/RELA/TRRF/CORP/PCTI) plus ACK/NAK ↔ echoed original.
// → {chains: number[][] (message indexes, only groups of 2+), chainOf: number[] (−1 = alone), links: [{from, to, key, ref}]}.
const FinChain = (() => {
  // own = the message's own reference; ptr = points at another message's reference.
  const REF_KEYS = { "20": "own", "20C::SEME": "own", "20C::CORP": "own", "21": "ptr", "20C::PREV": "ptr", "20C::RELA": "ptr", "20C::TRRF": "ptr", "20C::PCTI": "ptr" };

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
      for (const it of FinIdentify.view(m).items) {
        const role = REF_KEYS[it.key], ref = it.value.trim();
        if (!role || !ref || ref.toUpperCase() === "NONREF") continue;
        if (!byRef.has(ref)) byRef.set(ref, []);
        byRef.get(ref).push({ i, key: it.key, role });
      }
    });
    for (const [ref, list] of byRef) {
      for (const x of list.slice(1)) union(list[0].i, x.i);
      // One display edge per pointer, to the owner of the reference (else the first message carrying it, e.g. TRRF of MT518).
      const owner = list.find(x => x.role === "own") || list[0];
      for (const p of list) if (p.role === "ptr" && p.i !== owner.i) links.push({ from: p.i, to: owner.i, key: p.key, ref });
    }
    const groups = new Map();
    messages.forEach((_, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); });
    const chains = [...groups.values()].filter(g => g.length > 1);
    const chainOf = messages.map(() => -1);
    chains.forEach((g, k) => g.forEach(i => { chainOf[i] = k; }));
    return { chains, chainOf, links };
  }

  return { link };
})();

// Notes index, pure (node test): one note → tags / links / open tasks with source lines; Vietnamese-aware search; links of all notes → edges and problems; nearest notes for the graph.
const NoteScan = (() => {
  const MAX_CHARS = 512 * 1024, MAX_ITEMS = 2000;

  // Reads the same tree as the preview, so code, URLs and escaped characters count the same way in both.
  function parse(text) {
    const front = NoteRefs.front(text), out = { aliases: front.aliases, tags: front.tags.map(t => [t, 1]), links: [], tasks: [], cut: text.length > MAX_CHARS };
    const walk = (nodes, line) => {
      for (const n of nodes) {
        if (!n || typeof n !== "object" || n.t === "pre" || n.t === "code" || n.t === "diagram") continue;
        const at = n.ln || n.line || line;
        if (n.wiki !== undefined && out.links.length < MAX_ITEMS) { const m = /^([^#|\\]*)(?:#([^|\\]*))?/.exec(n.wiki); out.links.push({ name: m[1].trim(), k: NoteRefs.key(m[1]), head: (m[2] || "").trim(), label: MdInline.text(n.c), line: at }); continue; }
        if (n.tag && out.tags.length < MAX_ITEMS) { out.tags.push([n.tag.replace(/\/+$/, "").toLowerCase(), at]); continue; }
        if (n.t === "li" && n.a?.class === "task" && n.c[0]?.t === "input" && !("checked" in n.c[0].a) && out.tasks.length < MAX_ITEMS) { const text = MdInline.text(n.c.slice(1).filter(x => typeof x === "string" || !/^(?:ul|ol)$/.test(x.t))).replace(/\s+/g, " ").trim(); if (text) out.tasks.push({ text, line: at }); }
        if (n.c) walk(n.c, at);
      }
    };
    walk(MdRender.parse(out.cut ? text.slice(0, MAX_CHARS) : text, { wiki: true }), 1);
    return out;
  }

  // Typed without marks ⇒ marks do not matter ("ghi chu" finds "Ghi chú"); typed with marks ⇒ they do.
  const lower = s => s.normalize("NFC").toLowerCase();
  const bare = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\u0111/g, "d");
  const foldFor = q => bare(q) === lower(q) ? bare : lower;
  // → [{ line, text }] (first max lines), n = matching lines.
  function find(text, q, max = 20) {
    const f = foldFor(q), x = f(q.trim()), hits = [];
    let n = 0;
    if (!x || !f(text).includes(x)) return { hits, n };
    text.split("\n").forEach((s, i) => { const at = f(s).indexOf(x); if (at < 0) return; if (n++ < max) hits.push({ line: i + 1, text: (at > 60 ? "…" + s.slice(at - 40) : s).trim().slice(0, 160) }); });
    return { hits, n };
  }

  // notes: [{ id, name, refs, info }] → { edges: [{ from, to, line }], bad: [{ from, name, line, why }] }.
  function relate(notes) {
    const ids = new Set(notes.map(n => n.id)), by = new Map(), alias = new Map(), add = (m, k, id) => { if (k) { const l = m.get(k) || []; if (!l.includes(id)) m.set(k, [...l, id]); } };
    for (const n of notes) { add(by, NoteRefs.key(n.name), n.id); n.info.aliases.forEach(a => add(alias, NoteRefs.key(a), n.id)); }
    const edges = [], bad = [];
    for (const n of notes) for (const l of n.info.links) {
      const r = NoteRefs.resolve(n.refs, l.k, id => ids.has(id), k => by.get(k) || [], k => alias.get(k) || []);
      if (r.id) edges.push({ from: n.id, to: r.id, line: l.line }); else bad.push({ from: n.id, name: l.name, line: l.line, why: r.many ? "many" : r.gone ? "gone" : "none" });
    }
    return { edges, bad };
  }

  // Notes within `depth` links of `center` (0 = all), nearest first; each note once, so loops end.
  function near(ids, edges, center, depth) {
    const next = new Map(ids.map(id => [id, []]));
    for (const e of edges) if (e.from !== e.to && next.has(e.from) && next.has(e.to)) { next.get(e.from).push(e.to); next.get(e.to).push(e.from); }
    const dist = new Map();
    if (next.has(center)) {
      dist.set(center, 0);
      for (const id of dist.keys()) { const d = dist.get(id); if (depth && d >= depth) continue; for (const x of next.get(id)) if (!dist.has(x)) dist.set(x, d + 1); }
    }
    if (!depth || !next.has(center)) [...ids].sort((a, b) => next.get(b).length - next.get(a).length).forEach(id => { if (!dist.has(id)) dist.set(id, Infinity); });
    return dist;
  }

  // Force layout, same picture every time: n points, links [i, j] → [[x, y]] around 0.
  function layout(n, links, rounds = 160) {
    const p = Array.from({ length: n }, (_, i) => { const r = 26 * Math.sqrt(i), a = i * 2.399963; return [r * Math.cos(a), r * Math.sin(a)]; }), L = 70;
    for (let t = 0; t < rounds; t++) {
      const cool = 14 * (1 - t / rounds) + 0.5, f = p.map(([x, y]) => [-x * 0.012, -y * 0.012]);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const dx = p[i][0] - p[j][0] || 0.01, dy = p[i][1] - p[j][1] || 0.01, d2 = dx * dx + dy * dy; if (d2 > 160000) continue; const k = L * L * 0.6 / d2; f[i][0] += dx * k / 8; f[i][1] += dy * k / 8; f[j][0] -= dx * k / 8; f[j][1] -= dy * k / 8; }
      for (const [i, j] of links) { const dx = p[j][0] - p[i][0], dy = p[j][1] - p[i][1], d = Math.hypot(dx, dy) || 1, k = (d - L) / d * 0.12; f[i][0] += dx * k; f[i][1] += dy * k; f[j][0] -= dx * k; f[j][1] -= dy * k; }
      f.forEach(([x, y], i) => { const d = Math.hypot(x, y) || 1, s = Math.min(d, cool) / d; p[i][0] += x * s; p[i][1] += y * s; });
    }
    return p;
  }

  return { parse, find, relate, near, layout, bare };
})();

// Pure folder-to-folder message set diff: pairs messages uniquely by path → type+ref → type+link → type+order fallback, then diffs each pair with FinDiff.
const FinSetDiff = (() => {
  const firstVal = (m, tag, qual) => {
    const f = m && m.fields ? m.fields.find(x => x.tag === tag && (qual === undefined || x.qual === qual) && String(x.text || x.value || "").trim()) : null;
    return f ? String(f.text || f.value).trim() : "";
  };

  function mtKeyOf(m) {
    if (!m) return "";
    if (m.kind === "ack") return m.ack && m.ack.status ? m.ack.status : "F21";
    const head = m.b2 ? `${m.b2.io || ""}${m.b2.mt || ""}` : "";
    const sub = m.b2 && m.b2.mt === "598" ? firstVal(m, "12") : "";
    return sub ? `${head}.${sub}` : head;
  }

  function ownRefOf(m) {
    if (!m || m.kind === "ack") return "";
    return firstVal(m, "20C", "SEME") || firstVal(m, "20");
  }

  function linkKeyOf(m) {
    if (!m || m.kind === "ack") return "";
    const parts = [];
    for (const [tag, qual] of [["20C", "TRRF"], ["20C", "RELA"], ["21", undefined]]) {
      const v = firstVal(m, tag, qual);
      if (v) parts.push(`${qual || tag}:${v}`);
    }
    return parts.join("|");
  }

  // Normalizes input items ({ rel, raw } | { rel, text } | { rel, msg }) into single-message entries.
  function normalizeList(list) {
    const out = [];
    if (!Array.isArray(list)) return out;
    for (const it of list) {
      if (!it) continue;
      const rel = String(it.rel ?? it.name ?? "");
      if (it.msg) {
        const m = it.msg;
        out.push({ rel, fileIdx: it.fileIdx || 0, raw: it.raw ?? m.raw ?? "", msg: m, mt: mtKeyOf(m), ref: ownRefOf(m), link: linkKeyOf(m) });
        continue;
      }
      const txt = typeof it.raw === "string" ? it.raw : typeof it.text === "string" ? it.text : "";
      if (!txt.trim()) continue;
      const msgs = FinBlocks.parse(txt).messages;
      msgs.forEach((m, k) => {
        out.push({ rel, fileIdx: k, raw: m.raw, msg: m, mt: mtKeyOf(m), ref: ownRefOf(m), link: linkKeyOf(m) });
      });
    }
    return out;
  }

  function fieldKeyOf(r) {
    if (r.section === "B4" && r.path === "SYS") return `{${r.tag}:}`;
    if (r.section === "B4") return r.qual ? `${r.tag}::${r.qual}` : r.tag;
    return `${r.section}.${r.tag}`;
  }

  // Pairs only keys that appear exactly once on side A and once on side B.
  function pairUnique(remA, remB, keyFn, by, pairs) {
    const mapA = new Map(), mapB = new Map();
    for (const a of remA) {
      const k = keyFn(a);
      if (!k) continue;
      if (!mapA.has(k)) mapA.set(k, []);
      mapA.get(k).push(a);
    }
    for (const b of remB) {
      const k = keyFn(b);
      if (!k) continue;
      if (!mapB.has(k)) mapB.set(k, []);
      mapB.get(k).push(b);
    }
    const usedA = new Set(), usedB = new Set();
    for (const [k, as] of mapA) {
      if (as.length !== 1) continue;
      const bs = mapB.get(k);
      if (!bs || bs.length !== 1) continue;
      pairs.push({ a: as[0], b: bs[0], by });
      usedA.add(as[0]);
      usedB.add(bs[0]);
    }
    return [remA.filter(x => !usedA.has(x)), remB.filter(x => !usedB.has(x))];
  }

  function pairOrder(remA, remB, pairs) {
    const byTypeB = new Map();
    for (const b of remB) {
      const k = b.mt || "?";
      if (!byTypeB.has(k)) byTypeB.set(k, []);
      byTypeB.get(k).push(b);
    }
    const leftA = [], usedB = new Set();
    for (const a of remA) {
      const q = byTypeB.get(a.mt || "?");
      if (q && q.length) {
        const b = q.shift();
        usedB.add(b);
        pairs.push({ a, b, by: "type+order" });
      } else leftA.push(a);
    }
    return [leftA, remB.filter(x => !usedB.has(x))];
  }

  function compare(listA, listB, opts = {}) {
    const normA = normalizeList(listA);
    const normB = normalizeList(listB);
    const rawPairs = [];
    let remA = normA, remB = normB;
    [remA, remB] = pairUnique(remA, remB, x => (x.rel ? `${x.rel}#${x.fileIdx}` : ""), "path", rawPairs);
    [remA, remB] = pairUnique(remA, remB, x => (x.mt && x.ref ? `${x.mt}|${x.ref}` : ""), "type+ref", rawPairs);
    [remA, remB] = pairUnique(remA, remB, x => (x.mt && x.link ? `${x.mt}|${x.link}` : ""), "type+link", rawPairs);
    [remA, remB] = pairOrder(remA, remB, rawPairs);

    const diffOpts = { ignoreTech: !!opts.ignoreTech, ignoreKeys: opts.ignoreKeys, onlyDiff: true };
    const pairs = rawPairs.map(p => {
      const diff = FinDiff.compare(p.a.msg, p.b.msg, diffOpts);
      const keys = [];
      const seen = new Set();
      for (const r of diff.rows) {
        const fk = fieldKeyOf(r);
        if (!seen.has(fk)) { seen.add(fk); keys.push(fk); }
      }
      return {
        a: { rel: p.a.rel, fileIdx: p.a.fileIdx, raw: p.a.raw, mt: p.a.mt, ref: p.a.ref },
        b: { rel: p.b.rel, fileIdx: p.b.fileIdx, raw: p.b.raw, mt: p.b.mt, ref: p.b.ref },
        by: p.by,
        same: diff.summary.changed === 0,
        keys,
        summary: diff.summary,
      };
    });

    let same = 0, diff = 0;
    for (const p of pairs) { if (p.same) same++; else diff++; }
    const onlyA = remA.map(x => ({ rel: x.rel, fileIdx: x.fileIdx, raw: x.raw, mt: x.mt, ref: x.ref }));
    const onlyB = remB.map(x => ({ rel: x.rel, fileIdx: x.fileIdx, raw: x.raw, mt: x.mt, ref: x.ref }));
    return {
      pairs,
      onlyA,
      onlyB,
      summary: { totalA: normA.length, totalB: normB.length, pairs: pairs.length, same, diff, onlyA: onlyA.length, onlyB: onlyB.length },
    };
  }

  return { compare, normalizeList };
})();

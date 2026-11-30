// Pure (node test): 2 OpenApiDoc.build() results (old → new) → changes { level: "breaking" | "safe", code, at: "METHOD /path", ...detail } — removed endpoints / responses, new required params / request fields, type changes, removed enum values, removed response fields.
const ApiDiff = (() => {
  const norm = p => p.replace(/\{[^}]*\}/g, "{}");
  function ops(doc) {
    const m = new Map();
    for (const g of doc.groups) for (const e of g.ops) { const k = e.method + " " + norm(e.path); if (!m.has(k)) m.set(k, e); }
    return m;
  }
  const kind = t => !t ? "" : (t.type || "any") + (t.format ? "(" + t.format + ")" : "");
  const pick = list => (list || []).find(c => /json/i.test(c.type)) || (list || [])[0];
  const arrayItems = t => !t?.kids?.some(k => k.key === "[]") ? t?.items || "" : null;

  // Walks 2 schema trees by property key; side "req" (client sends) or "res" (client reads).
  function schema(a, b, side, at, where, out, depth = 0) {
    if (!a || !b || a.circular && b.circular) return;
    // Cut short (recursive $ref, very deep): counted so the result never claims "no change" for what was not compared.
    if (a.circular || b.circular || a.cut || b.cut || depth > 12) { out.cut = (out.cut || 0) + 1; return; }
    const path = where || "(body)";
    if (kind(a) !== kind(b) && a.type && b.type && a.type !== "any" && b.type !== "any") { out.push({ level: "breaking", code: "type", at, side, path, from: kind(a), to: kind(b) }); return; }
    const ia = arrayItems(a), ib = arrayItems(b);
    if (ia != null && ib != null && ia && ib && ia !== ib && !/^[A-Z]/.test(ia + ib)) out.push({ level: "breaking", code: "type", at, side, path: path + "[]", from: ia, to: ib });
    if (a.enum && b.enum) {
      const gone = a.enum.filter(x => !b.enum.includes(x)), added = b.enum.filter(x => !a.enum.includes(x));
      if (gone.length) out.push({ level: side === "res" ? "safe" : "breaking", code: "enumRemoved", at, side, path, values: gone });
      if (added.length) out.push({ level: "safe", code: "enumAdded", at, side, path, values: added });
    }
    const ka = new Map((a.kids || []).map(k => [k.key, k])), kb = new Map((b.kids || []).map(k => [k.key, k]));
    const sub = k => k === "[]" || k === "{*}" ? where + k : where ? where + "." + k : k;
    for (const [k, x] of ka) {
      const y = kb.get(k);
      if (!y) { if (k !== "[]" && k !== "{*}" && !/^(?:allOf|oneOf|anyOf)/.test(k)) out.push(side === "res" ? { level: "breaking", code: "resFieldRemoved", at, path: sub(k) } : { level: "safe", code: "reqFieldRemoved", at, path: sub(k) }); continue; }
      if (side === "req" && y.required && !x.required) out.push({ level: "breaking", code: "reqFieldRequired", at, path: sub(k) });
      // A response field that may now be missing breaks a client that reads it.
      if (side === "res" && x.required && !y.required) out.push({ level: "breaking", code: "resFieldOptional", at, path: sub(k) });
      schema(x, y, side, at, sub(k), out, depth + 1);
    }
    for (const [k, y] of kb) if (!ka.has(k) && k !== "[]" && k !== "{*}" && !/^(?:allOf|oneOf|anyOf)/.test(k)) {
      if (side === "req") out.push({ level: y.required ? "breaking" : "safe", code: y.required ? "reqFieldAddedRequired" : "reqFieldAdded", at, path: sub(k) });
      else out.push({ level: "safe", code: "resFieldAdded", at, path: sub(k) });
    }
  }

  // Path params match by their slot in the template: /users/{id} → /users/{userId} is a rename, not a new required param.
  const slots = path => [...path.matchAll(/\{([^}]*)\}/g)].map(m => m[1]);
  function params(a, b, at, out, sa = [], sb = []) {
    const key = (p, s) => p.in === "path" && s.includes(p.name) ? "path #" + s.indexOf(p.name) : p.in + " " + p.name;
    const ma = new Map(a.map(p => [key(p, sa), p])), mb = new Map(b.map(p => [key(p, sb), p]));
    for (const [k, p] of mb) {
      const o = ma.get(k);
      if (!o) { out.push({ level: p.required ? "breaking" : "safe", code: p.required ? "paramAddedRequired" : "paramAdded", at, name: p.name, in: p.in }); continue; }
      if (p.required && !o.required) out.push({ level: "breaking", code: "paramRequired", at, name: p.name, in: p.in });
      if (!p.required && o.required) out.push({ level: "safe", code: "paramOptional", at, name: p.name, in: p.in });
      if (o.tree && p.tree) schema(o.tree, p.tree, "req", at, p.name + " (" + p.in + ")", out);
    }
    for (const [k, o] of ma) if (!mb.has(k)) out.push({ level: "safe", code: "paramRemoved", at, name: o.name, in: o.in });
  }

  // old, new: OpenApiDoc.build() → { changes, breaking, safe, removed, added, kept }.
  function diff(a, b) {
    const out = [], oa = ops(a), ob = ops(b);
    for (const [k, e] of oa) {
      const n = ob.get(k), at = e.method + " " + e.path;
      if (!n) { out.push({ level: "breaking", code: "opRemoved", at }); continue; }
      if (n.deprecated && !e.deprecated) out.push({ level: "safe", code: "deprecated", at });
      params(e.params, n.params, at, out, slots(e.path), slots(n.path));
      if (n.body?.required && e.body && !e.body.required) out.push({ level: "breaking", code: "bodyRequired", at });
      if (n.body?.required && !e.body) out.push({ level: "breaking", code: "bodyAddedRequired", at });
      const ca = pick(e.body?.content), cb = pick(n.body?.content);
      if (ca?.tree && cb?.tree) schema(ca.tree, cb.tree, "req", at, "", out);
      const ra = new Map(e.responses.map(r => [String(r.code), r])), rb = new Map(n.responses.map(r => [String(r.code), r]));
      for (const [code, r] of ra) {
        const s = rb.get(code);
        if (!s) { out.push({ level: "breaking", code: "respRemoved", at, status: code }); continue; }
        const x = pick(r.content), y = pick(s.content);
        if (x?.tree && y?.tree) schema(x.tree, y.tree, "res", at + " → " + code, "", out);
      }
      for (const code of rb.keys()) if (!ra.has(code)) out.push({ level: "safe", code: "respAdded", at, status: code });
    }
    for (const [k, e] of ob) if (!oa.has(k)) out.push({ level: "safe", code: "opAdded", at: e.method + " " + e.path });
    const breaking = out.filter(c => c.level === "breaking").length;
    return { changes: out, breaking, safe: out.length - breaking, removed: [...oa.keys()].filter(k => !ob.has(k)).length, added: [...ob.keys()].filter(k => !oa.has(k)).length, kept: [...oa.keys()].filter(k => ob.has(k)).length, cut: out.cut || 0 };
  }

  // say(change) → one line of text; labels: { title, breaking, safe, none }. Markdown for the Impact part of a PR.
  function markdown(r, say, labels, onlyBreaking = false) {
    const out = ["# " + labels.title, "", "**" + labels.breaking + ": " + r.breaking + " · " + labels.safe + ": " + r.safe + "**", ""];
    const sec = (lev, head) => { const list = r.changes.filter(c => c.level === lev); if (!list.length) return; out.push("## " + head, ""); for (const c of list) out.push("- `" + c.at + "` — " + say(c)); out.push(""); };
    sec("breaking", labels.breaking);
    if (!onlyBreaking) sec("safe", labels.safe);
    if (!r.changes.length) out.push(labels.none, "");
    if (r.cut && labels.cut) out.push("> " + labels.cut, "");
    return out.join("\n");
  }

  return { diff, markdown, norm };
})();

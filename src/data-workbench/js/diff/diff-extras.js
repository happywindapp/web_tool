// Diff extras: JSON ignore-keys & array normalization, JSON Patch (RFC 6902), Unified diff (.patch), and diff-path → table row lookup.
const DiffExtras = (() => {
  const parseList = s => new Set(String(s || "").split(/[,;\n]+/).map(x => x.trim()).filter(Boolean));
  const ptr = path => path === "$" ? "" : "/" + [...path.slice(1).matchAll(/\.([A-Za-z_$][\w$]*)|\[(\d+|"(?:\\.|[^"\\])*")\]/g)]
    .map(m => (m[1] !== undefined ? m[1] : m[2].startsWith('"') ? JSON.parse(m[2]) : m[2]).replace(/~/g, "~0").replace(/\//g, "~1")).join("/");

  function normalizeAst(root, { ignoreKeys = "", ignoreArrayOrder = false, arrayKey = "" } = {}) {
    const skip = parseList(ignoreKeys), keyName = String(arrayKey || "").trim();
    const itemKey = n => {
      if (keyName && n.t === "obj") {
        const hit = n.items.find(it => it.k === keyName);
        if (hit) return "0:" + (hit.v.t === "str" ? hit.v.v : hit.v.t === "num" ? hit.v.raw : hit.v.v || "");
      }
      return "1:" + JsonTool.stringify(n, "");
    };
    const walk = n => {
      if (n.t === "obj") {
        const items = n.items.filter(it => !skip.has(it.k)).map(it => ({ k: it.k, v: walk(it.v) }));
        items.sort((a, b) => a.k < b.k ? -1 : a.k > b.k ? 1 : 0);
        return { t: "obj", items };
      }
      if (n.t === "arr") {
        const items = n.items.map(walk);
        if (ignoreArrayOrder || keyName) items.sort((a, b) => { const ka = itemKey(a), kb = itemKey(b); return ka < kb ? -1 : ka > kb ? 1 : 0; });
        return { t: "arr", items };
      }
      return n;
    };
    return walk(root);
  }

  // Converts JsonDiff.compare() entries to RFC 6902 JSON Patch.
  function toJsonPatch(diffs) {
    return diffs.map(d => {
      const p = ptr(d.path);
      if (d.type === "add") return { op: "add", path: p, value: Val.toPlain(d.b, {}) };
      if (d.type === "del") return { op: "remove", path: p };
      return { op: "replace", path: p, value: Val.toPlain(d.b, {}) };
    });
  }

  // Standard unified diff with 3 context lines per hunk.
  function toUnified(aLines, bLines, ops, nameA = "left", nameB = "right", ctx = 3) {
    const out = [`--- ${nameA}`, `+++ ${nameB}`];
    const chg = ops.map((o, i) => o.op !== "eq" ? i : -1).filter(i => i >= 0);
    if (!chg.length) return out.join("\n") + "\n";
    const hunks = [];
    for (const idx of chg) {
      const s = Math.max(0, idx - ctx), e = Math.min(ops.length - 1, idx + ctx);
      if (hunks.length && s <= hunks[hunks.length - 1][1] + 1) hunks[hunks.length - 1][1] = e;
      else hunks.push([s, e]);
    }
    for (const [s, e] of hunks) {
      const slice = ops.slice(s, e + 1);
      const a0 = slice.find(o => o.a != null)?.a ?? 0, b0 = slice.find(o => o.b != null)?.b ?? 0;
      const aLen = slice.filter(o => o.op !== "ins").length, bLen = slice.filter(o => o.op !== "del").length;
      out.push(`@@ -${a0 + 1},${aLen} +${b0 + 1},${bLen} @@`);
      for (const o of slice) out.push(o.op === "eq" ? " " + aLines[o.a] : o.op === "del" ? "-" + aLines[o.a] : "+" + bLines[o.b]);
    }
    return out.join("\n") + "\n";
  }

  // Maps a formatted JSON text (indent = "  ") line index (1-based) to its JSONPath so clicking a diff item jumps straight to that line.
  function indexJsonLines(lines) {
    const map = new Map(), stack = [];
    const seg = k => /^[A-Za-z_$][\w$]*$/.test(k) ? `.${k}` : `[${JSON.stringify(k)}]`;
    const pathOf = k => {
      let p = "$";
      for (const s of stack) {
        if (s.k !== null && s.k !== undefined) p += seg(s.k);
        if (s.t === "arr" && s.idx >= 0) p += `[${s.idx}]`;
      }
      return k !== undefined ? p + seg(k) : p;
    };
    lines.forEach((raw, i) => {
      const t = raw.trim();
      if (!t) return;
      if (t.startsWith("}") || t.startsWith("]")) { stack.pop(); return; }
      const top = stack[stack.length - 1];
      if (top && top.t === "arr") {
        top.idx++;
        const p = pathOf();
        if (!map.has(p)) map.set(p, i + 1);
        if (t.endsWith("{")) stack.push({ t: "obj", k: null });
        else if (t.endsWith("[")) stack.push({ t: "arr", idx: -1, k: null });
        return;
      }
      const m = /^("(?:\\.|[^"\\])*")\s*:\s*(.*)$/.exec(t);
      if (m) {
        const k = JSON.parse(m[1]), rest = m[2];
        const p = pathOf(k);
        if (!map.has(p)) map.set(p, i + 1);
        if (rest.endsWith("{")) stack.push({ t: "obj", k });
        else if (rest.endsWith("[")) stack.push({ t: "arr", idx: -1, k });
      } else if (i === 0 && t === "[") stack.push({ t: "arr", idx: -1, k: null });
    });
    return map;
  }

  return { normalizeAst, toJsonPatch, toUnified, indexJsonLines };
})();

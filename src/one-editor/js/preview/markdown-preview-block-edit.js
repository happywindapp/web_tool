// Editable Markdown preview ↔ source: top-level blocks map to source spans so a View 2 edit rewrites only the changed blocks (BlockSplice) and a task tick flips one character.
const MdBlockEdit = (() => {
  const TASK = /^(\s*(?:[-*+]|\d+[.)])\s+\[)[ xX]\]/;

  // built[j] = DOM of nodes[j] just rendered from text; blocks without source lines (footnotes) become read-only.
  function index(built, nodes, text) {
    const all = BlockSplice.lineSpans(text, nodes), spans = [], recs = new WeakMap(), els = [];
    built.forEach((el, j) => {
      if (el.nodeType !== 1) return;
      if (!all[j]) { el.contentEditable = "false"; recs.set(el, { fixed: true }); return; }
      recs.set(el, { k: spans.length, line0: nodes[j].line });
      spans.push(all[j]);
      els.push(el);
    });
    return { src: text, spans, recs, snaps: els.map(el => el.outerHTML), style: MdDomToMd.styleOf(text) };
  }

  // Serializes the changed blocks into st.src; write(text) → true once the source took it, then st follows the new source.
  function apply(root, st, write, force = null) {
    const entries = [], els = [];
    for (const node of root.childNodes) {
      if (node.nodeType === 3) {
        if (node.data.trim()) { const t = node.data.trim(); entries.push({ k: -1, same: false, get: () => t }); els.push(null); }
        continue;
      }
      if (node.nodeType !== 1) continue;
      const r = st.recs.get(node);
      if (r?.fixed) continue;
      const k = r ? r.k : -1;
      entries.push({ k, same: k >= 0 && node !== force && node.outerHTML === st.snaps[k], get: () => MdDomToMd.block(node, k >= 0 ? { ...st.style, bullet: /^[ \t]*([-*+])[ \t]/m.exec(st.src.slice(st.spans[k][0], st.spans[k][1]))?.[1] || st.style.bullet } : st.style) });
      els.push(node);
    }
    const res = BlockSplice.patch(st.src, st.spans, entries, "\n\n");
    if (res.text !== st.src && !write(res.text)) return false;
    const lines = BlockSplice.linesAt(res.text, res.spans.map(s => s[0])), recs = new WeakMap();
    els.forEach((el, i) => {
      if (!el) return;
      const old = st.recs.get(el);
      recs.set(el, { k: i, line0: entries[i].same && old?.line0 != null ? old.line0 : null });
      el.dataset.line = lines[i];
    });
    Object.assign(st, { src: res.text, spans: res.spans, recs, snaps: els.map(el => el ? el.outerHTML : null) });
    return true;
  }

  // Task checkbox in an unchanged list: flip "[ ]" ⇄ "[x]" on its own source line; false ⇒ caller re-serializes the block.
  function toggleTask(root, st, cb, write) {
    const top = [...root.children].find(x => x.contains(cb)), r = top && st.recs.get(top), li = cb.closest("li");
    if (!r || r.fixed || r.line0 == null || !li?.dataset.line || st.snaps[r.k] !== top.outerHTML) return false;
    const lines = st.src.split("\n"), at = +li.dataset.line + (+top.dataset.line - r.line0) - 1, m = TASK.exec(lines[at] || "");
    if (!m) return false;
    lines[at] = m[1] + (cb.checked ? "x" : " ") + lines[at].slice(m[1].length + 1);
    const next = lines.join("\n");
    if (!write(next)) return false;
    st.src = next;
    return true;
  }

  return { index, apply, toggleTask };
})();

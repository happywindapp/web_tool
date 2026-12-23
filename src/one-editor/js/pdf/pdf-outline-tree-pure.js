// Bookmark tree edits for the ☰ pane: every op returns a new tree (nodes { id, title, …, kids }; the old tree stays for undo) or the same tree when nothing moves.
const PdfOutlineTree = (() => {
  const clone = tree => tree.map(n => ({ ...n, kids: clone(n.kids || []) }));
  // → { list, at, parent } of node id in tree (null when absent).
  function find(tree, id, parent = null) {
    for (let at = 0; at < tree.length; at++) {
      if (tree[at].id === id) return { list: tree, at, parent };
      const r = find(tree[at].kids || [], id, tree[at]);
      if (r) return r;
    }
    return null;
  }
  // Runs fn on a copy (fn → false = no change).
  function edit(tree, id, fn) {
    const copy = clone(tree), f = id == null ? null : find(copy, id);
    if (id != null && !f) return tree;
    return fn(copy, f) === false ? tree : copy;
  }
  // node after id on the same level (id absent ⇒ at the end).
  const add = (tree, id, node) => edit(tree, null, c => { const f = id == null ? null : find(c, id); if (f) f.list.splice(f.at + 1, 0, node); else c.push(node); });
  const rename = (tree, id, title) => edit(tree, id, (c, f) => { if (f.list[f.at].title === title) return false; f.list[f.at].title = title; });
  const remove = (tree, id) => edit(tree, id, (c, f) => { f.list.splice(f.at, 1); });
  const move = (tree, id, d) => edit(tree, id, (c, f) => { const to = f.at + d; if (to < 0 || to >= f.list.length) return false; [f.list[f.at], f.list[to]] = [f.list[to], f.list[f.at]]; });
  // → last kid of the node above it.
  const indent = (tree, id) => edit(tree, id, (c, f) => { if (!f.at) return false; const [n] = f.list.splice(f.at, 1); f.list[f.at - 1].kids.push(n); });
  // → next sibling of its parent.
  const outdent = (tree, id) => edit(tree, id, (c, f) => {
    if (!f.parent) return false;
    const up = find(c, f.parent.id), [n] = f.list.splice(f.at, 1);
    up.list.splice(up.at + 1, 0, n);
  });
  // Depth-first rows [{ node, depth }].
  const rows = (tree, depth = 0, out = []) => { for (const n of tree || []) { out.push({ node: n, depth }); rows(n.kids, depth + 1, out); } return out; };
  return { find, add, rename, remove, move, indent, outdent, rows };
})();

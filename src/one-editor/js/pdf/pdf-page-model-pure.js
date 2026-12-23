// PDF tab page list: [{ k, s, i, r, w?, h? }] — k unique key, s source index, i page index in that source (-1 = blank page w×h pt), r extra rotation 0/90/180/270.
// Every op returns a new array (old one kept for undo); keys = Set / array of selected k.
const PdfModel = (() => {
  let seq = 0;
  const key = () => "p" + (++seq).toString(36);
  const has = keys => { const s = keys instanceof Set ? keys : new Set(keys); return p => s.has(p.k); };

  const init = (n, s = 0) => Array.from({ length: n }, (_, i) => ({ k: key(), s, i, r: 0 }));
  const rotate = (pages, keys, d) => { const sel = has(keys); return pages.map(p => (sel(p) ? { ...p, r: (((p.r + d) % 360) + 360) % 360 } : p)); };
  const remove = (pages, keys) => { const sel = has(keys); return pages.filter(p => !sel(p)); };
  // Each selected page gets its copy right after it; → { pages, added: [new keys] }.
  function duplicate(pages, keys) {
    const sel = has(keys), out = [], added = [];
    for (const p of pages) { out.push(p); if (sel(p)) { const c = { ...p, k: key() }; out.push(c); added.push(c.k); } }
    return { pages: out, added };
  }
  // Blank page after the last selected one (none ⇒ at the end), sized like its neighbour.
  function blank(pages, keys, size) {
    const sel = has(keys), at = pages.reduce((a, p, i) => (sel(p) ? i + 1 : a), pages.length);
    const b = { k: key(), s: -1, i: -1, r: 0, w: size.w, h: size.h };
    return { pages: [...pages.slice(0, at), b, ...pages.slice(at)], added: [b.k] };
  }
  // Reverse the selected pages among their own positions (nothing / one selected ⇒ the whole document).
  function reverse(pages, keys) {
    const sel = has(keys), at = pages.map((p, i) => (sel(p) ? i : -1)).filter(i => i >= 0);
    if (at.length < 2) return pages.slice().reverse();
    const out = pages.slice(), rev = at.map(i => pages[i]).reverse();
    at.forEach((i, j) => { out[i] = rev[j]; });
    return out;
  }
  // Selected pages as one block before the page now at index `to` (0..length), keeping their order.
  function move(pages, keys, to) {
    const sel = has(keys), block = pages.filter(sel);
    if (!block.length) return pages;
    const before = pages.slice(0, to).filter(p => !sel(p)).length, rest = pages.filter(p => !sel(p));
    return [...rest.slice(0, before), ...block, ...rest.slice(before)];
  }
  // ◀ / ▶: the selected block one step left / right (stops at the edges).
  function shift(pages, keys, dir) {
    const sel = has(keys), idx = pages.map((p, i) => (sel(p) ? i : -1)).filter(i => i >= 0);
    if (!idx.length) return pages;
    if (dir < 0) return idx[0] === 0 ? pages : move(pages, keys, idx[0] - 1);
    const last = idx[idx.length - 1];
    return last >= pages.length - 1 ? pages : move(pages, keys, last + 2);
  }
  // New pages of source s (n pages) after the selection (none ⇒ end); → { pages, added }.
  function insertSource(pages, keys, s, n) {
    const sel = has(keys), at = pages.reduce((a, p, i) => (sel(p) ? i + 1 : a), pages.length), add = init(n, s);
    return { pages: [...pages.slice(0, at), ...add, ...pages.slice(at)], added: add.map(p => p.k) };
  }
  const pick = (pages, keys) => pages.filter(has(keys));
  const same = (a, b) => a.length === b.length && a.every((p, i) => p.k === b[i].k && p.r === b[i].r);
  // Source indexes the pages still use (blank pages need none).
  const used = pages => [...new Set(pages.filter(p => p.s >= 0).map(p => p.s))].sort((a, b) => a - b);
  // Hot exit form without keys; restore gives fresh keys.
  const plain = pages => pages.map(({ s, i, r, w, h }) => (s < 0 ? { s, i, r, w, h } : { s, i, r }));
  const revive = list => (Array.isArray(list) ? list : []).filter(p => p && Number.isInteger(p.s) && Number.isInteger(p.i) && [0, 90, 180, 270].includes(p.r)).map(p => ({ ...p, k: key() }));

  // Undo / redo of whole page lists (cheap: pages are small objects shared between states).
  function history(limit = 50) {
    const back = [], fwd = [];
    return {
      push(prev) { back.push(prev); if (back.length > limit) back.shift(); fwd.length = 0; },
      undo(cur) { if (!back.length) return null; fwd.push(cur); return back.pop(); },
      redo(cur) { if (!fwd.length) return null; back.push(cur); return fwd.pop(); },
      get canUndo() { return back.length > 0; },
      get canRedo() { return fwd.length > 0; },
    };
  }

  return { init, rotate, remove, duplicate, blank, reverse, move, shift, insertSource, pick, same, used, plain, revive, history };
})();

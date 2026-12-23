// PDF tab page list: [{ k, s, i, r, w?, h?, c? }] — k unique key, s source index, i page index in that source (-1 = blank page w×h pt), r extra rotation 0/90/180/270,
// c crop [x0, y0, x1, y1] as fractions of the page as pdf.js shows it unrotated by r (y up); o placed images [{ id, b: rect in that same frame, a: picture turned 0/90/180/270 clockwise }].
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
  // New pages of source s (n pages) after the selection (none ⇒ end), or before its first page; → { pages, added }.
  function insertSource(pages, keys, s, n, before = false) {
    const sel = has(keys), first = pages.findIndex(sel), add = init(n, s);
    const at = before ? Math.max(0, first) : pages.reduce((a, p, i) => (sel(p) ? i + 1 : a), pages.length);
    return { pages: [...pages.slice(0, at), ...add, ...pages.slice(at)], added: add.map(p => p.k) };
  }
  // Each selected page → the pages fn(p) returns (overrides; c: null drops the crop); the first keeps its key. → { pages, added }.
  function expand(pages, keys, fn) {
    const sel = has(keys), out = [], added = [];
    for (const p of pages) {
      if (!sel(p)) { out.push(p); continue; }
      fn(p).forEach((x, j) => { const q = { ...p, ...x, k: j ? key() : p.k }; if (!q.c) delete q.c; out.push(q); if (j) added.push(q.k); });
    }
    return { pages: out, added };
  }
  // a1 b1 a2 b2 …, the longer list's rest at the end.
  const alternate = (a, b) => Array.from({ length: Math.max(a.length, b.length) }, (_, k) => [a[k], b[k]]).flat().filter(x => x !== undefined);
  // Duplex scan in one file: first half fronts, second half backs in reverse ⇒ reading order (the selection, or every page when < 2 are selected).
  function interleave(pages, keys) {
    const sel = has(keys), at = pages.map((p, i) => (sel(p) ? i : -1)).filter(i => i >= 0), idx = at.length < 2 ? pages.map((_, i) => i) : at;
    const list = idx.map(i => pages[i]), half = Math.ceil(list.length / 2), mixed = alternate(list.slice(0, half), list.slice(half).reverse()), out = pages.slice();
    idx.forEach((i, j) => { out[i] = mixed[j]; });
    return out;
  }
  // Page k with its placed images replaced (empty list drops them).
  const place = (pages, k, list) => pages.map(p => { if (p.k !== k) return p; const q = { ...p, o: list }; if (!list?.length) delete q.o; return q; });
  const pick = (pages, keys) => pages.filter(has(keys));
  const same = (a, b) => a.length === b.length && a.every((p, i) => p.k === b[i].k && p.r === b[i].r && String(p.c) === String(b[i].c) && p.o === b[i].o);
  // Source indexes the pages still use (blank pages need none).
  const used = pages => [...new Set(pages.filter(p => p.s >= 0).map(p => p.s))].sort((a, b) => a - b);
  // Hot exit form without keys; restore gives fresh keys.
  const plain = pages => pages.map(({ s, i, r, w, h, c, o }) => ({ s, i, r, ...(s < 0 ? { w, h } : c ? { c } : {}), ...(o?.length ? { o } : {}) }));
  const okCrop = c => Array.isArray(c) && c.length === 4 && c.every(v => typeof v === "number" && v >= 0 && v <= 1) && c[0] < c[2] && c[1] < c[3];
  const okMark = m => m && typeof m.id === "string" && Array.isArray(m.b) && m.b.length === 4 && m.b.every(v => typeof v === "number" && Math.abs(v) < 10) && m.b[0] < m.b[2] && m.b[1] < m.b[3] && [0, 90, 180, 270].includes(m.a);
  const revive = list => (Array.isArray(list) ? list : []).filter(p => p && Number.isInteger(p.s) && Number.isInteger(p.i) && [0, 90, 180, 270].includes(p.r))
    .map(p => { const q = { ...p, k: key() }; if (!okCrop(q.c)) delete q.c; if (Array.isArray(q.o)) q.o = q.o.filter(okMark); if (!q.o?.length) delete q.o; return q; });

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

  return { init, rotate, remove, duplicate, blank, reverse, move, shift, insertSource, expand, alternate, interleave, place, pick, same, used, plain, revive, okCrop, history };
})();

// Selection highlight across editors: text selected in one textarea is found in a peer (SelectionSyncPure) and painted on the peer's colour overlay with the CSS Custom Highlight API, so the peer keeps its focus and its own selection.
const TextSelSync = (() => {
  const NAME = "wb-sync-sel", MAX = 5000, BIG = 1e6, DELAY = 60;
  // window.Highlight: a tool may declare its own global `Highlight` (Diagram Editor's syntax colours), which shadows the CSS one for bare names.
  const supported = () => typeof CSS !== "undefined" && !!CSS.highlights && typeof window.Highlight === "function";

  function clear() { if (supported()) CSS.highlights.delete(NAME); }

  // Range over the overlay's text nodes for [from, to) of the textarea value (the overlay holds the same text).
  function rangeIn(root, from, to) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let pos = 0, start = null, n;
    const r = document.createRange();
    while ((n = walk.nextNode())) {
      const len = n.data.length;
      if (!start && from < pos + len) { r.setStart(n, from - pos); start = n; }
      if (start && to <= pos + len) { r.setEnd(n, to - pos); return r; }
      pos += len;
    }
    return null;
  }

  // ed: { el: textarea, hl: overlay <pre>, always? } — painted only while the overlay shows (LineEditor drops it for big texts; always = overlay never dropped).
  function highlight(ed, from, to) {
    clear();
    if (!supported() || !ed.hl || !(ed.always || ed.el.classList.contains("hl-on")) || to <= from) return false;
    const r = rangeIn(ed.hl, from, to);
    if (!r) return false;
    CSS.highlights.set(NAME, new window.Highlight(r));
    const rr = r.getBoundingClientRect(), box = ed.el.getBoundingClientRect();
    if (rr.top < box.top || rr.bottom > box.bottom) ed.el.scrollTop += rr.top - box.top - box.height / 3;
    if (rr.left < box.left || rr.right > box.right) ed.el.scrollLeft += rr.left - box.left - box.width / 3;
    return true;
  }

  // Current selection of a textarea as { text, hint } for SelectionSyncPure.findBestMatch, or null.
  function query(ta) {
    const a = ta.selectionStart, b = ta.selectionEnd, v = ta.value;
    if (b <= a || b - a > MAX || v.length > BIG || !v.slice(a, b).trim()) return null;
    return { text: v.slice(a, b), hint: { prefix: v.slice(Math.max(0, a - 32), a), suffix: v.slice(b, b + 32), ratio: a / Math.max(1, v.length), preferLine: v.slice(0, a).split(/\n/).length } };
  }

  function watch(ta, fn) {
    let timer = 0;
    const go = () => { clearTimeout(timer); timer = setTimeout(() => fn(query(ta)), DELAY); };
    for (const ev of ["select", "keyup", "mouseup"]) ta.addEventListener(ev, go);
  }

  function find(text, q) {
    if (!q || text.length > BIG) return null;
    return SelectionSyncPure.findBestMatch(text, q.text, q.hint);
  }

  // Both directions between two LineEditors.
  function pair(a, b) {
    const link = (from, to) => watch(from.el, q => {
      const m = find(to.value, q);
      if (m) highlight(to, m.from, m.to); else clear();
    });
    link(a, b);
    link(b, a);
  }

  return { pair, watch, highlight, clear, query, find };
})();

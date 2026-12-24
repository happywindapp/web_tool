// Split a page list into files: by ranges ("1-3, 4-9, 10-": one file per comma part), every N pages, every page, or bookmark starts; safe unique file names.
const PdfSplitPlan = (() => {
  // → { parts: [[indexes]], err } — a part may use any PdfRange syntax ("odd", "-4").
  function ranges(text, n) {
    const parts = [];
    for (const bit of String(text || "").split(",").map(x => x.trim()).filter(Boolean)) {
      const r = PdfRange.parse(bit, n);
      if (r.err) return { parts: [], err: r.err };
      if (r.pages.length) parts.push(r.pages);
    }
    return { parts, err: "" };
  }
  const every = (n, k) => { const out = [], step = Math.max(1, Math.floor(k) || 1); for (let i = 0; i < n; i += step) out.push(Array.from({ length: Math.min(step, n - i) }, (_, j) => i + j)); return out; };
  // marks: [{ title, at (page position) }] → parts from each start to the next; pages before the first mark make an untitled part.
  function byMarks(marks, n) {
    const starts = marks.filter(m => m.at >= 0 && m.at < n).sort((a, b) => a.at - b.at).filter((m, k, all) => !k || all[k - 1].at !== m.at);
    if (!starts.length) return [];
    const out = starts[0].at > 0 ? [{ title: "", pages: every(starts[0].at, starts[0].at)[0] }] : [];
    starts.forEach((m, k) => { const end = k + 1 < starts.length ? starts[k + 1].at : n; out.push({ title: m.title, pages: Array.from({ length: end - m.at }, (_, j) => m.at + j) }); });
    return out;
  }
  // Characters Windows / macOS refuse in names, control and format characters (bidi overrides fake the extension), trailing dots / spaces, device names (CON, NUL.txt…).
  const clean = s => {
    const n = String(s || "").replace(/\p{Cf}/gu, "").replace(/[\\/:*?"<>|\u0000-\u001f\u007f-\u009f]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 80).replace(/[. ]+$/, "");
    return /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(n) ? "_" + n : n;
  };
  const base = name => clean(String(name || "document").replace(/\.pdf$/i, "")) || "document";
  // A long list ("odd" of 300 pages) would pass the 255-character name limit ⇒ first-last + count.
  const pagesTag = idx => { const t = "p" + PdfRange.format(idx).replace(/\s/g, "").replace(/,/g, "_"); return t.length <= 40 ? t : "p" + (idx[0] + 1) + "-" + (idx[idx.length - 1] + 1) + "-" + idx.length + "pages"; };
  // parts: [{ pages, title? }] → names: "<base>-p1-3.pdf", titled "01-<title>.pdf"; repeats get " (2)".
  function names(name, parts) {
    const b = base(name), seen = new Map(), pad = String(parts.length).length < 2 ? 2 : String(parts.length).length;
    return parts.map((p, k) => {
      let n = p.title != null && clean(p.title) ? String(k + 1).padStart(pad, "0") + "-" + clean(p.title) : b + "-" + pagesTag(p.pages);
      const low = n.toLowerCase(), c = (seen.get(low) || 0) + 1;
      seen.set(low, c);
      if (c > 1) n += " (" + c + ")";
      return n + ".pdf";
    });
  }
  return { ranges, every, byMarks, clean, base, pagesTag, names };
})();

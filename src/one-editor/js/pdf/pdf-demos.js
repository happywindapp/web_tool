// PDF tab demos (labels in core/demo-samples-pdf-18.js): a 6-page sample made with pdf-lib on the spot (text, a picture, bookmarks); a cut-off copy; a copy locked with "demo". All data fake.
Object.assign(PowerDemos, (() => {
  const t = (n, text, l = "") => ({ n, l, t: text });
  const README = "# PDF tab demo (fake)\n\n- View 1 shows `quarterly-report-demo.pdf` (made by the demo, 6 pages) as a page grid.\n- Click a page, Shift / Ctrl+click or Ctrl+A to select; type `1-3, 5`, `odd`, `last` in the range box + Enter.\n- ⟲ ⟳ rotate · 🗑 delete · ⧉ duplicate · ＋▢ blank page · ⇅ reverse · ◀ ▶ move (or drag pages; on a phone press and hold first) · ⇥ selected pages to a new PDF in View 2 · ＋📄 ▾ insert another PDF after / before.\n- ▦ ▾ layout: split pages in half, crop margins (mm) or white edges, interleave a duplex scan, N-up, one paper size · ✂ split into files by ranges / every N pages / bookmarks (ZIP or a folder).\n- Ctrl+Z / Ctrl+Y undo / redo; 📄 or Enter / double-click opens one page large (← → PageUp PageDown, + − 0, Esc back).\n- 💾 / ⬇ writes the new PDF (nothing is sent anywhere). Unsaved edits survive F5.\n";
  const BROKEN = "# Broken PDF demo (fake)\n\n`cut-off-report.pdf` in View 1 is the sample cut at 70 %: the PDF tab says it cannot read the file.\n";
  const MERGE = "# Merge / duplex demo (fake)\n\nThe merge dialog has `scan-fronts.pdf` (pages 1, 3, 5) and `scan-backs.pdf` (pages 6, 4, 2 — backs scanned last page first).\n- Interleave + reversed backs is on: Merge ⇒ a new PDF tab with pages 1–6 in order.\n- ▲ ▼ reorder, a range box per file (`1-2`, `odd`…), ✕ drops a file. In the Explorer: select PDFs ▸ right-click ▸ PDF ▸ Merge… / Split PDF….\n";
  const LOCKED = "# Password-protected PDF demo (fake)\n\n`locked-report.pdf` in View 1 asks for its password inside the tab: type `demo` and press Enter (a wrong one says so). Saving keeps the same password.\n";
  const PAGES = [
    ["Quarterly Report (demo)", "Demo Trading Co. — all numbers are made up."],
    ["1. Summary", "Revenue grew 12% quarter on quarter; costs stayed flat."],
    ["2. Orders", "Orders filled: 18,420 · average size 1,250 shares."],
    ["3. Chart", "Daily value traded, week 1 to week 5 (picture below)."],
    ["4. Risks", "Market risk: medium · Liquidity risk: low · Operational risk: low."],
    ["5. Appendix", "Contact: desk@demo-trading.example · this file is a sample."],
  ];

  function chart() {
    const c = Object.assign(document.createElement("canvas"), { width: 480, height: 240 }), g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, 480, 240);
    [90, 140, 120, 190, 165].forEach((v, i) => { g.fillStyle = i % 2 ? "#0e7490" : "#f59e0b"; g.fillRect(40 + i * 85, 220 - v, 60, v); });
    g.fillStyle = "#64748b"; g.fillRect(30, 220, 430, 2);
    return new Promise((ok, no) => c.toBlob(b => (b ? b.arrayBuffer().then(ok) : no(new Error("canvas"))), "image/png"));
  }

  async function sample(password) {
    await VendorPaths.load("pdfLib");
    const P = globalThis.OEWorkerLibs.pdfLib(), doc = await P.PDFDocument.create(), font = await doc.embedFont(P.StandardFonts.Helvetica), bold = await doc.embedFont(P.StandardFonts.HelveticaBold);
    const png = await doc.embedPng(await chart()), pages = [];
    doc.setTitle("Quarterly Report (demo)");
    doc.setAuthor("Demo Trading Co.");
    PAGES.forEach(([head, line], k) => {
      const p = doc.addPage([595, 842]);
      p.drawRectangle({ x: 0, y: 782, width: 595, height: 60, color: P.rgb(0.086, 0.306, 0.388) });
      p.drawText(head, { x: 40, y: 804, size: 22, font: bold, color: P.rgb(1, 1, 1) });
      p.drawText(line, { x: 40, y: 730, size: 13, font });
      if (k === 3) p.drawImage(png, { x: 57, y: 400, width: 480, height: 240 });
      p.drawText("Page " + (k + 1) + " of " + PAGES.length, { x: 270, y: 30, size: 10, font, color: P.rgb(0.4, 0.45, 0.5) });
      pages.push(p);
    });
    // Bookmarks: one per page (pdf-lib has no outline API — plain objects).
    const ctx = doc.context, root = ctx.nextRef(), items = pages.map(() => ctx.nextRef());
    items.forEach((ref, k) => ctx.assign(ref, ctx.obj({ Title: P.PDFHexString.fromText(PAGES[k][0]), Parent: root, Dest: [pages[k].ref, "Fit"], ...(k ? { Prev: items[k - 1] } : {}), ...(k < items.length - 1 ? { Next: items[k + 1] } : {}) })));
    ctx.assign(root, ctx.obj({ Type: "Outlines", First: items[0], Last: items[items.length - 1], Count: items.length }));
    doc.catalog.set(P.PDFName.of("Outlines"), root);
    if (password) doc.encrypt({ userPassword: password, ownerPassword: password, permissions: { printing: "highResolution", modifying: true, copying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true } });
    return doc.save();
  }
  // The sample cut into fronts (1 3 5) and backs scanned in reverse (6 4 2).
  async function duplex() {
    const bytes = await sample(), P = globalThis.OEWorkerLibs.pdfLib(), all = await P.PDFDocument.load(bytes), part = async idx => { const d = await P.PDFDocument.create(); (await d.copyPages(all, idx)).forEach(p => d.addPage(p)); return d.save(); };
    return [file(await part([0, 2, 4]), "scan-fronts.pdf"), file(await part([5, 3, 1]), "scan-backs.pdf")];
  }
  const file = (bytes, name) => new File([bytes], name, { type: "application/pdf" });
  const run = make => () => make().catch(e => StatusBar.msg(e.message, "bad"));

  return {
    pdf: { payload: () => ({ v: 1, views: [[], [t("pdf-demo.md", README, "Markdown")]] }), after: run(async () => PdfTab.open(file(await sample(), "quarterly-report-demo.pdf"), { gi: 0 })) },
    "pdf-broken": { payload: () => ({ v: 1, views: [[], [t("broken-pdf-demo.md", BROKEN, "Markdown")]] }), after: run(async () => { const b = await sample(); return PdfTab.open(file(b.subarray(0, Math.floor(b.length * 0.7)), "cut-off-report.pdf"), { gi: 0 }); }) },
    "pdf-merge": { payload: () => ({ v: 1, views: [[], [t("pdf-merge-demo.md", MERGE, "Markdown")]] }), after: run(async () => PdfSplitMerge.merge((await duplex()).map(f => ({ name: f.name, file: f })), { interleave: true, reverse: true })) },
    "pdf-locked": { payload: () => ({ v: 1, views: [[], [t("locked-pdf-demo.md", LOCKED, "Markdown")]] }), after: run(async () => PdfTab.open(file(await sample("demo"), "locked-report.pdf"), { gi: 0 })) },
  };
})());

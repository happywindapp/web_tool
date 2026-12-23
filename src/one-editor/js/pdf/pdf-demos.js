// PDF tab demos (labels in core/demo-samples-pdf-18.js): a 6-page sample made with pdf-lib on the spot (text, a picture, bookmarks); a cut-off copy; a copy locked with "demo". All data fake.
Object.assign(PowerDemos, (() => {
  const t = (n, text, l = "") => ({ n, l, t: text });
  const README = "# PDF tab demo (fake)\n\n- View 1 shows `quarterly-report-demo.pdf` (made by the demo, 6 pages) as a page grid.\n- Click a page, Shift / Ctrl+click or Ctrl+A to select; type `1-3, 5`, `odd`, `last` in the range box + Enter.\n- ⟲ ⟳ rotate · 🗑 delete · ⧉ duplicate · ＋▢ blank page · ⇅ reverse · ◀ ▶ move (or drag pages; on a phone press and hold first) · ⇥ selected pages to a new PDF in View 2 · ＋📄 ▾ insert another PDF after / before.\n- ▦ ▾ layout: split pages in half, crop margins (mm) or white edges, interleave a duplex scan, N-up, one paper size · ✂ split into files by ranges / every N pages / bookmarks (ZIP or a folder).\n- Ctrl+Z / Ctrl+Y undo / redo; 📄 or Enter / double-click opens one page large (← → PageUp PageDown, + − 0, Esc back).\n- 💾 / ⬇ writes the new PDF (nothing is sent anywhere). Unsaved edits survive F5.\n";
  const BROKEN = "# Broken PDF demo (fake)\n\n`cut-off-report.pdf` in View 1 is the sample cut at 70 %: the PDF tab says it cannot read the file.\n";
  const MERGE = "# Merge / duplex demo (fake)\n\nThe merge dialog has `scan-fronts.pdf` (pages 1, 3, 5) and `scan-backs.pdf` (pages 6, 4, 2 — backs scanned last page first).\n- Interleave + reversed backs is on: Merge ⇒ a new PDF tab with pages 1–6 in order.\n- ▲ ▼ reorder, a range box per file (`1-2`, `odd`…), ✕ drops a file. In the Explorer: select PDFs ▸ right-click ▸ PDF ▸ Merge… / Split PDF….\n";
  const SIGN = "# Sign · stamp · form · bookmarks demo (fake)\n\n`service-agreement-demo.pdf` in View 1 has a form and 2 bookmarks.\n- ☰ opens the right pane: 🔖 Bookmarks (click = go to the page; ＋ adds one for the selected page, ✎ / F2 renames, ↑ ↓ ← → reorder / nest) and 📝 Form (type values — they show on the page; ☐ Flatten on save).\n- ✍ draws (mouse, pen, finger) or picks a PNG / JPEG signature and places it on the page: drag it, ◢ resizes, ⧉ copies it to other pages, ✕ removes it. Ctrl+Z undoes.\n- 🏷 stamps page numbers, Bates numbers, a header / footer or a text / picture watermark into a new PDF tab (live preview in the dialog).\n- 💾 / ⬇ writes the signatures, form values and bookmarks into the PDF (nothing is sent anywhere).\n";
  const LOCKED = "# Password-protected PDF demo (fake)\n\n`locked-report.pdf` in View 1 asks for its password inside the tab: type `demo` and press Enter (a wrong one says so). Saving keeps the same password.\n";
  const PHOTOS = "# Compress · pictures demo (fake)\n\n`photo-album-demo.pdf` in View 1 has 3 pages: a large noisy photo (JPEG 2400 × 1600), a logo with a transparent background (PNG) and a text page.\n- 🗜 ▾ → **Compress PDF…**: *Keep text* scales the photo down to the chosen DPI and saves it again as JPEG; text stays selectable. *Raster* turns every page into a picture (good for scans, text is lost). A result that is not smaller keeps the original.\n- 🗜 ▾ → **Extract original pictures**: the JPEG comes out byte for byte, the PNG with its transparency, into a ZIP or a folder.\n- 🗜 ▾ → **Export pages as images**: PNG / JPEG at 72–300 DPI; 1 page ⇒ an image tab, more ⇒ ZIP / folder.\n- Explorer (opened folder): select several PDFs → right-click → PDF → **Compress PDF…** (a result table, smaller copies saved next to them); select pictures → Image → **Merge into PDF…**.\n";
  const IMAGES = "# Pictures → PDF demo (fake)\n\nThe dialog lists 3 made-up pictures (JPEG landscape, PNG portrait, WebP square).\n- ▲ ▼ reorder, ✕ drops one.\n- Page size: the picture's own size, A4 or Letter (each sheet turned to the picture), margin in mm.\n- Create PDF ⇒ a new unsaved PDF tab; save it with Ctrl+S.\n";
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
  // 2-page agreement with a form (text, list, radio, checkbox, notes) and 2 bookmarks.
  async function agreement() {
    await VendorPaths.load("pdfLib");
    const P = globalThis.OEWorkerLibs.pdfLib(), doc = await P.PDFDocument.create(), font = await doc.embedFont(P.StandardFonts.Helvetica), bold = await doc.embedFont(P.StandardFonts.HelveticaBold);
    const form = doc.getForm(), a = doc.addPage([595, 842]), b = doc.addPage([595, 842]), text = (p, s, x, y, size = 12, f = font) => p.drawText(s, { x, y, size, font: f });
    for (const [p, head] of [[a, "Service Agreement (demo)"], [b, "Terms (demo)"]]) { p.drawRectangle({ x: 0, y: 782, width: 595, height: 60, color: P.rgb(0.086, 0.306, 0.388) }); p.drawText(head, { x: 40, y: 804, size: 22, font: bold, color: P.rgb(1, 1, 1) }); }
    text(a, "Customer name:", 40, 720);
    form.createTextField("customer").addToPage(a, { x: 160, y: 712, width: 300, height: 22, font });
    text(a, "City:", 40, 680);
    const city = form.createDropdown("city");
    city.addOptions(["Hanoi", "Ho Chi Minh City", "Da Nang"]);
    city.addToPage(a, { x: 160, y: 672, width: 200, height: 22, font });
    text(a, "Plan:", 40, 640);
    const plan = form.createRadioGroup("plan");
    plan.addOptionToPage("basic", a, { x: 160, y: 636, width: 14, height: 14 });
    plan.addOptionToPage("pro", a, { x: 260, y: 636, width: 14, height: 14 });
    text(a, "Basic", 180, 638, 11);
    text(a, "Pro", 280, 638, 11);
    form.createCheckBox("agree").addToPage(a, { x: 40, y: 596, width: 14, height: 14 });
    text(a, "I agree to the terms on page 2.", 62, 598, 11);
    text(a, "Notes:", 40, 560);
    const notes = form.createTextField("notes");
    notes.enableMultiline();
    notes.addToPage(a, { x: 160, y: 480, width: 380, height: 90, font });
    text(a, "Signature:", 330, 150);
    a.drawLine({ start: { x: 330, y: 100 }, end: { x: 550, y: 100 }, thickness: 1, color: P.rgb(0.4, 0.45, 0.5) });
    ["1. Fees are made up for this demo.", "2. Either side may end the agreement with 30 days' notice.", "3. Nothing in this file is real."].forEach((s, k) => text(b, s, 40, 720 - k * 24));
    const ctx = doc.context, root = ctx.nextRef(), r1 = ctx.nextRef(), r2 = ctx.nextRef();
    ctx.assign(r1, ctx.obj({ Title: P.PDFHexString.fromText("1. Agreement"), Parent: root, Next: r2, Dest: [a.ref, "Fit"] }));
    ctx.assign(r2, ctx.obj({ Title: P.PDFHexString.fromText("2. Terms"), Parent: root, Prev: r1, Dest: [b.ref, "Fit"] }));
    ctx.assign(root, ctx.obj({ Type: "Outlines", First: r1, Last: r2, Count: 2 }));
    doc.catalog.set(P.PDFName.of("Outlines"), root);
    return doc.save();
  }
  // The sample cut into fronts (1 3 5) and backs scanned in reverse (6 4 2).
  async function duplex() {
    const bytes = await sample(), P = globalThis.OEWorkerLibs.pdfLib(), all = await P.PDFDocument.load(bytes), part = async idx => { const d = await P.PDFDocument.create(); (await d.copyPages(all, idx)).forEach(p => d.addPage(p)); return d.save(); };
    return [file(await part([0, 2, 4]), "scan-fronts.pdf"), file(await part([5, 3, 1]), "scan-backs.pdf")];
  }
  // Canvas picture: a noisy sunset (hard to compress), or a logo on a transparent background.
  function picture(w, h, type, logo) {
    const c = new OffscreenCanvas(w, h), g = c.getContext("2d");
    if (logo) {
      g.fillStyle = "#0e7490"; g.beginPath(); g.arc(w / 2, h / 2, h * 0.42, 0, 7); g.fill();
      g.fillStyle = "#fff"; g.font = "bold " + Math.round(h * 0.3) + "px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("DT", w / 2, h / 2);
    } else {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#1e3a8a"); sky.addColorStop(0.6, "#f97316"); sky.addColorStop(1, "#0f172a");
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      const img = g.getImageData(0, 0, w, h), d = img.data;
      for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 60; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
      g.putImageData(img, 0, 0);
    }
    return c.convertToBlob(type === "image/png" ? { type } : { type, quality: 0.95 });
  }
  async function album() {
    await VendorPaths.load("pdfLib");
    const P = globalThis.OEWorkerLibs.pdfLib(), doc = await P.PDFDocument.create(), font = await doc.embedFont(P.StandardFonts.Helvetica);
    const jpg = await doc.embedJpg(await (await picture(2400, 1600, "image/jpeg")).arrayBuffer()), png = await doc.embedPng(await (await picture(600, 600, "image/png", true)).arrayBuffer());
    const a = doc.addPage([842, 595]), b = doc.addPage([595, 842]), c = doc.addPage([595, 842]);
    a.drawImage(jpg, { x: 0, y: 0, width: 842, height: 595 });
    b.drawRectangle({ x: 0, y: 0, width: 595, height: 842, color: P.rgb(0.94, 0.97, 0.98) });
    b.drawImage(png, { x: 148, y: 300, width: 300, height: 300 });
    b.drawText("Demo Trading Co. logo (transparent PNG)", { x: 148, y: 270, size: 12, font });
    ["Photo album (demo)", "Page 1: a 2400 x 1600 photo with noise, saved as JPEG at 95 %.", "Page 2: a logo with a transparent background (PNG + soft mask).", "Page 3: this text stays selectable after Compress - Keep text."].forEach((s, k) => c.drawText(s, { x: 40, y: 780 - k * 24, size: k ? 12 : 20, font }));
    return doc.save();
  }
  const pics = async () => [new File([await picture(1600, 1000, "image/jpeg")], "sunset-landscape.jpg", { type: "image/jpeg" }), new File([await picture(500, 800, "image/png", true)], "logo-portrait.png", { type: "image/png" }), new File([await picture(900, 900, "image/webp")], "square-sketch.webp", { type: "image/webp" })];
  const file = (bytes, name) => new File([bytes], name, { type: "application/pdf" });
  const run = make => () => make().catch(e => StatusBar.msg(e.message, "bad"));

  return {
    pdf: { payload: () => ({ v: 1, views: [[], [t("pdf-demo.md", README, "Markdown")]] }), after: run(async () => PdfTab.open(file(await sample(), "quarterly-report-demo.pdf"), { gi: 0 })) },
    "pdf-broken": { payload: () => ({ v: 1, views: [[], [t("broken-pdf-demo.md", BROKEN, "Markdown")]] }), after: run(async () => { const b = await sample(); return PdfTab.open(file(b.subarray(0, Math.floor(b.length * 0.7)), "cut-off-report.pdf"), { gi: 0 }); }) },
    "pdf-merge": { payload: () => ({ v: 1, views: [[], [t("pdf-merge-demo.md", MERGE, "Markdown")]] }), after: run(async () => PdfSplitMerge.merge((await duplex()).map(f => ({ name: f.name, file: f })), { interleave: true, reverse: true })) },
    "pdf-sign": { payload: () => ({ v: 1, views: [[], [t("pdf-sign-demo.md", SIGN, "Markdown")]] }), after: run(async () => PdfTab.open(file(await agreement(), "service-agreement-demo.pdf"), { gi: 0 })) },
    "pdf-photos": { payload: () => ({ v: 1, views: [[], [t("pdf-photos-demo.md", PHOTOS, "Markdown")]] }), after: run(async () => PdfTab.open(file(await album(), "photo-album-demo.pdf"), { gi: 0 })) },
    "pdf-from-images": { payload: () => ({ v: 1, views: [[], [t("images-to-pdf-demo.md", IMAGES, "Markdown")]] }), after: run(async () => ImagesToPdf.open((await pics()).map(f => ({ name: f.name, file: f })))) },
    "pdf-locked": { payload: () => ({ v: 1, views: [[], [t("locked-pdf-demo.md", LOCKED, "Markdown")]] }), after: run(async () => PdfTab.open(file(await sample("demo"), "locked-report.pdf"), { gi: 0 })) },
  };
})());

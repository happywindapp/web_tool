// PDF 18f–g demos (labels in core/demo-samples-pdf-18.js): a scanned page (picture only) + a text page with an attachment, a link and an inert script; two versions of a report to compare; a contract draft to sanitize / redact. All data fake.
Object.assign(PowerDemos, (() => {
  const t = (n, text, l = "") => ({ n, l, t: text });
  const SCAN = "# Text · OCR · find · Inspector demo (fake)\n\n`scanned-notice-demo.pdf` in View 1: page 1 is a scanned picture (no text layer), page 2 has real text, a link, an attached `notes.txt` and a small script that never runs.\n- 🔤 ▾ → **Get text…**: real text is copied, the scanned page is read by OCR (English + Vietnamese, offline) into a text tab.\n- 🔤 ▾ → **Make searchable PDF (OCR)**: a new PDF where the scanned words are invisible text — Ctrl+F finds `settlement` on page 1.\n- Ctrl+F: find in the PDF (the accent toggle ignores diacritics), Enter / F3 next, Shift+Enter previous.\n- 🔤 ▾ → **PDF info (Inspector)**: version, fonts, pictures + DPI, attachment, script, link; **Extract attachments** saves `notes.txt`.\n";
  const CMP = "# Compare 2 PDFs demo (fake)\n\n`report-v1.pdf` is open; the compare dialog has `report-v2.pdf` (one number changed, one line added).\n- **Text**: both texts open in View 1 / View 2 with the Compare marks (Alt+↑ / ↓ jumps between changes).\n- **Visual**: each page pair is drawn; ink only in v1 is red, only in v2 green ⇒ a new PDF with the pages that differ.\n- In the Explorer: select 2 PDFs → right-click → PDF → Compare 2 PDFs….\n";
  const SCAN_LINES = ["SCANNED NOTICE (DEMO)", "Customer: Demo Trading Co.", "Settlement date: 15/01/2027", "Amount: 125,000,000 VND", "Thông báo thanh toán — dữ liệu giả lập.", "Please keep this notice for your records."];
  const file = (bytes, name) => new File([bytes], name, { type: "application/pdf" });
  const run = make => () => make().catch(e => StatusBar.msg(e.message, "bad"));
  const lib = async () => { await VendorPaths.load("pdfLib"); return globalThis.OEWorkerLibs.pdfLib(); };

  // A4 page at 200 dpi with printed-looking text and a little noise → JPEG bytes.
  async function scanPicture() {
    const c = new OffscreenCanvas(1654, 2339), g = c.getContext("2d");
    g.fillStyle = "#fbfaf6"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#111"; g.textBaseline = "alphabetic";
    SCAN_LINES.forEach((s, k) => { g.font = (k ? "" : "bold ") + (k ? 44 : 60) + "px sans-serif"; g.fillText(s, 150, 260 + k * 110); });
    g.strokeStyle = "#333"; g.lineWidth = 3; g.strokeRect(120, 150, 1414, 760);
    const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 18; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
    return (await c.convertToBlob({ type: "image/jpeg", quality: 0.85 })).arrayBuffer();
  }
  async function scanned() {
    const P = await lib(), doc = await P.PDFDocument.create(), font = await doc.embedFont(P.StandardFonts.Helvetica), jpg = await doc.embedJpg(await scanPicture());
    doc.setTitle("Scanned notice (demo)");
    doc.setAuthor("Demo Trading Co.");
    const a = doc.addPage([595, 842]), b = doc.addPage([595, 842]);
    a.drawImage(jpg, { x: 0, y: 0, width: 595, height: 842 });
    ["Cover letter (demo)", "This page has real text: the invoice number is DEMO-2027-001.", "The attached notes.txt and the link below are made up.", "Link: https://example.com/demo"].forEach((s, k) => b.drawText(s, { x: 50, y: 780 - k * 26, size: k ? 12 : 20, font }));
    const ctx = doc.context, link = ctx.obj({ Type: "Annot", Subtype: "Link", Rect: [50, 695, 250, 712], Border: [0, 0, 0], A: { S: "URI", URI: P.PDFString.of("https://example.com/demo") } });
    b.node.set(P.PDFName.of("Annots"), ctx.obj([ctx.register(link)]));
    await doc.attach(new TextEncoder().encode("Demo notes — nothing real here.\n"), "notes.txt", { mimeType: "text/plain", description: "Demo attachment" });
    doc.addJavaScript("demo", "void 0; // demo only: One Editor never runs scripts in a PDF");
    return doc.save();
  }
  // 3-page report; v2 changes one number and adds a line.
  async function report(v2) {
    const P = await lib(), doc = await P.PDFDocument.create(), font = await doc.embedFont(P.StandardFonts.Helvetica), bold = await doc.embedFont(P.StandardFonts.HelveticaBold);
    const pages = [["Monthly Report (demo)", "Prepared for the demo desk.", "All figures are made up."], ["Orders", "Orders filled: " + (v2 ? "18,240" : "18,420"), "Average size: 1,250 shares"], ["Notes", "Market risk: medium", ...(v2 ? ["Liquidity risk: low (added in v2)"] : [])]];
    for (const [head, ...lines] of pages) {
      const p = doc.addPage([595, 842]);
      p.drawText(head, { x: 50, y: 780, size: 22, font: bold });
      lines.forEach((s, k) => p.drawText(s, { x: 50, y: 740 - k * 24, size: 13, font }));
    }
    return doc.save();
  }

  const SEC = "# Security & cleanup demo (fake)\n\n`contract-draft-demo.pdf` in View 1 has metadata, a script run on open, a page script, a web link, a script link, a comment, an attached file, an empty page and a page with only a page number. Everything is made up.\n- 🛡 ▾ → **Sanitize**: the scan lists scripts, automatic actions, the attachment, links, comments ⇒ tick ⇒ a clean copy.\n- 🛡 ▾ → **Redact**: drag a box over `Account: 0123-456-789` on page 1 ⇒ ✔ Apply ⇒ page 1 becomes a picture with a black box; other pages keep their text.\n- 🛡 ▾ → **Find & delete blank pages**: pages 2 and 4 are listed (0.1% ink threshold; page 3 with one line of text is ~0.35%).\n- 🛡 ▾ → **Metadata** / **Set password** (AES-256, print / copy permissions) ⇒ new files beside this one.\n";
  // 4 pages: contract text + links / comment / attachment, an empty page, an attachment page, a page number only.
  async function secured() {
    const P = await lib(), doc = await P.PDFDocument.create(), font = await doc.embedFont(P.StandardFonts.Helvetica), ctx = doc.context, N = P.PDFName.of;
    doc.setTitle("Contract draft (demo)"); doc.setAuthor("Demo Legal Desk"); doc.setSubject("Fake contract for the redact demo"); doc.setKeywords(["demo", "fake"]);
    const [a, , c, d] = [0, 1, 2, 3].map(() => doc.addPage([595, 842]));
    ["Contract draft (demo)", "Customer: Demo Trading Co.", "Account: 0123-456-789", "Fee: 0.15% per trade", "Web: https://example.com/terms", "Run check (script link)"].forEach((s, k) => a.drawText(s, { x: 50, y: 780 - k * 28, size: k ? 13 : 22, font }));
    c.drawText("Appendix: the attached file holds the fee table (fake).", { x: 50, y: 780, size: 13, font });
    d.drawText("4", { x: 292, y: 30, size: 10, font });
    const js = s => ({ Type: "Action", S: "JavaScript", JS: P.PDFString.of(s) }), note = "void 0; // demo only: One Editor never runs scripts in a PDF";
    const link = ctx.obj({ Type: "Annot", Subtype: "Link", Rect: [50, 655, 250, 672], Border: [0, 0, 0], A: { S: "URI", URI: P.PDFString.of("https://example.com/terms") } });
    const run = ctx.obj({ Type: "Annot", Subtype: "Link", Rect: [50, 627, 250, 644], Border: [0, 0, 0], A: js(note) });
    const text = ctx.obj({ Type: "Annot", Subtype: "Text", Rect: [400, 720, 420, 740], Contents: P.PDFHexString.fromText("Check the fee with the desk (fake)."), Name: "Comment" });
    a.node.set(N("Annots"), ctx.obj([ctx.register(link), ctx.register(run), ctx.register(text)]));
    a.node.set(N("AA"), ctx.obj({ O: js(note) }));
    const data = new TextEncoder().encode("level,fee\n1,0.15%\n2,0.10%\n"), file = ctx.register(ctx.stream(data, { Type: "EmbeddedFile", Subtype: "text/csv", Params: { Size: data.length } }));
    const fs = ctx.obj({ Type: "Filespec", F: P.PDFString.of("fees.csv"), UF: P.PDFHexString.fromText("fees.csv"), EF: { F: file } });
    c.node.set(N("Annots"), ctx.obj([ctx.register(ctx.obj({ Type: "Annot", Subtype: "FileAttachment", Rect: [50, 740, 70, 760], FS: ctx.register(fs), Name: "Paperclip", Contents: P.PDFString.of("fees.csv") }))]));
    doc.catalog.set(N("OpenAction"), ctx.register(ctx.obj(js(note))));
    doc.addJavaScript("demo", note);
    return doc.save();
  }

  return {
    "pdf-secure": { payload: () => ({ v: 1, views: [[], [t("pdf-secure-demo.md", SEC, "Markdown")]] }), after: run(async () => PdfTab.open(file(await secured(), "contract-draft-demo.pdf"), { gi: 0 })) },
    "pdf-scan": { payload: () => ({ v: 1, views: [[], [t("pdf-scan-demo.md", SCAN, "Markdown")]] }), after: run(async () => PdfTab.open(file(await scanned(), "scanned-notice-demo.pdf"), { gi: 0 })) },
    "pdf-compare": { payload: () => ({ v: 1, views: [[], [t("pdf-compare-demo.md", CMP, "Markdown")]] }), after: run(async () => {
      const doc = await PdfTab.open(file(await report(false), "report-v1.pdf"), { gi: 0 }), tab = await PdfView.ready(doc.id), f = file(await report(true), "report-v2.pdf"), x = await PdfEdit.openFile(f);
      if (tab && x) PdfCompare.dialog(tab, PdfCompare.standIn(f.name, f, x), () => PdfEngine.close(x.pdf));
      else if (x) PdfEngine.close(x.pdf);
    }) },
  };
})());

// Image tab demos (labels in core/demo-samples-text-utils-15a.js): a fake order screenshot drawn on a canvas → image tab → OCR into View 2; a broken JPEG for the error state. All data fake.
Object.assign(PowerDemos, (() => {
  const t = (n, text, l = "") => ({ n, l, t: text });
  const README = "# Image tab + text scan demo (fake)\n\n- View 1 shows `order-confirmation.png` (drawn on a canvas when the demo ran) in an image tab: ⤢ fit · 1:1 · − / + (Ctrl+wheel), middle button / Alt+drag to pan.\n- 🔤 Scan text reads it offline (Tesseract, English + Vietnamese), like Snipping Tool's Text actions: the picture dims and each word is outlined.\n- Drag across words to select them (Shift+drag: a box, e.g. one column): they light up and are copied to the clipboard; Ctrl+C copies again. 📋 Copy all · ⇢ Text tab · Esc.\n- Drag a box (Shift+drag while scanning): mostly text ⇒ its text is selected; mostly picture (try the bar chart) ⇒ that part is cut into View 2 and copied to the clipboard.\n- ⬛ Quick redact blacks out the email and the phone number (▾ picks which); ⧉ copies and ⬇ saves the redacted picture, Ctrl+Z undoes.\n- Also: paste a screenshot (Win+Shift+S, then Ctrl+V), drop a picture, or right-click pictures in the Explorer ▸ Image ▸ Get text (OCR).\n";
  const BROKEN = "# Broken picture demo (fake)\n\n`broken-photo.jpg` in View 1 starts like a JPEG but has no image data: the image tab says it cannot show it, and Get text stays off.\n";
  const LINES =["Account: 068C-123456    Side: BUY    Symbol: ACME", "Quantity: 1,200    Price: 45.50    Value: 54,600.00", "Status: FILLED at 10:42:15 (exchange ref X7Q-0091)", "Contact: desk-b@demo-broker.example · +84 28 3823 3299", "Ghi chú: Lệnh đã khớp toàn bộ, thanh toán T+2."];

  function screenshot() {
    const c = Object.assign(document.createElement("canvas"), { width: 860, height: 292 }), g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, 860, 292);
    g.fillStyle = "#164e63"; g.fillRect(0, 0, 860, 52);
    g.fillStyle = "#fff"; g.font = "bold 22px Segoe UI, Arial, sans-serif"; g.fillText("ORDER CONFIRMATION #ORD-20261201-0042", 20, 34);
    g.fillStyle = "#0f172a"; g.font = "19px Segoe UI, Arial, sans-serif";
    LINES.forEach((s, i) => g.fillText(s, 20, 94 + i * 42));
    // A small bar chart with no text: a box around it is cut out as a picture.
    [70, 120, 95, 150, 130].forEach((v, i) => { g.fillStyle = i % 2 ? "#0e7490" : "#f59e0b"; g.fillRect(680 + i * 30, 240 - v, 22, v); });
    g.fillStyle = "#94a3b8"; g.fillRect(674, 240, 150, 2);
    return new Promise((ok, no) => c.toBlob(b => (b ? ok(new File([b], "order-confirmation.png", { type: "image/png" })) : no(new Error("canvas"))), "image/png"));
  }
  async function ocrDemo() {
    await ImageTab.open(await screenshot(), { gi: 0 });
    await ImageTab.scan();
  }
  // JPEG magic, then nothing a decoder can use.
  const broken = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, ...Array(240).fill(7)])], "broken-photo.jpg", { type: "image/jpeg" });

  return {
    "image-ocr": { payload: () => ({ v: 1, views: [[t("image-ocr-demo.md", README, "Markdown")], []] }), after: () => ocrDemo().catch(e => StatusBar.msg(e.message, "bad")) },
    "image-broken": { payload: () => ({ v: 1, views: [[], [t("broken-image-demo.md", BROKEN, "Markdown")]] }), after: () => ImageTab.open(broken(), { gi: 0 }) },
  };
})());

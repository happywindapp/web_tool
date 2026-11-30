// ▦ QR dialog (phase 15e): the share link exactly as ShareLoader.link built it (masked .env / HAR, "#enc:") or a selection → SVG on white, ⬇ PNG / SVG, ⧉ copy; too long ⇒ says so, never cuts.
const ShareQr = (() => {
  VendorPaths.PATHS.qrcode ??= "vendor/qrcode-generator-2.0.4/qrcode-generator.js";
  const { mk, button } = PowerUi;
  let lib = null;

  async function factory() {
    if (lib) return lib;
    await VendorPaths.load("qrcode").catch(e => { throw new Error(T("Không nạp được thư viện ({file}) — cần thư mục vendor nằm cạnh one-editor.html.", { file: e.message })); });
    lib = globalThis.OEWorkerLibs.qrcode();
    lib.stringToBytes = lib.stringToBytesFuncs["UTF-8"];
    return lib;
  }

  // ~1.200 px wide, 4–12 px per module.
  function png(m, name) {
    const scale = Math.max(4, Math.min(12, Math.floor(1200 / (m.n + 2 * QrSvg.QUIET)))), c = mk("canvas");
    c.width = c.height = (m.n + 2 * QrSvg.QUIET) * scale;
    QrSvg.draw(c.getContext("2d"), m, scale);
    c.toBlob(b => (b ? Dom.download(b, name + ".png", "image/png") : StatusBar.msg(T("Không tạo được PNG."), "bad")), "image/png");
  }

  // opts: { kind: "link" | "text", locked (#enc:), masked (.env / HAR values hidden) }; links use error correction M, text L (fits 2.9 KB).
  async function show(text, opts = {}) {
    const link = opts.kind === "link";
    if (!text) { StatusBar.msg(T("Không có nội dung để làm QR."), "warn"); return; }
    const m = QrSvg.encode(await factory(), text, link ? "M" : "L");
    const dlg = mk("dialog", "qr-dlg"), form = mk("form", "", null, { method: "dialog" }), notes = mk("ul", "qr-notes"), row = mk("div", "name-ask-btns");
    const close = Object.assign(button(T("Đóng"), null), { type: "submit", value: "close", className: "main" });
    const note = (t, cls = "") => notes.append(mk("li", cls, t)), name = link ? "one-editor-link-qr" : "one-editor-text-qr";
    dlg.dataset.i18nSkip = "";
    form.append(mk("h3", "sj-title", T(link ? "▦ QR của link chia sẻ" : "▦ QR của vùng chọn")));
    if (m.tooLong) {
      note(T(link ? "Link quá dài để làm QR ({n} byte, tối đa {max}) — rút gọn nội dung (bớt tab / text) hoặc lưu file." : "Nội dung quá dài để làm QR ({n} byte, tối đa {max}) — chọn ít hơn hoặc lưu file.",
        { n: I18n.num(m.bytes), max: I18n.num(m.max) }), "bad");
    } else {
      const box = mk("div", "qr-box");
      // Markup made by QrSvg from numbers only.
      box.innerHTML = QrSvg.svg(m);
      box.firstChild.setAttribute("role", "img");
      box.firstChild.setAttribute("aria-label", T(link ? "QR của link chia sẻ" : "QR của vùng chọn"));
      form.append(box);
      note(T("{chars} ký tự · {bytes} byte · QR phiên bản {v} ({n}×{n} ô) · sửa lỗi {ecc}", { chars: I18n.num(text.length), bytes: I18n.num(m.bytes), v: m.version, n: m.n, ecc: m.ecc }));
      if (link && opts.locked) note(T("🔒 Link có mật khẩu — gửi mật khẩu qua kênh khác."));
      if (link && opts.masked) note(T("Giá trị .env / HAR trong link này đã được che."));
      if (link && location.protocol === "file:") note(T("Link file:// chỉ mở được trên máy này — điện thoại quét sẽ không mở được."), "warn");
      if (m.version > 25) note(T("QR dày — phóng to hoặc in lớn để điện thoại quét được."), "warn");
      const copy = async () => { const ok = await Dom.copy(text); StatusBar.msg(ok ? T("✔ Đã chép.") : T("Không chép được — trình duyệt chặn clipboard."), ok ? "good" : "bad"); };
      row.append(button("⬇ PNG", () => png(m, name), T("Tải ảnh PNG")), button("⬇ SVG", () => Dom.download(QrSvg.svg(m), name + ".svg", "image/svg+xml"), T("Tải ảnh SVG (nét ở mọi cỡ)")),
        button(T(link ? "⧉ Chép link" : "⧉ Chép text"), copy));
    }
    row.append(close);
    form.append(notes, row);
    dlg.append(form);
    dlg.addEventListener("close", () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    close.focus();
    return dlg;
  }

  return { show };
})();

// Share links: #pako: (mermaid.live compatible for Mermaid, {tab, code, config} for others) and #enc: (AES-GCM 256 password-protected, ADR #9).
const ShareLink = (() => {
  const payload = () => engine.id === "mermaid"
    ? { code: $("src").value, mermaid: $("cfg").value, autoSync: true, updateDiagram: true }
    : { tab: engine.id, code: $("src").value, config: $("cfg").value };

  const config = p => typeof p.config === "string" ? p.config : typeof p.mermaid === "string" ? p.mermaid : p.mermaid ? JSON.stringify(p.mermaid, null, 2) : "";

  function applyPayload(p, from) {
    if (typeof p !== "object" || p === null) throw new Error(T("thiếu dữ liệu"));
    const id = Object.hasOwn(ENGINES, p.tab) ? p.tab : "mermaid";
    if (id !== engine.id) switchEngine(id, false);
    let code = String(p.code ?? ""), sqlMsg = null;
    if (id === "dbml" && p.fromSql === true && typeof DbmlSql !== "undefined") {
      try {
        const r = DbmlSql.importSql(code);
        code = r.dbml;
        const done = T("✔ Đã chuyển sang DBML: {t} bảng, {f} quan hệ.", { t: r.tables, f: r.refs });
        sqlMsg = r.skipped.length
          ? [done + " " + T("⚠ Không chuyển được: {list}", { list: r.skipped.slice(0, 8).join(" · ") + (r.skipped.length > 8 ? " …" : "") }), "warn"]
          : [done, "good"];
      } catch (e) {
        sqlMsg = [T("✖ Không chuyển được SQL sang DBML: {msg}", { msg: e.message }), "bad"];
      }
    }
    setState({ code, config: config(p) }, from);
    if (sqlMsg) holdFlash(sqlMsg[0], sqlMsg[1]);
  }

  async function open(hash, from) {
    try {
      const raw = decodeURIComponent(hash.replace(/^#/, ""));
      if (raw.startsWith("enc:")) {
        if (!crypto?.subtle) throw new Error(T("trình duyệt chặn WebCrypto (cần HTTPS hoặc localhost)"));
        const pw = await Crypt.ask({ title: T("Nhập mật khẩu để mở link chia sẻ") });
        if (pw === null) return false;
        const p = await Crypt.decodeLink(raw, pw);
        applyPayload(p, from);
        return true;
      }
      const p = await ShareCodec.decode(raw);
      if (p === null) return false;
      applyPayload(p, from);
      return true;
    } catch (e) { flash(T("✖ Link chia sẻ bị hỏng hoặc không đúng định dạng: {msg}", { msg: e.message }), true); return false; }
  }

  function copyLink(hashStr, encrypted = false) {
    const u = new URL(location.href);
    u.search = engine.id === "mermaid" ? "" : `?tab=${engine.id}`;
    u.hash = hashStr;
    const link = u.href, local = location.protocol === "file:" ? " " + T("Đang mở bằng file:// nên link chỉ dùng được trên máy này.") : "";
    const msg = (encrypted ? T("🔒 Đã chép link mật khẩu ({n} ký tự).", { n: I18n.num(link.length) }) : T("Đã chép link chia sẻ ({n} ký tự).", { n: I18n.num(link.length) })) + local;
    Promise.resolve().then(() => navigator.clipboard.writeText(link))
      .then(() => flash(msg), () => prompt(T("Trình duyệt chặn sao chép — hãy tự chép link này:"), link));
  }

  async function share() {
    try { copyLink(await ShareCodec.encode(payload()), false); }
    catch (e) { flash(T("✖ Không tạo được link: {msg}", { msg: e.message }), true); }
  }

  async function shareEncrypted() {
    if (!crypto?.subtle) return flash(T("✖ Không mã hoá được: trình duyệt chặn WebCrypto (cần HTTPS hoặc localhost)."), true);
    try {
      const pw = await Crypt.ask({ title: T("Đặt mật khẩu cho link chia sẻ"), confirm: true });
      if (pw === null) return;
      copyLink(await Crypt.encodeLink(payload(), pw), true);
    } catch (e) { flash(T("✖ Không tạo được link: {msg}", { msg: e.message }), true); }
  }

  function askAndOpen() {
    const s = prompt(T("Dán link chia sẻ (của tool này hoặc mermaid.live, dạng …#pako:… hoặc …#enc:…):"));
    if (!s) return;
    const hash = s.slice(s.indexOf("#"));
    if (s.includes("#") && /^#(pako|base64|enc):/.test(hash)) open(hash, "từ link");
    else flash(T("✖ Không thấy dữ liệu #pako: / #base64: / #enc: trong link."), true);
  }

  return { open, share, shareEncrypted, askAndOpen };
})();

// Share links (#pako: / ?data=), ?demo= and the sample picker; whatever replaces the input keeps the previous work for ↶ restore.
const LinkIO = (() => {
  let app, backup = null;
  const tabKey = "web_tool.fix-message-parser.multiLog";
  let pendingInput = false;

  function rememberLog(text, multiSource) {
    pendingInput = false;
    const warning = $("logStorageWarning");
    warning.hidden = true;
    try {
      if (multiSource) sessionStorage.setItem(tabKey, text);
      else sessionStorage.removeItem(tabKey);
    } catch {
      try { sessionStorage.removeItem(tabKey); } catch {}
      warning.hidden = !multiSource;
    }
  }

  function reloadLog() {
    if (performance.getEntriesByType("navigation")[0]?.type !== "reload") return "";
    try { return sessionStorage.getItem(tabKey) || ""; }
    catch { return ""; }
  }

  const note = (msg, cls = "muted") => { const el = $("note"); el.textContent = msg; el.className = cls; };
  const syncUndo = () => { $("undo").hidden = !backup; };

  // Loaded links/demos must not survive F5 (it would overwrite edits).
  function cleanUrl() {
    try {
      const u = new URL(location.href);
      u.searchParams.delete("demo"); u.searchParams.delete("data"); u.hash = "";
      history.replaceState(null, "", u);
    } catch { /* some browsers refuse replaceState on file:// */ }
  }

  function keep(force = false) {
    const s = app.snapshot();
    if (s.text.trim() && (force === true || !DEMOS.isSample(s.text))) { backup = s; syncUndo(); }
  }

  function restore() {
    if (!backup) return;
    const b = backup;
    backup = null;
    app.open(b);
    syncUndo();
    note(T("Đã khôi phục bản trước."));
  }

  function demo(key) {
    const text = DEMOS.text(key);
    if (text === null) return note(T("✖ Không có mẫu “{key}”.", { key }), "bad");
    keep();
    app.open({ text, opts: { q: "", type: "", onlyBad: false }, chain: null });
    note(T("Đã nạp mẫu: {name}", { name: T(DEMOS.name(key)) }));
  }

  // Payload is untrusted: text must be a string; options go through Dom.writeOpts (known controls only).
  async function openLink(raw, initial = false) {
    let p;
    try {
      if (raw.startsWith("enc:")) {
        p = await ShareSafety.unlock(raw);
        if (!p) {
          if (initial && !app.snapshot().text) openDefault();
          return;
        }
      } else p = await ShareCodec.decode(raw);
    } catch (e) { return note(T("✖ Link chia sẻ bị hỏng hoặc không đúng định dạng: {msg}", { msg: e.message }), "bad"); }
    if (p === null) p = { text: raw };
    if (!p || typeof p.text !== "string" || (p.opts != null && typeof p.opts !== "object"))
      return note(T("✖ Link không chứa dữ liệu của FIX Parser."), "bad");
    keep();
    app.open({ text: p.text, opts: p.opts || {}, sel: Number.isInteger(p.sel) ? p.sel : 0, chain: Number.isInteger(p.chain) || typeof p.chain === "string" ? p.chain : null, notes: p.notes, filters: p.filters, layout: p.layout });
    note(backup ? T("Đã nạp dữ liệu từ link — bấm “↶ Khôi phục bản trước” để lấy lại bài đang soạn.") : T("Đã nạp dữ liệu từ link."));
  }

  async function share() {
    const s = app.snapshot();
    if (!s.text.trim()) return note(T("Chưa có dữ liệu để chia sẻ."), "bad");
    let link;
    try {
      const hash = await ShareSafety.encode(s, app.live);
      if (!hash) return;
      const u = new URL(location.href);
      u.search = ""; u.hash = hash;
      link = u.href;
    } catch (e) { return note(T("✖ Không tạo được link: {msg}", { msg: e.message }), "bad"); }
    const raw = ShareSafety.exposed(s);
    const local = location.protocol === "file:" ? " " + T("Đang mở bằng file:// nên link chỉ dùng được trên máy này.") : "";
    if (await Dom.copy(link)) note(T("✔ Đã chép link chia sẻ ({n} ký tự).", { n: I18n.num(link.length) }) + (raw ? " " + T("⚠ Link chưa che dữ liệu.") : "") + local, raw ? "warn" : "good");
    else prompt(T("Trình duyệt chặn sao chép — hãy tự chép link này:"), link);
  }

  function fillDemos() {
    $("demo").innerHTML = `<option value="">${Dom.esc(T("Samples"))}</option>` + DEMOS.keys.map(k => `<option value="${k}">${Dom.esc(T(DEMOS.name(k)))}</option>`).join("");
  }

  const openDefault = () => app.open({ text: DEMOS.text("bcgd"), opts: {}, chain: null, quiet: true });
  function init(deps) {
    app = deps;
    $("src").addEventListener("input", () => { pendingInput = true; });
    window.addEventListener("pagehide", () => {
      if (!pendingInput) return;
      const text = $("src").value;
      rememberLog(text, LogLabels.read(text).sources.filter(s => s.id).length >= 2);
    });
    fillDemos();
    $("demo").onchange = e => { const k = e.target.value; e.target.value = ""; if (k) { demo(k); PhoneLayout.show(1); } };
    $("share").onclick = () => share();
    $("undo").onclick = restore;
    const fromHash = () => { const h = location.hash.slice(1); try { return decodeURIComponent(h); } catch { return h; } };
    window.addEventListener("hashchange", () => { if (location.hash.length > 1) { const h = fromHash(); cleanUrl(); openLink(h); } });
    const q = new URLSearchParams(location.search), name = q.get("demo");
    const raw = location.hash.length > 1 ? fromHash() : q.get("data");
    if (raw || name) rememberLog("", false);
    if (!raw) {
      if (name) demo(name);
      else {
        const text = reloadLog();
        if (text) app.open({ text, opts: {}, chain: null });
        else openDefault();
      }
    }
    if (raw || name) cleanUrl();
    PhoneLayout.show(1);
    if (raw) return openLink(raw, true);
  }

  return { init, keep, note, fillDemos, rememberLog };
})();

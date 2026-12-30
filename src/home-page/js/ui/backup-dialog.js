// "Back up everything": tick tools → one JSON file (plain or AES-GCM encrypted); storage quota meter; periodic reminder; restore with undo until the page closes.
const BackupDialog = (() => {
  const dlg = document.getElementById("backup"), body = dlg.querySelector(".give-body"), input = document.getElementById("backup-file"), status = document.getElementById("backup-say"), remindBar = document.getElementById("backup-remind");
  const ERRORS = {
    big: "File quá lớn (tối đa 200 MB).", json: "File không phải JSON hợp lệ, có thể tải về chưa hết.", format: "Đây không phải file sao lưu của bộ công cụ này.",
    newer: "File này do bản mới hơn tạo ra. Hãy tải lại trang để cập nhật rồi thử lại.", empty: "File không có dữ liệu nào của bộ công cụ này.",
    profile: "Đây là file profile của One Editor. Hãy mở One Editor, bấm ⚙, chọn Dữ liệu đã lưu, rồi bấm ⬆ Nhập profile…", full: "Bộ nhớ của trình duyệt đã đầy. Không có gì bị thay đổi.",
    partial: "Bộ nhớ của trình duyệt đã đầy nên {n} mục chưa trả lại được. Các mục đó nằm trong file {name} vừa tải về: hãy xoá bớt dữ liệu rồi nhập lại file này.",
  };
  let deps = null, last = null, repaint = null, seq = 0, hasEditorDb = false;

  const el = (tag, cls, text = "") => Object.assign(document.createElement(tag), { className: cls, textContent: text });
  const button = (cls, text, onclick) => Object.assign(el("button", cls, text), { type: "button", onclick });
  const nameOf = id => T(STORAGE_GROUPS.find(g => g.id === id).name || deps.cards.find(c => c.id === id).vi);
  const kb = n => (n < 1048576 ? T("{n} KB", { n: I18n.num(Math.max(1, Math.round(n / 1024))) }) : T("{n} MB", { n: I18n.num(Math.round(n / 104857.6) / 10) }));
  const fmtChars = n => (n < 1000 ? T("{n} ký tự", { n: I18n.num(n) }) : n < 1000000 ? T("{n}k ký tự", { n: I18n.num(Math.round(n / 100) / 10) }) : T("{n} triệu ký tự", { n: I18n.num(Math.round(n / 100000) / 10) }));
  const clearPasswords = () => body.querySelectorAll('input[type="password"]').forEach(el => { el.value = ""; });
  const canCrypto = () => Boolean(typeof Crypt !== "undefined" && globalThis.crypto?.subtle);
  function paint(title, ...nodes) {
    const h = Object.assign(el("h2", "", title), { id: "backup-title", tabIndex: -1 });
    say("");
    body.replaceChildren(h, ...nodes.filter(Boolean));
    if (!dlg.open) dlg.showModal();
    h.focus();
  }
  // One element for the whole life of the page, so screen readers announce every change.
  const say = (text, cls = "") => { status.className = "backup-say " + cls; status.textContent = text; };

  function line(id, detail, { checked = true, own = false, disabled = false } = {}) {
    const l = el("label", "backup-line"), box = Object.assign(document.createElement("input"), { type: "checkbox", checked, disabled });
    box.dataset.id = id;
    l.append(box, el("span", "backup-name", id === "history" ? T("Lịch sử file của One Editor") : nameOf(id)), el("span", "backup-size", detail));
    if (own) l.append(el("span", "backup-own", T("dữ liệu riêng")));
    return l;
  }
  const ticked = () => new Set([...body.querySelectorAll("input[data-id]:checked")].map(b => b.dataset.id));

  function download(obj, name) {
    const blob = new Blob([JSON.stringify(obj)], { type: "application/json" });
    if (blob.size > HubBackup.MAX_BYTES) throw new Error(T("file lớn hơn 200 MB nên sẽ không nhập lại được. Hãy bỏ chọn lịch sử file."));
    const a = document.createElement("a"), url = URL.createObjectURL(blob);
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  const stamp = d => { const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
  const fmtDate = ts => { const d = new Date(ts), p = n => String(n).padStart(2, "0"); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`; };

  function quotaBox(usage, idbBytes) {
    const box = el("div", "backup-quota"), cls = usage.pct >= 85 ? "bad" : usage.pct >= 70 ? "warn" : "";
    const info = el("div", "backup-quota-text", T("Bộ nhớ trình duyệt (localStorage): ~{used} / 5,2 triệu ký tự ({pct}%)", { used: fmtChars(usage.totalChars), pct: I18n.num(usage.pct) })
      + (usage.cacheChars >= 10240 ? " · " + T("cache: {n}", { n: fmtChars(usage.cacheChars) }) : ""));
    const track = el("div", "backup-meter"), fill = el("div", "backup-meter-fill " + cls);
    fill.style.width = Math.max(usage.totalChars ? 2 : 0, Math.min(100, usage.pct)) + "%";
    track.append(fill);
    box.append(info, track);
    if (idbBytes > 0) box.append(el("div", "backup-quota-sub", T("Bộ nhớ IndexedDB trên trang này (One Editor…): ~{used}", { used: kb(idbBytes) })));
    return box;
  }

  function lastBackupNote() {
    const at = deps.state?.read().backupAt;
    if (!at) return el("p", "backup-meta", T("Chưa từng sao lưu trên trình duyệt này."));
    const days = Math.max(0, Math.floor((Date.now() - at) / 864e5));
    return el("p", "backup-meta", T("Lần sao lưu gần nhất: {date} ({n} ngày trước).", { date: fmtDate(at), n: I18n.num(days) }));
  }

  function encryptControls(warnEl) {
    const wrap = el("div", "backup-enc"), ok = canCrypto();
    const label = el("label", "backup-line"), chk = Object.assign(document.createElement("input"), { type: "checkbox", id: "backup-enc-on", disabled: !ok });
    label.append(chk, el("span", "backup-name", T("🔒 Đặt mật khẩu bảo vệ file sao lưu (AES-GCM)")));
    const fields = el("div", "backup-pw-row");
    fields.hidden = true;
    const pw1 = Object.assign(document.createElement("input"), { type: "password", id: "backup-pw1", autocomplete: "new-password", placeholder: T("Mật khẩu (ít nhất 8 ký tự)") });
    const pw2 = Object.assign(document.createElement("input"), { type: "password", id: "backup-pw2", autocomplete: "new-password", placeholder: T("Nhập lại mật khẩu") });
    fields.append(pw1, pw2);
    chk.onchange = () => {
      fields.hidden = !chk.checked;
      warnEl.textContent = T(chk.checked
        ? "File sẽ được mã hoá AES-GCM. Quên mật khẩu sẽ không khôi phục được dữ liệu."
        : "File không được mã hoá: ai có file đều đọc được, kể cả vị thế, ngày sinh, ghi chú.");
      if (chk.checked) pw1.focus(); else pw1.value = pw2.value = "";
    };
    wrap.append(label, fields);
    if (!ok) wrap.append(el("p", "backup-quota-sub", T("Trình duyệt không hỗ trợ WebCrypto ở chế độ mở này nên không mã hoá được.")));
    return wrap;
  }

  async function open() {
    const n = ++seq;
    repaint = open;
    let tools, editor = null, usage = null, idbBytes = 0, warn = "";
    try { tools = HubBackup.collect(localStorage); usage = HubBackup.storageUsage(localStorage); }
    catch { paint(T("Sao lưu tất cả"), el("p", "", T("Trình duyệt đang chặn lưu trữ nên không có dữ liệu để sao lưu.")), row(button("give-other", T("Đóng"), close))); return; }
    const est = navigator.storage?.estimate ? navigator.storage.estimate().catch(() => null) : Promise.resolve(null);
    try { editor = await OneEditorReader.read(); }
    catch (e) { console.error(e); warn = T("Không đọc được dữ liệu của One Editor: {msg}. File sẽ không có phần này.", { msg: e?.message || String(e) }); }
    const quota = await est;
    if (quota && Number.isFinite(quota.usage)) idbBytes = quota.usage;
    if (n !== seq) return;
    hasEditorDb = HubBackup.hasEditorData(editor);
    const lines = STORAGE_GROUPS.filter(g => tools[g.id]).map(g => line(g.id, kb(HubBackup.size(tools[g.id])), g));
    if (editor) {
      lines.push(line("one-editor", T("{n} ghi chú", { n: I18n.num(editor.counts.notes) }) + " · " + kb(JSON.stringify(editor.profile).length), { own: true }), line("history", T("có thể rất lớn"), { checked: false, own: true }));
      warn = [
        editor.left && T("One Editor còn thay đổi chưa ghi xong: hãy mở One Editor một lần rồi sao lưu lại."),
        editor.unsaved && T("{n} tab file trong One Editor có thay đổi chưa lưu, không nằm trong file sao lưu: hãy lưu các tab đó trước.", { n: I18n.num(editor.unsaved) }),
        editor.skipped && T("{n} mục là folder hoặc file trên máy: trình duyệt không cho đưa vào file.", { n: I18n.num(editor.skipped) }),
      ].filter(Boolean).join(" ");
    }
    const apart = location.protocol === "file:" && /Firefox/.test(navigator.userAgent);
    const warnEl = lines.length ? el("p", "backup-warn", T("File không được mã hoá: ai có file đều đọc được, kể cả vị thế, ngày sinh, ghi chú.")) : null;
    paint(T("Sao lưu tất cả"),
      el("p", "", T(apart ? "Firefox tách dữ liệu của từng trang mở từ file trên máy, nên trang này không thấy dữ liệu của các công cụ. Hãy dùng bản web hoặc Chrome." : lines.length ? "Tải về 1 file có dữ liệu của các công cụ bạn chọn, để chuyển sang máy hoặc trình duyệt khác." : "Chưa có dữ liệu nào để sao lưu.")),
      lastBackupNote(),
      usage ? quotaBox(usage, idbBytes) : null,
      ...lines,
      lines.length && !apart ? encryptControls(warnEl) : null,
      warnEl,
      row(...(lines.length && !apart ? [button("give-main", T("⬇ Tải file sao lưu"), save)] : []), button("give-other", T("⬆ Nhập lại từ file…"), () => input.click()), button("give-other", T("Đóng"), close)));
    const parent = body.querySelector('[data-id="one-editor"]'), history = body.querySelector('[data-id="history"]');
    if (parent) parent.onchange = () => { history.disabled = !parent.checked; history.checked &&= parent.checked; };
    if (last) undoRow();
    if (warn) say(warn, "bad");
  }
  const row = (...b) => { const r = el("div", "give-row"); r.append(...b); return r; };

  const origin = () => (location.protocol === "file:" ? "file://" : location.origin);

  async function save() {
    const on = ticked(), now = new Date();
    if (!on.size) { say(T("Hãy chọn ít nhất một công cụ."), "bad"); return; }
    const encOn = body.querySelector("#backup-enc-on")?.checked === true;
    let pw = "";
    if (encOn) {
      const p1 = body.querySelector("#backup-pw1"), p2 = body.querySelector("#backup-pw2");
      pw = p1.value;
      if (pw.length < 8) { say(T("Mật khẩu cần ít nhất 8 ký tự."), "bad"); p1.focus(); return; }
      if (pw !== p2.value) { say(T("Hai lần nhập không khớp."), "bad"); p2.focus(); return; }
    }
    const n = ++seq, go = body.querySelector(".give-main");
    go.disabled = true;
    say(T(encOn ? "Đang mã hoá và tạo file…" : "Đang tạo file…"));
    try {
      const allTools = HubBackup.collect(localStorage);
      const tools = Object.fromEntries(Object.entries(allTools).filter(([id]) => on.has(id)));
      const editor = on.has("one-editor") ? await OneEditorReader.read({ history: on.has("history") }) : null;
      if (n !== seq) return;
      const payload = HubBackup.build({ tools, oneEditor: editor?.profile, origin: origin(), now });
      const out = encOn ? await HubBackup.encrypt(payload, pw) : payload;
      if (n !== seq) return;
      const name = `web-tool-backup-${stamp(now)}${encOn ? ".enc" : ""}.json`;
      download(out, name);
      if (encOn) clearPasswords();
      const complete = HubBackup.isCompleteBackup({ tools: allTools, hasEditor: hasEditorDb, selected: on });
      if (complete) deps.state?.update(s => { s.backupAt = now.getTime(); delete s.backupSnooze; });
      renderReminder();
      say(T("✔ Đã tạo file {name}.", { name }) + (editor?.lost ? " " + T("{n} bản lịch sử mất nội dung nên không có trong file.", { n: I18n.num(editor.lost) }) : ""), "good");
    } catch (e) { console.error(e); if (n === seq) say(T("✖ Chưa tạo được file: {msg}", { msg: e?.message || String(e) }), "bad"); }
    if (n === seq) go.disabled = false;
  }

  function askDecrypt(envelope, name) {
    repaint = () => askDecrypt(envelope, name);
    const pw = Object.assign(document.createElement("input"), { type: "password", autocomplete: "current-password", placeholder: T("Nhập mật khẩu đã đặt lúc sao lưu") });
    pw.className = "backup-pw-single";
    const go = button("give-main", T("🔓 Giải mã"), async () => {
      if (!canCrypto()) { say("✖ " + T("Trình duyệt không hỗ trợ WebCrypto ở chế độ mở này nên không giải mã được."), "bad"); return; }
      const pass = pw.value;
      if (!pass) { say(T("Hãy nhập mật khẩu."), "bad"); pw.focus(); return; }
      const n = ++seq;
      go.disabled = true;
      say(T("Đang giải mã…"));
      try {
        const data = await HubBackup.decrypt(envelope, pass);
        if (n !== seq) return;
        pw.value = "";
        review(data, name);
      } catch (e) {
        if (n !== seq) return;
        go.disabled = false;
        say("✖ " + (ERRORS[e.code] ? T(ERRORS[e.code]) : e.message), "bad");
        pw.focus(); pw.select();
      }
    });
    pw.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go.click(); } });
    paint(T("File sao lưu có mật khẩu"), el("p", "give-name", name), el("p", "", T("Nhập mật khẩu để giải mã và xem danh sách mục cần nhập lại.")), pw, row(go, button("give-other", T("Quay lại"), open)));
    pw.focus();
  }

  // A file dropped or picked anywhere on the page.
  async function take(file) {
    if (!dlg.open) await open();
    return read(file);
  }

  async function read(file) {
    const n = ++seq;
    let data;
    try {
      if (file.size > HubBackup.MAX_BYTES) throw Object.assign(new Error("big"), { code: "big" });
      data = HubBackup.parse(await file.text());
    } catch (e) {
      if (n !== seq) return;
      if (e.code === "encrypted") return askDecrypt(e.envelope, file.name);
      if (!ERRORS[e.code]) console.error(e);
      say("✖ " + (ERRORS[e.code] ? T(ERRORS[e.code]) : T("Không đọc được file: {msg}", { msg: e.message })), "bad");
      return;
    }
    if (n === seq) review(data, file.name);
  }

  function review(data, name) {
    repaint = () => review(data, name);
    const lines = STORAGE_GROUPS.filter(g => data.tools[g.id]).map(g => {
      const c = HubBackup.compare(data.tools[g.id], localStorage);
      return line(g.id, T("{a} mới · {b} khác · {c} giống", { a: I18n.num(c.fresh), b: I18n.num(c.diff), c: I18n.num(c.same) }), { checked: c.fresh + c.diff > 0, disabled: !(c.fresh + c.diff) });
    });
    const choice = (value, text, checked) => { const l = el("label", "backup-line"); l.append(Object.assign(document.createElement("input"), { type: "radio", name: "backup-mode", value, checked }), el("span", "", text)); return l; };
    paint(T("Nhập lại từ file"), el("p", "give-name", name + (data.exportedAt ? " · " + data.exportedAt.slice(0, 16).replace("T", " ") + " UTC" : "")), ...lines,
      ...(lines.length ? [choice("add", T("Chỉ thêm mục chưa có"), true), choice("over", T("Thêm mục chưa có và ghi đè mục khác"), false),
        el("p", "backup-warn", T("Hãy đóng các tab công cụ đang mở trước, vì tab đó có thể ghi đè dữ liệu vừa nhập. Chỉ nhập file do chính bạn tạo."))] : []),
      row(...(lines.length ? [button("give-main", T("Nhập các mục đã chọn"), () => load(data, name))] : []), button("give-other", T("Quay lại"), open)));
    if (data.oneEditor) {
      const box = el("div", "backup-editor");
      box.append(el("p", "", T("Phần One Editor nhập trong chính One Editor: tải file profile dưới đây, mở One Editor, bấm ⚙, chọn Dữ liệu đã lưu, rồi bấm ⬆ Nhập profile…")),
        row(button("give-other", T("⬇ Tải file profile One Editor"), () => download(data.oneEditor, `one-editor-profile-${stamp(new Date())}.json`))));
      body.append(box);
    }
    if (last) undoRow();
    if (data.ignored) say(T("{n} mục trong file không thuộc bộ công cụ này nên được bỏ qua.", { n: I18n.num(data.ignored) }));
  }

  // Old values that no longer fit leave as a file instead of being lost.
  function failed(e) {
    console.error(e);
    if (e.code !== "partial") { say("✖ " + T(ERRORS.full), "bad"); return; }
    const name = `web-tool-rescue-${stamp(new Date())}.json`;
    download(HubBackup.rescue(e.lost, origin()), name);
    say("✖ " + T(ERRORS.partial, { n: I18n.num(Object.keys(e.lost).length), name }), "bad");
  }

  function load(data, name) {
    const on = ticked(), items = Object.assign({}, ...[...on].map(id => data.tools[id])), over = body.querySelector('[name="backup-mode"]:checked').value === "over";
    if (!on.size) { say(T("Hãy chọn ít nhất một công cụ."), "bad"); return; }
    let done;
    try { done = HubBackup.apply(items, over, localStorage); }
    catch (e) { failed(e); return; }
    const kept = over ? 0 : HubBackup.compare(items, localStorage).diff;
    if (done.length) last = [...(last || []), done];
    deps.refresh();
    review(data, name);
    say((done.length ? T("✔ Đã nhập {n} mục.", { n: I18n.num(done.length) }) : T("Không có mục nào cần nhập."))
      + (kept ? " " + T("{n} mục khác với file được giữ nguyên. Muốn lấy bản trong file thì chọn “ghi đè” rồi nhập lại.", { n: I18n.num(kept) }) : ""), kept ? "" : "good");
  }

  function undoRow() {
    body.append(row(button("give-other backup-undo", T("↶ Hoàn tác lần nhập gần nhất"), () => {
      const changes = last.pop();
      let left = 0, error = null;
      try { left = HubBackup.undo(changes, localStorage); } catch (e) { error = e; }
      if (!last.length) last = null;
      deps.refresh();
      if (error) { failed(error); return; }
      open().then(() => say(T("✔ Đã hoàn tác.") + (left ? " " + T("{n} mục đã được công cụ khác sửa sau khi nhập nên giữ nguyên.", { n: I18n.num(left) }) : ""), "good"));
    })));
  }

  function renderReminder() {
    if (!remindBar || !deps?.state) return;
    let tools = {};
    try { tools = HubBackup.collect(localStorage); } catch { remindBar.hidden = true; return; }
    const s = deps.state.read(), r = HubBackup.reminder({ tools, hasEditor: hasEditorDb, backupAt: s.backupAt || 0, snoozeUntil: s.backupSnooze || 0 });
    document.querySelectorAll("footer [data-backup]").forEach(b => b.classList.toggle("has-due", r.due));
    if (!r.due || document.getElementById("q").value.trim()) { remindBar.hidden = true; return; }
    const msg = r.days != null
      ? T("Đã {n} ngày chưa sao lưu dữ liệu trên trình duyệt này.", { n: I18n.num(r.days) })
      : T("Bạn đang có dữ liệu cá nhân trong trình duyệt — nên sao lưu 1 bản dự phòng.");
    const nowBtn = button("backup-rem-go", T("⬇ Sao lưu ngay"), open);
    const laterBtn = button("backup-rem-later", T("Nhắc lại sau 7 ngày"), () => {
      deps.state.update(x => { x.backupSnooze = Date.now() + HubBackup.SNOOZE_DAYS * 864e5; });
      renderReminder();
    });
    remindBar.replaceChildren(el("span", "", msg), nowBtn, laterBtn);
    remindBar.hidden = false;
  }

  const close = () => { seq++; repaint = null; clearPasswords(); dlg.close(); };

  function init(d) {
    deps = d;
    document.querySelectorAll("[data-backup]").forEach(b => { b.onclick = open; });
    input.onchange = () => { const f = input.files[0]; input.value = ""; if (f) read(f); };
    dlg.addEventListener("cancel", () => { seq++; repaint = null; clearPasswords(); });
    dlg.addEventListener("close", clearPasswords);
    dlg.addEventListener("click", e => { if (e.target === dlg) close(); });
    I18n.onChange(() => { renderReminder(); if (dlg.open && repaint) repaint(); });
    renderReminder();
    // Inspect One Editor contents only after the page is idle; OneEditorReader never creates or upgrades its DB.
    const checkEditor = () => {
      if (typeof OneEditorReader === "undefined" || typeof indexedDB === "undefined") return;
      OneEditorReader.read().then(ed => { hasEditorDb = HubBackup.hasEditorData(ed); renderReminder(); }).catch(() => {});
    };
    if (window.requestIdleCallback) requestIdleCallback(checkEditor, { timeout: 3000 });
    else setTimeout(checkEditor, 1500);
  }

  return { init, open, take, renderReminder };
})();

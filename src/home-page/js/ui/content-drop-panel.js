// Paste or drop on the page → say what it is → open the right tool with it loaded. Never leaves the page before the user agrees.
const ContentPanel = (() => {
  const MAX_TEXT = 1.5 * 1024 * 1024, MAX_URL = 2e6, SEARCH_MAX = 120;
  const dlg = document.getElementById("give"), body = dlg.querySelector(".give-body"), q = document.getElementById("q"), veil = document.getElementById("veil");
  const S = "\x01";
  const SAMPLES = [
    ["FIX", `8=FIX.4.4${S}9=112${S}35=D${S}49=DEMO_A${S}56=DEMO_X${S}34=7${S}52=20261225-02:15:00${S}11=ORD-0001${S}55=ABC${S}54=1${S}38=1000${S}40=2${S}44=25500${S}60=20261225-02:15:00${S}10=128${S}`],
    ["SWIFT MT", "{1:F01DEMOVNVXXXXX0000000000}{2:I598VSDSVN01XXXXN}{4:\n:20:DEMO0001\n:12:001\n:77E:DEMO\n-}"],
    ["JSON", '{ "order": "A-01", "items": [ { "code": "ABC", "qty": 100 }, ], "note": "extra comma" }'],
    ["Mermaid", "flowchart LR\n  A[Place order] --> B{Enough cash?}\n  B -->|Yes| C[Send to exchange]\n  B -->|No| D[Reject]"],
    ["CSV", "code,name,quantity\nABC,Sample Company A,100\nXYZ,Sample Company B,250\nDEF,Sample Company C,75"],
    ["SQL", "SELECT a.id, a.name, SUM(o.amount) AS total\nFROM account a JOIN orders o ON o.account_id = a.id\nWHERE o.status = 'DONE'\nGROUP BY a.id, a.name ORDER BY total DESC;"],
  ];
  let deps = null, seq = 0, repaint = null;

  const el = (tag, cls, text = "") => Object.assign(document.createElement(tag), { className: cls, textContent: text });
  const card = id => deps.cards.find(c => c.id === id);
  const show = (...nodes) => { body.replaceChildren(...nodes); body.querySelector("h2").id = "give-title"; if (!dlg.open) dlg.showModal(); };
  const close = () => { seq++; repaint = null; if (dlg.open) dlg.close(); };

  // Same-tab link: Enter opens it, Ctrl+click opens a new tab.
  function link(tool, href, cls) {
    const a = el("a", cls, T("Mở bằng {tool}", { tool: T(card(tool).vi) }));
    a.href = href;
    a.onclick = () => deps.seen(tool);
    return a;
  }

  // One Editor takes a handed-over file once, within 2 minutes: the link is renewed while the panel stays open.
  function handleLink(handle, search) {
    const a = link("one-editor", "tools/one-editor.html" + search, "give-main");
    const renew = async () => { const s = await handOver(handle); if (s) a.href = "tools/one-editor.html" + s; };
    const timer = setInterval(() => { if (dlg.open && body.contains(a)) renew(); else clearInterval(timer); }, 60000);
    for (const type of ["click", "auxclick"]) a.addEventListener(type, e => { if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) setTimeout(renew, 1000); });
    return a;
  }

  async function linkTo(t) {
    const url = `tools/${t.tool}.html${t.search}#${await ShareCodec.encode(t.payload)}`;
    // A browser with a lower limit refuses the address instead.
    try { return new URL(url, location.href).href.length > MAX_URL ? null : url; } catch { return null; }
  }

  // → the ways to open: links carry the text; secrets and long texts go as a file handle or stay in the clipboard.
  async function buttons(r, text, handle) {
    const urls = r.secret ? [] : await Promise.all(r.targets.map(linkTo));
    if (urls[0]) return { nodes: r.targets.map((t, i) => urls[i] && link(t.tool, urls[i], i ? "give-other" : "give-main")).filter(Boolean) };
    const why = T(r.secret ? "Nội dung này có thể chứa mật khẩu hoặc khoá nên không đưa vào link." : "Nội dung quá dài để đưa vào link.");
    const search = await handOver(handle);
    if (search) return { nodes: [handleLink(handle, search)], note: why + " " + T("File được chuyển thẳng cho One Editor trên máy này.") };
    const b = el("button", "give-main", T("Chép rồi mở One Editor"));
    b.type = "button";
    b.onclick = async () => {
      try { await navigator.clipboard.writeText(text); } catch { const a = link("one-editor", "tools/one-editor.html", "give-main"); b.replaceWith(a); a.focus(); note(T("Trình duyệt không cho chép. Hãy tự chép nội dung, mở One Editor rồi dán vào.")); return; }
      deps.seen("one-editor"); location.href = "tools/one-editor.html";
    };
    return { nodes: [b], note: why + " " + T("Bấm nút để chép nội dung, rồi bấm Ctrl+V trong One Editor.") };
  }

  async function handOver(handle) {
    try { return await FileHandoff.send(handle); } catch (e) { console.warn("One Editor handoff:", e); return ""; }
  }

  const note = msg => { const p = body.querySelector(".give-note") || body.appendChild(el("p", "give-note")); p.textContent = msg; };
  const head = (label, name) => { const h = el("h2", "", T("Đã nhận ra: {label}", { label: T(label) })); return name ? [h, el("p", "give-name", name)] : [h]; };

  function paint(nodes, notes) {
    const row = el("div", "give-row"), cancel = el("button", "give-other", T("Bỏ qua"));
    cancel.type = "button"; cancel.onclick = close;
    row.append(...nodes, cancel);
    body.querySelector(".give-row, .give-wait")?.remove();
    body.append(row);
    if (notes.filter(Boolean).length) note(notes.filter(Boolean).join(" "));
    row.firstElementChild.focus();
  }

  async function giveText(text, { name = "", handle = null, extra = "" } = {}) {
    if (HubBackup.isBackup(text.slice(0, 200))) return restore(new File([text], name || "backup.json"));
    const n = ++seq, r = ContentRouter.route(text, name);
    repaint = () => giveText(text, { name, handle, extra });
    show(...head(r.label, name), el("pre", "give-preview", ContentRouter.preview(text)), el("p", "give-wait", T("Đang chuẩn bị…")));
    let ways;
    try { ways = await buttons(r, text, handle); }
    catch (e) { console.error(e); ways = { nodes: [link("one-editor", "tools/one-editor.html", "give-main")], note: T("Không tạo được link: {msg}. Hãy mở One Editor rồi dán vào.", { msg: e.message }) }; }
    if (n === seq) paint(ways.nodes, [ways.note, extra]);
  }

  // Our own backup files hold personal data: never offered as a link to a JSON tool.
  const restore = file => { close(); return BackupDialog.take(file); };

  // PDF, image, Office, archive, folder, big or non-UTF-8 file.
  async function giveFile(name, handle, folder, extra) {
    const n = ++seq;
    repaint = () => giveFile(name, handle, folder, extra);
    show(...head(folder ? "folder" : "file", name), el("p", "give-wait", T("Đang chuẩn bị…")));
    const search = await handOver(handle);
    if (n !== seq) return;
    paint([search ? handleLink(handle, search) : link("one-editor", "tools/one-editor.html", "give-main")],
      [T(search ? "One Editor có thể hỏi lại quyền đọc: bấm dòng thông báo ở cuối trang đó." : "Trình duyệt chưa chuyển thẳng được. Mở One Editor rồi thả lại vào đó."), extra]);
  }

  function unreadable(name, e) { show(...head("file", name)); paint([], [T("Không đọc được file: {msg}", { msg: e.message })]); }

  async function takeFile(file, handle, extra = "") {
    const n = ++seq;
    let text = null, backup = false;
    try {
      backup = HubBackup.isBackup(await file.slice(0, 200).text());
      if (!backup && file.size <= MAX_TEXT) text = ContentRouter.decode(await file.arrayBuffer());
    } catch (e) { if (n === seq) unreadable(file.name, e); return; }
    if (n !== seq) return;
    if (backup) return restore(file);
    if (text !== null && text.trim()) return giveText(text, { name: file.name, handle, extra });
    return giveFile(file.name, handle, false, extra);
  }

  async function takeDrop(dt) {
    const items = [...dt.items].filter(i => i.kind === "file"), extra = items.length > 1 ? T("Bạn thả {n} mục, trang này mở mục đầu tiên.", { n: items.length }) : "";
    if (!items.length) { const t = dt.getData("text/plain"); if (t.trim()) await giveText(t); return; }
    // Both must be asked for before the first await: the drop data disappears after it.
    const entry = items[0].webkitGetAsEntry?.(), file = items[0].getAsFile(), asking = items[0].getAsFileSystemHandle?.();
    const handle = await Promise.resolve(asking).catch(() => null);
    if (entry?.isDirectory || handle?.kind === "directory") return giveFile(entry?.name || handle.name, handle, true, extra);
    if (file) return takeFile(file, handle, extra);
  }

  async function pick() {
    if (!window.showOpenFilePicker) { document.getElementById("give-file").click(); return; }
    let handle;
    try { [handle] = await showOpenFilePicker(); } catch (e) { if (e.name !== "AbortError") { console.warn(e); document.getElementById("give-file").click(); } return; }
    let file;
    try { file = await handle.getFile(); } catch (e) { console.warn(e); unreadable(handle.name, e); return; }
    await takeFile(file, handle);
  }

  // Opened by the button: what can be given, a file picker and samples.
  function intro() {
    seq++; repaint = intro;
    const row = el("div", "give-row"), choose = el("button", "give-main", T("Chọn file…")), cancel = el("button", "give-other", T("Bỏ qua")), tries = el("div", "give-row give-samples");
    choose.type = cancel.type = "button"; choose.onclick = pick; cancel.onclick = close;
    row.append(choose, cancel);
    tries.append(el("span", "", T("Thử với mẫu:")), ...SAMPLES.map(([name, text]) => { const b = el("button", "give-other", name); b.type = "button"; b.onclick = () => giveText(text); return b; }));
    show(el("h2", "", T("Dán hoặc thả để mở đúng công cụ")), el("p", "", T("Bấm Ctrl+V, hoặc thả file vào trang này. Trang cho biết đó là gì rồi mở công cụ phù hợp với nội dung đã nạp sẵn.")), row, tries);
    choose.focus();
  }

  function onPaste(e) {
    if (document.querySelector("dialog[open]:not(#give)")) return;
    const files = e.clipboardData?.files || [], file = files[0], text = e.clipboardData?.getData("text/plain") || "";
    const typing = document.activeElement === q;
    if (!text && file) { e.preventDefault(); takeFile(file, null, files.length > 1 ? T("Bạn dán {n} mục, trang này mở mục đầu tiên.", { n: files.length }) : ""); return; }
    if (!text.trim() || (typing && !/[\r\n]/.test(text.trim()) && text.length <= SEARCH_MAX)) return;
    e.preventDefault();
    if (!typing && !dlg.open && !/[\r\n]/.test(text.trim()) && text.length <= SEARCH_MAX && ContentRouter.route(text).plain && !ContentRouter.route(text).secret) { q.value = text.trim(); q.focus(); deps.render(); return; }
    giveText(text);
  }

  function init(d) {
    deps = d;
    const input = document.getElementById("give-file");
    document.getElementById("give-open").onclick = intro;
    input.onchange = () => { const f = input.files[0]; input.value = ""; if (f) takeFile(f, null); };
    dlg.addEventListener("cancel", () => { seq++; repaint = null; });
    dlg.addEventListener("click", e => { if (e.target === dlg) close(); });
    addEventListener("paste", onPaste);
    let own = false, depth = 0;
    const wanted = e => !own && !document.querySelector("dialog[open]:not(#give)") && [...e.dataTransfer.types].some(t => t === "Files" || t === "text/plain");
    const cover = on => { veil.hidden = !on; if (!on) depth = 0; };
    addEventListener("dragstart", () => { own = true; });
    addEventListener("dragend", () => { own = false; });
    addEventListener("dragenter", e => { if (wanted(e)) { depth++; cover(true); } });
    addEventListener("dragleave", () => { if (--depth <= 0) cover(false); });
    addEventListener("dragover", e => { if (wanted(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } else if (e.dataTransfer.types.includes("Files")) e.preventDefault(); });
    addEventListener("drop", e => { cover(false); if (!own || e.dataTransfer.types.includes("Files")) e.preventDefault(); if (wanted(e)) takeDrop(e.dataTransfer); else if (document.getElementById("backup").open && e.dataTransfer.files[0]) BackupDialog.take(e.dataTransfer.files[0]); });
    I18n.onChange(() => { if (dlg.open && repaint) repaint(); });
  }

  return { init, SAMPLES };
})();

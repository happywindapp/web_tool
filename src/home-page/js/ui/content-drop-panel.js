// Paste or drop on the page → say what it is → open the right tool with it loaded. Never leaves the page before the user agrees.
const ContentPanel = (() => {
  const MAX_TEXT = 1.5 * 1024 * 1024, MAX_MULTI_TEXT = 2 * 1024 * 1024, MAX_FILES = 20, MAX_URL = 2e6, SEARCH_MAX = 120;
  const dlg = document.getElementById("give"), body = dlg.querySelector(".give-body"), q = document.getElementById("q"), veil = document.getElementById("veil");
  const S = "\x01";
  const SAMPLES = [
    ["FIX", `8=FIX.4.4${S}9=112${S}35=D${S}49=DEMO_A${S}56=DEMO_X${S}34=7${S}52=20261225-02:15:00${S}11=ORD-0001${S}55=ABC${S}54=1${S}38=1000${S}40=2${S}44=25500${S}60=20261225-02:15:00${S}10=128${S}`],
    ["SWIFT MT", "{1:F01DEMOVNVXXXXX0000000000}{2:I598VSDSVN01XXXXN}{4:\n:20:DEMO0001\n:12:001\n:77E:DEMO\n-}"],
    ["JSON", '{ "order": "A-01", "items": [ { "code": "ABC", "qty": 100 }, ], "note": "extra comma" }'],
    ["Mermaid", "flowchart LR\n  A[Place order] --> B{Enough cash?}\n  B -->|Yes| C[Send to exchange]\n  B -->|No| D[Reject]"],
    ["CSV", "code,name,quantity\nABC,Sample Company A,100\nXYZ,Sample Company B,250\nDEF,Sample Company C,75"],
    ["SQL DDL", "CREATE TABLE accounts (\n  id INT PRIMARY KEY,\n  code VARCHAR(20) NOT NULL\n);\nCREATE TABLE orders (\n  id INT PRIMARY KEY,\n  account_id INT REFERENCES accounts(id),\n  qty INT NOT NULL\n);"],
  ];
  let deps = null, seq = 0, repaint = null;

  const el = (tag, cls, text = "") => Object.assign(document.createElement(tag), { className: cls, textContent: text });
  const card = id => deps.cards.find(c => c.id === id);
  const show = (...nodes) => { body.replaceChildren(...nodes); body.querySelector("h2").id = "give-title"; if (!dlg.open) dlg.showModal(); };
  const close = () => { seq++; repaint = null; if (dlg.open) dlg.close(); };

  // Same-tab link: Enter opens it, Ctrl+click opens a new tab.
  function link(tool, href, cls, action = "Mở bằng {tool}") {
    const a = el("a", cls, T(action, { tool: T(card(tool).vi) }));
    a.href = href;
    a.onclick = () => deps.seen(tool);
    return a;
  }

  // Handed-over files expire after 2 minutes: renew while the dialog stays open.
  function renewLink(tool, base, sendFn, cls, action) {
    const a = link(tool, base, cls, action);
    const renew = async () => { const s = await sendFn(); if (s) a.href = base + s; };
    const timer = setInterval(() => { if (dlg.open && body.contains(a)) renew(); else clearInterval(timer); }, 60000);
    for (const type of ["click", "auxclick"]) a.addEventListener(type, e => { if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) setTimeout(renew, 1000); });
    return { a, renew };
  }

  async function linkTo(t) {
    const url = `tools/${t.tool}.html${t.search}#${await ShareCodec.encode(t.payload)}`;
    // A browser with a lower limit refuses the address instead.
    try { return new URL(url, location.href).href.length > MAX_URL ? null : url; } catch { return null; }
  }

  // → the ways to open: links carry text; secrets and long texts go as file handles or stay in the clipboard.
  async function buttons(r, text, handles) {
    const urls = r.secret ? [] : await Promise.all(r.targets.map(linkTo));
    if (urls[0]) return { nodes: r.targets.map((t, i) => urls[i] && link(t.tool, urls[i], i ? "give-other" : "give-main", t.action)).filter(Boolean) };
    const why = T(r.secret ? "Nội dung này có thể chứa mật khẩu hoặc khoá nên không đưa vào link." : "Nội dung quá dài để đưa vào link.");
    const list = Array.isArray(handles) ? handles.filter(Boolean) : handles ? [handles] : [];
    const search = list.length ? await handOverMany(list) : "";
    if (search) {
      const { a } = renewLink("one-editor", "tools/one-editor.html", () => handOverMany(list), "give-main");
      a.href = "tools/one-editor.html" + search;
      return { nodes: [a], note: why + " " + T("File được chuyển thẳng cho One Editor trên máy này.") };
    }
    if (typeof text !== "string") {
      return { nodes: [link("one-editor", "tools/one-editor.html", "give-main")], note: why + " " + T("Trình duyệt chưa chuyển thẳng được. Mở One Editor rồi thả lại vào đó.") };
    }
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
  async function handOverMany(handles) {
    try { return await FileHandoff.sendMany(handles); } catch (e) { console.warn("One Editor handoff:", e); return ""; }
  }
  async function handOverDw(handle) {
    try { return await FileHandoff.sendToDw(handle); } catch (e) { console.warn("Data Workbench handoff:", e); return ""; }
  }

  const note = msg => { const p = body.querySelector(".give-note") || body.appendChild(el("p", "give-note")); p.textContent = msg; };
  const head = (label, name) => { const h = el("h2", "", T("Đã nhận ra: {label}", { label })); return name ? [h, el("p", "give-name", name)] : [h]; };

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
    show(...head(T(r.label), name), el("pre", "give-preview", ContentRouter.preview(text)), el("p", "give-wait", T("Đang chuẩn bị…")));
    let ways;
    try { ways = await buttons(r, text, handle); }
    catch (e) { console.error(e); ways = { nodes: [link("one-editor", "tools/one-editor.html", "give-main")], note: T("Không tạo được link: {msg}. Hãy mở One Editor rồi dán vào.", { msg: e.message }) }; }
    if (n === seq) paint(ways.nodes, [ways.note, r.hint && T(r.hint), extra]);
  }

  async function giveManyText(items, handles, extra = "") {
    const n = ++seq, r = ContentRouter.routeMany(items);
    repaint = () => giveManyText(items, handles, extra);
    const label = T(r.label, { n: I18n.num(items.length) });
    const names = items.map(x => x.name).filter(Boolean).join(" · ");
    const prev = items.slice(0, 2).map(x => (x.name ? `[${x.name}]\n` : "") + ContentRouter.preview(x.text, 2)).join("\n\n");
    show(...head(label, names), el("pre", "give-preview", prev), el("p", "give-wait", T("Đang chuẩn bị…")));
    let ways;
    try { ways = await buttons(r, null, handles); }
    catch (e) { console.error(e); ways = { nodes: [link("one-editor", "tools/one-editor.html", "give-main")], note: T("Không tạo được link: {msg}. Hãy mở One Editor rồi dán vào.", { msg: e.message }) }; }
    if (n === seq) paint(ways.nodes, [ways.note, extra]);
  }

  // Our own backup files hold personal data: never offered as a link to a JSON tool.
  const restore = file => { close(); return BackupDialog.take(file); };

  // PDF, Excel, Word, image, SQLite, archive, folder, big or non-UTF-8 file.
  async function giveFile(name, handle, folder, extra) {
    const n = ++seq, info = folder ? { label: "folder", kind: "folder" } : ContentRouter.routeFile(name);
    repaint = () => giveFile(name, handle, folder, extra);
    show(...head(T(info.label), name), el("p", "give-wait", T("Đang chuẩn bị…")));
    if (info.unsupported) { paint([], [T(info.hint), extra]); return; }
    const [oeSearch, dwSearch] = await Promise.all([handOver(handle), info.dwXlsx ? handOverDw(handle) : ""]);
    if (n !== seq) return;
    const nodes = [], notes = [];
    if (info.dwXlsx) {
      if (dwSearch) {
        const { a } = renewLink("data-workbench", "tools/data-workbench.html?tab=csv", () => handOverDw(handle), "give-main");
        a.href = "tools/data-workbench.html?tab=csv" + dwSearch;
        nodes.push(a);
      } else {
        nodes.push(link("data-workbench", "tools/data-workbench.html?tab=csv", "give-main"));
        notes.push(T("Trình duyệt chưa chuyển thẳng được cho Data Workbench — mở trang rồi thả lại file Excel vào tab Bảng CSV."));
      }
    }
    const oeCls = nodes.length ? "give-other" : "give-main";
    if (oeSearch) {
      const { a } = renewLink("one-editor", "tools/one-editor.html", () => handOver(handle), oeCls);
      a.href = "tools/one-editor.html" + oeSearch;
      nodes.push(a);
    } else {
      nodes.push(link("one-editor", "tools/one-editor.html", oeCls));
    }
    if (info.hint) notes.push(T(info.hint));
    if (info.dwXlsx && !oeSearch && dwSearch) notes.push(T("One Editor chưa chạy lần nào trên trình duyệt này — nếu chọn One Editor, hãy thả lại file vào đó."));
    if (oeSearch || dwSearch) notes.push(T("Công cụ có thể hỏi lại quyền đọc: bấm dòng thông báo trên trang đó."));
    else if (!info.dwXlsx) notes.push(T("Trình duyệt chưa chuyển thẳng được. Mở One Editor rồi thả lại vào đó."));
    paint(nodes, [...notes, extra]);
  }

  async function giveManyFiles(entries, extra = "") {
    const n = ++seq, names = entries.map(x => x.name), info = ContentRouter.routeManyFiles(names);
    repaint = () => giveManyFiles(entries, extra);
    const label = T(info.label, { n: I18n.num(entries.length) });
    const listName = names.slice(0, 5).join(" · ") + (names.length > 5 ? ` (+${names.length - 5})` : "");
    show(...head(label, listName), el("p", "give-wait", T("Đang chuẩn bị…")));
    const handles = entries.map(x => x.handle).filter(Boolean);
    const search = handles.length ? await handOverMany(handles) : "";
    if (n !== seq) return;
    const node = search
      ? (() => { const { a } = renewLink("one-editor", "tools/one-editor.html", () => handOverMany(handles), "give-main", "Mở nhiều tab bằng {tool}"); a.href = "tools/one-editor.html" + search; return a; })()
      : link("one-editor", "tools/one-editor.html", "give-main");
    paint([node], [T(info.hint), T(search ? "Công cụ có thể hỏi lại quyền đọc: bấm dòng thông báo trên trang đó." : "Trình duyệt chưa chuyển thẳng được. Mở One Editor rồi thả lại vào đó."), extra]);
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

  async function takeEntries(entries, extra = "") {
    if (!entries.length) return;
    if (entries.length === 1) {
      const x = entries[0];
      return x.dir ? giveFile(x.name, x.handle, true, extra) : takeFile(x.file, x.handle, extra);
    }
    const n = ++seq;
    const allFiles = entries.every(x => !x.dir && x.file && x.file.size <= MAX_TEXT);
    const total = allFiles ? entries.reduce((s, x) => s + x.file.size, 0) : Infinity;
    if (allFiles && total <= MAX_MULTI_TEXT) {
      try {
        const decoded = [];
        let ok = true;
        for (const x of entries) {
          const headText = await x.file.slice(0, 200).text();
          if (HubBackup.isBackup(headText)) { ok = false; break; }
          const text = ContentRouter.decode(await x.file.arrayBuffer());
          if (text === null || !text.trim()) { ok = false; break; }
          decoded.push({ name: x.name, text });
        }
        if (n !== seq) return;
        if (ok) return giveManyText(decoded, entries.map(x => x.handle), extra);
      } catch (e) { if (n !== seq) return; unreadable(entries[0].name, e); return; }
    }
    if (n !== seq) return;
    return giveManyFiles(entries, extra);
  }

  async function takeDrop(dt) {
    const rawItems = [...dt.items].filter(i => i.kind === "file");
    if (!rawItems.length) { const t = dt.getData("text/plain"); if (t.trim()) await giveText(t); return; }
    const cut = rawItems.length > MAX_FILES;
    const extra = cut ? T("Bạn thả {n} mục, trang này chỉ nhận {max} mục đầu.", { n: rawItems.length, max: MAX_FILES }) : "";
    // Capture entry, file, and handle promise synchronously before any await (drop data disappears afterwards).
    const sync = rawItems.slice(0, MAX_FILES).map(item => ({
      entry: item.webkitGetAsEntry?.(),
      file: item.getAsFile(),
      asking: item.getAsFileSystemHandle?.(),
    }));
    const handles = await Promise.all(sync.map(x => Promise.resolve(x.asking).catch(() => null)));
    const entries = sync.map((x, i) => {
      const h = handles[i], dir = Boolean(x.entry?.isDirectory || h?.kind === "directory");
      return { name: x.entry?.name || h?.name || x.file?.name || "", file: x.file, handle: h, dir };
    }).filter(x => x.dir || x.file);
    await takeEntries(entries, extra);
  }

  async function pick() {
    if (!window.showOpenFilePicker) { document.getElementById("give-file").click(); return; }
    let handles;
    try { handles = await showOpenFilePicker({ multiple: true }); }
    catch (e) { if (e.name !== "AbortError") { console.warn(e); document.getElementById("give-file").click(); } return; }
    const slice = handles.slice(0, MAX_FILES);
    const extra = handles.length > MAX_FILES ? T("Bạn chọn {n} mục, trang này chỉ nhận {max} mục đầu.", { n: handles.length, max: MAX_FILES }) : "";
    const entries = [];
    for (const h of slice) {
      try { entries.push({ name: h.name, file: await h.getFile(), handle: h, dir: false }); }
      catch (e) { console.warn(e); unreadable(h.name, e); return; }
    }
    await takeEntries(entries, extra);
  }

  // Opened by the button: what can be given, a file picker and samples.
  function intro() {
    seq++; repaint = intro;
    const row = el("div", "give-row"), choose = el("button", "give-main", T("Chọn file…")), cancel = el("button", "give-other", T("Bỏ qua")), tries = el("div", "give-row give-samples");
    choose.type = cancel.type = "button"; choose.onclick = pick; cancel.onclick = close;
    row.append(choose, cancel);
    tries.append(el("span", "", T("Thử với mẫu:")), ...SAMPLES.map(([name, text]) => { const b = el("button", "give-other", name); b.type = "button"; b.onclick = () => giveText(text); return b; }));
    show(el("h2", "", T("Dán hoặc thả để mở đúng công cụ")), el("p", "", T("Bấm Ctrl+V, hoặc thả một hay nhiều file vào trang này. Trang cho biết đó là gì rồi mở công cụ phù hợp với nội dung đã nạp sẵn.")), row, tries);
    choose.focus();
  }

  function onPaste(e) {
    if (document.querySelector("dialog[open]:not(#give)")) return;
    const files = [...(e.clipboardData?.files || [])], text = e.clipboardData?.getData("text/plain") || "";
    const typing = document.activeElement === q;
    if (!text && files.length) {
      e.preventDefault();
      const slice = files.slice(0, MAX_FILES);
      const extra = files.length > MAX_FILES ? T("Bạn dán {n} mục, trang này chỉ nhận {max} mục đầu.", { n: files.length, max: MAX_FILES }) : "";
      takeEntries(slice.map(f => ({ name: f.name, file: f, handle: null, dir: false })), extra);
      return;
    }
    if (!text.trim() || (typing && !/[\r\n]/.test(text.trim()) && text.length <= SEARCH_MAX)) return;
    e.preventDefault();
    if (!typing && !dlg.open && !/[\r\n]/.test(text.trim()) && text.length <= SEARCH_MAX && ContentRouter.route(text).plain && !ContentRouter.route(text).secret) { q.value = text.trim(); q.focus(); deps.render(); return; }
    giveText(text);
  }

  function init(d) {
    deps = d;
    const input = document.getElementById("give-file");
    document.getElementById("give-open").onclick = intro;
    input.onchange = () => {
      const files = [...input.files];
      input.value = "";
      if (!files.length) return;
      const slice = files.slice(0, MAX_FILES);
      const extra = files.length > MAX_FILES ? T("Bạn chọn {n} mục, trang này chỉ nhận {max} mục đầu.", { n: files.length, max: MAX_FILES }) : "";
      takeEntries(slice.map(f => ({ name: f.name, file: f, handle: null, dir: false })), extra);
    };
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

// A place read from a log ({ path, line, col, fn }) → that line in the Explorer folder or an open tab: the file sharing the longest end of the path wins, equals are offered as a list.
const SourceJump = (() => {
  const FRESH = 5000;
  let cache = { root: null, at: 0, names: new Map(), note: "" }, turn = 0;

  // Files of the folder by lower-case name, kept in memory for a few seconds.
  async function names(root) {
    if (cache.root === root && Date.now() - cache.at < FRESH) return cache;
    const st = ScanWalk.stats(), map = new Map();
    for await (const n of ScanWalk.walk(root, { st })) if (!n.dir) { const k = n.name.toLowerCase(); if (map.has(k)) map.get(k).push(n); else map.set(k, [n]); }
    return cache = { root, at: Date.now(), names: map, note: ScanWalk.tail(st) };
  }

  async function sameFile(doc, node, file) {
    if (node.handle && doc.handle) return doc.handle.isSameEntry(node.handle).catch(() => false);
    return !node.handle && !!doc.file && (doc.file === file || (doc.file.name === file.name && doc.file.size === file.size && doc.file.lastModified === file.lastModified));
  }
  async function candidates(name) {
    const root = Explorer.root(), low = name.toLowerCase(), r = root && !root.remote ? await names(root) : null;
    const tabs = Docs.list().filter(d => d.name.toLowerCase() === low && !d.big && !d.hex && !d.cloneOf && d.kind !== "output" && !PreviewPane.isPane(d)), out = [], used = new Set();
    for (const node of r?.names.get(low) || []) {
      let doc = null;
      if (tabs.length) try { const { file } = await node.read(); for (const d of tabs) if (await sameFile(d, node, file)) { doc = d; used.add(d); break; } } catch { /* opening it reports the error */ }
      out.push({ name: node.name, path: node.path, node, doc });
    }
    for (const d of tabs) if (!used.has(d)) out.push({ name: d.name, path: d.name, doc: d, tab: true });
    return { list: out, note: r?.note || "" };
  }

  // How well the opened file fits the path in the log: { text, warn }.
  function fit(c, s) {
    const n = SourceLoc.tail(s.path, c.path), log = s.path.split("/").filter(Boolean).length - n, own = c.path.split("/").filter(Boolean).length - n - (c.tab ? 0 : 1);
    if (log > 0 && n === 1) return { warn: true, text: " " + T("Chỉ khớp tên file, đường dẫn trong log là {path}.", { path: s.path }) };
    return log > 0 && own > 0 ? { warn: n < 3, text: " " + T("Chỉ khớp {n} cấp cuối, đường dẫn trong log là {path}.", { n, path: s.path }) } : { warn: false, text: "" };
  }

  async function open(c, s, more = "") {
    await GoToDef.jump({ rec: { doc: c.doc, node: c.node, name: c.name }, line: s.line, col: Math.max(0, s.col - 1), name: "" });
    const doc = Views.activeDoc();
    if (!doc || doc.name !== c.name || PreviewPane.isPane(doc)) return;
    const text = Views.activeView().state.doc, where = c.path + ":" + s.line, f = fit(c, s), rest = f.text + more;
    if (s.line > text.lines) { StatusBar.msg(T("“{name}” chỉ có {n} dòng, log ghi dòng {line}. Code trong folder có thể khác bản đã chạy.", { name: c.name, n: I18n.num(text.lines), line: I18n.num(s.line) }) + rest, "warn"); return; }
    const src = text.toString(), lang = Docs.effectiveLang(doc);
    if (!SourceLoc.holds(src, s.fn, s.line, SymbolExtract.supports(lang) ? SymbolExtract.extract(src, lang) : [])) { StatusBar.msg(T("Đã mở {where}, nhưng dòng này không nằm trong hàm “{fn}”. Code trong folder có thể khác bản đã chạy.", { where, fn: s.fn }) + rest, "warn"); return; }
    StatusBar.msg(T("Đã mở {where}.", { where }) + rest + " " + T("Alt+Shift+F12 để quay lại."), f.warn || more ? "warn" : "good");
  }

  async function run(s) {
    const here = () => [Explorer.root(), Views.activeDoc(), Views.activeDoc() && Views.activeView()?.state.selection.main.head];
    const my = ++turn, name = s.path.split("/").pop(), start = here();
    StatusBar.msg(T("Đang tìm “{name}” trong folder…", { name }));
    const { list, note } = await candidates(name);
    if (my !== turn) return;
    if (here().some((x, i) => x !== start[i])) { StatusBar.msg(T("Con trỏ đã đổi chỗ trong lúc quét — bấm lại để tìm.")); return; }
    const b = SourceLoc.best(s.path, list), root = Explorer.root(), skipped = s.path.split("/").find(p => FindCore.skipDir(p, false)), more = note ? " ⚠ " + note : "";
    if (!b.files.length) {
      if (!root || root.remote) StatusBar.msg(T("Chưa mở folder code trên máy — bấm vào đây để mở folder chứa “{name}”.", { name }), "warn", () => Commands.run("openFolder"), T("Mở folder…"));
      else StatusBar.msg(T("Không thấy “{name}” trong folder “{root}”. Mở đúng folder code, hoặc bấm ↻ ở Explorer nếu file mới thêm.", { name, root: root.name }) + (skipped ? " " + T("Folder {dir} không được quét.", { dir: skipped }) : "") + more, "warn");
      return;
    }
    if (b.files.length === 1) { await open(b.files[0], s, more); return; }
    const ask = T("{n} file cùng khớp {path} — chọn 1", { n: b.files.length, path: s.path + ":" + s.line });
    QuickPick.pick(b.files.slice(0, 200).map(c => ({ label: (c.tab ? "📝 " : "📄 ") + c.name, detail: c.tab ? T("tab đang mở") : c.path, run: () => open(c, s, more) })), ask);
    StatusBar.msg(ask + more, more ? "warn" : "");
  }

  return { run, candidates };
})();

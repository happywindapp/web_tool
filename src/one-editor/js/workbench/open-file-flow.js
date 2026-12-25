// Opening local files as tabs: reuse a tab already showing the same handle, pictures → image tab, > 50 MB → chunked read-only viewer, ask before showing a binary file (read-only).
const FileOpen = (() => {
  const MAX_BYTES = 50 * 1024 * 1024;
  // Data files with a viewer (extras): by extension, checked against the magic bytes when the head is given; "old" = .xls / .ods (not supported).
  const SQLITE = "SQLite format 3\0", BIN_HEX = 65536;
  function binKind(name, head) {
    const ext = /\.([^.]+)$/.exec(name || "")?.[1].toLowerCase() || "", zip = !head || (head[0] === 0x50 && head[1] === 0x4b);
    if (["sqlite", "sqlite3", "db"].includes(ext)) return !head || String.fromCharCode(...head.subarray(0, 16)) === SQLITE ? "sqlite" : "";
    if (ext === "xlsx" || ext === "xlsm") return zip ? "xlsx" : "";
    if (ext === "docx") return zip ? "docx" : "";
    if (ext === "msg") return "msg";
    // A ".xls" that is really HTML / TSV (report exports) still opens as text.
    return (ext === "xls" && (!head || (head[0] === 0xd0 && head[1] === 0xcf))) || (ext === "ods" && zip) ? "old" : "";
  }

  async function sameOpen(handle) {
    for (const d of Docs.list()) if (d.kind === "file" && d.handle && await d.handle.isSameEntry(handle).catch(() => false)) return d;
    return null;
  }

  // show = false: added to view gi without switching to it (replace in files). The file read is the baseline DiskSync compares with.
  async function open(file, handle, gi, show = true) {
    const doc = await read(file, handle, gi, show);
    if (doc && handle && !doc.disk) { doc.disk = DiskSync.stamp(file); if (doc.kind === "file" && !doc.hex && !doc.big && !doc.dirty && !doc.stale) DiskBase.set(doc, Docs.text(doc)); else if (doc.dirty) doc.diskGuess = true; }
    return doc;
  }

  async function read(file, handle, gi, show) {
    const dup = handle && await sameOpen(handle);
    if (handle && show) RecentFiles.add(handle);
    if (dup) { if (show) Views.open(dup, Views.where(dup.id) >= 0 ? Views.where(dup.id) : gi); else Views.add(dup, gi); return dup; }
    // Binary (NUL in the first 8 KB): read-only hex of the first 1 MB, so the 50 MB text limit does not apply.
    const head = new Uint8Array(await file.slice(0, 8192).arrayBuffer()), bin = binKind(file.name, head);
    if (ImageKit.mimeOf(file.name, head)) return ImageTab.open(file, { handle, gi, show });
    if (PdfTab.isPdf(file.name, head)) return PdfTab.open(file, { handle, gi, show });
    if (bin === "old") throw new Error(T(".xls / .ods chưa hỗ trợ — mở bằng Excel / LibreOffice rồi lưu lại thành .xlsx."));
    if (bin === "msg") throw new Error(T(".msg (Outlook) chưa hỗ trợ — trong Outlook chọn Save As ▸ .eml (hoặc kéo thư ra Thunderbird) rồi mở file .eml."));
    if (GzipText.is(file.name, head)) {
      const text = await GzipText.inflate(file);
      if (text) return text.size > MAX_BYTES ? BigFile.open(text, gi, handle, true) : GzipText.open(text, gi, show);
    }
    if (bin || head.includes(0) && !Encoding.detect(head).enc.startsWith("utf-16")) {
      if (!bin && !confirm(T("“{name}” là file nhị phân. Mở dạng hex (chỉ đọc)?", { name: file.name }))) return null;
      const doc = Docs.create({ kind: "file", name: file.name, text: await HexDump.ofFile(file, bin ? BIN_HEX : undefined), handle, readOnly: true, hex: true, lang: LangDetect.PLAIN });
      doc.file = file;
      Views.open(doc, gi);
      // .db / .xlsx / .docx: the hex tab is the source, ▶ shows tables / SQL / the document in the other view.
      if (bin) OutputLink.run(doc, RunOp.of(doc));
      return doc;
    }
    if (file.size > MAX_BYTES) return BigFile.open(file, gi, handle);
    const r = await LocalFs.readText(file);
    const doc = Docs.create({ kind: "file", name: file.name, text: r.text, handle, eol: r.eol, eolMixed: r.eolMixed, eolList: r.eolList, bom: r.bom, enc: r.enc, readOnly: r.readOnly });
    doc.file = file;
    if (r.guessed || r.readOnly) doc.encNote = r;
    if (show) Views.open(doc, gi); else Views.add(doc, gi);
    return doc;
  }

  // items: [{ file, handle|null, remote? }] — remote: a Drive / OneDrive file (one tab per remote file, like a handle).
  async function openMany(items, gi = Views.focused) {
    let n = 0, noted = null;
    for (const { file, handle, remote } of items) {
      const dup = remote?.url && Docs.list().find(d => d.remote?.url === remote.url);
      if (dup) { Views.open(dup, Views.where(dup.id) >= 0 ? Views.where(dup.id) : gi); n++; continue; }
      try { const d = await open(file, handle, gi); if (d) { n++; if (remote) Docs.update(d, { remote }); if (d.encNote) noted = d; } }
      catch (e) { StatusBar.msg(T("Không mở được “{name}”: {msg}", { name: file.name, msg: e.message }), "bad"); }
    }
    if (!n) return;
    PhoneLayout.show(gi + 1);
    const hint = items.some(i => i.handle) && LocalFs.canDir ? " " + T("Bấm “Mở folder…” để mở folder chứa file.") : "";
    StatusBar.msg(T("Đã mở {n} file ở View {v}.", { n, v: gi + 1 }) + hint, "good");
    if (noted) EncodingActions.announce(noted, noted.encNote);
  }

  // Clean file tabs come back from hot exit with only their handle: read the file again (asking on a click when the browser needs permission).
  async function reload(doc, ask = false) {
    if (!doc.stale || !doc.handle || doc.reloading) return;
    const retry = () => reload(doc, true), tip = T("Bấm để đọc lại file");
    doc.reloading = true;
    try {
      const opts = { mode: "read" };
      let perm = doc.handle.queryPermission ? await doc.handle.queryPermission(opts) : "granted";
      if (perm !== "granted" && ask && doc.handle.requestPermission) perm = await doc.handle.requestPermission(opts);
      if (perm !== "granted") { StatusBar.msg(T("Bấm vào đây để đọc lại “{name}” từ đĩa (trình duyệt cần bạn cho phép).", { name: doc.name }), "warn", retry, tip); return; }
      const file = await doc.handle.getFile();
      if (doc.bigStart != null) { await BigFile.attach(doc, file); return; }
      const r = doc.hex ? { text: await HexDump.ofFile(file, binKind(doc.name) ? BIN_HEX : undefined), eol: "\n", bom: false, binary: true } : await LocalFs.readText(file, doc.enc && doc.enc !== "utf-8" ? doc.enc : undefined);
      if (!Docs.get(doc.id)) return;
      Object.assign(doc, { stale: false, disk: DiskSync.stamp(file), diskChanged: false, text: r.text, state: null, eol: r.eol, eolMixed: r.eolMixed, eolList: r.eolList, bom: r.bom, enc: r.enc, readOnly: r.binary || r.readOnly, detected: LangDetect.detect(doc.name, r.text) });
      DiskBase.set(doc, r.binary ? null : r.text);
      const gi = Views.where(doc.id);
      if (gi >= 0 && Views.groups[gi].active === doc.id) Views.activate(gi, doc.id, false);
      Docs.update(doc, {});
      StatusBar.msg(T("Đã đọc lại “{name}” từ đĩa.", { name: doc.name }), "good");
    } catch (e) {
      StatusBar.msg(T("Không đọc lại được “{name}”: {msg} — bấm để thử lại.", { name: doc.name, msg: e.message }), "bad", retry, tip);
    } finally { doc.reloading = false; }
  }

  return { open, openMany, reload, binKind };
})();

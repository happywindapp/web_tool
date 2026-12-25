// Files over 50 MB: a read-only tab showing one ~4 MB part at a time (Blob.slice, cut at a line break) with the line numbers of the whole file; next / previous part, go to MB or line, search = the whole-file filter (BigLogOp).
const BigFile = (() => {
  const CHUNK = 4 * 1024 * 1024, C = BigLogChunk;
  const mb = n => (n / 1048576).toFixed(1);

  // Bytes [start, start+CHUNK) cut after the last line break (whole lines, no split character) → { text, end }.
  async function read(file, start, enc = "utf-8") {
    const bytes = await C.read(file, start, Math.min(file.size, start + CHUNK));
    const cut = start + bytes.length < file.size ? C.lastBreak(bytes, enc) || bytes.length & ~1 : bytes.length;
    return { text: C.decode(bytes.subarray(0, cut), enc), end: start + cut };
  }
  // Whole lines only: a character cut in half would look like another encoding.
  async function encodingOf(file) { const b = await C.read(file, 0, 65536); return Encoding.detect(b.subarray(0, b.length < file.size ? b.lastIndexOf(10) + 1 || b.length : b.length)).enc; }

  // What an operation on this tab really reads; "" for a tab holding its whole file.
  const scope = doc => doc?.big ? T("chỉ xét đoạn {a}–{b} / {total} MB", { a: mb(doc.big.start), b: mb(doc.big.end), total: mb(doc.big.file.size) }) : doc?.bigStart != null ? T("chỉ xét một đoạn của file lớn") : "";
  const title = big => T("{name} [{a}–{b} / {total} MB, chỉ đọc]", { name: big.file.name, a: mb(big.start), b: mb(big.end), total: mb(big.file.size) });
  // line: number of the first line shown (0 = not known yet); lines: known line numbers by start byte; marks: sparse index [byte, line, …] of a whole scan.
  const stateOf = (file, start, end, enc, gz) => ({ file, start, end, enc, gz: !!gz, starts: [start], line: start ? 0 : 1, lines: new Map([[0, 1]]), marks: null });

  // handle (when the browser gave one) lets the tab come back after F5 at the same part; gz: file is the unpacked text of that handle.
  async function open(file, gi, handle = null, gz = false) {
    const enc = await encodingOf(file), r = await read(file, 0, enc);
    const doc = Docs.create({ kind: "temp", name: file.name, text: r.text, readOnly: true, handle, enc, lang: LangDetect.byName(file.name) || LangDetect.PLAIN });
    doc.big = stateOf(file, 0, r.end, enc, gz);
    doc.name = title(doc.big);
    Views.open(doc, gi);
    StatusBar.msg(T("“{name}” lớn hơn 50 MB — xem chỉ đọc theo đoạn ~4 MB. ▶ Lọc dòng và ▶ Cắt log chạy trên cả file.", { name: file.name }), "warn");
    return doc;
  }

  // After F5: FileOpen.reload hands over the file again; the tab shows the part it was on.
  async function attach(doc, file) {
    const gz = GzipText.is(file.name, await C.read(file, 0, 2));
    if (gz) file = await GzipText.inflate(file);
    const start = doc.bigStart > 0 && doc.bigStart < file.size ? doc.bigStart : 0, r = await read(file, start, doc.enc);
    Object.assign(doc, { stale: false, text: r.text, state: null, readOnly: true, big: stateOf(file, start, r.end, doc.enc, gz) });
    redraw(doc);
    if (start) ensureLine(doc).catch(warn);
  }
  function redraw(doc) {
    const gi = Views.where(doc.id);
    if (gi >= 0 && Views.groups[gi].active === doc.id) { Views.groups[gi].active = null; Views.activate(gi, doc.id, false); }
    Docs.rename(doc, title(doc.big));
  }

  // The file on disk may have been written to since it was opened: reads of the old copy fail, so take the new one.
  async function fresh(doc) {
    const b = doc.big, f = doc.handle && !b.gz ? await doc.handle.getFile().catch(() => null) : null;
    if (!f || f.size === b.file.size && f.lastModified === b.file.lastModified) return b.file;
    // Only longer: line numbers and the index stay right. Otherwise (rotated) start over.
    const other = f.size < b.file.size || !await read(f, b.start, b.enc).then(r => r.text.startsWith(Docs.text(doc)), () => true);
    b.file = f; b.grown = true;
    if (other) { b.marks = null; b.starts = [0]; b.lines = new Map([[0, 1]]); await show(doc, 0); }
    return f;
  }

  const warn = e => StatusBar.msg(e.message, "warn");
  const marksOf = async doc => doc.big.marks ??= await PowerTools.load().then(() => BigLogOp.index(doc));
  async function ensureLine(doc) {
    const b = doc.big, start = b.start;
    if (!b.line) {
      const m = await marksOf(doc);
      let k = 0;
      while (k + 2 < m.length && m[k + 2] <= start) k += 2;
      const line = m[k + 1] + C.breaks(C.decode(await C.read(b.file, m[k], start), b.enc));
      b.lines.set(start, line);
      if (doc.big !== b || b.start !== start) return ensureLine(doc);
      b.line = line;
      Views.applyEffect(doc, CmSetup.numsEffect(line));
      StatusBar.refresh();
    }
    return b.line;
  }
  // Lines above the shown part.
  const base = async doc => await ensureLine(doc) - 1;
  const lineLabel = (doc, n) => !doc.big ? I18n.num(n) : doc.big.line ? I18n.num(n + doc.big.line - 1) : "…";

  // Part before b.start: from history, else ~CHUNK bytes back, aligned after a line break.
  async function prevStart(b) {
    const k = b.starts.indexOf(b.start);
    if (k > 0) return b.starts[k - 1];
    if (!b.start) return -1;
    const at = C.even(Math.max(0, b.start - CHUNK)), bytes = await C.read(b.file, at, b.start), nl = at ? C.firstBreak(bytes, b.enc) : 0;
    if (b.line) b.lines.set(at + nl, b.line - C.breaks(C.decode(bytes.subarray(nl), b.enc)));
    b.starts.unshift(at + nl);
    return at + nl;
  }

  const active = () => { const d = Views.activeDoc(); if (d && d.big) return d; StatusBar.msg(T("Tab đang mở không phải file lớn."), "warn"); return null; };

  async function show(doc, start) {
    const b = doc.big;
    if (b.line && !b.lines.has(b.end)) b.lines.set(b.end, b.line + C.breaks(Docs.text(doc)));
    const r = await read(b.file, start, b.enc);
    b.start = start; b.end = r.end; b.line = b.lines.get(start) || 0;
    if (!b.starts.includes(start)) { b.starts.push(start); b.starts.sort((x, y) => x - y); }
    Views.replaceText(doc, r.text);
    Views.applyEffect(doc, CmSetup.numsEffect(b.line));
    Docs.rename(doc, title(b));
    if (!b.line) ensureLine(doc).catch(warn);
  }

  // Line n of the whole file: shown in the part that has it, with some lines above.
  async function revealLine(doc, n) {
    try {
      await fresh(doc);
      const b = doc.big, has = () => b.line && n >= b.line && n < b.line + C.breaks(Docs.text(doc)) + (b.end >= b.file.size ? 1 : 0);
      if (!has()) {
        const m = await marksOf(doc);
        let k = 0;
        while (k + 2 < m.length && m[k + 3] <= n - 200) k += 2;
        for (; k < m.length; k += 2) { b.lines.set(m[k], m[k + 1]); await show(doc, m[k]); if (has() || b.end >= b.file.size) break; }
        // The index is from before the file grew.
        if (!has() && b.end < b.file.size && b.grown) { b.grown = false; b.marks = null; return revealLine(doc, n); }
      }
      Views.revealLine(doc, n - b.line + 1);
      const top = b.line + C.breaks(Docs.text(doc));
      if (n > top) StatusBar.msg(T("File chỉ có {n} dòng.", { n: I18n.num(top) }), "warn");
    } catch (e) { StatusBar.msg(e.message, "bad"); }
  }

  async function move(dir) {
    const doc = active();
    if (!doc) return;
    try {
      await fresh(doc);
      const b = doc.big, prev = dir < 0 ? await prevStart(b) : -1;
      if (dir > 0 && b.end < b.file.size) await show(doc, b.end);
      else if (prev >= 0) await show(doc, prev);
      else StatusBar.msg(T(dir > 0 ? "Đã ở đoạn cuối." : "Đã ở đoạn đầu."));
    } catch (e) { StatusBar.msg(T("Không đọc được “{name}”: {msg}", { name: doc.big.file.name, msg: e.message }), "bad"); }
  }

  const said = fn => async (...a) => { try { await fn(...a); } catch (e) { StatusBar.msg(T("Không đọc được “{name}”: {msg}", { name: a[0]?.big?.file.name || Views.activeDoc()?.big?.file.name || "", msg: e.message }), "bad"); } };

  // The filter pane of this file, ready to type in; nothing is scanned before Enter.
  async function search() {
    const doc = active();
    if (!doc) return;
    await DataOps.load();
    const found = () => Docs.list().find(d => d.kind === "output" && d.link?.src === doc.id && d.link.op === "filter");
    if (found()) Views.open(found(), Math.max(0, Views.where(found().id)));
    else if (BigLogOp.busy) { StatusBar.msg(T("Đang quét file — chờ xong hoặc bấm ■ Dừng rồi tìm lại."), "warn"); return; }
    else { LineFilter.state(doc.id).ask = true; await OutputLink.run(doc, "filter"); }
    const out = found();
    if (out) { PhoneLayout.show(Views.where(out.id) + 1); PreviewPane.viewOf(out.id)?.focus?.(); }
  }

  async function goTo() {
    const doc = active();
    if (!doc) return;
    const v = parseFloat(prompt(T("Tới vị trí (MB, 0–{max}):", { max: mb(doc.big.file.size) }), "0"));
    if (!(v >= 0)) return;
    const file = await fresh(doc), { enc } = doc.big, target = C.even(Math.min(Math.floor(v * 1048576), file.size - 1));
    await show(doc, target + (target ? C.firstBreak(await C.read(file, target, target + 65536), enc) : 0));
  }

  async function setEncoding(doc, enc) {
    await fresh(doc);
    const b = doc.big, r = await read(b.file, 0, enc);
    Object.assign(doc, { enc, big: stateOf(b.file, 0, r.end, enc, b.gz), text: r.text, state: null });
    redraw(doc);
    StatusBar.msg(T("Đã mở lại “{name}” với {enc}.", { name: b.file.name, enc: Encoding.label(enc) }), "good");
  }

  // What a share link carries instead of a large file or its results: name, size, filter and time range.
  function shared(d) {
    const from = d.big || d.noKeep === "big" ? d : d.kind === "output" ? Docs.get(d.link?.src) : null, src = from?.big ? from : Docs.get(from?.link?.src);
    if (!from || !(from.big || from.noKeep === "big" || from.bigStart != null)) return null;
    const of = src?.big ? src : null, has = op => of && Docs.list().some(x => x.kind === "output" && x.link?.src === of.id && x.link.op === op), out = [T("{name} — file lớn, nội dung không nằm trong link.", { name: of ? of.big.file.name + " (" + mb(of.big.file.size) + " MB)" : d.name })];
    if (has("filter")) { const s = LineFilter.state(of.id); out.push(T("Bộ lọc: {q}", { q: s.q + (s.regex ? " · regex" : "") + (s.cs ? " · Aa" : "") + (s.invert ? " · " + T("Loại") : s.ctx ? " · ±" + s.ctx : "") })); }
    if (has("log-cut")) { const o = PowerTools.state(of.id, "log-cut").v; if (o?.from) out.push(T("Khoảng giờ: {a} – {b}", { a: o.from, b: o.to })); }
    return out.join("\n") + "\n";
  }

  return { open, attach, fresh, move, search: said(search), goTo: said(goTo), revealLine, base, lineLabel, setEncoding: said(setEncoding), shared, read, scope };
})();

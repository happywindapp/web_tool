// A gzipped text file (app.log.gz) opened as its text: unpacked as a stream into Blob parts (the browser may keep them on disk), so the large-file viewer, the filter and the cut by time work on it like on a plain file.
const GzipText = (() => {
  const PART = 16 << 20, MAX = 4 * 1024 ** 3;
  const is = (name, head) => head[0] === 0x1f && head[1] === 0x8b && /\.gz$/i.test(name || "") && !/\.tar\.gz$/i.test(name) && typeof DecompressionStream === "function";
  const binary = b => b.includes(0) && !Encoding.detect(b).enc.startsWith("utf-16");

  // → File without ".gz", or null when the content is not text.
  async function inflate(file) {
    let read = 0, size = 0, held = 0, buf = [], stopped = false, said = 0;
    const count = new TransformStream({ transform(c, ctl) { read += c.length; ctl.enqueue(c); } }), parts = [];
    const reader = file.stream().pipeThrough(count).pipeThrough(new DecompressionStream("gzip")).getReader();
    const flush = () => { if (held) parts.push(new Blob(buf)); buf = []; held = 0; };
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!size && binary(value.subarray(0, 8192))) { reader.cancel(); return null; }
        size += value.length; held += value.length;
        buf.push(value);
        if (stopped) throw new Error(T("Đã dừng."));
        if (size > MAX) throw new Error(T("giải nén ra quá {gb} GB — không mở.", { gb: MAX / 1024 ** 3 }));
        if (held >= PART) flush();
        if (performance.now() - said > 200) { said = performance.now(); StatusBar.msg(T("Đang giải nén “{name}”… {p}% — bấm để dừng.", { name: file.name, p: Math.round(read * 100 / file.size) }), "", () => { stopped = true; }, T("Dừng")); }
      }
    } catch (e) { reader.cancel().catch(() => {}); throw !(e instanceof TypeError) ? e : new Error(/junk/i.test(e.message) ? T("file .gz gồm nhiều phần nối nhau, trình duyệt chỉ đọc được phần đầu — giải nén bằng công cụ khác rồi mở.") : T("file .gz hỏng hoặc bị cắt dở.")); }
    flush();
    return new File(parts, file.name.replace(/\.gz$/i, ""), { lastModified: file.lastModified });
  }

  async function open(file, gi, show) {
    const r = await LocalFs.readText(file), doc = Docs.create({ kind: "temp", name: file.name, text: r.text, eol: r.eol, enc: r.enc });
    if (show) Views.open(doc, gi); else Views.add(doc, gi);
    return doc;
  }

  return { is, inflate, open };
})();

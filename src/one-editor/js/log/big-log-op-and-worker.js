// Whole-file work on large logs in one Blob Worker: the page asks for ~150 ms steps, so progress, ■ Dừng, saving part by part and going on in a file that is still being written all share one loop. Filter of the whole file + save of its full result.
function bigLogWorkerHandlers() {
  const jobs = new Map();
  const sinkOf = d => d.kind === "filter" ? BigLogScan.filterSink(matcher(d.s), { ...d.s, ...d.limit }) : d.kind === "cut" ? LogCut.sink(d.info, d.a, d.b, { ...d.limit, from: d.from }) : BigLogScan.nullSink();
  return {
    start(d) { jobs.set(d.id, BigLogScan.create(d.file, sinkOf(d), d)); },
    async step(d) { const j = jobs.get(d.id), r = await BigLogScan.step(j, 150, { max: d.take ? 8 << 20 : 0 }); return { ...r, from: j.from, hits: j.sink.hits, crlf: j.crlf, text: d.take ? j.sink.take() : "" }; },
    resume: d => BigLogScan.resume(jobs.get(d.id), d.file),
    finish(d) { const j = jobs.get(d.id); jobs.delete(d.id); return !j || d.drop ? null : { ...j.sink.done(), total: j.lines, crlf: j.crlf, marks: !j.from && j.pos >= j.end ? j.marks : null }; },
    info: d => LogCut.info(d),
    plan: d => LogCut.plan(d, d.info, d.a, d.b, undefined, d.whole),
  };
}

const BigLogOp = (() => {
  const KEEP = 5e6, DOWNLOAD = 200 << 20, mb = n => (n / 1048576).toFixed(1);
  let worker = null, seq = 0, cur = null;
  const busyFns = new Set();
  const w = () => worker ??= BlobWorker.create({ libs: [], code: () => "const T = s => s;\n" + LineFilter.matcher + "\nconst LogMerge = (" + logMergePureFactory + ")(), BigLogChunk = (" + bigLogChunkFactory + ")(), BigLogScan = (" + bigLogScanFactory + ")(BigLogChunk), LogCut = (" + logCutFactory + ")(BigLogChunk, LogMerge);\nconst HANDLERS = (" + bigLogWorkerHandlers + ")();" });
  const warn = (msg, more) => Object.assign(new Error(msg), { warn: true, ...more });
  // Phones: smaller reads and results.
  const small = () => matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 700;
  const limits = () => small() ? { maxLines: 50000, maxChars: 5 << 20 } : { maxLines: 200000, maxChars: 20 << 20 };

  function setCur(c) { cur = c; busyFns.forEach(f => f(!!c)); }
  // Between two steps the scan ends with what it has; a step that does not come back (heavy regex) loses its worker.
  function stop() {
    const c = cur;
    if (!c || c.stopped) return;
    c.stopped = true;
    setTimeout(() => { if (cur === c && c.waiting) worker?.stop(); }, 1500);
  }

  // src: { file, enc, handle? }; spec: { kind, … } of start(); o: { write(text, crlf), background, say(progress) }. → finish() + { stopped, pct, at, grew }
  async function drive(src, spec, o = {}) {
    const id = ++seq, c = { stopped: false, waiting: false, saving: !!o.write };
    let settle;
    c.settled = new Promise(r => { settle = r; });
    if (!o.background) {
      // The older scan ends (or loses its worker) first: a stuck regex would block this one.
      while (cur) { if (cur.saving) throw warn(T("Đang lưu kết quả ra file — bấm ■ Dừng trước, hoặc chờ lưu xong."), { scope: "" }); cur.dropped = true; stop(); await cur.settled; }
      setCur(c);
    }
    const call = async (type, d) => { c.waiting = true; try { return await w().call(type, { id, ...d }); } finally { c.waiting = false; } };
    let r = { pos: spec.from || 0, from: spec.from || 0, end: spec.to ?? src.file.size }, at = -1, same = 0, grew = false;
    const pct = () => r.end > r.from ? Math.min(100, Math.floor((r.pos - r.from) * 100 / (r.end - r.from))) : 100;
    try {
      await call("start", { ...spec, file: src.file, enc: src.enc, block: small() ? 1 << 20 : undefined });
      for (;;) {
        r = await call("step", { take: !!o.write });
        if (r.text) await o.write(r.text, r.crlf);
        if (r.changed) {
          same = r.pos === at ? same + 1 : 0;
          at = r.pos;
          const next = same < 40 && !c.stopped ? await src.handle?.getFile().catch(() => null) : null;
          if (!next || !await call("resume", { file: next })) throw warn(T("“{name}” bị ghi hoặc xoá khi đang quét (mới tới {p}%) — kết quả chưa đủ nên không hiện.", { name: src.file.name, p: pct() }) + " " + (src.handle ? T("Chạy lại để quét bản mới.") : T("Mở lại file rồi chạy lại.")), { scope: "" });
          grew = true;
          continue;
        }
        if (r.done || c.stopped) break;
        o.say?.(pct(), r.hits);
      }
      if (c.dropped) throw warn(T("Đã dừng."), { stopped: true, scope: "" });
      return { ...await call("finish", {}), stopped: !r.done, pct: pct(), at: r.pos, grew };
    } catch (e) {
      if (worker?.alive) w().call("finish", { id, drop: true }).catch(() => {});
      if (e.stopped && !c.dropped) throw warn(T("Đã dừng ở {p}% — bước đang chạy quá lâu nên không giữ được kết quả (regex nặng?).", { p: pct() }), { stopped: true, scope: "" });
      throw e;
    } finally { if (cur === c) setCur(null); settle(); }
  }
  const say = (p, hits) => StatusBar.msg(T("Đang quét cả file… {p}% · {n} dòng khớp — bấm để dừng.", { p, n: I18n.num(hits) }), "", stop, T("Dừng"));

  const srcOf = async doc => ({ file: await BigFile.fresh(doc), enc: doc.big.enc, handle: doc.big.gz ? null : doc.handle, origin: doc.handle });
  const index = async doc => (await drive(await srcOf(doc), { kind: "index" }, { background: true })).marks;

  // Text of a result so far, kept while the pane asks to run again.
  const idle = (src, s, scope) => { const out = Docs.list().find(d => d.kind === "output" && d.link?.src === src.id && d.link.op === "filter"); return { text: out ? Docs.text(out) : "", scope, noKeep: out?.noKeep, view: { kind: "filter", rows: [], hits: 0, total: 0, srcId: src.id, s: { ...s }, big: true, idle: true, scope } }; };

  async function filter(src, s, c) {
    LineFilter.matcher(s);
    if (s.ask) { delete s.ask; return idle(src, s, T("chưa quét — gõ chuỗi hoặc regex rồi Enter")); }
    if (c.quiet) return idle(src, s, T("kết quả của file lớn không giữ qua tải lại trang — bấm ▶ Lọc để quét lại"));
    await PowerUi.fresh(src);
    const from = await srcOf(src), big = src.big, r = await drive(from, { kind: "filter", s: { ...s }, limit: limits() }, { say });
    if (r.marks && src.big === big && big.file.size >= r.at) { big.marks = r.marks; big.grown = big.file.size > r.at; }
    const n = I18n.num, scope = r.stopped ? T("đã dừng ở {p}% ({a} / {total} MB)", { p: r.pct, a: mb(r.at), total: mb(from.file.size) }) : "", notes = [T("{hits} / {total} dòng khớp.", { hits: n(r.hits), total: n(r.total) })];
    if (!r.stopped) notes.push(T("Đã quét cả file ({mb} MB).", { mb: mb(from.file.size) }));
    if (r.grew) notes.push(T("File được ghi thêm khi đang quét — kết quả tính tới lúc bấm chạy."));
    if (r.full) notes.push(T("Tab chỉ giữ {n} dòng đầu — ⬇ Lưu hết để lấy đủ.", { n: n(r.kept) }));
    return { text: r.text, scope, notes, tone: r.full ? "warn" : undefined, noKeep: r.text.length > KEEP ? "big" : undefined,
      view: { kind: "filter", rows: r.rows, hits: r.hits, total: r.total, kept: r.kept, srcId: src.id, s: { ...s }, big: true, scope } };
  }

  // Writes the whole result part by part; the file on disk only appears once everything is written.
  async function save(src, spec, name) {
    let ws = null, size = 0;
    const parts = [], from = { file: src.file, enc: src.enc, handle: src.handle };
    if (LocalFs.canSave) {
      let h;
      try { h = await showSaveFilePicker({ suggestedName: name }); } catch (e) { if (e.name === "AbortError") return; throw e; }
      if (src.origin && await h.isSameEntry(src.origin).catch(() => false)) throw warn(T("Đó là chính file log đang đọc — chọn tên khác."));
      ws = await h.createWritable();
      name = h.name;
    }
    const write = async (text, crlf) => {
      const t = crlf ? text.replace(/\n/g, "\r\n") : text;
      size += t.length;
      if (ws) return ws.write(t);
      if (size > DOWNLOAD) throw warn(T("Kết quả quá {mb} MB — trình duyệt này không ghi dần ra đĩa được, dùng Chrome / Edge hoặc lọc hẹp hơn.", { mb: DOWNLOAD >> 20 }));
      parts.push(new Blob([t]));
    };
    try {
      const r = await drive(from, { ...spec, limit: { all: true, rows: 0 } }, { write, say });
      if (r.stopped) { await ws?.abort(); StatusBar.msg(T("Đã dừng ở {p}% — chưa ghi file nào.", { p: r.pct }), "warn"); return; }
      if (!size) throw warn(T("Không có dòng nào để lưu — chưa ghi file nào."), { scope: "" });
      if (ws) await ws.close(); else Dom.download(new Blob(parts), name, "text/plain");
      StatusBar.msg(T("✔ Đã lưu “{name}” ({mb} MB).", { name, mb: mb(size) }), "good");
    } catch (e) { await ws?.abort().catch(() => {}); throw e; }
  }
  async function saveFilter(srcId) {
    const doc = Docs.get(srcId), s = LineFilter.state(srcId);
    if (!doc?.big) throw warn(T("Tab nguồn của kết quả này đã đóng."));
    // No await before the file picker: it needs the click.
    await save({ file: doc.big.file, enc: doc.big.enc, handle: doc.big.gz ? null : doc.handle, origin: doc.handle }, { kind: "filter", s: { ...s } }, doc.big.file.name.replace(/(\.[^.]*)?$/, "-filtered$1"));
  }

  return { filter, saveFilter, save, drive, index, stop, srcOf, small, mb, KEEP, call: (type, d) => w().call(type, d), onBusy: f => { busyFns.add(f); return () => busyFns.delete(f); }, get busy() { return !!cur; } };
})();

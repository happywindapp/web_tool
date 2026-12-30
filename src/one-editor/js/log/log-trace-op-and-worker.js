// "trace-latency" op: ≤ 8 log tabs (the sources, formats and offsets work like in "log-merge") → traces, latency and errors kept in a Blob Worker; the pane asks for pages of the run it shows.
function traceWorkerHandlers() {
  let st = null, owner = "";
  const mine = d => { if (!st || d.owner !== owner) throw new Error("no result"); return st; };
  return {
    analyse(d, progress) {
      st = null; owner = "";
      const x = LogTrace.analyse(d.sources, d.cfg, progress);
      st = x; owner = d.owner;
      return { sum: LogTrace.summary(st), traces: LogTrace.traces(st, { filter: d.filter, sort: d.sort, n: d.n }), errors: LogTrace.errors(st, { n: d.n }), csv: SqlTabsPure.toCsv(...(([h, ...r]) => [h, r])(LogTrace.csv(st, d.rows))) };
    },
    traces: d => LogTrace.traces(mine(d), d),
    errors: d => LogTrace.errors(mine(d), d),
    trace: d => LogTrace.trace(mine(d), d.i),
    sql: d => LogTrace.sqlText(mine(d), d.g),
    report: d => LogTrace.report(mine(d), d),
  };
}

const TraceOp = (() => {
  const OP = "trace-latency", PAGE = 200, ROWS = 20000, TIMEOUT = 120000, FIELDS = ["trace", "request", "order", "service"], SIGNS = ["start", "end", "timeout", "retry"], SORT = ["problem", "time", "long"], FILTER = ["all", ...Object.keys(LogTrace.F), "slow"];
  let worker = null, busyN = 0, chain = Promise.resolve(), gen = 0, seq = 0;
  const busyFns = new Set(), setBusy = d => { busyN += d; busyFns.forEach(f => f(busyN > 0)); };
  const w = () => worker ??= BlobWorker.create({ libs: [], code: () => "const SqlTabsPure = (" + sqlTabsPureFactory + ")();\nconst LogMerge = (" + logMergePureFactory + ")();\nconst LogPattern = (" + logPatternPureFactory + ")();\nconst LogTrace = (" + logTraceFactory + ")(LogMerge, LogPattern);\nconst HANDLERS = (" + traceWorkerHandlers + ")();" });
  const warn = msg => Object.assign(new Error(msg), { warn: true }), stopped = () => Object.assign(new Error(T("Đã dừng.")), { stopped: true, warn: true });
  const str = (v, n, d) => typeof v === "string" ? v.slice(0, n) : d;
  const clean = o => ({ sources: (Array.isArray(o?.sources) ? o.sources : []).slice(0, 8).filter(x => x && typeof x.n === "string").map(x => ({ n: x.n.slice(0, 200), fmt: str(x.fmt, 60, ""), off: str(x.off, 20, "") })),
    ...Object.fromEntries([...FIELDS, ...SIGNS].map(k => [k, str(o?.[k], 500, LogTrace.DEF[k])])), filter: FILTER.includes(o?.filter) ? o.filter : "all", sort: SORT.includes(o?.sort) ? o.sort : "problem" });
  const opts = srcId => PowerUi.opts(srcId, OP, clean, () => clean({}));
  const docOf = d => d.state ? d.state.doc : d.text;

  // One run at a time; Stop also cancels the reading of sources (gen), so an older set is never shown for newer ones.
  const run = (t, c) => { const g = gen; return (chain = chain.then(() => runOne(c, g), () => runOne(c, g))); };
  async function runOne(c, g) {
    const src = Docs.get(c.id), check = () => { if (g !== gen) throw stopped(); };
    check();
    if (!src) throw warn(T("Tab nguồn của kết quả này đã đóng."));
    const o = opts(c.id), list = LogMergeOp.sources(src, o), { conf, offs } = LogMergeOp.settings(o, list);
    for (const k of SIGNS) if (o[k]) try { new RegExp(o[k], "i"); } catch (e) { throw warn(T("Regex lỗi: {msg}", { msg: e.message })); }
    setBusy(1);
    try {
      for (const d of list) { await PowerUi.fresh(d); check(); }
      const docs = list.map(docOf), owner = c.id + "#" + ++seq, cfg = Object.fromEntries([...FIELDS, ...SIGNS].map(k => [k, o[k]]));
      const v = await w().call("analyse", { owner, cfg, filter: o.filter, sort: o.sort, n: PAGE, rows: ROWS, sources: list.map((d, i) => ({ name: d.name.replace(/\.(?:log|txt|jsonl?)$/i, ""), text: Docs.text(d), fmt: conf[i].fmt, off: offs[i] })) }, { timeout: TIMEOUT, progress: p => StatusBar.msg(T("Đang phân tích trace… {p}%", { p: Math.round(p * 100) })) });
      check();
      const s = v.sum, n = I18n.num, all = s.stats.all, ms = TraceReport.ms, warns = [], notes = [T("{t} trace từ {e} sự kiện · {x} ERROR.", { t: n(s.flags.all), e: n(s.events), x: n(s.errors) }), all.n ? T("Độ trễ n = {n}: P50 {a} · P95 {b} · P99 {c}; loại {k} lần gọi.", { n: n(all.n), a: ms(all.p50), b: ms(all.p95), c: ms(all.p99), k: n(all.excluded) }) : T("Độ trễ: thiếu dữ liệu (không có cặp bắt đầu / kết thúc rõ ràng).")];
      const noTime = list.filter((d, i) => !s.sources[i].hits).map(d => d.name);
      if (s.flags.all > ROWS) notes.push(T("CSV chỉ có {n} trace đầu, trace có vấn đề đứng trước.", { n: n(ROWS) }));
      if (list.missing.length) warns.push(T("Không dùng được làm nguồn: {list} (tab đã đóng, file lớn / nhị phân hoặc không mở được).", { list: list.missing.join(", ") }));
      if (list.cut.length) warns.push(T("Chỉ gộp {n} nguồn đầu — bỏ: {list}.", { n: 8, list: list.cut.join(", ") }));
      if (noTime.length) warns.push(T("Không nhận được giờ ở: {list} — chọn định dạng tay.", { list: noTime.join(", ") }));
      if (!s.flags.all) warns.push(T("Không thấy ID nào — kiểm tên trường trong Cấu hình."));
      if (s.stats.skew < 0) warns.push(T("⚠ Có cặp thời gian âm (tới {ms}) — đồng hồ các nguồn lệch nhau, đặt lại offset.", { ms: ms(s.stats.skew) }));
      return { text: v.csv, notes, tone: s.errors ? "warn" : undefined, error: warns.length ? warn(warns.join(" ")) : null,
        view: { kind: "trace", srcId: c.id, owner, o, v, docs, sources: list.map((d, i) => ({ id: d.id, name: d.name, ...conf[i] })), all: LogMergeOp.candidates().map(d => ({ id: d.id, name: d.name })) } };
    } finally { setBusy(-1); }
  }

  function set(srcId, o) {
    if (busyN) { StatusBar.msg(T("Đang phân tích — chờ xong hoặc bấm ■ Dừng."), "warn"); return; }
    PowerUi.saveOpts(srcId, OP, clean({ ...opts(srcId), ...o }));
    const src = Docs.get(srcId);
    if (src) return OutputLink.run(src, OP);
  }
  const keep = (srcId, o) => PowerUi.saveOpts(srcId, OP, clean({ ...opts(srcId), ...o }));
  function stop() { gen++; worker?.stop(); }
  const ask = (owner, type, d) => w().call(type, { owner, ...d }, { timeout: TIMEOUT }).catch(e => { throw e.message === "no result" || e.stopped ? new Error(T("Kết quả này không còn trong bộ nhớ (đã phân tích log khác hoặc đã dừng) — bấm ▶ Phân tích lại.")) : e; });

  // From the merge pane: the same sources, formats and offsets.
  function fromMerge(srcId) {
    const src = Docs.get(srcId);
    if (!src) return;
    const o = LogMergeOp.opts(srcId), list = LogMergeOp.sources(src, o);
    PowerUi.saveOpts(srcId, OP, clean({ ...opts(srcId), sources: list.map(d => LogMergeOp.settingOf(o, d)) }));
    return OutputLink.run(src, OP);
  }
  async function openSql(d, g, gi) {
    const text = await ask(d.owner, "sql", { g }), doc = Docs.create({ kind: "temp", name: "trace-sql.log", lang: "Log", text });
    Views.open(doc, gi, true);
    return OutputLink.run(doc, "sql-inline-params");
  }
  async function report(d, kind, raw, gi) {
    const hide = DataMasking.on(), r = await ask(d.owner, "report", { raw, top: 20, bare: !hide });
    const doc = Docs.create({ kind: "temp", name: "trace-report." + (kind === "html" ? "html" : "md"), lang: kind === "html" ? "HTML" : "Markdown", text: TraceReport[kind](r) });
    if (!hide && d.sources.map(s => Docs.get(s.id)).some(s => HotExit.hidden(s) || HotExit.fromSecret(s))) doc.noKeep = "secret";
    Views.open(doc, gi, true);
    StatusBar.msg(T(hide ? "Đã mở báo cáo để xem trước — ID đã thay bằng bí danh, bấm 💾 Lưu để xuất file." : "Đã mở báo cáo để xem trước — bấm 💾 Lưu để xuất file.") + (raw && hide ? " " + T("Có dòng lỗi gốc đã che tự động — đọc lại trước khi gửi.") : ""), raw ? "warn" : "good");
  }
  async function share(srcId) {
    const src = Docs.get(srcId);
    if (!src) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
    const o = opts(srcId), list = LogMergeOp.sources(src, o);
    await PowerUi.shareLink({ v: 1, views: [list.map(d => ({ n: d.name, l: d.lang || "", t: Docs.text(d) })), []], run: OP, opts: { ...o, sources: list.map(d => LogMergeOp.settingOf(o, d)) } }, n => T("🔗 Đã chép link trace ({n} ký tự) — link chứa nguyên nội dung log, chưa che.", { n }));
  }

  return { run, set, keep, stop, ask, opts, fromMerge, openSql, report, share, docOf, PAGE, FIELDS, SIGNS, onBusy: f => { busyFns.add(f); return () => busyFns.delete(f); }, get busy() { return busyN > 0; } };
})();

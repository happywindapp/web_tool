// "log-patterns" op: a log tab → its line patterns (Blob Worker), optionally against a baseline log tab; the CSV of the patterns is the result tab, the pane pages the source lines and the values from the worker.
function logPatternWorkerHandlers() {
  const P = LogPattern;
  let st = null, owner = "";
  const mine = d => { if (!st || d.owner !== owner) throw new Error("no result"); return st; };
  return {
    analyse(d, progress) {
      st = null;
      st = P.analyse(LogMerge, d.texts, { th: d.th }, progress);
      owner = d.owner;
      return { other: st.other, refused: st.refused, srcs: st.srcs.map(s => ({ entries: s.start.length, lines: s.filled, timed: s.timed, byTime: !!s.byTime, dateless: s.dateless, fmt: s.fmt })),
        list: st.list.map(r => ({ id: r.id, tpl: r.tpl.slice(0, 2000), lvl: r.lvl, n: r.n, line: r.line, first: r.first, last: r.last, bars: r.bars, kind: r.kind, ratio: r.ratio })) };
    },
    rows: d => P.rowsOf(mine(d), d.id, d.src, d.from, d.n),
    values: d => P.valuesOf(mine(d), d.id),
  };
}

const LogPatternOp = (() => {
  const OP = "log-patterns", TIMEOUT = 300000, LVL = ["", "WARN", "ERROR"], KIND = { new: "Mới", gone: "Mất", up: "Tăng", down: "Giảm", same: "Như cũ" };
  let worker = null, busyN = 0, chain = Promise.resolve();
  const busyFns = new Set();
  const w = () => worker ??= BlobWorker.create({ libs: [], code: () => "const LogMerge = (" + logMergePureFactory + ")();\nconst LogPattern = (" + logPatternPureFactory + ")();\nconst HANDLERS = (" + logPatternWorkerHandlers + ")();" });
  const clean = o => ({ base: typeof o?.base === "string" ? o.base.slice(0, 200) : "", th: o?.th >= 0.3 && o.th <= 0.9 ? Math.round(o.th * 10) / 10 : 0.5 });
  const opts = srcId => PowerUi.opts(srcId, OP, clean, () => clean({}));
  const setBusy = d => { busyN += d; busyFns.forEach(f => f(busyN > 0)); };
  const docOf = d => d.state ? d.state.doc : d.text;
  const warn = msg => Object.assign(new Error(msg), { warn: true });
  const others = src => LogMergeOp.candidates().filter(d => d !== src);
  const baseOf = (src, o) => o.base ? others(src).find(d => d.name === o.base) : null;
  const when = (ms, s) => isFinite(ms) ? new Date(ms).toISOString().slice(s.dateless ? 11 : 0, 19).replace("T", " ") : "";

  // → { cols, rows } of the patterns for CSV / Markdown.
  function table(v, list = v.list) {
    const cmp = v.srcs.length > 1, pct = (r, k) => v.srcs[k].entries ? Math.round(r.n[k] / v.srcs[k].entries * 1e4) / 100 : 0;
    const cols = [...(cmp ? ["change", "ratio"] : []), "count", "percent", ...(cmp ? ["base_count", "base_percent"] : []), "level", "first", "last", "pattern"];
    return { cols, rows: list.map(r => { const k = r.n[0] ? 0 : v.srcs.length - 1, s = v.srcs[k];
      return [...(cmp ? [r.kind || "", r.ratio == null ? "" : Math.round(r.ratio * 100) / 100] : []), r.n[0], pct(r, 0), ...(cmp ? [r.n[1], pct(r, 1)] : []), LVL[r.lvl], when(r.first[k], s), when(r.last[k], s), r.id < 0 ? "(other: " + v.other + " rare patterns)" : r.tpl]; }) };
  }
  const csv = (v, list) => { const t = table(v, list); return SqlTabsPure.toCsv(t.cols, t.rows); };
  function markdown(v, list) {
    const t = table(v, list), cell = x => String(x).replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/</g, "&lt;");
    return [t.cols, t.cols.map(() => "---"), ...t.rows].map((r, i) => "| " + r.map(x => i === 1 ? x : cell(x)).join(" | ") + " |").join("\n") + "\n";
  }

  // One run at a time: the worker holds a single result.
  const run = (t, c) => (chain = chain.then(() => runOne(c), () => runOne(c)));
  async function runOne(c) {
    const src = Docs.get(c.id);
    if (!src) throw warn(T("Tab nguồn của kết quả này đã đóng."));
    const o = opts(c.id), base = baseOf(src, o), list = base ? [src, base] : [src];
    for (const d of list) await PowerUi.fresh(d);
    const docs = list.map(docOf);
    setBusy(1);
    try {
      const v = await w().call("analyse", { owner: c.id, texts: list.map(d => Docs.text(d)), th: o.th }, { timeout: TIMEOUT, progress: p => StatusBar.msg(T("Đang gom mẫu log… {p}%", { p: Math.round(p * 100) })) });
      const n = I18n.num, by = k => v.list.filter(r => r.kind === k).length, notes = [T("{n} dòng log → {p} mẫu.", { n: n(v.srcs[0].entries), p: n(v.list.filter(r => r.n[0] && r.id >= 0).length) })], warns = [];
      if (v.srcs[0].entries < v.srcs[0].lines) notes.push(T("{n} dòng không có giờ / thụt vào (stack trace) tính vào dòng log phía trên.", { n: n(v.srcs[0].lines - v.srcs[0].entries) }));
      if (base) notes.push(T("So với {name}: {a} mẫu mới · {b} mất · {c} tăng · {d} giảm.", { name: base.name, a: n(by("new")), b: n(by("gone")), c: n(by("up")), d: n(by("down")) }));
      const noTime = list.filter((d, i) => !v.srcs[i].timed && v.srcs[i].entries).map(d => d.name);
      if (noTime.length) notes.push(T("Không thấy giờ ở {list} — mỗi dòng là 1 dòng log, biểu đồ theo vị trí trong file.", { list: noTime.join(", ") }));
      if (v.other) notes.push(T("Quá nhiều mẫu: {n} mẫu ít gặp nhất gộp vào “khác” (ưu tiên giữ ERROR / WARN).", { n: n(v.other) }));
      if (v.refused) warns.push(T("Log quá đa dạng: {n} dòng không gom được thành mẫu riêng, nằm trong “khác”.", { n: n(v.refused) }));
      if (base && !v.srcs[1].entries) warns.push(T("Log gốc “{name}” trống — mọi mẫu đều thành Mới.", { name: base.name }));
      if (o.base && !base) warns.push(T("Không thấy tab “{name}” để so — chọn log khác.", { name: o.base }));
      if (!v.srcs[0].entries) warns.push(T("Log trống."));
      return { text: csv(v), notes, error: warns.length ? warn(warns.join(" ")) : null, tone: by("new") ? "warn" : undefined,
        view: { kind: "logpat", srcId: c.id, o, v, docs, sources: list.map(d => ({ id: d.id, name: d.name })), tabs: others(src).map(d => d.name) } };
    } finally { setBusy(-1); }
  }

  function set(srcId, o) {
    if (busyN) { StatusBar.msg(T("Đang gom mẫu — chờ xong hoặc bấm ■ Dừng."), "warn"); return; }
    PowerUi.saveOpts(srcId, OP, clean({ ...opts(srcId), ...o }));
    const src = Docs.get(srcId);
    if (src) OutputLink.run(src, OP);
  }
  const ask = (type, srcId, d) => w().call(type, { owner: srcId, ...d }, { timeout: TIMEOUT }).catch(e => { throw e.message === "no result" || e.stopped ? new Error(T("Kết quả này không còn trong bộ nhớ (đã gom log khác hoặc đã dừng) — bấm ▶ Gom lại.")) : e; });

  async function share(srcId) {
    const src = Docs.get(srcId);
    if (!src) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
    const o = opts(srcId), tab = d => ({ n: d.name, l: d.lang || "", t: Docs.text(d) });
    await PowerUi.shareLink({ v: 1, views: [[src, baseOf(src, o)].filter(Boolean).map(tab), []], run: OP, opts: o }, n => T("🔗 Đã chép link gom mẫu log ({n} ký tự).", { n }));
  }

  return { run, set, stop: () => worker?.stop(), rows: (srcId, d) => ask("rows", srcId, d), values: (srcId, id) => ask("values", srcId, { id }), csv, markdown, share, when, docOf, LVL, KIND,
    onBusy: f => { busyFns.add(f); return () => busyFns.delete(f); }, get busy() { return busyN > 0; } };
})();

// "log-cut" op: a log tab (also a file over 50 MB) → the events of a time range as a new tab or a saved file; its pane types the range, sets ± minutes around the cursor line and sends the cut to Trace / merge / patterns.
const LogCutOp = (() => {
  const OP = "log-cut", MAX = 50 << 20, runs = new Map();
  const warn = msg => Object.assign(new Error(msg), { warn: true, scope: "" });
  const str = v => typeof v === "string" ? v.slice(0, 40) : "", clean = o => ({ from: str(o?.from), to: str(o?.to), whole: !!o?.whole });
  const opts = srcId => PowerUi.opts(srcId, OP, clean, () => clean({}));
  const save = (srcId, o) => PowerUi.saveOpts(srcId, OP, clean({ ...opts(srcId), ...o }));
  const srcOf = async doc => doc.big ? BigLogOp.srcOf(doc) : { file: new File([Docs.text(doc)], doc.name), enc: "utf-8", origin: doc.handle };
  // A log being written to refuses reads of an older copy: take the newer one and ask again.
  async function ask(doc, type, d) {
    for (let k = 0; ; k++) {
      const src = await srcOf(doc);
      try { return { src, r: await BigLogOp.call(type, { ...d, file: src.file, enc: src.enc }) }; } catch (e) { if (e.stopped || !src.handle || k > 9) throw e; }
    }
  }
  const ORDER = { sorted: "Log xếp theo giờ.", unsorted: "Log không xếp theo giờ: phải đọc cả file.", midnight: "Log chỉ có giờ và qua nửa đêm: phải đọc cả file, lấy mọi ngày khớp giờ." };

  async function run(t, c) {
    const doc = Docs.get(c.id);
    if (doc.stale && c.quiet) throw warn(T("“{name}” chưa đọc lại được từ đĩa — mở tab đó để cấp quyền rồi chạy lại.", { name: doc.name }));
    await PowerUi.fresh(doc);
    StatusBar.msg(T("Đang tìm giờ trong log…"));
    const { src, r: info } = await ask(doc, "info", {});
    if (!info) throw warn(T("Không nhận được giờ trong log này — cần dòng có dạng 2026-11-20 10:15:00, 20/11/2026 10:15:00, 10:15:00, epoch 13 số hoặc 52= của FIX."));
    const a = LogCut.show(info.first, info), b = LogCut.show(info.last, info), o = opts(c.id);
    if (!o.from || !o.to) save(c.id, { from: o.from || a, to: o.to || b });
    runs.set(c.id, { info });
    const notes = [T("Log từ {a} đến {b}.", { a, b }), T(ORDER[info.order])];
    return { text: [src.file.name, a + " – " + b, BigLogOp.mb(src.file.size) + " MB"].join("\n") + "\n", scope: "", notes, view: { kind: "logcut", srcId: c.id, info, a, b, size: src.file.size, o: { ...opts(c.id) }, scope: "" } };
  }

  // Typed range → { info, a, b } in ms; says which box cannot be read.
  function range(srcId) {
    const { info } = runs.get(srcId) || {}, o = opts(srcId);
    if (!info || !Docs.get(srcId)) throw warn(T("Tab nguồn của kết quả này đã đóng."));
    const a = LogCut.parse(o.from, info, info.first), b = LogCut.parse(o.to, info, isNaN(a) ? info.first : a, true);
    if (isNaN(a) || isNaN(b)) throw warn(T("Ô “{box}” không đọc được — gõ như trong log, vd {ex}.", { box: T(isNaN(a) ? "Từ" : "Đến"), ex: LogCut.show(info.first, info) }));
    if (b < a && !info.dateless) throw warn(T("“Đến” đang trước “Từ”."));
    return { info, a, b, whole: o.whole };
  }
  const plan = async srcId => { const x = range(srcId), { src, r } = await ask(Docs.get(srcId), "plan", x); return { ...x, src, ...r }; };

  const label = srcId => { const o = opts(srcId), day = s => s.replace(/[ T-]?\d\d?:.*$/, ""); return day(o.from) === day(o.to) ? [o.from, o.to].map(s => s.slice(day(s).length).replace(/^[ T-]/, "")) : [o.from, o.to]; };
  const nameOf = doc => doc.big ? doc.big.file.name : doc.name;
  const say = (p, n) => StatusBar.msg(T("Đang cắt log… {p}% · {n} sự kiện — bấm để dừng.", { p, n: I18n.num(n) }), "", BigLogOp.stop, T("Dừng"));

  // → the tab holding the cut (the open one again when the range did not change), or null after saying why.
  async function cut(srcId) {
    const doc = Docs.get(srcId);
    if (doc?.big) await BigFile.fresh(doc);
    const st = runs.get(srcId), key = JSON.stringify(opts(srcId)) + (doc?.big ? doc.big.file.lastModified : doc?.updated);
    if (st?.key === key && Docs.get(st.tab)) { Views.open(Docs.get(st.tab), Math.max(0, Views.where(st.tab))); return Docs.get(st.tab); }
    const p = await plan(srcId), r = await BigLogOp.drive(p.src, { kind: "cut", info: p.info, a: p.a, b: p.b, from: p.from, to: p.to, limit: { max: MAX } }, { say }), [a, b] = label(srcId), part = p.from > 0 || p.to < p.src.file.size ? " " + T("Chỉ đọc đoạn {x}–{y} MB vì log có vẻ xếp theo giờ; log có dòng ghi trễ thì tick “Đọc cả file”.", { x: BigLogOp.mb(p.from), y: BigLogOp.mb(p.to) }) : "";
    if (r.stopped) throw warn(T("Đã dừng ở {p}% — chưa mở phần cắt nào.", { p: r.pct }));
    if (!r.events) throw warn(T("Không có dòng nào trong khoảng {a} – {b}. Log từ {x} đến {y}.", { a, b, x: LogCut.show(p.info.first, p.info), y: LogCut.show(p.info.last, p.info) }) + part);
    if (r.full) throw warn(T("Phần cắt {mb} MB, lớn hơn {max} MB nên không mở thành tab — bấm ⬇ Lưu ra file hoặc thu hẹp khoảng giờ.", { mb: BigLogOp.mb(r.chars), max: MAX >> 20 }));
    const out = Docs.create({ kind: "temp", name: nameOf(doc) + " [" + a + "–" + b + "]", lang: Docs.effectiveLang(doc), text: r.text, eol: r.crlf ? "\r\n" : "\n" });
    if (HotExit.hidden(doc) || HotExit.fromSecret(doc)) out.noKeep = "secret"; else if (r.text.length > BigLogOp.KEEP) out.noKeep = "big";
    Views.open(out, Math.max(0, Views.where(srcId)));
    Object.assign(st, { key, tab: out.id });
    StatusBar.msg(T("✔ Đã cắt {n} sự kiện ({l} dòng, {mb} MB) thành tab “{name}”.", { n: I18n.num(r.events), l: I18n.num(r.count), mb: BigLogOp.mb(r.chars), name: out.name }) + part, "good");
    return out;
  }
  async function saveFile(srcId) {
    const p = await plan(srcId), [a, b] = label(srcId);
    await BigLogOp.save(p.src, { kind: "cut", info: p.info, a: p.a, b: p.b, from: p.from, to: p.to }, nameOf(Docs.get(srcId)).replace(/(\.[^.]*)?$/, "-" + (a + "_" + b).replace(/[^\d_-]+/g, "") + "$1"));
  }
  const then = async (srcId, op) => { const d = await cut(srcId); if (d) await OutputLink.run(d, op); };

  // Range = ± minutes around the event at the cursor of the source tab.
  function around(srcId, minutes) {
    const doc = Docs.get(srcId), { info } = runs.get(srcId) || {}, g = Views.groups.find(x => x.active === srcId), st = g ? g.view.state : doc?.state;
    if (!doc || !info) throw warn(T("Tab nguồn của kết quả này đã đóng."));
    let t = NaN;
    if (st) for (let n = st.doc.lineAt(st.selection.main.head).number, k = 0; n > 0 && k < 5000 && isNaN(t); n--, k++) t = LogCut.stamp(info, st.doc.line(n).text);
    if (isNaN(t)) throw warn(T("Dòng đang chọn (và các dòng ngay trên nó) không có giờ — bấm vào một dòng log ở tab nguồn trước."));
    save(srcId, { from: LogCut.show(t - minutes * 60000, info), to: LogCut.show(t + minutes * 60000, info) });
  }

  return { run, opts, save, plan, cut, saveFile, then, around };
})();

const PvLogCut = {
  create(p) {
    const { mk, button } = PowerUi, O = LogCutOp, id = () => v.last.srcId;
    const v = { el: mk("div", "pv-lcut"), tools: [], last: null }, info = mk("div", "sql-info"), est = mk("div", "sql-info"), row = mk("div", "tpl-opts"), near = mk("div", "sql-actions"), acts = mk("div", "sql-actions");
    const box = () => { const l = mk("label"), s = mk("span"), i = mk("input", "dq-input", null, { type: "text", spellcheck: false, autocomplete: "off", maxLength: 40 }); l.append(s, i); return { l, s, i }; };
    const from = box(), to = box(), nearL = mk("span", "lp-muted"), wholeL = mk("label", "chk"), whole = mk("input", "", null, { type: "checkbox" }), wholeT = mk("span");
    const guard = fn => async () => { if (!v.last) return; try { await fn(); } catch (e) { StatusBar.msg(e.message, e.warn || e.stopped ? "warn" : "bad"); } };
    const mins = [1, 5, 15].map(m => button("", guard(() => { O.around(id(), m); fill(); })));
    const go = button("", guard(() => O.cut(id()))), saveB = button("", guard(() => O.saveFile(id()))), stop = button("", BigLogOp.stop);
    const chain = ["trace-latency", "log-merge", "log-patterns"].map(op => button("", guard(() => O.then(id(), op))));
    go.className = "main";
    wholeL.append(whole, wholeT); row.append(from.l, to.l, wholeL); near.append(nearL, ...mins); acts.append(go, saveB, ...chain, stop);
    v.el.append(info, row, near, est, acts);
    const off = BigLogOp.onBusy(b => { [go, saveB, ...chain].forEach(x => { x.disabled = b; }); stop.disabled = !b; });
    stop.disabled = true;
    v.destroy = off;

    let seq = 0;
    const estimate = Dom.debounce(async () => {
      const n = ++seq;
      try {
        const x = await O.plan(id());
        if (n === seq) { est.classList.remove("rx-bad"); est.textContent = x.est == null ? T("Dung lượng: biết sau khi đọc hết {mb} MB.", { mb: BigLogOp.mb(v.last.size) }) : T("Dung lượng ước tính: {mb} MB.", { mb: BigLogOp.mb(x.est) }); }
      } catch (e) { if (n === seq) { est.classList.add("rx-bad"); est.textContent = e.message; } }
    }, 250);
    function fill() { const o = O.opts(id()); from.i.value = o.from; to.i.value = o.to; whole.checked = o.whole; estimate(); }
    const typed = () => { O.save(id(), { from: from.i.value.trim(), to: to.i.value.trim(), whole: whole.checked }); estimate(); };
    whole.onchange = () => v.last && typed();
    for (const x of [from, to]) { x.i.oninput = () => v.last && typed(); x.i.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); go.click(); } }; }

    v.labels = () => {
      p.type.textContent = T("Cắt log theo khoảng giờ");
      from.s.textContent = T("Từ"); to.s.textContent = T("Đến");
      wholeT.textContent = T("Đọc cả file"); wholeL.title = T("Chậm hơn, nhưng lấy được cả dòng ghi trễ nằm xa chỗ của nó (log nhiều luồng, log gộp)");
      nearL.textContent = T("Quanh dòng đang chọn:"); [1, 5, 15].forEach((m, k) => { mins[k].textContent = T("± {n} phút", { n: m }); });
      go.textContent = T("✂ Mở phần cắt"); saveB.textContent = T("⬇ Lưu ra file"); stop.textContent = T("■ Dừng");
      ["⏱ Trace", "Gộp log", "Gom mẫu"].forEach((s, k) => { chain[k].textContent = T(s); chain[k].title = T("Mở phần cắt rồi chạy phép này trên đó"); });
      if (v.last) info.textContent = T("Log từ {a} đến {b}.", { a: v.last.a, b: v.last.b }) + " " + BigLogOp.mb(v.last.size) + " MB.";
    };
    v.show = d => { v.last = d; v.labels(); fill(); return true; };
    return v;
  },
};

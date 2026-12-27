// ★ watchlist management: named saves (💾 / 📂 / 🗑, shared SavedSessions), ⬇ export JSON, ⬆ import JSON / TXT / CSV.
const WatchIO = (() => {
  const say = (msg, cls) => Controls.say(cls === "muted" ? "muted" : cls || "good", msg);

  function exportFile() {
    const watch = Watch.all(), ledger = LedgerStore.all();
    if (!watch.length && !ledger.length) { Controls.say("warn", "Danh mục trống."); return; }
    const json = WatchFile.build({ watch, notes: Notes.entries(), alerts: Alerts.all(), positions: Portfolio.entries(), ledger, drawings: ChartCtl.exportDrawings() });
    Dom.download(json, `${T("danh-muc")}-${QuoteModel.vnDate()}.json`, "application/json;charset=utf-8");
    if (LedgerStore.status().locked) Controls.say("warn", "Đã xuất danh mục, nhưng file không có sổ giao dịch vì không đọc được sổ đã lưu.");
  }

  // Ledger rows (or old-format positions) → number of tickers changed; tickers that already differ are replaced only after a confirm.
  function importLedger(r) {
    const legacy = !r.ledger.length, positions = Object.fromEntries(Object.entries(r.positions).filter(([s]) => r.symbols.includes(s)));
    const { entries, rejected } = legacy ? { entries: LedgerMerge.fromPositions(positions), rejected: [] } : Ledger.clean(r.ledger);
    const out = { pos: 0, rejected: rejected.length, fail: "" };
    if (!entries.length) return out;
    const plan = LedgerMerge.plan(LedgerStore.all(), entries, { positionsOnly: legacy }), clash = Object.keys(plan.conflicts);
    const replace = clash.length > 0 && confirm(T("{n} mã trong file khác với sổ giao dịch hiện tại: {list}. Thay bằng dữ liệu trong file? (Huỷ = giữ dữ liệu hiện tại của các mã này)", { n: clash.length, list: clash.slice(0, 20).join(", ") }));
    if (!plan.add.length && !replace) return out;
    out.fail = LedgerStore.update(es => LedgerMerge.resolve([...es, ...plan.add], replace ? plan.conflicts : {}));
    if (!out.fail || out.fail === "storage") out.pos = new Set([...plan.add.map(x => x.sym), ...(replace ? clash : [])]).size;
    return out;
  }

  // Notes / target prices already written here are replaced only after a confirm. → { n, saved }.
  function importNotes(r) {
    const rows = Object.entries(r.notes).filter(([s, n]) => r.symbols.includes(s) && n && typeof n === "object").map(([s, n]) => [s, String(n.text || "").slice(0, 2000), +n.target > 0 ? +n.target : null]);
    const clash = rows.filter(([s, text, target]) => { const o = Notes.get(s); return (o.text || o.target) && (o.text !== text || o.target !== target); }).map(x => x[0]);
    const replace = clash.length > 0 && confirm(T("{n} mã trong file có ghi chú hoặc giá mục tiêu khác bản hiện tại: {list}. Thay bằng dữ liệu trong file? (Huỷ = giữ bản hiện tại của các mã này)", { n: clash.length, list: clash.slice(0, 20).join(", ") }));
    let n = 0, saved = true;
    for (const [s, text, target] of rows) if (replace || !clash.includes(s)) { saved = Notes.set(s, text, target) && saved; n++; }
    return { n, saved };
  }

  // Imported notes / alerts are untrusted: Notes.set and Alerts.add re-validate every field.
  function importText(name, text) {
    if (text == null) { Controls.say("bad", "Không đọc được file."); return; }
    let r;
    try { r = WatchFile.parse(text); } catch { Controls.say("bad", "File không có mã chứng khoán nào."); return; }
    // Free text can contain ordinary words that look like tickers → keep only listed tickers once the directory is loaded.
    if (Universe.ready()) { r.bad = r.bad.concat(r.symbols.filter(x => !Universe.has(x))); r.symbols = r.symbols.filter(x => Universe.has(x)); }
    if (!r.symbols.length && !r.ledger.length) { Controls.say("bad", "File không có mã chứng khoán nào."); return; }
    let alerts = 0;
    const { n: notes, saved } = importNotes(r);
    const have = new Set(Alerts.all().map(a => `${a.sym}|${a.type}|${a.value}`));
    for (const a of r.alerts) if (!have.has(`${a.sym}|${a.type}|${+a.value}`) && Alerts.add(a.sym, a.type, a.value, a.since)) alerts++;
    const led = importLedger(r);
    if (r.drawings && Object.keys(r.drawings).length) ChartCtl.importDrawings(r.drawings);
    if (r.symbols.length) Watch.replace(r.symbols);
    Board.setBad(r.bad);
    Board.setTab("watch");
    if (led.fail) { Portfolio.sayFail(led.fail, T("các mã trong file")); return; }
    if (!saved || !Alerts.saved() || !Watch.saved()) { Portfolio.sayFail("storage"); return; }
    if (led.rejected) { Controls.say("warn", "Đã nhập {n} mã từ {f}, nhưng bỏ qua {r} dòng sổ giao dịch không hợp lệ.", { n: r.symbols.length, f: name, r: led.rejected }); return; }
    Controls.say("good", "✔ Đã nhập {n} mã từ {f} ({x} ghi chú, {a} cảnh báo, {p} vị thế).", { n: r.symbols.length, f: name, x: notes, a: alerts, p: led.pos });
  }

  function init() {
    const saved = SavedSessions({ select: $("savedLists"), saveBtn: $("saveList"), delBtn: $("delList"), store: Prefs, key: "lists",
      snapshot: () => ({ watch: Watch.all() }), isEmpty: p => !p.watch.length, note: say,
      suggestName: () => T("Danh mục {d}", { d: new Date().toLocaleDateString(I18n.lang) }),
      open: p => { Watch.replace(WatchParse.clean(p.watch)); Board.setTab("watch"); } });
    I18n.onChange(() => saved.fill());
    $("exportList").onclick = exportFile;
    $("importList").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) Dom.readFile(f, importText); };
  }

  return { init, importText };
})();

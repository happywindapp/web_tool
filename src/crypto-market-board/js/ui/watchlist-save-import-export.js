// ★ watchlist management: named saves (💾 / 📂 / 🗑, shared SavedSessions), ⬇ export JSON (with holdings + alerts), ⬆ import JSON / TXT / CSV.
const WatchIO = (() => {
  const say = (m, cls) => Controls.say(cls === "muted" ? "muted" : cls || "good", m);

  function exportFile() {
    const watch = Watch.all();
    if (!watch.length && !Object.keys(Holdings.entries()).length && !Alerts.all().length && !TxLog.all().length) { Controls.say("warn", "Danh mục trống."); return; }
    Dom.download(WatchFile.build({
      watch, holdings: Holdings.entries(), alerts: Alerts.all(),
      sigAlerts: typeof SignalAlerts !== "undefined" ? SignalAlerts.all() : undefined,
      txLog: typeof TxLog !== "undefined" ? TxLog.all() : undefined,
      addrBook: typeof AddrBook !== "undefined" ? AddrBook.list() : undefined,
      multi: Prefs.get("multi", null) || undefined,
    }), `${T("danh-muc-crypto")}-${new Date().toISOString().slice(0, 10)}.json`, "application/json;charset=utf-8");
  }

  // Imported holdings / alerts / full backup are untrusted: every store re-validates every field.
  function importText(name, text) {
    if (text == null) { Controls.say("bad", "Không đọc được file."); return; }
    let r;
    try { r = WatchFile.parse(text); } catch { Controls.say("bad", "File không có mã coin nào."); return; }
    if (!r.symbols.length && !Object.keys(r.holdings).length && !r.alerts.length && !r.txLog.length) { Controls.say("bad", "File không có mã coin nào."); return; }
    const hold = Object.fromEntries(Object.entries(r.holdings).filter(([s]) => CoinParse.isSymbol(s)));
    Holdings.merge(hold);
    const before = Alerts.all().length;
    Alerts.merge(r.alerts);
    if (r.sigAlerts && r.sigAlerts.length && typeof SignalAlerts !== "undefined") SignalAlerts.merge(r.sigAlerts);
    let txFail = false, txOverflow = 0;
    if (r.txLog && r.txLog.length && typeof TxLog !== "undefined") {
      const tr = TxLog.merge(r.txLog);
      if (tr && !tr.saved) txFail = true;
      else if (tr && tr.overflow) txOverflow = tr.overflow;
    }
    if (r.addrBook && r.addrBook.length && typeof AddrBook !== "undefined") AddrBook.merge(r.addrBook);
    if (r.multi) Prefs.set("multi", r.multi);
    if (r.symbols.length) Watch.replace(r.symbols);
    Board.setBad(r.bad);
    Board.setTab("watch");
    Controls.say(txFail || txOverflow ? "warn" : "good", "✔ Đã nhập {n} coin từ {f} ({x} vị thế, {a} cảnh báo).", { n: r.symbols.length, f: name, x: Object.keys(hold).length, a: Alerts.all().length - before });
    if (typeof PersonalUI !== "undefined") {
      if (txFail) PersonalUI.toast(T("Không lưu được nhật ký: bộ nhớ trình duyệt đầy, sổ cũ được giữ nguyên."), "down");
      else if (txOverflow) PersonalUI.toast(T("Bỏ qua {n} giao dịch vượt giới hạn {m}.", { n: txOverflow, m: TxLog.MAX }), "down");
    }
  }

  function init() {
    const saved = SavedSessions({ select: $("savedLists"), saveBtn: $("saveList"), delBtn: $("delList"), store: Prefs, key: "lists",
      snapshot: () => ({ watch: Watch.all() }), isEmpty: p => !p.watch.length, note: say,
      suggestName: () => T("Danh mục {d}", { d: new Date().toLocaleDateString(I18n.lang) }),
      open: p => { Watch.replace(CoinParse.clean(p.watch)); Board.setTab("watch"); } });
    I18n.onChange(() => saved.fill());
    $("exportList").onclick = exportFile;
    $("importList").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) Dom.readFile(f, importText); };
  }

  return { init, importText };
})();

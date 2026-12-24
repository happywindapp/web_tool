// "%name" of Quick Open: symbols of the open tabs + the Explorer folder. The index (SymbolIndex) comes with one-editor-extras.js; each opening of the dialog rescans once.
const SymbolSearch = (() => {
  let scanned = false;
  $("qp").addEventListener("close", () => { scanned = false; });

  function items(q) {
    if (typeof SymbolIndex === "undefined") {
      PowerTools.use(() => QuickPick.refresh());
      return [{ head: true, label: T("Đang nạp bộ tìm symbol…") }];
    }
    if (!scanned) { scanned = true; SymbolIndex.update(() => QuickPick.refresh()).catch(e => { StatusBar.msg(T("Không quét được symbol: {msg}", { msg: e.message }), "bad"); }).then(() => QuickPick.refresh()); }
    return SymbolIndex.pickItems(q);
  }

  return { items };
})();

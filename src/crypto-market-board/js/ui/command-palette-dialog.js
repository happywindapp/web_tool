// Command Palette (Ctrl+K or /): quick jump to any coin, tab, or calculator / portfolio tool.
const CmdPalette = (() => {
  const e = s => Dom.esc(s ?? "");
  let q = "", idx = 0, items = [];

  function actions() {
    const out = [];
    for (const t of Board.TABS) out.push({ kind: "tab", id: t.id, label: T(t.label), sub: T("Chuyển tab"), key: t.id + " " + T(t.label) });
    out.push({ kind: "tool", id: "pf:journal", label: T("Nhật ký giao dịch & Lãi/lỗ đã chốt"), sub: T("Danh mục"), key: "journal portfolio pnl nhat ky" });
    out.push({ kind: "tool", id: "pf:csv", label: T("Nhập CSV lịch sử lệnh từ sàn"), sub: T("Danh mục"), key: "csv import nhap san binance okx bybit" });
    out.push({ kind: "tool", id: "pf:perf", label: T("Hiệu quả thật (XIRR, tỷ lệ thắng, so BTC)"), sub: T("Danh mục"), key: "xirr twr win rate profit factor hieu qua that" });
    out.push({ kind: "tool", id: "pf:equity", label: T("Đường cong tài sản vs BTC & Beta"), sub: T("Danh mục"), key: "equity curve beta drawdown duong cong" });
    out.push({ kind: "tool", id: "pf:rebal", label: T("Cân bằng lại danh mục (Rebalance)"), sub: T("Danh mục"), key: "rebalance can bang" });
    out.push({ kind: "tool", id: "fut:options", label: T("Quyền chọn BTC/ETH (DVOL, P/C, max pain)"), sub: T("Phái sinh"), key: "options dvol max pain put call deribit quyen chon" });
    if (typeof FloatingWin !== "undefined" && FloatingWin.status().supported) out.push({ kind: "tool", id: "pip", label: T("Cửa sổ giá nổi (Picture-in-Picture)"), sub: T("Công cụ"), key: "pip floating popout cua so noi" });
    out.push({ kind: "tool", id: "calc:dca", label: T("DCA & Smart DCA theo Fear & Greed"), sub: T("Công cụ"), key: "dca smart fear greed backtest" });
    out.push({ kind: "tool", id: "calc:mcap", label: T("Vốn hoá mục tiêu (MarketCapOf)"), sub: T("Công cụ"), key: "mcap fdv marketcapof von hoa" });
    out.push({ kind: "tool", id: "calc:avg", label: T("Tính trung bình giá (Avg Down)"), sub: T("Công cụ"), key: "avg down trung binh gia" });
    out.push({ kind: "tool", id: "calc:il", label: T("Tính Impermanent Loss (LP DEX)"), sub: T("Công cụ"), key: "il impermanent loss lp" });
    out.push({ kind: "tool", id: "alerts", label: T("Cảnh báo giá, Funding & Tín hiệu"), sub: T("Công cụ"), key: "alert canh bao funding" });
    return out;
  }

  function search(raw) {
    const s = String(raw || "").trim().toLowerCase();
    const res = [];
    const seen = new Set();
    const addCoin = (sym, name) => {
      if (!sym || seen.has(sym)) return;
      seen.add(sym);
      if (!s || sym.toLowerCase().includes(s) || (name || "").toLowerCase().includes(s)) {
        res.push({ kind: "coin", id: sym, label: sym, sub: name || "Binance", exact: sym.toLowerCase() === s ? 1 : 0 });
      }
    };
    Watch.all().forEach(c => addCoin(c, Coins.name(c)));
    Coins.list().forEach(g => addCoin(g.sym, g.name));
    Coins.spotBases().forEach(c => addCoin(c, Coins.name(c)));
    res.sort((a, b) => (b.exact || 0) - (a.exact || 0));
    const coins = res.slice(0, s ? 12 : 8);
    const acts = actions().filter(a => !s || a.label.toLowerCase().includes(s) || a.key.toLowerCase().includes(s)).slice(0, 10);
    return s ? [...coins, ...acts] : [...acts.slice(0, 6), ...coins];
  }

  function run(it) {
    if (!it) return;
    $("toolDlg").close();
    if (it.kind === "coin") { Board.select(it.id, true); return; }
    if (it.kind === "tab") { Board.setTab(it.id); return; }
    if (it.id === "alerts") { PersonalUI.openAlerts(Board.state().sel); return; }
    if (it.id === "pf:csv") { TxCsvImport.open(() => PortfolioDlg.open("journal", Board.state().sel)); return; }
    if (it.id === "fut:options") { FuturesPanel.setMode("options"); Board.setTab("futures"); return; }
    if (it.id === "pip") { FloatingWin.open(); return; }
    if (it.id.startsWith("pf:")) { PortfolioDlg.open(it.id.slice(3), Board.state().sel); return; }
    if (it.id.startsWith("calc:")) { CalcUI.open(Board.state().sel, it.id.slice(5)); return; }
  }

  function paintList() {
    items = search(q);
    idx = Math.max(0, Math.min(idx, Math.max(0, items.length - 1)));
    const box = $("cmdList"); if (!box) return;
    box.innerHTML = items.length ? items.map((it, i) => `<button class="cmd-it${i === idx ? " on" : ""}" data-cmd-i="${i}">`
      + `<span class="badge">${e(it.kind === "coin" ? "Coin" : it.kind === "tab" ? "Tab" : "Tool")}</span>`
      + `<b>${e(it.label)}</b><span class="muted">${e(it.sub)}</span></button>`).join("")
      : `<p class="muted pad">${e(T("Không tìm thấy kết quả."))}</p>`;
  }

  function open() {
    const dlg = $("toolDlg");
    q = ""; idx = 0;
    dlg.dataset.kind = "cmd";
    dlg.innerHTML = `<div class="dlg-head"><b>⌘ ${e(T("Tìm nhanh (Ctrl+K)"))}</b><button data-cmd="close">✕</button></div>`
      + `<div class="dlg-body"><input type="search" id="cmdIn" class="cmd-in" placeholder="${e(T("Gõ mã coin, tên tab hoặc công cụ…"))}" autocomplete="off" spellcheck="false">`
      + `<div id="cmdList" class="cmd-list"></div></div>`;
    paintList();
    if (!dlg.open) dlg.showModal();
    $("cmdIn").focus();
  }

  function init() {
    const btn = $("cmdBtn");
    if (btn) btn.onclick = open;
    const dlg = $("toolDlg");
    dlg.addEventListener("input", ev => { if (dlg.dataset.kind === "cmd" && ev.target.id === "cmdIn") { q = ev.target.value; idx = 0; paintList(); } });
    dlg.addEventListener("click", ev => {
      if (dlg.dataset.kind !== "cmd") return;
      if (ev.target.closest("[data-cmd=close]")) { dlg.close(); return; }
      const b = ev.target.closest("[data-cmd-i]");
      if (b) run(items[+b.dataset.cmdI]);
    });
    dlg.addEventListener("keydown", ev => {
      if (dlg.dataset.kind !== "cmd") return;
      if (ev.key === "ArrowDown") { ev.preventDefault(); idx = Math.min(items.length - 1, idx + 1); paintList(); }
      else if (ev.key === "ArrowUp") { ev.preventDefault(); idx = Math.max(0, idx - 1); paintList(); }
      else if (ev.key === "Enter") { ev.preventDefault(); run(items[idx]); }
    });
    document.addEventListener("keydown", ev => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); open(); }
      else if (ev.key === "/" && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.target.closest("input, select, textarea, dialog")) { ev.preventDefault(); open(); }
    });
  }

  return { init, open };
})();

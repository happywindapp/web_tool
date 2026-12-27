// DOM wiring: tabs, toolbar options, add / filter box, share / undo, CSV, keyboard, status footer, language switch, start-up.
const Controls = (() => {
  let msg = null, msgTimer = 0, sugItems = [], sugIdx = -1;
  const PHASE = { pre: "Chưa mở cửa", ato: "Phiên ATO", open: "Khớp lệnh liên tục", break: "Nghỉ trưa", atc: "Phiên ATC", plo: "Sau giờ (PLO)", closed: "Đóng cửa", holiday: "Nghỉ lễ" };
  const tabLabel = id => { if (id.startsWith("icb:")) return Market.sectorName(id.slice(4), I18n.lang); const t = Board.TABS.find(x => x.id === id); return t && t.label ? T(t.label) : id; };

  function say(cls, key, params) {
    msg = { cls, key, params };
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => { msg = null; status(); }, 8000);
    status();
  }

  function status() {
    const S = Board.state(), o = Board.getOpts(), out = [];
    const ph = QuoteModel.phase(), hol = ph === "holiday" ? QuoteModel.holiday() : "";
    $("phase").textContent = hol ? `${T("Nghỉ lễ")}: ${T(hol)}` : T(PHASE[ph]);
    $("phase").className = "badge " + (QuoteModel.isLive(ph) ? "live" : "");
    if (S.error) out.push(`<span class="bad">${Dom.esc(T("Mất kết nối tới VPS — đang thử lại…"))}</span>`);
    else if (S.at) out.push(`<span>${Dom.esc(T("Cập nhật lúc {t}", { t: S.at.toLocaleTimeString("vi-VN", { hour12: false }) }))}</span>`);
    out.push(`<span class="muted">${Dom.esc(o.rate === "off" ? Alerts.symbols().length ? T("Đã tạm dừng cập nhật, cảnh báo vẫn kiểm mỗi 60s") : T("Đã tạm dừng cập nhật") : QuoteModel.isLive(ph) ? T("Làm mới mỗi {n}s", { n: Math.max(+o.rate || 5, MarketTabs.is(S.tab) ? 30 : 0) }) : T("Ngoài giờ giao dịch: làm mới mỗi 60s"))}</span>`);
    if (S.bad.length) out.push(`<span class="warn">${Dom.esc(T("Bỏ qua (không phải mã CK): {list}", { list: S.bad.join(", ") }))}</span>`);
    if (S.missing.length) out.push(`<span class="warn">${Dom.esc(T("Không có dữ liệu cho {n} mã: {list}", { n: S.missing.length, list: S.missing.join(", ") }))}</span>`
      + ` <button id="dropMissing">${Dom.esc(T("Bỏ các mã này khỏi danh mục"))}</button>`);
    if (msg) out.push(`<span class="${msg.cls}">${Dom.esc(T(msg.key, msg.params))}</span>`);
    $("status").innerHTML = out.join(" · ");
    $("undo").hidden = !Watch.hasBackup();
  }

  const sectorOptions = () => { const s = Market.sectors(); return s ? s.levels[2].map(x => [x.code, I18n.lang === "en" && x.en ? x.en : x.vi]).sort((a, b) => a[1].localeCompare(b[1]))
    .map(([c, n]) => `<option value="icb:${Dom.esc(c)}">${Dom.esc(n)}</option>`).join("") : ""; };
  function buildTabs() {
    $("tabs").innerHTML = Board.tabs().map(t => `<button data-tab="${t.id}">${Dom.esc(tabLabel(t.id))}</button>`).join("")
      + `<select id="moreTabs" title="${Dom.esc(T("Rổ chỉ số khác"))}"><option value="">${Dom.esc(T("Rổ khác…"))}</option>${Board.MORE.map(k => `<option>${k}</option>`).join("")}</select>`
      + `<select id="sectorTabs" title="${Dom.esc(T("Bảng giá theo ngành ICB"))}"><option value="">${Dom.esc(T("Ngành…"))}</option>${sectorOptions()}</select>`;
    tabChanged(Board.state().tab);
  }
  function tabChanged(tab) {
    $("tabs").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
    const more = $("moreTabs");
    more.value = Board.MORE.includes(tab) ? tab : "";
    more.classList.toggle("on", !!more.value);
    const sec = $("sectorTabs");
    sec.value = tab.startsWith("icb:") ? tab : "";
    sec.classList.toggle("on", !!sec.value);
    $("boardTitle").textContent = tabLabel(tab);
  }
  const count = (n, total) => { $("count").textContent = n === total ? T("{n} mã", { n }) : T("{n} / {total} mã", { n, total }); };

  const optEls = () => [...document.querySelectorAll("[data-opt]")];
  const readOpts = () => Object.fromEntries(optEls().map(el => [el.id, el.type === "checkbox" ? el.checked : el.value]));
  // Values from share links / storage are untrusted: known controls only, booleans for checkboxes, existing <option>s.
  function writeOpts(o = {}) {
    for (const el of optEls()) {
      if (!Object.hasOwn(o, el.id)) continue;
      const v = o[el.id];
      if (el.type === "checkbox") el.checked = v === true;
      else if (typeof v === "string" && [...el.options].some(x => x.value === v)) el.value = v;
    }
    return readOpts();
  }

  function addFromBox() {
    const r = WatchParse.parse($("q").value);
    Board.setBad(r.bad);
    if (!r.symbols.length) { say(r.bad.length ? "warn" : "muted", "Gõ mã chứng khoán, cách nhau bằng dấu phẩy hoặc khoảng trắng (vd: VNM, FPT)."); return; }
    const fresh = Watch.add(r.symbols);
    $("q").value = ""; Board.setFilter("");
    if (fresh.length) say("good", "✔ Đã thêm {n} mã vào danh mục.", { n: fresh.length });
    else say("muted", "Các mã này đã có trong danh mục.");
  }

  function exportCsv() {
    const S = Board.state(), o = Board.getOpts(), cols = BoardCols.visible(o);
    const cell = v => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    const head = cols.map(c => (c.g ? T(c.g) + " " : "") + T(c.h, { n: c.n }));
    const lines = BoardView.order().map(s => S.quotes.get(s)).filter(Boolean).map(q => BoardCols.rowCells(q, o).map(c => cell(c.t)).join(","));
    if (!lines.length) { say("warn", "Bảng đang trống."); return; }
    Dom.download(String.fromCharCode(0xfeff) + [head.map(cell).join(","), ...lines].join("\r\n"), `${T("bang-gia")}-${S.tab}-${QuoteModel.vnDate()}.csv`, "text/csv;charset=utf-8");
  }

  function moveSelection(step) {
    const order = BoardView.order(), i = order.indexOf(Board.state().sel);
    const next = order[Math.max(0, Math.min(order.length - 1, i + step))];
    if (next) Board.select(next, false);
  }

  function hideSuggest() {
    sugItems = []; sugIdx = -1;
    const box = $("qSuggest");
    if (box) { box.hidden = true; box.innerHTML = ""; }
  }

  function renderSuggest(val) {
    const box = $("qSuggest");
    if (!box) return;
    const raw = String(val || "").trim();
    // Only autocomplete single query phrases (multi-ticker paste like "VNM, FPT" stays for ★ Add).
    if (!raw || /[,;|]/.test(raw) || !Universe.ready()) { hideSuggest(); return; }
    sugItems = Universe.search(raw, I18n.lang, 10);
    sugIdx = -1;
    if (!sugItems.length) { hideSuggest(); return; }
    box.innerHTML = sugItems.map((it, i) => `<div class="q-item" data-idx="${i}" data-sym="${Dom.esc(it.sym)}">`
      + `<b>${Dom.esc(it.sym)}</b> <span class="badge">${Dom.esc(it.ex)}</span> <span class="q-nm">${Dom.esc(it.name)}</span>`
      + `<button type="button" class="star${Watch.has(it.sym) ? " on" : ""}" data-qstar="${Dom.esc(it.sym)}" title="${Dom.esc(T("Thêm / bỏ khỏi danh mục"))}">${Watch.has(it.sym) ? "★" : "☆"}</button></div>`).join("");
    box.hidden = false;
    const r = $("q").getBoundingClientRect();
    box.style.top = `${r.bottom + 4}px`;
    box.style.left = `${Math.max(8, Math.min(r.left, innerWidth - Math.min(360, innerWidth - 16) - 8))}px`;
  }

  function highlightSuggest(next) {
    if (!sugItems.length) return;
    sugIdx = (next + sugItems.length) % sugItems.length;
    $("qSuggest")?.querySelectorAll(".q-item").forEach((el, i) => el.classList.toggle("on", i === sugIdx));
  }

  function pickSuggest(sym) {
    hideSuggest();
    $("q").value = "";
    Board.setFilter("");
    Board.selectAny(sym);
  }

  function wire() {
    $("tabs").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b) { Board.setBad([]); Board.setTab(b.dataset.tab); } });
    $("tabs").addEventListener("change", e => { if ((e.target.id === "moreTabs" || e.target.id === "sectorTabs") && e.target.value) { Board.setBad([]); Board.setTab(e.target.value); } });
    $("q").oninput = e => { Board.setFilter(e.target.value); renderSuggest(e.target.value); };
    $("q").onkeydown = e => {
      if (e.key === "ArrowDown" && sugItems.length) { e.preventDefault(); highlightSuggest(sugIdx + 1); return; }
      if (e.key === "ArrowUp" && sugItems.length) { e.preventDefault(); highlightSuggest(sugIdx <= 0 ? sugItems.length - 1 : sugIdx - 1); return; }
      if (e.key === "Escape") { hideSuggest(); return; }
      if (e.key === "Enter") {
        e.preventDefault();
        if (sugIdx >= 0 && sugItems[sugIdx]) pickSuggest(sugItems[sugIdx].sym);
        else { hideSuggest(); addFromBox(); }
      }
    };
    $("qSuggest")?.addEventListener("mousedown", e => {
      const st = e.target.closest("[data-qstar]");
      if (st) { e.preventDefault(); Watch.toggle(st.dataset.qstar); renderSuggest($("q").value); return; }
      const item = e.target.closest(".q-item[data-sym]");
      if (item) { e.preventDefault(); pickSuggest(item.dataset.sym); }
    });
    document.addEventListener("click", e => { if (!e.target.closest(".q-wrap")) hideSuggest(); });
    $("add").onclick = () => { hideSuggest(); addFromBox(); };
    $("refreshNow")?.addEventListener("click", () => { Board.tick(); say("muted", "Đang cập nhật dữ liệu…"); });
    $("cwFilter")?.addEventListener("change", e => { if (e.target.dataset.cwf) Board.setCwFilter(e.target.dataset.cwf, e.target.value); });
    $("cwFilter")?.addEventListener("click", e => { const b = e.target.closest("[data-cwf='reset']"); if (b) Board.setCwFilter("reset", ""); });
    $("share").onclick = () => ShareDemo.copyLink(Board.payload(), say);
    $("undo").onclick = () => { Watch.undo(); Board.setBad([]); Board.setTab("watch"); };
    $("csv").onclick = exportCsv;
    document.addEventListener("change", e => { if (e.target.matches("[data-opt]")) Board.setOpts(readOpts()); });
    $("board").addEventListener("dblclick", e => { const tr = e.target.closest("tr[data-sym]"); if (tr && !e.target.closest("button")) { Board.select(tr.dataset.sym, false); ChartCtl.openDialog(); } });
    $("status").addEventListener("click", e => { if (e.target.id === "dropMissing") Watch.remove(Board.state().missing); });
    $("detail").addEventListener("change", e => {
      if (e.target.id === "dWhale") DetailView.setWhale(e.target.value);
    });
    $("detail").addEventListener("click", e => {
      const S = Board.state();
      if (e.target.id === "dStar" && S.sel) Watch.toggle(S.sel);
      if (e.target.id === "dReload" && S.sel) Board.loadTrades(S.sel);
      if (e.target.id === "dChart") ChartCtl.openDialog();
      if (e.target.id === "dAlert" && S.sel) AlertsUI.open(S.sel);
    });
    document.addEventListener("keydown", e => {
      if (document.querySelector("dialog[open]")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("q").focus(); $("q").select(); return; }
      if (e.target.closest("input, select, textarea") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); $("q").focus(); $("q").select(); return; }
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !MarketTabs.is(Board.state().tab) && BoardView.order().length) { e.preventDefault(); moveSelection(e.key === "ArrowDown" ? 1 : -1); }
    });
    addEventListener("hashchange", async () => { if (SampleLedger.on && location.hash.length > 1) location.reload(); else if (location.hash) Board.applyIncoming(await ShareDemo.readIncoming(Board.TAB_IDS)); });
    I18n.onChange(() => { buildTabs(); IndexStrip.render(); Board.draw(true); status(); });
  }

  // Called at start and again by each poll until it succeeds.
  let directoryBusy = false;
  function loadDirectory() {
    if (directoryBusy) return;
    directoryBusy = true;
    Universe.load().then(() => { buildTabs(); if (Board.gone(Board.state().tab)) Board.setTab(Board.state().tab); else { IndexStrip.render(); MarketTabs.rebuild(); Board.draw(true); } }, e => console.warn("start - load symbol directory fail", e)).finally(() => { directoryBusy = false; });
  }

  async function start() {
    I18n.init();
    // Price boards are read on dark backgrounds → dark unless the viewer already picked a theme.
    ThemePicker.bind($("theme"), { get: (k, d) => Prefs.get(k, k === "theme" && d === "auto" ? "dark" : d), set: Prefs.set });
    BoardView.init($("board"), { name: s => Universe.name(s, I18n.lang), onSelect: Board.select, onStar: s => Watch.toggle(s), onMove: (a, b) => Watch.move(a, b), onSort: () => Board.draw(true) });
    IndexStrip.init($("indices"));
    DetailView.init($("dHead"), $("dOverview"), $("dBottom"));
    ChartCtl.init();
    DetailTabs.init();
    Board.setOpts(writeOpts(Prefs.get("opts", {})), false);
    const savedTab = Prefs.get("tab", "watch");
    Board.state().tab = typeof savedTab === "string" && Board.validTab(savedTab) ? savedTab : "watch";
    buildTabs();
    wire();
    MarketTabs.init();
    PersonalUI.init();
    AlertsUI.init();
    CalDlg.init();
    RecapDlg.init();
    Portfolio.init();
    CompareUI.init();
    CorrelationUI.init();
    WatchIO.init();
    Market.onChange(() => { if (Market.sectors() && !$("sectorTabs").querySelector('[value^="icb:"]')) buildTabs(); });
    Market.sectorsLoad().catch(e => console.warn("start - load ICB sectors fail", e));
    loadDirectory();
    const incoming = await ShareDemo.readIncoming(Board.TAB_IDS);
    if (!Board.applyIncoming(incoming)) Board.setTab(Board.state().tab);
    if (SampleLedger.on) {
      $("previewBar").hidden = false;
      $("previewExit").onclick = () => location.reload();
      PortfolioDlg.open({ view: "hold" });
    }
  }

  return { start, loadDirectory, say, status, tabChanged, count, writeOpts, phaseLabel: () => T(PHASE[QuoteModel.phase()]) };
})();

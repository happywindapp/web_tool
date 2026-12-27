// 📋 session recap dialog: loads every source on its own, shows blocks as they arrive, copies them as text or prints them.
const RecapDlg = (() => {
  const e = s => Dom.esc(s ?? ""), dlg = () => $("toolDlg"), isOpen = () => dlg().open && dlg().dataset.kind === "recap";
  let data = null, hide = true, seq = 0;

  // Snapshot of the clock: the label must keep matching the numbers however long the dialog stays open.
  function clock() {
    const session = PtStore.session(), next = TradingDays.addTradingDays(session, 1), iso = QuoteModel.vnIso();
    return { when: { session, today: iso, phase: QuoteModel.phase(), time: new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16) }, next: next == null ? iso : TradingDays.toIso(next) };
  }

  // When the whole market fails, the holdings are still fetched on their own.
  async function loadQuotes(d) {
    const own = Portfolio.symbols();
    try { return await nonEmpty(Market.allSymbols().then(syms => Feed.quotes([...new Set([...syms, ...own])]))); }
    catch (err) {
      if (own.length) d.ownQuotes = await Feed.quotes(own).catch(e2 => { console.warn("RecapDlg.loadQuotes - get holdings quotes fail", e2); return null; });
      throw err;
    }
  }
  async function loadEvents(d) {
    const after = TradingDays.addTradingDays(d.next, 1), to = after == null ? d.next : TradingDays.toIso(after);
    const [vi, en] = await Promise.all([Finfo.eventsBetween(d.when.session, to, "VN"), I18n.lang === "en" ? Finfo.eventsBetween(d.when.session, to, "EN_GB").catch(err => { console.warn("RecapDlg.loadEvents - get English events fail", err); return { data: [] }; }) : { data: [] }]);
    return CalRows.build(vi.data, en.data);
  }
  async function loadPutThrough(d) {
    await PtStore.load(true);
    if (PtStore.failed() || PtStore.session() !== d.when.session) throw new Error("no put-through list for the session");
    return PtStore.all();
  }
  async function loadEarnings(d) {
    const q = Earnings.current(d.when.today, Earnings.quarters(d.when.today)), raw = await Finfo.quarterProfit(q, Earnings.yearBefore(q));
    if (!raw.length) throw new Error("empty reply");
    return { quarter: Earnings.label(q), rows: Earnings.build(raw, q).rows };
  }
  const nonEmpty = p => p.then(r => { if (!r.length) throw new Error("empty reply"); return r; });

  function load() {
    const my = ++seq, d = data = clock();
    const jobs = { idx: () => nonEmpty(Feed.indices()), quotes: () => loadQuotes(d), sectors: Market.sectorsLoad, ratios: Market.ratiosAll, events: () => loadEvents(d), pt: () => loadPutThrough(d), earn: () => loadEarnings(d),
      foreign: () => Recap.live(d.when) ? Promise.resolve([]) : Finfo.foreignsSince(d.when.session), prop: () => Finfo.proprietarySince(PtStore.before(d.when.session, 3)) };
    for (const [k, run] of Object.entries(jobs)) run().then(v => { d[k] = v; }, err => { console.warn("RecapDlg.load - source fail", k, err); d[k] = null; }).then(() => { if (my === seq && isOpen()) render(); });
    render();
  }

  // Holdings, alerts and names are read at drawing time so they follow the ledger and the UI language.
  function blocks() {
    const vnDay = at => QuoteModel.vnIso(new Date(at)), got = data.quotes || data.ownQuotes, quotes = got && new Map(got.map(q => [q.sym, q])), heldCount = Portfolio.count();
    return Recap.build({ ...data, hasHnx: Universe.floors().includes("HNX"), sectorName: c => Market.sectorName(c, I18n.lang), heldCount, held: quotes && heldCount ? Portfolio.summary(quotes) : null, fmtVnd: Portfolio.fmtSignedVnd,
      mine: new Set([...Portfolio.symbols(), ...Watch.all()]), alerts: AlertLog.all().filter(a => vnDay(a.at) === data.when.session).map(a => ({ sym: a.sym, text: AlertsUI.label(a) })) }, { hide });
  }
  const pending = () => Recap.SOURCES.filter(k => data[k] === undefined);

  const lineHtml = l => l.warn ? `<p class="rc-line warn">⚠ ${e(l.warn)}</p>` : `<p class="rc-line">${l.label ? `<b>${e(l.label)}</b>` : ""}<span>${l.items.map(i => `<span class="rc-item ${i.tone}">${e(i.text)}</span>`).join(" ")}</span></p>`;
  const blockHtml = b => `<section class="rc-block"><h3>${e(b.title)}${b.note ? ` <small>${e(b.note)}</small>` : ""}</h3>${b.lines.map(lineHtml).join("")}${b.loading ? `<p class="rc-line muted">${e(T("Đang tải…"))}</p>` : ""}</section>`;

  // Buttons and the status line stay in place while sources arrive; only the figures below them are redrawn.
  function shell() {
    dlg().innerHTML = `<div class="dlg-head"><b>📋 ${e(T("Tóm tắt phiên"))}</b><button data-x="close" title="${e(T("Đóng (Esc)"))}">✕</button></div>`
      + `<div class="cbar"><button class="main" data-rc="copy">⧉ ${e(T("Chép văn bản"))}</button><button data-rc="print">🖨 ${e(T("In / lưu PDF"))}</button><button data-rc="reload">↻ ${e(T("Tải lại số mới"))}</button>`
      + `<label class="chk" title="${e(T("Bật: cả màn hình, văn bản chép và bản in chỉ có %, không có số tiền của bạn"))}"><input type="checkbox" data-rc="hide"${hide ? " checked" : ""}>${e(T("Ẩn số tiền"))}</label><span class="muted" role="status"></span></div>`
      + `<div class="rc-body"></div><p class="muted pad">${e(T("Nguồn: VPS, VNDirect (không chính thức). Không phải khuyến nghị đầu tư."))}</p>`;
  }
  const say = text => { dlg().querySelector("[role=status]").textContent = text; };
  function progress() {
    const wait = pending().length, p = data.ratios === undefined ? Market.progress() : null;
    say(wait ? T("Đang tải {n} nguồn dữ liệu…", { n: wait }) + (p ? ` ${T("vốn hoá {d}/{n}", { d: p.done, n: p.total })}` : "") : "");
  }
  function render() {
    const top = dlg().scrollTop, wait = pending().length > 0;
    for (const k of ["copy", "print"]) dlg().querySelector(`[data-rc=${k}]`).disabled = wait;
    dlg().querySelector(".rc-body").innerHTML = `<p class="rc-when">${e(Recap.when(data.when))}</p>${blocks().map(blockHtml).join("")}`;
    dlg().scrollTop = top;
    progress();
  }

  async function copy() {
    const ok = await Dom.copy(Recap.text(data.when, blocks()));
    if (isOpen()) say(ok ? T("✔ Đã chép bản tóm tắt.") : T("Trình duyệt không cho chép — hãy dùng In / lưu PDF."));
  }

  // The page prints #recapPrint alone while the class is set; it is refilled before every print so it never shows older options.
  function fillPrint() {
    const on = isOpen();
    document.documentElement.classList.toggle("print-recap", on);
    $("recapPrint").innerHTML = on ? `<h2>${e(T("Tóm tắt phiên"))}</h2><p class="rc-when">${e(Recap.when(data.when))}</p>${blocks().filter(b => !b.empty).map(blockHtml).join("")}<p class="muted">${e(T("Nguồn: VPS, VNDirect (không chính thức). Không phải khuyến nghị đầu tư."))}</p>` : "";
  }

  function open() {
    dlg().dataset.kind = "recap"; hide = true;
    shell();
    load();
    if (!dlg().open) dlg().showModal();
    dlg().scrollTop = 0;
  }

  function init() {
    $("recapBtn").onclick = open;
    addEventListener("beforeprint", fillPrint);
    dlg().addEventListener("close", fillPrint);
    dlg().addEventListener("click", ev => {
      const a = isOpen() && ev.target.closest("button[data-rc]")?.dataset.rc;
      if (a === "copy") copy();
      if (a === "print") { fillPrint(); print(); }
      if (a === "reload") load();
    });
    dlg().addEventListener("change", ev => { if (isOpen() && ev.target.dataset.rc === "hide") { hide = ev.target.checked; $("recapPrint").innerHTML = ""; render(); } });
    Market.onChange(() => { if (isOpen() && data.ratios === undefined) progress(); });
    I18n.onChange(() => { if (isOpen()) { shell(); load(); } });
  }
  return { init, open };
})();

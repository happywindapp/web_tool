// Side-by-side fundamental & valuation comparison dialog for 2–4 tickers (reuses Finfo, ValTab, OverviewExtra).
const CompareUI = (() => {
  const MAX = 4, e = s => Dom.esc(s ?? "");
  let syms = [], cache = new Map(), busy = false, seq = 0;
  const dlg = () => $("toolDlg");
  const num = (v, d = 2) => Number.isFinite(v) ? Fmt.en(v, d) : "—";
  const pct = (v, d = 1) => Number.isFinite(v) ? Fmt.en(v, d) + "%" : "—";
  const spct = (v, d = 1) => Number.isFinite(v) ? Fmt.signed(v, d) + "%" : "—";

  function defaultPeers(base) {
    const out = base ? [base] : [];
    const sec = Market.sectors(), r = Market.ratios();
    if (base && sec) {
      const g = sec.of.get(base);
      const grp = g ? [3, 2].map(l => sec.levels[l].find(x => x.code === g[l])).find(x => x && x.codes.length >= 2) : null;
      const list = grp ? grp.codes : [];
      const sorted = list.filter(s => s !== base).sort((a, b) => (r?.get(b)?.mcap || 0) - (r?.get(a)?.mcap || 0));
      for (const s of sorted) if (out.length < 3) out.push(s);
    }
    for (const s of Watch.all()) if (!out.includes(s) && out.length < 3) out.push(s);
    return out.slice(0, MAX);
  }

  async function loadOne(s) {
    if (cache.has(s)) return cache.get(s);
    // VNDirect has no ratios or valuation for bonds; an empty valuation would score 0/30.
    if (WatchParse.isBond(s)) return { sym: s, r: {}, val: null, extra: null };
    const safe = p => p.catch(() => null);
    const [r, val, extra] = await Promise.all([safe(Finfo.ratios(s)), safe(ValTab.load(s)), safe(OverviewExtra.load(s))]);
    const res = { sym: s, r: r || {}, val, extra };
    cache.set(s, res);
    return res;
  }

  function metricsOf(item, q) {
    const r = item.r, price = q ? (q.last || q.ref) : 0;
    const c = item.val && price ? ValTab.compute(item.val, price) : null;
    const snowTot = c && Array.isArray(c.dims) ? c.dims.reduce((a, b) => a + (b.score || 0), 0) : null;
    const perf = item.extra?.perf || {};
    return {
      price: price || null, pct: q && q.last ? q.pct : null,
      mcap: Number.isFinite(r.MARKETCAP) ? r.MARKETCAP / 1e9 : null,
      pe: Number.isFinite(r.PRICE_TO_EARNINGS) ? r.PRICE_TO_EARNINGS : null,
      pb: Number.isFinite(r.PRICE_TO_BOOK) ? r.PRICE_TO_BOOK : null,
      ps: Number.isFinite(r.PRICE_TO_SALES) ? r.PRICE_TO_SALES : null,
      fairAvg: c?.fair?.average ?? null, fairUp: c?.fair?.upside ?? null,
      pePct: c?.band?.pe?.percentile ?? null,
      roe: Number.isFinite(r.ROAE_TR_AVG5Q) ? r.ROAE_TR_AVG5Q * 100 : null,
      roa: Number.isFinite(r.ROAA_TR_AVG5Q) ? r.ROAA_TR_AVG5Q * 100 : null,
      roic: Number.isFinite(r.ROIC_TR_AVG5Q) ? r.ROIC_TR_AVG5Q * 100 : null,
      dy: Number.isFinite(r.DIVIDEND_YIELD) ? r.DIVIDEND_YIELD * 100 : null,
      snow: snowTot,
      pio: c?.pio?.score ?? null,
      alt: c?.alt?.z ?? null,
      p1m: perf["1M"] ?? null, pYtd: perf.YTD ?? null, p1y: perf["1Y"] ?? null, p3y: perf["3Y"] ?? null,
    };
  }

  // best: "hi" = highest value wins, "lo" = lowest positive value wins, null = no highlight.
  const ROWS = [
    ["Giá (nghìn đ)", "price", (v, s) => v ? Fmt.priceFor(s, v) : "—", null],
    ["% hôm nay", "pct", v => spct(v, 2), "hi"],
    ["Vốn hoá (tỷ)", "mcap", v => num(v, 0), "hi"],
    ["P/E", "pe", v => num(v), "lo"],
    ["P/B", "pb", v => num(v), "lo"],
    ["P/S", "ps", v => num(v), "lo"],
    ["Giá hợp lý TB", "fairAvg", v => v ? Fmt.price(v) : "—", null],
    ["Tiềm năng định giá", "fairUp", v => spct(v, 1), "hi"],
    ["Phân vị P/E 5 năm", "pePct", v => pct(v, 0), "lo"],
    ["ROE", "roe", v => pct(v, 1), "hi"],
    ["ROA", "roa", v => pct(v, 1), "hi"],
    ["ROIC", "roic", v => pct(v, 1), "hi"],
    ["Tỷ suất cổ tức", "dy", v => pct(v, 1), "hi"],
    ["Điểm Snowflake (/30)", "snow", v => Number.isFinite(v) ? `${v}/30` : "—", "hi"],
    ["Piotroski F-Score (/9)", "pio", v => Number.isFinite(v) ? `${v}/9` : "—", "hi"],
    ["Altman Z-Score", "alt", v => num(v), "hi"],
    ["Hiệu suất 1 tháng", "p1m", v => spct(v, 1), "hi"],
    ["Hiệu suất YTD", "pYtd", v => spct(v, 1), "hi"],
    ["Hiệu suất 1 năm", "p1y", v => spct(v, 1), "hi"],
    ["Hiệu suất 3 năm", "p3y", v => spct(v, 1), "hi"],
  ];

  function render(items, qMap) {
    const head = `<div class="dlg-head"><b>⚖ ${e(T("So sánh mã song song"))}</b><button data-x="close" title="${e(T("Đóng (Esc)"))}">✕</button></div>`
      + `<div class="cbar"><input type="text" id="cmpSyms" value="${e(syms.join(", "))}" placeholder="VCB, MBB, ACB, TCB" spellcheck="false" autocomplete="off">`
      + `<button class="main" data-x="runCmp">${e(T("So sánh"))}</button>`
      + `<span class="muted">${e(T("Tối đa {n} mã, cách nhau bằng dấu phẩy.", { n: MAX }))}</span></div>`;
    if (busy) { dlg().innerHTML = head + `<p class="mk-progress">${e(T("Đang tải dữ liệu so sánh…"))}</p>`; return; }
    if (!items || items.length < 2) { dlg().innerHTML = head + `<p class="muted pad">${e(T("Nhập từ 2 đến 4 mã để so sánh các chỉ số định giá, sinh lời và hiệu suất."))}</p>`; return; }
    const ms = items.map(it => metricsOf(it, qMap.get(it.sym)));
    const cols = items.map(it => `<th data-sym="${e(it.sym)}" class="so" title="${e(Universe.name(it.sym, I18n.lang))}"><b>${e(it.sym)}</b></th>`).join("");
    const body = ROWS.map(([label, k, fmt, best]) => {
      const vals = ms.map(m => m[k]);
      const valid = vals.filter(v => Number.isFinite(v) && (best !== "lo" || v > 0));
      const win = best && valid.length >= 2 ? (best === "hi" ? Math.max(...valid) : Math.min(...valid)) : null;
      const tds = vals.map((v, i) => {
        const isWin = win != null && v === win;
        const cls = isWin ? "cmp-best" : (k === "pct" || k === "fairUp" || k.startsWith("p1") || k === "pYtd" || k === "p3y") && Number.isFinite(v) ? (v > 0 ? "up" : v < 0 ? "down" : "") : "";
        return `<td class="${cls}">${e(fmt(v, items[i].sym))}</td>`;
      }).join("");
      return `<tr><th>${e(T(label))}</th>${tds}</tr>`;
    }).join("");
    dlg().innerHTML = head + `<div class="fscroll"><table class="dtable num cmp-tbl"><thead><tr><th>${e(T("Chỉ tiêu"))}</th>${cols}</tr></thead><tbody>${body}</tbody></table></div>`
      + `<p class="muted pad">${e(T("Ô tô sáng là mức nổi trội nhất trong nhóm đang so sánh. Bấm tên mã ở tiêu đề cột để mở chi tiết."))}</p>`;
  }

  async function run(list) {
    const my = ++seq;
    syms = WatchParse.clean(list, MAX);
    if (syms.length < 2) { busy = false; render([], new Map()); return; }
    busy = true; render([], new Map());
    try {
      const qMap = new Map(Board.state().quotes);
      const missing = syms.filter(s => !qMap.has(s));
      const [items, extraQs] = await Promise.all([Promise.all(syms.map(loadOne)), missing.length ? Feed.quotes(missing).catch(() => []) : []]);
      if (my !== seq || dlg().dataset.kind !== "compare") return;
      for (const q of extraQs) qMap.set(q.sym, q);
      busy = false;
      render(items, qMap);
    } catch (err) {
      console.warn("CompareUI.run - fail", err);
      if (my !== seq) return;
      busy = false;
      dlg().innerHTML += `<p class="bad pad">${e(T("Không tải được dữ liệu so sánh. Thử lại sau."))}</p>`;
    }
  }

  function open(baseSym) {
    dlg().dataset.kind = "compare";
    if (!dlg().open) dlg().showModal();
    const list = baseSym ? defaultPeers(baseSym) : (syms.length >= 2 ? syms : defaultPeers(Board.state().sel));
    run(list);
  }

  function init() {
    const btn = $("cmpBtn");
    if (btn) btn.onclick = () => open(Board.state().sel);
    dlg().addEventListener("click", ev => {
      if (dlg().dataset.kind !== "compare") return;
      const b = ev.target.closest("button[data-x]");
      if (b && b.dataset.x === "runCmp") { run(WatchParse.parse($("cmpSyms").value).symbols); return; }
      const th = ev.target.closest("th[data-sym]");
      if (th) { dlg().close(); Board.selectAny(th.dataset.sym); }
    });
    dlg().addEventListener("keydown", ev => {
      if (dlg().dataset.kind === "compare" && ev.target.id === "cmpSyms" && ev.key === "Enter") { ev.preventDefault(); run(WatchParse.parse(ev.target.value).symbols); }
    });
  }

  return { init, open };
})();

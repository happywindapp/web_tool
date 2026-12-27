// "Sức mạnh" tab: tickers ranked by performance vs VNINDEX, leading and lagging sectors, and the VN100 breadth history (BreadthView).
const StrengthView = (() => {
  const PAGE = 100, MINS = [0, 1, 5, 20, 50], FLOORS = ["HOSE", "HNX", "UPCOM"], SCOPES = [["all", "Mọi mã"], ["watch", "★ Danh mục"], ["held", "Đang nắm"]];
  const SECTIONS = [["rank", "Xếp hạng mã"], ["sectors", "Nhóm ngành"], ["breadth", "Độ rộng VN100"]], NAME = { "1M": "1 tháng", "3M": "3 tháng", "6M": "6 tháng", "1Y": "1 năm" };
  const GROUPS = { lead: ["Dẫn dắt", "up"], rise: ["Đang mạnh lên", "ref"], fade: ["Đang yếu đi", "ref"], lag: ["Tụt lại", "down"] };
  const e = s => Dom.esc(s ?? ""), dmy = TradeInput.dmy, tone = v => v > 0 ? "up" : v < 0 ? "down" : "", num = v => Number.isFinite(v) ? `<span class="${tone(v)}">${Fmt.signed(v, 1)}</span>` : "–";
  const listeners = [], changed = () => listeners.forEach(f => f());
  let opt = clean(Prefs.get("strength", null)), shown = PAGE;

  function clean(o) {
    const key = ["sym", "sector", "rs", "value", ...RelStrength.PERIODS.map(p => p[0])].includes(o?.key) ? o.key : "rs";
    return { section: SECTIONS.some(s => s[0] === o?.section) ? o.section : "rank", ex: FLOORS.includes(o?.ex) ? o.ex : "", sector: /^\d{4}$/.test(o?.sector || "") ? o.sector : "", min: MINS.includes(o?.min) ? o.min : 5,
      scope: SCOPES.some(s => s[0] === o?.scope) ? o.scope : "all", abs: o?.abs === true, key, dir: o?.dir === 1 ? 1 : -1 };
  }

  const floor = () => Universe.ready() && Universe.floors().includes(opt.ex) ? opt.ex : "";
  const listed = sym => !Universe.ready() || Universe.has(sym);
  const sector = () => Market.sectorOrder(I18n.lang).has(opt.sector) ? opt.sector : "";
  // Without average values every ticker would fail the liquidity filter.
  const liquid = d => { const min = d.list.some(r => r.value !== null) ? opt.min * 1e9 : 0; return r => listed(r.sym) && (!min || r.value >= min); };

  function rows() {
    const d = PriceMarks.data();
    if (!d) return [];
    const syms = opt.scope === "all" ? null : new Set(opt.scope === "held" ? Portfolio.symbols() : Watch.all()), sec = sector(), ex = floor(), order = Market.sectorOrder(I18n.lang), ok = liquid(d);
    const found = d.list.filter(r => ok(r) && (!syms || syms.has(r.sym)) && (!ex || Universe.exchange(r.sym) === ex) && (!sec || Market.sectorOf(r.sym) === sec));
    const val = { sym: r => r.sym, sector: r => order.get(Market.sectorOf(r.sym)), rs: r => r.rs, value: r => r.value }[opt.key] || (r => r.rel[opt.key]);
    return Earnings.sort(found, val, opt.dir);
  }

  const select = (k, name, items, cur) => `<select data-rs="${k}" aria-label="${e(name)}">${items.map(([v, l]) => `<option value="${e(v)}"${v === cur ? " selected" : ""}>${e(l)}</option>`).join("")}</select>`;
  const minSelect = () => select("min", T("GTGD trung bình 20 phiên từ"), MINS.map(m => [m, m ? T("GTGD ≥ {n} tỷ", { n: m }) : T("Mọi mức GTGD")]), opt.min);

  function rankHtml(d, quotes) {
    const found = rows(), qm = new Map(quotes.map(q => [q.sym, q])), name = c => c ? Market.sectorName(c, I18n.lang) : "", vals = opt.abs ? "perf" : "rel";
    const bar = `<div class="dsec rs-bar">${select("scope", T("Phạm vi mã"), SCOPES.map(([k, l]) => [k, T(l)]), opt.scope)}${select("ex", T("Sàn giao dịch"), [["", T("Mọi sàn")], ...Universe.floors().map(f => [f, f])], floor())}`
      + `${select("sector", T("Ngành"), [["", T("Mọi ngành")], ...[...Market.sectorOrder(I18n.lang).keys()].map(c => [c, name(c)])], sector())}${minSelect()}<label class="chk"><input type="checkbox" data-rs="abs"${opt.abs ? " checked" : ""}>${e(T("Không trừ VNINDEX"))}</label><button data-rs="csv"${found.length ? "" : " disabled"}>⬇ CSV</button></div>`;
    const cols = [["sym", T("Mã")], ["sector", T("Ngành")], ["rs", "RS"], ...d.periods.map(k => [k, T(NAME[k])]), ["value", T("GTGD TB (tỷ)")], ["", T("% hôm nay")]];
    const head = cols.map(([k, l]) => k ? `<th aria-sort="${k !== opt.key ? "none" : opt.dir > 0 ? "ascending" : "descending"}"><button data-rs="sort" data-v="${k}">${e(l)}${k === opt.key ? (opt.dir > 0 ? " ▲" : " ▼") : ""}</button></th>` : `<th>${e(l)}</th>`).join("");
    const row = r => {
      const q = qm.get(r.sym), sec = name(Market.sectorOf(r.sym));
      return `<tr data-sym="${e(r.sym)}" data-dtab-go="overview"><td><b>${e(r.sym)}</b> <span class="muted">${e(Universe.exchange(r.sym))}</span></td><td class="er-sec" title="${e(sec)}">${e(sec) || "–"}</td><td>${r.rs === null ? "–" : `<b class="${r.rs >= 80 ? "up" : r.rs <= 20 ? "down" : ""}">${r.rs}</b>`}</td>`
        + d.periods.map(k => `<td>${num(r[vals][k])}</td>`).join("") + `<td>${r.value === null ? "–" : Fmt.en(r.value / 1e9, r.value < 1e10 ? 1 : 0)}</td><td>${q?.last ? `<span class="${QuoteModel.tone(q.last, q)}">${Fmt.pct(q, q.pct)}</span>` : "–"}</td></tr>`;
    };
    const formula = d.weights.map(([k, w]) => `${w} × ${T(NAME[k])}`).join(" + "), idx = d.periods.map(k => `${T(NAME[k])} ${Fmt.signed(d.index[k], 1)}%`).join(" · ");
    return bar + `<div class="dsec"><b>${e(T("{n} mã khớp", { n: Fmt.en(found.length) }))}</b> <span class="muted">VNINDEX: ${e(idx)}</span></div>`
      + (found.length ? `<div class="fscroll"><table class="dtable num er-table"><thead><tr>${head}</tr></thead><tbody>${found.slice(0, shown).map(row).join("")}</tbody></table></div>` : `<p class="muted pad">${e(T("Không có mã nào khớp bộ lọc."))}</p>`)
      + (found.length > shown ? `<div class="cbar"><button data-rs="more">${e(T("Xem thêm ({n})", { n: found.length - shown }))}</button></div>` : "")
      + `<p class="muted pad">${e(opt.abs ? T("Cột kỳ là % thay đổi giá đã điều chỉnh.") : T("Cột kỳ là % thay đổi giá đã điều chỉnh, trừ đi mức thay đổi của VNINDEX (điểm %)."))} ${e(T("RS là thứ hạng 1–99 trong {n} mã toàn thị trường có đủ các kỳ, theo điểm = {f}. RS 90 nghĩa là mạnh hơn khoảng 90% số mã. Mã thiếu dữ liệu một kỳ thì không xếp hạng. RS mô tả quá khứ, không phải khuyến nghị mua.", { n: Fmt.en(d.rated), f: formula }))}</p>`;
  }

  function sectorsHtml(d, width) {
    if (d.failed.includes("1M") || d.failed.includes("3M")) return `<p class="muted pad">${e(T("Cần đủ kỳ 1 tháng và 3 tháng để xếp nhóm ngành."))}</p>`;
    if (!Market.sectors()) return Market.sectorsFailed() ? `<p class="bad pad">${e(T("Không tải được phân ngành ICB từ VNDirect. Tool sẽ tự thử lại."))}</p>` : `<p class="mk-progress">${e(T("Đang tải phân ngành ICB…"))}</p>`;
    const name = c => Market.sectorName(c, I18n.lang), pc = v => Fmt.signed(v, 1), list = RelStrength.sectors(d.list.filter(liquid(d)), Market.sectorOf);
    const label = k => T(GROUPS[k][0]), l1 = T("1 tháng so với VNINDEX"), l3 = T("3 tháng so với VNINDEX");
    const pts = list.map(s => ({ name: name(s.code), x: s.m3, y: s.m1, tip: [name(s.code), `${T("3 tháng")}: ${pc(s.m3)}`, `${T("1 tháng")}: ${pc(s.m1)}`, T("{n} mã", { n: s.n })].join("\n") }));
    const svg = StrengthSvg.scatter(pts, { xLabel: l3, yLabel: l1, quads: ["lead", "rise", "fade", "lag"].map(label), name: T("Biểu đồ sức mạnh ngành; số liệu có trong bảng bên dưới") }, width);
    const head = ["Ngành", "Nhóm", "3 tháng", "1 tháng", "Số mã"].map(h => `<th>${e(T(h))}</th>`).join("");
    return `<div class="dsec rs-bar">${minSelect()}<span class="muted">${e(T("Trung vị của các mã trong ngành ICB cấp 2, trừ VNINDEX (điểm %)"))}</span></div>`
      + (list.length ? `<div class="rs-chart">${svg}<div class="rs-tip" hidden></div></div><div class="fscroll"><table class="dtable num rs-sectors"><thead><tr>${head}</tr></thead><tbody>`
        + list.map(s => `<tr><td><button data-rs="open" data-v="${e(s.code)}" title="${e(T("Xem các mã của ngành này"))}">${e(name(s.code))}</button></td><td class="${GROUPS[s.group][1]}">${e(label(s.group))}</td><td>${num(s.m3)}</td><td>${num(s.m1)}</td><td>${s.n}</td></tr>`).join("") + "</tbody></table></div>"
        : `<p class="muted pad">${e(T("Không có ngành nào đủ 3 mã ở mức GTGD này."))}</p>`)
      + `<p class="muted pad">${e(T("Dẫn dắt: hơn VNINDEX cả 3 tháng và 1 tháng. Đang mạnh lên: 3 tháng kém nhưng 1 tháng đã hơn. Đang yếu đi: 3 tháng hơn nhưng 1 tháng kém. Tụt lại: kém cả hai. Ngành dưới 3 mã không hiện."))}</p>`;
  }

  function html(quotes) {
    PriceMarks.load();
    const d = PriceMarks.data(), width = Math.max(320, Math.min(900, $("marketView").clientWidth - 16));
    const seg = `<div class="dsec rs-bar"><span class="seg">${SECTIONS.map(([k, l]) => `<button data-rs="section" data-v="${k}" class="${k === opt.section ? "on" : ""}" aria-pressed="${k === opt.section}">${e(T(l))}</button>`).join("")}</span>`
      + (d && opt.section !== "breadth" ? `<span class="muted">${e(T("Giá đóng cửa đến {d}", { d: dmy(d.base) }))}</span>` : "") + "</div>";
    if (opt.section === "breadth") return `<div class="market">${seg}${BreadthView.html(width)}</div>`;
    if (!Market.sectors()) Market.sectorsLoad().then(changed, () => { /* logged by MarketTabs; tried again on the next redraw */ });
    const fail = PriceMarks.failed() ? `<p class="bad pad">${e(T("Không tải được giá toàn thị trường từ VNDirect. Tool sẽ tự thử lại."))}</p>` : "";
    if (!d) return `<div class="market">${seg}${fail || `<p class="mk-progress">${e(T("Đang tải giá toàn thị trường…"))}</p>`}</div>`;
    const lost = d.failed.length ? `<p class="bad pad">${e(T("Thiếu số liệu kỳ {p}: đã bỏ kỳ này khỏi bảng và khỏi điểm RS.", { p: d.failed.map(k => T(NAME[k])).join(", ") }))}</p>` : "";
    const noValue = d.list.some(r => r.value !== null) ? "" : `<p class="bad pad">${e(T("Không tải được GTGD trung bình, tạm bỏ lọc thanh khoản."))}</p>`;
    return `<div class="market">${seg}${fail}${lost}${noValue}${opt.section === "sectors" ? sectorsHtml(d, width) : rankHtml(d, quotes)}</div>`;
  }

  function csv() {
    const d = PriceMarks.data(), pct = v => Number.isFinite(v) ? Math.round(v * 10) / 10 : "", vals = opt.abs ? "perf" : "rel", unit = opt.abs ? " (%)" : ` (${T("so với VNINDEX")})`;
    const head = [T("Mã"), T("Sàn giao dịch"), T("Ngành"), "RS", ...d.periods.map(k => T(NAME[k]) + unit), T("GTGD TB (tỷ)")];
    Dom.download(CalRows.csv(head, rows().map(r => [r.sym, Universe.exchange(r.sym), Market.sectorOf(r.sym) ? Market.sectorName(Market.sectorOf(r.sym), I18n.lang) : "", r.rs ?? "", ...d.periods.map(k => pct(r[vals][k])), r.value === null ? "" : Math.round(r.value / 1e6) / 1e3])), `${T("suc-manh-gia")}-${d.base}.csv`, "text/csv;charset=utf-8");
  }

  function act(el) {
    const k = el.dataset.rs, v = el.dataset.v ?? el.value;
    if (!k) return;
    if (k === "csv") { csv(); return; }
    if (k === "breadth") { BreadthView.act(v); return; }
    shown = k === "more" ? shown + PAGE : PAGE;
    if (k === "abs") opt.abs = el.checked;
    else if (k === "open") opt = { ...opt, section: "rank", sector: v, scope: "all", ex: "" };
    else if (k === "sort") opt = { ...opt, key: v, dir: opt.key === v ? -opt.dir : v === "sym" || v === "sector" ? 1 : -1 };
    else if (k !== "more") opt = clean({ ...opt, [k]: k === "min" ? +v : v });
    Prefs.set("strength", opt);
    changed();
  }

  // Tooltip under the finger or the mouse; the tables hold the same numbers for keyboard users.
  function hover(ev) {
    const svg = ev.target.closest?.(".rs-svg"), tip = svg?.parentElement.querySelector(".rs-tip");
    document.querySelectorAll(".rs-tip").forEach(t => { if (t !== tip) t.hidden = true; });
    document.querySelectorAll(".rs-svg .cross").forEach(c => { c.setAttribute("x1", -9); c.setAttribute("x2", -9); });
    if (!tip) return;
    const box = svg.getBoundingClientRect(), text = svg.dataset.rsLines ? BreadthView.at(svg, (ev.clientX - box.left) / box.width) : ev.target.dataset.rsTip;
    tip.hidden = !text;
    if (!text) return;
    tip.textContent = text;
    const x = ev.clientX - box.left, y = ev.clientY - box.top;
    tip.style.left = `${x > box.width / 2 ? Math.max(0, x - tip.offsetWidth - 12) : x + 12}px`;
    tip.style.top = `${Math.max(0, Math.min(y - 10, box.height - tip.offsetHeight))}px`;
  }

  PriceMarks.onChange(changed);
  BreadthView.onChange(() => { if (opt.section === "breadth") changed(); });
  return { html, act, hover, symbols: () => opt.section === "rank" ? rows().slice(0, shown).map(r => r.sym) : [], setOpen: BreadthView.setOpen, onChange: f => listeners.push(f) };
})();

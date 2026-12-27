// "Bộ lọc" tab: whole-market fundamental + optional technical screener (RSI, MA, volume spike, crossover/breakout signals) with presets.
const ScreenView = (() => {
  const INPUTS = [["mcapMin", "Vốn hoá ≥ (tỷ)"], ["peMin", "P/E từ"], ["peMax", "P/E đến"], ["pbMax", "P/B ≤"], ["roeMin", "ROE ≥ (%)"], ["dyMin", "Cổ tức ≥ (%)"],
    ["pctMin", "% hôm nay từ"], ["pctMax", "% hôm nay đến"], ["valueMin", "GTGD ≥ (tỷ)"]];
  const SCOPES = [["fund", "Kết quả cơ bản (≤ 200)"], ["VN30", "VN30"], ["VN100", "VN100"], ["HNX30", "HNX30"], ["watch", "★ Danh mục"]];
  const MAS = [["", "Bất kỳ"], ["above20", "Trên MA20"], ["above50", "Trên MA50"], ["above200", "Trên MA200"], ["below200", "Dưới MA200"]];
  const COLS = [["sym", "Mã"], ["ex", "Sàn"], ["price", "Giá"], ["pct", "%"], ["value", "GTGD (tỷ)"], ["mcap", "Vốn hoá (tỷ)"], ["pe", "P/E"], ["pb", "P/B"], ["roe", "ROE %"], ["dy", "Cổ tức %"]];
  const TCOLS = [["rsi", "RSI"], ["volRatio", "KL×"], ["sigText", "Tín hiệu"]];
  const MAX_ROWS = 300;
  const cleanTc = raw => {
    const s = raw && typeof raw === "object" ? raw : {};
    return {
      scope: SCOPES.some(x => x[0] === s.scope) ? s.scope : "fund",
      rsiMin: Number.isFinite(parseFloat(s.rsiMin)) ? String(parseFloat(s.rsiMin)) : "",
      rsiMax: Number.isFinite(parseFloat(s.rsiMax)) ? String(parseFloat(s.rsiMax)) : "",
      ma: MAS.some(x => x[0] === s.ma) ? s.ma : "",
      volRatioMin: Number.isFinite(parseFloat(s.volRatioMin)) ? String(parseFloat(s.volRatioMin)) : "",
      sig: Object.hasOwn(TechScreen.SIG_LABELS, s.sig || "") ? s.sig : "",
      sigDays: Number.isFinite(parseFloat(s.sigDays)) ? String(Math.max(0, Math.min(20, Math.round(parseFloat(s.sigDays))))) : "10",
    };
  };
  const clean = raw => {
    const c = {}, src = raw && typeof raw.c === "object" ? raw.c : {};
    for (const k of Mkt.FIELDS) c[k] = Number.isFinite(parseFloat(src[k])) ? String(parseFloat(src[k])) : "";
    c.ex = ["HOSE", "HNX", "UPCOM"].includes(src.ex) ? src.ex : "";
    c.sector = /^\d{4}$/.test(src.sector || "") ? src.sector : "";
    const allKeys = [...COLS, ...TCOLS].map(x => x[0]);
    const sk = allKeys.includes(raw?.sort?.key) ? raw.sort.key : "mcap";
    return { c, tc: cleanTc(raw?.tc), sort: { key: sk, dir: raw?.sort?.dir === 1 ? 1 : -1 } };
  };
  let st = clean(Prefs.get("scr", { c: Mkt.PRESETS.value.c })), last = [], techMap = new Map(), techDay = "", techProg = null, techSeq = 0, techFailed = 0, listFailed = false, scanEmpty = false;
  const e = s => Dom.esc(s ?? "");
  const save = () => Prefs.set("scr", st);
  const scopes = () => SCOPES.filter(x => x[0] !== "HNX30" || Universe.floors().includes("HNX"));
  // A saved filter may name an exchange or basket that no longer has shares.
  function fit() {
    if (!Universe.floors().includes(st.c.ex)) st.c.ex = "";
    if (!scopes().some(x => x[0] === st.tc.scope)) st.tc.scope = "fund";
  }

  function form(lang) {
    fit();
    const sec = Market.sectors(), opt = (v, l, cur) => `<option value="${e(v)}"${v === cur ? " selected" : ""}>${e(l)}</option>`;
    const sectors = sec ? sec.levels[2].map(s => [s.code, lang === "en" && s.en ? s.en : s.vi]).sort((a, b) => a[1].localeCompare(b[1])) : [];
    const sigOpts = `<option value="">${e(T("Bất kỳ tín hiệu"))}</option>` + Object.entries(TechScreen.SIG_LABELS).map(([k, l]) => opt(k, T(l), st.tc.sig)).join("");
    return `<div class="cbar"><select data-scr="preset"><option value="">${e(T("Bộ lọc mẫu…"))}</option>${Object.entries(Mkt.PRESETS).map(([k, p]) => opt(k, T(p.label), "")).join("")}</select>`
      + `<select data-scr="ex">${opt("", T("Mọi sàn"), st.c.ex)}${Universe.floors().map(x => opt(x, x, st.c.ex)).join("")}</select>`
      + `<select data-scr="sector">${opt("", T("Mọi ngành"), st.c.sector)}${sectors.map(([c, n]) => opt(c, n, st.c.sector)).join("")}</select>`
      + `<button data-scr="reset">${e(T("Xoá điều kiện"))}</button></div>`
      + `<div class="scr-form">${INPUTS.map(([k, l]) => `<label>${e(T(l))}<input type="number" step="any" data-scr-f="${k}" value="${e(st.c[k])}"></label>`).join("")}</div>`
      + `<div class="dsec"><b>${e(T("Lọc kỹ thuật (tuỳ chọn)"))}</b>`
      + `<select data-scr-t="preset"><option value="">${e(T("Mẫu kỹ thuật…"))}</option>${Object.entries(TechScreen.PRESETS).map(([k, p]) => opt(k, T(p.label), "")).join("")}</select>`
      + `<select data-scr-t="scope" title="${e(T("Phạm vi quét nến ngày"))}">${scopes().map(([k, l]) => opt(k, T(l), st.tc.scope)).join("")}</select>`
      + `<button class="main" data-scr="scanTech"${techProg ? " disabled" : ""}>🔍 ${e(T("Quét kỹ thuật"))}</button></div>`
      + `<div class="scr-form">`
      + `<label>${e(T("RSI từ"))}<input type="number" step="any" data-scr-t="rsiMin" value="${e(st.tc.rsiMin)}"></label>`
      + `<label>${e(T("RSI đến"))}<input type="number" step="any" data-scr-t="rsiMax" value="${e(st.tc.rsiMax)}"></label>`
      + `<label>${e(T("Xu hướng MA"))}<select data-scr-t="ma">${MAS.map(([k, l]) => opt(k, T(l), st.tc.ma)).join("")}</select></label>`
      + `<label>${e(T("KL ≥ (× TB20)"))}<input type="number" step="any" data-scr-t="volRatioMin" value="${e(st.tc.volRatioMin)}"></label>`
      + `<label>${e(T("Tín hiệu"))}<select data-scr-t="sig">${sigOpts}</select></label>`
      + `<label>${e(T("Trong N phiên"))}<input type="number" min="0" max="20" step="1" data-scr-t="sigDays" value="${e(st.tc.sigDays)}"></label>`
      + `</div><div id="scrResults"></div>`;
  }

  async function scanTech() {
    const my = ++techSeq, today = QuoteModel.vnDate();
    if (techDay !== today) { techMap = new Map(); techDay = today; }
    let syms = [];
    techFailed = 0; listFailed = false; scanEmpty = false;
    if (st.tc.scope === "watch") syms = Watch.all();
    else if (st.tc.scope === "fund") {
      const sec = Market.sectors(), r = Market.ratios();
      const base = Mkt.screen(last.map(q => ({ ...Mkt.row(q, r?.get(q.sym), sec?.of.get(q.sym)?.[2] || ""), ex: Universe.floorOf(q) })), st.c);
      syms = base.sort((a, b) => (b.value || 0) - (a.value || 0)).slice(0, 200).map(x => x.sym);
    } else syms = await Feed.list(st.tc.scope).catch(err => { console.warn("ScreenView.scanTech - get basket fail", err); listFailed = true; return []; });
    if (my !== techSeq) return;
    if (!syms.length && !listFailed) { scanEmpty = true; results(); return; }
    syms = syms.slice(0, 200);
    const need = syms.filter(s => !techMap.has(s));
    techProg = { done: syms.length - need.length, total: syms.length };
    results();
    const now = Math.floor(Date.now() / 1000), from = now - 420 * 86400;
    let next = 0;
    const worker = async () => {
      while (next < need.length && my === techSeq) {
        const s = need[next++];
        try {
          const bars = await History.load(s, "D", from, now);
          const done = SignalState.completed(bars, today, Infinity);
          techMap.set(s, TechScreen.snapshot(done));
        } catch (err) { console.warn("ScreenView.scanTech - bars fail", s, err); if (my === techSeq) techFailed++; }
        techProg.done++;
        if (techProg.done % 8 === 0) results();
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (my !== techSeq) return;
    techProg = null;
    results();
  }

  // quotes: the market tab's live quotes; ratios may still be loading (then ratio criteria match nothing yet).
  function results(quotes) {
    if (quotes) last = quotes;
    fit();
    const sec = Market.sectors(), r = Market.ratios(), p = Market.progress();
    if (!techProg && techDay && techDay !== QuoteModel.vnDate()) { techMap = new Map(); techDay = ""; techFailed = 0; }
    const showTech = techMap.size > 0;
    const base = last.map(q => {
      const row = Mkt.row(q, r?.get(q.sym), sec?.of.get(q.sym)?.[2] || "");
      const t = techMap.get(q.sym) || null;
      return { ...row, ex: Universe.floorOf(q), tech: t, rsi: t?.rsi ?? null, volRatio: t?.volRatio ?? null, sigText: t?.signals?.slice(0, 2).map(s => T(TechScreen.SIG_LABELS[s.kind])).join(", ") || "" };
    });
    let hit = Mkt.screen(base, st.c);
    const nothing = !scanEmpty ? "" : st.tc.scope === "watch" ? (Watch.all().length ? "" : T("Danh mục trống."))
      : st.tc.scope !== "fund" || hit.length ? "" : r || Market.ratiosFailed() ? T("Chưa quét: không có mã nào đạt điều kiện cơ bản ở trên. Nới điều kiện hoặc chọn phạm vi khác.") : T("Chưa quét được vì đang chờ vốn hoá, P/E. Đợi tải xong rồi bấm lại, hoặc chọn phạm vi khác.");
    if (TechScreen.hasCriteria(st.tc) && showTech) hit = TechScreen.filter(hit, st.tc);
    const { key, dir } = st.sort, val = x => x[key] ?? (dir > 0 ? Infinity : -Infinity);
    hit.sort((a, b) => (key === "sym" || key === "ex" || key === "sigText" ? String(a[key] || "").localeCompare(String(b[key] || "")) : val(a) - val(b)) * dir);
    const f = (v, d = 2) => v == null ? "—" : Fmt.en(v, d);
    const cols = showTech ? [...COLS, ...TCOLS] : COLS;
    const head = cols.map(([k, l]) => `<th data-sort="${k}">${e(T(l))}${k === key ? (dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("") + "<th>★</th>";
    const body = hit.slice(0, MAX_ROWS).map(x => `<tr data-sym="${e(x.sym)}"><td><b>${e(x.sym)}</b></td><td>${e(x.ex)}</td><td>${Fmt.price(x.price)}</td>`
      + `<td class="${x.pct > 0 ? "up" : x.pct < 0 ? "down" : "ref"}">${Fmt.signed(x.pct)}%</td><td>${f(x.value, 1)}</td><td>${f(x.mcap, 0)}</td><td>${f(x.pe)}</td><td>${f(x.pb)}</td>`
      + `<td>${f(x.roe, 1)}</td><td>${f(x.dy, 1)}</td>`
      + (showTech ? `<td class="${x.rsi != null && x.rsi <= 30 ? "up" : x.rsi != null && x.rsi >= 70 ? "down" : ""}">${f(x.rsi, 0)}</td><td>${x.volRatio != null ? f(x.volRatio, 1) + "×" : "—"}</td><td class="scr-sig">${x.tech ? x.tech.signals.slice(0, 2).map(s => `<span class="rchip">${e(T(TechScreen.SIG_LABELS[s.kind]))} · ${s.barsAgo}p</span>`).join("") : "—"}</td>` : "")
      + `<td><button class="star${Watch.has(x.sym) ? " on" : ""}" data-scr="star">${Watch.has(x.sym) ? "★" : "☆"}</button></td></tr>`).join("");
    const el = $("scrResults");
    if (!el) return hit;
    const scan = document.querySelector("[data-scr=scanTech]"), left = el.querySelector(".fscroll")?.scrollLeft;
    if (scan) scan.disabled = !!techProg;
    if (!last.length) { el.innerHTML = `<p class="mk-progress">${e(T("Đang tải danh sách mã…"))}</p>`; return hit; }
    const needScan = TechScreen.hasCriteria(st.tc) && !showTech && !techProg;
    el.innerHTML = (p ? `<p class="mk-progress">${e(T("Đang tải chỉ số toàn thị trường {d}/{n}…", { d: p.done, n: p.total }))}</p>` : "")
      + MarketView.partialNote() + (techProg ? `<p class="mk-progress">${e(T("Đang quét nến ngày {d}/{n} mã…", { d: techProg.done, n: techProg.total }))}</p>` : "")
      + (listFailed ? `<p class="bad pad">${e(T("Không tải được danh sách mã cần quét. Bấm “🔍 Quét kỹ thuật” để thử lại."))}</p>` : techFailed && !techProg ? `<p class="warn pad">${e(T("Không tải được nến của {n} mã nên các mã này chưa được lọc. Bấm “🔍 Quét kỹ thuật” để thử lại.", { n: techFailed }))}</p>` : "")
      + (nothing ? `<p class="warn pad">${e(nothing)}</p>` : needScan ? `<p class="muted pad">${e(T("Đã đặt tiêu chí kỹ thuật — bấm “🔍 Quét kỹ thuật” để áp dụng."))}</p>` : "")
      + `<div class="cbar"><b>${e(T("{n} mã khớp", { n: hit.length }))}</b>${hit.length > MAX_ROWS ? ` <span class="muted">${e(T("(hiện {m} mã đầu)", { m: MAX_ROWS }))}</span>` : ""}`
      + `<button data-scr="addAll"${hit.length ? "" : " disabled"}>${e(T("★ Thêm tất cả vào danh mục"))}</button><button data-scr="csv"${hit.length ? "" : " disabled"}>⬇ CSV</button></div>`
      + `<div class="fscroll"><table class="dtable num scr">${`<thead><tr>${head}</tr></thead>`}<tbody>${body}</tbody></table></div>`;
    if (left) el.querySelector(".fscroll").scrollLeft = left;
    return hit;
  }

  function csv(hit) {
    const cols = techMap.size > 0 ? [...COLS, ...TCOLS] : COLS;
    const cell = v => v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
    const lines = [cols.map(([, l]) => cell(T(l))).join(","), ...hit.map(x => cols.map(([k]) => cell(typeof x[k] === "number" ? +x[k].toFixed(4) : x[k])).join(","))];
    Dom.download(String.fromCharCode(0xfeff) + lines.join("\r\n"), `${T("bo-loc")}-${QuoteModel.vnDate()}.csv`, "text/csv;charset=utf-8");
  }

  // Returns "form" (rebuild form + results), "results", or false.
  function act(el, ev) {
    const a = el.dataset.scr, f = el.dataset.scrF, tf = el.dataset.scrT;
    if (f && ev === "change") { st.c[f] = Number.isFinite(parseFloat(el.value)) ? String(parseFloat(el.value)) : ""; save(); return "results"; }
    if (tf && ev === "change") {
      if (tf === "preset" && TechScreen.PRESETS[el.value]) { st.tc = cleanTc({ scope: st.tc.scope, ...TechScreen.PRESETS[el.value].tc }); save(); return "form"; }
      st.tc = cleanTc({ ...st.tc, [tf]: el.value }); save(); return "results";
    }
    if (ev === "change" && (a === "ex" || a === "sector")) { st.c[a] = el.value; st = clean(st); save(); return "results"; }
    if (ev === "change" && a === "preset" && Mkt.PRESETS[el.value]) { st = clean({ c: { ...Mkt.PRESETS[el.value].c, ex: st.c.ex, sector: st.c.sector }, tc: st.tc, sort: st.sort }); save(); return "form"; }
    if (ev !== "click") return false;
    if (a === "scanTech" && !techProg) { scanTech(); return false; }
    if (a === "reset") { st = clean({ sort: st.sort }); save(); return "form"; }
    if (a === "addAll") { const syms = results().map(x => x.sym).slice(0, 300); if (!confirm(T("Thêm {n} mã vào danh mục ★?", { n: syms.length }))) return false; const n = Watch.add(syms).length; Controls.say("good", "✔ Đã thêm {n} mã vào danh mục.", { n }); return "results"; }
    if (a === "csv") { csv(results()); return false; }
    if (a === "star") { Watch.toggle(el.closest("tr").dataset.sym); return "results"; }
    const th = el.closest("th[data-sort]");
    if (th) { const k = th.dataset.sort; st.sort = { key: k, dir: st.sort.key === k ? -st.sort.dir : k === "sym" || k === "ex" || k === "sigText" ? 1 : -1 }; save(); return "results"; }
    return false;
  }

  return { form, results, act, get: () => JSON.parse(JSON.stringify(st)), set: raw => { st = clean(raw); save(); } };
})();

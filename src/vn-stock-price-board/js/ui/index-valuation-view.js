// "Định giá VNINDEX" block of the "Thị trường" tab: P/E and P/B of the index against their own history.
const IndexVal = (() => {
  const CODES = [["PRICE_TO_EARNINGS", "P/E"], ["PRICE_TO_BOOK", "P/B"]], RANGES = [1, 3, 5, 0], SINCE = "2017-12-01", TTL = 30 * 60e3, listeners = [];
  let years = RANGES.includes(Prefs.get("ixvYears")) ? Prefs.get("ixvYears") : 5, data = null, at = 0, state = "idle", memo = { key: "" };
  const e = s => Dom.esc(s ?? ""), dmy = TradeInput.dmy, changed = () => listeners.forEach(f => f());

  // One request per ratio: both together are close to the API's page limit.
  async function load(retry = false) {
    if (state === "loading" || (Date.now() - at < TTL && !retry)) return;
    state = "loading"; changed();
    const res = await Promise.allSettled(CODES.map(([c]) => Finfo.ratioHistory("VNINDEX", [c], SINCE)));
    const got = Object.fromEntries(res.map((r, i) => [CODES[i][0], r.status === "fulfilled" ? r.value[CODES[i][0]] : []]));
    for (const r of res) if (r.status === "rejected") console.warn("IndexVal.load - get index ratios fail", r.reason);
    const ok = CODES.every(([c]) => got[c].length);
    if (ok || !data) data = got;
    if (ok) at = Date.now();
    state = ok ? "ok" : "error"; memo.key = "";
    changed();
  }

  function card([code, name]) {
    const r = IndexRange.range(data[code], years);
    if (!r) return "";
    const n = v => Fmt.en(v, 2), st = r.st, sd = (st.current - st.mean) / (st.sd || 1);
    const kv = (l, v) => `<span><i>${e(l)}</i> <b>${v}</b></span>`;
    return `<div class="ixv"><div class="ixv-top"><b>${name} ${n(st.current)}</b> <span>${e(T("thấp hơn {p}% số phiên trong khoảng này", { p: Math.floor(r.above) }))}</span></div>${VSvg.band(r.points, st, T("TB"))}`
      + `<div class="ixv-kv">${kv(T("Trung bình"), n(st.mean))}${kv(T("Trung vị"), n(st.median))}${kv("±1σ", `${n(st.mean - st.sd)} – ${n(st.mean + st.sd)}`)}${kv(T("Thấp / cao nhất"), `${n(st.min)} / ${n(st.max)}`)}${kv(T("So với TB"), `${Fmt.signed(sd, 1)}σ`)}</div>`
      + `<p class="muted">${e(T("{n} phiên, {a} – {b}", { n: Fmt.en(r.days), a: dmy(r.from), b: dmy(r.asOf) }))}</p></div>`;
  }

  function html() {
    const key = [years, I18n.lang, state].join();
    if (memo.key === key) return memo.html;
    const seg = RANGES.map(y => `<button data-ixv="${y}" class="${y === years ? "on" : ""}" aria-pressed="${y === years}">${e(y ? T("{n} năm", { n: y }) : T("Từ 12/2017"))}</button>`).join("");
    const cards = data ? CODES.map(card).join("") : "";
    const out = `<div class="dsec"><b>${e(T("Định giá VNINDEX so với quá khứ"))}</b><span class="seg">${seg}</span></div>`
      + (state === "error" ? `<p class="bad pad">${e(T("Không tải đủ P/E, P/B của VNINDEX từ VNDirect."))} <button data-ixv="retry">${e(T("Thử lại"))}</button></p>` : "")
      + (cards ? `<div class="ixv-grid">${cards}</div><p class="muted pad">${e(T("Nguồn VNDirect. Chỉ so với lịch sử của chính VNINDEX; P/E còn đổi khi doanh nghiệp công bố lợi nhuận mới, nên thấp không có nghĩa là giá sẽ tăng."))}</p>`
        : state === "error" ? "" : `<p class="muted pad">${e(T("Đang tải P/E, P/B của VNINDEX…"))}</p>`);
    memo = { key, html: out };
    return out;
  }

  // Returns true when the block has to be drawn again.
  function act(el) {
    const v = el.dataset.ixv;
    if (v === undefined) return false;
    if (v === "retry") load(true); else if (RANGES.includes(+v)) { years = +v; Prefs.set("ixvYears", years); }
    return true;
  }
  return { load, html, act, onChange: f => listeners.push(f) };
})();

// Valuation & exchange flows section inside the On-chain tab (BTC | ETH via Coin Metrics Community Data, CC BY-NC 4.0).
const OnchainValSection = (() => {
  const DEFAULT_ASSET = "btc";
  const norm = a => a === "eth" ? "eth" : DEFAULT_ASSET;
  const fresh = () => ({ val: null, flows: null, errVal: null, errFlows: null });
  let host = null, onUpdate = null, gen = 0, asset = DEFAULT_ASSET;
  let store = { btc: fresh(), eth: fresh() };

  const cur = () => store[asset];
  const btcVal = () => store.btc.val;
  const state = () => ({ asset, coin: asset.toUpperCase(), ...cur(), btcVal: store.btc.val });

  const card = (label, value, sub, tone = "") =>
    `<div class="card"><span>${Dom.esc(label)}</span><b class="${tone}">${Dom.esc(value)}</b><em class="muted">${Dom.esc(sub || "")}</em></div>`;
  const errbox = (msg, kind) =>
    `<div class="errbox">${Dom.esc(T(msg))}<button data-cm-retry="${kind}">${Dom.esc(T("Thử lại"))}</button></div>`;
  const signedBig = v => v == null || !Number.isFinite(v) ? "–" : (v > 0 ? "+" : v < 0 ? "-" : "") + Fmt.moneyBig(Math.abs(v));

  function render() {
    if (!host) return;
    const s = cur(), v = s.val && s.val.now, f = s.flows && s.flows.now;
    const toggle = `<div class="seg oc-val-asset" role="group" aria-label="${Dom.esc(T("Chọn tài sản"))}">`
      + `<button data-cm-asset="btc" class="${asset === "btc" ? "on" : ""}">BTC</button>`
      + `<button data-cm-asset="eth" class="${asset === "eth" ? "on" : ""}">ETH</button></div>`;
    const cards = [];
    if (v) {
      const asOf = v.flash ? T("Cập nhật {d} · sơ bộ", { d: Fmt.date(v.t * 1000) }) : T("Cập nhật {d}", { d: Fmt.date(v.t * 1000) });
      cards.push(card(T("Giá vốn mạng"), v.realizedPrice != null ? Fmt.money(v.realizedPrice) : "–", asOf));
      const pctSub = v.mvrvPct != null ? T("Phân vị lịch sử {p}% (từ 2013)", { p: Fmt.en(v.mvrvPct, 0) }) : asOf;
      const mTone = v.mvrvZone ? (v.mvrvZone.zone === 0 ? "up" : v.mvrvZone.zone === 4 ? "down" : "") : "";
      cards.push(card("MVRV", v.mvrv != null ? Fmt.en(v.mvrv, 2) : "–", pctSub, mTone));
      const nSub = v.nuplZone ? T("Vùng: {z}", { z: T(v.nuplZone.label) }) : asOf;
      const nTone = v.nuplZone ? (v.nuplZone.zone === 0 ? "up" : v.nuplZone.zone === 4 ? "down" : "") : "";
      cards.push(card("NUPL", v.nupl != null ? Fmt.en(v.nupl, 3) : "–", nSub, nTone));
    }
    if (f) {
      const fTone = f.net7d > 0 ? "down" : f.net7d < 0 ? "up" : "";
      const fLabel = f.net7d > 0 ? T("Vào sàn (áp lực bán tiềm năng)") : f.net7d < 0 ? T("Rút khỏi sàn") : T("Cân bằng");
      const fSub = `${fLabel}${f.flash ? " · " + T("sơ bộ") : ""} · ${T("Vào: {i} · Ra: {o}", { i: f.inUsd != null ? Fmt.moneyBig(f.inUsd) : "–", o: f.outUsd != null ? Fmt.moneyBig(f.outUsd) : "–" })}`;
      cards.push(card(T("Dòng ròng sàn (TB 7 ngày)"), signedBig(f.net7d), fSub, fTone));
    }
    const errs = [];
    if (!v && s.errVal) errs.push(errbox("Không tải được định giá Coin Metrics.", "val"));
    if (!f && s.errFlows) errs.push(errbox("Không tải được dòng tiền sàn Coin Metrics.", "flows"));
    const loading = (!v && !s.errVal) || (!f && !s.errFlows);
    const body = (cards.length ? `<div class="cards">${cards.join("")}</div>` : "")
      + (loading && !cards.length ? `<p class="muted pad">${Dom.esc(T("Đang tải…"))}</p>` : "")
      + errs.join("");
    const note = `<p class="sc-note oc-val-note">${Dom.esc(T("Dòng ròng dương = coin vào sàn (áp lực bán tiềm năng), số ước tính theo nhãn địa chỉ."))} `
      + `${Dom.esc(T("Các vùng MVRV (< 1 dưới giá vốn · > 3,5 nóng) và NUPL (< 0 đầu hàng · 0–0,25 hy vọng · 0,25–0,5 lạc quan · 0,5–0,75 tin tưởng · > 0,75 hưng phấn) là quy ước phổ biến, không phải dự báo."))} `
      + `${Dom.esc(T("Nguồn (phi thương mại):"))} <a href="${Dom.esc(CoinMetrics.SOURCE_URL)}" target="_blank" rel="noopener noreferrer">Coin Metrics Community Data, CC BY-NC 4.0</a>.</p>`;
    host.innerHTML = `<div class="oc-val-bar">${toggle}</div>${body}${note}`;
  }

  async function loadKind(a, kind) {
    const my = gen, target = store[a];
    if (kind === "val") {
      try {
        const rows = await CoinMetrics.valuation(a);
        if (my !== gen) return;
        target.val = OnchainVal.analyzeValuation(rows);
        target.errVal = null;
      } catch (e) {
        if (my !== gen) return;
        if (!target.val) target.errVal = e;
      }
    } else {
      try {
        const rows = await CoinMetrics.flows(a);
        if (my !== gen) return;
        target.flows = OnchainVal.analyzeFlows(rows);
        target.errFlows = null;
      } catch (e) {
        if (my !== gen) return;
        if (!target.flows) target.errFlows = e;
      }
    }
    if (my !== gen) return;
    if (a === asset) render();
    if (onUpdate) onUpdate(a, kind);
  }

  function loadMissing(a) {
    const s = store[a];
    if (!s.val) loadKind(a, "val");
    if (!s.flows) loadKind(a, "flows");
  }

  function retry(kind) {
    const s = cur();
    if (kind === "val" || kind === "both") { s.errVal = null; loadKind(asset, "val"); }
    if (kind === "flows" || kind === "both") { s.errFlows = null; loadKind(asset, "flows"); }
    render();
  }

  function onClick(e) {
    const ab = e.target.closest("[data-cm-asset]");
    if (ab) {
      const next = norm(ab.dataset.cmAsset);
      if (next !== asset) {
        asset = next;
        Prefs.set("onchain.valAsset", asset);
        render();
        loadMissing(asset);
        if (onUpdate) onUpdate(asset, "switch");
      }
      return;
    }
    const rb = e.target.closest("[data-cm-retry]");
    if (rb) retry(rb.dataset.cmRetry);
  }

  function attach(el, cb) {
    if (host && host !== el) host.onclick = null;
    host = el;
    if (cb) onUpdate = cb;
    if (host) host.onclick = onClick;
    render();
  }

  function mount(el, cb) {
    gen++;
    asset = norm(Prefs.get("onchain.valAsset", DEFAULT_ASSET));
    store = { btc: fresh(), eth: fresh() };
    attach(el, cb);
    loadMissing(asset);
    if (asset !== "btc") loadKind("btc", "val"); // the cycle thermometer always shows BTC MVRV
  }

  function unmount() {
    gen++;
    if (host) host.onclick = null;
    host = null;
    onUpdate = null;
  }

  return { mount, attach, unmount, render, retry, state, btcVal };
})();

// One-way #pako: handoff from FIX bond execution/trade/order messages (35=8/s/t/AE/D/G) to VN Securities Calculator (bond-settlement).
const FixBondCalcLink = (() => {
  const MAX_URL = 2e6;
  const TYPES = new Set(["8", "s", "t", "AE", "D", "G"]);

  const vnDate = raw => {
    const m = /^(\d{4})(\d{2})(\d{2})/.exec(String(raw || "").trim());
    return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
  };
  const numOf = raw => {
    const v = parseFloat(String(raw || "").trim());
    return Number.isFinite(v) && v > 0 ? v : null;
  };

  const canHandle = m => Boolean(m && TYPES.has(m.type));

  function payload(m) {
    if (!canHandle(m)) return null;
    const inputs = { bondType: "tprl", priceMode: "dirty" };
    const side = m.get("54");
    if (side === "1") inputs.side = "buy";
    else if (side === "2") inputs.side = "sell";
    const qty = numOf(m.get("32")) ?? numOf(m.get("38"));
    if (qty != null) inputs.quantity = qty;
    const px = numOf(m.get("31")) ?? numOf(m.get("44"));
    if (px != null) inputs.price = px;
    const td = vnDate(m.get("75"));
    if (td) inputs.tradeDate = td;
    const sd = vnDate(m.get("64"));
    if (sd) { inputs.settlement = sd; inputs.settleMode = "direct"; }
    else if (td) inputs.settleMode = "trade";
    const sym = String(m.get("55") || m.get("48") || "");
    if (/^(TD\d|VNTD|TPCP)/i.test(sym)) inputs.bondType = "tpcp";
    return { v: 1, tab: "bond", calc: "bond-settlement", inputs };
  }

  async function open(m) {
    const p = payload(m);
    if (!p) return false;
    try {
      const u = new URL("vn-securities-calculator.html", location.href);
      u.searchParams.set("tab", p.tab);
      u.hash = await ShareCodec.encode(p);
      window.open(u.href.length <= MAX_URL ? u.href : "vn-securities-calculator.html?tab=bond&calc=bond-settlement", "_blank", "noopener");
      return true;
    } catch (e) {
      console.error(e);
      window.open("vn-securities-calculator.html?tab=bond&calc=bond-settlement", "_blank", "noopener");
      return true;
    }
  }

  return { canHandle, payload, open };
})();

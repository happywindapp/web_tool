// One-way #pako: handoff from SWIFT MT bond settlement messages (MT518/MT540–MT547) to VN Securities Calculator (bond-settlement).
const FinBondCalcLink = (() => {
  const MAX_URL = 2e6;
  const BOND_MTS = new Set(["518", "540", "541", "542", "543", "544", "545", "546", "547"]);

  const vnDate = raw => {
    const m = /^(\d{4})(\d{2})(\d{2})/.exec(String(raw || "").trim());
    return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
  };

  const numOf = raw => {
    const s = String(raw || "").trim().replace(/\s+/g, "").replace(",", ".");
    const v = parseFloat(s);
    return Number.isFinite(v) && v > 0 ? v : null;
  };

  function allFields(m) {
    if (!m || !Array.isArray(m.fields)) return [];
    return m.fields;
  }

  const canHandle = (m, idr) => {
    if (!m || m.kind === "ack") return false;
    const head = idr && idr.head ? String(idr.head).replace(/^MT/i, "") : "";
    return BOND_MTS.has(head);
  };

  function payload(m, idr) {
    if (!canHandle(m, idr)) return null;
    const fields = allFields(m);
    const head = String(idr.head || "").replace(/^MT/i, "");
    const inputs = { bondType: "tprl", priceMode: "dirty" };

    if (head === "540" || head === "541" || head === "544" || head === "545") inputs.side = "buy";
    else if (head === "542" || head === "543" || head === "546" || head === "547") inputs.side = "sell";

    for (const f of fields) {
      const val = String(f.value || "");
      if (f.tag === "22H" && /BUSE/.test(f.qual || "")) {
        if (/BUYI/.test(val)) inputs.side = "buy";
        else if (/SELL/.test(val)) inputs.side = "sell";
      } else if (f.tag === "36B" && /SETT|CONF|TRAD/.test(f.qual || "") && inputs.quantity == null) {
        const hit = /\/\/(?:UNIT|FAMT)\/([0-9.,]+)/.exec(val);
        if (hit) { const q = numOf(hit[1]); if (q != null) inputs.quantity = q; }
      } else if (f.tag === "90B" && /DEAL/.test(f.qual || "") && inputs.price == null) {
        const hit = /\/([0-9.,]+)\s*$/.exec(val);
        if (hit) { const p = numOf(hit[1]); if (p != null) inputs.price = p; }
      } else if (f.tag === "98A" && /SETT/.test(f.qual || "") && !inputs.settlement) {
        const d = vnDate(val.replace(/^.*\/\//, ""));
        if (d) inputs.settlement = d;
      } else if (f.tag === "98A" && /TRAD/.test(f.qual || "") && !inputs.tradeDate) {
        const d = vnDate(val.replace(/^.*\/\//, ""));
        if (d) inputs.tradeDate = d;
      } else if (f.tag === "35B" && /\b(?:TD\d|VNTD|TPCP)/i.test(val)) {
        inputs.bondType = "tpcp";
      } else if (f.tag === "19A" && /SETT/.test(f.qual || "") && inputs.price == null && inputs.quantity > 0) {
        const hit = /([0-9.,]+)\s*$/.exec(val);
        if (hit) { const amt = numOf(hit[1]); if (amt != null) inputs.price = Math.round(amt / inputs.quantity); }
      }
    }
    if (inputs.settlement) inputs.settleMode = "direct";
    else if (inputs.tradeDate) inputs.settleMode = "trade";
    return { v: 1, tab: "bond", calc: "bond-settlement", inputs };
  }

  async function open(m, idr) {
    const p = payload(m, idr);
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

// Cross-field & conditional validation rules for FIX 4.4 and exchange-server (venue) dialect.
// Kept deliberately conservative (low false-positive) so real UAT/prod logs stay clean unless a genuine inconsistency exists.
const FixCrossCheck = (() => {
  const NUM = /^-?(\d+\.?\d*|\.\d+)$/, DATE = /^\d{8}$/;
  const TERMINAL_ORD = new Set(["4", "8", "C"]); // Canceled, Rejected, Expired
  const FILL_EXEC = new Set(["1", "2", "F"]);    // PartialFill, Fill, Trade
  const ORDER_TYPES = new Set(["D", "G", "s", "t"]);

  const numOf = (map, tag) => {
    const v = map.get(tag);
    return v !== undefined && NUM.test(v) ? Number(v) : null;
  };

  function check(fields, type, dict) {
    const issues = [];
    const add = (level, key, params = {}, tag = null) => issues.push({ level, key, params, tag });
    const first = new Map();
    for (const f of fields) if (f.tag !== null && !first.has(f.tag)) first.set(f.tag, f.value);

    // 1. ExecutionReport (35=8) quantity invariant: LeavesQty(151) + CumQty(14) == OrderQty(38) on non-terminal orders.
    if (type === "8") {
      const qty = numOf(first, "38"), cum = numOf(first, "14"), leaves = numOf(first, "151");
      const ordStatus = first.get("39") || "", execType = first.get("150") || "";
      if (qty !== null && cum !== null && leaves !== null && !TERMINAL_ORD.has(ordStatus) && Math.abs((cum + leaves) - qty) > 1e-6)
        add("warn", "Khối lượng không khớp: CumQty(14)={cum} + LeavesQty(151)={leaves} ≠ OrderQty(38)={qty}", { cum, leaves, qty }, "151");
      if (FILL_EXEC.has(execType) && first.has("32")) {
        const lastQty = numOf(first, "32");
        if (lastQty !== null && lastQty <= 0)
          add("warn", "ExecType(150)={exec} là khớp lệnh nhưng LastQty(32)={val} ≤ 0", { exec: execType, val: first.get("32") }, "32");
      }
    }

    // 2. Conditional required: Limit order (40=2) needs Price (44); GTD (59=6) needs ExpireDate (432) or ExpireTime (126).
    if (ORDER_TYPES.has(type) && first.get("40") === "2" && !first.get("44"))
      add("warn", "Lệnh giới hạn (40=2 Limit) nhưng thiếu Price (44)", {}, "44");
    if (first.get("59") === "6" && !first.get("432") && !first.get("126"))
      add("warn", "TimeInForce(59)=6 (GTD) nhưng thiếu ExpireDate (432) hoặc ExpireTime (126)", {}, "59");

    // 3. Date order: SettlDate (64) must not precede TradeDate (75).
    const settlDate = first.get("64") || "", tradeDate = first.get("75") || "";
    if (DATE.test(settlDate) && DATE.test(tradeDate) && settlDate < tradeDate)
      add("warn", "SettlDate(64)={settl} nhỏ hơn TradeDate(75)={trade}", { settl: settlDate, trade: tradeDate }, "64");

    // 4. Venue SettlValue (6464): members send 0 on NewOrderCross(s); when > 0, check against Qty * Price.
    if (dict && dict.dialect === "venue") {
      const sv = numOf(first, "6464");
      const qty = numOf(first, "38") ?? numOf(first, "32");
      const px = numOf(first, "640") ?? numOf(first, "31") ?? numOf(first, "44");
      if (sv !== null && sv > 0 && qty !== null && qty > 0 && px !== null && px > 0) {
        const expected = qty * px;
        if (Math.abs(sv - expected) > 1 && Math.abs(sv - expected) / expected > 0.001)
          add("warn", "SettlValue(6464)={sv} lệch với SL × Giá ({expected})", { sv, expected }, "6464");
      }
    }

    return issues;
  }

  return { check };
})();

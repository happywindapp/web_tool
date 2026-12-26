// UAT scenario definitions (pure data, no DOM): multi-step message flows starting from a catalog message type.
// Step shape: {type} | {types:[buy,sell]} | {ack:true} | {nak:string} — optional set:{key:val}, tweak:"mismatch-qty", refField?:string.
const FinScenarioData = (() => {
  const tradeSet = (p, mt598, settleBuy, settleSell, mt518Canc) => {
    const start = `${p}.mt518.newm`;
    const settle = { types: [settleBuy, settleSell], role: "settle" };
    return [
      {
        id: `${p}.518.full`, start,
        name: ["Đủ", "Complete"],
        desc: ["Xác nhận (CONF) → ACK → ghi tăng/giảm (544/546)", "Confirm (CONF) → ACK → settlement posting (544/546)"],
        expect: "ok",
        steps: [{ type: mt598, role: "confirm" }, { ack: true, role: "ack" }, settle],
      },
      {
        id: `${p}.518.nak`, start,
        name: ["NAK [T98]", "NAK [T98]"],
        desc: ["Xác nhận → bị NAK [T98] trùng mã tham chiếu", "Confirm → rejected with NAK [T98] duplicate reference"],
        expect: "error",
        steps: [{ type: mt598, role: "confirm" }, { nak: "[T98]  REQUESTID is duplicated", role: "nak" }],
      },
      {
        id: `${p}.518.rejt`, start,
        name: ["Mình từ chối (598 REJT)", "Member rejects (598 REJT)"],
        desc: ["Trả lời 25D::STAT//REJT → ACK (đóng luồng, không chờ 544/546)", "Reply 25D::STAT//REJT → ACK (closes flow, no 544/546 expected)"],
        expect: "ok",
        steps: [{ type: mt598, role: "confirm", set: { "25D::STAT": "REJT" } }, { ack: true, role: "ack" }],
      },
      {
        id: `${p}.518.invalid`, start,
        name: ["VSD báo không hợp lệ (598.000)", "VSD invalid trade notice (598.000)"],
        desc: ["VSD gửi MT598 000 báo giao dịch không hợp lệ", "VSD sends MT598 000 reporting an invalid trade"],
        expect: "ok",
        steps: [{ type: `${p}.mt598.000`, role: "reject" }],
      },
      {
        id: `${p}.518.canc`, start,
        name: ["Huỷ (518 CANC)", "Cancel (518 CANC)"],
        desc: ["VSD gửi MT518 CANC loại bỏ thanh toán giao dịch", "VSD sends MT518 CANC removing the trade from settlement"],
        expect: "ok",
        steps: [{ type: mt518Canc, role: "cancel" }],
      },
      {
        id: `${p}.518.mismatch`, start,
        name: ["Lệch số lượng", "Quantity mismatch"],
        desc: ["Xác nhận → ACK → 544/546 sai số lượng so với 518", "Confirm → ACK → 544/546 quantity differs from 518"],
        expect: "mismatch",
        steps: [{ type: mt598, role: "confirm" }, { ack: true, role: "ack" }, { ...settle, tweak: "mismatch-qty" }],
      },
      {
        id: `${p}.518.missing`, start,
        name: ["Thiếu 544/546", "Missing 544/546"],
        desc: ["Xác nhận → ACK, chưa nhận điện 544/546", "Confirm → ACK, settlement posting 544/546 not received"],
        expect: "missing",
        steps: [{ type: mt598, role: "confirm" }, { ack: true, role: "ack" }],
      },
    ];
  };

  const ALL = [
    ...tradeSet("bond", "bond.mt598.222", "bond.mt544.link518", "bond.mt546.link518", "bond.mt518.canc"),
    ...tradeSet("carbon", "carbon.mt598.305", "carbon.mt544.link518", "carbon.mt546.link518", "carbon.mt518.canc"),
    {
      id: "ccp.margwith.full", start: "ccp.mt103.margwith",
      name: ["Đủ (900)", "Complete (900)"],
      desc: ["Lệnh rút ký quỹ → ACK → MT900 MARGWITH", "Margin withdrawal order → ACK → MT900 MARGWITH"],
      expect: "ok",
      steps: [{ ack: true, role: "ack" }, { type: "ccp.mt900.margwith", role: "result" }],
    },
    {
      id: "ccp.margwith.rejt", start: "ccp.mt103.margwith",
      name: ["Từ chối (198)", "Rejected (198)"],
      desc: ["Lệnh rút ký quỹ → ACK → MT198 REJT", "Margin withdrawal order → ACK → MT198 REJT"],
      expect: "ok",
      steps: [{ ack: true, role: "ack" }, { type: "ccp.mt198.rejt", role: "reject" }],
    },
    {
      id: "ccp.setltrnf.full", start: "ccp.mt103.setltrnf",
      name: ["Đủ 2 chân (900 + 910)", "Both legs (900 + 910)"],
      desc: ["Lệnh điều chuyển → ACK → MT900 (nợ) + MT910 (có)", "Settlement transfer → ACK → MT900 (debit) + MT910 (credit)"],
      expect: "ok",
      steps: [{ ack: true, role: "ack" }, { type: "ccp.mt900.setltrnf", role: "step" }, { type: "ccp.mt910.setltrnf", role: "step" }],
    },
    {
      id: "ccp.setltrnf.oneleg", start: "ccp.mt103.setltrnf",
      name: ["1 chân", "Single leg"],
      desc: ["Lệnh điều chuyển → ACK → chỉ nhận MT900 (thiếu MT910)", "Settlement transfer → ACK → MT900 only (missing MT910)"],
      expect: "missing",
      steps: [{ ack: true, role: "ack" }, { type: "ccp.mt900.setltrnf", role: "step" }],
    },
    {
      id: "ccp.setltrnf.rejt", start: "ccp.mt103.setltrnf",
      name: ["Từ chối (198)", "Rejected (198)"],
      desc: ["Lệnh điều chuyển → ACK → MT198 REJT", "Settlement transfer → ACK → MT198 REJT"],
      expect: "ok",
      steps: [{ ack: true, role: "ack" }, { type: "ccp.mt198.rejt", role: "reject" }],
    },
    {
      id: "ccp.911.confirm", start: "ccp.mt598.911",
      name: ["Xác nhận", "Confirm"],
      desc: ["Xác nhận ký quỹ → ACK", "Margin confirmation → ACK"],
      expect: "ok",
      steps: [{ ack: true, role: "ack" }],
    },
    {
      id: "ccp.911.cancel", start: "ccp.mt598.911",
      name: ["Xác nhận rồi huỷ (912)", "Confirm then cancel (912)"],
      desc: ["Xác nhận ký quỹ → ACK → MT598 912 → ACK", "Margin confirmation → ACK → MT598 912 → ACK"],
      expect: "ok",
      steps: [{ ack: true, role: "ack" }, { type: "ccp.mt598.912", role: "cancel" }, { ack: true, role: "ack" }],
    },
  ];

  const byId = id => ALL.find(s => s.id === id) || null;
  const forStart = startId => ALL.filter(s => s.start === startId);
  const forProfile = profileId => ALL.filter(s => { const t = FinCatalog.type(s.start); return t && t.profile === profileId; });
  const startsForProfile = profileId => [...new Set(forProfile(profileId).map(s => s.start))];

  return { ALL, byId, forStart, forProfile, startsForProfile };
})();

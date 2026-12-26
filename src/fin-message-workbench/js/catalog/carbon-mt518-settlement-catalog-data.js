// Carbon profile — MT518 trade result / correction / cancellation and the MT544/MT546 settlement postings.
(() => {
  const FRACTION = { id: "carbon.dev.98c-fraction", ref: "carbon spec v05 bảng 39", spec: ":98C::TRAD//20260102093000", code: ":98C::TRAD//20260102093000.000000", note: ["Spec 8!n6!n; điện thật thêm phần lẻ giây.", "Spec is 8!n6!n; real messages add fractional seconds."] };
  const mt518 = (seme, fn, trType, prev, qty, tpro) => `:16R:GENL
:20C::SEME//${seme}
:23G:${fn}
:22F::${trType}//TRAD
:16R:LINK
:20C::PREV//${prev}
:16S:LINK
:16R:LINK
:20C::TRRF//DEMC2601-000001
:16S:LINK
:16S:GENL
:16R:CONFDET
:98C::TRAD//20260102093000.000000
:98A::SETT//20260105
:90B::DEAL//ACTU/VND100000
:19A::SETT//VND1000000
:22H::BUSE//BUYI
:22H::PAYM//APMT
:16R:CONFPRTY
:95R::AFFM//VSDSVN03
:16S:CONFPRTY
:16R:CONFPRTY
:95R::BUYR//VSDDEMXX
:16S:CONFPRTY
:36B::${qty}//UNIT/10
:35B:/VN/DEMC2601
:70E::TPRO//${tpro}
:16S:CONFDET
:16R:SETDET
:22F::SETR//TRAD
:16R:SETPRTY
:95P::REAG//VSDDEMXX
:20C::PROC//DEM0000000201
:70D::REGI//DEM0000001
:16S:SETPRTY
:16S:SETDET`;
  const posting = (id, mt, party, ref) => ({
    id, mt, sub: "", dir: "in", sampled: true,
    name: mt === "544" ? ["Ghi tăng hạn ngạch / tín chỉ cho bên mua", "Quota / credit credit to buyer"] : ["Ghi giảm hạn ngạch / tín chỉ bên bán", "Quota / credit debit to seller"],
    desc: mt === "544" ? ["VSD hạch toán tăng hạn ngạch / tín chỉ vào tài khoản bên mua sau thanh toán.", "VSD credits the quota / credits to the buyer's account after settlement."] : ["VSD hạch toán giảm hạn ngạch / tín chỉ khỏi tài khoản bên bán.", "VSD debits the quota / credits from the seller's account."],
    step: ["Bước cuối thanh toán giao dịch carbon, sau MT598 305.", "Final step of carbon trade settlement, after MT598 305."],
    key: [`O${mt}`, ":13A::LINK//518"], ref,
    body: `:16R:GENL
:20C::SEME//${mt === "544" ? "VSD0000000111" : "VSD0000000112"}
:23G:NEWM
:98A::PREP//20260105
:16R:LINK
:13A::LINK//518
:20C::RELA//DEMC2601-000001
:16S:LINK
:16S:GENL
:16R:TRADDET
:98A::SETT//20260105
:35B:/VN/DEMC2601
:70E::SPRO//
:16S:TRADDET
:16R:FIAC
:36B::SETT//UNIT/10
:95P::ACOW//VSDDEMXX
:97A::SAFE//DEM0000001
:16S:FIAC
:16R:SETDET
:22F::SETR//TRAD
:22F::STCO//NPAR
:16R:SETPRTY
:95P::PSET//VSDSVN03
:16S:SETPRTY
:16R:SETPRTY
:95P::${party}//VSDDEMXX
:97A::SAFE//DEM0000002
:16S:SETPRTY
:16S:SETDET`,
    opt: ["98A::PREP", "70E::SPRO"], empty: ["70E::SPRO"],
    links: [["20C::RELA", "carbon.mt518.newm", "20C::TRRF"]],
    flow: { after: "carbon.mt518.newm", by: "RELA", when: { key: "22H::BUSE", value: mt === "544" ? "BUYI" : "SELL" }, closes: true, check: true },
  });
  const LINK_PREV = [["20C::PREV", "carbon.mt518.newm", "20C::SEME"]];

  FinCatalog.add("carbon", [
    {
      id: "carbon.mt518.newm", mt: "518", sub: "", dir: "in", sampled: true,
      name: ["Thông báo KQGD và nghĩa vụ thanh toán carbon", "Carbon trade result and settlement obligation"],
      desc: ["VSD thông báo kết quả giao dịch hạn ngạch / tín chỉ và nghĩa vụ thanh toán cho bên mua / bên bán.", "VSD notifies the quota / credit trade result and settlement obligation to the buyer / seller."],
      step: ["Bước đầu thanh toán; Công ty chứng khoán trả lời bằng MT598 305.", "First settlement step; the securities company replies with MT598 305."],
      key: ["O518", ":23G:NEWM"], ref: "carbon spec v05 bảng 39, 40; điện mẫu Carbon MT518",
      body: mt518("VSD0000000110", "NEWM", "TRTP", "", "SETT", ""),
      opt: ["19A::SETT", "70E::TPRO"], empty: ["20C::PREV", "70E::TPRO"],
      mean: { "95R::BUYR": ["Thành viên bên mua (bên bán dùng 95R::SELL + 95P::DEAG)", "Buyer member (the seller side uses 95R::SELL + 95P::DEAG)"] },
      reply: [
        { to: "carbon.mt598.305", map: { "20C::PREV": "20C::SEME", "20C::RELA": "20C::TRRF" }, ref: "carbon spec v05 bảng 41; STP template.go:71; mẫu thật Carbon MT598.305" },
        { to: "carbon.mt544.link518", when: { key: "22H::BUSE", value: "BUYI" }, map: { "20C::RELA": "20C::TRRF", "98A::SETT": "98A::SETT", "35B": "35B", "36B::SETT": "36B::SETT", "FIAC/97A::SAFE": "70D::REGI" }, ref: "carbon spec v05 bảng 42; mẫu thật Carbon MT544" },
        { to: "carbon.mt546.link518", when: { key: "22H::BUSE", value: "SELL" }, map: { "20C::RELA": "20C::TRRF", "98A::SETT": "98A::SETT", "35B": "35B", "36B::SETT": "36B::SETT", "FIAC/97A::SAFE": "70D::REGI" }, ref: "carbon spec v05 bảng 43; mẫu thật Carbon MT546" },
        { to: "carbon.mt518.corr", map: { "20C::PREV": "20C::SEME", "20C::TRRF": "20C::TRRF", "98C::TRAD": "98C::TRAD", "98A::SETT": "98A::SETT", "90B::DEAL": "90B::DEAL", "19A::SETT": "19A::SETT", "22H::BUSE": "22H::BUSE", "22H::PAYM": "22H::PAYM", "36B::CONF": "36B::SETT", "35B": "35B", "20C::PROC": "20C::PROC", "70D::REGI": "70D::REGI" }, ref: "carbon spec v05 bảng 46, 47; mẫu thật Carbon MT518" },
        { to: "carbon.mt518.canc", map: { "20C::PREV": "20C::SEME", "20C::TRRF": "20C::TRRF", "98C::TRAD": "98C::TRAD", "98A::SETT": "98A::SETT", "90B::DEAL": "90B::DEAL", "19A::SETT": "19A::SETT", "22H::BUSE": "22H::BUSE", "22H::PAYM": "22H::PAYM", "36B::CONF": "36B::SETT", "35B": "35B", "20C::PROC": "20C::PROC", "70D::REGI": "70D::REGI" }, ref: "carbon spec v05 bảng 44, 45; mẫu thật Carbon MT518" },
      ],
      dev: [FRACTION],
    },
    {
      id: "carbon.mt518.corr", mt: "518", sub: "", dir: "in", sampled: true,
      name: ["Điều chỉnh thông báo KQGD carbon", "Carbon trade result correction"],
      desc: ["VSD gửi KQGD đã sửa, PREV trỏ tới MT518 bị thay thế.", "VSD sends a corrected trade result; PREV points to the replaced MT518."],
      step: ["Sau MT518 NEWM; Công ty chứng khoán xác nhận lại bằng MT598 305.", "After MT518 NEWM; the securities company confirms again with MT598 305."],
      key: ["O518", ":23G:NEWM", ":20C::PREV//*"], ref: "carbon spec v05 bảng 46, 47; điện mẫu Carbon MT518",
      body: mt518("VSD0000000113", "NEWM", "TRTR", "VSD0000000110", "CONF", ""),
      opt: ["19A::SETT", "70E::TPRO"], empty: ["70E::TPRO"],
      links: LINK_PREV,
      flow: { after: "carbon.mt518.newm", by: "PREV", optional: true },
      reply: [{ to: "carbon.mt598.305", map: { "20C::PREV": "20C::SEME", "20C::RELA": "20C::TRRF" }, ref: "carbon spec v05 bảng 41, 46–47; STP template.go:71" }],
      dev: [FRACTION],
    },
    {
      id: "carbon.mt518.canc", mt: "518", sub: "", dir: "in", sampled: true,
      name: ["Thông báo loại bỏ thanh toán giao dịch carbon", "Carbon trade settlement removal"],
      desc: ["VSD huỷ MT518 đã gửi (PREV) và loại giao dịch khỏi thanh toán; lý do ở 70E::TPRO.", "VSD cancels a sent MT518 (PREV) and removes the trade from settlement; reason in 70E::TPRO."],
      step: ["Sau MT518 NEWM, thay cho MT544/MT546.", "After MT518 NEWM, instead of MT544/MT546."],
      key: ["O518", ":23G:CANC"], ref: "carbon spec v05 bảng 44, 45; điện mẫu Carbon MT518",
      body: mt518("VSD0000000114", "CANC", "TRTR", "VSD0000000110", "CONF", "DEMO CANCEL REASON"),
      opt: ["19A::SETT", "70E::TPRO"],
      links: LINK_PREV,
      flow: { after: "carbon.mt518.newm", by: "PREV", optional: true, closes: true },
      dev: [FRACTION],
    },
    posting("carbon.mt544.link518", "544", "DEAG", "carbon spec v05 bảng 42; điện mẫu Carbon MT544"),
    posting("carbon.mt546.link518", "546", "REAG", "carbon spec v05 bảng 43; điện mẫu Carbon MT546"),
  ]);
})();

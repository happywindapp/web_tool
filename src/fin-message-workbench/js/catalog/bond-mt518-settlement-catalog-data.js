// Bond profile — MT518 trade result / cancellation and the MT544/MT546 settlement postings that follow.
(() => {
  const AFFM = { id: "bond.dev.affm-bic", ref: "spec 20.3 bảng 56, 61", spec: ":95R::AFFM//VSDSVN18", code: ":95R::AFFM//VSDSVN01", note: ["Spec ghi bên xác nhận VSDSVN18; điện thật dùng BIC của kết nối (VSDSVN01). Chỉ để tham khảo.", "The spec names VSDSVN18 as affirming party; real messages use the connection BIC (VSDSVN01). Informational only."] };
  const FRACTION = { id: "bond.dev.98c-fraction", ref: "spec 20.3 bảng 56", spec: ":98C::TRAD//20260102093000", code: ":98C::TRAD//20260102093000.000000", note: ["Spec 8!n6!n; điện thật thêm phần lẻ giây.", "Spec is 8!n6!n; real messages add fractional seconds."] };
  const DEAL = { id: "bond.dev.90b-deal-no-actu", ref: "spec 20.3 bảng 56; điện mẫu Bond MT518", spec: ":90B::DEAL//ACTU/VND100000,", code: ":90B::DEAL//VND100000", note: ["Spec 4!c/3!a15d (ACTU/ + loại tiền + giá); điện thật bỏ ACTU/.", "Spec is 4!c/3!a15d (ACTU/ + currency + price); real messages drop ACTU/."] };
  const posting = (id, mt, party, sampleRef) => ({
    id, mt, sub: "", dir: "in", sampled: true,
    name: mt === "544" ? ["Ghi tăng TPRL cho bên mua", "Private-bond credit to buyer"] : ["Ghi giảm TPRL bên bán", "Private-bond debit to seller"],
    desc: mt === "544" ? ["VSD hạch toán tăng trái phiếu vào tài khoản nhà đầu tư bên mua sau thanh toán.", "VSD credits the bonds to the buyer's account after settlement."] : ["VSD hạch toán giảm trái phiếu khỏi tài khoản nhà đầu tư bên bán.", "VSD debits the bonds from the seller's account."],
    step: ["Bước cuối của thanh toán giao dịch TPRL, sau MT598 222.", "Final step of private-bond trade settlement, after MT598 222."],
    key: [`O${mt}`, ":13A::LINK//518"], ref: sampleRef,
    body: `:16R:GENL
:20C::SEME//${mt === "544" ? "VSD0000000011" : "VSD0000000012"}
:23G:NEWM
:98A::PREP//20260105
:16R:LINK
:13A::LINK//518
:20C::RELA//DEMB2601-000001
:16S:LINK
:16S:GENL
:16R:TRADDET
:98A::ESET//20260105
:35B:/VN/DEMB2601
:70E::SPRO//
:16S:TRADDET
:16R:FIAC
:36B::ESTT//UNIT/10000
:95P::ACOW//VSDDEMXX
:97A::SAFE//DEM0000001
:16S:FIAC
:16R:SETDET
:22F::SETR//TRAD
:22F::STCO//NPAR
:16R:SETPRTY
:95P::PSET//VSDSVN01
:16S:SETPRTY
:16R:SETPRTY
:95P::${party}//VSDDEMXX
:97A::SAFE//DEM0000002
:16S:SETPRTY
:16S:SETDET`,
    opt: ["98A::PREP", "70E::SPRO"], empty: ["70E::SPRO"],
    links: [["20C::RELA", "bond.mt518.newm", "20C::TRRF"]],
    flow: { after: "bond.mt518.newm", by: "RELA", when: { key: "22H::BUSE", value: mt === "544" ? "BUYI" : "SELL" }, closes: true, check: true },
  });
  const confdet = (buse, extra) => `:16R:CONFDET
:98C::TRAD//20260102093000.000000
:98A::SETT//20260105
:90B::DEAL//VND100000
:19A::SETT//VND1000000000
:22H::BUSE//${buse}
:22H::PAYM//APMT
:16R:CONFPRTY
:95R::AFFM//VSDSVN01
:16S:CONFPRTY
${extra}:36B::CONF//UNIT/10000
:35B:/VN/DEMB2601`;

  FinCatalog.add("bond", [
    {
      id: "bond.mt518.newm", mt: "518", sub: "", dir: "in", sampled: true,
      name: ["Thông báo KQGD và nghĩa vụ thanh toán TPRL", "Private-bond trade result and settlement obligation"],
      desc: ["VSD thông báo kết quả giao dịch trái phiếu riêng lẻ và nghĩa vụ thanh toán cho bên mua / bên bán.", "VSD notifies the private-bond trade result and settlement obligation to the buyer / seller."],
      step: ["Bước đầu thanh toán; Công ty chứng khoán trả lời bằng MT598 222.", "First settlement step; the securities company replies with MT598 222."],
      key: ["O518", ":23G:NEWM"], ref: "spec 20.3 bảng 56, 57; điện mẫu Bond MT518",
      body: `:16R:GENL
:20C::SEME//VSD0000000010
:23G:NEWM
:22F::TRTR//TRAD
:16R:LINK
:20C::PREV//
:16S:LINK
:16R:LINK
:20C::TRRF//DEMB2601-000001
:16S:LINK
:16S:GENL
${confdet("BUYI", `:16R:CONFPRTY
:95R::BUYR//VSDDEMXX
:16S:CONFPRTY
`)}
:70E::TPRO//
:16S:CONFDET
:16R:SETDET
:22F::SETR//TRAD
:16R:SETPRTY
:95P::REAG//VSDDEMXX
:20C::PROC//DEM0000000101
:70D::REGI//DEM0000001
:16S:SETPRTY
:16S:SETDET`,
      opt: ["19A::SETT", "70E::TPRO"], empty: ["20C::PREV", "70E::TPRO"],
      reply: [
        { to: "bond.mt598.222", map: { "20C::PREV": "20C::SEME", "20C::RELA": "20C::TRRF" }, ref: "spec 20.3 bảng 58; STP template.go:55; mẫu thật Bond MT598.222" },
        { to: "bond.mt544.link518", when: { key: "22H::BUSE", value: "BUYI" }, map: { "20C::RELA": "20C::TRRF", "98A::ESET": "98A::SETT", "35B": "35B", "36B::ESTT": "36B::CONF", "FIAC/97A::SAFE": "70D::REGI" }, ref: "spec 20.3 bảng 60; researcher-bond §3.3 & §6; mẫu thật Bond MT544" },
        { to: "bond.mt546.link518", when: { key: "22H::BUSE", value: "SELL" }, map: { "20C::RELA": "20C::TRRF", "98A::ESET": "98A::SETT", "35B": "35B", "36B::ESTT": "36B::CONF", "FIAC/97A::SAFE": "70D::REGI" }, ref: "spec 20.3 bảng 59; researcher-bond §3.3 & §6; mẫu thật Bond MT546" },
      ],
      dev: [
        AFFM,
        FRACTION,
        DEAL,
        { id: "bond.dev.518-tpro", ref: "spec 20.3 bảng 56", spec: ":70E::SPRO//", code: ":70E::TPRO//", note: ["Spec ghi 70E::SPRO; điện thật dùng 70E::TPRO.", "The spec names 70E::SPRO; real messages use 70E::TPRO."] },
      ],
    },
    {
      id: "bond.mt518.canc", mt: "518", sub: "", dir: "in", sampled: false,
      name: ["Thông báo loại bỏ thanh toán giao dịch TPRL", "Private-bond trade settlement removal"],
      desc: ["VSD huỷ MT518 đã gửi (PREV) và loại giao dịch khỏi thanh toán, lý do ở 70E::TPRO.", "VSD cancels a previously sent MT518 (PREV) and removes the trade from settlement; reason in 70E::TPRO."],
      step: ["Sau MT518 NEWM, thay cho MT544/MT546.", "After MT518 NEWM, instead of MT544/MT546."],
      key: ["O518", ":23G:CANC"], ref: "spec 20.3 bảng 61",
      body: `:16R:GENL
:20C::SEME//VSD0000000013
:23G:CANC
:22F::TRTR//TRAD
:16R:LINK
:20C::PREV//VSD0000000010
:16S:LINK
:16R:LINK
:20C::TRRF//DEMB2601-000001
:16S:LINK
:16S:GENL
${confdet("BUYI", `:16R:CONFPRTY
:95R::SELL//VSDDEMXX
:16S:CONFPRTY
:16R:CONFPRTY
:95R::BUYR//VSDDEMXX
:16S:CONFPRTY
`)}
:70E::TPRO//DEMO CANCEL REASON
:16S:CONFDET
:16R:SETDET
:22F::SETR//TRAD
:16R:SETPRTY
:95P::DEAG//VSDDEMXX
:20C::PROC//DEM0000000101
:70D::REGI//DEM0000001
:16S:SETPRTY
:16S:SETDET`,
      opt: ["19A::SETT", "70E::TPRO"],
      links: [["20C::PREV", "bond.mt518.newm", "20C::SEME"]],
      flow: { after: "bond.mt518.newm", by: "PREV", optional: true, closes: true },
      dev: [AFFM, FRACTION, DEAL],
    },
    posting("bond.mt544.link518", "544", "DEAG", "spec 20.3 bảng 60; điện mẫu Bond MT544"),
    posting("bond.mt546.link518", "546", "REAG", "spec 20.3 bảng 59; điện mẫu Bond MT546"),
  ]);
})();

// Bond profile — MT598 trade confirmation, invalid trade notice, cash allocation and report request.
FinCatalog.add("bond", [
  {
    id: "bond.mt598.222", mt: "598", sub: "222", dir: "out", sampled: true,
    name: ["Chấp thuận / từ chối KQGD TPRL", "Accept / reject private-bond trade result"],
    desc: ["Công ty chứng khoán xác nhận (CONF) hoặc từ chối (REJT) kết quả giao dịch và nghĩa vụ thanh toán VSD đã gửi qua MT518.", "The securities company confirms (CONF) or rejects (REJT) the trade result and settlement obligation VSD sent in MT518."],
    step: ["Sau khi nhận MT518; VSD tiếp tục bằng MT544/MT546.", "After receiving MT518; VSD continues with MT544/MT546."],
    key: ["I598", ":12:222|208|305"], ref: "spec 20.3 bảng 58; STP template.go:55",
    body: `:20:DEM0000000005
:12:222
:77E:TRADE
:16R:GENL
:23G:NEWM
:16R:LINK
:20C::PREV//VSD0000000010
:16S:LINK
:16R:STAT
:20C::RELA//DEMB2601-000001
:25D::STAT//CONF
:16S:STAT
:16S:GENL`,
    opt: ["98A::PREP", "70D::REAS"],
    links: [["20C::PREV", "bond.mt518.newm", "20C::SEME"], ["20C::RELA", "bond.mt518.newm", "20C::TRRF"]],
    flow: { after: "bond.mt518.newm", by: "PREV|RELA" },
    dev: [
      { id: "bond.dev.trade-confirm-subcode", ref: "spec 20.3 bảng 58; STP template.go:57", spec: ":12:208", code: ":12:222", note: ["Spec dùng mã con 208, code dùng 222; điện thật còn có 305 kèm :77E::PROC//TRADE. Parser nhận cả ba.", "Spec uses sub-code 208, the code 222; real messages also use 305 with :77E::PROC//TRADE. The parser accepts all three."] },
      { id: "bond.dev.stat-qualifier", ref: "spec 20.3 bảng 58; STP template.go:65", spec: ":20C::STAT//DEMB2601-000001", code: ":20C::RELA//DEMB2601-000001", note: ["Spec ghi mã giao dịch ở 20C::STAT, code dùng 20C::RELA.", "The spec puts the trade reference in 20C::STAT, the code uses 20C::RELA."] },
    ],
  },
  {
    id: "bond.mt598.000", mt: "598", sub: "000", dir: "in", sampled: false,
    name: ["Thông báo KQGD TPRL không hợp lệ", "Invalid private-bond trade notice"],
    desc: ["VSD báo kết quả giao dịch không hợp lệ và bị loại, kèm lý do.", "VSD reports a trade result as invalid and removed, with the reason."],
    step: ["Thay cho MT518 khi giao dịch không đủ điều kiện thanh toán.", "Sent instead of MT518 when the trade cannot be settled."],
    key: ["O598", ":12:000"], ref: "spec 20.3 bảng 55; STP model/stp_o598.go:101",
    body: `:20:VSD0000000004
:12:000
:77E:ERRTRADE
:16R:GENL
:23G:CANC
:22F::TRTR//TRAD
:16R:LINK
:20C::TRRF//DEMB2601-000001
:70D::REAS//1
:16S:LINK
:16S:GENL`,
    opt: ["70D::REAS"],
    mean: { "70D::REAS": ["Mã lý do KQGD không hợp lệ (1–11, vd 1 = thiếu thông tin tài khoản lưu ký)", "Invalid trade reason code (1–11, e.g. 1 = missing custody account information)"] },
    links: [["20C::TRRF", "bond.mt518.newm", "20C::TRRF"]],
    flow: { after: "bond.mt518.newm", by: "TRRF", optional: true, closes: true },
  },
  {
    id: "bond.mt598.010", mt: "598", sub: "010", dir: "out", sampled: false,
    name: ["Thông báo kết quả phân bổ tiền, TPRL cho NĐT", "Cash / private-bond allocation result to investors"],
    desc: ["Công ty chứng khoán báo VSD tổng hợp kết quả phân bổ tiền và trái phiếu cho nhà đầu tư sau thanh toán.", "The securities company reports the cash and bond allocation summary for investors after settlement."],
    step: ["Sau thanh toán; huỷ bằng MT598 011.", "After settlement; cancelled with MT598 011."],
    key: ["I598", ":12:010"], ref: "spec 20.3 bảng 63; STP template.go:147",
    body: `:20:DEM0000000006
:12:010
:77E:CASH
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:70E::SPRO//20260102
20260105
10
1000000000
1000000000
DEMO NOTE
:16S:GENL`,
    mean: { "70E::SPRO": ["Dòng: ngày GD, ngày TT, tổng số TK, tổng tiền, tổng giá trị, ghi chú", "Lines: trade date, settlement date, account count, total cash, total value, note"] },
    reply: [{ to: "bond.mt598.011", map: { "20C::RELA": "20" }, ref: "spec 20.3 bảng 64; STP template.go:163" }],
    dev: [
      { id: "bond.bug.010-77e-literal", ref: "STP template.go:150", spec: ":77E:CASH", code: ":77E::CASH//abc", note: ["Template code ghi cứng chuỗi thử nghiệm; mặc định dùng dạng đúng spec.", "The code template hard-codes a test string; the default uses the spec form."] },
      { id: "bond.dev.010-spro-lines", ref: "spec 20.3 bảng 63; STP template.go:154", spec: "5 dòng: ngày GD, ngày TT, số TK, tổng tiền, ghi chú", code: "6 dòng: thêm tổng giá trị trước ghi chú", note: ["Code thêm dòng tổng giá trị nên ghi chú thành dòng 6.", "The code adds a total-value line, pushing the note to line 6."] },
    ],
  },
  {
    id: "bond.mt598.011", mt: "598", sub: "011", dir: "out", sampled: false,
    name: ["Huỷ thông báo kết quả phân bổ", "Cancel allocation result"],
    desc: ["Huỷ thông báo phân bổ tiền, TPRL đã gửi bằng MT598 010, kèm lý do.", "Cancels an allocation result sent with MT598 010, with a reason."],
    step: ["Sau MT598 010.", "After MT598 010."],
    key: ["I598", ":12:011"], ref: "spec 20.3 bảng 64; STP template.go:163",
    body: `:20:DEM0000000007
:12:011
:77E:CASH
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:16R:LINK
:20C::RELA//DEM0000000006
:16S:LINK
:16S:GENL
:16R:STAT
:25D::IPRC//REJT
:70D::REAS//DEMO REASON
:16S:STAT`,
    opt: ["98A::PREP", "70D::REAS"],
    links: [["20C::RELA", "bond.mt598.010", "20"]],
    flow: { after: "bond.mt598.010", by: "RELA", optional: true, closes: true },
  },
  {
    id: "bond.mt598.003", mt: "598", sub: "003", dir: "out", sampled: false,
    name: ["Yêu cầu tra xuất báo cáo nghiệp vụ", "Business report request"],
    desc: ["Công ty chứng khoán yêu cầu VSD xuất báo cáo theo mã (13B) và tham số (77E); VSD trả kết quả qua FileAct.", "The securities company requests a VSD report by code (13B) and parameters (77E); VSD returns it via FileAct."],
    step: ["Độc lập; kết quả trả qua FileAct, không phải điện FIN.", "Standalone; the result comes via FileAct, not a FIN message."],
    key: ["I598", ":12:003"], ref: "spec 20.3 bảng 109, 111–113",
    body: `:20:DEM0000000008
:12:003
:77E:CACODE:0000000001
BRID:0008
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:13B::STAT//CA029
:16S:GENL`,
    opt: ["98A::PREP"],
    mean: { "77E": ["Tham số báo cáo, mỗi dòng 'TÊN:giá trị' (CACODE, BRID, MICODE…)", "Report parameters, one 'NAME:value' per line (CACODE, BRID, MICODE…)"] },
    dev: [{ id: "bond.dev.003-no-template", ref: "STP template.go:398", spec: "MT598 003 theo bảng 109", code: "Template rỗng", note: ["Code chưa có template cho yêu cầu báo cáo Bond; điện dựng theo spec.", "The code has no template for the Bond report request; the message follows the spec."] }],
  },
]);

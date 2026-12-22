// Bond profile — corporate action confirmation (MT598 005/006, MT564/567/568) and the F21 ACK/NAK.
FinCatalog.add("bond", [
  {
    id: "bond.mt598.005", mt: "598", sub: "005", dir: "out", sampled: false,
    name: ["Xác nhận danh sách phân bổ quyền", "Confirm rights allocation list"],
    desc: ["Công ty chứng khoán xác nhận (CONF) hoặc từ chối (REJT) báo cáo phân bổ quyền VSD gửi.", "The securities company confirms (CONF) or rejects (REJT) the rights allocation report sent by VSD."],
    step: ["Sau khi nhận báo cáo phân bổ quyền; VSD trả MT567.", "After receiving the rights allocation report; VSD replies with MT567."],
    key: ["I598", ":12:005"], ref: "spec 20.3 bảng 81; STP template.go:303",
    body: `:20:DEM0000000013
:12:005
:77E:TRADE
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:20C::STAT//CA069DEM0001
:25D::STAT//CONF
:16S:GENL`,
    opt: ["98A::PREP"],
    mean: { "77E": ["Code ghi TRADE; spec ghi CAINFO kèm RPTID, TXNUM, TRANDATE", "The code writes TRADE; the spec writes CAINFO with RPTID, TXNUM, TRANDATE"], "20C::STAT": ["Tên tệp báo cáo được xác nhận", "Name of the confirmed report file"] },
    reply: [{ to: "bond.mt598.006", map: { "20C::PREV": "20" }, ref: "spec 20.3 bảng 81; STP template.go:317" }],
    dev: [
      { id: "bond.dev.005-77e", ref: "spec 20.3 bảng 81; STP template.go:306, 320", spec: ":77E:CAINFO", code: ":77E:TRADE", note: ["Spec dùng CAINFO kèm tham số báo cáo; code ghi TRADE, không có tham số.", "The spec uses CAINFO with report parameters; the code writes TRADE without them."] },
      { id: "bond.bug.005-006-stray-16s-stat", ref: "STP template.go:313, 327", spec: "20C::STAT, 25D::STAT nằm trực tiếp trong GENL", code: ":16S:STAT không có :16R:STAT", note: ["Template code đóng khối STAT chưa từng mở, làm lệch cây sequence; mặc định dùng dạng đúng spec.", "The code template closes a STAT block it never opened, breaking the sequence tree; the default uses the spec form."] },
    ],
  },
  {
    id: "bond.mt598.006", mt: "598", sub: "006", dir: "out", sampled: false,
    name: ["Huỷ xác nhận danh sách phân bổ quyền", "Cancel rights allocation confirmation"],
    desc: ["Huỷ điện MT598 005 đã gửi (PREV).", "Cancels a previously sent MT598 005 (PREV)."],
    step: ["Sau MT598 005; VSD trả MT567.", "After MT598 005; VSD replies with MT567."],
    key: ["I598", ":12:006"], ref: "spec 20.3 bảng 81; STP template.go:317",
    body: `:20:DEM0000000014
:12:006
:77E:TRADE
:16R:GENL
:23G:CANC
:98A::PREP//20260102
:16R:LINK
:20C::PREV//DEM0000000013
:16S:LINK
:25D::STAT//CONF
:16S:GENL`,
    opt: ["98A::PREP"],
    mean: { "77E": ["Code ghi TRADE; spec ghi CAINFO kèm RPTID, TXNUM, TRANDATE", "The code writes TRADE; the spec writes CAINFO with RPTID, TXNUM, TRANDATE"] },
    links: [["20C::PREV", "bond.mt598.005", "20"]],
    flow: { after: "bond.mt598.005", by: "PREV", optional: true, closes: true },
    dev: [
      { id: "bond.dev.005-77e", ref: "spec 20.3 bảng 81; STP template.go:306, 320", spec: ":77E:CAINFO", code: ":77E:TRADE", note: ["Spec dùng CAINFO kèm tham số báo cáo; code ghi TRADE, không có tham số.", "The spec uses CAINFO with report parameters; the code writes TRADE without them."] },
      { id: "bond.dev.006-missing-stat", ref: "spec 20.3 bảng 81; STP template.go:317", spec: ":20C::STAT//CA069DEM0001", code: "Không có 20C::STAT", note: ["Code huỷ xác nhận không gửi tên tệp báo cáo.", "The code's cancellation omits the report file name."] },
      { id: "bond.bug.005-006-stray-16s-stat", ref: "STP template.go:313, 327", spec: "20C::STAT, 25D::STAT nằm trực tiếp trong GENL", code: ":16S:STAT không có :16R:STAT", note: ["Template code đóng khối STAT chưa từng mở, làm lệch cây sequence; mặc định dùng dạng đúng spec.", "The code template closes a STAT block it never opened, breaking the sequence tree; the default uses the spec form."] },
    ],
  },
  {
    id: "bond.mt564", mt: "564", sub: "", dir: "in", sampled: false,
    name: ["Thông báo đợt thực hiện quyền", "Corporate action notification"],
    desc: ["VSD thông báo đợt thực hiện quyền trái phiếu (lãi, gốc, hội nghị, hoán đổi, bán lại…).", "VSD announces a bond corporate action (interest, redemption, meeting, conversion, put…)."],
    step: ["Mở đầu nghiệp vụ quyền; tiếp theo MT568 / báo cáo phân bổ.", "Starts the corporate action; followed by MT568 / allocation reports."],
    key: ["O564"], ref: "spec 20.3 bảng 69, 70",
    body: `:16R:GENL
:20C::CORP//VSD0000000020
:23G:NEWM
:22F::CAEV//INTR
:98A::PREP//20260102
:25D::PROC//COMP
:16S:GENL
:16R:USECU
:35B:/VN/DEMB2601
:16R:ACCTINFO
:95P::ACOW//VSDDEMXX
:97A::SAFE//GENR
:16S:ACCTINFO
:16S:USECU
:16R:CADETL
:98A::RDTE//20260110
:16S:CADETL
:16R:CAOPTN
:13A::CAON//001
:22F::CAOP//CASH
:17B::DFLT//Y
:16S:CAOPTN`,
    opt: ["98A::PREP", "95P::ACOW", "CADETL/", "CAOPTN/"],
  },
  {
    id: "bond.mt567", mt: "567", sub: "", dir: "in", sampled: false,
    name: ["Trạng thái xử lý xác nhận quyền", "Corporate action status"],
    desc: ["VSD báo trạng thái xử lý của đợt quyền hoặc của điện xác nhận phân bổ quyền.", "VSD reports the processing status of an event or of the rights allocation confirmation."],
    step: ["Trả lời MT598 005 / 006.", "Reply to MT598 005 / 006."],
    key: ["O567"], ref: "spec 20.3 bảng 71, 72; STP model o567",
    body: `:16R:GENL
:20C::CORP//VSD0000000021
:23G:EVST
:22F::CAEV//INTR
:98A::PREP//20260102
:16R:LINK
:13A::LINK//598
:20C::RELA//DEM0000000013
:16S:LINK
:16R:STAT
:25D::IPRC//PACK
:16S:STAT
:16S:GENL`,
    opt: ["98A::PREP", "13A::LINK"],
    links: [["20C::RELA", ["bond.mt598.005", "bond.mt598.006"], "20"]],
    dev: [{ id: "bond.dev.567-link-598", ref: "spec 20.3 bảng 71; STP model o567", spec: ":13A::LINK//564", code: ":13A::LINK//598", note: ["Code chỉ xử lý MT567 trả lời MT598 005/006; MT567 cho đợt quyền (LINK 564/565) chưa được đọc.", "The code only handles MT567 replying to MT598 005/006; MT567 for events (LINK 564/565) is not read."] }],
  },
  {
    id: "bond.mt568", mt: "568", sub: "", dir: "in", sampled: false,
    name: ["Thông tin bổ sung đợt thực hiện quyền", "Corporate action narrative"],
    desc: ["VSD gửi thông tin bổ sung dạng văn bản cho đợt thực hiện quyền.", "VSD sends additional narrative for a corporate action."],
    step: ["Sau MT564.", "After MT564."],
    key: ["O568"], ref: "spec 20.3 bảng 73, 74",
    body: `:16R:GENL
:20C::CORP//VSD0000000020
:23G:NEWM
:22F::CAEV//INTR
:98A::PREP//20260102
:16R:LINK
:13A::LINK//564
:20C::CORP//VSD0000000020
:16S:LINK
:16S:GENL
:16R:USECU
:95P::ACOW//VSDDEMXX
:97A::SAFE//GENR
:35B:/VN/DEMB2601
:16S:USECU
:16R:ADDINFO
:70E::ADTX//DEMO ADDITIONAL INFORMATION
:16S:ADDINFO`,
    opt: ["98A::PREP", "13A::LINK", "95P::ACOW", "ADDINFO/"],
    links: [["20C::CORP", "bond.mt564", "20C::CORP"]],
    flow: { after: "bond.mt564", by: "CORP", optional: true },
  },
  {
    id: "bond.ack", mt: "021", sub: "", dir: "in", ack: true, sampled: true,
    name: ["ACK / NAK của VSD (F21)", "VSD ACK / NAK (F21)"],
    desc: ["VSD báo đã nhận (451=0) hoặc từ chối (451=1, lý do ở 405) điện vừa gửi; phía sau là bản sao điện gốc.", "VSD acknowledges (451=0) or rejects (451=1, reason in 405) the message just sent; a copy of the original follows."],
    step: ["Ngay sau mỗi điện Công ty chứng khoán gửi đi.", "Right after every message the securities company sends."],
    key: ["F21"], ref: "spec 20.3 §ACK/NAK, bảng 114; điện mẫu ACK",
    body: "{177:20260102 10:15:00}{451:0}",
    nak: "{177:20260102 10:15:00}{451:1}{405:[T32] Input invalid[ADTXL1] ; }",
  },
]);

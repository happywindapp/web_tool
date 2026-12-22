// Carbon profile — MT598 trade confirmation, allocation, report request, balance confirmation and instrument notices.
(() => {
  const balance = (ref, sub, fn, link) => `:20:${ref}
:12:${sub}
:77E:BALANCE
RPTID:QS001
TRANDATE:20260102
BRID:0009
:16R:GENL
:23G:${fn}
:98A::PREP//20260102
${link}:20C::STAT//QS001DEM0001
:25D::STAT//CONF
:16S:GENL`;
  const BALANCE_MEAN = { "77E": ["Dòng 1 BALANCE; tiếp theo RPTID, TRANDATE, BRID (0009 = Các-bon)", "Line 1 BALANCE; then RPTID, TRANDATE, BRID (0009 = Carbon)"], "20C::STAT": ["Số hiệu tệp báo cáo số dư VSD đã gửi", "Reference of the balance report file VSD sent"] };
  const ALLOC_SUB = { id: "carbon.dev.allocation-subcode", ref: "carbon spec v05 bảng 48, 49; STP template.go:331, 346", spec: ":12:010 / :12:011", code: ":12:308 / :12:309", note: ["Spec Carbon dùng 010/011 như Bond; code Carbon dùng 308/309.", "The Carbon spec uses 010/011 like Bond; the Carbon code uses 308/309."] };
  const instrument = (id, sub, mode, sampled, name, desc, code, body, extra) => ({
    id, mt: "598", sub, dir: "in", sampled, name, desc,
    step: ["VSD tự gửi khi có mã mới / huỷ mã; không cần trả lời.", "Sent by VSD when a code is added / removed; no reply needed."],
    key: ["O598", `:12:${sub}`], ref: extra.ref,
    body: `:20:${extra.vsdRef}
:12:${sub}
:77E:${mode}
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:35B:/VN/${code}
${body}
:16S:GENL`,
    opt: ["98A::PREP", ...(extra.opt || [])], mean: extra.mean, dev: extra.dev,
  });

  FinCatalog.add("carbon", [
    {
      id: "carbon.mt598.305", mt: "598", sub: "305", dir: "out", sampled: true,
      name: ["Chấp thuận / từ chối nghĩa vụ thanh toán carbon", "Accept / reject carbon settlement obligation"],
      desc: ["Công ty chứng khoán xác nhận (CONF) hoặc từ chối (REJT) KQGD và nghĩa vụ thanh toán nhận qua MT518.", "The securities company confirms (CONF) or rejects (REJT) the trade result and obligation received in MT518."],
      step: ["Sau MT518; VSD tiếp tục bằng MT544/MT546.", "After MT518; VSD continues with MT544/MT546."],
      key: ["I598", ":12:305"], ref: "carbon spec v05 bảng 41; STP template.go:71",
      body: `:20:DEM0000000106
:12:305
:77E::PROC//TRADE
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:16R:LINK
:20C::PREV//VSD0000000110
:16S:LINK
:16R:STAT
:20C::RELA//DEMC2601-000001
:25D::STAT//CONF
:16S:STAT
:16S:GENL`,
      opt: ["98A::PREP", "70D::REAS"],
      links: [["20C::PREV", "carbon.mt518.newm", "20C::SEME"], ["20C::RELA", "carbon.mt518.newm", "20C::TRRF"]],
      flow: { after: "carbon.mt518.newm", by: "PREV|RELA" },
    },
    {
      id: "carbon.mt598.000", mt: "598", sub: "000", dir: "in", sampled: false,
      name: ["Thông báo KQGD carbon không hợp lệ", "Invalid carbon trade notice"],
      desc: ["VSD báo kết quả giao dịch hạn ngạch / tín chỉ không hợp lệ, kèm lý do.", "VSD reports a quota / credit trade result as invalid, with the reason."],
      step: ["Thay cho MT518 khi giao dịch không đủ điều kiện.", "Sent instead of MT518 when the trade is not eligible."],
      key: ["O598", ":12:000"], ref: "carbon spec v05 bảng 38",
      body: `:20:VSD0000000104
:12:000
:77E::PROC//ERRTRADE
:16R:GENL
:23G:CANC
:22F::TRTR//TRAD
:16R:LINK
:20C::TRRF//DEMC2601-000001
:70D::REAS//DEMO REASON
:16S:LINK
:16S:GENL`,
      opt: ["77E::PROC", "70D::REAS"],
      links: [["20C::TRRF", "carbon.mt518.newm", "20C::TRRF"]],
      flow: { after: "carbon.mt518.newm", by: "TRRF", optional: true, closes: true },
    },
    {
      id: "carbon.mt598.308", mt: "598", sub: "308", dir: "out", sampled: true,
      name: ["Thông báo kết quả phân bổ carbon cho nhà đầu tư", "Carbon allocation result to investors"],
      desc: ["Tổng hợp kết quả phân bổ tiền và hạn ngạch / tín chỉ cho nhà đầu tư sau thanh toán.", "Summary of cash and quota / credit allocation to investors after settlement."],
      step: ["Sau thanh toán; huỷ bằng MT598 309.", "After settlement; cancelled with MT598 309."],
      key: ["I598", ":12:308|010"], ref: "carbon spec v05 bảng 48; STP template.go:331",
      body: `:20:DEM0000000107
:12:308
:77E:CASH
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:70E::SPRO//20260102
20260105
10
1000000000
1000000000
:16S:GENL`,
      mean: { "70E::SPRO": ["Dòng: ngày GD, ngày TT, tổng số TK, tổng tiền, tổng giá trị", "Lines: trade date, settlement date, account count, total cash, total value"] },
      reply: [{ to: "carbon.mt598.309", map: { "20C::RELA": "20" }, ref: "carbon spec v05 bảng 49; STP template.go:346" }],
      dev: [ALLOC_SUB],
    },
    {
      id: "carbon.mt598.309", mt: "598", sub: "309", dir: "out", sampled: false,
      name: ["Huỷ thông báo phân bổ carbon", "Cancel carbon allocation result"],
      desc: ["Huỷ MT598 308 đã gửi, kèm lý do.", "Cancels a sent MT598 308, with a reason."],
      step: ["Sau MT598 308.", "After MT598 308."],
      key: ["I598", ":12:309|011"], ref: "carbon spec v05 bảng 49; STP template.go:346",
      body: `:20:DEM0000000108
:12:309
:77E:CASH
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:16R:LINK
:20C::RELA//DEM0000000107
:16S:LINK
:16S:GENL
:16R:STAT
:25D::IPRC//REJT
:70D::REAS//DEMO REASON
:16S:STAT`,
      opt: ["98A::PREP", "70D::REAS"],
      links: [["20C::RELA", "carbon.mt598.308", "20"]],
      flow: { after: "carbon.mt598.308", by: "RELA", optional: true, closes: true },
      dev: [ALLOC_SUB, { id: "carbon.bug.309-empty-reas", ref: "STP template.go:359", spec: ":70D::REAS//DEMO REASON", code: ":70D::REAS//", note: ["Template code không có chỗ điền lý do nên luôn gửi 70D::REAS rỗng; mặc định có lý do.", "The code template has no reason placeholder, so 70D::REAS is always empty; the default carries a reason."] }],
    },
    {
      id: "carbon.mt598.320", mt: "598", sub: "320", dir: "out", sampled: true, b2: "I{MT}VSDSVN03XXXXN",
      name: ["Yêu cầu tra xuất báo cáo carbon", "Carbon report request"],
      desc: ["Yêu cầu VSD xuất báo cáo theo mã (13B) và tham số (77E); kết quả trả qua FileAct.", "Requests a VSD report by code (13B) and parameters (77E); the result comes via FileAct."],
      step: ["Độc lập; kết quả không phải điện FIN.", "Standalone; the result is not a FIN message."],
      key: ["I598", ":12:320|003"], ref: "carbon spec v05 bảng 28; STP template.go:386",
      body: `:20:DEM0000000109
:12:320
:77E:BRID:0009
TXDATE:20260102
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:13B::STAT//QS001
:16S:GENL`,
      opt: ["98A::PREP"],
      mean: { "77E": ["Tham số báo cáo, mỗi dòng 'TÊN:giá trị' (BRID, TXDATE…)", "Report parameters, one 'NAME:value' per line (BRID, TXDATE…)"] },
      dev: [{ id: "carbon.dev.report-subcode", ref: "carbon spec v05 bảng 28; STP template.go:388", spec: ":12:003", code: ":12:320", note: ["Spec dùng mã con 003; code và điện thật dùng 320.", "The spec uses sub-code 003; the code and real messages use 320."] }],
    },
    {
      id: "carbon.mt598.005", mt: "598", sub: "005", dir: "out", sampled: false,
      name: ["Xác nhận số dư hạn ngạch / tín chỉ", "Confirm quota / credit balance"],
      desc: ["Công ty chứng khoán xác nhận (CONF) hoặc từ chối (REJT) báo cáo số dư VSD gửi.", "The securities company confirms (CONF) or rejects (REJT) the balance report sent by VSD."],
      step: ["Sau khi nhận báo cáo số dư, trong hạn theo quy chế.", "After receiving the balance report, within the regulated deadline."],
      key: ["I598", ":12:005"], ref: "carbon spec v05 bảng 51",
      body: balance("DEM0000000110", "005", "NEWM", ""),
      opt: ["98A::PREP"], mean: BALANCE_MEAN,
      reply: [{ to: "carbon.mt598.006", map: { "20C::PREV": "20", "77E": "77E", "20C::STAT": "20C::STAT" }, ref: "carbon spec v05 bảng 51" }],
    },
    {
      id: "carbon.mt598.006", mt: "598", sub: "006", dir: "out", sampled: false,
      name: ["Huỷ xác nhận số dư hạn ngạch / tín chỉ", "Cancel quota / credit balance confirmation"],
      desc: ["Huỷ MT598 005 đã gửi (PREV).", "Cancels a sent MT598 005 (PREV)."],
      step: ["Sau MT598 005.", "After MT598 005."],
      key: ["I598", ":12:006"], ref: "carbon spec v05 bảng 51",
      body: balance("DEM0000000111", "006", "NEWM", ":16R:LINK\n:20C::PREV//DEM0000000110\n:16S:LINK\n"),
      opt: ["98A::PREP"], mean: BALANCE_MEAN,
      links: [["20C::PREV", "carbon.mt598.005", "20"]],
      flow: { after: "carbon.mt598.005", by: "PREV", optional: true, closes: true },
    },
    instrument("carbon.mt598.007", "007", "ISIN", true, ["Thông báo mã hạn ngạch đăng ký mới", "New quota code notice"], ["VSD thông báo mã hạn ngạch phát thải mới: kỳ tuân thủ, ngày giao dịch đầu / cuối.", "VSD announces a new emission quota code: compliance period, first / last trading date."], "DEMQ26",
      ":70E:SPRO//ALOW\n2026\n20260102\n20271231",
      { ref: "carbon spec v05 bảng 30; điện mẫu MT598 007", vsdRef: "VSD0000000105", opt: ["70E::FIAN"],
        mean: { "70E::SPRO": ["Dòng: ALOW, kỳ tuân thủ, ngày GD đầu, ngày GD cuối", "Lines: ALOW, compliance period, first trading date, last trading date"] },
        dev: [{ id: "carbon.dev.007-spro-single-colon", ref: "carbon spec v05 bảng 30; điện mẫu MT598 007", spec: ":70E::SPRO//ALOW", code: ":70E:SPRO//ALOW", note: ["Điện thật ghi 70E thiếu một dấu hai chấm.", "Real messages write 70E with a single colon."] }] }),
    instrument("carbon.mt598.008", "008", "ISIN", false, ["Thông báo mã tín chỉ đăng ký mới", "New credit code notice"], ["VSD thông báo mã tín chỉ các-bon mới: ngày cấp, ngày giao dịch đầu, tổ chức cấp.", "VSD announces a new carbon credit code: issue date, first trading date, issuer."], "DEMC2601",
      ":70E::FIAN//DEMO CARBON CREDIT\n:70E::SPRO//CRDT\n20260101\n20260102\nDEMO ISSUER",
      { ref: "carbon spec v05 bảng 31", vsdRef: "VSD0000000106", opt: ["70E::FIAN"],
        mean: { "70E::SPRO": ["Dòng: CRDT, ngày cấp, ngày GD đầu, tổ chức cấp", "Lines: CRDT, issue date, first trading date, issuer"] } }),
    instrument("carbon.mt598.100", "100", "DLST", true, ["Thông báo huỷ đăng ký mã tín chỉ", "Credit code delisting notice"], ["VSD thông báo mã tín chỉ bị huỷ đăng ký; sau đó gửi MT546 rút ký gửi cho các thành viên.", "VSD announces a delisted credit code; then sends MT546 withdrawals to members."], "DEMC2601",
      ":70E::FIAN//DEMO CARBON CREDIT\n20260301",
      { ref: "carbon spec v05 bảng 32; điện mẫu MT598 100", vsdRef: "VSD0000000107",
        mean: { "70E::FIAN": ["Dòng: tên đầy đủ mã tín chỉ, ngày hiệu lực huỷ", "Lines: full credit name, delisting effective date"] } }),
  ]);
})();

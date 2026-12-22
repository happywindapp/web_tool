// Bond profile — custody: deposit (540), withdrawal (542), their VSD postings and rejections, pledge (524/508).
(() => {
  const FIAC = (q, acow) => `:16R:FIAC
:36B::${q}//FAMT/10000
${acow ? ":95P::ACOW//VSDDEMXX\n" : ""}:97A::SAFE//DEM0000001
:16S:FIAC`;
  const setdet = (pset, party) => `:16R:SETDET
:22F::SETR//TRAD
:22F::STCO//PHYS
:16R:SETPRTY
${pset}
:16S:SETPRTY
:16R:SETPRTY
:95P::${party}//VSDDEMXX
:16S:SETPRTY
:16S:SETDET`;
  const genl = (seme, fn, link) => `:16R:GENL
:20C::SEME//${seme}
:23G:${fn}
:98A::PREP//20260102
${link}:16S:GENL`;

  FinCatalog.add("bond", [
    {
      id: "bond.mt540", mt: "540", sub: "", dir: "out", sampled: true, b2: "I{MT}VSDSVN02XXXXN",
      name: ["Yêu cầu ký gửi trái phiếu", "Bond deposit request"],
      desc: ["Công ty chứng khoán đề nghị VSD lưu ký trái phiếu vào tài khoản nhà đầu tư, kèm thông tin người sở hữu.", "The securities company asks VSD to deposit bonds into the investor account, with owner details."],
      step: ["VSD trả MT544 (thành công) hoặc MT548 (từ chối).", "VSD replies with MT544 (done) or MT548 (rejected)."],
      key: ["I540"], ref: "spec 20.3 bảng 19; STP template.go:222; điện mẫu Bond MT540",
      body: `${genl("DEM0000000009", "NEWM", ":16R:LINK\n:20C::PCTI//DEM0000000010\n:16S:LINK\n")}
:16R:TRADDET
:98A::SETT//20260105
:35B:/VN/DEMB2601
:16R:FIA
:12A::CLAS//NORM/1
:16S:FIA
:70E::SPRO//SHAR
:16S:TRADDET
:16R:FIAC
:36B::SETT//FAMT/10000
:70D::DENC//DEMO INVESTOR G?UWR?I DEMB2601
10000 TP
:95P::ACOW//VSDDEMXX
:97A::SAFE//DEM0000001
:16S:FIAC
${setdet(":95P::PSET//VSDSVN01", "DEAG")}
:16R:OTHRPRTY
:95Q::INVE//DEMO INVESTOR
19900101
VN
:95S::ALTE/VISD/IDNO/VN/000000000001
:70E::REGI//
DEMO ISSUING AUTHORITY
20200101
:16S:OTHRPRTY`,
      opt: ["98A::PREP", "LINK/", "70E::SPRO", "70D::DENC"],
      mean: { "95Q::INVE": ["Dòng: tên, ngày sinh / thành lập, quốc tịch", "Lines: name, birth / incorporation date, nationality"], "70E::REGI": ["Dòng: (trống), nơi cấp, ngày cấp giấy tờ", "Lines: (blank), place of issue, issue date"] },
      dev: [{ id: "bond.dev.540-95s-single-slash", ref: "spec 20.3 bảng 19; STP template.go:259", spec: ":95S::ALTE//VISD/IDNO/VN/000000000001", code: ":95S::ALTE/VISD/IDNO/VN/000000000001", note: ["MT540 ghi 95S một gạch (đúng cú pháp SWIFT có DSS); điện MT598 ghi hai gạch.", "MT540 writes 95S with one slash (SWIFT syntax with DSS); MT598 messages use two."] }],
    },
    {
      id: "bond.mt542", mt: "542", sub: "", dir: "out", sampled: false, b2: "I{MT}VSDSVN01XXXXN",
      name: ["Yêu cầu rút trái phiếu", "Bond withdrawal request"],
      desc: ["Công ty chứng khoán đề nghị VSD rút trái phiếu khỏi lưu ký.", "The securities company asks VSD to withdraw bonds from custody."],
      step: ["VSD trả MT546 (thành công) hoặc MT548 (từ chối).", "VSD replies with MT546 (done) or MT548 (rejected)."],
      key: ["I542"], ref: "spec 20.3 bảng 22; STP template.go:266",
      body: `${genl("DEM0000000011", "NEWM", ":16R:LINK\n:20C::PREV//DEM0000000011\n:16S:LINK\n:16R:LINK\n:20C::PCTI//DEM0000000010\n:16S:LINK\n")}
:16R:TRADDET
:98A::SETT//20260105
:35B:/VN/DEMB2601
:16R:FIA
:12A::CLAS//NORM/1
:16S:FIA
:70E::SPRO//DEMB2601
:16S:TRADDET
${FIAC("SETT", true)}
${setdet(":95C::PSET//VN", "REAG")}`,
      opt: ["98A::PREP", "LINK/", "70E::SPRO"],
      dev: [{ id: "bond.dev.542-prev-on-newm", ref: "spec 20.3 bảng 22; STP template.go:272", spec: "Chỉ có 20C::PREV khi 23G=CANC", code: ":20C::PREV//<chính SEME> khi NEWM", note: ["Code luôn gửi PREV bằng chính số SEME dù là điện mới.", "The code always sends PREV equal to its own SEME, even for a new message."] }],
    },
    {
      id: "bond.mt544.link540", mt: "544", sub: "", dir: "in", sampled: false,
      name: ["Xác nhận ký gửi trái phiếu thành công", "Bond deposit confirmed"],
      desc: ["VSD xác nhận đã hạch toán trái phiếu ký gửi vào tài khoản nhà đầu tư.", "VSD confirms the deposited bonds are posted to the investor account."],
      step: ["Trả lời MT540.", "Reply to MT540."],
      key: ["O544", ":13A::LINK//540"], ref: "spec 20.3 bảng 20",
      body: `${genl("VSD0000000014", "NEWM", ":16R:LINK\n:13A::LINK//540\n:20C::RELA//DEM0000000009\n:16S:LINK\n")}
:16R:TRADDET
:98A::ESET//20260105
:35B:/VN/DEMB2601
:16R:FIA
:12A::CLAS//NORM/1
:16S:FIA
:16S:TRADDET
${FIAC("ESTT", false)}
${setdet(":95P::PSET//VSDSVN01", "DEAG")}`,
      opt: ["98A::PREP", "70E::SPRO"],
      links: [["20C::RELA", "bond.mt540", "20C::SEME"]],
    },
    {
      id: "bond.mt546.link542", mt: "546", sub: "", dir: "in", sampled: false,
      name: ["Xác nhận rút / chuyển khoản trái phiếu thành công", "Bond withdrawal / transfer confirmed"],
      desc: ["VSD xác nhận đã ghi giảm trái phiếu theo yêu cầu rút (MT542) hoặc tất toán (MT598).", "VSD confirms the bond debit for a withdrawal (MT542) or account closure (MT598)."],
      step: ["Trả lời MT542.", "Reply to MT542."],
      key: ["O546", ":13A::LINK//542|598"], ref: "spec 20.3 bảng 23, 42",
      body: `${genl("VSD0000000015", "NEWM", ":16R:LINK\n:13A::LINK//542\n:20C::RELA//DEM0000000011\n:16S:LINK\n")}
:16R:TRADDET
:98A::ESET//20260105
:35B:/VN/DEMB2601
:16S:TRADDET
${FIAC("ESTT", false)}
${setdet(":95C::PSET//VN", "REAG")}`,
      opt: ["98A::PREP", "70E::SPRO"],
      links: [["20C::RELA", "bond.mt542", "20C::SEME"]],
    },
    {
      id: "bond.mt548", mt: "548", sub: "", dir: "in", sampled: false,
      name: ["Từ chối yêu cầu lưu ký / phong toả", "Custody / pledge request rejected"],
      desc: ["VSD từ chối yêu cầu ký gửi, rút, chuyển khoản hoặc phong toả; lý do ở 70D::REAS.", "VSD rejects a deposit, withdrawal, transfer or pledge request; reason in 70D::REAS."],
      step: ["Trả lời MT540 / MT542 / MT524 thay cho điện xác nhận.", "Reply to MT540 / MT542 / MT524 instead of a confirmation."],
      key: ["O548"], ref: "spec 20.3 bảng 21, 24, 27, 50",
      body: `:16R:GENL
:20C::SEME//VSD0000000016
:23G:INST
:98A::PREP//20260102
:16R:LINK
:13A::LINK//540
:20C::RELA//DEM0000000009
:16S:LINK
:16R:STAT
:25D::IPRC//REJT
:16R:REAS
:24B::REJT//NARR
:70D::REAS//DEMO REJECT REASON
:16S:REAS
:16S:STAT
:16S:GENL
:16R:SETTRAN
:35B:/VN/DEMB2601
:36B::SETT//FAMT/10000
:95P::ACOW//VSDDEMXX
:97A::SAFE//DEM0000001
:22F::SETR//TRAD
:22H::REDE//RECE
:22H::PAYM//FREE
:98A::SETT//20260105
:16S:SETTRAN`,
      opt: ["98A::PREP", "13A::LINK", "70D::REAS", "SETTRAN/"],
      links: [["20C::RELA", ["bond.mt540", "bond.mt542", "bond.mt524"], "20C::SEME"]],
    },
    {
      id: "bond.mt524", mt: "524", sub: "", dir: "out", sampled: false,
      name: ["Yêu cầu phong toả / giải toả trái phiếu", "Bond pledge / release request"],
      desc: ["Chuyển số dư giữa giao dịch (AVAL) và phong toả (PLED) theo hợp đồng phong toả.", "Moves balance between available (AVAL) and pledged (PLED) under a pledge contract."],
      step: ["VSD trả MT508 (thành công) hoặc MT548 (từ chối).", "VSD replies with MT508 (done) or MT548 (rejected)."],
      key: ["I524"], ref: "spec 20.3 bảng 47, 48",
      body: `${genl("DEM0000000012", "NEWM", "")}
:16R:INPOSDET
:95P::ACOW//VSDDEMXX
:97A::SAFE//DEM0000001
:36B::SETT//FAMT/10000
:35B:/VN/DEMB2601
:98A::SETT//20260105
:70E::SPRO//DEM.000
DEMO-PLEDGE-0001
20260102
NORM
:93A::FROM//AVAL
:93A::TOBA//PLED
:16S:INPOSDET`,
      opt: ["98A::PREP"],
      mean: { "70E::SPRO": ["Dòng: mã nơi nhận phong toả, số hợp đồng, ngày hợp đồng, loại chứng khoán", "Lines: pledgee code, contract number, contract date, security class"] },
    },
    {
      id: "bond.mt508", mt: "508", sub: "", dir: "in", sampled: false,
      name: ["Xác nhận chuyển đổi số dư (phong toả / tạm giữ)", "Intra-position movement confirmed (pledge / block)"],
      desc: ["VSD xác nhận đã chuyển số dư giữa các trạng thái giao dịch, phong toả, tạm giữ, tạm ngừng.", "VSD confirms a balance move between available, pledged, blocked and restricted."],
      step: ["Trả lời MT524, hoặc VSD tự thông báo khi tạm giữ / tạm ngừng.", "Reply to MT524, or VSD's own notice for block / restriction."],
      key: ["O508"], ref: "spec 20.3 bảng 45, 46, 49",
      body: `${genl("VSD0000000017", "NEWM", ":16R:LINK\n:13A::LINK//524\n:20C::RELA//DEM0000000012\n:16S:LINK\n")}
:16R:INPOSDET
:95P::ACOW//VSDDEMXX
:97A::SAFE//DEM0000001
:36B::ESTT//FAMT/10000
:35B:/VN/DEMB2601
:98A::SETT//20260105
:93A::FROM//AVAL
:93A::TOBA//PLED
:16S:INPOSDET`,
      opt: ["98A::PREP", "LINK/", "70E::SPRO"],
      links: [["20C::RELA", "bond.mt524", "20C::SEME"]],
    },
  ]);
})();

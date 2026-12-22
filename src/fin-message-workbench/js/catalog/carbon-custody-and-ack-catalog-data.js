// Carbon profile — custody: deposit / withdrawal, VSD postings, pledge confirmation, rejections and the F21 ACK/NAK.
(() => {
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
  const RECEIVER = { id: "carbon.dev.custody-receiver", ref: "STP template.go:222, 266", spec: "{2:I540VSDSVN03XXXXN} {2:I542VSDSVN03XXXXN}", code: "{2:I540VSDSVN02XXXXN} {2:I542VSDSVN01XXXXN}", note: ["Code dùng chung template Bond: MT540 gửi VSDSVN02, MT542 gửi VSDSVN01, không gửi VSDSVN03.", "The code reuses the Bond templates: MT540 goes to VSDSVN02 and MT542 to VSDSVN01, never VSDSVN03."] };

  FinCatalog.add("carbon", [
    {
      id: "carbon.mt540", mt: "540", sub: "", dir: "out", sampled: false, b2: "I{MT}VSDSVN02XXXXN",
      name: ["Yêu cầu ký gửi hạn ngạch / tín chỉ", "Quota / credit deposit request"],
      desc: ["Đề nghị VSD lưu ký hạn ngạch / tín chỉ vào tài khoản, kèm thông tin chủ sở hữu.", "Asks VSD to deposit quota / credits into the account, with owner details."],
      step: ["VSD trả MT544 hoặc MT548.", "VSD replies with MT544 or MT548."],
      key: ["I540"], ref: "carbon spec v05 §lưu ký; STP template.go:222",
      body: `${genl("DEM0000000112", "NEWM", ":16R:LINK\n:20C::PCTI//DEM0000000113\n:16S:LINK\n")}
:16R:TRADDET
:98A::SETT//20260105
:35B:/VN/DEMC2601
:16R:FIA
:12A::CLAS//NORM/1
:16S:FIA
:70E::SPRO//SHAR
:16S:TRADDET
:16R:FIAC
:36B::SETT//FAMT/10
:70D::DENC//DEMO ORGANISATION G?UWR?I DEMC2601
10
:95P::ACOW//VSDDEMXX
:97A::SAFE//DEM0000001
:16S:FIAC
${setdet(":95P::PSET//VSDSVN01", "DEAG")}
:16R:OTHRPRTY
:95Q::INVE//DEMO ORGANISATION
20200101
VN
:95S::ALTE/VISD/CORP/VN/0000000001
:70E::REGI//
DEMO ISSUING AUTHORITY
20200101
:16S:OTHRPRTY`,
      opt: ["98A::PREP", "LINK/", "70E::SPRO", "70D::DENC"],
      mean: { "95Q::INVE": ["Dòng: tên, ngày sinh / thành lập, quốc tịch", "Lines: name, birth / incorporation date, nationality"], "70E::REGI": ["Dòng: (trống), nơi cấp, ngày cấp giấy tờ", "Lines: (blank), place of issue, issue date"] },
      dev: [RECEIVER],
    },
    {
      id: "carbon.mt542", mt: "542", sub: "", dir: "out", sampled: false, b2: "I{MT}VSDSVN01XXXXN",
      name: ["Yêu cầu rút hạn ngạch / tín chỉ", "Quota / credit withdrawal request"],
      desc: ["Đề nghị VSD rút hạn ngạch / tín chỉ khỏi lưu ký.", "Asks VSD to withdraw quota / credits from custody."],
      step: ["VSD trả MT546 hoặc MT548.", "VSD replies with MT546 or MT548."],
      key: ["I542"], ref: "STP template.go:266",
      body: `${genl("DEM0000000114", "NEWM", ":16R:LINK\n:20C::PREV//DEM0000000114\n:16S:LINK\n:16R:LINK\n:20C::PCTI//DEM0000000113\n:16S:LINK\n")}
:16R:TRADDET
:98A::SETT//20260105
:35B:/VN/DEMC2601
:16R:FIA
:12A::CLAS//NORM/1
:16S:FIA
:70E::SPRO//DEMC2601
:16S:TRADDET
:16R:FIAC
:36B::SETT//FAMT/10
:95P::ACOW//VSDDEMXX
:97A::SAFE//DEM0000001
:16S:FIAC
${setdet(":95C::PSET//VN", "REAG")}`,
      opt: ["98A::PREP", "LINK/", "70E::SPRO"],
      dev: [RECEIVER, { id: "carbon.dev.542-prev-on-newm", ref: "STP template.go:272", spec: "Chỉ có 20C::PREV khi 23G=CANC", code: ":20C::PREV//<chính SEME> khi NEWM", note: ["Code luôn gửi PREV bằng chính số SEME dù là điện mới.", "The code always sends PREV equal to its own SEME, even for a new message."] }],
    },
    {
      id: "carbon.mt544.link540", mt: "544", sub: "", dir: "in", sampled: true,
      name: ["Xác nhận ký gửi hạn ngạch / tín chỉ", "Quota / credit deposit confirmed"],
      desc: ["VSD xác nhận đã lưu ký hạn ngạch / tín chỉ vào tài khoản.", "VSD confirms the quota / credits are deposited into the account."],
      step: ["Trả lời MT540.", "Reply to MT540."],
      key: ["O544", ":13A::LINK//540"], ref: "carbon spec v05 bảng 18; điện mẫu Carbon MT544",
      body: `${genl("VSD0000000115", "NEWM", ":16R:LINK\n:13A::LINK//540\n:20C::RELA//DEM0000000112\n:16S:LINK\n")}
:16R:TRADDET
:98A::SETT//20260105
:35B:/VN/DEMC2601
:16R:FIA
:12A::CLAS//NORM/1
:16S:FIA
:70E::SPRO//
:16S:TRADDET
:16R:FIAC
:36B::SETT//UNIT/10
:97A::SAFE//DEM0000001
:16S:FIAC
${setdet(":95P::PSET//VSDSVN03", "DEAG")}`,
      opt: ["98A::PREP", "70E::SPRO"], empty: ["70E::SPRO"],
      links: [["20C::RELA", "carbon.mt540", "20C::SEME"]],
    },
    {
      id: "carbon.mt546.withdraw", mt: "546", sub: "", dir: "in", sampled: true,
      name: ["Ghi giảm do rút / chuyển khoản / huỷ mã", "Debit for withdrawal / transfer / delisting"],
      desc: ["VSD ghi giảm hạn ngạch / tín chỉ khi rút ký gửi, chuyển khoản tất toán hoặc mã tín chỉ bị huỷ đăng ký.", "VSD debits quota / credits for a withdrawal, a closing transfer or a delisted credit code."],
      step: ["Trả lời MT542 / MT598 115, 112, hoặc sau MT598 100.", "Reply to MT542 / MT598 115, 112, or after MT598 100."],
      key: ["O546", ":13A::LINK//542|598|"], ref: "carbon spec v05 bảng 19, 22, 24, 26, 33; điện mẫu Carbon MT546",
      body: `${genl("VSD0000000116", "NEWM", ":16R:LINK\n:13A::LINK//\n:20C::RELA//VSD0000000107\n:16S:LINK\n")}
:16R:TRADDET
:98A::SETT//20260301
:35B:/VN/DEMC2601
:70E::SPRO//DEMO WITHDRAWAL NOTE
:16S:TRADDET
:16R:FIAC
:36B::SETT//UNIT/10
:97A::SAFE//DEM0000001
:16S:FIAC
${setdet(":95C::PSET//VN", "REAG")}`,
      opt: ["98A::PREP", "70E::SPRO"], empty: ["13A::LINK"],
      links: [["20C::RELA", "carbon.mt542", "20C::SEME"], ["20C::RELA", ["carbon.mt598.100", "carbon.mt598.115", "carbon.mt598.112"], "20"]],
      dev: [{ id: "carbon.dev.546-empty-link", ref: "carbon spec v05 bảng 33; điện mẫu Carbon MT546", spec: ":13A::LINK//598", code: ":13A::LINK//", note: ["Điện rút ký gửi thật để trống 13A::LINK; spec ghi 542 hoặc 598.", "Real withdrawal messages leave 13A::LINK empty; the spec says 542 or 598."] }],
    },
    {
      id: "carbon.mt508", mt: "508", sub: "", dir: "in", sampled: false,
      name: ["Xác nhận phong toả / giải toả hạn ngạch / tín chỉ", "Quota / credit pledge / release confirmed"],
      desc: ["VSD xác nhận chuyển số dư giữa giao dịch (AVAL) và phong toả (PLED).", "VSD confirms a balance move between available (AVAL) and pledged (PLED)."],
      step: ["VSD gửi sau khi xử lý yêu cầu phong toả / giải toả.", "Sent by VSD after processing a pledge / release request."],
      key: ["O508"], ref: "carbon spec v05 bảng 20",
      body: `${genl("VSD0000000117", "NEWM", ":16R:LINK\n:13A::LINK//524\n:20C::RELA//DEM0000000115\n:16S:LINK\n")}
:16R:INPOSDET
:95P::ACOW//VSDDEMXX
:97A::SAFE//DEM0000001
:36B::SETT//UNIT/10
:35B:/VN/DEMC2601
:98A::SETT//20260105
:93A::FROM//AVAL
:93A::TOBA//PLED
:16S:INPOSDET`,
      opt: ["98A::PREP", "LINK/", "70E::SPRO"],
    },
    {
      id: "carbon.mt548", mt: "548", sub: "", dir: "in", sampled: false,
      name: ["Từ chối yêu cầu chuyển khoản / lưu ký", "Transfer / custody request rejected"],
      desc: ["VSD từ chối yêu cầu chuyển khoản tất toán, ký gửi hoặc rút; lý do ở 70D::REAS.", "VSD rejects a closing transfer, deposit or withdrawal request; reason in 70D::REAS."],
      step: ["Trả lời MT598 115 / 112, MT540, MT542.", "Reply to MT598 115 / 112, MT540, MT542."],
      key: ["O548"], ref: "carbon spec v05 bảng 23, 27",
      body: `:16R:GENL
:20C::SEME//VSD0000000118
:23G:INST
:98A::PREP//20260102
:16R:LINK
:13A::LINK//598
:20C::RELA//DEM0000000104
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
:35B:/VN/DEMC2601
:36B::SETT//UNIT/10
:95P::ACOW//VSDDEMXX
:97A::SAFE//DEM0000001
:22H::REDE//DELI
:22H::PAYM//FREE
:22F::SETR//TBAC
:22F::STCO//DLWM
:98A::SETT//20260105
:16S:SETTRAN`,
      opt: ["98A::PREP", "13A::LINK", "70D::REAS", "SETTRAN/", "19A::SETT", "70E::SPRO"],
      links: [["20C::RELA", ["carbon.mt540", "carbon.mt542"], "20C::SEME"], ["20C::RELA", ["carbon.mt598.115", "carbon.mt598.112"], "20"]],
    },
    {
      id: "carbon.ack", mt: "021", sub: "", dir: "in", ack: true, sampled: true,
      name: ["ACK / NAK của VSD (F21)", "VSD ACK / NAK (F21)"],
      desc: ["VSD báo đã nhận (451=0) hoặc từ chối (451=1, lý do ở 405) điện vừa gửi; phía sau là bản sao điện gốc.", "VSD acknowledges (451=0) or rejects (451=1, reason in 405) the message just sent; a copy of the original follows."],
      step: ["Ngay sau mỗi điện Công ty chứng khoán gửi đi.", "Right after every message the securities company sends."],
      key: ["F21"], ref: "carbon spec v05 §ACK/NAK; điện mẫu ACK",
      body: "{177:20260102 10:15:00}{451:0}",
      nak: "{177:20260102 10:15:00}{451:1}{405:[T32] Input invalid[ADTXL1] ; }",
    },
  ]);
})();

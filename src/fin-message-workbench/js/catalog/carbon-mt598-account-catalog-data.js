// Carbon profile — MT598 account messages: trading account, carbon custody account, account type change, full transfers.
(() => {
  const REGDET = `:16R:REGDET
:97A::SAFE//DEM0000001
:95Q::INVE//DEMO ORGANISATION
:95S::ALTE//VISD/CORP/VN/0000000001
:98A::ISSU//20200101
:94G::ISSU//DEMO ISSUING AUTHORITY
:94G::EMAI//demo(at)example.com
:94G::PHON//0900000000
:94G::ADDR//1 DEMO STREET`;
  const reply = (ref, sub, mode, acct, rela, stat) => `:20:${ref}
:12:${sub}
:77E:${mode}
:16R:GENL
:23G:NEWM
:22H::ACCT//${acct}
:98A::PREP//20260102
:16R:LINK
:20C::RELA//${rela}
:16S:LINK
:16S:GENL
:16R:STAT
${stat}
:16S:STAT`;
  const transfer = (ref, sub, acct, extra) => `:20:${ref}
:12:${sub}
:77E:NORMAL
:16R:GENL
:23G:NEWM
:22H::ACCT//${acct}
:98A::PREP//20260102
:16S:GENL
:16R:REGDET
:97A::OWND//DEM0000001
:95Q::INVE//DEMO ORGANISATION
:95S::ALTE//VISD/CORP/VN/0000000001
:70E::ADTX//1 DEMO STREET
:98A::ISSU//20200101
:94G::ADDR//DEMO ISSUING AUTHORITY
${extra.regdet}:16S:REGDET
:16R:SETPRTY
:95P::ACOW//VSDDEMXX
:97A::SAFE//DEM0000002
${extra.setprty}:16S:SETPRTY`;
  const TRANSFER_MEAN = { "70E::ADTX": ["Địa chỉ của chủ tài khoản", "Account holder address"], "94G::ADDR": ["Nơi cấp giấy đăng ký sở hữu", "Place of issue of the ownership document"], "97A::SAFE": ["Tài khoản lưu ký bên nhận", "Receiving custody account"] };

  FinCatalog.add("carbon", [
    {
      id: "carbon.mt598.001", mt: "598", sub: "001", dir: "out", sampled: false,
      name: ["Yêu cầu mở / đóng tài khoản giao dịch", "Open / close trading account request"],
      desc: ["Mở (AOPN, AOPE) hoặc đóng (ACLS) tài khoản giao dịch của nhà đầu tư trên kết nối Carbon.", "Opens (AOPN, AOPE) or closes (ACLS) an investor trading account on the Carbon connection."],
      step: ["VSD trả MT598 002.", "VSD replies with MT598 002."],
      key: ["I598", ":12:001", ":22H::ACCT//AOPN|AOPE|ACLS"], ref: "carbon spec v05 bảng 12, 14, 16",
      body: `:20:DEM0000000101
:12:001
:77E:NORMAL
:16R:GENL
:23G:NEWM
:22H::ACCT//AOPE
:98A::PREP//20260102
:16S:GENL
${REGDET.replace("DEMO ORGANISATION", "DEMO INVESTOR").replace("CORP/VN/0000000001", "IDNO/VN/000000000001")}
:94D::CITY//VN/DEMO CITY
:16S:REGDET`,
      opt: ["98A::PREP", "70E::ADTX"],
      dev: [{ id: "carbon.bug.close-account-bond-template", ref: "STP template.go:180, 201 (OpenAccount, CloseAccount)", spec: "{2:I598VSDSVN03XXXN}", code: "{2:I598VSDSVN01XXXXN}", note: ["Code dùng chung template Bond nên điện mở / đóng tài khoản gửi tới VSDSVN01 và thiếu 94D::CITY; mặc định dùng dạng đúng spec Carbon.", "The code reuses the Bond template, so open / close goes to VSDSVN01 without 94D::CITY; the default uses the Carbon spec form."] }],
    },
    {
      id: "carbon.mt598.002", mt: "598", sub: "002", dir: "in", sampled: false,
      name: ["Kết quả mở / đóng tài khoản giao dịch", "Trading account open / close result"],
      desc: ["VSD chấp thuận (PACK) hoặc từ chối (REJT) yêu cầu MT598 001.", "VSD accepts (PACK) or rejects (REJT) the MT598 001 request."],
      step: ["Trả lời MT598 001.", "Reply to MT598 001."],
      key: ["O598", ":12:002"], ref: "carbon spec v05 bảng 13, 15, 17",
      body: reply("VSD0000000101", "002", "NORMAL", "AOPE", "DEM0000000101", ":25D::IPRC//PACK\n:97A::SAFE//DEM0000001"),
      opt: ["98A::PREP", "70D::REAS"],
      links: [["20C::RELA", "carbon.mt598.001", "20"]],
    },
    {
      id: "carbon.mt598.301", mt: "598", sub: "301", dir: "out", sampled: true,
      name: ["Đăng ký tài khoản lưu ký các-bon", "Register carbon custody account"],
      desc: ["Đăng ký tài khoản lưu ký hạn ngạch (QUOT) hoặc tín chỉ (CRDT) cho cơ sở phát thải, chủ dự án hoặc tổ chức khác.", "Registers a quota (QUOT) or credit (CRDT) custody account for an emitter, project owner or other organisation."],
      step: ["Bước đầu trước khi giao dịch carbon; VSD trả MT598 301.", "First step before carbon trading; VSD replies with MT598 301."],
      key: ["I598", ":12:301"], ref: "carbon spec v05 bảng 36; STP template.go:107",
      body: `:20:DEM0000000102
:12:301
:77E:NORMAL
:16R:GENL
:23G:NEWM
:22H::ACCT//AOPN
:98A::PREP//20260102
:16S:GENL
${REGDET}
:70E::ADTX//DEM0000001
TYPE//DOMCORP
:22F::TPTY//EMIT
:22F::ACTP//QUOT
:16S:REGDET`,
      opt: ["98A::PREP", "94G::EMAI", "94G::PHON", "94G::ADDR"],
      mean: { "70E::ADTX": ["Dòng 1 số tài khoản giao dịch; dòng TYPE loại hình (DOMIND, FORIND, DOMCORP, FORCORP)", "Line 1 trading account; TYPE line investor type (DOMIND, FORIND, DOMCORP, FORCORP)"] },
    },
    {
      id: "carbon.mt598.301.confirm", mt: "598", sub: "301", dir: "in", sampled: false,
      name: ["Kết quả đăng ký tài khoản lưu ký các-bon", "Carbon custody account registration result"],
      desc: ["VSD chấp thuận hoặc từ chối đăng ký / huỷ đăng ký tài khoản lưu ký các-bon.", "VSD accepts or rejects the carbon custody account (de)registration."],
      step: ["Trả lời MT598 301.", "Reply to MT598 301."],
      key: ["O598", ":12:301"], ref: "carbon spec v05 bảng 37",
      body: reply("VSD0000000102", "301", "NORMAL", "AOPN", "DEM0000000102", ":25D::IPRC//PACK\n:70E::ADTX//DEM0000001"),
      opt: ["98A::PREP", "70D::REAS", "70E::ADTX"],
      links: [["20C::RELA", "carbon.mt598.301", "20"]],
    },
    {
      id: "carbon.mt598.303", mt: "598", sub: "303", dir: "out", sampled: true,
      name: ["Yêu cầu điều chỉnh loại tài khoản các-bon", "Change carbon account type"],
      desc: ["Điều chỉnh loại hình chủ thể và loại tài khoản (hạn ngạch ↔ tín chỉ).", "Changes the participant type and account type (quota ↔ credit)."],
      step: ["VSD trả MT598 116.", "VSD replies with MT598 116."],
      key: ["I598", ":12:303"], ref: "carbon spec v05 bảng 34; STP template.go:132",
      body: `:20:DEM0000000103
:12:303
:77E:MODE
:16R:GENL
:97A::SAFE//DEM0000001
:95Q::INVE//DEMO ORGANISATION
:95S::ALTE//VISD/CORP/VN/0000000001
:98A::ISSU//20200101
:22F::TPTY//EMIT
:22F::ACTP//CRDT
:70E::REGI//DEMO NOTE
:16S:GENL`,
      opt: ["98A::PREP"],
      dev: [{ id: "carbon.dev.303-issu", ref: "carbon spec v05 bảng 34; STP template.go:140", spec: ":98A::PREP//20260102", code: ":98A::ISSU//20200101", note: ["Spec chỉ có 98A::PREP (tuỳ chọn); code gửi 98A::ISSU.", "The spec only has optional 98A::PREP; the code sends 98A::ISSU."] }],
    },
    {
      id: "carbon.mt598.116", mt: "598", sub: "116", dir: "in", sampled: false,
      name: ["Kết quả điều chỉnh loại tài khoản các-bon", "Carbon account type change result"],
      desc: ["VSD đồng ý (ACPT) hoặc từ chối (REJT) yêu cầu MT598 303.", "VSD accepts (ACPT) or rejects (REJT) the MT598 303 request."],
      step: ["Trả lời MT598 303.", "Reply to MT598 303."],
      key: ["O598", ":12:116"], ref: "carbon spec v05 bảng 35",
      body: reply("VSD0000000103", "116", "MODE", "MODE", "DEM0000000103", ":25D::IPRC//ACPT"),
      opt: ["98A::PREP", "70D::REAS"],
      links: [["20C::RELA", "carbon.mt598.303", "20"]],
    },
    {
      id: "carbon.mt598.115", mt: "598", sub: "115", dir: "out", sampled: true,
      name: ["Chuyển khoản toàn bộ và đóng tài khoản", "Transfer all and close account"],
      desc: ["Chuyển toàn bộ hạn ngạch / tín chỉ sang tài khoản nhận rồi đóng tài khoản (TBAC).", "Transfers all quota / credits to the receiving account and closes the account (TBAC)."],
      step: ["VSD trả MT546 (bên chuyển), MT544 (bên nhận) hoặc MT548.", "VSD replies with MT546 (sender), MT544 (receiver) or MT548."],
      key: ["I598", ":12:115|001", ":22H::ACCT//TBAC"], ref: "carbon spec v05 bảng 21; STP template.go:363",
      body: transfer("DEM0000000104", "115", "TBAC", { regdet: "", setprty: "" }),
      opt: ["98A::PREP", "94G::ADDR"], mean: TRANSFER_MEAN,
      dev: [{ id: "carbon.dev.transfer-close-subcode", ref: "carbon spec v05 bảng 21; STP template.go:365", spec: ":12:001", code: ":12:115", note: ["Spec dùng mã con 001 kèm TBAC; code và điện thật dùng 115.", "The spec uses sub-code 001 with TBAC; the code and real messages use 115."] }],
    },
    {
      id: "carbon.mt598.112", mt: "598", sub: "112", dir: "out", sampled: false,
      name: ["Chuyển khoản để điều chỉnh loại hình tổ chức", "Transfer to change organisation type"],
      desc: ["Chuyển toàn bộ nhưng không đóng tài khoản (TWAC), dùng khi đổi loại hình hoặc quốc tịch tổ chức.", "Transfers everything without closing (TWAC), used when the organisation type or nationality changes."],
      step: ["VSD trả MT546 / MT544 hoặc MT548.", "VSD replies with MT546 / MT544 or MT548."],
      key: ["I598", ":12:112"], ref: "carbon spec v05 bảng 25",
      body: transfer("DEM0000000105", "112", "TWAC", { regdet: ":94C::NATO//VN\n:94G::PHON//0900000000\n", setprty: ":94C::NATO//JP\n:70E::SPRO//DEMO REASON\n" }),
      opt: ["98A::PREP", "94G::ADDR", "94C::NATO", "94G::PHON", "70E::SPRO"], mean: TRANSFER_MEAN,
    },
  ]);
})();

// Bond profile — MT598 account messages: open/close trading account, register custody account, update investor info.
FinCatalog.add("bond", [
  {
    id: "bond.mt598.001.open", mt: "598", sub: "001", dir: "out", sampled: true, b2: "I{MT}VSDSVN01XXXXN",
    name: ["Yêu cầu mở tài khoản giao dịch", "Open trading account request"],
    desc: ["Công ty chứng khoán đề nghị VSD mở tài khoản giao dịch cho nhà đầu tư (AOPN duyệt định kỳ, AOPE duyệt tức thời).", "The securities company asks VSD to open an investor trading account (AOPN periodic, AOPE instant approval)."],
    step: ["Bước 1 mở tài khoản; VSD trả MT598 002.", "Step 1 of account opening; VSD replies with MT598 002."],
    key: ["I598", ":12:001", ":22H::ACCT//AOPN|AOPE"], ref: "spec 20.3 bảng 13, 15; STP template.go:180",
    body: `:20:DEM0000000001
:12:001
:77E:NORMAL
:16R:GENL
:23G:NEWM
:22H:ACCT//AOPE
:98A::PREP//20260102
:16S:GENL
:16R:REGDET
:97A::SAFE//DEM0000001
:95Q::INVE//DEMO INVESTOR
:95S::ALTE//VISD/IDNO/VN/000000000001
:98A::ISSU//20200101
:94G::ISSU//DEMO ISSUING AUTHORITY
:94G::EMAI//demo(at)example.com
:94G::PHON//0900000000
:94G::ADDR//1 DEMO STREET
:16S:REGDET`,
    opt: ["98A::PREP", "70E::ADTX"],
    dev: [
      { id: "bond.dev.22h-single-colon", ref: "STP template.go:186, 207", spec: ":22H::ACCT//", code: ":22H:ACCT//", note: ["Code ghi 22H thiếu một dấu hai chấm trước qualifier (cả AOPE lẫn ACLS).", "The code writes 22H with a single colon before the qualifier (both AOPE and ACLS)."] },
      { id: "bond.dev.001-missing-94d-city", ref: "spec 20.3 bảng 13, 15, 17", spec: ":94D::CITY//VN/DEMO CITY", code: "Không có trường 94D", note: ["Spec bắt buộc :94D::CITY trong REGDET; template code không gửi.", "Spec makes :94D::CITY mandatory in REGDET; the code template omits it."] },
    ],
  },
  {
    id: "bond.mt598.001.close", mt: "598", sub: "001", dir: "out", sampled: false, b2: "I{MT}VSDSVN01XXXXN",
    name: ["Yêu cầu đóng tài khoản giao dịch", "Close trading account request"],
    desc: ["Công ty chứng khoán đề nghị VSD đóng tài khoản giao dịch của nhà đầu tư.", "The securities company asks VSD to close an investor trading account."],
    step: ["Đóng tài khoản; VSD trả MT598 002.", "Account closing; VSD replies with MT598 002."],
    key: ["I598", ":12:001", ":22H::ACCT//ACLS"], ref: "spec 20.3 bảng 17; STP template.go:201",
    body: `:20:DEM0000000002
:12:001
:77E:NORMAL
:16R:GENL
:23G:NEWM
:22H:ACCT//ACLS
:98A::PREP//20260102
:16S:GENL
:16R:REGDET
:97A::SAFE//DEM0000001
:95Q::INVE//DEMO INVESTOR
:95S::ALTE//VISD/IDNO/VN/000000000001
:98A::ISSU//20200101
:94G::ISSU//DEMO ISSUING AUTHORITY
:94G::EMAI//demo(at)example.com
:94G::PHON//0900000000
:94G::ADDR//1 DEMO STREET
:16S:REGDET`,
    opt: ["98A::PREP", "70E::ADTX"],
    dev: [{ id: "bond.dev.22h-single-colon", ref: "STP template.go:186, 207", spec: ":22H::ACCT//", code: ":22H:ACCT//", note: ["Code ghi 22H thiếu một dấu hai chấm trước qualifier (cả AOPE lẫn ACLS).", "The code writes 22H with a single colon before the qualifier (both AOPE and ACLS)."] }],
  },
  {
    id: "bond.mt598.002", mt: "598", sub: "002", dir: "in", sampled: false,
    name: ["Kết quả mở / đóng tài khoản giao dịch", "Trading account open / close result"],
    desc: ["VSD xác nhận (PACK) hoặc từ chối (REJT) yêu cầu mở / đóng tài khoản giao dịch.", "VSD accepts (PACK) or rejects (REJT) the open / close trading account request."],
    step: ["Trả lời MT598 001.", "Reply to MT598 001."],
    key: ["O598", ":12:002"], ref: "spec 20.3 bảng 14, 16, 18",
    body: `:20:VSD0000000001
:12:002
:77E:NORMAL
:16R:GENL
:23G:NEWM
:22H::ACCT//AOPE
:98A::PREP//20260102
:16R:LINK
:20C::RELA//DEM0000000001
:16S:LINK
:16S:GENL
:16R:STAT
:25D::IPRC//PACK
:97A::SAFE//DEM0000001
:16S:STAT`,
    opt: ["98A::PREP", "70D::REAS"],
    links: [["20C::RELA", ["bond.mt598.001.open", "bond.mt598.001.close"], "20"]],
  },
  {
    id: "bond.mt598.201", mt: "598", sub: "201", dir: "out", sampled: true,
    name: ["Đăng ký tài khoản lưu ký TPRL", "Register private-bond custody account"],
    desc: ["Đăng ký (AOPN) hoặc huỷ đăng ký (ACLS) tài khoản lưu ký trái phiếu riêng lẻ, kèm loại nhà đầu tư chuyên nghiệp / chiến lược.", "Registers (AOPN) or deregisters (ACLS) a private-bond custody account, with professional / strategic investor status."],
    step: ["Bước đầu trước khi giao dịch TPRL; VSD trả MT598 201.", "First step before trading private bonds; VSD replies with MT598 201."],
    key: ["I598", ":12:201"], ref: "spec 20.3 bảng 51; STP template.go:24",
    body: `:20:DEM0000000003
:12:201
:77E:NORMAL
:16R:GENL
:23G:NEWM
:22H::ACCT//AOPN
:98A::PREP//20260102
:16S:GENL
:16R:REGDET
:97A::SAFE//DEM0000001
:95Q::INVE//DEMO INVESTOR
:95S::ALTE//VISD/IDNO/VN/000000000001
:98A::ISSU//20200101
:94G::ISSU//DEMO ISSUING AUTHORITY
:94G::EMAI//demo(at)example.com
:94G::PHON//0900000000
:94G::ADDR//1 DEMO STREET
:70E::ADTX//DEMO
TYPE//DOMIND
INFO//DEMO
FTYPE//3
:95R::ITYP//01
:16R:LINK
:70D:REGI//PINV
:98A::PREP//20260102
:98A::MATU//20270102
:16S:LINK
:16S:REGDET`,
    opt: ["98A::PREP", "94G::ISSU", "94G::EMAI", "94G::PHON", "70E::ADTX", "95R::ITYP", "LINK/"],
    mean: { "70E::ADTX": ["Dòng TYPE (loại NĐT: DOMIND, FORIND, DOMCORP, FORCORP, GOVT), INFO (lĩnh vực), FTYPE (loại hình)", "Lines TYPE (investor type: DOMIND, FORIND, DOMCORP, FORCORP, GOVT), INFO (business domain), FTYPE (entity type)"] },
    enums: { "70D::REGI": "PINV=Nhà đầu tư chuyên nghiệp~Professional investor;SINV=Nhà đầu tư chiến lược~Strategic investor" },
    dev: [
      { id: "bond.dev.70d-single-colon", ref: "STP template.go:48, 99", spec: ":70D::REGI//PINV", code: ":70D:REGI//PINV", note: ["Code ghi 70D thiếu một dấu hai chấm.", "The code writes 70D with a single colon."] },
      { id: "bond.dev.201-itype-location", ref: "spec 20.3 bảng 51; STP template.go:46", spec: "Không có 95R::ITYP", code: ":95R::ITYP trong REGDET", note: ["Spec không có 95R::ITYP; code gửi thêm tiêu chí nhà đầu tư chuyên nghiệp.", "The spec has no 95R::ITYP; the code adds the professional-investor criterion."] },
    ],
  },
  {
    id: "bond.mt598.201.confirm", mt: "598", sub: "201", dir: "in", sampled: false,
    name: ["Kết quả đăng ký tài khoản lưu ký TPRL", "Private-bond custody account registration result"],
    desc: ["VSD chấp thuận hoặc từ chối đăng ký / huỷ đăng ký tài khoản lưu ký TPRL.", "VSD accepts or rejects the private-bond custody account (de)registration."],
    step: ["Trả lời MT598 201.", "Reply to MT598 201."],
    key: ["O598", ":12:201"], ref: "spec 20.3 bảng 52",
    body: `:20:VSD0000000002
:12:201
:77E:NORMAL
:16R:GENL
:23G:NEWM
:22H::ACCT//AOPN
:98A::PREP//20260102
:16R:LINK
:20C::RELA//DEM0000000003
:16S:LINK
:16S:GENL
:16R:STAT
:25D::IPRC//PACK
:70E::ADTX//DEM0000001
:16S:STAT`,
    opt: ["98A::PREP", "70D::REAS", "70E::ADTX"],
    links: [["20C::RELA", "bond.mt598.201", "20"]],
  },
  {
    id: "bond.mt598.203", mt: "598", sub: "203", dir: "out", sampled: true,
    name: ["Điều chỉnh thông tin nhà đầu tư", "Update investor information"],
    desc: ["Điều chỉnh tên, loại hình và tư cách nhà đầu tư chuyên nghiệp / chiến lược.", "Updates the investor name, entity type and professional / strategic status."],
    step: ["Sau khi đã đăng ký tài khoản; VSD trả MT598 203.", "After account registration; VSD replies with MT598 203."],
    key: ["I598", ":12:203"], ref: "spec 20.3 bảng 53; STP template.go:88",
    body: `:20:DEM0000000004
:12:203
:77E:MODE
:16R:GENL
:97A::SAFE//DEM0000001
:95Q::INVE//DEMO INVESTOR
:70E::ADTX//DEMO
INFO//DEMO
FTYPE//3
:16R:LINK
:70D:REGI//PINV
:95R::ITYP//01
:98A::PREP//20260102
:98A::MATU//20270102
:16S:LINK
:16S:GENL`,
    opt: ["70E::ADTX", "95R::ITYP", "98A::PREP"],
    enums: { "70D::REGI": "PINV=Nhà đầu tư chuyên nghiệp~Professional investor;SINV=Nhà đầu tư chiến lược~Strategic investor" },
    dev: [
      { id: "bond.dev.70d-single-colon", ref: "STP template.go:48, 99", spec: ":70D::REGI//PINV", code: ":70D:REGI//PINV", note: ["Code ghi 70D thiếu một dấu hai chấm.", "The code writes 70D with a single colon."] },
      { id: "bond.dev.203-genl-fields", ref: "spec 20.3 bảng 53; STP template.go:93", spec: ":94G::PTYP// :94G::JOBT// :94G::DAAS//", code: ":97A::SAFE// :95Q::INVE// :70E::ADTX//", note: ["Spec điều chỉnh qua 94G PTYP/JOBT/DAAS; code gửi tài khoản, tên và 70E ADTX.", "The spec updates via 94G PTYP/JOBT/DAAS; the code sends account, name and 70E ADTX."] },
    ],
  },
  {
    id: "bond.mt598.203.confirm", mt: "598", sub: "203", dir: "in", sampled: false,
    name: ["Kết quả điều chỉnh thông tin nhà đầu tư", "Investor information update result"],
    desc: ["VSD chấp thuận hoặc từ chối yêu cầu điều chỉnh thông tin nhà đầu tư.", "VSD accepts or rejects the investor information update."],
    step: ["Trả lời MT598 203.", "Reply to MT598 203."],
    key: ["O598", ":12:203"], ref: "spec 20.3 bảng 54",
    body: `:20:VSD0000000003
:12:203
:77E:MODE
:16R:GENL
:23G:NEWM
:22H::ACCT//MODE
:98A::PREP//20260102
:16R:LINK
:20C::RELA//DEM0000000004
:16S:LINK
:16S:GENL
:16R:STAT
:25D::IPRC//PACK
:16S:STAT`,
    opt: ["98A::PREP", "70D::REAS"],
    links: [["20C::RELA", "bond.mt598.203", "20"]],
  },
]);

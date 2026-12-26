// CCP profile — settlement: clearing fee, settlement cash movements, payment (907/908) and allocation (909/910) confirmations, MT103 transfer.
(() => {
  const NOT_SAMPLED = "BPM-CCP-BE classify/catalog.go; mẫu BRD + golden test internal/fin/testdata/brd";
  const cash = (id, mt, code, ref, acct, rel, extra) => ({
    id, mt, sub: "", dir: "in", sampled: true, ...extra,
    key: [`O${mt}`, `:72:${code}`], ref: `${NOT_SAMPLED}; extract.go:49`,
    body: `:20:${ref}
:21:${rel}
:25:VSDDEMXX.${acct}
:32A:260102VND1000000000,
:52A:VSDDEMXX
:72:${code}${code === "SETLDEPO" ? "//VSDDEMXX" : ""}`,
  });
  const cancel = (id, sub, mode, ref, rela, target, reason, extra) => ({
    id, mt: "598", sub, dir: "out", sampled: true, ...extra,
    key: ["I598", `:12:${sub}`],
    body: `:20:${ref}
:12:${sub}
:77E:${mode}
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:16R:LINK
:20C::RELA//${rela}
:16S:LINK
:16S:GENL
:16R:STAT
:25D::IPRC//REJT
:70D::REAS//${reason}
:16S:STAT`,
    links: [["20C::RELA", target, "20"]],
    flow: { after: target, by: "RELA", optional: true, closes: true },
  });
  const TRANSFER_LINK = [["21", "ccp.mt103.setltrnf", "20"]];

  FinCatalog.add("ccp", [
    {
      id: "ccp.mt598.916", mt: "598", sub: "916", dir: "in", sampled: true,
      name: ["Giá dịch vụ bù trừ", "Clearing fee notice"],
      desc: ["CCP thông báo giá dịch vụ bù trừ của thành viên cho kỳ FRDT–TODT.", "The CCP notifies the member's clearing fee for the FRDT–TODT period."],
      step: ["Thông báo định kỳ; chỉ đọc.", "Periodic notice; read only."],
      key: ["O598", ":12:916"], ref: `${NOT_SAMPLED}; extract.go:26`,
      body: `:20:2026010200012
:12:916
:77E:FEENOTICE
:16R:GENL
:23G:NEWM
:98A:PREP//20260102
:98A:FRDT//20251201
:98A:TODT//20251231
:32B:VND1000000,
:52A:VSDCCP68
:72:/FEENOTICE/CLEARING
//[VSDDEMXX]
:16S:GENL`,
      dev: [{ id: "ccp.dev.98a-single-colon", ref: "BRD mẫu MT598 916; BPM-CCP-BE fin/block4.go:74", spec: ":98A::PREP//20260102", code: ":98A:PREP//20260102", note: ["Mẫu BRD ghi 98A một dấu hai chấm; parser chấp nhận cả hai dạng.", "The BRD sample writes 98A with a single colon; the parser accepts both forms."] }],
    },
    cash("ccp.mt910.setldepo", "910", "SETLDEPO", "2026010200013", "CS", "2026010200013", {
      name: ["Nộp tiền thanh toán thành công", "Settlement deposit credited"],
      desc: ["Ghi có tiền thanh toán vào tài khoản CS / PS / FS của thành viên.", "Settlement cash credited to the member's CS / PS / FS account."],
      step: ["Thông báo; chỉ đọc.", "Notice; read only."],
    }),
    cash("ccp.mt910.setltrnf", "910", "SETLTRNF", "2026010200014", "PS", "2026010200006", {
      name: ["Hoàn tất điều chuyển thanh toán (ghi có)", "Settlement transfer completed (credit)"],
      desc: ["Ghi có tài khoản nhận của lệnh điều chuyển MT103 SETLTRNF.", "Credits the receiving account of the MT103 SETLTRNF transfer."],
      step: ["Kết quả của MT103 SETLTRNF.", "Result of MT103 SETLTRNF."],
      links: TRANSFER_LINK,
      flow: { after: "ccp.mt103.setltrnf", by: "21", check: true },
    }),
    cash("ccp.mt900.setltrnf", "900", "SETLTRNF", "2026010200015", "CS", "2026010200006", {
      name: ["Hoàn tất điều chuyển thanh toán (ghi nợ)", "Settlement transfer completed (debit)"],
      desc: ["Ghi nợ tài khoản chuyển của lệnh điều chuyển MT103 SETLTRNF.", "Debits the sending account of the MT103 SETLTRNF transfer."],
      step: ["Kết quả của MT103 SETLTRNF.", "Result of MT103 SETLTRNF."],
      links: TRANSFER_LINK,
      flow: { after: "ccp.mt103.setltrnf", by: "21", check: true },
    }),
    {
      id: "ccp.mt598.907", mt: "598", sub: "907", dir: "out", sampled: true,
      name: ["Xác nhận thanh toán", "Payment confirmation"],
      desc: ["Thành viên xác nhận thanh toán đủ / thiếu cho tài khoản CS / PS / FS. Tắt mặc định trong code (CCP_ENABLE_MT598_907).", "The member confirms full / short payment for the CS / PS / FS account. Disabled by default in the code (CCP_ENABLE_MT598_907)."],
      step: ["Ngày T+2; huỷ bằng MT598 908.", "Day T+2; cancelled with MT598 908."],
      key: ["I598", ":12:907"], ref: "BPM-CCP-BE render/templates/i598_907.tmpl; drafts_payment.go:26; config/config.go:46",
      body: `:20:2026010200005
:12:907
:77E:CASHHOLD
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:70E::SPRO//20260102
20260106
DEMF2601
CS
1000000000
0
DEM0000001
DEMO NOTE
:16S:GENL`,
      mean: { "70E::SPRO": ["Dòng: ngày GD, ngày TT, mã CK, loại TK (CS/PS/FS), số tiền, cờ 1 đủ / 0 thiếu, TK khách (tuỳ chọn), ghi chú", "Lines: trade date, settlement date, security, account type (CS/PS/FS), amount, flag 1 full / 0 short, client account (optional), notes"] },
      reply: [{ to: "ccp.mt598.908", map: { "20C::RELA": "20" }, ref: "BPM-CCP-BE render/templates/i598_cancel.tmpl; drafts_payment.go:103" }],
    },
    cancel("ccp.mt598.908", "908", "CASHHOLD", "2026010200016", "2026010200005", "ccp.mt598.907", "HUY XAC NHAN THANH TOAN", {
      name: ["Huỷ xác nhận thanh toán", "Cancel payment confirmation"],
      desc: ["Huỷ MT598 907 đã gửi (RELA).", "Cancels a sent MT598 907 (RELA)."],
      step: ["Sau MT598 907.", "After MT598 907."],
      ref: "BPM-CCP-BE render/templates/i598_cancel.tmpl; drafts_payment.go:103",
    }),
    {
      id: "ccp.mt598.909", mt: "598", sub: "909", dir: "out", sampled: true,
      name: ["Xác nhận kết quả phân bổ", "Allocation result confirmation"],
      desc: ["Thành viên xác nhận kết quả phân bổ thanh toán (số tài khoản, khối lượng, số tiền) theo file 000201.", "The member confirms the settlement allocation (account count, quantity, amount) from file 000201."],
      step: ["Ngày T đến T+2; huỷ bằng MT598 910.", "Day T to T+2; cancelled with MT598 910."],
      key: ["I598", ":12:909"], ref: "BPM-CCP-BE render/templates/i598_909.tmpl; drafts_allocation.go",
      body: `:20:2026010200017
:12:909
:77E:SETL
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:70E::SPRO//20260102
20260106
20260105
12.00.00
DEMF2601
10
100
1000000000
:16S:GENL`,
      mean: { "70E::SPRO": ["Dòng: ngày GD, ngày TT, ngày phân bổ, giờ, mã CK, số TK, khối lượng, số tiền", "Lines: trade date, payment date, allocation date, time, security, account count, quantity, amount"] },
      reply: [{ to: "ccp.mt598.910", map: { "20C::RELA": "20" }, ref: "BPM-CCP-BE render/templates/i598_cancel.tmpl; drafts_allocation.go:61" }],
    },
    cancel("ccp.mt598.910", "910", "SETL", "2026010200018", "2026010200017", "ccp.mt598.909", "HUY XAC NHAN KET QUA PHAN BO", {
      name: ["Huỷ xác nhận kết quả phân bổ", "Cancel allocation confirmation"],
      desc: ["Huỷ MT598 909 đã gửi (RELA).", "Cancels a sent MT598 909 (RELA)."],
      step: ["Sau MT598 909.", "After MT598 909."],
      ref: "BPM-CCP-BE render/templates/i598_cancel.tmpl; drafts_allocation.go:61",
    }),
    {
      id: "ccp.mt103.setltrnf", mt: "103", sub: "", dir: "out", sampled: true,
      name: ["Lệnh điều chuyển thanh toán", "Settlement transfer order"],
      desc: ["Chuyển tiền giữa các tài khoản thanh toán CS / PS / FS của thành viên.", "Transfers cash between the member's CS / PS / FS settlement accounts."],
      step: ["CCP trả MT900 / MT910 SETLTRNF hoặc MT198 REJT.", "The CCP replies with MT900 / MT910 SETLTRNF or MT198 REJT."],
      key: ["I103", ":70:SETLTRNF"], ref: "BPM-CCP-BE render/templates/i103.tmpl; drafts_margin.go:82",
      body: `:20:2026010200006
:23B:CRED
:32A:260102VND1000000000,
:50K:VSDDEMXX.CS
:59:VSDDEMXX.PS
:70:SETLTRNF
:71A:BEN`,
      reply: [
        { to: "ccp.mt900.setltrnf", map: { "21": "20", "25": "50K", "32A": "32A" }, ref: "BPM-CCP-BE classify/extract.go:49; mẫu BRD + golden test" },
        { to: "ccp.mt910.setltrnf", map: { "21": "20", "25": "59", "32A": "32A" }, ref: "BPM-CCP-BE classify/extract.go:49; mẫu BRD + golden test" },
        { to: "ccp.mt198.rejt", map: { "20C::RELA": "20" }, ref: "BPM-CCP-BE classify/extract.go:64; mẫu BRD + golden test" },
      ],
    },
  ]);
})();

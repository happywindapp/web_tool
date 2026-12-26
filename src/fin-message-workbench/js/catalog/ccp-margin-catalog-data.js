// CCP profile — margin: obligation notices, deposits / withdrawals, margin confirmation (911/912), MT198 rejection, F21 ACK/NAK.
(() => {
  const NOT_SAMPLED = "BPM-CCP-BE classify/catalog.go; mẫu BRD + golden test internal/fin/testdata/brd";
  const cash = (id, mt, code, ref, acct, { rel, ...extra }) => ({
    id, mt, sub: "", dir: "in", sampled: true, ...extra,
    key: [`O${mt}`, `:72:${code}`], ref: `${NOT_SAMPLED}; extract.go:49`,
    body: `:20:${ref}
:21:${rel || ref}
:25:VSDDEMXX.${acct}
:32A:260102VND500000000,
:52A:VSDDEMXX
:72:${code}${mt === "910" ? "//VSDDEMXX" : ""}`,
  });

  FinCatalog.add("ccp", [
    {
      id: "ccp.mt598.903", mt: "598", sub: "903", dir: "in", sampled: true,
      name: ["Thông báo nghĩa vụ ký quỹ", "Margin obligation notice"],
      desc: ["CCP thông báo (OBLINOTICE) hoặc điều chỉnh (OBLIADJUST) nghĩa vụ ký quỹ của tài khoản, kèm tệp CSV chi tiết.", "The CCP notifies (OBLINOTICE) or adjusts (OBLIADJUST) the account margin obligation, with a detail CSV file."],
      step: ["Mở đầu chu trình ký quỹ; thành viên trả lời MT598 911.", "Starts the margin cycle; the member answers with MT598 911."],
      key: ["O598", ":12:903"], ref: `${NOT_SAMPLED}; extract.go:11`,
      body: `:20:2026010200002
:12:903
:77E:OBLINOTICE
:16R:GENL
:23G:MREE
:98A::PREP//20260102
:32A:260105VND500000000,
:52A:VSDCCP68
:59:VSDDEMXX.CM.DEM
:16S:GENL`,
      mean: { "59": ["Tài khoản ký quỹ: BIC.LOẠI (CM/PM).mã thành viên", "Margin account: BIC.TYPE (CM/PM).member code"] },
    },
    {
      id: "ccp.mt598.913", mt: "598", sub: "913", dir: "in", sampled: true,
      name: ["Số dư tài sản ký quỹ cuối ngày", "End-of-day margin balance"],
      desc: ["CCP gửi số dư tài sản ký quỹ cuối ngày của thành viên, kèm CSV.", "The CCP sends the member's end-of-day margin balance, with a CSV file."],
      step: ["Thông báo cuối ngày; chỉ đọc.", "End-of-day notice; read only."],
      key: ["O598", ":12:913", ":77E:MARGBAL"], ref: `${NOT_SAMPLED}; extract.go:14`,
      body: `:20:2026010200011
:12:913
:77E:MARGBAL
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:32A:260102VND500000000,
:52A:VSDCCP68
:59:VSDDEMXX
:16S:GENL`,
    },
    cash("ccp.mt910.margdepo", "910", "MARGDEPO", "2026010200003", "CM", {
      name: ["Nộp tiền ký quỹ thành công", "Margin deposit credited"],
      desc: ["Ghi có tiền ký quỹ vào tài khoản CM / PM của thành viên.", "Margin cash credited to the member's CM / PM account."],
      step: ["Sau khi thành viên nộp tiền theo MT598 903.", "After the member pays as per MT598 903."],
    }),
    cash("ccp.mt900.margwith", "900", "MARGWITH", "2026010200008", "CM", {
      rel: "2026010200007",
      name: ["Hoàn thành rút tiền ký quỹ", "Margin withdrawal debited"],
      desc: ["Ghi nợ tài khoản ký quỹ theo lệnh rút MT103 MARGWITH; 21 = số tham chiếu MT103.", "Debits the margin account for the MT103 MARGWITH order; 21 = MT103 reference."],
      step: ["Kết quả của MT103 MARGWITH (hoặc MT198 nếu bị từ chối).", "Result of MT103 MARGWITH (or MT198 if rejected)."],
      links: [["21", "ccp.mt103.margwith", "20"]],
      flow: { after: "ccp.mt103.margwith", by: "21", closes: true, check: true },
    }),
    cash("ccp.mt900.margclos", "900", "MARGCLOS", "2026010200009", "PM", {
      name: ["Thông báo tất toán ký quỹ", "Margin closing notice"],
      desc: ["CCP tất toán và ghi nợ toàn bộ tài khoản ký quỹ.", "The CCP closes and debits the whole margin account."],
      step: ["Thông báo; chỉ đọc.", "Notice; read only."],
    }),
    {
      id: "ccp.mt198.rejt", mt: "198", sub: "", dir: "in", sampled: true,
      name: ["Từ chối rút ký quỹ / điều chuyển", "Withdrawal / transfer rejected"],
      desc: ["CCP từ chối lệnh MT103 (RELA), lý do ở 70D::REAS.", "The CCP rejects an MT103 order (RELA); reason in 70D::REAS."],
      step: ["Thay cho MT900/MT910 khi lệnh MT103 bị từ chối.", "Instead of MT900/MT910 when the MT103 order is rejected."],
      key: ["O198", ":23G:REJT"], ref: `${NOT_SAMPLED}; extract.go:64; query/catalog_obligations.go:15`,
      body: `:20:2026010200010
:12:913
:77E:CCP.CASH
:16R:GENL
:23G:REJT
:98A::PREP//20260102
:16R:LINK
:20C::RELA//2026010200007
:16S:LINK
:70D::REAS//BALANCE IS NOT ENOUGH
:16S:GENL`,
      mean: { "12": ["Mã con trong mẫu BRD (913), chưa chốt", "Sub-code in the BRD sample (913), not final"], "70D::REAS": ["Lý do: BALANCE IS NOT ENOUGH, SETTLEMENT OBLIGATION NOT MET, OUT OF TIME, INVALID ACCOUNT, INVALID RELATIONSHIP, ACCOUNT IS FROZEN", "Reason: BALANCE IS NOT ENOUGH, SETTLEMENT OBLIGATION NOT MET, OUT OF TIME, INVALID ACCOUNT, INVALID RELATIONSHIP, ACCOUNT IS FROZEN"] },
      links: [["20C::RELA", ["ccp.mt103.margwith", "ccp.mt103.setltrnf"], "20"]],
      flow: { after: ["ccp.mt103.margwith", "ccp.mt103.setltrnf"], by: "RELA", optional: true, closes: true },
    },
    {
      id: "ccp.mt598.911", mt: "598", sub: "911", dir: "out", sampled: true,
      name: ["Xác nhận ký quỹ", "Margin confirmation"],
      desc: ["Thành viên xác nhận đã nộp đủ (1) hoặc thiếu (0) tiền ký quỹ cho tài khoản CM / PM.", "The member confirms the margin for the CM / PM account is fully paid (1) or short (0)."],
      step: ["Trả lời MT598 903; huỷ trong ngày bằng MT598 912.", "Answer to MT598 903; cancelled the same day with MT598 912."],
      key: ["I598", ":12:911"], ref: "BPM-CCP-BE render/templates/i598_911.tmpl; drafts_margin.go:12",
      body: `:20:2026010200001
:12:911
:77E:MARGHOLD
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:70E::SPRO//20260105
20260102
VSDDEMXX.CM
500000000
1
DA NOP DU KI QUY
:16S:GENL`,
      mean: { "70E::SPRO": ["Dòng: ngày T+1, ngày lập, BIC.CM/PM, số tiền, cờ 1 đủ / 0 thiếu, nhãn", "Lines: T+1 date, preparation date, BIC.CM/PM, amount, flag 1 full / 0 short, label"] },
      reply: [{ to: "ccp.mt598.912", map: { "20C::RELA": "20" }, ref: "BPM-CCP-BE render/templates/i598_cancel.tmpl; drafts_margin.go:44" }],
    },
    {
      id: "ccp.mt598.912", mt: "598", sub: "912", dir: "out", sampled: true,
      name: ["Huỷ xác nhận ký quỹ", "Cancel margin confirmation"],
      desc: ["Huỷ MT598 911 đã gửi (RELA), kèm lý do.", "Cancels a sent MT598 911 (RELA), with a reason."],
      step: ["Sau MT598 911, trong ngày.", "After MT598 911, same day."],
      key: ["I598", ":12:912"], ref: "BPM-CCP-BE render/templates/i598_cancel.tmpl; drafts_margin.go:44",
      body: `:20:2026010200004
:12:912
:77E:MARGHOLD
:16R:GENL
:23G:NEWM
:98A::PREP//20260102
:16R:LINK
:20C::RELA//2026010200001
:16S:LINK
:16S:GENL
:16R:STAT
:25D::IPRC//REJT
:70D::REAS//HUY XAC NHAN KY QUY
:16S:STAT`,
      links: [["20C::RELA", "ccp.mt598.911", "20"]],
      flow: { after: "ccp.mt598.911", by: "RELA", optional: true, closes: true },
    },
    {
      id: "ccp.mt103.margwith", mt: "103", sub: "", dir: "out", sampled: true,
      name: ["Lệnh rút tiền ký quỹ", "Margin withdrawal order"],
      desc: ["Chuyển tiền từ tài khoản ký quỹ CM / PM về tài khoản R của thành viên.", "Transfers cash from the CM / PM margin account to the member's R account."],
      step: ["CCP trả MT900 MARGWITH hoặc MT198 REJT.", "The CCP replies with MT900 MARGWITH or MT198 REJT."],
      key: ["I103", ":70:MARGWITH"], ref: "BPM-CCP-BE render/templates/i103.tmpl; drafts_margin.go:62",
      body: `:20:2026010200007
:23B:CRED
:32A:260105VND500000000,
:50K:VSDDEMXX.CM
:59:VSDDEMXX.R
:70:MARGWITH
:71A:BEN`,
      reply: [
        { to: "ccp.mt900.margwith", map: { "21": "20", "25": "50K", "32A": "32A" }, ref: "BPM-CCP-BE classify/extract.go:49; mẫu BRD + golden test" },
        { to: "ccp.mt198.rejt", map: { "20C::RELA": "20" }, ref: "BPM-CCP-BE classify/extract.go:64; mẫu BRD + golden test" },
      ],
    },
    {
      id: "ccp.ack", mt: "021", sub: "", dir: "in", ack: true, sampled: true,
      name: ["ACK / NAK của CCP (F21)", "CCP ACK / NAK (F21)"],
      desc: ["CCP báo đã nhận (451=0) hoặc từ chối (451=1, lý do ở 405) điện vừa gửi; phía sau là bản sao điện gốc.", "The CCP acknowledges (451=0) or rejects (451=1, reason in 405) the message just sent; a copy of the original follows."],
      step: ["Ngay sau mỗi điện thành viên gửi đi.", "Right after every message the member sends."],
      key: ["F21"], ref: "BPM-CCP-BE internal/fin; mẫu BRD ACK/NAK",
      body: "{177:20260102 10:15:00}{451:0}",
      nak: "{177:20260102 10:15:00}{451:1}{405:[T98]  REQUESTID is duplicated}",
    },
  ]);
})();

// Dialect of each VSD connection: header blocks, line endings, file naming; {MEMBER} = member BIC8, {MT} = message type.
(() => {
  const TRAILER = "{5:{MAC:00000000}{CHK:000000000000}{TNG:}}";
  const vsdcDev = (p, vsd) => [
    { id: `${p}.dev.b2-receiver-length`, ref: "spec 20.3 §block 2; *_STP constant/template.go", spec: `{2:I598${vsd}AXXXN}`, code: `{2:I598${vsd}XXXN}`,
      note: ["Spec ghi địa chỉ nhận 12 ký tự; điện thật gửi đi phần lớn dùng 11 ký tự (template code 540/542, 598 001 mở/đóng tài khoản, Carbon 598 320 dùng 12). Parser nhận cả hai.", "Spec uses a 12-char receiver address; most real outgoing messages use 11 chars (code templates for 540/542, 598 001 account open/close and Carbon 598 320 use 12). The parser accepts both."] },
    { id: `${p}.dev.fixed-isn-chk`, ref: "*_STP constant/template.go", spec: "Session/ISN tăng dần, CHK tính theo nội dung", code: "Session/ISN và CHK là hằng số trong template",
      note: ["Code ghi cố định session/ISN ở block 1 và CHK ở block 5; VSD không kiểm hai giá trị này.", "Code hard-codes the block 1 session/ISN and the block 5 CHK; VSD does not check them."] },
    { id: `${p}.dev.char-92`, ref: "spec 20.3 bảng ký tự; carbon spec v05 dòng 663; *_STP vn_encoding", spec: "\\ → ?_92?", code: "\" → ?_92?",
      note: ["Spec mã hoá dấu \\ thành ?_92?; cả 3 hệ thống lại mã hoá dấu \" thành ?_92?. Khi giải mã ưu tiên theo code.", "Spec encodes \\ as ?_92?; all 3 systems encode \" as ?_92? instead. Decoding follows the code."] },
    { id: `${p}.dev.ack-a21`, ref: "spec 20.3 §ACK/NAK", spec: "{1:A21…}", code: "{1:F21…}",
      note: ["Ví dụ trong spec dùng A21; điện ACK/NAK thật và code chỉ dùng F21.", "The spec example uses A21; real ACK/NAK messages and the code only use F21."] },
  ];
  const vsdc = (id, vsd, name) => ({
    id, name, vsdBic: vsd, vsdBics: ["VSDSVN01", "VSDSVN02", "VSDSVN03"], memberBic: "VSDDEMXX",
    out: { b1: "F01{MEMBER}ASTP0001000205", b2: `I{MT}${vsd}XXXN` },
    in: { b1: `F01${vsd}AXXX0001000001`, b2: "O{MT}1015260102{MEMBER}AXXX00010000012601021016N" },
    ack: { b1: "F21{MEMBER}ASTP0001000205" },
    trailer: TRAILER, eol: { out: "\n", in: "\r\n" }, tails: ["", "\r\n", "\n"],
    fileName: {
      out: ["<thời điểm unix ms, 13 số>.fin", "<unix time in ms, 13 digits>.fin"],
      in: ["Tên do VSD đặt, đuôi .fin; ACK/NAK trả về theo tên điện gốc", "Named by VSD, .fin extension; ACK/NAK returned under the original file name"],
    },
    dev: vsdcDev(id, vsd),
  });

  FinCatalog.defineProfile(vsdc("bond", "VSDSVN01", ["Trái phiếu riêng lẻ (VSDC STP)", "Private bonds (VSDC STP)"]));
  FinCatalog.defineProfile(vsdc("carbon", "VSDSVN03", ["Hạn ngạch & tín chỉ carbon (VSDC STP)", "Carbon quota & credits (VSDC STP)"]));
  FinCatalog.defineProfile({
    id: "ccp", name: ["Bù trừ trung tâm CCP (ký quỹ & thanh toán)", "Central counterparty CCP (margin & settlement)"],
    vsdBic: "VSDCCP68", vsdBics: ["VSDCCP68"], memberBic: "VSDDEMXX",
    out: { b1: "F01{MEMBER}AXXX0000000000", b2: "I{MT}VSDCCP68XXXXN" },
    in: { b1: "F01VSDCCP68AXXX0000000001", b2: "O{MT}{MEMBER}AXXXN" },
    ack: { b1: "F21{MEMBER}AXXX0000000000" },
    trailer: TRAILER, eol: { out: "\n", in: "\n" }, tails: ["", "\n"],
    fileName: {
      out: ["I<MT>_<số tham chiếu :20:>.fin", "I<MT>_<:20: reference>.fin"],
      in: ["O<MT>_<số tham chiếu>.fin do CCP đặt", "O<MT>_<reference>.fin named by the CCP"],
    },
    dev: [
      { id: "ccp.dev.ascii-only", ref: "BPM-CCP-BE internal/fin/render/render.go", spec: "Bộ ký tự SWIFT X", code: "Chỉ ASCII 0x20–0x7E, không dòng trống cuối",
        note: ["Renderer từ chối ký tự ngoài ASCII in được và không thêm xuống dòng cuối file.", "The renderer rejects characters outside printable ASCII and adds no trailing newline."] },
      { id: "ccp.dev.char-92", ref: "BPM-CCP-BE internal/fin/render/vn_encoding.go", spec: "\\ → ?_92?", code: "\" → ?_92?",
        note: ["Giống VSDC: code mã hoá dấu \" thành ?_92?.", "As in VSDC: the code encodes \" as ?_92?."] },
    ],
  });
})();

// Tử Vi Đẩu Số (Nam phái phổ biến tại Việt Nam) — phần lõi: 12 cung, Mệnh/Thân, Ngũ hành Cục, 14 chính tinh & độ sáng M/V/Đ/B/H.
const TuViCore = (() => {
  const mod = (a, n) => ((a % n) + n) % n;
  const PALACE_NAMES = [
    "Mệnh", "Huynh Đệ", "Phu Thê", "Tử Tức", "Tài Bạch", "Tật Ách",
    "Thiên Di", "Nô Bộc", "Quan Lộc", "Điền Trạch", "Phúc Đức", "Phụ Mẫu",
  ];
  // Cục theo hành nạp âm cung Mệnh: Kim=4, Thủy=2, Mộc=3, Hỏa=6, Thổ=5.
  const CUC_BY_EL = { 0: [4, "Kim Tứ Cục"], 1: [2, "Thủy Nhị Cục"], 2: [3, "Mộc Tam Cục"], 3: [6, "Hỏa Lục Cục"], 4: [5, "Thổ Ngũ Cục"] };
  // Độ sáng 14 chính tinh theo chi cung 0=Tý..11=Hợi (M Miếu, V Vượng, D Đắc, B Bình, H Hãm).
  const BRIGHT = {
    "Tử Vi":      "BDMVVMMVDBBM",
    "Thiên Cơ":   "DDHMVDMDMVHB",
    "Thái Dương": "HHVVMMVDBHHH",
    "Vũ Khúc":    "VMMBDBDVMVBD",
    "Thiên Đồng": "VHHDBHDHHMBD",
    "Liêm Trinh": "BDVHHMDDVHHM",
    "Thiên Phủ":  "MBMBVMDVMDMB",
    "Thái Âm":    "MMBHHHHHDVVV",
    "Tham Lang":  "HMBDVHHMBDVH",
    "Cự Môn":     "VHMMDDHMVMMD",
    "Thiên Tướng":"MBMVDBMVDDMV",
    "Thiên Lương":"MMVVMHMVHDDH",
    "Thất Sát":   "MDMVVDMDMVVB",
    "Phá Quân":   "MVHHVDMVHHDB",
  };
  const BR_DISP = { M: "M", V: "V", D: "Đ", B: "B", H: "H" };
  const TU_VI_OFF = [
    ["Tử Vi", 0], ["Thiên Cơ", -1], ["Thái Dương", -3],
    ["Vũ Khúc", -4], ["Thiên Đồng", -5], ["Liêm Trinh", -8],
  ];
  const THIEN_PHU_OFF = [
    ["Thiên Phủ", 0], ["Thái Âm", 1], ["Tham Lang", 2], ["Cự Môn", 3],
    ["Thiên Tướng", 4], ["Thiên Lương", 5], ["Thất Sát", 6], ["Phá Quân", 10],
  ];
  const CHU_MENH = ["Tham Lang", "Cự Môn", "Lộc Tồn", "Văn Khúc", "Liêm Trinh", "Vũ Khúc", "Phá Quân", "Vũ Khúc", "Liêm Trinh", "Văn Khúc", "Lộc Tồn", "Tham Lang"];
  const CHU_THAN = ["Linh Tinh", "Thiên Tướng", "Thiên Lương", "Thiên Đồng", "Văn Xương", "Thiên Cơ", "Linh Tinh", "Thiên Tướng", "Thiên Lương", "Thiên Đồng", "Văn Xương", "Thiên Cơ"];

  function tuViPos(day, cuc) {
    const x = (cuc - (day % cuc)) % cuc;
    const q = (day + x) / cuc;
    return mod(2 + q - 1 + (x % 2 === 0 ? x : -x), 12);
  }

  // input: BirthChart.compute result (with valid hour/minute).
  function build(chart) {
    if (!chart || !chart.pillars || !chart.pillars.hour) return null;
    const l = chart.lunar;
    const mEff = l.leap && l.d > 15 ? (l.m % 12) + 1 : l.m;
    const hChi = chart.pillars.hour.chi;
    const yCan = chart.pillars.year.can, yChi = chart.pillars.year.chi;
    const menh = mod(2 + (mEff - 1) - hChi, 12);
    const than = mod(2 + (mEff - 1) + hChi, 12);
    const danCan = mod((yCan % 5) * 2 + 2, 10);

    const palaces = Array.from({ length: 12 }, (_, chi) => {
      const can = mod(danCan + mod(chi - 2, 12), 10);
      const nameIdx = mod(menh - chi, 12);
      return {
        chi,
        can,
        nameIdx,
        name: PALACE_NAMES[nameIdx],
        isMenh: chi === menh,
        isThan: chi === than,
        major: [],
        goodStars: [],
        badStars: [],
        trangSinh: "",
        daiVan: 0,
        tieuVan: false,
        luuNien: false,
      };
    });

    const menhPair = CanChi.pair(palaces[menh].can, menh);
    const cucEl = CanChi.napAm(menhPair).el;
    const [cuc, cucName] = CUC_BY_EL[cucEl];
    const tuVi = tuViPos(l.d, cuc);
    const thienPhu = mod(4 - tuVi, 12);

    for (const [star, off] of TU_VI_OFF) {
      const pos = mod(tuVi + off, 12);
      palaces[pos].major.push({ name: star, br: BR_DISP[BRIGHT[star][pos]] || BRIGHT[star][pos], hoa: "" });
    }
    for (const [star, off] of THIEN_PHU_OFF) {
      const pos = mod(thienPhu + off, 12);
      palaces[pos].major.push({ name: star, br: BR_DISP[BRIGHT[star][pos]] || BRIGHT[star][pos], hoa: "" });
    }

    const yangYear = yCan % 2 === 0;
    const cw = (yangYear && chart.male) || (!yangYear && !chart.male);
    return {
      menh, than, mEff, hChi, yCan, yChi, cuc, cucEl, cucName,
      tuVi, thienPhu, yangYear, cw,
      yinYangLabel: (yangYear ? "Dương" : "Âm") + " " + (chart.male ? "Nam" : "Nữ"),
      chuMenh: CHU_MENH[menh],
      chuThan: CHU_THAN[yChi],
      leapAdjusted: !!(l.leap && l.d > 15),
      palaces,
    };
  }

  return { PALACE_NAMES, BRIGHT, tuViPos, build };
})();

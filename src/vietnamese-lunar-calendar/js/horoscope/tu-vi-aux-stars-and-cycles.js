// Tử Vi Đẩu Số — phụ tinh cốt lõi (Lục Cát, Lục Sát, Lộc Tồn/Bác Sĩ, Thái Tuế, Tràng Sinh, Tứ Hóa, Tuần/Triệt), Đại vận & Lưu niên.
const TuViStars = (() => {
  const mod = (a, n) => ((a % n) + n) % n;
  const LOC_TON = [2, 3, 5, 6, 5, 6, 8, 9, 11, 0];
  const KHOI_VIET = [[1, 7], [0, 8], [11, 9], [11, 9], [1, 7], [0, 8], [6, 2], [6, 2], [3, 5], [3, 5]];
  const THAI_TUE = ["Thái Tuế", "Thiếu Dương", "Tang Môn", "Thiếu Âm", "Quan Phù", "Tử Phù", "Tuế Phá", "Long Đức", "Bạch Hổ", "Phúc Đức", "Điếu Khách", "Trực Phù"];
  const BAC_SI = ["Bác Sĩ", "Lực Sĩ", "Thanh Long", "Tiểu Hao", "Tướng Quân", "Tấu Thư", "Phi Liêm", "Hỷ Thần", "Bệnh Phù", "Đại Hao", "Phục Binh", "Quan Phủ"];
  const TRANG_SINH = ["Tràng Sinh", "Mộc Dục", "Quan Đới", "Lâm Quan", "Đế Vượng", "Suy", "Bệnh", "Tử", "Mộ", "Tuyệt", "Thai", "Dưỡng"];
  const TS_START = { 2: 8, 5: 8, 3: 11, 4: 5, 6: 2 };
  const TU_HOA = [
    ["Liêm Trinh", "Phá Quân", "Vũ Khúc", "Thái Dương"],
    ["Thiên Cơ", "Thiên Lương", "Tử Vi", "Thái Âm"],
    ["Thiên Đồng", "Thiên Cơ", "Văn Xương", "Liêm Trinh"],
    ["Thái Âm", "Thiên Đồng", "Thiên Cơ", "Cự Môn"],
    ["Tham Lang", "Thái Âm", "Hữu Bật", "Thiên Cơ"],
    ["Vũ Khúc", "Tham Lang", "Thiên Lương", "Văn Khúc"],
    ["Thái Dương", "Vũ Khúc", "Thái Âm", "Thiên Đồng"],
    ["Cự Môn", "Thái Dương", "Văn Khúc", "Văn Xương"],
    ["Thiên Lương", "Tử Vi", "Tả Phù", "Vũ Khúc"],
    ["Phá Quân", "Cự Môn", "Thái Âm", "Tham Lang"],
  ];
  const HOA_TAG = ["Lộc", "Quyền", "Khoa", "Kỵ"];
  const HOA_FULL = ["Hóa Lộc", "Hóa Quyền", "Hóa Khoa", "Hóa Kỵ"];
  const TRIET = [[8, 9], [6, 7], [4, 5], [2, 3], [0, 1]];
  const THIEN_MA = { 2: 8, 6: 8, 10: 8, 8: 2, 0: 2, 4: 2, 5: 11, 9: 11, 1: 11, 11: 5, 3: 5, 7: 5 };
  const DAO_HOA = { 2: 3, 6: 3, 10: 3, 8: 9, 0: 9, 4: 9, 5: 6, 9: 6, 1: 6, 11: 0, 3: 0, 7: 0 };
  const CO_QUA = { 11: [2, 10], 0: [2, 10], 1: [2, 10], 2: [5, 1], 3: [5, 1], 4: [5, 1], 5: [8, 4], 6: [8, 4], 7: [8, 4], 8: [11, 7], 9: [11, 7], 10: [11, 7] };
  const HOA_LINH = { 2: [1, 3], 6: [1, 3], 10: [1, 3], 8: [2, 10], 0: [2, 10], 4: [2, 10], 5: [3, 10], 9: [3, 10], 1: [3, 10], 11: [9, 10], 3: [9, 10], 7: [9, 10] };
  const TV_START = { 2: 4, 6: 4, 10: 4, 8: 10, 0: 10, 4: 10, 5: 7, 9: 7, 1: 7, 11: 1, 3: 1, 7: 1 };

  function buildFull(chart, viewYear) {
    const core = TuViCore.build(chart);
    if (!core) return null;
    const { palaces, menh, mEff, hChi, yCan, yChi, cuc, cw } = core;
    const dir = cw ? 1 : -1;
    const addGood = (pos, name) => palaces[mod(pos, 12)].goodStars.push(name);
    const addBad = (pos, name) => palaces[mod(pos, 12)].badStars.push(name);

    // Lục Cát & phụ tinh cát
    const loc = LOC_TON[yCan];
    addGood(loc, "Lộc Tồn");
    addGood(mod(10 - hChi, 12), "Văn Xương");
    addGood(mod(4 + hChi, 12), "Văn Khúc");
    addGood(mod(4 + (mEff - 1), 12), "Tả Phù");
    addGood(mod(10 - (mEff - 1), 12), "Hữu Bật");
    addGood(KHOI_VIET[yCan][0], "Thiên Khôi");
    addGood(KHOI_VIET[yCan][1], "Thiên Việt");
    addGood(THIEN_MA[yChi], "Thiên Mã");
    addGood(DAO_HOA[yChi], "Đào Hoa");
    const hongLoan = mod(3 - yChi, 12);
    addGood(hongLoan, "Hồng Loan");
    addGood(mod(hongLoan + 6, 12), "Thiên Hỷ");

    // Lục Sát & Cô Quả
    addBad(mod(loc + 1, 12), "Kình Dương");
    addBad(mod(loc - 1, 12), "Đà La");
    addBad(mod(11 - hChi, 12), "Địa Không");
    addBad(mod(11 + hChi, 12), "Địa Kiếp");
    const [h0, l0] = HOA_LINH[yChi];
    addBad(mod(h0 + dir * hChi, 12), "Hỏa Tinh");
    addBad(mod(l0 - dir * hChi, 12), "Linh Tinh");
    addBad(CO_QUA[yChi][0], "Cô Thần");
    addBad(CO_QUA[yChi][1], "Quả Tú");

    // Vòng Thái Tuế, Bác Sĩ & Tràng Sinh
    const BAD_TT = new Set([2, 4, 5, 6, 8, 10]);
    const BAD_BS = new Set([3, 6, 8, 9, 10, 11]);
    for (let i = 0; i < 12; i++) {
      const ttPos = mod(yChi + i, 12);
      if (BAD_TT.has(i)) addBad(ttPos, THAI_TUE[i]); else addGood(ttPos, THAI_TUE[i]);
      const bsPos = mod(loc + dir * i, 12);
      if (BAD_BS.has(i)) addBad(bsPos, BAC_SI[i]); else addGood(bsPos, BAC_SI[i]);
      palaces[mod(TS_START[cuc] + dir * i, 12)].trangSinh = TRANG_SINH[i];
    }

    // Tứ Hóa gắn lên chính tinh / phụ tinh
    const hoaMap = TU_HOA[yCan];
    const tuHoa = [];
    for (let i = 0; i < 4; i++) {
      const target = hoaMap[i], tag = HOA_TAG[i];
      let placed = -1;
      for (const p of palaces) {
        const maj = p.major.find(s => s.name === target);
        if (maj) { maj.hoa = tag; placed = p.chi; break; }
      }
      if (placed < 0) {
        for (const p of palaces) {
          if (p.goodStars.includes(target)) {
            if (i === 3) addBad(p.chi, HOA_FULL[3]); else addGood(p.chi, HOA_FULL[i]);
            placed = p.chi; break;
          }
        }
      }
      tuHoa.push({ star: target, tag, chi: placed });
    }

    // Tuần & Triệt
    const tuanStart = mod(10 - yCan + yChi, 12);
    const tuan = [tuanStart, mod(tuanStart + 1, 12)];
    const triet = TRIET[yCan % 5];

    // Đại vận, Tiểu vận & Lưu niên
    const ly = Number.isInteger(viewYear) ? viewYear : chart.lunar.y;
    const age = ly - chart.lunar.y + 1;
    let curDaiVan = -1;
    for (let i = 0; i < 12; i++) {
      const pos = mod(menh + dir * i, 12);
      const start = cuc + i * 10;
      palaces[pos].daiVan = start;
      if (age >= start && age < start + 10) curDaiVan = pos;
    }
    const tvPos = mod(TV_START[yChi] + (chart.male ? 1 : -1) * mod(age - 1, 12), 12);
    const lnPos = CanChi.year(ly).chi;
    if (age >= 1) { palaces[tvPos].tieuVan = true; palaces[lnPos].luuNien = true; }

    return { ...core, tuan, triet, tuHoa, viewYear: ly, age, curDaiVan, tieuVanPos: tvPos, luuNienPos: lnPos };
  }

  return { buildFull };
})();

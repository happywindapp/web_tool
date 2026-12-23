// So hợp tuổi 2 người (vợ chồng / đối tác / gia đình): Ngũ hành nạp âm, Địa chi, Thiên can, Cung phi Bát trạch, Thần số học & Cung hoàng đạo.
const CompatCalc = (() => {
  const mod = (a, n) => ((a % n) + n) % n;
  const TAM_HOP = [[8, 0, 4], [2, 6, 10], [11, 3, 7], [5, 9, 1]];
  const LUC_HOP = [1, 0, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
  const LUC_HAI = [7, 6, 5, 4, 3, 2, 1, 0, 11, 10, 9, 8];
  // Bát du niên giữa 2 cung phi (khóa: nhỏ-lớn trên số cung 1,2,3,4,6,7,8,9).
  // 0 Sinh Khí, 1 Thiên Y, 2 Diên Niên, 3 Phục Vị (tốt) | 4 Họa Hại, 5 Lục Sát, 6 Ngũ Quỷ, 7 Tuyệt Mệnh (xấu).
  const KUA_PAIR = {
    "1-1": 3, "1-2": 7, "1-3": 1, "1-4": 0, "1-6": 5, "1-7": 4, "1-8": 6, "1-9": 2,
    "2-2": 3, "2-3": 4, "2-4": 6, "2-6": 2, "2-7": 1, "2-8": 0, "2-9": 5,
    "3-3": 3, "3-4": 2, "3-6": 6, "3-7": 7, "3-8": 5, "3-9": 0,
    "4-4": 3, "4-6": 4, "4-7": 5, "4-8": 7, "4-9": 1,
    "6-6": 3, "6-7": 0, "6-8": 1, "6-9": 7,
    "7-7": 3, "7-8": 2, "7-9": 6,
    "8-8": 3, "8-9": 4,
    "9-9": 3,
  };
  const DU_NIEN = [
    ["Sinh Khí", 2.0, true], ["Thiên Y", 1.8, true], ["Diên Niên", 1.8, true], ["Phục Vị", 1.5, true],
    ["Họa Hại", 0.7, false], ["Lục Sát", 0.6, false], ["Ngũ Quỷ", 0.4, false], ["Tuyệt Mệnh", 0.2, false],
  ];
  // Nhóm số chủ đạo có xu hướng đồng điệu cao trong thần số học.
  const NUM_GROUPS = [[1, 5, 7], [2, 4, 8, 22], [3, 6, 9, 33], [11, 2, 6]];

  function elementScore(elA, elB) {
    if (CanChi.generates(elA, elB) || CanChi.generates(elB, elA)) return { pts: 2.5, max: 2.5, good: true, key: "Tương sinh" };
    if (elA === elB) return { pts: 2.0, max: 2.5, good: true, key: "Bình hòa (cùng hành)" };
    return { pts: 0.5, max: 2.5, good: false, key: "Tương khắc" };
  }

  function chiScore(cA, cB) {
    if (cA === cB) return { pts: 1.7, max: 2.5, good: true, key: "Đồng chi" };
    if (LUC_HOP[cA] === cB) return { pts: 2.5, max: 2.5, good: true, key: "Lục hợp" };
    if (TAM_HOP.find(g => g.includes(cA)).includes(cB)) return { pts: 2.4, max: 2.5, good: true, key: "Tam hợp" };
    if (mod(cA + 6, 12) === cB) return { pts: 0.3, max: 2.5, good: false, key: "Lục xung (đối xung)" };
    if (LUC_HAI[cA] === cB) return { pts: 0.7, max: 2.5, good: false, key: "Lục hại" };
    return { pts: 1.5, max: 2.5, good: null, key: "Bình thường" };
  }

  function canScore(a, b) {
    if (Math.abs(a - b) === 5) return { pts: 1.5, max: 1.5, good: true, key: "Thiên can hợp hóa" };
    if (a === b) return { pts: 1.1, max: 1.5, good: true, key: "Đồng can" };
    if (Math.abs(a - b) === 6 && Math.min(a, b) < 4) return { pts: 0.4, max: 1.5, good: false, key: "Thiên can xung" };
    return { pts: 1.0, max: 1.5, good: null, key: "Bình hòa" };
  }

  function kuaScore(kA, kB) {
    const lo = Math.min(kA, kB), hi = Math.max(kA, kB);
    const [name, pts, good] = DU_NIEN[KUA_PAIR[`${lo}-${hi}`]];
    return { pts, max: 2.0, good, key: name };
  }

  function modernScore(a, b) {
    const zA = NatalExtra.zodiac(a.birth.d, a.birth.m), zB = NatalExtra.zodiac(b.birth.d, b.birth.m);
    const eA = zA % 4, eB = zB % 4;
    const zGood = eA === eB || (eA + eB === 2) || (eA + eB === 4);
    const lpA = a.num.lifePath, lpB = b.num.lifePath;
    const nGood = lpA === lpB || NUM_GROUPS.some(g => g.includes(lpA) && g.includes(lpB));
    const pts = (zGood ? 0.75 : 0.35) + (nGood ? 0.75 : 0.35);
    return { pts: Math.round(pts * 10) / 10, max: 1.5, good: pts >= 1.1, zA, zB, zGood, lpA, lpB, nGood };
  }

  // person: { name, male, d, m, y } (solar) → full comparison object.
  function compare(p1, p2) {
    const build = p => ({
      name: p.name || "", male: !!p.male, birth: { d: p.d, m: p.m, y: p.y },
      chart: BirthChart.compute({ name: p.name || "", male: !!p.male, d: p.d, m: p.m, y: p.y }),
      num: Numerology.compute(p.name || "", { d: p.d, m: p.m, y: p.y }),
    });
    const a = build(p1), b = build(p2);
    const el = elementScore(a.chart.el, b.chart.el);
    const chi = chiScore(a.chart.pillars.year.chi, b.chart.pillars.year.chi);
    const can = canScore(a.chart.pillars.year.can, b.chart.pillars.year.can);
    const kua = kuaScore(a.chart.kua.n, b.chart.kua.n);
    const modn = modernScore(a, b);
    const score = Math.round((el.pts + chi.pts + can.pts + kua.pts + modn.pts) * 10) / 10;
    const verdict = score >= 8 ? "Rất hợp" : score >= 6.5 ? "Hợp" : score >= 5 ? "Trung bình" : "Cần dung hòa";
    return { a, b, score, verdict, criteria: { el, chi, can, kua, modern: modn } };
  }

  return { compare };
})();

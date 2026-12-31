// Bộ 3 bài toán phong thủy dân gian (tham khảo): Xem tuổi làm nhà & mượn tuổi · Xông đất đầu năm · Năm sinh con hợp bố mẹ.
const FolkTools = (() => {
  const mod = (a, n) => ((a % n) + n) % n;
  const chartForLunarYear = (ly, male = true) => {
    const jd = LunarCal.toJd(15, 6, ly, false) || LunarCal.jdFromDate(1, 7, ly);
    const s = LunarCal.jdToDate(jd);
    return BirthChart.compute({ name: "", male: !!male, d: s.d, m: s.m, y: s.y });
  };
  const stemRel = (a, b) => {
    if (Math.abs(a - b) === 5) return { pts: 1, key: "Thiên can hợp hóa", good: true };
    if (Math.abs(a - b) === 6 && Math.min(a, b) < 4) return { pts: -1, key: "Thiên can xung", good: false };
    return { pts: 0, key: "Bình hòa", good: null };
  };
  const chiRel = (a, b) => {
    const c = BirthChart.compat(a);
    if (b === c.lucHop) return { pts: 2, key: "Lục hợp", good: true };
    if (c.tamHop.includes(b)) return { pts: 2, key: "Tam hợp", good: true };
    if (b === c.xung) return { pts: -3, key: "Lục xung (đối xung)", good: false };
    if (b === c.hai) return { pts: -1.5, key: "Lục hại", good: false };
    if (b === a) return { pts: 0.5, key: "Đồng chi", good: true };
    return { pts: 0, key: "Bình thường", good: null };
  };
  const elRel = (a, b) => {
    if (CanChi.generates(a, b) || CanChi.generates(b, a)) return { pts: 1.5, key: "Tương sinh", good: true };
    if (a === b) return { pts: 1, key: "Bình hòa (cùng hành)", good: true };
    return { pts: -1.5, key: "Tương khắc", good: false };
  };

  function buildHouse(ownerLunarYear, targetYear, male = true) {
    const chart = chartForLunarYear(ownerLunarYear, male);
    const f = YearFortune.forYear(chart, targetYear);
    const ok = !f.tamTai && !f.kimLau && f.hoangOc.good;
    const nextGoodYears = [];
    for (let y = targetYear + 1; y <= targetYear + 15 && nextGoodYears.length < 5; y++) {
      const fy = YearFortune.forYear(chart, y);
      if (!fy.tamTai && !fy.kimLau && fy.hoangOc.good) nextGoodYears.push({ year: y, age: fy.age, pair: fy.pair, napAm: fy.napAm });
    }
    const borrowAges = [];
    if (!ok) {
      for (let by = targetYear - 70; by <= targetYear - 20; by++) {
        if (by < LunarCal.MIN_YEAR) continue;
        const bc = chartForLunarYear(by, true);
        const bf = YearFortune.forYear(bc, targetYear);
        if (bf.tamTai || bf.kimLau || !bf.hoangOc.good) continue;
        const cr = chiRel(chart.pillars.year.chi, bc.pillars.year.chi);
        const er = elRel(bc.el, chart.el);
        if (cr.pts < 0 || CanChi.overcomes(bc.el, chart.el)) continue;
        let pts = 0;
        const reasons = [];
        if (cr.pts > 0) { pts += cr.pts; reasons.push(cr.key); }
        if (CanChi.generates(bc.el, chart.el)) { pts += 2; reasons.push("Tương sinh"); }
        else if (er.pts > 0) { pts += 0.5; reasons.push("Bình hòa (cùng hành)"); }
        if (bf.thaiTue && bf.thaiTue.pts < 0) pts -= 1.5;
        else if (bf.thaiTue && bf.thaiTue.pts > 0) pts += 1;
        borrowAges.push({ birthYear: by, age: bf.age, pair: bc.pillars.year, napAm: bc.napAm, pts: Math.round(pts * 10) / 10, reasons });
      }
      borrowAges.sort((a, b) => b.pts - a.pts || b.birthYear - a.birthYear);
    }
    return { ownerYear: ownerLunarYear, targetYear, chart, fortune: f, ok, nextGoodYears, borrowAges: borrowAges.slice(0, 12) };
  }

  function xongDat(ownerLunarYear, tetYear) {
    const oc = chartForLunarYear(ownerLunarYear, true);
    const yp = CanChi.year(tetYear), yearEl = CanChi.napAm(yp).el;
    const rows = [];
    for (let by = tetYear - 65; by <= tetYear - 18; by++) {
      if (by < LunarCal.MIN_YEAR) continue;
      const gc = chartForLunarYear(by, true);
      const gf = YearFortune.forYear(gc, tetYear);
      const crO = chiRel(oc.pillars.year.chi, gc.pillars.year.chi);
      const crY = chiRel(yp.chi, gc.pillars.year.chi);
      const srO = stemRel(oc.pillars.year.can, gc.pillars.year.can);
      const erO = CanChi.generates(gc.el, oc.el) ? 1.5 : gc.el === oc.el ? 1 : CanChi.overcomes(gc.el, oc.el) ? -2 : 0;
      const erY = CanChi.generates(gc.el, yearEl) ? 1 : gc.el === yearEl ? 0.5 : CanChi.overcomes(gc.el, yearEl) ? -1 : 0;
      const ttPts = gf.thaiTue ? gf.thaiTue.pts : 0;
      const score = Math.round((crO.pts + crY.pts * 0.75 + srO.pts + erO + erY + ttPts - (gf.tamTai ? 1.5 : 0)) * 10) / 10;
      const reasons = [];
      if (crO.pts > 0) reasons.push(crO.key);
      if (crO.pts < 0) reasons.push(crO.key);
      if (crY.pts > 0) reasons.push("Hợp Thái Tuế");
      if (ttPts < 0) reasons.push(gf.thaiTue.key);
      if (erO >= 1.5) reasons.push("Tương sinh");
      else if (erO <= -2) reasons.push("Tương khắc");
      const hardBad = crO.pts < 0 || ttPts <= -2;
      rows.push({ birthYear: by, pair: gc.pillars.year, napAm: gc.napAm, score, reasons, hardBad, age: gf.age });
    }
    const best = rows.filter(r => !r.hardBad && r.score > 0).sort((a, b) => b.score - a.score || b.birthYear - a.birthYear).slice(0, 10);
    const avoid = rows.filter(r => r.hardBad || r.score < -1).sort((a, b) => a.score - b.score || b.birthYear - a.birthYear).slice(0, 6);
    return { ownerYear: ownerLunarYear, tetYear, ownerChart: oc, yearPair: yp, best, avoid };
  }

  function scoreParent(childChart, parentChart) {
    const er = elRel(childChart.el, parentChart.el);
    const cr = chiRel(childChart.pillars.year.chi, parentChart.pillars.year.chi);
    const sr = stemRel(childChart.pillars.year.can, parentChart.pillars.year.can);
    const pts = Math.round((er.pts + cr.pts + sr.pts) * 10) / 10;
    return { pts, el: er, chi: cr, stem: sr };
  }

  function babyYears(fatherLunarYear, motherLunarYear, fromYear, span = 10) {
    const fc = chartForLunarYear(fatherLunarYear, true);
    const mc = chartForLunarYear(motherLunarYear, false);
    const years = [];
    const n = Math.max(1, Math.min(20, span));
    for (let y = fromYear; y < fromYear + n; y++) {
      if (y > LunarCal.MAX_YEAR) break;
      const cc = chartForLunarYear(y, true);
      const pf = scoreParent(cc, fc), pm = scoreParent(cc, mc);
      const total = Math.round((pf.pts + pm.pts) * 10) / 10;
      const verdict = total >= 5 ? "Rất đẹp" : total >= 2 ? "Tốt" : total >= -0.5 ? "Trung bình" : "Cần cân nhắc";
      years.push({ year: y, pair: cc.pillars.year, napAm: cc.napAm, el: cc.el, father: pf, mother: pm, total, verdict });
    }
    return { father: fc, mother: mc, years };
  }

  return { buildHouse, xongDat, babyYears };
})();

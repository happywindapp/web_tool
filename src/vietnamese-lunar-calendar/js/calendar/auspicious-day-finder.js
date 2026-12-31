// Tìm ngày tốt theo mục đích (cưới hỏi, khai trương, xuất hành, động thổ, nhập trạch, mua xe, mọi việc) và tùy chọn theo tuổi 👤 Tôi.
const AuspiciousFinder = (() => {
  const MAX_SPAN = 366;
  // Trực index: 0 Kiến, 1 Trừ, 2 Mãn, 3 Bình, 4 Định, 5 Chấp, 6 Phá, 7 Nguy, 8 Thành, 9 Thu, 10 Khai, 11 Bế.
  const PURPOSES = [
    { id: "general", label: "Mọi việc (tổng hợp)", goodTruc: [2, 3, 4, 8, 10], badTruc: [6, 7, 11] },
    { id: "wedding", label: "Cưới hỏi · Đính hôn", goodTruc: [0, 4, 8, 10], badTruc: [1, 6, 7, 11] },
    { id: "opening", label: "Khai trương · Ký kết", goodTruc: [0, 2, 4, 8, 10], badTruc: [6, 7, 11] },
    { id: "travel", label: "Xuất hành · Đi xa", goodTruc: [0, 3, 8, 10], badTruc: [1, 4, 5, 6, 7] },
    { id: "build", label: "Động thổ · Xây dựng · Sửa nhà", goodTruc: [3, 4, 5, 8], badTruc: [0, 6, 7, 10, 11] },
    { id: "move", label: "Nhập trạch · Chuyển nhà", goodTruc: [2, 3, 4, 8, 10], badTruc: [5, 6, 7, 11] },
    { id: "buy", label: "Mua xe · Mua tài sản lớn", goodTruc: [2, 4, 8, 9, 10], badTruc: [6, 7, 11] },
  ];
  const HOURS = ["23–1", "1–3", "3–5", "5–7", "7–9", "9–11", "11–13", "13–15", "15–17", "17–19", "19–21", "21–23"];
  const MIN_JD = LunarCal.jdFromDate(1, 1, LunarCal.MIN_YEAR);
  const MAX_JD = LunarCal.jdFromDate(31, 12, LunarCal.MAX_YEAR);

  function evaluateDay(jd, purposeId, pf, pf2 = null) {
    const pur = PURPOSES.find(x => x.id === purposeId) || PURPOSES[0];
    const l = LunarCal.fromJd(jd), p = CanChi.day(jd), term = CanChi.solarTerm(jd);
    const god = Almanac.dayGod(l.m, p.chi), truc = Almanac.truc(p.chi, term.idx);
    const star = Almanac.mansion(jd), km = Almanac.khongMinh(l.m, l.d);
    const rel = Almanac.dayRelation(p), taboo = Almanac.taboos(l.d, l.m);
    let score = 0;
    const notes = [];
    if (god.good) { score += 2; notes.push({ good: true, text: T("Hoàng đạo ({name})", { name: T(god.name) }) }); }
    else { score -= 1.5; notes.push({ good: false, text: T("Hắc đạo ({name})", { name: T(god.name) }) }); }
    if (pur.goodTruc.includes(truc.i)) { score += 2; notes.push({ good: true, text: T("Trực {name} hợp việc", { name: T(truc.name) }) }); }
    else if (pur.badTruc.includes(truc.i)) { score -= 2.5; notes.push({ good: false, text: T("Trực {name} kỵ việc", { name: T(truc.name) }) }); }
    else score += 0.5;
    if (star.good) score += 1; else score -= 0.5;
    if (km.good) score += 1; else score -= 0.5;
    if (rel.good) score += 0.5; else score -= 1;
    if (taboo.length) {
      score -= 2.5 * taboo.length;
      notes.push({ good: false, text: T("Phạm {list}", { list: taboo.map(t => T(t)).join(", ") }) });
    }
    let personal = null, personal2 = null, hours = [];
    const clashOf = x => Almanac.clashes(p).some(q => q.idx === x.chart.pillars.year.idx);
    if (pf && pf2) {
      personal = PersonalDay.day(pf, jd);
      personal2 = PersonalDay.day(pf2, jd);
      score += (personal.score + personal2.score) / 2;
      const c1 = clashOf(pf), c2 = clashOf(pf2);
      if (c1) notes.push({ good: false, text: T("Xung tuổi người 1") });
      if (c2) notes.push({ good: false, text: T("Xung tuổi người 2") });
      if (!c1 && !c2 && (personal.verdict === "great" || personal.verdict === "good") && (personal2.verdict === "great" || personal2.verdict === "good")) {
        notes.push({ good: true, text: T("Hợp cả hai tuổi") });
      } else {
        if (!c1 && (personal.verdict === "great" || personal.verdict === "good")) notes.push({ good: true, text: T("Hợp tuổi người 1") });
        if (!c2 && (personal2.verdict === "great" || personal2.verdict === "good")) notes.push({ good: true, text: T("Hợp tuổi người 2") });
      }
      const ok2 = new Set(personal2.hours.map(h => h.chi));
      const star2 = new Set(personal2.hours.filter(h => h.star).map(h => h.chi));
      hours = personal.hours.filter(h => ok2.has(h.chi)).map(h => ({ chi: h.chi, range: HOURS[h.chi], star: h.star || star2.has(h.chi) }));
    } else if (pf) {
      personal = PersonalDay.day(pf, jd);
      score += personal.score;
      const cl = clashOf(pf);
      if (cl) notes.push({ good: false, text: T("Xung tuổi của bạn") });
      else if (personal.verdict === "great") notes.push({ good: true, text: T("Rất hợp tuổi của bạn") });
      else if (personal.verdict === "good") notes.push({ good: true, text: T("Hợp tuổi của bạn") });
      hours = personal.hours.map(h => ({ chi: h.chi, range: HOURS[h.chi], star: h.star }));
    } else {
      for (let h = 0; h < 12; h++) if (Almanac.hourGod(p.chi, h).good) hours.push({ chi: h, range: HOURS[h], star: false });
    }
    score = Math.round(score * 10) / 10;
    const tier = score >= (pf ? 7 : 5) ? "great" : score >= (pf ? 4 : 3) ? "good" : "fair";
    return { jd, lunar: l, pair: p, god, truc, star, km, taboo, personal, personal2, score, tier, notes, hours };
  }

  // opts: { fromJd, toJd, purpose, dayFilter: 'all'|'weekend'|'weekday', avoidTaboo: bool, avoidClash: bool, profile: pf|null, profile2: pf|null, limit: 30 }
  function search(opts) {
    const fromJd = Math.max(MIN_JD, Math.min(MAX_JD, opts.fromJd));
    const toJd = Math.max(fromJd, Math.min(MAX_JD, opts.toJd, fromJd + MAX_SPAN));
    const dayFilter = opts.dayFilter || "all", avoidTaboo = opts.avoidTaboo !== false, avoidClash = opts.avoidClash !== false;
    const pf = opts.profile || null, pf2 = opts.profile2 || null, limit = opts.limit || 30, out = [];
    for (let jd = fromJd; jd <= toJd; jd++) {
      const wd = LunarCal.weekday(jd), isWe = wd === 0 || wd === 6;
      if (dayFilter === "weekend" && !isWe) continue;
      if (dayFilter === "weekday" && isWe) continue;
      const ev = evaluateDay(jd, opts.purpose, pf, pf2);
      if (avoidTaboo && ev.taboo.length) continue;
      if (avoidClash && pf && Almanac.clashes(ev.pair).some(q => q.idx === pf.chart.pillars.year.idx)) continue;
      if (avoidClash && pf2 && Almanac.clashes(ev.pair).some(q => q.idx === pf2.chart.pillars.year.idx)) continue;
      if (ev.score < 2) continue;
      out.push(ev);
    }
    out.sort((a, b) => b.score - a.score || a.jd - b.jd);
    return { items: out.slice(0, limit), total: out.length, fromJd, toJd };
  }

  return { PURPOSES, evaluateDay, search, MAX_SPAN };
})();

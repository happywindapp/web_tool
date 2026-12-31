// Phân tích cả năm: đủ 24 tiết khí kèm giờ giao ≈HH:mm và các kỳ nghỉ lễ dài + gợi ý ghép 1–2 ngày nghỉ phép (Long Weekend Planner).
const YearAnalytics = (() => {
  const pad = n => String(n).padStart(2, "0");
  const hmOf = localJd => {
    const total = Math.round((localJd + 0.5) * 1440), mins = ((total % 1440) + 1440) % 1440;
    return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
  };
  const SEASON_OF = idx => {
    if (idx >= 21 || idx <= 2) return "Xuân";
    if (idx >= 3 && idx <= 8) return "Hạ";
    if (idx >= 9 && idx <= 14) return "Thu";
    return "Đông";
  };

  function solarTermsOfYear(y) {
    if (y < LunarCal.MIN_YEAR || y > LunarCal.MAX_YEAR) return [];
    const from = LunarCal.jdFromDate(1, 1, y), to = LunarCal.jdFromDate(31, 12, y);
    const out = [];
    for (let jd = from; jd <= to; jd++) {
      const t = CanChi.solarTerm(jd);
      if (t.next) {
        out.push({
          idx: t.next.idx,
          name: t.next.name,
          season: SEASON_OF(t.next.idx),
          jd,
          momentJd: t.end,
          hm: hmOf(t.end),
          solar: LunarCal.jdToDate(jd),
          lunar: LunarCal.fromJd(jd),
        });
      }
    }
    return out;
  }

  function holidayLabel(jd) {
    const s = LunarCal.jdToDate(jd), l = LunarCal.fromJd(jd);
    const hol = Holidays.of(s.d, s.m, l, s.y).find(h => h.off);
    if (hol) return hol.name;
    const tr = TradingDays.isTradingDay(jd);
    return tr && tr.label ? tr.label : "";
  }

  // Group official/estimated off days with adjacent weekends into contiguous breaks + 1–2 day PTO bridge suggestions.
  function holidayBreaks(y) {
    if (y < LunarCal.MIN_YEAR || y > LunarCal.MAX_YEAR) return { breaks: [], bridges: [], estimated: !TradingDays.isOfficialYear(y) };
    const from = LunarCal.jdFromDate(1, 1, y), to = LunarCal.jdFromDate(31, 12, y);
    const info = [];
    for (let jd = from; jd <= to; jd++) {
      const tr = TradingDays.isTradingDay(jd);
      info.push({ jd, off: !tr.ok, isHoliday: tr.reason !== null && tr.reason !== "weekend", label: tr.reason === "weekend" ? "" : (tr.label || holidayLabel(jd)), est: !!tr.estimated });
    }
    const breaks = [];
    let i = 0;
    while (i < info.length) {
      if (!info[i].off) { i++; continue; }
      let j = i;
      while (j + 1 < info.length && info[j + 1].off) j++;
      const slice = info.slice(i, j + 1);
      if (slice.some(x => x.isHoliday)) {
        const names = [...new Set(slice.map(x => x.label).filter(Boolean))];
        breaks.push({
          name: names[0] || "Nghỉ lễ",
          names,
          startJd: slice[0].jd,
          endJd: slice[slice.length - 1].jd,
          totalDays: slice.length,
          offDays: slice.filter(x => x.isHoliday).length,
          estimated: slice.some(x => x.est),
        });
      }
      i = j + 1;
    }

    // Bridge suggestions: if a holiday break sits 1 or 2 working days from another off block, suggest taking those PTO days.
    const isOff = jd => { const t = TradingDays.isTradingDay(jd); return t ? !t.ok : false; };
    const seen = new Set(), bridges = [];
    for (const br of breaks) {
      for (const dir of [-1, 1]) {
        for (const gap of [1, 2]) {
          const edge = dir === -1 ? br.startJd : br.endJd;
          const leaveJds = [];
          let valid = true;
          for (let k = 1; k <= gap; k++) {
            const d = edge + dir * k;
            if (isOff(d)) { valid = false; break; }
            leaveJds.push(d);
          }
          if (!valid || !isOff(edge + dir * (gap + 1))) continue;
          let spanStart = dir === -1 ? edge - gap - 1 : br.startJd;
          let spanEnd = dir === 1 ? edge + gap + 1 : br.endJd;
          while (spanStart > from - 7 && isOff(spanStart - 1)) spanStart--;
          while (spanEnd < to + 7 && isOff(spanEnd + 1)) spanEnd++;
          const totalDays = spanEnd - spanStart + 1;
          leaveJds.sort((a, b) => a - b);
          const key = leaveJds.join(",");
          if (totalDays >= 4 && !seen.has(key)) {
            seen.add(key);
            bridges.push({
              breakName: br.name,
              leaveJds,
              leaveCount: leaveJds.length,
              spanStart,
              spanEnd,
              totalDays,
              ratio: Math.round((totalDays / leaveJds.length) * 10) / 10,
            });
          }
        }
      }
    }
    bridges.sort((a, b) => a.spanStart - b.spanStart || b.totalDays - a.totalDays);
    return { breaks, bridges, estimated: !TradingDays.isOfficialYear(y) };
  }

  return { solarTermsOfYear, holidayBreaks };
})();

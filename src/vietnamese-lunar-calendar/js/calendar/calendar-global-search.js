// Tìm kiếm tổng hợp xuyên ghi chú chung, ghi chú ngày, sự kiện lặp hằng năm, lễ & lịch sử + dải nhắc sớm 3–7–14 ngày (kèm tùy chọn Rằm/Mùng 1).
const CalSearch = (() => {
  const MAX_RESULTS = 60;
  const pad = n => String(n).padStart(2, "0");
  const dmy = jd => { const s = LunarCal.jdToDate(jd); return `${pad(s.d)}/${pad(s.m)}/${s.y}`; };
  const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().trim();

  // Build upcoming reminders sorted by daysLeft (0..days).
  function upcoming(o) {
    const today = o.today, days = Number.isFinite(o.days) ? Math.max(0, Math.min(30, o.days)) : 7;
    if (days === 0) return [];
    const out = [];
    for (const u of AnnualEvents.upcoming(o.annualEvents || [], today, days)) {
      const k = AnnualEvents.kindInfo(u.ev.kind);
      const tag = u.ev.calendar === "lunar" ? `${u.ev.d}/${u.ev.m} AL` : `${u.ev.d}/${u.ev.m} DL`;
      out.push({ kind: "annual", icon: k.icon, title: u.ev.title, sub: tag, jd: u.jd, daysLeft: u.daysLeft });
    }
    for (const n of o.dayNotes || []) {
      const left = n.jd - today;
      if (left >= 0 && left <= days) {
        out.push({ kind: "dayNote", icon: "📝", title: n.text.split("\n")[0].slice(0, 60), sub: dmy(n.jd), jd: n.jd, daysLeft: left });
      }
    }
    if (o.includeMoon) {
      for (let i = 0; i <= days; i++) {
        const jd = today + i, l = LunarCal.fromJd(jd);
        if (l.d === 1) out.push({ kind: "moon", icon: "🌑", title: T("Mùng 1 tháng {m}", { m: l.m + (l.leap ? T("n") : "") }), sub: dmy(jd), jd, daysLeft: i });
        else if (l.d === 15) out.push({ kind: "moon", icon: "🌕", title: T("Rằm tháng {m}", { m: l.m + (l.leap ? T("n") : "") }), sub: dmy(jd), jd, daysLeft: i });
      }
    }
    out.sort((a, b) => a.daysLeft - b.daysLeft || a.jd - b.jd);
    return out;
  }

  // Search across all sources; empty query lists personal items (dayNotes, annualEvents, notes) so it also manages notes.
  function search(o) {
    const q = norm(o.query), kind = o.kind || "all", year = o.year || LunarCal.jdToDate(o.today).y;
    const match = (...texts) => !q || texts.some(t => norm(t).includes(q) || norm(T(t)).includes(q));
    const items = [];
    const want = k => kind === "all" || kind === k;

    if (want("dayNotes")) {
      const sorted = [...(o.dayNotes || [])].sort((a, b) => Math.abs(a.jd - o.today) - Math.abs(b.jd - o.today) || b.jd - a.jd);
      for (const n of sorted) {
        if (!match(n.text, dmy(n.jd))) continue;
        const l = LunarCal.fromJd(n.jd);
        items.push({ kind: "dayNotes", icon: "📝", title: n.text.split("\n")[0].slice(0, 90), sub: `${dmy(n.jd)} · ${T("Âm {d}/{m}", { d: l.d, m: l.m + (l.leap ? T("n") : "") })}`, jd: n.jd });
      }
    }
    if (want("annual")) {
      for (const ev of o.annualEvents || []) {
        const k = AnnualEvents.kindInfo(ev.kind);
        if (!match(ev.title, ev.note || "")) continue;
        const hits = AnnualEvents.resolveInSolarYear(ev, year);
        const jd = hits.length ? hits[0].jd : null;
        const tag = ev.calendar === "lunar" ? T("{d}/{m} âm lịch", { d: ev.d, m: ev.m }) : T("{d}/{m} dương lịch", { d: ev.d, m: ev.m });
        items.push({ kind: "annual", icon: k.icon, title: ev.title, sub: tag + (ev.note ? " · " + ev.note : ""), jd });
      }
    }
    if (want("notes")) {
      for (const n of [...(o.notes || [])].sort((a, b) => b.at - a.at)) {
        if (!match(n.text)) continue;
        items.push({ kind: "notes", icon: "📌", title: n.text.split("\n")[0].slice(0, 90), sub: T("Ghi chú chung"), jd: null, noteId: n.id });
      }
    }
    if (want("holidays") && (q || kind === "holidays")) {
      const from = LunarCal.jdFromDate(1, 1, year), to = LunarCal.jdFromDate(31, 12, year);
      for (let jd = from; jd <= to; jd++) {
        const s = LunarCal.jdToDate(jd), l = LunarCal.fromJd(jd);
        for (const h of Holidays.of(s.d, s.m, l, year)) {
          if (!match(h.name, dmy(jd))) continue;
          const calLbl = h.lunar ? T("(âm)") : T("(dương)");
          items.push({ kind: "holidays", icon: h.off ? "🎉" : "🏷️", title: T(h.name), sub: dmy(jd) + " · " + calLbl, jd });
        }
      }
    }
    if (want("history") && (q || kind === "history")) {
      const pushHist = (list, vn) => {
        for (const e of list) {
          if (!match(e.text, `${e.d}/${e.m}/${e.y}`)) continue;
          const jd = LunarCal.jdFromDate(e.d, e.m, year);
          const yr = e.y < 0 ? T("{y} TCN", { y: -e.y }) : String(e.y);
          const srcLbl = T(vn ? "Việt Nam" : "Thế giới");
          items.push({ kind: "history", icon: "📜", title: T(e.text), sub: e.d + "/" + e.m + "/" + yr + " · " + srcLbl, jd: LunarCal.jdToDate(jd).m === e.m ? jd : null });
        }
      };
      pushHist(HistoryVietnam, true);
      pushHist(HistoryWorld, false);
    }
    return { items: items.slice(0, MAX_RESULTS), total: items.length };
  }

  return { norm, upcoming, search, MAX_RESULTS };
})();

// Sự kiện lặp hằng năm theo Âm / Dương lịch (ngày giỗ, sinh nhật người thân, kỷ niệm) và xuất lịch .ics (RFC 5545).
const AnnualEvents = (() => {
  const KINDS = [
    { id: "memorial", icon: "🕯️", label: "Ngày giỗ" },
    { id: "birthday", icon: "🎂", label: "Sinh nhật" },
    { id: "anniversary", icon: "💐", label: "Kỷ niệm" },
    { id: "other", icon: "📌", label: "Khác" },
  ];
  const MAX_TITLE = 80, MAX_NOTE = 200;
  const pad = n => String(n).padStart(2, "0");
  const kindInfo = id => KINDS.find(k => k.id === id) || KINDS[3];

  function sanitize(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const x of raw) {
      if (!x || typeof x.id !== "string" || typeof x.title !== "string") continue;
      const title = x.title.trim().slice(0, MAX_TITLE);
      const calendar = x.calendar === "solar" ? "solar" : "lunar";
      const d = Number(x.d), m = Number(x.m);
      if (!title || !Number.isInteger(d) || !Number.isInteger(m) || m < 1 || m > 12) continue;
      const maxD = calendar === "lunar" ? 30 : 31;
      if (d < 1 || d > maxD) continue;
      const kind = KINDS.some(k => k.id === x.kind) ? x.kind : "other";
      out.push({ id: x.id, title, kind, calendar, d, m, note: String(x.note || "").trim().slice(0, MAX_NOTE) });
    }
    return out;
  }

  // Resolve all Julian Days an annual event falls on within a given solar year.
  function resolveInSolarYear(ev, solarYear) {
    if (solarYear < LunarCal.MIN_YEAR || solarYear > LunarCal.MAX_YEAR) return [];
    if (ev.calendar === "solar") {
      let d = ev.d, adjusted = false;
      while (d > 28 && !LunarCal.validSolar(d, ev.m, solarYear)) { d--; adjusted = true; }
      if (!LunarCal.validSolar(d, ev.m, solarYear)) return [];
      return [{ jd: LunarCal.jdFromDate(d, ev.m, solarYear), adjusted, ev }];
    }
    const res = [];
    for (const ly of [solarYear - 1, solarYear, solarYear + 1]) {
      if (ly < LunarCal.MIN_YEAR || ly > LunarCal.MAX_YEAR) continue;
      let jd = LunarCal.toJd(ev.d, ev.m, ly, false), adjusted = false;
      if (jd === null && ev.d === 30) { jd = LunarCal.toJd(29, ev.m, ly, false); adjusted = true; }
      if (jd === null) continue;
      if (LunarCal.jdToDate(jd).y === solarYear) res.push({ jd, adjusted, ev });
    }
    return res;
  }

  // Fast map jd → Array<{ jd, adjusted, ev }> for one solar year.
  function mapForYear(list, solarYear) {
    const map = new Map();
    for (const ev of list) {
      for (const hit of resolveInSolarYear(ev, solarYear)) {
        if (!map.has(hit.jd)) map.set(hit.jd, []);
        map.get(hit.jd).push(hit);
      }
    }
    return map;
  }

  function onJd(list, jd) {
    const y = LunarCal.jdToDate(jd).y;
    return mapForYear(list, y).get(jd) || [];
  }

  function upcoming(list, fromJd, withinDays = 60) {
    const y0 = LunarCal.jdToDate(fromJd).y, y1 = LunarCal.jdToDate(fromJd + withinDays).y;
    const out = [];
    for (let y = y0; y <= y1; y++) {
      for (const ev of list) {
        for (const hit of resolveInSolarYear(ev, y)) {
          const left = hit.jd - fromJd;
          if (left >= 0 && left <= withinDays) out.push({ ...hit, daysLeft: left });
        }
      }
    }
    out.sort((a, b) => a.daysLeft - b.daysLeft || a.ev.title.localeCompare(b.ev.title));
    return out;
  }

  // RFC 5545 escaping + 75-char line folding.
  const icsEsc = s => String(s || "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
  const foldLine = line => line.length <= 75 ? line : line.replace(/(.{74})(?=.)/g, "$1\r\n ");
  const ymd = jd => { const s = LunarCal.jdToDate(jd); return `${s.y}${pad(s.m)}${pad(s.d)}`; };

  function toIcs(list, startYear, years = 3, opts = {}) {
    const includeHolidays = !!opts.includeHolidays;
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//web_tool//Vietnamese Lunar Calendar//VI",
      "CALSCALE:GREGORIAN",
      "X-WR-CALNAME:Lich Van Nien",
    ];
    const addEvent = (uid, jd, summary, desc) => {
      lines.push("BEGIN:VEVENT", `UID:${uid}@web-tool-lunar`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${ymd(jd)}`,
        `DTEND;VALUE=DATE:${ymd(jd + 1)}`, foldLine(`SUMMARY:${icsEsc(summary)}`));
      if (desc) lines.push(foldLine(`DESCRIPTION:${icsEsc(desc)}`));
      lines.push("END:VEVENT");
    };
    const count = Math.max(1, Math.min(10, Number(years) || 3));
    for (let y = startYear; y < startYear + count; y++) {
      for (const ev of list) {
        for (const hit of resolveInSolarYear(ev, y)) {
          const calTag = ev.calendar === "lunar" ? `${ev.d}/${ev.m} AL` : `${ev.d}/${ev.m} DL`;
          const desc = [calTag, hit.adjusted ? "Dieu chinh thang thieu" : "", ev.note].filter(Boolean).join(" - ");
          addEvent(`${ev.id}-${hit.jd}`, hit.jd, `${kindInfo(ev.kind).icon} ${ev.title}`, desc);
        }
      }
      if (includeHolidays) {
        const from = LunarCal.jdFromDate(1, 1, y), to = LunarCal.jdFromDate(31, 12, y);
        for (let jd = from; jd <= to; jd++) {
          const s = LunarCal.jdToDate(jd), l = LunarCal.fromJd(jd);
          for (const h of Holidays.of(s.d, s.m, l, y)) {
            if (!h.lunar) continue;
            addEvent(`hol-${jd}-${l.m}-${l.d}`, jd, h.name, `${l.d}/${l.m} AL`);
          }
        }
      }
    }
    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }

  return { KINDS, kindInfo, sanitize, resolveInSolarYear, mapForYear, onJd, upcoming, toIcs };
})();

// Xuất lịch .ics (RFC 5545) có gập dòng theo byte UTF-8 (≤ 75 octets), VALARM nhắc trước, Rằm/Mùng 1, 24 tiết khí, ghi chú ngày & lịch giao dịch.
const IcsExport = (() => {
  const pad = n => String(n).padStart(2, "0");
  const enc = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
  const byteLen = ch => enc ? enc.encode(ch).length : (ch.codePointAt(0) < 0x80 ? 1 : ch.codePointAt(0) < 0x800 ? 2 : ch.codePointAt(0) < 0x10000 ? 3 : 4);
  const icsEsc = s => String(s || "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
  const ymd = jd => { const s = LunarCal.jdToDate(jd); return `${s.y}${pad(s.m)}${pad(s.d)}`; };

  // Fold strictly on UTF-8 byte boundaries (max 75 octets first line, 74 after leading space).
  function foldUtf8(line) {
    let bytes = 0, out = "", cur = "", limit = 75;
    for (const ch of line) {
      const b = byteLen(ch);
      if (bytes + b > limit) {
        out += (out ? "\r\n " : "") + cur;
        cur = ch; bytes = b; limit = 74;
      } else {
        cur += ch; bytes += b;
      }
    }
    return out ? out + "\r\n " + cur : cur;
  }

  function build(list, startYear, years = 3, opts = {}) {
    const alarmDays = [0, 1, 3, 7].includes(Number(opts.alarmDays)) ? Number(opts.alarmDays) : 0;
    const includeHolidays = !!opts.includeHolidays;
    const includeMoon = !!opts.includeMoon;
    const includeTerms = !!opts.includeTerms;
    const includeTrading = !!opts.includeTrading;
    const dayNotes = Array.isArray(opts.dayNotes) ? opts.dayNotes : [];
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//web_tool//Vietnamese Lunar Calendar//VI",
      "CALSCALE:GREGORIAN",
      foldUtf8("X-WR-CALNAME:" + T("Lịch vạn niên")),
    ];
    const pushEvent = (uid, jd, summary, desc) => {
      lines.push("BEGIN:VEVENT", foldUtf8(`UID:${uid}@web-tool-lunar`), `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${ymd(jd)}`, `DTEND;VALUE=DATE:${ymd(jd + 1)}`,
        foldUtf8(`SUMMARY:${icsEsc(summary)}`));
      if (desc) lines.push(foldUtf8(`DESCRIPTION:${icsEsc(desc)}`));
      if (alarmDays > 0) {
        lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `TRIGGER:-P${alarmDays}D`,
          foldUtf8(`DESCRIPTION:${icsEsc(T("Nhắc trước {n} ngày", { n: alarmDays }))}`), "END:VALARM");
      }
      lines.push("END:VEVENT");
    };
    const count = Math.max(1, Math.min(10, Number(years) || 3));
    const endYear = startYear + count - 1;
    const minJd = LunarCal.jdFromDate(1, 1, startYear), maxJd = LunarCal.jdFromDate(31, 12, endYear);

    for (let y = startYear; y <= endYear; y++) {
      for (const ev of list || []) {
        for (const hit of AnnualEvents.resolveInSolarYear(ev, y)) {
          const calTag = ev.calendar === "lunar" ? `${ev.d}/${ev.m} AL` : `${ev.d}/${ev.m} DL`;
          const desc = [calTag, hit.adjusted ? T("điều chỉnh tháng thiếu") : "", ev.note].filter(Boolean).join(" - ");
          pushEvent(`${ev.id}-${hit.jd}`, hit.jd, `${AnnualEvents.kindInfo(ev.kind).icon} ${ev.title}`, desc);
        }
      }
      if (includeHolidays || includeMoon || includeTerms || includeTrading) {
        const from = LunarCal.jdFromDate(1, 1, y), to = LunarCal.jdFromDate(31, 12, y);
        for (let jd = from; jd <= to; jd++) {
          const s = LunarCal.jdToDate(jd), l = LunarCal.fromJd(jd);
          if (includeHolidays) {
            for (const h of Holidays.of(s.d, s.m, l, y)) {
              if (h.lunar) pushEvent(`hol-${jd}-${l.m}-${l.d}`, jd, h.name, `${l.d}/${l.m} AL`);
            }
          }
          if (includeMoon && (l.d === 1 || l.d === 15)) {
            const mLbl = l.m + (l.leap ? T("n") : "");
            const lbl = l.d === 1 ? "🌑 " + T("Mùng 1 tháng {m}", { m: mLbl }) : "🌕 " + T("Rằm tháng {m}", { m: mLbl });
            pushEvent(`moon-${jd}`, jd, lbl, `${l.d}/${l.m}${l.leap ? "n" : ""}/${l.y} AL`);
          }
          if (includeTerms && typeof CanChi !== "undefined") {
            const t = CanChi.solarTerm(jd);
            if (t.next) {
              const total = Math.round((t.end + 0.5) * 1440), mins = ((total % 1440) + 1440) % 1440;
              const hm = `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
              pushEvent(`term-${jd}-${t.next.idx}`, jd, "🌿 " + T(t.next.name), T("Tiết khí") + " ≈" + hm);
            }
          }
          if (includeTrading && typeof TradingDays !== "undefined") {
            const tr = TradingDays.isTradingDay(jd);
            if (tr && !tr.ok && tr.reason !== "weekend") {
              pushEvent(`trd-off-${jd}`, jd, "📈 " + T("Nghỉ sàn: {name}", { name: T(tr.label) }), tr.estimated ? T("Dự kiến") + "*" : "HOSE/HNX");
            }
            const exp = TradingDays.isFuturesExpiry(jd);
            if (exp) pushEvent(`trd-exp-${jd}`, jd, "⏱ " + T("Đáo hạn {c}", { c: exp.contract }), exp.shifted ? T("(lùi do trùng ngày nghỉ)") : "HOSE/HNX");
          }
        }
      }
    }
    for (const n of dayNotes) {
      if (Number.isInteger(n.jd) && n.jd >= minJd && n.jd <= maxJd && n.text) {
        pushEvent(`dn-${n.id}`, n.jd, `📝 ${n.text.split("\n")[0].slice(0, 60)}`, n.text);
      }
    }
    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }

  return { foldUtf8, build };
})();

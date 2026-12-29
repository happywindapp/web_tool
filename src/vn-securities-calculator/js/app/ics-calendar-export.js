// RFC 5545 (.ics) all-day calendar event builder and UTF-8 byte-safe 75-byte line folding.
const SecIcs = (() => {
  const ENC = new TextEncoder();
  const CRLF = "\r\n";

  const pad = (n, w = 2) => String(n).padStart(w, "0");

  function fmtDate(jd) {
    const p = DayCount.toParts(jd);
    return `${pad(p.y, 4)}${pad(p.m)}${pad(p.d)}`;
  }

  function fmtStamp(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    return `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
  }

  // Sanitizes through SecTable.guard before RFC 5545 TEXT escaping (\ ; , newline).
  function escapeText(raw) {
    const guarded = typeof SecTable !== "undefined" ? SecTable.guard(raw) : String(raw ?? "");
    return guarded
      .replace(/\\/g, "\\\\")
      .replace(/\r\n|\r|\n/g, "\\n")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,");
  }

  // Folds a single content line at 75 UTF-8 octets without splitting multi-byte characters.
  function foldLine(line) {
    const s = String(line ?? "");
    if (ENC.encode(s).length <= 75) return s;
    const out = [];
    let cur = "", bytes = 0;
    for (const ch of s) {
      const len = ENC.encode(ch).length;
      if (bytes + len > 75) {
        out.push(cur);
        cur = " " + ch;
        bytes = 1 + len;
      } else {
        cur += ch;
        bytes += len;
      }
    }
    if (cur) out.push(cur);
    return out.join(CRLF);
  }

  function safeUid(raw) {
    const base = String(raw || "event").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
    return `${base || "event"}@vn-securities-calculator.local`;
  }

  function buildIcs(events, opts = {}) {
    const stamp = opts.dtstamp ? String(opts.dtstamp) : fmtStamp();
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//web_tool//VN Securities Calculator//VI",
      "CALSCALE:GREGORIAN",
    ];
    for (const ev of events || []) {
      const jd = DayCount.toJd(ev.jd ?? ev.date);
      if (!Number.isInteger(jd)) continue;
      lines.push("BEGIN:VEVENT");
      lines.push(`UID:${safeUid(ev.uid)}`);
      lines.push(`DTSTAMP:${stamp}`);
      lines.push(`DTSTART;VALUE=DATE:${fmtDate(jd)}`);
      lines.push(`DTEND;VALUE=DATE:${fmtDate(jd + 1)}`);
      lines.push(`SUMMARY:${escapeText(ev.summary)}`);
      if (ev.description) lines.push(`DESCRIPTION:${escapeText(ev.description)}`);
      lines.push("END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.map(foldLine).join(CRLF) + CRLF;
  }

  // Builds stable events from bond-cashflow rows (record date, coupon pay date, maturity date).
  function bondCashflowEvents(rows, opts = {}) {
    const out = [];
    if (!Array.isArray(rows) || !rows.length) return out;
    const matTag = fmtDate(opts.maturity ? DayCount.toJd(opts.maturity) : rows[rows.length - 1].payDate);
    const tag = [opts.uidName, matTag, opts.tag].filter(Boolean).join("-"), s = opts.name ? " " + opts.name : "";
    for (const r of rows) {
      // Unadjusted date: two coupons can roll to the same payment day after a long holiday.
      const id = `${tag}-${fmtDate(r.unadjustedEnd ?? r.payDate)}`;
      if (Number.isInteger(r.recordDate)) {
        out.push({
          uid: `bond-rec-${id}`,
          jd: r.recordDate,
          summary: T("Ngày ĐKCC trái phiếu{s} — kỳ {k}", { k: r.k, s }),
          description: T("Ngày đăng ký cuối cùng hưởng lãi kỳ {k} (ngày trả: {d}).", { k: r.k, d: DayCount.toVn(r.payDate) }),
        });
      }
      if (Number.isInteger(r.payDate)) {
        const isMat = r.principal > 0;
        out.push({
          uid: `bond-pay-${id}`,
          jd: r.payDate,
          summary: isMat ? T("Đáo hạn & trả lãi trái phiếu{s} — kỳ {k}", { k: r.k, s }) : T("Trả lãi trái phiếu{s} — kỳ {k}", { k: r.k, s }),
          description: T("Coupon: {c} · Gốc: {p} · Tổng dòng tiền: {t}", {
            c: Num.fmt(r.coupon, opts.dec ?? 2),
            p: Num.fmt(r.principal, opts.dec ?? 2),
            t: Num.fmt(r.cf, opts.dec ?? 2),
          }),
        });
      }
    }
    return out;
  }

  // Builds stable events from SecUtil.yearExpirySchedule(year).
  function futuresExpiryEvents(year, rows) {
    const out = [];
    for (let i = 0; i < (rows || []).length; i++) {
      const r = rows[i];
      const mm = String(i + 1).padStart(2, "0");
      const add = (code, dateStr, title, desc) => {
        if (!dateStr || dateStr === "—") return;
        const jd = DayCount.toJd(dateStr);
        if (!Number.isInteger(jd)) return;
        out.push({
          uid: `fut-${code}-${year}${mm}-${fmtDate(jd)}`,
          jd,
          summary: title,
          description: desc,
        });
      };
      add("idx", r.idxDate, T("Đáo hạn HĐTL VN30F / VN100F ({m})", { m: r.month }), T("Ngày giao dịch cuối cùng HĐTL chỉ số VN30F / VN100F."));
      add("vgb5", r.vgb5Date, T("Đáo hạn HĐTL VGB 5Y ({m})", { m: r.month }), T("Ngày giao dịch cuối cùng HĐTL TPCP 5 năm."));
      add("vgb10", r.vgb10Date, T("Đáo hạn HĐTL VGB 10Y ({m})", { m: r.month }), T("Ngày giao dịch cuối cùng HĐTL TPCP 10 năm."));
    }
    return out;
  }

  function download(filename, events, opts = {}) {
    if (!events || !events.length) return false;
    Dom.download(buildIcs(events, opts), filename, "text/calendar;charset=utf-8");
    if (typeof SecApp !== "undefined") SecApp.say("good", "✔ Đã tải tệp lịch .ics: {name}", { name: filename });
    return true;
  }

  return { fmtDate, fmtStamp, escapeText, foldLine, buildIcs, bondCashflowEvents, futuresExpiryEvents, download };
})();

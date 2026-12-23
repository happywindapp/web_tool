// FIX UTCTimestamp "YYYYMMDD-HH:MM:SS(.fff)" shown in UTC, Vietnam time (UTC+7) or the browser's zone; fraction digits kept as sent.
const FixTime = (() => {
  const RE = /^(\d{4})(\d{2})(\d{2})-(\d{2}):(\d{2}):(\d{2})(\.\d+)?$/;
  const pad = n => String(n).padStart(2, "0");
  const ZONE = { utc: "UTC", vn: "UTC+7" };

  // → { date: "YYYY-MM-DD", time: "HH:MM:SS.fff", zone } or null when the value is not a timestamp.
  function convert(value, tz) {
    const m = RE.exec(value || "");
    if (!m) return null;
    const [, y, mo, d, h, mi, s, frac = ""] = m;
    let t = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s));
    if (isNaN(t)) return null;
    if (tz === "vn") t = new Date(t.getTime() + 7 * 3600e3);
    const local = tz === "local";
    const part = k => local ? t[`get${k}`]() : t[`getUTC${k}`]();
    const off = -t.getTimezoneOffset();
    const zone = ZONE[tz] || `UTC${off >= 0 ? "+" : "-"}${pad(Math.floor(Math.abs(off) / 60))}${Math.abs(off) % 60 ? ":" + pad(Math.abs(off) % 60) : ""}`;
    return {
      date: `${part("FullYear")}-${pad(part("Month") + 1)}-${pad(part("Date"))}`,
      time: `${pad(part("Hours"))}:${pad(part("Minutes"))}:${pad(part("Seconds"))}${frac}`,
      zone,
    };
  }

  const short = (value, tz) => { const c = convert(value, tz); return c ? c.time : value; };
  const full = (value, tz) => { const c = convert(value, tz); return c ? `${c.date} ${c.time} (${c.zone})` : ""; };

  // "YYYY-MM-DD HH:MM:SS.fff" in the chosen zone, for date-aware time-window filters.
  const stamp = (value, tz) => { const c = convert(value, tz); return c ? `${c.date} ${c.time}` : ""; };

  // Epoch milliseconds (UTC) for latency calculation and chronological sorting; null if invalid.
  function ms(value) {
    const m = RE.exec(value || "");
    if (!m) return null;
    const [, y, mo, d, h, mi, s, frac = ""] = m;
    const base = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
    if (isNaN(base)) return null;
    const sub = frac ? Math.round(Number("0" + frac) * 1000) : 0;
    return base + sub;
  }

  // Formats a millisecond delta cleanly: "+42 ms", "+1.25 s", "+2m 05s".
  function delta(d) {
    if (d === null || d === undefined || !isFinite(d)) return "";
    const sign = d < 0 ? "-" : "+";
    const abs = Math.abs(d);
    if (abs < 1000) return `${sign}${Math.round(abs)} ms`;
    if (abs < 60000) return `${sign}${(abs / 1000).toFixed(abs < 10000 ? 2 : 1)} s`;
    const mins = Math.floor(abs / 60000), secs = Math.floor((abs % 60000) / 1000);
    return `${sign}${mins}m ${pad(secs)}s`;
  }

  // Current UTC time in FIX UTCTimestamp format "YYYYMMDD-HH:MM:SS.fff".
  function now(date = new Date()) {
    return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}-` +
      `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${String(date.getUTCMilliseconds()).padStart(3, "0")}`;
  }

  return { convert, short, full, stamp, ms, delta, now };
})();

// Ngày giao dịch chứng khoán Việt Nam (HOSE/HNX): bảng nghỉ sàn chính thức 2025–2027, suy dự kiến theo Holidays cho năm khác, T+n, đếm phiên, adjust.
const TradingDays = (() => {
  const CLOSED_ROWS = {
    2025: [
      ["2025-01-01", "Tết Dương lịch"],
      ["2025-01-27", "Tết Nguyên Đán"], ["2025-01-28", "Tết Nguyên Đán"], ["2025-01-29", "Tết Nguyên Đán"], ["2025-01-30", "Tết Nguyên Đán"], ["2025-01-31", "Tết Nguyên Đán"],
      ["2025-04-07", "Giỗ Tổ Hùng Vương"],
      ["2025-04-30", "Giải phóng miền Nam"], ["2025-05-01", "Quốc tế Lao động"], ["2025-05-02", "Quốc tế Lao động", "swap"],
      ["2025-09-01", "Quốc khánh"], ["2025-09-02", "Quốc khánh"],
    ],
    2026: [
      ["2026-01-01", "Tết Dương lịch"], ["2026-01-02", "Tết Dương lịch", "swap"],
      ["2026-02-16", "Tết Nguyên Đán"], ["2026-02-17", "Tết Nguyên Đán"], ["2026-02-18", "Tết Nguyên Đán"], ["2026-02-19", "Tết Nguyên Đán"], ["2026-02-20", "Tết Nguyên Đán"],
      ["2026-04-27", "Giỗ Tổ Hùng Vương", "comp"],
      ["2026-04-30", "Giải phóng miền Nam"], ["2026-05-01", "Quốc tế Lao động"],
      ["2026-08-31", "Quốc khánh", "swap"], ["2026-09-01", "Quốc khánh"], ["2026-09-02", "Quốc khánh"],
      ["2026-11-24", "Ngày Văn hóa Việt Nam"],
    ],
    2027: [
      ["2027-01-01", "Tết Dương lịch"],
      ["2027-02-04", "Tết Nguyên Đán"], ["2027-02-05", "Tết Nguyên Đán"], ["2027-02-08", "Tết Nguyên Đán"], ["2027-02-09", "Tết Nguyên Đán"], ["2027-02-10", "Tết Nguyên Đán"],
      ["2027-04-16", "Giỗ Tổ Hùng Vương"],
      ["2027-04-30", "Giải phóng miền Nam"], ["2027-05-03", "Quốc tế Lao động", "comp"],
      ["2027-07-27", "Thương binh Liệt sĩ"],
      ["2027-09-02", "Quốc khánh"], ["2027-09-03", "Quốc khánh"],
      ["2027-11-24", "Ngày Văn hóa Việt Nam"],
    ],
  };

  const TET_NAMES = new Set(["Giao thừa", "Tết Nguyên Đán", "Mùng 2 Tết", "Mùng 3 Tết"]);
  const MIN_JD = LunarCal.jdFromDate(1, 1, LunarCal.MIN_YEAR);
  const MAX_JD = LunarCal.jdFromDate(31, 12, LunarCal.MAX_YEAR);
  const pad = n => String(n).padStart(2, "0");
  const isWeekend = jd => { const wd = LunarCal.weekday(jd); return wd === 0 || wd === 6; };

  function fromIso(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || "").trim());
    if (!m) return NaN;
    const y = +m[1], mo = +m[2], d = +m[3];
    if (y < LunarCal.MIN_YEAR || y > LunarCal.MAX_YEAR || !LunarCal.validSolar(d, mo, y)) return NaN;
    return LunarCal.jdFromDate(d, mo, y);
  }

  function toIso(jd) {
    const s = LunarCal.jdToDate(jd);
    return `${s.y}-${pad(s.m)}-${pad(s.d)}`;
  }

  const toJd = x => (Number.isInteger(x) ? x : typeof x === "string" ? fromIso(x) : NaN);

  const CLOSED = {};
  const CLOSED_MAP = {};
  for (const [ys, rows] of Object.entries(CLOSED_ROWS)) {
    const y = +ys, map = new Map();
    CLOSED[y] = Object.freeze(rows.map(r => r[0]));
    for (const [iso, label, kind] of rows) map.set(fromIso(iso), { label, comp: kind === "comp", swap: kind === "swap" });
    CLOSED_MAP[y] = map;
  }
  Object.freeze(CLOSED);
  const OFFICIAL_YEARS = Object.freeze(Object.keys(CLOSED).map(Number).sort((a, b) => a - b));
  const LAST_OFFICIAL_YEAR = OFFICIAL_YEARS[OFFICIAL_YEARS.length - 1];

  const estCache = new Map();
  // Estimate exchange closures outside OFFICIAL_YEARS from statutory holidays + weekday compensation.
  function estimatedYear(y) {
    if (estCache.has(y)) return estCache.get(y);
    const map = new Map();
    const tet1 = LunarCal.toJd(1, 1, y, false);
    if (tet1 !== null) {
      let d = tet1 - 1, left = 5;
      while (left > 0 && d <= MAX_JD) {
        if (!isWeekend(d)) { map.set(d, { label: "Tết Nguyên Đán", comp: false, swap: false }); left--; }
        d++;
      }
    }
    const base = [];
    const from = LunarCal.jdFromDate(1, 1, y), to = LunarCal.jdFromDate(31, 12, y);
    for (let jd = from; jd <= to; jd++) {
      const s = LunarCal.jdToDate(jd), l = LunarCal.fromJd(jd);
      for (const h of Holidays.of(s.d, s.m, l, y)) {
        if (!h.off || TET_NAMES.has(h.name)) continue;
        base.push([jd, h.name]);
        if (h.name === "Quốc khánh" && y >= 2021) base.push([jd + 1, h.name]);
      }
    }
    // Keep holidays that already land on Mon–Fri first so weekend rollovers shift past them cleanly.
    const deferred = [];
    for (const item of base) {
      const [jd, label] = item;
      if (!isWeekend(jd) && !map.has(jd)) map.set(jd, { label, comp: false, swap: false });
      else deferred.push(item);
    }
    for (const [jd, label] of deferred) {
      let d = jd;
      while ((isWeekend(d) || map.has(d)) && d <= MAX_JD) d++;
      if (d <= MAX_JD) map.set(d, { label, comp: d !== jd, swap: false });
    }
    estCache.set(y, map);
    return map;
  }

  function isOfficialYear(y) {
    return Object.prototype.hasOwnProperty.call(CLOSED_MAP, y);
  }

  // → { ok, reason: null | 'weekend' | 'exchange' | 'holiday-estimated', label, comp, swap, estimated }
  function isTradingDay(input) {
    const jd = toJd(input);
    if (!Number.isInteger(jd) || jd < MIN_JD || jd > MAX_JD) return null;
    const wd = LunarCal.weekday(jd);
    if (wd === 0 || wd === 6) return { ok: false, reason: "weekend", label: wd === 0 ? "Chủ Nhật" : "Thứ Bảy", comp: false, swap: false, estimated: false };
    const y = LunarCal.jdToDate(jd).y;
    if (isOfficialYear(y)) {
      const h = CLOSED_MAP[y].get(jd);
      return h
        ? { ok: false, reason: "exchange", label: h.label, comp: h.comp, swap: h.swap, estimated: false }
        : { ok: true, reason: null, label: null, comp: false, swap: false, estimated: false };
    }
    const h = estimatedYear(y).get(jd);
    return h
      ? { ok: false, reason: "holiday-estimated", label: h.label, comp: h.comp, swap: false, estimated: true }
      : { ok: true, reason: null, label: null, comp: false, swap: false, estimated: true };
  }

  // Step n trading days forward (n > 0) or backward (n < 0); n = 0 returns jd unchanged.
  function addTradingDays(input, n) {
    const jd = toJd(input);
    if (!Number.isInteger(jd) || jd < MIN_JD || jd > MAX_JD || !Number.isFinite(n)) return null;
    let rem = Math.trunc(n), cur = jd;
    if (rem === 0) return cur;
    const step = rem > 0 ? 1 : -1;
    rem = Math.abs(rem);
    while (rem > 0) {
      cur += step;
      if (cur < MIN_JD || cur > MAX_JD) return null;
      if (isTradingDay(cur).ok) rem--;
    }
    return cur;
  }

  // Signed count of trading days stepped across moving from jdFrom to jdTo: (a, b] when a < b, -[b, a) when a > b.
  function countTradingDays(fromInput, toInput) {
    const a = toJd(fromInput), b = toJd(toInput);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < MIN_JD || a > MAX_JD || b < MIN_JD || b > MAX_JD) return null;
    if (a === b) return 0;
    let count = 0;
    if (a < b) {
      for (let d = a + 1; d <= b; d++) if (isTradingDay(d).ok) count++;
      return count;
    }
    for (let d = b; d < a; d++) if (isTradingDay(d).ok) count++;
    return -count;
  }

  // Adjust a non-trading day per ISDA / VSDC convention: 'following' | 'modified-following' | 'preceding' | 'unadjusted'.
  function adjust(input, rule = "following") {
    const jd = toJd(input);
    if (!Number.isInteger(jd) || jd < MIN_JD || jd > MAX_JD) return null;
    if (rule === "unadjusted" || rule === "none" || isTradingDay(jd).ok) return jd;
    if (rule === "preceding") return addTradingDays(jd, -1);
    const next = addTradingDays(jd, 1);
    if (rule === "modified-following") {
      if (next === null) return addTradingDays(jd, -1);
      if (LunarCal.jdToDate(next).m !== LunarCal.jdToDate(jd).m) return addTradingDays(jd, -1);
    }
    return next;
  }

  // VN30F / VN100F expiry (HNX): 3rd Thursday of the month, shifted to preceding trading day if market is closed.
  const expiryCache = new Map();
  function futuresExpiry(y, m) {
    if (!Number.isInteger(y) || !Number.isInteger(m) || y < LunarCal.MIN_YEAR || y > LunarCal.MAX_YEAR || m < 1 || m > 12) return null;
    const k = y * 100 + m;
    if (expiryCache.has(k)) return expiryCache.get(k);
    const first = LunarCal.jdFromDate(1, m, y);
    const wd1 = LunarCal.weekday(first); // 0=Sun..4=Thu..6=Sat
    const firstThu = first + ((4 - wd1 + 7) % 7);
    const thirdThu = firstThu + 14;
    const jd = adjust(thirdThu, "preceding");
    const res = jd !== null ? { jd, year: y, month: m, contract: "VN30F" + String(y).slice(-2) + pad(m), shifted: jd !== thirdThu } : null;
    expiryCache.set(k, res);
    return res;
  }

  function isFuturesExpiry(input) {
    const jd = toJd(input);
    if (!Number.isInteger(jd) || jd < MIN_JD || jd > MAX_JD) return null;
    const s = LunarCal.jdToDate(jd);
    const exp = futuresExpiry(s.y, s.m);
    return exp && exp.jd === jd ? exp : null;
  }

  function nextFuturesExpiry(input) {
    const jd = toJd(input);
    if (!Number.isInteger(jd) || jd < MIN_JD || jd > MAX_JD) return null;
    const s = LunarCal.jdToDate(jd);
    const cur = futuresExpiry(s.y, s.m);
    if (cur && cur.jd >= jd) return cur;
    const nm = s.m === 12 ? 1 : s.m + 1, ny = s.m === 12 ? s.y + 1 : s.y;
    return futuresExpiry(ny, nm);
  }

  return { CLOSED, OFFICIAL_YEARS, LAST_OFFICIAL_YEAR, isOfficialYear, isTradingDay, addTradingDays, countTradingDays, adjust, fromIso, toIso, futuresExpiry, isFuturesExpiry, nextFuturesExpiry };
})();

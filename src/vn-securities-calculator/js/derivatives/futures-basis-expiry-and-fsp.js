// Pure JS derivatives engine (part 2): futures expiry dates via TradingDays, 12-month schedule, cost-of-carry basis & theoretical price, and index FSP.
const DerivBasis = (() => {
  const { specOf, toJd, toVn, toIso, makeStepBuf, parseNumberSeries } = DerivFutures;

  function parseYearMonth(raw) {
    const s = String(raw ?? "").trim();
    let m = /^(\d{4})[-/](\d{1,2})$/.exec(s);
    if (m) return validateYM(+m[1], +m[2]);
    m = /^(\d{1,2})[-/](\d{4})$/.exec(s);
    if (m) return validateYM(+m[2], +m[1]);
    return null;
  }

  function validateYM(y, mo) {
    if (y < LunarCal.MIN_YEAR || y > LunarCal.MAX_YEAR || mo < 1 || mo > 12) return null;
    return { y, m: mo };
  }

  // Raw unadjusted expiry date: 3rd Thursday for VN30F/VN100F; 15th for VGB5; 25th for VGB10.
  function rawExpiryJd(contract, year, month) {
    const sp = specOf(contract);
    if (sp.expiryRule === "day-15") return LunarCal.jdFromDate(15, month, year);
    if (sp.expiryRule === "day-25") return LunarCal.jdFromDate(25, month, year);
    const first = LunarCal.jdFromDate(1, month, year);
    const wd = LunarCal.weekday(first);
    const firstThuOffset = (4 - wd + 7) % 7;
    return first + firstThuOffset + 14;
  }

  function contractExpiry(contract, year, month) {
    const sp = specOf(contract);
    const rawJd = rawExpiryJd(sp.code, year, month);
    const td = TradingDays.isTradingDay(rawJd);
    const expiryJd = td && td.ok ? rawJd : TradingDays.adjust(rawJd, "preceding");
    const finalSettleJd = TradingDays.addTradingDays(expiryJd, 1);
    const shifted = expiryJd !== rawJd;
    const shiftReason = shifted && td ? (td.label || "Ngày nghỉ") : null;
    const estimated = Boolean(td && td.estimated);
    return { contract: sp.code, year, month, rawJd, expiryJd, finalSettleJd, shifted, shiftReason, estimated };
  }

  function yearlyExpirySchedule(contract, year) {
    const sp = specOf(contract);
    const months = sp.kind === "bond" ? [3, 6, 9, 12] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    return months.map(mo => contractExpiry(sp.code, year, mo));
  }

  // VSDC FSP for VN30F/VN100F: drop 3 highest & 3 lowest from 15-min continuous quotes, average remaining with optional ATC quote.
  function calcIndexFsp(continuousRaw, atcPrice) {
    const parsed = parseNumberSeries(continuousRaw);
    if (parsed.error) return { error: parsed.error, badField: "fspContinuous" };
    const vals = parsed.values;
    if (vals.length < 7) return { error: T("Cần ít nhất 7 mức chỉ số phiên liên tục để loại 3 giá trị cao nhất và 3 giá trị thấp nhất."), badField: "fspContinuous" };
    if (vals.some(x => x <= 0)) return { error: T("Mọi mức chỉ số tính FSP phải lớn hơn 0."), badField: "fspContinuous" };
    const hasAtc = atcPrice !== "" && atcPrice != null;
    if (hasAtc && (!Number.isFinite(atcPrice) || atcPrice <= 0)) return { error: T("Giá chỉ số ATC phải lớn hơn 0."), badField: "fspAtc" };

    const sorted = vals.slice().sort((a, b) => a - b);
    const droppedLow = sorted.slice(0, 3);
    const droppedHigh = sorted.slice(-3);
    const kept = sorted.slice(3, -3);
    const pool = hasAtc ? [...kept, atcPrice] : kept;
    const fsp = pool.reduce((a, x) => a + x, 0) / pool.length;
    return {
      value: { fsp, totalInput: vals.length, droppedLow, droppedHigh, kept, atc: hasAtc ? atcPrice : null, poolCount: pool.length },
      notes: parsed.notes, error: null,
    };
  }

  function basisAndFairValue(p) {
    const sp = specOf(p.contract);
    const spot = p.spot, marketFutures = p.marketFutures, rate = p.rate, divYield = p.divYield ?? 0;
    const timeMode = p.timeMode === "days" ? "days" : "dates";
    if (!Number.isFinite(spot) || spot <= 0) return { error: T("Giá tài sản cơ sở / chỉ số giao ngay (S) phải lớn hơn 0."), badField: "spot" };
    if (!Number.isFinite(marketFutures) || marketFutures <= 0) return { error: T("Giá HĐTL thị trường (F) phải lớn hơn 0."), badField: "marketFutures" };
    if (!Number.isFinite(rate) || rate < -0.5 || rate > 1) return { error: T("Lãi suất phi rủi ro / tài trợ (r) không hợp lệ."), badField: "rate" };
    if (sp.kind === "index" && (!Number.isFinite(divYield) || divYield < 0 || divYield > 1)) {
      return { error: T("Lợi suất cổ tức dự kiến (q) phải từ 0% đến 100%."), badField: "divYield" };
    }

    const S = makeStepBuf(), warnings = [];
    let days = p.days, tradingDaysLeft = null, expiryInfo = null, valJd = null, schedule = null;

    if (timeMode === "dates") {
      valJd = toJd(p.valuationDate);
      if (!Number.isInteger(valJd)) return { error: T("Ngày định giá không hợp lệ (dd/mm/yyyy)."), badField: "valuationDate" };
      const ym = parseYearMonth(p.expiryMonth);
      if (!ym) return { error: T("Tháng đáo hạn phải có dạng MM/YYYY hoặc YYYY-MM (vd 02/2026)."), badField: "expiryMonth" };
      expiryInfo = contractExpiry(sp.code, ym.y, ym.m);
      days = expiryInfo.expiryJd - valJd;
      if (days < 0) return { error: T("Ngày định giá đã vượt quá ngày đáo hạn của kỳ hạn này."), badField: "valuationDate" };
      tradingDaysLeft = TradingDays.countTradingDays(valJd, expiryInfo.expiryJd);
      schedule = yearlyExpirySchedule(sp.code, ym.y);
      if (expiryInfo.shifted) {
        S.step("Ngày đáo hạn gốc {raw} rơi vào ngày nghỉ ({reason}) ⇒ lùi về ngày giao dịch liền trước {adj}.", {
          raw: toVn(expiryInfo.rawJd), reason: T(expiryInfo.shiftReason), adj: toVn(expiryInfo.expiryJd),
        });
      } else {
        S.step("Ngày giao dịch cuối cùng {c} kỳ {mo}/{y}: {adj} (ngày thanh toán cuối: {fs}).", {
          c: sp.code, mo: String(ym.m).padStart(2, "0"), y: ym.y, adj: toVn(expiryInfo.expiryJd), fs: toVn(expiryInfo.finalSettleJd),
        });
      }
      if (expiryInfo.estimated) warnings.push(T("Năm {y} nằm ngoài bảng nghỉ sàn chính thức 2025–2027 — ngày đáo hạn là dự kiến*.", { y: ym.y }));
      S.step("Còn {d} ngày lịch ({td} phiên giao dịch) từ {v} đến đáo hạn {e}.", {
        d: days, td: tradingDaysLeft, v: toVn(valJd), e: toVn(expiryInfo.expiryJd),
      });
    } else {
      if (!Number.isFinite(days) || days < 0 || days > 3650) return { error: T("Số ngày đến đáo hạn phải từ 0 đến 3.650."), badField: "days" };
      if (String(p.expiryMonth ?? "").trim()) {
        const ym = parseYearMonth(p.expiryMonth);
        if (ym) { expiryInfo = contractExpiry(sp.code, ym.y, ym.m); schedule = yearlyExpirySchedule(sp.code, ym.y); }
      }
    }

    const tYears = days / 365;
    const basisFMinusS = marketFutures - spot;
    const basisSMinusF = spot - marketFutures;
    let fairCont = null, fairSimple = null, fairBond = null, primaryFair = null;

    if (sp.kind === "index") {
      fairCont = spot * Math.exp((rate - divYield) * tYears);
      fairSimple = spot * (1 + (rate - divYield) * tYears);
      primaryFair = fairCont;
      S.raw(`Basis (F − S) = ${Num.fmt(marketFutures, 2)} − ${Num.fmt(spot, 2)} = ${Num.fmt(basisFMinusS, 2)}  (${T("hoặc")} S − F = ${Num.fmt(basisSMinusF, 2)})`);
      S.raw(`T = ${Num.fmt(days, 0)} / 365 = ${Num.fmt(tYears, 6)} ${T("năm")}`);
      S.raw(`F* (${T("gộp liên tục")}) = ${Num.fmt(spot, 2)} × e^((${Num.pct(rate, 2)} − ${Num.pct(divYield, 2)}) × ${Num.fmt(tYears, 6)}) = ${Num.fmt(fairCont, 2)}`);
      S.raw(`F* (${T("lãi đơn")}) = ${Num.fmt(spot, 2)} × [1 + (${Num.pct(rate, 2)} − ${Num.pct(divYield, 2)}) × ${Num.fmt(tYears, 6)}] = ${Num.fmt(fairSimple, 2)}`);
    } else {
      const cf = p.cf ?? 1;
      const coupon = p.coupon === "" || p.coupon == null ? 0 : p.coupon;
      const couponDays = p.couponDays === "" || p.couponDays == null ? 0 : p.couponDays;
      if (!Number.isFinite(cf) || cf <= 0) return { error: T("Hệ số chuyển đổi (CF) phải lớn hơn 0."), badField: "cf" };
      if (!Number.isFinite(coupon) || coupon < 0) return { error: T("Coupon nhận trước đáo hạn phải lớn hơn hoặc bằng 0."), badField: "coupon" };
      if (!Number.isFinite(couponDays) || couponDays < 0 || couponDays > days) return { error: T("Số ngày đến coupon phải nằm trong [0; số ngày đến đáo hạn]."), badField: "couponDays" };
      const gross = spot * Math.pow(1 + rate, tYears);
      const fvCoupon = coupon > 0 ? coupon * Math.pow(1 + rate, (days - couponDays) / 365) : 0;
      fairBond = (gross - fvCoupon) / cf;
      primaryFair = fairBond;
      S.raw(`F* = [B₀(1 + r)^T − FV(C)] / CF = [${Num.fmt(gross, 2)} − ${Num.fmt(fvCoupon, 2)}] / ${Num.fmt(cf, 4)} = ${Num.fmt(fairBond, 2)}`);
    }

    const mispricing = marketFutures - primaryFair;
    const arbHint = Math.abs(mispricing) < 1e-6
      ? T("Giá thị trường khớp giá lý thuyết.")
      : mispricing > 0
        ? T("HĐTL đang cao hơn giá lý thuyết (+{g}) ⇒ cơ hội cash-and-carry (mua cơ sở, bán HĐTL) nếu lớn hơn chi phí giao dịch.", { g: Num.fmt(mispricing, 2) })
        : T("HĐTL đang thấp hơn giá lý thuyết ({g}) ⇒ cơ hội reverse cash-and-carry (bán cơ sở, mua HĐTL).", { g: Num.fmt(mispricing, 2) });
    S.step("{h}", { h: arbHint });

    // Optional FSP calculation for VN30F/VN100F.
    let fspResult = null;
    if (sp.kind === "index" && String(p.fspContinuous ?? "").trim()) {
      const fr = calcIndexFsp(p.fspContinuous, p.fspAtc);
      if (fr.error) return { error: fr.error, badField: fr.badField };
      fspResult = fr.value;
      warnings.push(...fr.notes);
      S.step("FSP 30 phút cuối: loại 3 thấp nhất ({lo}) và 3 cao nhất ({hi}), bình quân {n} điểm còn lại{atc} = {fsp}.", {
        lo: fspResult.droppedLow.map(x => Num.fmt(x, 2)).join(", "),
        hi: fspResult.droppedHigh.map(x => Num.fmt(x, 2)).join(", "),
        n: fspResult.poolCount,
        atc: fspResult.atc != null ? T(" (gồm ATC {a})", { a: Num.fmt(fspResult.atc, 2) }) : "",
        fsp: Num.fmt(fspResult.fsp, 2),
      });
    }

    return {
      value: {
        spec: sp, spot, marketFutures, days, tYears, tradingDaysLeft,
        basisFMinusS, basisSMinusF, basisPct: basisFMinusS / spot,
        fairCont, fairSimple, fairBond, primaryFair, mispricing, arbHint,
        expiryInfo, schedule, fspResult,
      },
      steps: S.steps, formula: S.formula, warnings, error: null,
    };
  }

  return { parseYearMonth, rawExpiryJd, contractExpiry, yearlyExpirySchedule, calcIndexFsp, basisAndFairValue };
})();

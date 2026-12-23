// Pure JS derivatives engine (part 1): VN30F / VN100F / VGB5 / VGB10 contract specs, daily VM P&L, VGB invoice price, IM & collateral usage.
const DerivFutures = (() => {
  const CONTRACTS = Object.freeze({
    VN30F: Object.freeze({
      code: "VN30F", kind: "index", label: "HĐTL chỉ số VN30 (VN30F)",
      mult: 100000, tick: 0.1, band: 0.07, hnxFee: 2700, vsdcFee: 2550,
      defaultIm: 0.17, priceUnit: "điểm", expiryRule: "3rd-thu",
    }),
    VN100F: Object.freeze({
      code: "VN100F", kind: "index", label: "HĐTL chỉ số VN100 (VN100F)",
      mult: 100000, tick: 0.1, band: 0.07, hnxFee: 2700, vsdcFee: 2550,
      defaultIm: 0.17, priceUnit: "điểm", expiryRule: "3rd-thu",
    }),
    VGB5: Object.freeze({
      code: "VGB5", kind: "bond", label: "HĐTL TPCP 5 năm (VGB 5Y)",
      mult: 10000, tick: 1, band: 0.03, hnxFee: 4500, vsdcFee: 2550,
      defaultIm: 0.025, priceUnit: "đ", expiryRule: "day-15",
    }),
    VGB10: Object.freeze({
      code: "VGB10", kind: "bond", label: "HĐTL TPCP 10 năm (VGB 10Y)",
      mult: 10000, tick: 1, band: 0.03, hnxFee: 4500, vsdcFee: 2550,
      defaultIm: 0.025, priceUnit: "đ", expiryRule: "day-25",
    }),
  });

  const MIN_JD = LunarCal.jdFromDate(1, 1, LunarCal.MIN_YEAR);
  const MAX_JD = LunarCal.jdFromDate(31, 12, LunarCal.MAX_YEAR);
  const pad2 = n => String(n).padStart(2, "0");
  const roundHalfUp = x => (x >= 0 ? Math.floor(x + 0.5 + 1e-12) : -Math.floor(-x + 0.5 + 1e-12));
  const specOf = code => CONTRACTS[code] || CONTRACTS.VN30F;

  function toJd(raw) {
    if (Number.isInteger(raw)) return raw >= MIN_JD && raw <= MAX_JD ? raw : NaN;
    const s = String(raw ?? "").trim();
    if (!s) return NaN;
    let d, m, y;
    let hit = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
    if (hit) { d = +hit[1]; m = +hit[2]; y = +hit[3]; }
    else {
      hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
      if (!hit) return NaN;
      y = +hit[1]; m = +hit[2]; d = +hit[3];
    }
    if (y < LunarCal.MIN_YEAR || y > LunarCal.MAX_YEAR || !LunarCal.validSolar(d, m, y)) return NaN;
    return LunarCal.jdFromDate(d, m, y);
  }

  const toVn = jd => { if (!Number.isInteger(jd)) return ""; const s = LunarCal.jdToDate(jd); return `${pad2(s.d)}/${pad2(s.m)}/${s.y}`; };
  const toIso = jd => { if (!Number.isInteger(jd)) return ""; const s = LunarCal.jdToDate(jd); return `${s.y}-${pad2(s.m)}-${pad2(s.d)}`; };

  function makeStepBuf() {
    const steps = [], formula = [];
    return {
      steps, formula,
      step: (vi, params) => { steps.push(T(vi, params)); formula.push(false); },
      raw: s => { steps.push(s); formula.push(true); },
    };
  }

  function parseNumberSeries(raw) {
    if (Array.isArray(raw)) {
      const ok = raw.length > 0 && raw.every(x => typeof x === "number" && Number.isFinite(x));
      return ok ? { values: raw.slice(), error: null } : { values: [], error: T("Chuỗi giá chứa phần tử không hợp lệ.") };
    }
    const text = String(raw ?? "").trim();
    if (!text) return { values: [], error: T("Vui lòng nhập ít nhất 1 giá thanh toán.") };
    const tokens = text.split(/[;\n\r\t]+/).flatMap(seg => {
      const t = seg.trim();
      if (!t) return [];
      const singleVn = /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/.test(t);
      const parts = t.includes(",") && (!singleVn || /,\s+/.test(t) || (t.match(/,/g) || []).length > 1) ? t.split(",") : t.split(/\s+/);
      return parts.map(x => x.trim()).filter(Boolean);
    });
    const values = [];
    for (const tok of tokens) {
      const r = Num.read(tok);
      if (!Number.isFinite(r.value)) return { values: [], error: T("Không đọc được giá trị số \"{v}\" trong chuỗi giá.", { v: tok }) };
      values.push(r.value);
    }
    if (!values.length) return { values: [], error: T("Vui lòng nhập ít nhất 1 giá thanh toán.") };
    return { values, error: null };
  }

  function calcTaxOneSide(price, mult, contracts, imRate, taxRate, taxImFactor) {
    return roundHalfUp(price * mult * contracts * imRate * taxImFactor * taxRate);
  }

  function dailyMtm(p) {
    const sp = specOf(p.contract);
    const side = p.side === "short" ? "short" : "long";
    const sign = side === "long" ? 1 : -1;
    const contracts = p.contracts;
    const entryPrice = p.entryPrice;
    const imRate = p.imRate ?? sp.defaultIm;
    const brokerFee = p.brokerFee ?? 1000;
    const taxRate = p.taxRate ?? 0.001;
    const taxImFactor = p.taxImFactor ?? 0.5;

    if (!Number.isInteger(contracts) || contracts <= 0) return { error: T("Số hợp đồng phải là số nguyên dương."), badField: "contracts" };
    if (!Number.isFinite(entryPrice) || entryPrice <= 0) return { error: T("Giá mở vị thế phải lớn hơn 0."), badField: "entryPrice" };
    if (!Number.isFinite(imRate) || imRate <= 0 || imRate > 1) return { error: T("Tỷ lệ ký quỹ ban đầu (IM) phải trong (0%; 100%]."), badField: "imRate" };
    if (!Number.isFinite(brokerFee) || brokerFee < 0) return { error: T("Phí môi giới phải lớn hơn hoặc bằng 0."), badField: "brokerFee" };
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 0.1) return { error: T("Thuế suất TNCN phải từ 0% đến 10%."), badField: "taxRate" };
    if (!Number.isFinite(taxImFactor) || taxImFactor < 0 || taxImFactor > 2) return { error: T("Hệ số quy đổi thuế theo IM phải từ 0 đến 2."), badField: "taxImFactor" };

    const parsed = parseNumberSeries(p.settlePrices);
    if (parsed.error) return { error: parsed.error, badField: "settlePrices" };
    const prices = parsed.values;
    if (prices.some(x => x <= 0)) return { error: T("Mọi giá thanh toán cuối ngày phải lớn hơn 0."), badField: "settlePrices" };

    const warnings = [];
    let openJd = null;
    if (String(p.openDate ?? "").trim()) {
      openJd = toJd(p.openDate);
      if (!Number.isInteger(openJd)) return { error: T("Ngày mở vị thế không hợp lệ (dd/mm/yyyy)."), badField: "openDate" };
      const td = TradingDays.isTradingDay(openJd);
      if (td && !td.ok) warnings.push(T("Ngày mở vị thế {d} là ngày nghỉ ({reason}).", { d: toVn(openJd), reason: T(td.label || "Ngày nghỉ") }));
    }

    const S = makeStepBuf();
    const notionalEntry = entryPrice * sp.mult * contracts;
    const initialMargin = roundHalfUp(notionalEntry * imRate);
    S.step("Hợp đồng {c} ({side}): hệ số nhân = {m}, quy mô mở = {n} đ.", {
      c: sp.code, side: T(side === "long" ? "Mua (Long)" : "Bán (Short)"), m: Num.fmt(sp.mult, 0), n: Num.fmt(notionalEntry, 0),
    });
    S.raw(`IM₀ = ${Num.fmt(entryPrice, 2)} × ${Num.fmt(sp.mult, 0)} × ${Num.fmt(contracts, 0)} × ${Num.pct(imRate, 2)} = ${Num.fmt(initialMargin, 0)} ${T("đ")}`);

    const rows = [];
    let prev = entryPrice, cumVm = 0, curJd = openJd;
    for (let i = 0; i < prices.length; i++) {
      const price = prices[i];
      if (Number.isInteger(curJd)) curJd = i === 0 ? TradingDays.adjust(openJd, "following") : TradingDays.addTradingDays(curJd, 1);
      const diff = price - prev;
      const vm = roundHalfUp(diff * sp.mult * contracts * sign);
      cumVm += vm;
      const eodIm = roundHalfUp(price * sp.mult * contracts * imRate);
      rows.push({ day: i + 1, date: Number.isInteger(curJd) ? toVn(curJd) : "", prev, price, diff, vm, cumVm, eodIm });
      S.raw(`${T("Ngày {i}", { i: i + 1 })}: VM = (${Num.fmt(price, 2)} − ${Num.fmt(prev, 2)}) × ${Num.fmt(sp.mult, 0)} × ${contracts}${sign < 0 ? " × (−1)" : ""} = ${Num.fmt(vm, 0)} ${T("đ")} (${T("luỹ kế")} ${Num.fmt(cumVm, 0)})`);
      prev = price;
    }

    const lastPrice = prices[prices.length - 1];
    const hnxFeeOneSide = sp.hnxFee * contracts;
    const brokerFeeOneSide = roundHalfUp(brokerFee * contracts);
    const vsdcFeePerDay = sp.vsdcFee * contracts;
    const overnightDays = Math.max(prices.length - 1, 0);
    const totalVsdcFee = vsdcFeePerDay * overnightDays;
    const taxOpen = calcTaxOneSide(entryPrice, sp.mult, contracts, imRate, taxRate, taxImFactor);
    const taxClose = calcTaxOneSide(lastPrice, sp.mult, contracts, imRate, taxRate, taxImFactor);
    const estRoundtripCost = 2 * (hnxFeeOneSide + brokerFeeOneSide) + totalVsdcFee + taxOpen + taxClose;
    const netAfterCost = cumVm - estRoundtripCost;
    S.step("Phí Sở HNX 1 chiều = {hnx} đ; phí môi giới 1 chiều = {brk} đ; phí QL vị thế VSDC = {vsd} đ/ngày; thuế TNCN mở/đóng = {to} / {tc} đ.", {
      hnx: Num.fmt(hnxFeeOneSide, 0), brk: Num.fmt(brokerFeeOneSide, 0), vsd: Num.fmt(vsdcFeePerDay, 0), to: Num.fmt(taxOpen, 0), tc: Num.fmt(taxClose, 0),
    });

    // Optional physical delivery invoice price for VGB5 / VGB10.
    let invoice = null;
    if (sp.kind === "bond" && p.fsp !== "" && p.fsp != null) {
      const fsp = p.fsp, cf = p.cf, aiPerContract = p.aiPerContract === "" || p.aiPerContract == null ? 0 : p.aiPerContract;
      if (!Number.isFinite(fsp) || fsp <= 0) return { error: T("Giá thanh toán cuối cùng (FSP) phải lớn hơn 0."), badField: "fsp" };
      if (!Number.isFinite(cf) || cf <= 0) return { error: T("Hệ số chuyển đổi (CF) phải lớn hơn 0."), badField: "cf" };
      if (!Number.isFinite(aiPerContract) || aiPerContract < 0) return { error: T("Lãi dồn tích / 1 HĐ phải lớn hơn hoặc bằng 0."), badField: "aiPerContract" };
      const perContract = roundHalfUp(fsp * sp.mult * cf + aiPerContract);
      const total = perContract * contracts;
      invoice = { fsp, cf, aiPerContract, perContract, total };
      S.raw(`Invoice Price / 1 ${T("HĐ")} = ${Num.fmt(fsp, 2)} × ${Num.fmt(sp.mult, 0)} × ${Num.fmt(cf, 4)} + ${Num.fmt(aiPerContract, 0)} = ${Num.fmt(perContract, 0)} ${T("đ")}`);
    }

    return {
      value: {
        spec: sp, side, contracts, entryPrice, lastPrice, imRate, notionalEntry, initialMargin,
        rows, cumVm, returnOnIm: initialMargin > 0 ? cumVm / initialMargin : 0,
        hnxFeeOneSide, brokerFeeOneSide, vsdcFeePerDay, overnightDays, totalVsdcFee,
        taxOpen, taxClose, estRoundtripCost, netAfterCost, invoice,
      },
      steps: S.steps, formula: S.formula, warnings, error: null,
    };
  }

  function marginUsage(p) {
    const sp = specOf(p.contract);
    const price = p.price, contracts = p.contracts, imRate = p.imRate ?? sp.defaultIm, collateral = p.collateral;
    const warn1 = p.warn1 ?? 0.8, warn2 = p.warn2 ?? 0.9, stopLevel = p.stopLevel ?? 1.0;
    const forceLevel = p.forceLevel === "" || p.forceLevel == null ? null : p.forceLevel;
    const targetUsage = p.targetUsage ?? 0.8;
    const brokerFee = p.brokerFee ?? 1000, taxRate = p.taxRate ?? 0.001, taxImFactor = p.taxImFactor ?? 0.5;

    if (!Number.isFinite(price) || price <= 0) return { error: T("Giá hợp đồng tương lai phải lớn hơn 0."), badField: "price" };
    if (!Number.isInteger(contracts) || contracts <= 0) return { error: T("Số hợp đồng phải là số nguyên dương."), badField: "contracts" };
    if (!Number.isFinite(imRate) || imRate <= 0 || imRate > 1) return { error: T("Tỷ lệ ký quỹ ban đầu (IM) phải trong (0%; 100%]."), badField: "imRate" };
    if (!Number.isFinite(collateral) || collateral <= 0) return { error: T("Tài sản ký quỹ hợp lệ (TSKQ) phải lớn hơn 0."), badField: "collateral" };
    if (!Number.isFinite(warn1) || !Number.isFinite(warn2) || !Number.isFinite(stopLevel) || !(warn1 > 0 && warn1 < warn2 && warn2 < stopLevel)) {
      return { error: T("Ba ngưỡng cảnh báo VSDC phải tăng dần (0 < Mức 1 < Mức 2 < Mức 3)."), badField: "warn1" };
    }
    if (!Number.isFinite(targetUsage) || targetUsage <= 0 || targetUsage > 1) return { error: T("Tỷ lệ sử dụng mục tiêu phải trong (0%; 100%]."), badField: "targetUsage" };
    if (forceLevel != null && (!Number.isFinite(forceLevel) || forceLevel <= 0 || forceLevel > 2)) return { error: T("Ngưỡng xử lý của CTCK không hợp lệ."), badField: "forceLevel" };
    if (!Number.isFinite(brokerFee) || brokerFee < 0) return { error: T("Phí môi giới phải lớn hơn hoặc bằng 0."), badField: "brokerFee" };
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 0.1) return { error: T("Thuế suất TNCN phải từ 0% đến 10%."), badField: "taxRate" };
    if (!Number.isFinite(taxImFactor) || taxImFactor < 0 || taxImFactor > 2) return { error: T("Hệ số quy đổi thuế theo IM phải từ 0 đến 2."), badField: "taxImFactor" };

    const S = makeStepBuf(), warnings = [];
    const imPerContract = price * sp.mult * imRate;
    const requiredIm = roundHalfUp(imPerContract * contracts);
    const usage = requiredIm / collateral;
    const maxAtTarget = Math.floor((collateral * targetUsage) / imPerContract + 1e-12);
    const maxAtStop = Math.floor((collateral * stopLevel) / imPerContract + 1e-12);
    const topUpToTarget = usage > targetUsage ? roundHalfUp(requiredIm / targetUsage - collateral) : 0;
    const topUpToExitStop = usage >= stopLevel ? roundHalfUp(requiredIm / stopLevel - collateral) : 0;

    let level = "safe", levelLabel = T("✔ An toàn (< Mức 1)");
    if (usage >= stopLevel) { level = "stop"; levelLabel = T("✖ Mức 3 — Đình chỉ mở mới (≥ {p})", { p: Num.pct(stopLevel, 0) }); }
    else if (usage >= warn2) { level = "warn2"; levelLabel = T("⚠ Cảnh báo mức 2 (≥ {p})", { p: Num.pct(warn2, 0) }); }
    else if (usage >= warn1) { level = "warn1"; levelLabel = T("⚠ Cảnh báo mức 1 (≥ {p})", { p: Num.pct(warn1, 0) }); }

    const forceTriggered = forceLevel != null && usage >= forceLevel;
    if (forceTriggered) warnings.push(T("Tỷ lệ sử dụng TSKQ ({u}) đã chạm ngưỡng xử lý vị thế CTCK ({f}).", { u: Num.pct(usage, 2), f: Num.pct(forceLevel, 0) }));
    if (level === "stop") warnings.push(T("Tài khoản đã chạm ngưỡng đình chỉ mở vị thế mới của VSDC — cần nộp bổ sung hoặc đóng bớt vị thế."));

    const taxOneSide = calcTaxOneSide(price, sp.mult, contracts, imRate, taxRate, taxImFactor);
    const hnxFee = sp.hnxFee * contracts;
    const brokerFeeTotal = roundHalfUp(brokerFee * contracts);
    const vsdcFeePerDay = sp.vsdcFee * contracts;

    S.raw(`IM = ${Num.fmt(price, 2)} × ${Num.fmt(sp.mult, 0)} × ${contracts} × ${Num.pct(imRate, 2)} = ${Num.fmt(requiredIm, 0)} ${T("đ")}`);
    S.raw(`${T("Tỷ lệ sử dụng TSKQ")} = ${Num.fmt(requiredIm, 0)} / ${Num.fmt(collateral, 0)} = ${Num.pct(usage, 2)}`);
    S.step("Số HĐ tối đa tại mục tiêu {t}: {m1} HĐ; tối đa tại {s}: {m2} HĐ.", {
      t: Num.pct(targetUsage, 0), m1: maxAtTarget, s: Num.pct(stopLevel, 0), m2: maxAtStop,
    });
    if (topUpToTarget > 0) S.raw(`${T("Nộp bổ sung về mục tiêu")} = ${Num.fmt(requiredIm, 0)} / ${Num.pct(targetUsage, 0)} − ${Num.fmt(collateral, 0)} = ${Num.fmt(topUpToTarget, 0)} ${T("đ")}`);
    S.raw(`${T("Thuế TNCN 1 chiều")} = ${Num.pct(taxRate, 2)} × (${Num.fmt(price, 2)} × ${Num.fmt(sp.mult, 0)} × ${contracts} × ${Num.pct(imRate, 2)} × ${Num.fmt(taxImFactor, 2)}) = ${Num.fmt(taxOneSide, 0)} ${T("đ")}`);
    S.step("Phí Sở HNX = {hnx} đ; phí QL vị thế VSDC = {vsd} đ/ngày; phí môi giới = {brk} đ.", {
      hnx: Num.fmt(hnxFee, 0), vsd: Num.fmt(vsdcFeePerDay, 0), brk: Num.fmt(brokerFeeTotal, 0),
    });

    const ladder = [];
    const span = [...new Set([Math.max(1, contracts - 2), Math.max(1, contracts - 1), contracts, contracts + 1, contracts + 2, maxAtTarget, maxAtStop].filter(n => n >= 1))].sort((a, b) => a - b);
    for (const n of span) {
      const req = roundHalfUp(imPerContract * n), u = req / collateral;
      const st = u >= stopLevel ? "stop" : u >= warn2 ? "warn2" : u >= warn1 ? "warn1" : "safe";
      ladder.push({ n, req, usage: u, status: st, current: n === contracts });
    }

    return {
      value: {
        spec: sp, price, contracts, imRate, collateral, imPerContract: roundHalfUp(imPerContract),
        requiredIm, usage, level, levelLabel, forceTriggered,
        maxAtTarget, maxAtStop, topUpToTarget, topUpToExitStop,
        taxOneSide, hnxFee, brokerFeeTotal, vsdcFeePerDay, ladder,
      },
      steps: S.steps, formula: S.formula, warnings, error: null,
    };
  }

  return { CONTRACTS, specOf, roundHalfUp, toJd, toVn, toIso, makeStepBuf, parseNumberSeries, calcTaxOneSide, dailyMtm, marginUsage };
})();

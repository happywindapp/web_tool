// Bond tab calculators (4–5): Cashflow Schedule (+ CSV export) and Duration / Convexity / DV01 + yield shock sensitivity table.
const BondCalcsRiskFlow = (() => {
  const ADJUST_OPTS = [
    ["following", "Following — dời sang ngày GD kế tiếp (VSDC)"],
    ["modified-following", "Modified Following — dời kế tiếp trong cùng tháng"],
    ["preceding", "Preceding — lùi về ngày GD liền trước"],
    ["unadjusted", "Unadjusted — giữ nguyên ngày lịch"],
  ];
  const ADJ_INT_OPTS = [
    ["no", "Unadjusted — không điều chỉnh tiền lãi (VSDC)"],
    ["yes", "Adjusted — tính lãi theo ngày chi trả thực tế"],
  ];

  function renderCashflowTable(box, extra) {
    if (!extra || !extra.rows || !extra.rows.length) return;
    const { rows, totals, hasPv, hasRec, dec } = extra;
    const bar = document.createElement("div"); bar.className = "bond-tbl-bar";
    const h = document.createElement("h3"); h.textContent = T("Bảng lịch dòng tiền ({n} kỳ còn lại)", { n: rows.length });
    const btn = document.createElement("button"); btn.type = "button"; btn.textContent = T("⬇ Tải CSV");
    btn.onclick = () => {
      const headers = [
        T("Kỳ"), T("Từ ngày"), T("Đến ngày"), T("Ngày trả thực tế"),
        ...(hasRec ? [T("Ngày ĐKCC")] : []),
        T("Số ngày"), T("Coupon"), T("Gốc"), T("Tổng dòng tiền"),
        ...(hasPv ? [T("Hiện giá (PV)")] : []),
      ];
      const csvRows = rows.map(r => [
        r.k, DayCount.toVn(r.accrualStart), DayCount.toVn(r.accrualEnd), DayCount.toVn(r.payDate),
        ...(hasRec ? [r.recordDate ? DayCount.toVn(r.recordDate) : ""] : []),
        r.days, Number(r.coupon.toFixed(dec)), Number(r.principal.toFixed(dec)), Number(r.cf.toFixed(dec)),
        ...(hasPv ? [Number(r.pv.toFixed(dec))] : []),
      ]);
      BondForm.downloadCsv("bond-cashflow.csv", headers, csvRows);
    };
    const icsBtn = document.createElement("button"); icsBtn.type = "button"; icsBtn.textContent = T("📅 .ics");
    icsBtn.title = T("Tải lịch ngày ĐKCC, trả lãi và đáo hạn dạng .ics");
    icsBtn.onclick = () => {
      if (typeof SecIcs === "undefined") return;
      SecIcs.download("bond-cashflow.ics", cashflowSpec.icsEvents(extra.vals, { extra }));
    };
    bar.append(h, icsBtn, btn);

    const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
    const tbl = document.createElement("table"); tbl.className = "grid";
    const headCols = [
      T("Kỳ"), T("Từ ngày"), T("Đến ngày"), T("Ngày trả"),
      ...(hasRec ? [T("ĐKCC")] : []),
      T("Số ngày"), T("Coupon"), T("Gốc"), T("Tổng CF"),
      ...(hasPv ? [T("Hiện giá (PV)")] : []),
    ];
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const c of headCols) { const th = document.createElement("th"); th.textContent = c; hr.append(th); }
    thead.append(hr);

    const tbody = document.createElement("tbody");
    for (const r of rows) {
      const tr = document.createElement("tr");
      const addCell = (text, cls, badge) => {
        const td = document.createElement("td"); if (cls) td.className = cls;
        td.textContent = text;
        if (badge) {
          const sp = document.createElement("span"); sp.className = "bond-tag " + badge.cls;
          sp.textContent = badge.text; if (badge.title) sp.title = badge.title;
          td.append(sp);
        }
        tr.append(td);
      };
      addCell(String(r.k), "l", r.oddFirst ? { cls: "rolled", text: T("Kỳ lẻ") } : r.ex ? { cls: "ex", text: "Ex" } : null);
      addCell(DayCount.toVn(r.accrualStart), "l");
      addCell(DayCount.toVn(r.accrualEnd), "l");
      addCell(DayCount.toVn(r.payDate), "l", r.rolled ? { cls: "rolled", text: "↻", title: T("Dời ngày nghỉ từ {d}", { d: DayCount.toVn(r.unadjustedEnd) }) } : null);
      if (hasRec) addCell(r.recordDate ? DayCount.toVn(r.recordDate) : "—", "l");
      addCell(Num.fmt(r.days, 0));
      addCell(Num.fmt(r.coupon, dec));
      addCell(Num.fmt(r.principal, dec));
      addCell(Num.fmt(r.cf, dec));
      if (hasPv) addCell(Num.fmt(r.pv, dec));
      tbody.append(tr);
    }
    const totTr = document.createElement("tr"); totTr.className = "tot-row";
    const spanCols = hasRec ? 5 : 4;
    const totTd = document.createElement("td"); totTd.colSpan = spanCols; totTd.className = "l"; totTd.textContent = T("Tổng cộng");
    totTr.append(totTd);
    for (const val of [Num.fmt(totals.days, 0), Num.fmt(totals.coupon, dec), Num.fmt(totals.principal, dec), Num.fmt(totals.cf, dec), ...(hasPv ? [Num.fmt(totals.pv, dec)] : [])]) {
      const td = document.createElement("td"); td.textContent = val; totTr.append(td);
    }
    tbody.append(totTr);
    tbl.append(thead, tbody); wrap.append(tbl); box.append(bar, wrap);
  }

  // Active profile symbol, only while the form still describes that bond.
  function profileName(vals) {
    const rec = typeof BondBookUi !== "undefined" ? BondBook.get(BondBookUi.getActiveSym()) : null;
    if (!rec || !["par", "rate", "frequency", "maturity"].every(k => k in rec.terms)) return "";
    const same = !BondBook.diffTerms(cashflowSpec, vals, rec.terms).some(d => ["par", "rate", "frequency", "maturity"].includes(d.k));
    return same ? rec.sym : "";
  }

  const icsTag = t => `c${Sensitivity.cleanNum(t.rate * 100)}-f${t.frequency}-p${t.par}`;

  // The symbol joins the UID only when an older profile (later in the list) has the same terms, so saving a profile keeps its UIDs.
  function icsTwinName(vals, name) {
    const items = BondBook.list(), at = items.findIndex(x => x.sym === name);
    return at >= 0 && items.slice(at + 1).some(x => DayCount.toJd(x.terms.maturity) === DayCount.toJd(vals.maturity) && icsTag(x.terms) === icsTag(vals)) ? name : "";
  }

  const cashflowSpec = {
    id: "bond-cashflow",
    title: "Lịch dòng tiền",
    kw: "wal amortizing cashflow schedule coupon pv csv dong tien lich tra lai ky le odd first",
    source: "TT 107/2020/TT-BTC Điều 13 · Thông lệ chi trả lãi VSDC · Excel COUPDAYS",
    docRef: "docs/tools/vn-securities-calculator.md#3.1.2",
    hasSettlement: true,
    fields: [
      ...BondCalcsPricing.coreBondFields({ rate: 6, freq: "2", issue: "01/04/2026", firstCoupon: "15/06/2026", maturity: "15/06/2028", settlement: "15/05/2026", tradeDate: "14/05/2026", tPlus: "1", basis: "1" }),
      { k: "adjustRule", label: "Quy tắc ngày nghỉ trả lãi", type: "sel", options: ADJUST_OPTS, def: "following" },
      { k: "adjusted", label: "Điều chỉnh lãi theo ngày trả", type: "sel", options: ADJ_INT_OPTS, def: "no" },
      { k: "recordDaysBefore", label: "Số phiên trước ngày ĐKCC", type: "num", unit: "phiên", def: 5 },
      { k: "yieldRate", label: "Lợi suất chiết khấu PV (tuỳ chọn)", type: "pct", opt: true, def: 5.5 },
      { k: "amortPcts", label: "Lịch hoàn gốc từng kỳ % (tuỳ chọn — Amortizing)", type: "text", opt: true, def: "", placeholder: "Vd: 0, 25, 25, 25, 25 (tổng = 100%; trống = trả gốc cuối kỳ)" },
    ],
    renderInput: (box, vals, onChange) => BondForm.renderForm(box, cashflowSpec, vals, onChange),
    sanitize: raw => BondForm.sanitize(cashflowSpec, raw),
    run(vals) {
      const c = BondCalcsPricing.parseBondCore(vals);
      const recDays = vals.recordDaysBefore === "" || vals.recordDaysBefore == null ? 0 : vals.recordDaysBefore;
      if (typeof recDays !== "number" || !Number.isInteger(recDays) || recDays < 0 || recDays > 30) {
        const msg = T("✖ Số phiên trước ĐKCC phải là số nguyên từ 0 đến 30.");
        c.badFields.push("recordDaysBefore"); c.fieldErrors.recordDaysBefore = msg; c.errors.push(msg); c.ok = false;
      }
      const hasYield = vals.yieldRate !== "" && vals.yieldRate != null;
      if (hasYield && (typeof vals.yieldRate !== "number" || !Number.isFinite(vals.yieldRate) || vals.yieldRate <= -Number(vals.frequency || 1))) {
        const msg = T("✖ Lợi suất chiết khấu phải lớn hơn -f.");
        c.badFields.push("yieldRate"); c.fieldErrors.yieldRate = msg; c.errors.push(msg); c.ok = false;
      }
      if (!c.ok) return BondCalcsPricing.failResult(c.badFields, c.fieldErrors, c.errors, c.warnings);

      const ci = CouponSchedule.coupInfo({
        ...c.params, adjustRule: vals.adjustRule || "following", adjusted: vals.adjusted === "yes", recordDaysBefore: recDays,
      });
      if (ci.error) return BondCalcsPricing.failResult(["maturity"], { maturity: "✖ " + ci.error }, ["✖ " + ci.error], c.warnings);
      const info = ci.value;
      const amortStr = String(vals.amortPcts || "").trim();
      let cfs, wal = null;
      if (amortStr) {
        // Percents with a decimal comma ("12,5") never add up to 100 once cut at every comma.
        const cut = amortStr.split(/[;\n,\s]+/).filter(Boolean).map(x => Num.read(x).value);
        const pcts = Math.abs(cut.reduce((a, b) => a + b, 0) - 100) <= 1e-4 ? cut : PasteTable.series(amortStr, "rate").values;
        const am = BondPricing.amortizingCashflows(info, c.params.rate, c.params.par, pcts, c.params.frequency);
        if (am.error) return BondCalcsPricing.failResult(["amortPcts"], { amortPcts: "✖ " + am.error }, ["✖ " + am.error], c.warnings);
        cfs = am.value.rows;
        wal = am.value.wal;
      } else {
        cfs = BondPricing.cashflows(info, c.params.rate, c.params.par, c.params.redemption, c.params.frequency);
      }
      const y = hasYield ? vals.yieldRate : NaN, rPer = y / c.params.frequency;
      const rows = [];
      let totDays = 0, totC = 0, totP = 0, totCf = 0, totPv = 0, rolledCount = 0;
      for (let i = 0; i < cfs.length; i++) {
        const cf = cfs[i], p = info.remaining[i];
        const pv = hasYield ? (cfs.length === 1 ? cf.cf / (1 + rPer * info.dscFrac) : cf.cf / (1 + rPer) ** cf.exp) : NaN;
        totDays += p.days; totC += cf.coupon; totP += cf.principal; totCf += cf.cf;
        if (hasYield) totPv += pv;
        if (p.rolled) rolledCount++;
        rows.push({
          k: cf.k, accrualStart: p.accrualStart, accrualEnd: p.accrualEnd, unadjustedEnd: p.unadjustedEnd,
          payDate: p.payDate, rolled: p.rolled, recordDate: p.recordDate, days: p.days,
          coupon: cf.coupon, principal: cf.principal, cf: cf.cf, pv,
          oddFirst: Boolean(p.oddFirst), ex: i === 0 && info.exInterest,
        });
      }
      if (info.exInterest) c.warnings.push(T("Ngày thanh toán sau ngày ĐKCC — kỳ sắp tới không hưởng coupon (ex-interest)."));
      if (rolledCount > 0) c.warnings.push(T("Có {n} kỳ trả lãi rơi vào cuối tuần / ngày nghỉ và đã dời ngày chi trả theo quy tắc {r}.", { n: rolledCount, r: vals.adjustRule || "following" }));
      const steps = [...ci.steps], formula = [...ci.formula];
      BondCalcsPricing.prependTradeStep(steps, formula, c.settle);
      if (info.oddFirst) {
        steps.push(T("Kỳ đầu lẻ ({kind}): hệ số kỳ chuẩn ICMA = {f}.", { kind: info.oddFirst.isLong ? T("kỳ dài") : T("kỳ ngắn"), f: Num.fmt(info.oddFirst.stubPeriods, 6) }));
        formula.push(false);
      }
      if (wal != null) {
        steps.push(T("Trái phiếu trả gốc từng phần (Amortizing): kỳ hạn bình quân gia quyền gốc (WAL) = {w} năm.", { w: Num.fmt(wal, 4) }));
        formula.push(false);
      }
      if (hasYield) steps.push(T("Tổng hiện giá {n} dòng tiền tại y = {y}: PV = {pv}.", { n: rows.length, y: Num.pct(y, 4), pv: Num.fmt(totPv, 2) })), formula.push(false);
      const isVnd = c.params.par >= 1000, dec = isVnd ? 2 : 6, u = isVnd ? "đ" : "";
      const results = [
        hasYield ? R("Tổng hiện giá (Dirty Price / PV)", totPv, dec, u) : R("Tổng dòng tiền nhận", totCf, dec, u),
        R("Tổng tiền lãi coupon", totC, dec, u),
        R("Tiền gốc hoàn trả", totP, dec, u),
        ...(wal != null ? [R("Kỳ hạn bình quân gốc (WAL)", wal, 4, "năm")] : []),
        ...(hasYield ? [R("Tổng dòng tiền chưa chiết khấu", totCf, dec, u)] : []),
        RT("Số kỳ còn lại · kỳ dời ngày nghỉ", `${rows.length} · ${rolledCount}`),
      ];
      return {
        results, steps, formula, errors: [], warnings: c.warnings, badFields: [], fieldErrors: {},
        meta: T("✔ {n} kỳ", { n: rows.length }),
        extra: { rows, totals: { days: totDays, coupon: totC, principal: totP, cf: totCf, pv: totPv }, hasPv: hasYield, hasRec: recDays > 0, dec, vals },
      };
    },
    renderExtra(box, res) {
      BondForm.syncBadFields(cashflowSpec, res.badFields, res.fieldErrors, res.meta);
      renderCashflowTable(box, res.extra);
      BondForm.renderWarningsAndSource(box, res, cashflowSpec);
    },
    icsEvents(vals, res) {
      if (typeof SecIcs === "undefined" || !res || !res.extra || !res.extra.rows) return [];
      const name = profileName(vals);
      return SecIcs.bondCashflowEvents(res.extra.rows, {
        dec: res.extra.dec, maturity: vals && vals.maturity, name, uidName: name && icsTwinName(vals, name),
        tag: vals ? icsTag(vals) : "",
      });
    },
    excel(vals, res, ctx, sep) {
      if (typeof SecExport === "undefined") return [];
      const c = BondCalcsPricing.parseBondCore(vals);
      if (!c.ok) return [];
      const p = c.params, s = sep || SecExport.defaultSep();
      const args = [SecExport.fmtDate(p.settlement, s), SecExport.fmtDate(p.maturity, s), String(p.frequency), String(p.basis)];
      const note = "Các hàm COUP* trong Excel không dời ngày nghỉ và không xử lý kỳ đầu lẻ.";
      return [
        { label: "Ngày trả lãi trước (COUPPCD)", formula: SecExport.fnCall("COUPPCD", args, s), note },
        { label: "Ngày trả lãi kế tiếp (COUPNCD)", formula: SecExport.fnCall("COUPNCD", args, s), note },
        { label: "Số ngày kỳ coupon (COUPDAYS)", formula: SecExport.fnCall("COUPDAYS", args, s), note },
        { label: "Số ngày từ đầu kỳ (COUPDAYBS)", formula: SecExport.fnCall("COUPDAYBS", args, s), note },
        { label: "Số ngày đến cuối kỳ (COUPDAYSNC)", formula: SecExport.fnCall("COUPDAYSNC", args, s), note },
        { label: "Số kỳ coupon còn lại (COUPNUM)", formula: SecExport.fnCall("COUPNUM", args, s), note },
      ];
    },
  };

  function renderShockTable(box, extra) {
    if (!extra || !extra.shocks || !extra.shocks.length) return;
    const { shocks, dec } = extra;
    const bar = document.createElement("div"); bar.className = "bond-tbl-bar";
    const h = document.createElement("h3"); h.textContent = T("Độ nhạy giá khi lợi suất thay đổi (±Δy)");
    bar.append(h);
    const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
    const tbl = document.createElement("table"); tbl.className = "grid";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const c of [T("Biến động Δy"), T("Lợi suất mới"), T("Giá gộp chính xác"), T("Đổi giá thực tế"), T("Xấp xỉ Dur + Conv"), T("Chênh lệch")]) {
      const th = document.createElement("th"); th.textContent = c; hr.append(th);
    }
    thead.append(hr);
    const tbody = document.createElement("tbody");
    for (const s of shocks) {
      const tr = document.createElement("tr"); if (s.bps === 0) tr.className = "hl-row";
      const cells = [
        (s.bps > 0 ? "+" : "") + Num.fmt(s.bps, 0) + " bps",
        Num.pct(s.yNew, 4),
        Num.fmt(s.exactDirty, dec),
        `${s.exactDiff >= 0 ? "+" : ""}${Num.fmt(s.exactDiff, dec)} (${Num.pct(s.exactPct, 3)})`,
        `${s.approxDiff >= 0 ? "+" : ""}${Num.fmt(s.approxDiff, dec)} (${Num.pct(s.approxPct, 3)})`,
        Num.fmt(s.approxDiff - s.exactDiff, dec),
      ];
      cells.forEach((txt, idx) => { const td = document.createElement("td"); if (idx === 0) td.className = "l"; td.textContent = txt; tr.append(td); });
      tbody.append(tr);
    }
    tbl.append(thead, tbody); wrap.append(tbl); box.append(bar, wrap);
  }

  const durationSpec = {
    id: "bond-duration",
    title: "Duration & rủi ro lãi suất",
    kw: "duration macaulay modified convexity dv01 pvbp shock sensitivity rui ro lai suat",
    source: "Excel DURATION / MDURATION · Chuẩn Fixed Income",
    docRef: "docs/tools/vn-securities-calculator.md#3.1.2",
    hasSettlement: true,
    fields: [
      ...BondCalcsPricing.coreBondFields({ rate: 8, freq: "2", issue: "01/01/2024", maturity: "01/01/2032", settlement: "15/09/2026", tradeDate: "14/09/2026", tPlus: "1", basis: "1" }),
      { k: "yieldRate", label: "Lợi suất đáo hạn (YTM)", type: "pct", def: 9 },
      { k: "shockBps", label: "Mức biến động lợi suất (±Δy)", type: "num", unit: "bps", def: 50 },
    ],
    renderInput: (box, vals, onChange) => BondForm.renderForm(box, durationSpec, vals, onChange),
    sanitize: raw => BondForm.sanitize(durationSpec, raw),
    run(vals) {
      const c = BondCalcsPricing.parseBondCore(vals);
      const y = vals.yieldRate, shock = vals.shockBps;
      if (typeof y !== "number" || !Number.isFinite(y) || y <= -Number(vals.frequency || 1)) {
        const msg = T("✖ Lợi suất không hợp lệ (phải lớn hơn -f).");
        c.badFields.push("yieldRate"); c.fieldErrors.yieldRate = msg; c.errors.push(msg); c.ok = false;
      }
      if (typeof shock !== "number" || !Number.isFinite(shock) || shock <= 0 || shock > 5000) {
        const msg = T("✖ Mức biến động ±Δy phải nằm trong (0; 5.000] bps.");
        c.badFields.push("shockBps"); c.fieldErrors.shockBps = msg; c.errors.push(msg); c.ok = false;
      }
      if (!c.ok) return BondCalcsPricing.failResult(c.badFields, c.fieldErrors, c.errors, c.warnings);

      const dr = BondRisk.durationAndConvexity({ ...c.params, yieldRate: y });
      if (dr.error) return BondCalcsPricing.failResult(["yieldRate"], { yieldRate: "✖ " + dr.error }, ["✖ " + dr.error], c.warnings);
      const { dirty, clean, macaulay, modified, convexity, dv01, approxDeltaPct } = dr.value;
      const isVnd = c.params.par >= 1000, dec = isVnd ? 2 : 6, u = isVnd ? "đ" : "";
      const shocks = [];
      for (const bps of [-2 * shock, -shock, 0, shock, 2 * shock]) {
        const dy = bps / 10000, yNew = y + dy;
        if (yNew <= -c.params.frequency) continue;
        const pNew = bps === 0 ? dirty : BondPricing.priceFromYield({ ...c.params, yieldRate: yNew }).value?.dirty;
        if (!Number.isFinite(pNew)) continue;
        const approxPct = approxDeltaPct(dy);
        shocks.push({ bps, yNew, exactDirty: pNew, exactDiff: pNew - dirty, exactPct: (pNew - dirty) / dirty, approxPct, approxDiff: dirty * approxPct });
      }
      const upRow = shocks.find(s => s.bps === shock), dnRow = shocks.find(s => s.bps === -shock);
      const steps = [...dr.steps], formula = [...dr.formula];
      BondCalcsPricing.prependTradeStep(steps, formula, c.settle);
      if (upRow && dnRow) {
        steps.push(T("Với Δy = ±{b} bps: giá gộp tăng lên {dn} (−Δy) và giảm xuống {up} (+Δy).", {
          b: Num.fmt(shock, 0), dn: Num.fmt(dnRow.exactDirty, dec), up: Num.fmt(upRow.exactDirty, dec),
        }));
        formula.push(false);
      }
      const results = [
        R("Modified Duration", modified, 6, "năm"),
        R("Macaulay Duration", macaulay, 6, "năm"),
        R("Convexity", convexity, 4, "năm²"),
        R("DV01 / PVBP (1 bp)", dv01, isVnd ? 2 : 6, u),
        R("Giá gộp hiện tại (Dirty)", dirty, dec, u),
        R("Giá sạch hiện tại (Clean)", clean, dec, u),
      ];
      return { results, steps, formula, errors: [], warnings: c.warnings, badFields: [], fieldErrors: {}, meta: T("✔ MD {m}", { m: Num.fmt(modified, 3) }), extra: { shocks, dec } };
    },
    renderExtra(box, res) {
      BondForm.syncBadFields(durationSpec, res.badFields, res.fieldErrors, res.meta);
      renderShockTable(box, res.extra);
      BondForm.renderWarningsAndSource(box, res, durationSpec);
    },
    excel(vals, res, ctx, sep) {
      if (typeof SecExport === "undefined") return [];
      const c = BondCalcsPricing.parseBondCore(vals);
      if (!c.ok || typeof vals.yieldRate !== "number" || !Number.isFinite(vals.yieldRate)) return [];
      const p = c.params, s = sep || SecExport.defaultSep();
      const args = [
        SecExport.fmtDate(p.settlement, s), SecExport.fmtDate(p.maturity, s),
        SecExport.fmtNum(p.rate, 8, s), SecExport.fmtNum(vals.yieldRate, 8, s),
        String(p.frequency), String(p.basis),
      ];
      const ci = CouponSchedule.coupInfo(p);
      const note = p.redemption !== p.par || (ci.value && ci.value.oddFirst)
        ? "Excel coi giá trị hoàn trả là 100 và mọi kỳ là kỳ chuẩn. Trái phiếu này có giá hoàn trả khác mệnh giá hoặc kỳ đầu lẻ nên số có thể khác."
        : "Excel tính trên 100 mệnh giá, không làm tròn lãi dồn tích đến đồng, không dời ngày nghỉ.";
      return [
        { label: "Macaulay Duration (DURATION)", formula: SecExport.fnCall("DURATION", args, s), note },
        { label: "Modified Duration (MDURATION)", formula: SecExport.fnCall("MDURATION", args, s), note },
      ];
    },
  };

  return { ADJUST_OPTS, ADJ_INT_OPTS, specs: [cashflowSpec, durationSpec] };
})();

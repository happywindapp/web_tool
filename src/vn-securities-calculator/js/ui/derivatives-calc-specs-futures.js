// Derivatives tab calculators (1–3): Futures Daily MTM P&L (VN30F/VN100F/VGB + Invoice Price), Futures Margin & Collateral Usage, and Basis / Fair Value / Expiry / FSP.
const DerivCalcsFutures = (() => {
  const { specOf, toVn } = DerivFutures;
  const { defaults, renderForm, syncBadFields, downloadCsv, renderWarningsAndSource, sanitize, resolveOptProfile, failRes } = DerivForm;

  const CONTRACT_OPTS = [
    ["VN30F", "VN30F — HĐTL chỉ số VN30 (100.000đ/điểm, ±7%)"],
    ["VN100F", "VN100F — HĐTL chỉ số VN100 (100.000đ/điểm, ±7%)"],
    ["VGB5", "VGB 5Y — HĐTL TPCP 5 năm (×10.000, ±3%, ngày 15)"],
    ["VGB10", "VGB 10Y — HĐTL TPCP 10 năm (×10.000, ±3%, ngày 25)"],
  ];
  const isBond = v => v.contract === "VGB5" || v.contract === "VGB10";
  const imDefaultFor = (vals, profile) => isBond(vals) ? specOf(vals.contract).defaultIm : (profile && Number.isFinite(profile.derivImRate) ? profile.derivImRate : 0.17);
  const resolveIm = (vals, profile) => (vals.imRate === "" || vals.imRate == null ? imDefaultFor(vals, profile) : vals.imRate);

  const mtmSpec = {
    id: "dv-futures-mtm",
    title: "Lãi lỗ HĐTL theo ngày (VM)",
    kw: "vn30f vn100f vgb hdtl hop dong tuong lai lai lo theo ngay vm variation margin invoice price cf",
    source: "Mẫu HĐ HNX · Quy chế bù trừ phái sinh VSDC · QĐ 1541/QĐ-BTC · NĐ 253/2026/NĐ-CP",
    docRef: "docs/tools/vn-securities-calculator.md#3.3.1",
    profileSummary: p => T("IM chỉ số {im} · Phí môi giới {f} đ/HĐ", { im: Num.pct(p.derivImRate, 0), f: Num.fmt(p.derivBrokerFee, 0) }),
    fields: [
      { k: "contract", label: "Loại hợp đồng tương lai", type: "sel", options: CONTRACT_OPTS, def: "VN30F" },
      { k: "side", label: "Vị thế", type: "sel", options: [["long", "Mua (Long)"], ["short", "Bán (Short)"]], def: "long" },
      { k: "contracts", label: "Số hợp đồng (N)", type: "num", unit: "HĐ", def: 2 },
      { k: "entryPrice", label: "Giá mở vị thế", type: "num", dynamicUnit: v => specOf(v.contract).priceUnit, def: 1200 },
      { k: "settlePrices", label: "Chuỗi giá thanh toán cuối ngày", type: "series", def: "1215.5, 1190", placeholder: "Ví dụ: 1215.5, 1190 (hoặc mỗi ngày 1 dòng)", hint: "Cách nhau bằng dấu cách, dấu phẩy + khoảng trắng, dấu chấm phẩy hoặc xuống dòng." },
      { k: "openDate", label: "Ngày mở vị thế (tuỳ chọn, gắn ngày GD)", type: "date", opt: true, def: "04/05/2026" },
      { k: "imRate", label: "Tỷ lệ ký quỹ ban đầu IM (trống = mặc định)", type: "pct", opt: true, def: "", dynamicDefault: imDefaultFor },
      { k: "brokerFee", label: "Phí môi giới CTCK (trống = ⚙ Tham số)", type: "num", unit: "đ/HĐ", opt: true, def: "", profileKey: "derivBrokerFee" },
      { k: "taxRate", label: "Thuế suất TNCN chuyển nhượng", type: "pct", def: 0.1 },
      { k: "taxImFactor", label: "Hệ số thuế theo IM (mặc định 0,5 = r_IM/2)", type: "num", rate: true, def: 0.5 },
      { k: "fsp", label: "Giá thanh toán cuối cùng FSP (giao hàng VGB, tuỳ chọn)", type: "num", unit: "đ", opt: true, def: "", showWhen: isBond },
      { k: "cf", label: "Hệ số chuyển đổi CF (giao hàng VGB)", type: "num", rate: true, opt: true, def: 1.0425, showWhen: v => isBond(v) && String(v.fsp ?? "").trim() !== "" },
      { k: "aiPerContract", label: "Lãi dồn tích / 1 HĐ (giao hàng VGB)", type: "num", unit: "đ", opt: true, def: 25000000, showWhen: v => isBond(v) && String(v.fsp ?? "").trim() !== "" },
    ],
    defaults: () => defaults(mtmSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, mtmSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(mtmSpec, raw),
    run(vals, ctx) {
      const profile = (ctx && ctx.profile) || SecApp.profile();
      const r = DerivFutures.dailyMtm({
        contract: vals.contract, side: vals.side, contracts: vals.contracts, entryPrice: vals.entryPrice,
        settlePrices: vals.settlePrices, openDate: vals.openDate,
        imRate: resolveIm(vals, profile),
        brokerFee: resolveOptProfile(vals.brokerFee, profile, "derivBrokerFee", 1000),
        taxRate: vals.taxRate, taxImFactor: vals.taxImFactor,
        fsp: vals.fsp, cf: vals.cf, aiPerContract: vals.aiPerContract,
      });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        R("Lãi / lỗ vị thế luỹ kế (VM)", v.cumVm, 0, "đ"),
        R("Ký quỹ ban đầu (IM)", v.initialMargin, 0, "đ"),
        RP("Tỷ suất VM trên IM", v.returnOnIm, 2),
        R("Lãi / lỗ ròng ước tính (sau phí & thuế)", v.netAfterCost, 0, "đ"),
        R("Tổng phí & thuế dự kiến cả vòng", v.estRoundtripCost, 0, "đ"),
        R("Phí Sở HNX (1 chiều)", v.hnxFeeOneSide, 0, "đ"),
        R("Phí QL vị thế VSDC / ngày", v.vsdcFeePerDay, 0, "đ"),
        R("Thuế TNCN chiều mở", v.taxOpen, 0, "đ"),
      ];
      if (v.invoice) {
        results.push(
          R("Giá trị giao hàng (Invoice Price / 1 HĐ)", v.invoice.perContract, 0, "đ"),
          R("Tổng giá trị giao hàng (N HĐ)", v.invoice.total, 0, "đ"),
        );
      }
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v, meta: T("✔ {n} phiên", { n: v.rows.length }) };
    },
    renderExtra(box, res) {
      syncBadFields(mtmSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.rows && res.extra.rows.length) {
        const bar = document.createElement("div"); bar.className = "dv-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Bảng lãi / lỗ điều chỉnh theo ngày (Mark-to-Market)");
        const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Tải CSV");
        csvBtn.onclick = () => downloadCsv(
          "futures-daily-mtm.csv",
          [T("Phiên"), T("Ngày GD"), T("Giá TT cuối ngày"), T("Chênh lệch"), T("VM trong ngày (đ)"), T("VM luỹ kế (đ)"), T("IM cuối ngày (đ)")],
          res.extra.rows.map(x => [x.day, x.date, x.price, x.diff, x.vm, x.cumVm, x.eodIm])
        );
        bar.append(h3, csvBtn);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["Phiên", "Ngày GD", "Giá TT", "Chênh lệch", "VM ngày (đ)", "VM luỹ kế (đ)", "IM cuối ngày (đ)"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        for (const x of res.extra.rows) {
          const tr = document.createElement("tr");
          const cells = [
            [x.day, ""], [x.date || "—", "l"], [Num.fmt(x.price, 2), ""],
            [(x.diff > 0 ? "+" : "") + Num.fmt(x.diff, 2), ""],
            [(x.vm > 0 ? "+" : "") + Num.fmt(x.vm, 0), ""],
            [(x.cumVm > 0 ? "+" : "") + Num.fmt(x.cumVm, 0), ""],
            [Num.fmt(x.eodIm, 0), ""],
          ];
          for (const [txt, cls] of cells) { const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td); }
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);
        if (typeof DerivAdvanced !== "undefined" && res.extra.entryPrice > 0) {
          const v = res.extra, sign = v.side === "short" ? -1 : 1;
          const mult = v.spec ? v.spec.mult : 100000;
          const span = Math.max(v.entryPrice * 0.05, 10);
          const pts = [];
          for (let i = 0; i <= 20; i++) {
            const px = v.entryPrice - span + (2 * span * i) / 20;
            pts.push({ x: px, y: (px - v.entryPrice) * mult * v.contracts * sign });
          }
          const chart = document.createElement("div"); chart.className = "chart-box";
          const ch = document.createElement("h3"); ch.textContent = T("Biểu đồ lãi / lỗ vị thế HĐTL theo giá thanh toán (đ)");
          const cw = document.createElement("div");
          cw.innerHTML = DerivAdvanced.buildPayoffSvg({ points: pts, breakevenX: v.entryPrice, xLabel: v.spec ? T(v.spec.priceUnit) : "", yLabel: "VM" });
          chart.append(ch, cw); box.append(chart);
        }
      }
      renderWarningsAndSource(box, res, mtmSpec);
    },
  };

  const marginSpec = {
    id: "dv-futures-margin",
    title: "Ký quỹ phái sinh & tỷ lệ TSKQ",
    kw: "vn30f ky quy phai sinh tskq ty le su dung im vsdc canh bao 80% 90% 100% so hop dong toi da",
    source: "Quy chế bù trừ thanh toán phái sinh VSDC · QĐ 1541/QĐ-BTC · NĐ 253/2026/NĐ-CP",
    docRef: "docs/tools/vn-securities-calculator.md#3.3.1",
    profileSummary: p => T("IM chỉ số {im} · Phí môi giới {f} đ/HĐ", { im: Num.pct(p.derivImRate, 0), f: Num.fmt(p.derivBrokerFee, 0) }),
    fields: [
      { k: "contract", label: "Loại hợp đồng tương lai", type: "sel", options: CONTRACT_OPTS, def: "VN30F" },
      { k: "price", label: "Giá HĐTL hiện tại", type: "num", dynamicUnit: v => specOf(v.contract).priceUnit, def: 1300 },
      { k: "contracts", label: "Số hợp đồng mở (N)", type: "num", unit: "HĐ", def: 5 },
      { k: "imRate", label: "Tỷ lệ ký quỹ ban đầu IM (trống = mặc định)", type: "pct", opt: true, def: "", dynamicDefault: imDefaultFor },
      { k: "collateral", label: "Tài sản ký quỹ hợp lệ (TSKQ)", type: "num", unit: "đ", def: 125000000 },
      { k: "warn1", label: "Ngưỡng cảnh báo mức 1 VSDC", type: "pct", def: 80 },
      { k: "warn2", label: "Ngưỡng cảnh báo mức 2 VSDC", type: "pct", def: 90 },
      { k: "stopLevel", label: "Ngưỡng đình chỉ mở mới VSDC", type: "pct", def: 100 },
      { k: "forceLevel", label: "Ngưỡng xử lý vị thế CTCK (tuỳ chọn)", type: "pct", opt: true, def: 95 },
      { k: "targetUsage", label: "Tỷ lệ sử dụng mục tiêu (tính nộp bổ sung & HĐ tối đa)", type: "pct", def: 80 },
      { k: "brokerFee", label: "Phí môi giới CTCK (trống = ⚙ Tham số)", type: "num", unit: "đ/HĐ", opt: true, def: "", profileKey: "derivBrokerFee" },
      { k: "taxRate", label: "Thuế suất TNCN chuyển nhượng", type: "pct", def: 0.1 },
      { k: "taxImFactor", label: "Hệ số thuế theo IM (mặc định 0,5 = r_IM/2)", type: "num", rate: true, def: 0.5 },
    ],
    defaults: () => defaults(marginSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, marginSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(marginSpec, raw),
    run(vals, ctx) {
      const profile = (ctx && ctx.profile) || SecApp.profile();
      const r = DerivFutures.marginUsage({
        contract: vals.contract, price: vals.price, contracts: vals.contracts,
        imRate: resolveIm(vals, profile), collateral: vals.collateral,
        warn1: vals.warn1, warn2: vals.warn2, stopLevel: vals.stopLevel,
        forceLevel: vals.forceLevel, targetUsage: vals.targetUsage,
        brokerFee: resolveOptProfile(vals.brokerFee, profile, "derivBrokerFee", 1000),
        taxRate: vals.taxRate, taxImFactor: vals.taxImFactor,
      });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        RP("Tỷ lệ sử dụng TSKQ", v.usage, 2),
        RT("Trạng thái VSDC", v.levelLabel),
        R("Ký quỹ ban đầu yêu cầu (IM)", v.requiredIm, 0, "đ"),
        R("Ký quỹ / 1 hợp đồng", v.imPerContract, 0, "đ"),
        R("Số HĐ tối đa tại mức mục tiêu", v.maxAtTarget, 0, "HĐ"),
        R("Số HĐ tối đa tuyệt đối (100% TSKQ)", v.maxAtStop, 0, "HĐ"),
        R("Tiền cần nộp bổ sung về mục tiêu", v.topUpToTarget, 0, "đ"),
        R("Thuế TNCN 1 chiều", v.taxOneSide, 0, "đ"),
        R("Phí Sở HNX (1 chiều)", v.hnxFee, 0, "đ"),
        R("Phí QL vị thế VSDC / ngày", v.vsdcFeePerDay, 0, "đ"),
      ];
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v, meta: v.levelLabel };
    },
    renderExtra(box, res) {
      syncBadFields(marginSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.ladder && res.extra.ladder.length) {
        const bar = document.createElement("div"); bar.className = "dv-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Mức sử dụng TSKQ theo số hợp đồng");
        bar.append(h3);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["Số HĐ", "Ký quỹ IM (đ)", "Tỷ lệ sử dụng", "Mức VSDC"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        const badgeText = st => st === "stop" ? T("Mức 3") : st === "warn2" ? T("Mức 2") : st === "warn1" ? T("Mức 1") : T("An toàn");
        for (const row of res.extra.ladder) {
          const tr = document.createElement("tr");
          if (row.current) tr.className = "dv-cur";
          for (const txt of [Num.fmt(row.n, 0), Num.fmt(row.req, 0), Num.pct(row.usage, 2)]) {
            const td = document.createElement("td"); td.textContent = txt; tr.append(td);
          }
          const tdB = document.createElement("td"); tdB.className = "l";
          const sp = document.createElement("span"); sp.className = "dv-badge " + row.status; sp.textContent = badgeText(row.status);
          tdB.append(sp); tr.append(tdB);
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);
      }
      renderWarningsAndSource(box, res, marginSpec);
    },
  };

  const basisSpec = {
    id: "dv-futures-basis-expiry",
    title: "Basis, giá lý thuyết, đáo hạn & FSP",
    kw: "basis gia ly thuyet cost of carry ngay dao han thu nam tuan 3 fsp vn30f vn100f vgb",
    source: "Mẫu HĐ HNX · Quy chế bù trừ VSDC · Lịch nghỉ sàn 2025–2027 · Cost-of-carry",
    docRef: "docs/tools/vn-securities-calculator.md#3.3.1",
    fields: [
      { k: "contract", label: "Loại hợp đồng tương lai", type: "sel", options: CONTRACT_OPTS, def: "VN30F" },
      { k: "timeMode", label: "Cách xác định thời gian đến đáo hạn", type: "sel", options: [["dates", "Theo ngày định giá & tháng đáo hạn (tự tra lịch sàn)"], ["days", "Nhập trực tiếp số ngày lịch"]], def: "dates" },
      { k: "valuationDate", label: "Ngày định giá", type: "date", def: "05/01/2026", showWhen: v => v.timeMode !== "days" },
      { k: "expiryMonth", label: "Tháng đáo hạn (MM/YYYY)", type: "text", def: "02/2026", placeholder: "MM/YYYY hoặc YYYY-MM" },
      { k: "days", label: "Số ngày lịch đến đáo hạn", type: "num", unit: "ngày", def: 45, showWhen: v => v.timeMode === "days" },
      { k: "spot", label: "Giá giao ngay / chỉ số cơ sở (S)", type: "num", dynamicUnit: v => specOf(v.contract).priceUnit, def: 1300 },
      { k: "marketFutures", label: "Giá HĐTL thị trường (F)", type: "num", dynamicUnit: v => specOf(v.contract).priceUnit, def: 1308 },
      { k: "rate", label: "Lãi suất phi rủi ro / tài trợ (r / năm)", type: "pct", def: 5 },
      { k: "divYield", label: "Lợi suất cổ tức dự kiến (q / năm)", type: "pct", def: 2, showWhen: v => !isBond(v) },
      { k: "cf", label: "Hệ số chuyển đổi CF (VGB)", type: "num", rate: true, def: 1, showWhen: isBond },
      { k: "coupon", label: "Coupon nhận trước đáo hạn (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: 0, showWhen: isBond },
      { k: "couponDays", label: "Số ngày từ định giá đến ngày nhận coupon", type: "num", unit: "ngày", opt: true, def: 0, showWhen: v => isBond(v) && v.coupon > 0 },
      { k: "fspContinuous", label: "Chuỗi chỉ số 15p liên tục cuối ngày đáo hạn (tính FSP, tuỳ chọn)", type: "series", opt: true, def: "", placeholder: "≥ 7 mức chỉ số (bỏ 3 cao nhất & 3 thấp nhất)", showWhen: v => !isBond(v) },
      { k: "fspAtc", label: "Chỉ số đóng cửa ATC (ghép tính FSP, tuỳ chọn)", type: "num", unit: "điểm", opt: true, def: "", showWhen: v => !isBond(v) && String(v.fspContinuous ?? "").trim() !== "" },
    ],
    defaults: () => defaults(basisSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, basisSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(basisSpec, raw),
    run(vals) {
      const r = DerivBasis.basisAndFairValue({
        contract: vals.contract, timeMode: vals.timeMode, valuationDate: vals.valuationDate,
        expiryMonth: vals.expiryMonth, days: vals.days, spot: vals.spot, marketFutures: vals.marketFutures,
        rate: vals.rate, divYield: vals.divYield, cf: vals.cf, coupon: vals.coupon, couponDays: vals.couponDays,
        fspContinuous: vals.fspContinuous, fspAtc: vals.fspAtc,
      });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        R("Basis (F − S)", v.basisFMinusS, 2, v.spec.priceUnit),
        ...(v.spec.kind === "index"
          ? [R("Giá lý thuyết F* (gộp liên tục)", v.fairCont, 2, v.spec.priceUnit), R("Giá lý thuyết F* (lãi đơn)", v.fairSimple, 2, v.spec.priceUnit)]
          : [R("Giá lý thuyết HĐTL TPCP (F*)", v.fairBond, 2, v.spec.priceUnit)]),
        R("Chênh lệch định giá (F − F*)", v.mispricing, 2, v.spec.priceUnit),
        R("Basis đảo (S − F)", v.basisSMinusF, 2, v.spec.priceUnit),
        RP("Basis (% theo S)", v.basisPct, 3),
        R("Số ngày đến đáo hạn", v.days, 0, "ngày"),
      ];
      if (v.tradingDaysLeft != null) results.push(R("Số phiên giao dịch còn lại", v.tradingDaysLeft, 0, "phiên"));
      if (v.expiryInfo) {
        results.push(
          RT("Ngày giao dịch cuối cùng (Đáo hạn)", toVn(v.expiryInfo.expiryJd) + (v.expiryInfo.shifted ? " (" + T("đã lùi ngày nghỉ") + ")" : "")),
          RT("Ngày thanh toán cuối cùng", toVn(v.expiryInfo.finalSettleJd)),
        );
      }
      if (v.fspResult) results.push(R("Giá thanh toán cuối cùng (FSP)", v.fspResult.fsp, 2, "điểm"));
      const meta = v.expiryInfo ? T("✔ Đáo hạn {d}", { d: toVn(v.expiryInfo.expiryJd) }) : "";
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v, meta };
    },
    renderExtra(box, res) {
      syncBadFields(basisSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.schedule && res.extra.schedule.length) {
        const bar = document.createElement("div"); bar.className = "dv-tbl-bar";
        const h3 = document.createElement("h3");
        h3.textContent = T("Lịch ngày đáo hạn {c} năm {y}", { c: res.extra.spec.code, y: res.extra.schedule[0].year });
        bar.append(h3);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["Kỳ hạn", "Ngày gốc", "Đáo hạn (GD cuối)", "Thanh toán cuối", "Ghi chú"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        const activeMo = res.extra.expiryInfo ? res.extra.expiryInfo.month : null;
        for (const item of res.extra.schedule) {
          const tr = document.createElement("tr");
          if (item.month === activeMo) tr.className = "dv-cur";
          else if (item.shifted) tr.className = "dv-shift";
          const note = item.shifted ? T("Lùi vì {r}", { r: T(item.shiftReason) }) : item.estimated ? T("Dự kiến*") : "—";
          const cells = [
            [`${String(item.month).padStart(2, "0")}/${item.year}`, "l"],
            [toVn(item.rawJd), "l"], [toVn(item.expiryJd), "l"], [toVn(item.finalSettleJd), "l"], [note, "l"],
          ];
          for (const [txt, cls] of cells) { const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td); }
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);
      }
      renderWarningsAndSource(box, res, basisSpec);
    },
  };

  return { specs: [mtmSpec, marginSpec, basisSpec] };
})();

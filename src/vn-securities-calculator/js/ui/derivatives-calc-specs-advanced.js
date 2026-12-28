// Derivatives tab calculators (7–8): VGB Conversion Factor (CF) & CTD comparison, and Beta Hedging with VN30F / VN100F.
const DerivCalcsAdvanced = (() => {
  const { defaults, renderForm, syncBadFields, renderWarningsAndSource, sanitize, resolveOptProfile, failRes } = DerivForm;

  const cfCtdSpec = {
    id: "dv-vgb-cf-ctd",
    title: "VGB: Hệ số CF & chọn mã CTD",
    kw: "vgb cf conversion factor he so chuyen doi ctd cheapest to deliver tpcp hdtl",
    source: "Mẫu HĐTL TPCP 5Y/10Y HNX (coupon chuẩn 5,0%/năm) · Chuẩn giao nhận vật chất VSDC",
    docRef: "docs/tools/vn-securities-calculator.md#3.3.1",
    fields: [
      { k: "futuresPrice", label: "Giá HĐTL TPCP (mệnh giá 100.000đ)", type: "num", unit: "đ", def: 105500 },
      { k: "notionalYield", label: "Lãi suất danh nghĩa chuẩn (HNX = 5%)", type: "pct", def: 5 },
      { k: "repoRate", label: "Lãi suất repo tài trợ (/năm)", type: "pct", def: 4 },
      { k: "daysToDelivery", label: "Số ngày đến ngày giao nhận", type: "num", unit: "ngày", def: 45 },
      { k: "bondsText", label: "Danh sách TPCP đủ điều kiện (Mã, Coupon%, Năm còn lại, Giá sạch)", type: "series", table: true, def: "GB05A, 5.5, 4.8, 109800\nGB05B, 4.5, 5.2, 103200\nGB05C, 6.2, 4.5, 112600", placeholder: "Mỗi dòng: Mã TP, Coupon%, Kỳ hạn còn lại (năm), Giá sạch (đ)" },
    ],
    defaults: () => defaults(cfCtdSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, cfCtdSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(cfCtdSpec, raw),
    run(vals) {
      const r = DerivAdvanced.ctdComparison(vals);
      if (r.error) return failRes(r.badField, r.error);
      const { ctd, rows } = r.value;
      const results = [
        RT("Mã rẻ nhất giao nhận (CTD)", `${ctd.code} (CF = ${Num.fmt(ctd.cf, 4)})`),
        R("Net Basis mã CTD", ctd.netBasis, 0, "đ"),
        R("Gross Basis mã CTD", ctd.grossBasis, 0, "đ"),
        RP("Implied Repo mã CTD", ctd.impliedRepo, 2),
        R("Giá quy đổi (F × CF)", ctd.invoice, 0, "đ"),
      ];
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: { rows, ctd }, meta: T("✔ CTD: {c}", { c: ctd.code }) };
    },
    renderExtra(box, res) {
      syncBadFields(cfCtdSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.rows && res.extra.rows.length) {
        const bar = document.createElement("div"); bar.className = "dv-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("So sánh CF, Basis & Implied Repo giữa các mã TPCP");
        bar.append(h3);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["Mã TP", "Coupon", "Năm", "Giá sạch", "CF", "F×CF", "Gross Basis", "Net Basis", "Implied Repo"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        for (const row of res.extra.rows) {
          const tr = document.createElement("tr");
          if (row.code === res.extra.ctd.code) tr.className = "dv-cur";
          for (const [txt, cls] of [
            [row.code + (row.code === res.extra.ctd.code ? " ★" : ""), "l"],
            [Num.pct(row.couponRate, 2), ""], [Num.fmt(row.yrs, 2), ""], [Num.fmt(row.clean, 0), ""],
            [Num.fmt(row.cf, 4), ""], [Num.fmt(row.invoice, 0), ""], [Num.fmt(row.grossBasis, 0), ""],
            [Num.fmt(row.netBasis, 0), ""], [Num.pct(row.impliedRepo, 2), ""],
          ]) {
            const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td);
          }
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);
      }
      renderWarningsAndSource(box, res, cfCtdSpec);
    },
  };

  const betaHedgeSpec = {
    id: "dv-beta-hedge",
    title: "Phòng vệ Beta bằng HĐTL",
    kw: "beta hedge phong ve danh muc vn30f vn100f so hop dong short im",
    source: "Chuẩn phòng vệ rủi ro danh mục (Hull) · Mẫu HĐTL chỉ số HNX",
    docRef: "docs/tools/vn-securities-calculator.md#3.3.1",
    profileSummary: p => T("IM chỉ số = {im}", { im: Num.pct(p.derivImRate, 0) }),
    fields: [
      { k: "contract", label: "Hợp đồng tương lai phòng vệ", type: "sel", options: [["VN30F", "VN30F (100.000đ/điểm)"], ["VN100F", "VN100F (100.000đ/điểm)"]], def: "VN30F" },
      { k: "portfolioValue", label: "Giá trị danh mục cổ phiếu (V)", type: "num", unit: "đ", def: 2000000000 },
      { k: "portfolioBeta", label: "Beta hiện tại của danh mục (β_P)", type: "num", rate: true, def: 1.25 },
      { k: "targetBeta", label: "Beta mục tiêu (0 = phòng vệ toàn phần)", type: "num", rate: true, def: 0 },
      { k: "futuresPrice", label: "Điểm HĐTL hiện tại (F)", type: "num", unit: "điểm", def: 1300 },
      { k: "imRate", label: "Tỷ lệ ký quỹ ban đầu IM (trống = ⚙ Tham số)", type: "pct", opt: true, def: "", profileKey: "derivImRate" },
    ],
    defaults: () => defaults(betaHedgeSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, betaHedgeSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(betaHedgeSpec, raw),
    run(vals, ctx) {
      const profile = (ctx && ctx.profile) || SecApp.profile();
      const imRate = resolveOptProfile(vals.imRate, profile, "derivImRate", 0.17);
      const r = DerivAdvanced.betaHedge({ ...vals, imRate });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const actLabel = v.action === "SHORT" ? T("BÁN (Short) {n} HĐ", { n: v.absContracts })
        : v.action === "LONG" ? T("MUA (Long) {n} HĐ", { n: v.absContracts })
        : T("Không cần giao dịch");
      const results = [
        RT("Hành động đề xuất", actLabel),
        R("Số HĐ lý thuyết chưa làm tròn", v.exactContracts, 2, "HĐ"),
        R("Ký quỹ ban đầu IM cần chuẩn bị", v.imRequired, 0, "đ"),
        R("Beta danh mục sau phòng vệ", v.achievedBeta, 3),
        R("Quy mô danh nghĩa 1 HĐ", v.notionalPerContract, 0, "đ"),
      ];
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, meta: `✔ ${actLabel}` };
    },
    renderExtra(box, res) {
      syncBadFields(betaHedgeSpec, res.badFields, res.fieldErrors, res.meta);
      renderWarningsAndSource(box, res, betaHedgeSpec);
    },
  };

  return { specs: [cfCtdSpec, betaHedgeSpec] };
})();

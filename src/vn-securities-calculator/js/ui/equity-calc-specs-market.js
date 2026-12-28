// Equity tab calculators (4–6): Ex-Rights Price Adjustment, Exchange Limits/Tick Check, and Margin Call / Force Sell.
const EquityCalcsMarket = (() => {
  const { toVn } = EquityFeesWac;
  const { defaults, renderForm, syncBadFields, renderWarningsAndSource, sanitize, resolveOptProfile, failRes } = EquityForm;
  const EXCH_OPTS = [["HOSE", "HOSE (±7%)"], ["HNX", "HNX (±10%)"], ["UPCOM", "UPCoM (±15%)"]];

  const exRightsSpec = {
    id: "eq-ex-rights",
    title: "Điều chỉnh giá ngày GDKHQ",
    kw: "gdkhq dieu chinh gia quyen mua co tuc co phieu thuong tach gop ex-rights cw chung quyen gia thuc hien ty le chuyen doi",
    source: "Quy chế giao dịch niêm yết VNX/HOSE/HNX (KRX 05/05/2025)",
    docRef: "docs/tools/vn-securities-calculator.md#3.2",
    fields: [
      { k: "mode", label: "Loại sự kiện quyền", type: "sel", options: [["rights", "Cổ tức tiền · CP thưởng · Quyền mua"], ["split", "Tách / gộp cổ phiếu"]], def: "rights" },
      { k: "exch", label: "Sàn giao dịch", type: "sel", options: EXCH_OPTS, def: "HOSE" },
      { k: "prevClose", label: "Giá đóng cửa phiên trước GDKHQ", type: "num", unit: "đ", def: 81000 },
      { k: "cashDiv", label: "Cổ tức tiền mặt / CP", type: "num", unit: "đ", def: 1000, showWhen: v => v.mode !== "split", hint: "Ví dụ cổ tức 7,5% mệnh giá 10.000đ ⇒ nhập 750." },
      { k: "stockDiv", label: "Tỷ lệ cổ tức cổ phiếu (s = b/a)", type: "num", rate: true, def: 0, showWhen: v => v.mode !== "split" },
      { k: "bonusRatio", label: "Tỷ lệ cổ phiếu thưởng (t = b/a)", type: "num", rate: true, def: 0.2, showWhen: v => v.mode !== "split", hint: "Sở hữu a được b CP ⇒ nhập b/a (vd 10:2 ⇒ 0,2; 2:1 ⇒ 0,5)." },
      { k: "rightsRatio", label: "Tỷ lệ quyền mua (r = b/a)", type: "num", rate: true, def: 0.8, showWhen: v => v.mode !== "split" },
      { k: "issuePrice", label: "Giá phát hành quyền mua (P_R)", type: "num", unit: "đ", def: 30000, showWhen: v => v.mode !== "split" },
      { k: "splitOld", label: "Số cổ phiếu cũ (tách/gộp)", type: "num", rate: true, def: 1, showWhen: v => v.mode === "split" },
      { k: "splitNew", label: "Số cổ phiếu mới sau tách/gộp", type: "num", rate: true, def: 2, showWhen: v => v.mode === "split" },
      { k: "roundToTick", label: "Làm tròn về bước giá khi tính trần/sàn", type: "sel", options: [["yes", "Có — làm tròn bước giá gần nhất"], ["no", "Không — dùng giá thô chưa làm tròn"]], def: "yes" },
      { k: "heldQty", label: "Số CP nắm giữ tại ngày ĐKCC (tuỳ chọn)", type: "num", unit: "CP", opt: true, def: "", showWhen: v => v.mode !== "split" },
      { k: "recordDate", label: "Ngày đăng ký cuối cùng (tuỳ chọn)", type: "date", opt: true, def: "" },
      { k: "cwList", label: "Chứng quyền trên cổ phiếu này (tuỳ chọn, HOSE)", type: "multiline", opt: true, def: "", showWhen: v => v.exch === "HOSE", placeholder: "Mỗi dòng: Mã CW, K cũ, tỷ lệ cũ (hoặc dán từ Excel có tiêu đề)", hint: "Để trống nếu không tính CW. K và tỷ lệ nhận số lẻ (nhập tiếp cột chính xác nếu có 2 sự kiện liên tiếp)." },
    ],
    defaults: () => defaults(exRightsSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, exRightsSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(exRightsSpec, raw),
    run(vals) {
      const r = EquityActions.exRights({
        mode: vals.mode, exch: vals.exch, prevClose: vals.prevClose,
        cashDiv: vals.cashDiv, stockDiv: vals.stockDiv, bonusRatio: vals.bonusRatio,
        rightsRatio: vals.rightsRatio, issuePrice: vals.issuePrice,
        splitOld: vals.splitOld, splitNew: vals.splitNew,
        roundToTick: vals.roundToTick !== "no",
        heldQty: vals.heldQty === "" ? null : vals.heldQty,
        recordDate: vals.recordDate,
      });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = vals.roundToTick === "no"
        ? [
            R("Giá điều chỉnh thô (chưa làm tròn)", v.rawAdj, 2, "đ"),
            R("Giá tham chiếu điều chỉnh (làm tròn bước giá)", v.roundedAdj, 0, "đ"),
            R("Giá trần phiên GDKHQ", v.limits.ceil, 0, "đ"),
            R("Giá sàn phiên GDKHQ", v.limits.floor, 0, "đ"),
          ]
        : [
            R("Giá tham chiếu điều chỉnh (làm tròn bước giá)", v.roundedAdj, 0, "đ"),
            R("Giá điều chỉnh thô (chưa làm tròn)", v.rawAdj, 2, "đ"),
            R("Giá trần phiên GDKHQ", v.limits.ceil, 0, "đ"),
            R("Giá sàn phiên GDKHQ", v.limits.floor, 0, "đ"),
          ];
      if (v.rightPerNew != null) {
        results.push(
          R("Giá trị quyền (theo 1 CP mới)", v.rightPerNew, 2, "đ"),
          R("Giá trị quyền (theo 1 CP cũ)", v.rightPerOld, 2, "đ"),
        );
      }
      if (v.dates && v.dates.exDateJd) {
        results.push(
          RT("Ngày GDKHQ", toVn(v.dates.exDateJd)),
          RT("Ngày GD cuối cùng còn hưởng quyền", toVn(v.dates.lastCumJd)),
        );
      }
      if (v.entitlement) {
        const e = v.entitlement;
        results.push(
          R("Cổ tức tiền sau thuế 5%", e.cashNet, 0, "đ"),
          R("CP thưởng / cổ tức nhận được", e.newStockInt, 0, "CP"),
          R("CP được mua thêm theo quyền", e.buyRightsInt, 0, "CP"),
          R("Tiền cần nộp mua phát hành thêm", e.buyPay, 0, "đ"),
        );
      }
      let cwAdjust = null;
      const steps = [...r.steps], formula = [...r.formula], warnings = [...r.warnings];
      if (vals.exch === "HOSE" && String(vals.cwList || "").trim()) {
        const cwRes = CwAdjust.adjustList({
          text: vals.cwList, refBefore: vals.prevClose, refAfter: v.roundedAdj,
          mode: vals.mode, roundToTick: vals.roundToTick !== "no",
        });
        if (cwRes.error) return failRes("cwList", cwRes.error);
        if (cwRes.rows.length) {
          cwAdjust = cwRes;
          steps.push(...cwRes.steps);
          formula.push(...cwRes.formula);
          warnings.push(...cwRes.warnings);
        }
      }
      return { results, steps, formula, errors: [], warnings, badFields: [], fieldErrors: {}, extra: cwAdjust ? { cwAdjust } : null };
    },
    renderExtra(box, res) {
      syncBadFields(exRightsSpec, res.badFields, res.fieldErrors, "");
      if (res.extra && res.extra.cwAdjust && res.extra.cwAdjust.rows.length) {
        const cw = res.extra.cwAdjust;
        const bar = document.createElement("div"); bar.className = "eq-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Điều chỉnh chứng quyền theo ngày GDKHQ (QĐ 34/QĐ-SGDHCM)");
        const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Xuất CSV");
        const headers = ["Mã CW", "K cũ", "K mới (đ)", "K chính xác (đ)", "Tỷ lệ cũ", "Tỷ lệ mới", "Tỷ lệ chính xác"];
        const csvRows = () => cw.rows.map(x => [x.symbol, x.oldStrike, x.strike, x.strikeExact, x.oldRatio, x.ratio, x.ratioExact]);
        csvBtn.onclick = () => EquityForm.downloadCsv("cw-adjustment.csv", headers.map(T), csvRows());
        bar.append(h3, csvBtn);
        const fNote = document.createElement("div"); fNote.className = "eq-cw-factor";
        fNote.textContent = `${T("Hệ số điều chỉnh CW (ref sau / ref trước)")}: ${Num.fmt(cw.factor, 8)}`;
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of headers) { const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th); }
        for (const x of cw.rows) {
          const tr = document.createElement("tr");
          const cells = [
            [x.symbol, "l"],
            [Num.fmt(x.oldStrike, 4), ""],
            [Num.fmt(x.strike, 0), "eq-cw-hi"],
            [Num.fmt(x.strikeExact, 4), ""],
            [Num.fmt(x.oldRatio, 4), ""],
            [Num.fmt(x.ratio, 4), "eq-cw-hi"],
            [Num.fmt(x.ratioExact, 6), ""],
          ];
          for (const [txt, cls] of cells) { const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td); }
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, fNote, wrap);
      }
      renderWarningsAndSource(box, res, exRightsSpec);
    },
  };

  const priceLimitsSpec = {
    id: "eq-price-limits",
    title: "Trần · sàn · bước giá",
    kw: "tran san buoc gia bien do hose hnx upcom tick limit krx",
    source: "Bộ 5 Quy chế nghiệp vụ VNX cho KRX (05/05/2025)",
    docRef: "docs/tools/vn-securities-calculator.md#3.2",
    fields: [
      { k: "exch", label: "Sàn giao dịch", type: "sel", options: EXCH_OPTS, def: "HOSE" },
      { k: "kind", label: "Loại chứng khoán", type: "sel", options: [["stock", "Cổ phiếu / CCQ đóng"], ["etf", "ETF / Chứng quyền (HOSE bước 10đ)"]], def: "stock" },
      { k: "session", label: "Loại phiên giao dịch", type: "sel", options: [["normal", "Phiên thường (±7% / ±10% / ±15%)"], ["first", "Ngày GD đầu tiên / nghỉ > 25 phiên (±20% / ±30% / ±40%)"]], def: "normal" },
      { k: "ref", label: "Giá tham chiếu", type: "num", unit: "đ", def: 78800 },
      { k: "orderMethod", label: "Phương thức đặt lệnh", type: "sel", options: [["match", "Khớp lệnh (theo bước giá sàn)"], ["putthrough", "Thỏa thuận (bước giá 1đ)"]], def: "match" },
      { k: "orderPrice", label: "Giá đặt kiểm tra (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: "", placeholder: "Để trống nếu chỉ xem trần/sàn" },
    ],
    defaults: () => defaults(priceLimitsSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, priceLimitsSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(priceLimitsSpec, raw),
    run(vals) {
      const r = EquityActions.priceLimits({
        exch: vals.exch, kind: vals.kind, firstDay: vals.session === "first",
        ref: vals.ref, orderMethod: vals.orderMethod, orderPrice: vals.orderPrice,
      });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        R("Giá trần", v.ceil, 0, "đ"),
        R("Giá sàn", v.floor, 0, "đ"),
        R("Bước giá tại giá tham chiếu", v.refTick, 0, "đ"),
        RP("Biên độ dao động (±)", v.b, 0),
        R("Trần chưa làm tròn", v.rawC, 2, "đ"),
        R("Sàn chưa làm tròn", v.rawF, 2, "đ"),
      ];
      if (v.check) results.push(RT("Kiểm tra giá đặt", T("✔ Hợp lệ (bước {t} đ)", { t: Num.fmt(v.check.opTick, 0) })));
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, meta: T("✔ [{f} – {c}]", { f: Num.fmt(v.floor, 0), c: Num.fmt(v.ceil, 0) }) };
    },
    renderExtra(box, res) {
      syncBadFields(priceLimitsSpec, res.badFields, res.fieldErrors, res.meta);
      renderWarningsAndSource(box, res, priceLimitsSpec);
    },
  };

  const marginSpec = {
    id: "eq-margin",
    title: "Ký quỹ: sức mua, call, force sell",
    kw: "margin ky quy call force sell rtt suc mua nop bo sung giai chap imr mmr",
    source: "QĐ 87/QĐ-UBCK · QĐ 1205/QĐ-UBCK · Tham số CTCK",
    docRef: "docs/tools/vn-securities-calculator.md#3.2",
    profileSummary: p => T("IMR {im} · MMR {mm} · Force {fs}", { im: Num.pct(p.marginImr, 0), mm: Num.pct(p.marginMmr, 0), fs: Num.pct(p.marginForceSell, 0) }),
    fields: [
      { k: "quantity", label: "Số cổ phiếu nắm giữ", type: "num", unit: "CP", def: 2000 },
      { k: "debtMode", label: "Cách xác định dư nợ", type: "sel", options: [["auto", "Tính từ giá mua & IMR"], ["manual", "Nhập trực tiếp dư nợ hiện tại"]], def: "auto" },
      { k: "buyPrice", label: "Giá mua ban đầu", type: "num", unit: "đ", def: 100000, showWhen: v => v.debtMode !== "manual" },
      { k: "debt", label: "Dư nợ ký quỹ hiện tại", type: "num", unit: "đ", def: 100000000, showWhen: v => v.debtMode === "manual" },
      { k: "currentPrice", label: "Giá thị trường hiện tại", type: "num", unit: "đ", def: 70000 },
      { k: "cashBalance", label: "Tiền mặt hiện có trong TK (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: 0 },
      { k: "imr", label: "Tỷ lệ ký quỹ ban đầu IMR (trống = ⚙ Tham số)", type: "pct", opt: true, def: "", profileKey: "marginImr" },
      { k: "mmr", label: "Tỷ lệ ký quỹ duy trì MMR (trống = ⚙ Tham số)", type: "pct", opt: true, def: "", profileKey: "marginMmr" },
      { k: "forceSell", label: "Ngưỡng xử lý Force sell (trống = ⚙ Tham số)", type: "pct", opt: true, def: "", profileKey: "marginForceSell" },
      { k: "loanRatio", label: "Tỷ lệ cho vay tối đa mã (tính Rtt, tuỳ chọn)", type: "pct", opt: true, def: "", placeholder: "Mặc định = 1 − IMR" },
      { k: "ceilingPrice", label: "Giá chặn định giá CTCK (tính Rtt, tuỳ chọn)", type: "num", unit: "đ", opt: true, def: "", placeholder: "Trống = không chặn giá" },
    ],
    defaults: () => defaults(marginSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, marginSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(marginSpec, raw),
    run(vals, ctx) {
      const profile = (ctx && ctx.profile) || SecApp.profile();
      const imr = resolveOptProfile(vals.imr, profile, "marginImr", 0.5);
      const mmr = resolveOptProfile(vals.mmr, profile, "marginMmr", 0.3);
      const forceSell = resolveOptProfile(vals.forceSell, profile, "marginForceSell", 0.25);
      const r = EquityActions.marginAnalysis({
        quantity: vals.quantity, debtMode: vals.debtMode, buyPrice: vals.buyPrice, debt: vals.debt,
        currentPrice: vals.currentPrice, cashBalance: vals.cashBalance === "" ? 0 : vals.cashBalance,
        imr, mmr, forceSell, loanRatio: vals.loanRatio, ceilingPrice: vals.ceilingPrice,
      });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const statusText = v.status === "force" ? T("✖ Chạm ngưỡng Force sell") : v.status === "call" ? T("⚠ Cảnh báo Call margin") : T("✔ An toàn");
      const results = [
        RP("Tỷ lệ ký quỹ thực tế (m)", v.ratio, 4),
        RT("Trạng thái tài khoản", statusText),
        R("Tài sản thực có (E)", v.equity, 0, "đ"),
        R("Giá chạm ngưỡng Call margin", v.callPrice, 2, "đ"),
        R("Giá chạm ngưỡng Force sell", v.forcePrice, 2, "đ"),
        R("Dư nợ ký quỹ (D)", v.debt, 0, "đ"),
      ];
      if (v.status !== "safe") {
        results.push(
          R("Tiền nộp bổ sung (trả nợ)", v.topUpPayDebt, 0, "đ"),
          R("Tiền nộp bổ sung (cộng tổng TS)", v.topUpAddAsset, 0, "đ"),
          R("Hoặc bán cổ phiếu để về MMR", v.sellSharesRestore, 0, "CP"),
        );
      } else {
        results.push(R("Sức mua bổ sung tối đa", v.buyingPower, 0, "đ"));
      }
      if (Number.isFinite(v.rtt)) results.push(RP("Tỷ lệ tài khoản quy đổi (Rtt)", v.rtt, 2));
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v, meta: statusText };
    },
    renderExtra(box, res) {
      syncBadFields(marginSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.scenarios) {
        const bar = document.createElement("div"); bar.className = "eq-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Bảng kịch bản biến động giá cổ phiếu");
        bar.append(h3);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["Biến động", "Giá CP (đ)", "Thị giá (đ)", "Tài sản thực có (đ)", "Tỷ lệ m", "Trạng thái"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        for (const s of res.extra.scenarios) {
          const tr = document.createElement("tr");
          if (s.chg === 0) tr.className = "eq-cur";
          const stLabel = s.status === "force" ? T("Force sell") : s.status === "call" ? T("Call") : T("An toàn");
          const cells = [
            [(s.chg > 0 ? "+" : "") + Num.pct(s.chg, 0), ""],
            [Num.fmt(s.price, 0), ""], [Num.fmt(s.mv, 0), ""], [Num.fmt(s.equity, 0), ""], [Num.pct(s.ratio, 2), ""],
          ];
          for (const [txt, cls] of cells) { const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td); }
          const tdSt = document.createElement("td"); tdSt.className = "l";
          const sp = document.createElement("span"); sp.className = "eq-badge " + s.status; sp.textContent = stLabel;
          tdSt.append(sp); tr.append(tdSt);
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);
      }
      renderWarningsAndSource(box, res, marginSpec);
    },
  };

  return { specs: [exRightsSpec, priceLimitsSpec, marginSpec] };
})();

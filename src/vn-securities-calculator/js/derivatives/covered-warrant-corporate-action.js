// Covered warrant (CW) adjustment under HOSE corporate-action rules (QĐ 34/QĐ-SGDHCM, 2021-01-20, Art. 9 & Art. 12.1).
const CwAdjust = (() => {
  const roundHalfUp = x => (x >= 0 ? Math.floor(x + 0.5 + 1e-12) : -Math.floor(-x + 0.5 + 1e-12));
  const roundDec = (x, d) => { const p = 10 ** d; return roundHalfUp(x * p) / p; };
  const pad2 = n => String(n).padStart(2, "0");
  const toVn = jd => { if (!Number.isInteger(jd)) return ""; const s = LunarCal.jdToDate(jd); return `${pad2(s.d)}/${pad2(s.m)}/${s.y}`; };

  function toJd(raw) {
    if (Number.isInteger(raw)) return raw;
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

  function adjust({ strike, ratio, refBefore, refAfter }) {
    if (!Number.isFinite(refBefore) || refBefore <= 0) return { error: T("Giá tham chiếu trước GDKHQ phải lớn hơn 0.") };
    if (!Number.isFinite(refAfter) || refAfter <= 0) return { error: T("Giá tham chiếu sau GDKHQ phải lớn hơn 0.") };
    if (!Number.isFinite(strike) || strike <= 0) return { error: T("Giá thực hiện (K) phải lớn hơn 0.") };
    if (!Number.isFinite(ratio) || ratio <= 0) return { error: T("Tỷ lệ chuyển đổi phải lớn hơn 0.") };
    const factor = refAfter / refBefore;
    const strikeExact = strike * factor;
    const ratioExact = ratio * factor;
    return {
      strikeExact,
      strike: roundHalfUp(strikeExact),
      ratioExact,
      ratio: roundDec(ratioExact, 4),
      factor,
    };
  }

  const CW_COLS = {
    symbol: /^(?:ma(?:\s*cw)?|cw|chung\s*quyen|symbol|code|ticker|warrant)$/,
    strike: /^(?:k(?:\s*cu)?|gia\s*(?:thuc\s*hien|k)(?:\s*cu)?|strike(?:\s*price)?)$/,
    ratio: /^(?:ty\s*le(?:\s*chuyen\s*doi|\s*cd)?(?:\s*cu)?|k\s*chuyen\s*doi|ratio|conversion\s*ratio|old\s*ratio)$/,
  };

  function parseCwList(text) {
    const raw = String(text ?? "").trim();
    if (!raw) return { items: [], notes: [], error: null };
    const tbl = PasteTable.table(raw, {
      cols: CW_COLS,
      order: ["symbol", "strike", "ratio"],
      need: ["symbol", "strike", "ratio"],
      min: 3,
      labels: { symbol: "Mã CW", strike: "K cũ", ratio: "Tỷ lệ cũ" },
    });
    if (!tbl.rows.length) return { items: [], notes: [], error: null };
    const items = [];
    for (const row of tbl.rows) {
      if (row.problem) return { items: [], notes: tbl.notes(), error: row.problem };
      const symbol = tbl.text(row, "symbol").trim();
      if (!symbol) return { items: [], notes: tbl.notes(), error: T("Dòng {n}: thiếu mã CW.", { n: row.n }) };
      if (row.cells.length < 3 || !tbl.text(row, "strike").trim() || !tbl.text(row, "ratio").trim()) {
        return { items: [], notes: tbl.notes(), error: T("Dòng {n}: cần đủ 3 cột (Mã CW, K, tỷ lệ).", { n: row.n }) };
      }
      const kCell = tbl.num(row, "strike");
      const rCell = tbl.rate(row, "ratio");
      if (!Number.isFinite(kCell.value) || kCell.value <= 0) {
        return { items: [], notes: tbl.notes(), error: T("Dòng {n}: giá thực hiện K “{v}” không hợp lệ (phải > 0).", { n: row.n, v: tbl.text(row, "strike") }) };
      }
      if (!Number.isFinite(rCell.value) || rCell.value <= 0) {
        return { items: [], notes: tbl.notes(), error: T("Dòng {n}: tỷ lệ chuyển đổi “{v}” không hợp lệ (phải > 0).", { n: row.n, v: tbl.text(row, "ratio") }) };
      }
      items.push({ line: row.n, symbol, strike: kCell.value, ratio: rCell.value });
    }
    return { items, notes: tbl.notes(), error: null };
  }

  function adjustList({ text, refBefore, refAfter, mode, roundToTick }) {
    const parsed = parseCwList(text);
    if (parsed.error) return { error: parsed.error, rows: [], notes: parsed.notes, warnings: [], steps: [], formula: [] };
    if (!parsed.items.length) return { error: null, rows: [], notes: [], warnings: [], steps: [], formula: [] };

    const check = adjust({ strike: 1, ratio: 1, refBefore, refAfter });
    if (check.error) return { error: check.error, rows: [], notes: parsed.notes, warnings: [], steps: [], formula: [] };

    const factor = check.factor;
    const rows = parsed.items.map(it => {
      const a = adjust({ strike: it.strike, ratio: it.ratio, refBefore, refAfter });
      return {
        symbol: it.symbol,
        oldStrike: it.strike,
        strike: a.strike,
        strikeExact: a.strikeExact,
        oldRatio: it.ratio,
        ratio: a.ratio,
        ratioExact: a.ratioExact,
        factor: a.factor,
      };
    });

    const warnings = [...parsed.notes];
    if (mode === "split") {
      warnings.push(T("Quy chế không nêu trường hợp này, theo quyết định riêng của Sở."));
    }
    if (roundToTick === false) {
      warnings.push(T("Bảng CW luôn dùng giá tham chiếu đã làm tròn bước giá ({r} đ) để tính hệ số điều chỉnh.", { r: Num.fmt(refAfter, 0) }));
    }
    warnings.push(T("Còn sự kiện sau thì nhập tiếp số ở cột chính xác (không làm tròn K ở giữa). K và tỷ lệ chính thức là số tổ chức phát hành công bố trong 24 giờ (mẫu NY.CW-05)."));

    const steps = [
      T("Hệ số điều chỉnh CW = Giá TC sau (đã làm tròn bước giá) / Giá TC trước = {a} / {b} = {f}.", {
        a: Num.fmt(refAfter, 0), b: Num.fmt(refBefore, 0), f: Num.fmt(factor, 8),
      }),
      ...rows.map(r => T("{sym}: K mới = {ko} × {f} = {ke} → {k} đ; tỷ lệ = {ro} × {f} = {re} → {rn}.", {
        sym: r.symbol,
        ko: Num.fmt(r.oldStrike, 4),
        f: Num.fmt(factor, 8),
        ke: Num.fmt(r.strikeExact, 4),
        k: Num.fmt(r.strike, 0),
        ro: Num.fmt(r.oldRatio, 4),
        re: Num.fmt(r.ratioExact, 6),
        rn: Num.fmt(r.ratio, 4),
      })),
    ];
    const formula = [true, ...rows.map(() => false)];
    return { error: null, rows, factor, notes: parsed.notes, warnings, steps, formula };
  }

  function hasAny(val) {
    return val !== "" && val != null && String(val).trim() !== "";
  }

  function adjustSettlementWindow({ closes, windowJds, windowDates, matJd, exDate, refBefore, refAfter }) {
    const hasEx = hasAny(exDate), hasBef = hasAny(refBefore), hasAft = hasAny(refAfter);
    if (!hasEx && !hasBef && !hasAft) {
      return { active: false, closes, factor: 1, rows: null, warnings: [], steps: [], formula: [], error: null };
    }
    if (!hasEx) return { error: T("Vui lòng nhập đủ ngày GDKHQ, giá TC trước và giá TC sau (hoặc để trống cả 3 ô)."), badField: "exDate" };
    if (!hasBef) return { error: T("Vui lòng nhập đủ ngày GDKHQ, giá TC trước và giá TC sau (hoặc để trống cả 3 ô)."), badField: "refBefore" };
    if (!hasAft) return { error: T("Vui lòng nhập đủ ngày GDKHQ, giá TC trước và giá TC sau (hoặc để trống cả 3 ô)."), badField: "refAfter" };

    const exJd = toJd(exDate);
    if (!Number.isInteger(exJd)) return { error: T("Ngày GDKHQ không hợp lệ (dd/mm/yyyy)."), badField: "exDate" };
    if (!Number.isFinite(refBefore) || refBefore <= 0) return { error: T("Giá tham chiếu trước GDKHQ phải lớn hơn 0."), badField: "refBefore" };
    if (!Number.isFinite(refAfter) || refAfter <= 0) return { error: T("Giá tham chiếu sau GDKHQ phải lớn hơn 0."), badField: "refAfter" };
    if (!Number.isInteger(matJd) || !windowJds || !windowJds.length) {
      return { error: T("Vui lòng nhập ngày đáo hạn CW để xác định phiên nào nằm trước ngày GDKHQ."), badField: "maturityDate" };
    }

    const factor = refAfter / refBefore;
    const warnings = [], steps = [], formula = [];
    const exInfo = TradingDays.isTradingDay(exJd);
    if (exInfo && !exInfo.ok) {
      warnings.push(T("Ngày GDKHQ {d} rơi vào ngày nghỉ ({reason}).", { d: toVn(exJd), reason: T(exInfo.label || "Ngày nghỉ") }));
    }

    const firstJd = windowJds[0];
    const lastJd = windowJds[windowJds.length - 1];
    let adjCount = 0;
    const rows = closes.map((orig, i) => {
      const jd = windowJds[i];
      const adjusted = exJd <= matJd && jd < exJd;
      const val = adjusted ? orig * factor : orig;
      if (adjusted) adjCount++;
      return { session: i + 1, date: windowDates[i], jd, orig, adjusted, val };
    });

    if (exJd > matJd) {
      warnings.push(T("Ngày GDKHQ ({d}) nằm sau ngày đáo hạn ({m}) nên không ảnh hưởng {n} phiên tính giá thanh toán.", { d: toVn(exJd), m: toVn(matJd), n: closes.length }));
    } else if (exJd === matJd) {
      warnings.push(T("Ngày GDKHQ ({d}) trùng ngày đáo hạn — cả {n} phiên tính giá đều nằm trước ngày GDKHQ và được điều chỉnh.", { d: toVn(exJd), n: closes.length }));
    } else if (exJd <= firstJd) {
      warnings.push(T("Ngày GDKHQ ({d}) nằm trước (hoặc trùng phiên đầu) {n} phiên tính giá nên không có giá đóng cửa nào cần điều chỉnh.", { d: toVn(exJd), n: closes.length }));
    } else if (exJd > lastJd && exJd < matJd) {
      warnings.push(T("Ngày GDKHQ ({d}) nằm giữa phiên cuối và ngày đáo hạn — cả {n} phiên tính giá đều nằm trước ngày GDKHQ và được điều chỉnh.", { d: toVn(exJd), n: closes.length }));
    }

    if (adjCount > 0) {
      steps.push(T("Điều chỉnh giá đóng cửa các phiên trước ngày GDKHQ {d} theo hệ số {a} / {b} = {f}:", {
        d: toVn(exJd), a: Num.fmt(refAfter, 0), b: Num.fmt(refBefore, 0), f: Num.fmt(factor, 8),
      }));
      formula.push(true);
      for (const r of rows) {
        steps.push(r.adjusted
          ? T("Phiên {s} ({dt}): gốc {o} đ → đã điều chỉnh {v} đ.", { s: r.session, dt: r.date, o: Num.fmt(r.orig, 2), v: Num.fmt(r.val, 2) })
          : T("Phiên {s} ({dt}): {o} đ (giữ nguyên, từ ngày GDKHQ).", { s: r.session, dt: r.date, o: Num.fmt(r.orig, 2) }));
        formula.push(false);
      }
      warnings.push(T("Cảnh báo [CẦN XÁC NHẬN]: QĐ 34/QĐ-SGDHCM Điều 12 khoản 1 chỉ ghi giá đóng cửa trước ngày GDKHQ “được điều chỉnh tương ứng”, không nêu công thức riêng cho từng phiên. Công cụ đang dùng cùng hệ số với K (Giá TC sau / Giá TC trước) — cần đối chiếu thông báo của Sở/TCPH."));
      warnings.push(T("Đảm bảo Giá thực hiện (K) và tỷ lệ chuyển đổi (k) đã là số sau điều chỉnh theo công bố của tổ chức phát hành."));
    } else {
      steps.push(exJd > matJd
        ? T("Ngày GDKHQ ({d}) nằm sau ngày đáo hạn ({m}) nên không ảnh hưởng {n} phiên tính giá thanh toán.", { d: toVn(exJd), m: toVn(matJd), n: closes.length })
        : T("Không có phiên nào trong {n} phiên tính giá nằm trước ngày GDKHQ {d} — giữ nguyên chuỗi giá đóng cửa gốc.", { n: closes.length, d: toVn(exJd) }));
      formula.push(false);
    }

    return {
      active: true,
      exJd,
      exDate: toVn(exJd),
      factor,
      adjCount,
      closes: rows.map(r => r.val),
      rows,
      warnings,
      steps,
      formula,
      error: null,
    };
  }

  return { adjust, parseCwList, adjustList, adjustSettlementWindow, roundHalfUp, roundDec };
})();

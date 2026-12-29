// Pure multi-symbol portfolio P&L engine: parses statements (incl. Stock Price Board CSV VI/EN), orders by date + RANK, delegates cost basis to EquityFeesWac.wacAndPnl.
const PortfolioPnl = (() => {
  const MAX_TRADES = 5000;
  // Same-day ordering matches vn-stock-price-board Ledger.RANK so both tools agree.
  const RANK = Object.freeze({ DIV_CASH: 0, DIV_STOCK: 0, RIGHTS: 0, OPEN: 1, BUY: 2, SELL: 2 });
  const COLS = {
    date: /^(ngay(\s*(gd|giao dich|khop))?|(trade\s*)?date)$/,
    type: /^(loai(\s*(lenh|gd|giao dich))?|chieu|mua\s*\/\s*ban|side|type|order type)$/,
    sym: /^(ma(\s*(ck|cp|chung khoan))?|symbol|ticker|code|stock)$/,
    qty: /^(so(\s*cp|\s*luong)|khoi luong|kl|sl|qty|quantity|volume|shares)$/,
    price: /^((don\s*)?gia(\s*khop)?(\s*\([^)]*\))?|(unit\s*)?price(\s*\([^)]*\))?)$/,
    fee: /^phi(\s*\([^)]*\))?$|^fee(\s*\([^)]*\))?$/,
    tax: /^thue(\s*\([^)]*\))?$|^tax(\s*\([^)]*\))?$/,
  };
  const ORDER = ["date", "type", "sym", "qty", "price", "fee", "tax"];
  const NEED = ["date", "type", "sym", "qty", "price"];
  const LABELS = { date: "Ngày GD", type: "Loại", sym: "Mã", qty: "KL", price: "Giá", fee: "Phí", tax: "Thuế" };
  const PRICE_COLS = {
    sym: /^(ma(\s*(ck|cp|chung khoan))?|symbol|ticker|code|stock)$/,
    price: /^(gia(\s*(tt|thi truong|hien tai))?(\s*\([^)]*\))?|(market\s*)?price(\s*\([^)]*\))?)$/,
  };
  const SYM_RE = /^[A-Z0-9]{2,10}$/;
  const fold = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/[đĐ]/g, "d").trim().toLowerCase().replace(/\s+/g, " ");
  const headerUnit = h => {
    const f = fold(h);
    if (!f) return "";
    if (/nghin|thousand|1000|x1,000|\(k\b/.test(f)) return "k";
    if (/\((d|dong|vnd)\)/.test(f)) return "d";
    return "";
  };

  function normalizeType(raw, letterB = "") {
    const s = fold(raw);
    if (!s) return "";
    if (s === "b") return letterB;
    if (/^(so du dau|open(ing)?\s*bal|open$)/.test(s)) return "OPEN";
    if (/^(quyen mua|rights|pht)\b/.test(s)) return "RIGHTS";
    if (/^(div_cash|cash\s*div|ct_tien)/.test(s) || /^co tuc.*\b(tien|tm)\b/.test(s)) return "DIV_CASH";
    if (/^(cp thuong|co phieu thuong|div_stock|stock\s*div|bonus|ct_cp)/.test(s) || /^co tuc.*\b(cp|co phieu|thuong)\b/.test(s)) return "DIV_STOCK";
    if (/^(mua|buy|m)\b/.test(s)) return "BUY";
    if (/^(ban|sell|s)\b/.test(s)) return "SELL";
    return "";
  }

  function letterBOf(raws) {
    const ws = raws.map(fold);
    const vn = ws.some(w => /^(mua|m|ban)$/.test(w));
    const en = ws.some(w => /^(buy|sell|s)$/.test(w));
    return vn === en ? "" : vn ? "SELL" : "BUY";
  }

  function parseCharge(tbl, row, key, gross) {
    const raw = tbl.text(row, key).trim();
    if (!raw) return { empty: true, value: null };
    if (/%$/.test(raw)) {
      const r = tbl.rate(row, key);
      if (!Number.isFinite(r.value) || r.value < 0 || r.value > 100) return { error: true };
      return { empty: false, value: EquityFeesWac.roundHalfUp(gross * r.value / 100) };
    }
    const n = tbl.num(row, key);
    if (!Number.isFinite(n.value) || n.value < 0) return { error: true };
    return { empty: false, value: n.value };
  }

  function parseMarketPrices(text, unitMode = "auto") {
    const prices = new Map(), notes = [], errors = [];
    const s = String(text ?? "").trim();
    if (!s) return { prices, notes, errors, unit: "d" };
    const tbl = PasteTable.table(s, {
      cols: PRICE_COLS,
      order: ["sym", "price"],
      need: ["sym", "price"],
      labels: { sym: "Mã", price: "Giá" },
      min: 2,
    });
    const hdrU = headerUnit(tbl.header("price"));
    const useMode = unitMode === "k" || unitMode === "d" ? unitMode : hdrU || "auto";
    const readPx = useMode === "k" ? (r => tbl.rate(r, "price").value) : (r => tbl.num(r, "price").value);
    const rawRows = [];
    for (const row of tbl.rows) {
      if (row.problem) { errors.push(row.problem); continue; }
      const sym = tbl.text(row, "sym").trim().toUpperCase();
      if (!SYM_RE.test(sym)) { errors.push(T("Dòng giá {n}: mã “{s}” không hợp lệ.", { n: row.n, s: tbl.text(row, "sym") })); continue; }
      const px = readPx(row);
      if (!Number.isFinite(px) || px <= 0) { errors.push(T("Dòng giá {n}: giá của {s} phải lớn hơn 0.", { n: row.n, s: sym })); continue; }
      rawRows.push({ n: row.n, sym, px });
    }
    const unit = useMode === "auto"
      ? (rawRows.length && rawRows.every(r => r.px < 1000) ? "k" : "d")
      : useMode;
    if (useMode === "auto" && unit === "k" && rawRows.length) {
      notes.push(T("Giá thị trường đều dưới 1.000 nên đang đọc theo nghìn đồng (×1.000)."));
    }
    for (const r of rawRows) {
      if (prices.has(r.sym)) notes.push(T("Dòng giá {n}: trùng mã {s}, dùng giá mới nhất.", { n: r.n, s: r.sym }));
      prices.set(r.sym, unit === "k" ? r.px * 1000 : r.px);
    }
    notes.push(...tbl.notes());
    return { prices, notes, errors, unit };
  }

  let lastParse = { key: null, result: null };

  // Goal seek and sensitivity rerun with the same statement: reuse the last parse (messages depend on the language).
  function parseStatement(text, unitMode = "auto") {
    const key = [I18n.lang, unitMode, text].join("|");
    if (lastParse.key !== key) lastParse = { key, result: readStatement(text, unitMode) };
    return lastParse.result;
  }

  function readStatement(text, unitMode) {
    const cleanText = String(text ?? "").replace(/^\uFEFF/, "");
    if (!cleanText.trim()) return { error: T("Vui lòng nhập ít nhất 1 giao dịch trong bảng sao kê."), badField: "statementText" };
    const tbl = PasteTable.table(cleanText, {
      cols: COLS,
      order: ORDER,
      need: NEED,
      optionalFrom: 5,
      labels: LABELS,
      min: 5,
    });
    if (!tbl.rows.length) return { error: T("Vui lòng nhập ít nhất 1 giao dịch trong bảng sao kê."), badField: "statementText" };
    if (tbl.rows.length > MAX_TRADES) {
      return { error: T("Tối đa {m} lệnh mỗi lần tính (hiện có {n} dòng).", { m: Num.fmt(MAX_TRADES, 0), n: Num.fmt(tbl.rows.length, 0) }), badField: "statementText" };
    }
    const badHeader = tbl.rows.find(r => r.problem);
    if (badHeader && tbl.rows.length === 1) return { error: badHeader.problem, badField: "statementText" };

    const hdrU = headerUnit(tbl.header("price"));
    const useMode = unitMode === "k" || unitMode === "d" ? unitMode : hdrU || "auto";
    const readPx = useMode === "k" ? (r => tbl.rate(r, "price").value) : (r => tbl.num(r, "price").value);
    const letterB = letterBOf(tbl.rows.map(r => tbl.text(r, "type")));
    const draft = [], notes = [...tbl.notes()], rowErrors = [];

    for (const row of tbl.rows) {
      const n = row.n;
      if (row.problem) { rowErrors.push(row.problem); continue; }
      const rawType = tbl.text(row, "type");
      const type = normalizeType(rawType, letterB);
      if (!type) {
        const msg = fold(rawType) === "b"
          ? T("Dòng {n}: chữ “B” có thể là Mua hoặc Bán — hãy ghi rõ Mua / Bán.", { n })
          : T("Dòng {n}: loại lệnh “{s}” không hợp lệ.", { n, s: rawType });
        rowErrors.push(msg); continue;
      }
      const sym = tbl.text(row, "sym").trim().toUpperCase();
      if (!SYM_RE.test(sym)) { rowErrors.push(T("Dòng {n}: mã “{s}” không hợp lệ.", { n, s: tbl.text(row, "sym") })); continue; }
      const dateStr = tbl.text(row, "date").trim();
      let jd = null;
      if (dateStr) {
        jd = tbl.date(row, "date", EquityFeesWac.toJd);
        if (!Number.isInteger(jd)) { rowErrors.push(T("Dòng {n}: ngày “{d}” chưa đúng dd/mm/yyyy hoặc yyyy-mm-dd.", { n, d: dateStr })); continue; }
      } else if (type !== "OPEN") {
        rowErrors.push(T("Dòng {n}: thiếu ngày giao dịch.", { n })); continue;
      }
      const qtyRaw = tbl.text(row, "qty").trim();
      const qty = qtyRaw ? tbl.num(row, "qty").value : (type === "DIV_CASH" ? 0 : NaN);
      if (type === "DIV_CASH") {
        if (qtyRaw && (!Number.isInteger(qty) || qty <= 0)) { rowErrors.push(T("Dòng {n}: khối lượng phải là số nguyên dương.", { n })); continue; }
      } else if (!Number.isInteger(qty) || qty <= 0) {
        rowErrors.push(T("Dòng {n}: khối lượng phải là số nguyên dương.", { n })); continue;
      }
      const rawPrice = type === "DIV_STOCK" ? 0 : readPx(row);
      if (type !== "DIV_STOCK" && (!Number.isFinite(rawPrice) || rawPrice <= 0)) {
        rowErrors.push(T("Dòng {n}: đơn giá phải lớn hơn 0.", { n })); continue;
      }
      draft.push({ row, n, sym, jd, date: jd ? EquityFeesWac.toVn(jd) : "", type, qty, rawPrice });
    }
    if (rowErrors.length) return { error: rowErrors[0], errors: rowErrors, badField: "statementText" };
    if (!draft.length) return { error: T("Vui lòng nhập ít nhất 1 giao dịch trong bảng sao kê."), badField: "statementText" };

    const corePrices = draft.filter(d => d.type !== "DIV_STOCK" && d.type !== "DIV_CASH").map(d => d.rawPrice);
    const checkPrices = corePrices.length ? corePrices : draft.filter(d => d.type !== "DIV_STOCK").map(d => d.rawPrice);
    const unit = useMode === "auto"
      ? (checkPrices.length && checkPrices.every(v => v < 1000) ? "k" : "d")
      : useMode;
    if (useMode === "auto" && unit === "k" && checkPrices.length) {
      notes.push(T("Mọi giá trong bảng đều dưới 1.000 nên đang đọc theo nghìn đồng (×1.000). Nếu là đồng, hãy đổi ô Đơn vị giá."));
    } else if (unitMode === "auto" && hdrU === "k") {
      notes.push(T("Đang đọc giá theo nghìn đồng (×1.000) theo tiêu đề cột."));
    }

    if (unit === "k") {
      const top = new Map();
      for (const d of draft) if (d.type !== "DIV_CASH" && d.rawPrice > (top.get(d.sym) || 0)) top.set(d.sym, d.rawPrice);
      const odd = draft.find(d => d.type === "DIV_CASH" && top.has(d.sym) && d.rawPrice > top.get(d.sym));
      if (odd) {
        return {
          error: T("Dòng {n}: cổ tức {p} đ/CP cao hơn mọi giá của {s} trong bảng. Bảng đang đọc theo nghìn đồng, hãy ghi cổ tức cùng đơn vị (vd 1,5 = 1.500 đ).", { n: odd.n, p: Num.fmt(odd.rawPrice * 1000, 0), s: odd.sym }),
          badField: "statementText",
        };
      }
    }

    const trades = [];
    for (const d of draft) {
      const price = d.type === "DIV_STOCK" ? 0 : (unit === "k" ? d.rawPrice * 1000 : d.rawPrice);
      const gross = d.qty * price;
      const feeP = parseCharge(tbl, d.row, "fee", gross);
      const taxP = parseCharge(tbl, d.row, "tax", gross);
      if (feeP.error) return { error: T("Dòng {n}: phí không hợp lệ.", { n: d.n }), badField: "statementText" };
      if (taxP.error) return { error: T("Dòng {n}: thuế không hợp lệ.", { n: d.n }), badField: "statementText" };
      const fee = feeP.empty ? (d.type === "OPEN" ? 0 : null) : feeP.value;
      const tax = taxP.empty ? (d.type === "OPEN" ? 0 : null) : taxP.value;
      trades.push({
        line: d.n, sym: d.sym, jd: d.jd, date: d.date,
        rawSide: d.type,
        side: d.type === "OPEN" ? "BUY" : d.type,
        qty: d.qty, price, feeRate: null, fee, tax,
      });
    }

    return { trades, unit, notes, error: null };
  }

  function sortTrades(list) {
    const jds = list.map(t => t.jd).filter(Number.isInteger);
    const steps = jds.slice(1).map((jd, i) => jd - jds[i]);
    const down = steps.filter(d => d < 0).length;
    const up = steps.filter(d => d > 0).length;
    const reversed = down > up;
    const base = reversed ? [...list].reverse() : [...list];
    const sorted = base.map((t, i) => ({ t, i })).sort((a, b) => {
      const ad = Number.isInteger(a.t.jd), bd = Number.isInteger(b.t.jd);
      if (ad !== bd) return ad ? 1 : -1;
      if (ad && a.t.jd !== b.t.jd) return a.t.jd - b.t.jd;
      return (RANK[a.t.rawSide] ?? 2) - (RANK[b.t.rawSide] ?? 2) || a.i - b.i;
    }).map(x => x.t);
    return { trades: sorted, notes: reversed ? [T("Các lệnh đã được xếp lại theo ngày (cũ trước, mới sau) trước khi tính giá vốn.")] : [] };
  }

  function periodKey(vnDate, kind) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(vnDate || "");
    if (!m) return "—";
    return kind === "year" ? m[3] : `${m[3]}-${m[2]}`;
  }

  function addBucket(map, key, row) {
    let b = map.get(key);
    if (!b) { b = { key, realizedTrades: 0, dividends: 0, total: 0, sellCount: 0, winCount: 0 }; map.set(key, b); }
    if (row.side === "DIV_CASH") b.dividends += row.realized;
    else {
      b.realizedTrades += row.realized;
      b.sellCount++;
      if (row.realized > 0) b.winCount++;
    }
    b.total = b.realizedTrades + b.dividends;
  }

  function compute(p, opts = {}) {
    const parsed = parseStatement(p.statementText, p.priceUnit || "auto");
    if (parsed.error) return { error: parsed.error, badField: parsed.badField };
    const mkt = parseMarketPrices(p.marketPricesText, p.priceUnit || "auto");
    if (mkt.errors.length) return { error: mkt.errors[0], badField: "marketPricesText" };

    const { trades, notes: orderNotes } = sortTrades(parsed.trades);
    const bySym = new Map();
    for (const t of trades) {
      let arr = bySym.get(t.sym);
      if (!arr) { arr = []; bySym.set(t.sym, arr); }
      arr.push(t);
    }

    const common = {
      brokerFeeRate: p.brokerFeeRate,
      sellTaxRate: p.sellTaxRate ?? 0.001,
      divTaxRate: p.divTaxRate ?? 0.05,
      deductEstSellCost: Boolean(p.deductEstSellCost),
      costMethod: p.costMethod === "fifo" ? "fifo" : "wac",
      preserveOrder: true,
      skipSteps: opts.skipSteps !== false,
    };

    const symbols = [], symbolErrors = [], missingPrices = [], warnings = [...parsed.notes, ...orderNotes, ...mkt.notes];
    const monthly = new Map(), yearly = new Map();
    const totals = {
      tradeCount: trades.length, symbolCount: bySym.size, validCount: 0, errorCount: 0,
      holdQty: 0, cost: 0, marketValue: null, realizedTrades: 0, dividends: 0,
      realizedAll: 0, unrealized: null, totalPnl: 0, fees: 0, taxes: 0, divStockTax: 0,
    };

    const warnSeen = new Set();
    const addWarn = msg => { if (msg && !warnSeen.has(msg)) { warnSeen.add(msg); warnings.push(msg); } };

    for (const [sym, list] of [...bySym.entries()].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)) {
      const mp = mkt.prices.has(sym) ? mkt.prices.get(sym) : "";
      const r = EquityFeesWac.wacAndPnl({ ...common, trades: list, marketPrice: mp });
      if (r.error) {
        symbolErrors.push({ sym, error: r.error });
        totals.errorCount++;
        addWarn(T("Mã {s}: {e} (các mã khác vẫn tính).", { s: sym, e: r.error }));
        continue;
      }
      const v = r.value;
      if (v.holdQty > 0 && mp === "") missingPrices.push(sym);
      const realizedTrades = v.realizedPnl - v.totalDividends;
      const entry = {
        sym, tradeCount: list.length, trades: list, holdQty: v.holdQty, totalCost: v.totalCost,
        wac: v.wac, marketPrice: mp === "" ? null : mp, marketValue: v.marketValue,
        realizedTrades, dividends: v.totalDividends, realizedAll: v.realizedPnl,
        unrealized: v.unrealizedPnl, totalPnl: v.totalPnl,
        fees: v.totalFees, taxes: v.totalTaxes, divStockTax: v.divStockTax,
        rows: v.rows, steps: r.steps, formula: r.formula, warnings: r.warnings,
      };
      symbols.push(entry);
      for (const w of r.warnings) addWarn(w);
      for (const row of v.rows) {
        if (row.side === "SELL" || row.side === "DIV_CASH") {
          addBucket(monthly, periodKey(row.date, "month"), row);
          addBucket(yearly, periodKey(row.date, "year"), row);
        }
      }
      totals.validCount++;
      totals.holdQty += v.holdQty;
      totals.cost += v.totalCost;
      totals.realizedTrades += realizedTrades;
      totals.dividends += v.totalDividends;
      totals.realizedAll += v.realizedPnl;
      totals.fees += v.totalFees;
      totals.taxes += v.totalTaxes;
      totals.divStockTax += v.divStockTax;
      if (v.marketValue != null) totals.marketValue = (totals.marketValue || 0) + v.marketValue;
      if (v.unrealizedPnl != null) totals.unrealized = (totals.unrealized || 0) + v.unrealizedPnl;
      totals.totalPnl += v.totalPnl;
    }

    for (const s of symbols) s.costWeight = totals.cost > 0 ? s.totalCost / totals.cost : null;
    if (missingPrices.length) {
      addWarn(T("Thiếu giá thị trường cho {list} — chỉ tính lãi/lỗ đã chốt.", { list: missingPrices.join(", ") }));
    }

    const sortBuckets = map => [...map.values()].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
    return {
      value: {
        costMethod: common.costMethod,
        priceUnit: parsed.unit,
        symbols,
        symbolErrors,
        missingPrices,
        monthly: sortBuckets(monthly),
        yearly: sortBuckets(yearly),
        totals,
        detailParams: { ...common, skipSteps: false },
      },
      warnings,
      error: null,
    };
  }

  function symbolDetail(symEntry, detailParams) {
    if (!symEntry) return null;
    return EquityFeesWac.wacAndPnl({
      ...detailParams,
      trades: symEntry.trades,
      marketPrice: symEntry.marketPrice ?? "",
      preserveOrder: true,
      skipSteps: false,
    });
  }

  return { MAX_TRADES, RANK, parseStatement, parseMarketPrices, sortTrades, compute, symbolDetail };
})();

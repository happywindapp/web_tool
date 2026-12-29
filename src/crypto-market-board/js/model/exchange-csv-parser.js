// Pure spot exchange CSV parser & normalizer for TxLog: header guessing, cell parsing, D2 coin-quoted pair split, fee resolution, fill merging.
const TxCsv = (() => {
  const DAY_MS = 86400e3, MIN_MS = 60e3, MIN_EPOCH = Date.UTC(2009, 0, 1), MAX_EPOCH = Date.UTC(2100, 0, 1);
  const USD_QUOTES = ["USDTB", "FDUSD", "PYUSD", "RLUSD", "BFUSD", "SUSDE", "SUSDS", "USDT", "USDC", "BUSD", "TUSD", "USDE", "USDS", "USD1", "USDD", "FRAX", "USDG", "LUSD", "USDX", "USDB", "USD0", "USDF", "DAI", "GHO", "USD"];
  const USD_SET = new Set(USD_QUOTES);
  const FIAT_QUOTES = ["EURC", "EUR", "VND", "GBP", "JPY", "KRW", "AUD", "CAD", "CHF", "TRY", "BRL", "RUB", "NGN", "IDR", "THB", "PHP", "MYR", "SGD", "HKD", "TWD", "CNY", "INR", "UAH", "PLN", "ZAR", "MXN", "ARS", "COP", "AED", "SAR"];
  const FIAT_SET = new Set(FIAT_QUOTES);
  const COIN_QUOTES = ["STETH", "WBTC", "WETH", "DOGE", "AVAX", "MATIC", "LINK", "NEAR", "ATOM", "PEPE", "BTC", "ETH", "BNB", "SOL", "XRP", "TRX", "ADA", "POL", "DOT", "LTC", "BCH", "SUI", "APT", "ARB", "OP", "TON"];
  const ALL_QUOTES = [...new Set([...USD_QUOTES, ...COIN_QUOTES, ...FIAT_QUOTES])].sort((a, b) => b.length - a.length);
  const RE_NUM = /^([+-]?(?:\d[\d,._]*|\.\d+)(?:[eE][+-]?\d+)?)\s*([A-Za-z][A-Za-z0-9]{0,14})?$/;
  const RE_BAD_STATUS = /cancel|reject|expire|fail|unfill|pending|\bopen\b|\bnew\b|waiting|\bhuy\b|tuchoi|hethan|chuakhop|chokhop|\bloi\b/i;
  const RE_ENDED = /cancel|expire|partial|\bhuy\b|hethan|motphan|mot phan/i;
  const FILLED_KEYS = new Set(["executed", "executedqty", "executedamount", "filled", "filledqty", "filledamount", "execqty", "klkhop"]);
  const RE_COMMA_DEC = /^[+-]?(?:\d{1,3}(?:\.\d{3})+,\d|\d{1,3}(?:\.\d{3}){2,}(?:\D|$)|0+,\d|\d+,(?:\d{1,2}|\d{4,})(?:\D|$))/;
  const RE_DOT_DEC = /^[+-]?(?:\d{1,3}(?:,\d{3})+\.\d|0*\.\d|\d+\.(?:\d{1,2}|\d{4,})(?:\D|$))/;
  const RE_AMBIG = /^[+-]?[1-9]\d{0,2}[.,]\d{3}(?:[^\d,.]|$)/;
  const FIELDS = ["time", "pair", "side", "qty", "price", "total", "fee", "feeCoin", "status"];
  const ALIASES = {
    time: ["dateutc", "timeutc", "tradetime", "createdtime", "ordertime", "executedtime", "exectime", "executedat", "timestamp", "datetime", "date", "time", "ngaygio", "thoigian", "ngay"],
    pair: ["pair", "tradingpair", "market", "symbol", "instrumentname", "instrument", "capgiaodich", "cap", "ma"],
    side: ["side", "orderside", "direction", "buysell", "action", "type", "chieu", "muaban", "loai"],
    qty: ["executed", "filledqty", "filledamount", "execqty", "baseqty", "baseamount", "quantity", "qty", "amount", "filled", "size", "volume", "klkhop", "soluong", "khoiluong"],
    price: ["avgprice", "averageprice", "executedprice", "filledprice", "execprice", "orderprice", "price", "giakhop", "giatrungbinh", "giatb", "gia"],
    total: ["total", "quoteqty", "quoteamount", "filledvalue", "ordervalue", "tradingamount", "amountusd", "value", "cost", "amount", "thanhtien", "giatri", "tong"],
    feeCoin: ["feecoin", "feeasset", "feecurrency", "commissionasset", "commissioncoin", "donviphi", "loaiphi", "coinphi"],
    fee: ["tradingfee", "feepaid", "commission", "fees", "fee", "phigiaodich", "phi"],
    status: ["orderstatus", "status", "state", "trangthai"],
  };

  const fold = s => String(s ?? "").replace(/^\uFEFF/, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d");
  const normKey = s => fold(s).toLowerCase().replace(/[^a-z0-9]+/g, "");
  const normBaseKey = s => fold(s).replace(/\([^)]*\)/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const dayStr = ms => new Date(ms).toISOString().slice(0, 10);
  const priceKey = (coin, day) => `${String(coin).toUpperCase()}|${day}`;
  const isUsd = s => USD_SET.has(s);
  const isFilledHeader = h => FILLED_KEYS.has(normKey(h)) || FILLED_KEYS.has(normBaseKey(h));

  function splitCsv(text, delim) {
    const out = [];
    let row = [], cell = "", quote = false, line = 1, rowLine = 1;
    const s = String(text ?? "").replace(/^\uFEFF/, "");
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (quote) {
        if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else quote = false; }
        else { if (ch === "\n") line++; else if (ch === "\r") { line++; if (s[i + 1] === "\n") i++; } cell += ch; }
      } else if (ch === '"' && cell.length === 0) {
        quote = true;
      } else if (ch === delim) {
        row.push(cell.trim()); cell = "";
      } else if (ch === "\n" || ch === "\r") {
        row.push(cell.trim()); out.push({ line: rowLine, cells: row });
        row = []; cell = "";
        if (ch === "\r" && s[i + 1] === "\n") i++;
        line++; rowLine = line;
      } else {
        cell += ch;
      }
    }
    if (cell.length || row.length) { row.push(cell.trim()); out.push({ line: rowLine, cells: row }); }
    return out.filter(r => r.cells.some(c => c !== ""));
  }

  function detectDelim(text) {
    const lines = String(text ?? "").replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim()).slice(0, 25);
    const cands = [",", ";", "\t"];
    let best = ",", bestScore = -1;
    for (const d of cands) {
      const counts = lines.map(l => {
        let q = false, n = 0;
        for (let i = 0; i < l.length; i++) {
          const ch = l[i];
          if (ch === '"') { if (q && l[i + 1] === '"') i++; else q = !q; }
          else if (!q && ch === d) n++;
        }
        return n;
      }).filter(n => n > 0);
      if (!counts.length) continue;
      const freq = new Map();
      for (const n of counts) freq.set(n, (freq.get(n) || 0) + 1);
      const top = Math.max(...freq.values());
      const score = top * 100 + Math.max(...counts);
      if (score > bestScore) { bestScore = score; best = d; }
    }
    return best;
  }

  function guess(header) {
    const hdr = Array.isArray(header) ? header : [];
    const exact = hdr.map(normKey), stripped = hdr.map(normBaseKey), used = new Set();
    const map = {};
    for (const f of FIELDS) map[f] = null;
    for (const f of ["feeCoin", "time", "pair", "side", "qty", "price", "total", "fee", "status"]) {
      for (const alias of ALIASES[f]) {
        let idx = exact.findIndex((k, i) => !used.has(i) && k === alias);
        if (idx < 0) idx = stripped.findIndex((k, i) => !used.has(i) && k === alias);
        if (idx >= 0) { map[f] = idx; used.add(idx); break; }
      }
    }
    const tHdr = map.time != null ? String(hdr[map.time] || "") : "";
    map.utc = /\butc\b|\(utc\)|_utc$/i.test(tHdr) || /utc$/.test(normKey(tHdr));
    return map;
  }

  // Skips blank rows and preamble/subtitle lines at top until the first full-width header row.
  function parse(text) {
    const delim = detectDelim(text);
    const raw = splitCsv(text, delim);
    if (!raw.length) return { header: [], rows: [], lines: [], delim, headerLine: 0 };
    const freq = new Map();
    for (const r of raw.slice(0, 30)) freq.set(r.cells.length, (freq.get(r.cells.length) || 0) + 1);
    let targetW = raw[0].cells.length, bestF = -1;
    for (const [w, n] of freq) if (w >= 2 && (n > bestF || (n === bestF && w > targetW))) { bestF = n; targetW = w; }
    let hIdx = 0;
    for (let i = 0; i < raw.length; i++) {
      if (raw[i].cells.length >= Math.max(2, targetW)) { hIdx = i; break; }
    }
    const header = raw[hIdx].cells, headerLine = raw[hIdx].line;
    const body = raw.slice(hIdx + 1).filter(r => r.cells.length >= 2 || r.cells.some(c => c !== ""));
    return { header, rows: body.map(r => r.cells), lines: body.map(r => r.line), delim, headerLine };
  }

  function parseNum(raw, opt = {}) {
    let s = String(raw ?? "").trim().replace(/^[$＄]\s*/, "");
    if (!s) return { value: null, coin: "" };
    const m = RE_NUM.exec(s);
    if (!m) return null;
    let numStr = m[1].replace(/_/g, "");
    const coin = m[2] ? m[2].toUpperCase() : "";
    const lastC = numStr.lastIndexOf(","), lastD = numStr.lastIndexOf(".");
    if (lastC >= 0 && lastD >= 0) {
      numStr = lastC > lastD ? numStr.replace(/\./g, "").replace(",", ".") : numStr.replace(/,/g, "");
    } else if (lastC >= 0) {
      const commas = (numStr.match(/,/g) || []).length;
      if (opt.decimal === ",") numStr = commas === 1 ? numStr.replace(",", ".") : "";
      else if (commas > 1 && /^[+-]?\d{1,3}(,\d{3})+$/.test(numStr)) numStr = numStr.replace(/,/g, "");
      else if (commas === 1 && /^[+-]?[1-9]\d{0,2},\d{3}$/.test(numStr)) numStr = numStr.replace(/,/g, "");
      else if (commas === 1) numStr = numStr.replace(",", ".");
      else return null;
      if (!numStr) return null;
    } else if (lastD >= 0) {
      const dots = (numStr.match(/\./g) || []).length;
      if ((dots > 1 || opt.decimal === ",") && /^[+-]?[1-9]\d{0,2}(\.\d{3})+$/.test(numStr)) numStr = numStr.replace(/\./g, "");
      else if (dots > 1) return null;
    }
    const v = Number(numStr);
    if (!Number.isFinite(v)) return null;
    return { value: v, coin };
  }

  function parsePair(raw) {
    const s = String(raw ?? "").trim().toUpperCase().replace(/^\$/, "");
    if (!s) return null;
    const sep = s.match(/^([A-Z0-9]{1,15})[\/\-_\s]+([A-Z0-9]{1,15})$/);
    if (sep) {
      const [, base, quote] = sep;
      if (base === quote || !CoinParse.isSymbol(base) || !CoinParse.isSymbol(quote)) return null;
      return { base, quote };
    }
    if (!/^[A-Z0-9]{2,30}$/.test(s)) return null;
    for (const q of ALL_QUOTES) {
      if (s.length > q.length && s.endsWith(q)) {
        const base = s.slice(0, -q.length);
        if (base !== q && CoinParse.isSymbol(base) && CoinParse.isSymbol(q)) return { base, quote: q };
      }
    }
    return null;
  }

  function validYmd(y, m, d) {
    if (y < 2009 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function parseTime(raw, opt = {}) {
    const s = String(raw ?? "").trim();
    if (!s) return { error: "Thiếu thời gian" };
    if (/^\d{10,13}(?:\.\d+)?$/.test(s)) {
      const n = Number(s), ms = n >= 1e11 ? Math.round(n) : Math.round(n * 1000);
      if (ms < MIN_EPOCH || ms > MAX_EPOCH) return { error: "Thời gian không hợp lệ: {v}", params: { v: s } };
      return { time: ms, dateOnly: false };
    }
    if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
      const ms = Date.parse(s.replace(" ", "T"));
      return Number.isFinite(ms) && ms >= MIN_EPOCH && ms <= MAX_EPOCH ? { time: ms, dateOnly: false } : { error: "Thời gian không hợp lệ: {v}", params: { v: s } };
    }
    const iso = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?(?:\s*(UTC|Z))?$/i);
    if (iso) {
      const [, y, m, d, hh, mm, ss, frac, tz] = iso;
      if (!validYmd(+y, +m, +d)) return { error: "Ngày không hợp lệ: {v}", params: { v: s } };
      if (hh == null) return { time: Date.UTC(+y, +m - 1, +d), dateOnly: true };
      const ms = frac ? Math.round(Number("0." + frac) * 1000) : 0;
      if (+hh > 23 || +mm > 59 || +(ss || 0) > 59) return { error: "Giờ không hợp lệ: {v}", params: { v: s } };
      const useUtc = !!(tz || opt.utc);
      const t = useUtc ? Date.UTC(+y, +m - 1, +d, +hh, +mm, +(ss || 0), ms) : new Date(+y, +m - 1, +d, +hh, +mm, +(ss || 0), ms).getTime();
      return { time: t, dateOnly: false };
    }
    const sl = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?(?:\s*(UTC|Z))?$/i);
    if (sl) {
      const [, aS, bS, yS, hh, mm, ss, tz] = sl, a = +aS, b = +bS, y = +yS;
      let fmt = opt.dateFormat === "DMY" || opt.dateFormat === "MDY" ? opt.dateFormat : null;
      if (!fmt) {
        if (a > 12 && b <= 12) fmt = "DMY";
        else if (b > 12 && a <= 12) fmt = "MDY";
        else if (a === b && a <= 12) fmt = "DMY";
        else return { error: "Ngày mơ hồ ({v}) — chọn dd/mm/yyyy hoặc mm/dd/yyyy", params: { v: s }, ambiguousDate: true };
      }
      const d = fmt === "DMY" ? a : b, m = fmt === "DMY" ? b : a;
      if (!validYmd(y, m, d)) return { error: "Ngày không hợp lệ: {v}", params: { v: s } };
      if (hh == null) return { time: Date.UTC(y, m - 1, d), dateOnly: true };
      if (+hh > 23 || +mm > 59 || +(ss || 0) > 59) return { error: "Giờ không hợp lệ: {v}", params: { v: s } };
      const useUtc = !!(tz || opt.utc);
      const t = useUtc ? Date.UTC(y, m - 1, d, +hh, +mm, +(ss || 0)) : new Date(y, m - 1, d, +hh, +mm, +(ss || 0)).getTime();
      return { time: t, dateOnly: false };
    }
    return { error: "Không đọc được ngày giờ: {v}", params: { v: s } };
  }

  function parseSide(raw, bMeansSell) {
    const k = normKey(raw);
    if (k === "buy" || k === "bought" || k === "mua" || k === "m") return "buy";
    if (k === "sell" || k === "sold" || k === "ban" || k === "s") return "sell";
    if (k === "b") return bMeansSell ? "sell" : "buy";
    return null;
  }

  function lookupPrice(prices, coin, day) {
    if (!prices || !coin || !day) return null;
    const k = priceKey(coin, day);
    const v = typeof prices.get === "function" ? prices.get(k) : prices[k];
    return Number.isFinite(+v) && +v > 0 ? +v : null;
  }

  // Merge consecutive same-coin, same-side, same-minute fills; keeps group legs intact.
  function mergeFills(txs) {
    const out = [];
    for (const tx of txs || []) {
      const prev = out[out.length - 1];
      if (prev && !prev.group && !tx.group && prev.sym === tx.sym && prev.side === tx.side
        && !!prev.dateOnly === !!tx.dateOnly && Math.floor(prev.time / MIN_MS) === Math.floor(tx.time / MIN_MS)) {
        const qty = prev.qty + tx.qty;
        prev.price = (prev.qty * prev.price + tx.qty * tx.price) / qty;
        prev.qty = qty;
        prev.fee = (prev.fee || 0) + (tx.fee || 0);
        if (tx.time > prev.time) prev.time = tx.time;
        if (!prev.note && tx.note) prev.note = tx.note;
      } else {
        out.push({ ...tx });
      }
    }
    return out;
  }

  function toTxs(rows, map, opt = {}) {
    const list = Array.isArray(rows) ? rows : [], m = map || {};
    const col = (r, f) => (Number.isInteger(m[f]) && m[f] >= 0 ? String(r[m[f]] ?? "").trim() : "");
    const lines = Array.isArray(opt.lines) ? opt.lines : null, startLine = Number.isInteger(opt.startLine) ? opt.startLine : 2;
    const rejected = [], warnings = [], needMap = new Map(), groups = [];
    const need = (coin, day) => { const k = priceKey(coin, day); if (!needMap.has(k)) needMap.set(k, { coin, day }); };
    const bMeansSell = list.some(r => { const k = normKey(col(r, "side")); return k === "m" || k === "mua"; });
    const decimal = opt.decimal === "," ? "," : opt.decimal === "." ? "." : guessDecimal(list, m);
    const numOpt = { decimal };
    // Semicolon / tab files come from any locale, so 50.000 and 1,500 can each be a thousand or a fraction.
    const ambiguous = s => !decimal && (opt.delim === ";" || opt.delim === "\t") && RE_AMBIG.test(s);
    // Some exchanges export a paid fee as a negative number; the file's majority sign means "paid".
    const feeSign = list.reduce((n, r) => { const f = parseNum(col(r, "fee"), numOpt); return n + (f && f.value ? Math.sign(f.value) : 0); }, 0) < 0 ? -1 : 1;

    for (let i = 0; i < list.length; i++) {
      const r = list[i], line = lines && lines[i] != null ? lines[i] : startLine + i;
      const stRaw = col(r, "status");
      const badStatus = stRaw && RE_BAD_STATUS.test(fold(stRaw));
      // A cancelled / expired order still traded whatever its "filled" column says.
      const keptFill = badStatus && opt.filledQty && RE_ENDED.test(fold(stRaw)) && (parseNum(col(r, "qty"), numOpt) || {}).value > 0;
      if (badStatus && !keptFill) { rejected.push({ line, reason: "Trạng thái lệnh bỏ qua: {v}", params: { v: stRaw } }); continue; }
      const tm = parseTime(col(r, "time"), opt);
      if (tm.error) { rejected.push({ line, reason: tm.error, params: tm.params }); continue; }
      const pair = parsePair(col(r, "pair"));
      if (!pair) { rejected.push({ line, reason: "Không đọc được cặp giao dịch: {v}", params: { v: col(r, "pair") || "—" } }); continue; }
      if (FIAT_SET.has(pair.quote)) { rejected.push({ line, reason: "Tiền pháp định {q} chưa hỗ trợ (sổ chỉ tính USD)", params: { q: pair.quote } }); continue; }
      const side = parseSide(col(r, "side"), bMeansSell);
      if (!side) { rejected.push({ line, reason: "Không rõ chiều mua/bán: {v}", params: { v: col(r, "side") || "—" } }); continue; }

      const amb = ["qty", "price", "total", "fee"].map(f => col(r, f)).find(ambiguous);
      if (amb) { rejected.push({ line, reason: "Số mơ hồ ({v}) — chọn dấu thập phân ở mục Ghép cột", params: { v: amb } }); continue; }
      const qP = parseNum(col(r, "qty"), numOpt), pP = parseNum(col(r, "price"), numOpt), tP = parseNum(col(r, "total"), numOpt);
      if (!qP || !pP || !tP) { rejected.push({ line, reason: "Số lượng, giá hoặc tổng không hợp lệ" }); continue; }
      let qty = qP.value, price = pP.value, total = tP.value;
      if (price == null && qty > 0 && total != null && total >= 0) price = total / qty;
      if (qty == null && price > 0 && total != null && total > 0) qty = total / price;
      if (!(qty > 0) || !(price >= 0) || !Number.isFinite(qty) || !Number.isFinite(price)) {
        rejected.push({ line, reason: "Thiếu số lượng > 0 hoặc giá ≥ 0" }); continue;
      }
      if (total > 0 && price > 0) {
        const k = Math.log10(qty * price / total) / 3;
        if (Math.round(k) !== 0 && Math.abs(k - Math.round(k)) < 0.01) { rejected.push({ line, reason: "Số lượng × giá lệch tổng 1.000 lần — kiểm lại dấu thập phân" }); continue; }
      }
      if (total == null || !(total >= 0) || (keptFill && Math.abs(total / (qty * price) - 1) > 0.01)) total = qty * price;

      const fP = parseNum(col(r, "fee"), numOpt);
      if (!fP) { rejected.push({ line, reason: "Phí không hợp lệ: {v}", params: { v: col(r, "fee") } }); continue; }
      const feeVal = Math.max(0, (fP.value || 0) * feeSign);
      const feeCoinRaw = (col(r, "feeCoin") || fP.coin || "").trim().toUpperCase();
      const feeCoin = feeCoinRaw && CoinParse.isSymbol(feeCoinRaw) ? feeCoinRaw : "";
      const day = dayStr(tm.time);

      let legs;
      if (isUsd(pair.quote)) {
        const feeUsd = resolveFee(feeVal, feeCoin || pair.quote, pair.base, price, day, opt.prices, need, warnings, line);
        legs = [{ sym: pair.base, side, qty, price, fee: feeUsd, time: tm.time, dateOnly: tm.dateOnly, note: "" }];
      } else {
        const quoteUsd = lookupPrice(opt.prices, pair.quote, day);
        if (!quoteUsd) {
          need(pair.quote, day);
          rejected.push({ line, reason: "Thiếu giá ngày {d} của {q} cho cặp {p}", params: { d: day, q: pair.quote, p: `${pair.base}/${pair.quote}` } });
          continue;
        }
        const quoteQty = total > 0 ? total : qty * price;
        const usdValue = quoteQty * quoteUsd;
        const basePriceUsd = usdValue / qty;
        const feeUsd = resolveFee(feeVal, feeCoin || pair.quote, pair.base, basePriceUsd, day, opt.prices, need, warnings, line);
        const grp = `p-${pair.base}-${pair.quote}-${tm.time}-${i}`;
        const note = `${pair.base}/${pair.quote}`;
        legs = [
          { sym: pair.base, side, qty, price: basePriceUsd, fee: feeUsd, time: tm.time, dateOnly: tm.dateOnly, note, group: grp },
          { sym: pair.quote, side: side === "buy" ? "sell" : "buy", qty: quoteQty, price: quoteUsd, fee: 0, time: tm.time, dateOnly: tm.dateOnly, note, group: grp },
        ];
      }
      groups.push({ time: tm.time, legs });
    }

    // Normalize ascending files to newest-first while preserving tie order per file direction.
    const firstT = groups.length ? groups[0].time : 0, lastT = groups.length ? groups[groups.length - 1].time : 0;
    if (groups.length > 1 && firstT < lastT) groups.reverse();
    groups.sort((a, b) => b.time - a.time);
    const rawTxs = groups.flatMap(g => g.legs);
    const txs = opt.mergeFills === false ? rawTxs : mergeFills(rawTxs);
    return { txs, rejected, needPrice: [...needMap.values()], warnings, rawCount: rawTxs.length };
  }

  // Evidence from every number cell; conflicting or missing evidence → undefined.
  function guessDecimal(rows, m) {
    let comma = false, dot = false;
    const idxs = ["qty", "price", "total", "fee"].map(f => m[f]).filter(i => Number.isInteger(i) && i >= 0);
    for (const r of rows) {
      for (const i of idxs) {
        const s = String(r[i] ?? "").trim();
        if (RE_COMMA_DEC.test(s)) comma = true;
        if (RE_DOT_DEC.test(s)) dot = true;
      }
    }
    return comma === dot ? undefined : comma ? "," : ".";
  }

  function resolveFee(feeVal, feeCoin, baseCoin, basePriceUsd, day, prices, need, warnings, line) {
    if (!(feeVal > 0)) return 0;
    if (!feeCoin || isUsd(feeCoin)) return feeVal;
    if (feeCoin === baseCoin) return feeVal * basePriceUsd;
    const p = lookupPrice(prices, feeCoin, day);
    if (p) return feeVal * p;
    need(feeCoin, day);
    warnings.push({ line, reason: "Thiếu giá {c} ngày {d} — tạm tính phí = 0", params: { c: feeCoin, d: day } });
    return 0;
  }

  return { parse, guess, isFilledHeader, toTxs, mergeFills, parseNum, parsePair, parseTime, priceKey, dayStr };
})();

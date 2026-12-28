// Reads tables pasted from Excel / OMS: separator per line, quoted cells, and thousands marks told apart from decimal marks.
const PasteTable = (() => {
  const NUMBER = /^[-−–+(]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{1,3}(?:\.\d{3})+,\d+|\d+,\d{1,3}|0,\d+|\d+,\d+(?=%))[%)]*$/;
  const ANY_DECIMALS = /^[-−–+(]?\d+,\d+[%)]*$/;
  const RATE = /^[-−–+(]?\d{1,3},\d+[%)]*$/;
  // 35000,0 · 1000,500 · 985,1250 read just as well as two columns.
  const MAYBE_TWO = /^[-−–+(]?(?:\d{4,},[1-9]\d\d|[1-9]\d*,0|\d+,\d{4})\)?$/;
  const ONE_GROUP = /^-?[1-9]\d{0,2}([.,])\d{3}$/;
  const MANY_GROUPS = /^-?[1-9]\d{0,2}(?:(?:,\d{3}){2,}|(?:\.\d{3}){2,})$/;
  const SPACE_GROUPS = /^[-−–+(]?\d{1,3}(?:\s\d{3})+(?:[.,]\d+)?[%)]*$/;
  const SURE_GROUPS = /^\D?\d{1,2}\s|\s0\d\d|[.,]\d+\D*$/;
  // "a|b" neighbours that may be one number cut in half.
  const CUT_ZEROS = /^[-−–+(]?\d{1,3}\|0\d\d(?:[.,]\d+)?[%)]?$/;
  const CUT_BY_SPACE = /^[-−–+(]?[1-9]\d{0,2}\|\d{3}(?:[.,]\d+)?[%)]?$/;
  const CUT_WHEN_TOO_MANY = /^[-−–+(]?(?:\d{1,3}\|\d{3}\.\d+|(?:\d+|\d{1,3}(?:\.\d{3})+)\|(?:\d{1,3}|\d{3}[1-9]))[%)]?$/;
  const CUT_AT_END = /^[-−–+(]?(?:[1-9]\d{0,2}\|\d{3}(?:\.\d+)?|(?:\d{4,}|\d{1,3}(?:\.\d{3})+)\|(?!0\)?$)\d{1,2})\)?$/;
  const CUT_IN_SERIES = /^(?:\d{1,2}\|\d{3}|\d{3}\|0\d\d)(?:\.\d+)?$/;
  const SPACED_PAIRS = /^(?:[1-9]\d{0,2} \d{3}(?:[.,]\d+)?(?: |$))+$/;
  const NOTE_CELL = /^(?![-−–+(]?[.,]?\d)|^\d{1,4}[/.-]\d{1,2}[/.-]\d/;

  // Non-breaking and thin spaces between digits always group thousands; a plain space does so inside one cell of a comma line.
  const joinHardSpaces = s => s.replace(/(^|[ \t\r\n]|[^\d.,\s])(\d{1,3}(?:[^\S \t\r\n]\d{3})+)(?!\d)/g, (m, before, digits) => before + digits.replace(/\s/g, ""));
  const joinSpaces = s => s.replace(/((?:^|,)\s*[-−–+(]?)(\d{1,3}(?: \d{3})+)(?=[.,]\d|\s*[%)]?\s*(?:,|$))/g, (m, before, digits) => before + digits.replace(/ /g, ""));
  const least = (min, cells) => (typeof min === "function" ? min(cells) : min);

  function split(line, sep) {
    const out = [];
    let text = "", quoted = false, open = false, start = 0;
    for (let i = 0; i <= line.length; i++) {
      const c = line[i];
      if (i === line.length || (c === sep && !open)) {
        const prev = out[out.length - 1];
        out.push({
          text: text.trim(), quoted,
          spaced: Boolean(prev) && /\s/.test(line[start] || ""),
          glued: Boolean(prev) && !quoted && !prev.quoted && /\S/.test(line[start] || " ") && /\S/.test(line[start - 2] || " "),
        });
        text = ""; quoted = false; start = i + 1;
      } else if (c === '"' && open && line[i + 1] === '"') { text += c; i++; }
      else if (c === '"' && (open || !text.trim())) { open = !open; quoted = true; }
      else text += c;
    }
    return out;
  }

  function cutNumber(list, isCut) {
    const bare = c => (SPACE_GROUPS.test(c.text) ? c.text.replace(/\s/g, "") : c.text);
    const i = list.findIndex((c, k) => k > 0 && c.glued && isCut(bare(list[k - 1]) + "|" + bare(c), k === list.length - 1));
    return i > 0 ? { a: list[i - 1].text, b: list[i].text } : null;
  }

  // In "a, b,c" a bare comma belongs to the number, as long as enough columns are left.
  function joinGlued(list, min, max, used) {
    const runs = [];
    for (const c of list) { if (c.glued) runs[runs.length - 1].push(c); else runs.push([c]); }
    const textOf = run => run.map(c => c.text).join(",");
    const joined = test => runs.flatMap(run => {
      const raw = textOf(run);
      const body = raw.replace(suffix, "");
      return run.length > 1 && test(body) ? [{ text: raw }] : run;
    });
    const sure = joined(t => NUMBER.test(t) && !MAYBE_TWO.test(t)), all = joined(t => NUMBER.test(t) || ANY_DECIMALS.test(t));
    const kept = sure.length >= min ? sure : list;
    if (used(kept) > max && all.length >= min) return { list: all, cut: null };
    const doubt = kept.length > min && runs.find(run => MAYBE_TWO.test(textOf(run)));
    return { list: kept, cut: doubt ? { a: doubt[0].text, b: doubt[1].text } : null };
  }

  function cellsOf(raw, min, max, optionalFrom) {
    const bare = raw.replace(/"[^"]*"/g, ""), sep = ["\t", ";"].find(s => bare.includes(s));
    if (sep) return { cells: split(raw, sep).map(c => c.text), cut: null };
    const line = joinHardSpaces(raw).replace(/(\d) +(?=%)/g, "$1"), words = line.trim().split(/\s+/);
    const bySpace = !line.includes(",") || (words.length >= least(min, words) && words.every(w => !w.includes(",") || NUMBER.test(w) || ANY_DECIMALS.test(w)));
    let list = bySpace ? words.map(text => ({ text, glued: true })) : split(joinSpaces(line), ","), cut = null;
    const need = least(min, list.map(c => c.text)), spaced = !bySpace && list.some(c => c.spaced);
    const used = cells => { let n = cells.length; while (n > max && NOTE_CELL.test(cells[n - 1].text)) n--; return n; };
    if (spaced) ({ list, cut } = joinGlued(list, need, max, used));
    const over = used(list) > max, extra = list.length > need;
    const dotGroups = list.filter(c => /^\d{1,3}\.\d{3}$/.test(c.text)).length > 1; // 1.000 and 120.000 in one line: "50,120.000" is two columns
    cut = cut || cutNumber(list, (pair, last) => CUT_ZEROS.test(pair) || (bySpace
      ? (over || extra) && CUT_BY_SPACE.test(pair)
      : !(over && last && /\|0+$/.test(pair)) // ",00" past the last column changes nothing
        && ((over && CUT_WHEN_TOO_MANY.test(pair)) || (!spaced && last && extra && CUT_AT_END.test(pair) && !(dotGroups && /\|\d{3}\.\d{3}$/.test(pair))))));
    if (!cut && optionalFrom && !spaced && list.length > optionalFrom)
      cut = cutNumber(list.slice(optionalFrom), pair => CUT_BY_SPACE.test(pair));
    return { cells: list.map(c => c.text), cut };
  }

  // What the cells that can be read only one way tell about the column: decimal mark, 3-decimal cells, usual size (log10).
  function evidence(bodies) {
    const marks = new Set(), sizes = [];
    let three = false;
    for (const s of bodies) {
      if (!/^-?[\d.,]+$/.test(s) || ONE_GROUP.test(s)) continue;
      const found = s.match(/[.,]/g) || [], last = found[found.length - 1], thousands = found.length > 1 && found.every(m => m === last);
      if (last) marks.add(thousands ? (last === "," ? "." : ",") : last);
      if (!thousands && /[.,]\d{3}$/.test(s)) three = true;
      const size = Math.log10(Math.abs(Num.read(s).value));
      if (Number.isFinite(size)) sizes.push(size);
    }
    return { mark: marks.size === 1 ? [...marks][0] : "", three, size: sizes.reduce((a, b) => a + b, 0) / sizes.length };
  }

  const currency = /(?:vn[dđ]|[đ₫])$/i;
  const suffix = /\s*(?:vn[dđ]|[đ₫]|k|tr|tỷ|ty|triệu|trieu|bn)$/i;
  function clean(raw) {
    const s = String(raw ?? "").trim().replace(currency, "").trim().replace(/[−–]/g, "-").replace(/^([-+(])\s+/, "$1").replace(/\s+(?=[%)])/g, "");
    if (/\d\s+\d/.test(s) && !SPACE_GROUPS.test(s)) return "?"; // two values in one cell
    return s.replace(/\s/g, "").replace(/^\+(?=\S)/, "").replace(/^\(([\d.,]+%?)\)$/, "-$1");
  }

  const ambiguousUnit = s => /^[+-]?\d+[.,]\d{3}(?:k|tr|tỷ|ty|triệu|trieu|bn)$/i.test(s);

  // "big" = money, price, quantity: 35,000 is 35 thousand. "rate" = percent, years: 5,500 is five and a half.
  function column(raws, kind) {
    const big = kind === "big", texts = raws.map(clean), bodies = texts.map(s => s.replace(/%$/, "")), { mark, three, size } = evidence(bodies), notes = new Map();
    const values = texts.map((s, i) => {
      if (ambiguousUnit(s)) return { value: NaN, pct: false };
      const unit = /^(-?\d+(?:[.,]\d+)?)(k|tr|tỷ|ty|triệu|trieu|bn)$/i.exec(s);
      if (unit) return { value: Number(unit[1].replace(",", ".")) * Num.read("1" + unit[2]).value, pct: false };
      const body = bodies[i], pct = s !== body, group = ONE_GROUP.exec(body), plain = Num.read(s);
      if ((plain.expr && /\d[-/:÷]\d/.test(s)) || (big && plain.pct)) return { value: NaN, pct: false }; // a date, a time, 1000/1000, 15%
      if (group) {
        const small = Number(body.replace(group[1], ".")), isDecimal = !big || (mark === group[1] && (three || !(size >= Math.log10(Math.abs(small)) + 1.5)));
        if (big && isDecimal && currency.test(String(raws[i]).trim())) return { value: NaN, pct: false };
        const value = isDecimal ? small : Number(body.replace(group[1], ""));
        const agreed = mark && mark !== group[1], doubted = mark && !isDecimal;
        if (big && !agreed && (doubted || plain.value !== value) && !notes.has(isDecimal)) {
          notes.set(isDecimal, isDecimal
            ? T("Đã đọc “{a}” là {b} (dấu thập phân, theo các số khác trong cột). Nếu đó là số hàng nghìn, hãy gõ “{c}”.", { a: body, b: Num.fmt(value, 3), c: body.replace(group[1], "") })
            : T("Đã đọc “{a}” là {b} (dấu ngăn hàng nghìn). Nếu đó là số thập phân, hãy gõ “{c}”.", { a: body, b: Num.fmt(value, 0), c: body.replace(",", ".") + "0" }));
        }
        return { value, pct };
      }
      if (MANY_GROUPS.test(body)) return { value: Number(body.replace(/[.,]/g, "")), pct };
      if (/^-?0[.,]\d+$/.test(body)) return { value: Number(body.replace(",", ".")), pct };
      return plain;
    });
    return { values, notes };
  }

  // → { rows: [{ n, at, first, line, cells, problem }], num(row, i), rate(row, i), notes() }; min/max = column count the caller accepts, min may be a function of the cells.
  function read(text, { min, max, align, optionalFrom }) {
    const rows = [], columns = new Map(), notes = new Map();
    String(text ?? "").normalize("NFC").split(/\r?\n/).forEach((l, k) => {
      if (!l.trim()) return;
      const line = l.replace(/^[^\S\t]+|[^\S\t]+$/g, ""), n = k + 1, { cells, cut } = cellsOf(line, min, max, optionalFrom);
      const problem = cut ? T("Dòng {n}: không rõ “{a}” và “{b}” là một số hay hai cột. Hãy dán thẳng từ Excel, ngăn cột bằng dấu chấm phẩy, hoặc viết số liền như 35000.", { n, ...cut }) : "";
      rows.push({ n, at: rows.length, first: !rows.length, line, cells: cells.map(c => (/^[-−–—]$/.test(c) ? "" : c)), problem });
    });
    if (rows.every(r => r.line.startsWith("\t") && r.cells.length > least(min, r.cells.slice(1)))) rows.forEach(r => r.cells.shift()); // an empty Excel column on the left
    if (align) align(rows);
    for (const row of rows) {
      const unit = row.cells.find(c => ambiguousUnit(clean(c)));
      if (unit) row.problem = T("Dòng {n}: “{s}” không rõ dấu ngăn. Hãy viết như 1250tr hoặc 1,25tr.", { n: row.n, s: unit });
    }
    const reader = kind => (row, i) => {
      const key = kind + i;
      if (!columns.has(key)) {
        const col = column(rows.map(r => (r.problem ? "" : r.cells[i])), kind);
        columns.set(key, col.values);
        for (const [way, note] of col.notes) if (!notes.has(way)) notes.set(way, note);
      }
      return columns.get(key)[row.at];
    };
    const num = reader("big");
    function date(row, i, parse) {
      const key = "date" + i;
      if (!columns.has(key)) {
        const result = PasteColumns.dates(rows.map(r => r.problem ? "" : r.cells[i]), parse);
        columns.set(key, result.values);
        if (result.note) notes.set(key, result.note);
        if (result.ambiguous && rows.some(r => r.cells.some(c => /^-?\d{1,3}(,\d{3})+(?:\.\d+)?$/.test(clean(c)))))
          notes.set("checkDay", T("Đang đọc ngày/tháng. Bảng dùng dấu phẩy ngăn nghìn, hãy kiểm tra lại thứ tự ngày và tháng."));
      }
      return columns.get(key)[row.at];
    }
    function price(row, i, cw = false) {
      const cell = num(row, i), v = cell.value;
      if (v > 0 && v < 1000 && (!Number.isInteger(v) || (!cw && v < 100)))
        notes.set("price" + row.n, T("Dòng {n}: giá {v} đ có thể đang ghi theo nghìn đồng. Hãy kiểm tra, giá chưa được nhân 1.000.", { n: row.n, v: Num.fmt(v, 6) }));
      return cell;
    }
    return { rows, num, price, date, rate: reader("rate"), notes: () => [...notes.values()] };
  }

  // A min for tables whose optional last column means "none" when it is 0: "26000,0" is then the same row either way.
  const orZero = min => cells => (cells.length > min && /^0{1,2}$/.test(cells[cells.length - 1]) ? min + 1 : min);

  // The first line is a heading only when none of its number columns holds a number.
  const heading = (row, ...cols) => row.first && cols.every(i => !/^[-−–+(]?\s*[.,]?\d/.test(row.cells[i] ?? ""));

  // "1 243,6": a neighbour over ten times bigger is the rest of the same number, not the next price.
  const jumps = pair => { const [a, b] = pair.split("|"); return /^\d{1,3}\|\d{3}(?:[.,]\d+)?$/.test(pair) && b.replace(",", ".") > 10 * a; };

  // "98 785 102 460" may be two prices; "985 990 987 991" stays four, because prices of one list are close to each other.
  const paired = words => {
    const sizes = words.map(w => parseFloat(w)), low = Math.min(...sizes);
    return SPACED_PAIRS.test(words.join(" ")) && (low < 100 || Math.max(...sizes) > 1.5 * low);
  };

  // A plain list of numbers on one or many lines → { cells, values, notes, problem }.
  function series(text, kind) {
    const src = joinHardSpaces(String(text ?? "").trim()), big = kind === "big", lines = src.split(/[\r\n]+/).map(l => l.trim()).filter(Boolean);
    const listed = /[;\t]|,\s/.test(src), grouped = big && (listed || (lines.length > 1 && lines.every(l => SPACE_GROUPS.test(l) || !/\s/.test(l))));
    const cells = [], groups = [];
    let cut = null;
    for (const seg of src.split(/[;\r\n\t]+|,\s+/).map(s => s.trim())) {
      if (grouped && SPACE_GROUPS.test(seg)) { groups.push(seg); cells.push(seg); continue; }
      const words = seg.replace(/(\d) +(?=(?:vn[dđ]|[đ₫]|k|tr|tỷ|ty|triệu|trieu|bn)(?:\s|$))/gi, "$1").split(/\s+/).map(w => w.replace(/^,+|,+$/g, "")).filter(Boolean);
      if (big && !cut) cut = cutNumber(words.map(w => ({ text: w, glued: true })), pair => CUT_ZEROS.test(pair) || jumps(pair) || paired(words));
      for (const word of words) {
        const body = word.replace(suffix, "");
        if (body !== word && (NUMBER.test(body) || ANY_DECIMALS.test(body))) { cells.push(word); continue; }
        const parts = word.split(",").filter(Boolean), one = parts.length === 2 && (NUMBER.test(word) || (!big && RATE.test(word)));
        if (big && !one && !cut) cut = cutNumber(parts.map(p => ({ text: p, glued: true })), pair => CUT_IN_SERIES.test(pair));
        cells.push(...(one ? [word] : parts));
      }
    }
    const unit = cells.find(c => ambiguousUnit(clean(c)));
    if (unit) return { cells, values: [], notes: [], problem: T("“{s}” không rõ dấu ngăn. Hãy viết như 1250tr hoặc 1,25tr.", { s: unit }) };
    const col = column(cells, kind), notes = [...col.notes.values()];
    if (groups.length && !groups.some(g => SURE_GROUPS.test(g))) {
      const [a, b] = groups[0].split(/\s/);
      if (listed) notes.push(T("Đã đọc “{a}” là {b} (dấu cách ngăn hàng nghìn). Nếu đó là hai số, hãy viết mỗi số một dòng.", { a: groups[0], b: Num.fmt(Number(groups[0].replace(/\D/g, "")), 0) }));
      else cut = cut || { a, b };
    }
    return {
      cells, values: col.values.map(v => v.value), notes,
      problem: cut ? T("Không rõ “{a}” và “{b}” là một số hay hai số. Hãy viết mỗi số một dòng, hoặc viết số liền như 35000.", cut) : "",
    };
  }

  const fold = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

  // A lone "B" is Buy in a B/S column but Bán in an M/B column; "" = the column does not tell. A "Mua/Bán" heading proves nothing.
  function letterB(raws) {
    const words = raws.map(fold);
    const vn = words.some(w => /^(mua|m|ban)$|\bm\/b\b/.test(w)), en = words.some(w => /^(buy|sell|s)$|\bb(uy)?\/s(ell)?\b/.test(w));
    return vn === en ? "" : vn ? "SELL" : "BUY";
  }

  function side(raw, b) {
    const w = fold(raw);
    return w === "b" ? b : /^(buy|mua|m)\b/.test(w) ? "BUY" : /^(sell|ban|s)\b/.test(w) ? "SELL" : "";
  }

  // Writes a number with the decimal mark of the UI language; 35,125 alone would come back as 35125, so it gets a 4th decimal.
  const text = n => { const s = Num.plain(n); return ONE_GROUP.test(s.replace("−", "-")) ? s + "0" : s; };

  function join(rows) {
    const cells = rows.map(r => r.map(c => String(c ?? "").replace(/[;\t"]+/g, " ").trim()));
    const sep = cells.some(r => r.some(c => c.includes(","))) ? "; " : ", ";
    return cells.map(r => r.join(sep)).join("\n");
  }

  return { read, table: PasteColumns.table, dates: PasteColumns.dates, orZero, heading, column, series, letterB, side, text, join };
})();

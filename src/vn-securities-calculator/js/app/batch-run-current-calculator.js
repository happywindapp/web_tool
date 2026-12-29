// Pure batch runner for the currently open calculator: header matching (VI/EN label or key), strict PasteTable parsing, and chunked execution.
const BatchRun = (() => {
  const MAX_ROWS = 2000;
  const CHUNK_MS = 12;
  const TABLE_TYPES = new Set(["table", "trades", "multiline", "lines"]);

  const isTableField = f => Boolean(f && (TABLE_TYPES.has(f.type) || f.table === true));
  const isRateField = f => Boolean(f && (f.type === "pct" || f.rate === true));
  const fold = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d").replace(/\s+/g, " ").trim();
  const stripParen = s => fold(String(s ?? "").replace(/\([^)]*\)/g, " "));
  const enOf = vi => (typeof SecEnDict !== "undefined" ? SecEnDict.get(vi) : (typeof T === "function" ? T(vi) : vi));
  const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const wordPrefix = (short, full) => Boolean(short && full && short.length >= 2 && (full === short || full.startsWith(short + " ")));

  function formatCellValue(f, val) {
    if (val === "" || val == null) return "";
    if (f.type === "pct") return typeof val === "number" && Number.isFinite(val) ? PasteTable.text(val * 100) : String(val);
    if (f.type === "num") return typeof val === "number" && Number.isFinite(val) ? PasteTable.text(val) : String(val);
    if (f.type === "list") return Array.isArray(val) ? val.map(PasteTable.text).join("; ") : String(val);
    if (f.type === "series") {
      const s = String(val);
      if (!/[\r\n]/.test(s)) return s;
      const sep = /,/.test(s) ? "; " : ", ";
      return s.split(/\r?\n+/).map(x => x.trim()).filter(Boolean).join(sep);
    }
    return String(val).replace(/[\t\r\n]+/g, " ");
  }

  function sampleRow(spec, vals) {
    if (!spec) return { headers: [], values: [], fields: [], tsv: "" };
    const fields = (spec.fields || []).filter(f => CalcRunner.isVisible(f, vals) && !isTableField(f));
    const headers = fields.map(f => T(f.label));
    const values = fields.map(f => formatCellValue(f, vals[f.k]));
    return { headers, values, fields, tsv: headers.join("\t") + "\n" + values.join("\t") };
  }

  function buildFieldIndex(spec) {
    const fields = spec.fields || [];
    const byKey = new Map();
    const byExact = new Map();
    const byShort = new Map();
    const push = (map, k, f) => {
      if (!k) return;
      const arr = map.get(k);
      if (!arr) map.set(k, [f]);
      else if (!arr.includes(f)) arr.push(f);
    };
    for (const f of fields) {
      byKey.set(fold(f.k), f);
      const vi = f.label || "", en = enOf(vi);
      push(byExact, fold(vi), f);
      push(byExact, fold(en), f);
      push(byShort, stripParen(vi), f);
      push(byShort, stripParen(en), f);
    }
    return { fields, byKey, byExact, byShort };
  }

  const NAME_HEAD = /^(ma|ten|name|code|symbol|ticker|sym|trai phieu|co phieu|chung khoan|quy|bond|stock|fund|warrant|cw|khach hang|tai khoan|issuer|trader)(?![a-z0-9])/;
  const LABEL_HEAD = /^(stt|no|id|#|ghi chu|note)(?![a-z0-9])/;
  const words = s => stripParen(s).split(/[^a-z0-9]+/).filter(Boolean);

  function oneTypo(a, b) {
    const short = Math.min(a.length, b.length), long = Math.max(a.length, b.length);
    let i = 0, j = 0;
    while (i < short && a[i] === b[i]) i++;
    while (j < short - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    return long - i - j <= 1;
  }

  // Same prefix rule as wordPrefix, but tolerating one wrong letter in a word of 5+ letters ("date" is a real word, not "dated").
  function nearField(raw, fields) {
    const q = words(raw);
    if (!q.length) return null;
    const accented = /[^\x00-\x7f]/.test(raw);
    const key = fold(raw), isName = NAME_HEAD.test(key);
    if (isName && q.length < 2) return null;
    return fields.find(f => (key.length >= 6 && oneTypo(key, fold(f.k))) || (accented ? [f.label] : [f.label, enOf(f.label)]).some(label => {
      const w = words(label);
      return q.length <= w.length && q.every((x, i) => x === w[i] || (x !== "date" && Math.min(x.length, w[i].length) >= 4 && Math.max(x.length, w[i].length) >= 5 && oneTypo(x, w[i])));
    })) || null;
  }

  function matchHeaderCell(raw, idx) {
    const q = fold(raw);
    if (!q) return { field: null, dup: null };
    if (idx.byKey.has(q)) return { field: idx.byKey.get(q), dup: null };
    const exact = idx.byExact.get(q);
    if (exact) return exact.length === 1 ? { field: exact[0], dup: null } : { field: null, dup: exact };
    const sh = idx.byShort.get(q);
    if (sh) return sh.length === 1 ? { field: sh[0], dup: null } : { field: null, dup: sh };
    const qNoParen = stripParen(raw);
    const pref = idx.fields.filter(f => {
      const vi = f.label || "", en = enOf(vi);
      return wordPrefix(qNoParen, stripParen(vi)) || wordPrefix(qNoParen, stripParen(en));
    });
    if (pref.length === 1) return { field: pref[0], dup: null };
    if (pref.length > 1) return { field: null, dup: pref };
    if (raw.includes("%")) return matchHeaderCell(raw.replace(/%/g, " "), idx);
    return { field: null, dup: null };
  }

  function splitHeaderPreview(line) {
    const bare = line.replace(/"[^"]*"/g, "");
    const sep = ["\t", ";", ","].find(s => bare.includes(s));
    if (!sep) return line.trim().split(/\s+/);
    const out = [];
    let cur = "", open = false;
    for (let i = 0; i <= line.length; i++) {
      const c = line[i];
      if (i === line.length || (c === sep && !open)) { out.push(cur.trim()); cur = ""; }
      else if (c === '"' && open && line[i + 1] === '"') { cur += c; i++; }
      else if (c === '"' && (open || !cur.trim())) { open = !open; }
      else cur += c;
    }
    return out;
  }

  function detectHeader(text, spec) {
    const idx = buildFieldIndex(spec);
    const lines = String(text ?? "").normalize("NFC").split(/\r?\n/);
    let seen = 0;
    for (let k = 0; k < lines.length; k++) {
      const rawLine = lines[k];
      if (!rawLine.trim()) continue;
      if (++seen > 5) break;
      const line = rawLine.replace(/^[^\S\t]+|[^\S\t]+$/g, "");
      const bare = line.replace(/"[^"]*"/g, "");
      if (!["\t", ";", ","].some(s => bare.includes(s)) && !PasteColumns.isDate(line)) {
        const whole = matchHeaderCell(line, idx);
        if (whole.field || whole.dup) return { lineNum: k + 1, cells: [line], matches: [whole], trimmedLeft: false };
      }
      const cells = splitHeaderPreview(line);
      if (cells.some(PasteColumns.isDate)) continue;
      const matches = cells.map(c => matchHeaderCell(c, idx));
      const hasMatch = matches.some(m => m.field || m.dup);
      if (!hasMatch) continue;
      const trimmedLeft = rawLine.startsWith("\t") && cells.length > 1 && !cells[0];
      return { lineNum: k + 1, cells, matches, trimmedLeft };
    }
    return null;
  }

  function matchSelect(raw, field) {
    const opts = field.options || [];
    const trimmed = String(raw ?? "").trim();
    const q = fold(trimmed);
    const exactVal = opts.find(([v]) => String(v).toLowerCase() === trimmed.toLowerCase());
    if (exactVal) return exactVal[0];
    const exactLbl = opts.find(([, l]) => fold(l) === q || fold(enOf(l)) === q);
    if (exactLbl) return exactLbl[0];
    const headHits = opts.filter(([, l]) => {
      const vh = fold(String(l).split(/\s*[—–-]\s*/)[0]);
      const eh = fold(String(enOf(l)).split(/\s*[—–-]\s*/)[0]);
      return (q && vh === q) || (q && eh === q);
    });
    if (headHits.length === 1) return headHits[0][0];
    return null;
  }

  const impossibleDate = s => {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(String(s ?? "").trim());
    return Boolean(m && ((+m[1] > 12 && +m[2] > 12) || +m[1] > 31 || +m[2] > 31 || +m[1] < 1 || +m[2] < 1));
  };

  function resolveDateColumn(rows, col, parse, notes) {
    const raws = rows.map(r => (r.problem || impossibleDate(r.cells[col])) ? "" : r.cells[col]);
    const res = PasteColumns.dates(raws, parse);
    if (res.note) notes.push(res.note);
    if (res.ambiguous && rows.some(r => r.cells.some(c => /^-?\d{1,3}(,\d{3})+(?:\.\d+)?$/.test(String(c ?? "").trim())))) {
      notes.push(T("Đang đọc ngày/tháng. Bảng dùng dấu phẩy ngăn nghìn, hãy kiểm tra lại thứ tự ngày và tháng."));
    }
    return res.values;
  }

  function parse(text, spec, baseVals) {
    if (!spec) return { ok: false, error: T("Chưa chọn phép tính."), rows: [], notes: [], ignored: [] };
    const hdrInfo = detectHeader(text, spec);
    if (!hdrInfo) {
      return {
        ok: false,
        error: T("Không nhận ra dòng tiêu đề. Hãy dán dòng tiêu đề theo nhãn ô (VI/EN) hoặc tên khoá ô."),
        rows: [], notes: [], ignored: [],
      };
    }

    const headerErrors = [];
    const notes = [];
    const ignored = [];
    const mapped = [];
    const seenFields = new Set();
    const unmatched = [];
    const rawCells = hdrInfo.trimmedLeft ? hdrInfo.cells.slice(1) : hdrInfo.cells;
    const rawMatches = hdrInfo.trimmedLeft ? hdrInfo.matches.slice(1) : hdrInfo.matches;

    for (let i = 0; i < rawCells.length; i++) {
      const h = rawCells[i];
      const m = rawMatches[i];
      if (!h) {
        ignored.push("");
        continue;
      }
      if (m.dup) {
        headerErrors.push(T("Dòng {n}: cột “{c}” trùng giữa các ô ({keys}). Hãy dùng tên khoá.", {
          n: hdrInfo.lineNum, c: h, keys: m.dup.map(f => f.k).join(", "),
        }));
        continue;
      }
      if (!m.field) {
        unmatched.push({ col: i, header: h });
        continue;
      }
      if (isTableField(m.field)) {
        notes.push(T("Cột “{c}” là dữ liệu bảng — giữ nguyên giá trị đang có ở form.", { c: h }));
        continue;
      }
      if (seenFields.has(m.field.k)) {
        headerErrors.push(T("Dòng {n}: cột “{c}” trùng với ô “{k}” đã có trong bảng.", {
          n: hdrInfo.lineNum, c: h, k: m.field.k,
        }));
        continue;
      }
      seenFields.add(m.field.k);
      mapped.push({ col: i, header: h, field: m.field });
    }

    const is = re => u => re.test(fold(u.header));
    const nameCol = unmatched.find(is(NAME_HEAD)) || unmatched.find(is(LABEL_HEAD)) || unmatched[0] || null;
    const freeFields = (spec.fields || []).filter(f => !seenFields.has(f.k));
    for (const u of unmatched) {
      if (u !== nameCol) ignored.push(u.header);
      if (is(LABEL_HEAD)(u)) continue;
      const near = nearField(u.header, freeFields);
      if (near) {
        headerErrors.push(T("Dòng {n}: không nhận ra cột “{c}”, có phải ô “{l}”? Hãy sửa tiêu đề hoặc dùng khoá “{k}”.", {
          n: hdrInfo.lineNum, c: u.header, l: T(near.label), k: near.k,
        }));
      } else if (u === nameCol && !is(NAME_HEAD)(u)) notes.push(T("Cột “{c}” không khớp ô nào, đang dùng làm tên dòng.", { c: u.header }));
    }

    if (headerErrors.length) {
      return { ok: false, error: headerErrors.join(" "), rows: [], notes, ignored: ignored.filter(Boolean) };
    }
    const cleanIgnored = ignored.filter(Boolean);
    if (cleanIgnored.length) notes.push(T("Bỏ qua cột: {cols}", { cols: cleanIgnored.join(", ") }));

    const headerLen = rawCells.length;
    let src;
    if (headerLen === 1) {
      const rows = [];
      const colCache = new Map();
      const notes = new Map();
      String(text ?? "").normalize("NFC").split(/\r?\n/).forEach((l, k) => {
        const n = k + 1;
        if (n <= hdrInfo.lineNum || !l.trim()) return;
        const cell = l.trim();
        rows.push({ n, at: rows.length, first: !rows.length, line: l, cells: [/^[-−–—]$/.test(cell) ? "" : cell], problem: "" });
      });
      const reader = kind => (row, i) => {
        const key = kind + i;
        if (!colCache.has(key)) {
          const col = PasteTable.column(rows.map(r => r.cells[i]), kind);
          colCache.set(key, col.values);
          for (const [way, note] of col.notes) if (!notes.has(way)) notes.set(way, note);
        }
        return colCache.get(key)[row.at];
      };
      src = { rows, num: reader("big"), rate: reader("rate"), notes: () => [...notes.values()] };
    } else {
      let headerRow = null;
      const align = rows => {
        headerRow = rows.find(r => r.n === hdrInfo.lineNum) || null;
        if (headerRow) {
          rows.splice(0, headerRow.at + 1);
          rows.forEach((r, i) => {
            r.at = i;
            r.first = i === 0;
            if (r.cells.length !== headerLen && !r.problem) {
              r.problem = T("Dòng {n}: số cột ({got}) không khớp tiêu đề ({want}).", { n: r.n, got: r.cells.length, want: headerLen });
            }
          });
        }
      };
      src = PasteTable.read(text, { min: headerLen, max: headerLen, align });
    }
    let truncated = false;
    let dataRows = src.rows;
    if (dataRows.length > MAX_ROWS) {
      truncated = true;
      dataRows = dataRows.slice(0, MAX_ROWS);
      notes.push(T("Chỉ chạy {max} dòng đầu tiên (tổng {total} dòng).", { max: Num.fmt(MAX_ROWS, 0), total: Num.fmt(src.rows.length, 0) }));
    }

    // Order mapped fields: sel first (for showWhen), then spec field order so dependent showWhen checks see row values.
    const fieldOrder = new Map((spec.fields || []).map((f, i) => [f.k, i]));
    const orderedMapped = [...mapped].sort((a, b) => {
      const sa = a.field.type === "sel" ? 0 : 1, sb = b.field.type === "sel" ? 0 : 1;
      return sa !== sb ? sa - sb : (fieldOrder.get(a.field.k) ?? 0) - (fieldOrder.get(b.field.k) ?? 0);
    });

    const dateCols = new Map();
    const extraDateNotes = [];
    const getDate = (row, col) => {
      if (!dateCols.has(col)) dateCols.set(col, resolveDateColumn(dataRows, col, DayCount.toJd, extraDateNotes));
      return dateCols.get(col)[row.at];
    };

    const parsedRows = dataRows.map(row => {
      const rowName = nameCol ? String(row.cells[nameCol.col] ?? "").trim() : "";
      const inputCells = mapped.map(m => String(row.cells[m.col] ?? ""));
      if (row.problem) return { n: row.n, name: rowName, inputCells, vals: null, error: row.problem };

      const vals = structuredClone(baseVals || {});
      const errs = [];
      for (const m of orderedMapped) {
        const f = m.field;
        const raw = String(row.cells[m.col] ?? "").trim();
        const vis = CalcRunner.isVisible(f, vals);
        if (!raw) {
          if (f.opt) vals[f.k] = "";
          else if (vis) errs.push(T("Thiếu giá trị ở cột “{c}”.", { c: m.header }));
          continue;
        }
        if (f.type === "sel") {
          const optVal = matchSelect(raw, f);
          if (optVal == null) errs.push(T("Lựa chọn “{v}” ở cột “{c}” không hợp lệ.", { v: raw, c: m.header }));
          else vals[f.k] = optVal;
        } else if (f.type === "date") {
          const jd = getDate(row, m.col);
          if (!Number.isInteger(jd)) errs.push(T("Ngày “{v}” ở cột “{c}” không hợp lệ.", { v: raw, c: m.header }));
          else vals[f.k] = DayCount.toVn(jd);
        } else if (f.type === "pct") {
          const c = src.rate(row, m.col);
          if (!Number.isFinite(c.value)) errs.push(T("Số “{v}” ở cột “{c}” không hợp lệ.", { v: raw, c: m.header }));
          else vals[f.k] = c.value / 100;
        } else if (f.type === "num") {
          const c = isRateField(f) ? src.rate(row, m.col) : src.num(row, m.col);
          if (!Number.isFinite(c.value)) errs.push(T("Số “{v}” ở cột “{c}” không hợp lệ.", { v: raw, c: m.header }));
          else vals[f.k] = c.value;
        } else if (f.type === "list") {
          const s = PasteTable.series(raw, "rate");
          if (s.problem || !s.values.length || s.values.some(x => !Number.isFinite(x))) {
            errs.push(s.problem || T("Danh sách số “{v}” ở cột “{c}” không hợp lệ.", { v: raw, c: m.header }));
          } else vals[f.k] = s.values;
        } else {
          vals[f.k] = raw;
        }
      }
      if (errs.length) {
        return { n: row.n, name: rowName, inputCells, vals: null, error: T("Dòng {n}: {msg}", { n: row.n, msg: errs.join(" ") }) };
      }
      return { n: row.n, name: rowName, inputCells, vals, error: "" };
    });

    for (const n of [...src.notes(), ...extraDateNotes]) if (!notes.includes(n)) notes.push(n);
    return {
      ok: true,
      error: "",
      headerLine: hdrInfo.lineNum,
      nameCol,
      mapped,
      ignored: cleanIgnored,
      notes,
      truncated,
      rows: parsedRows,
    };
  }

  // Inputs a run takes from the form: pasted columns override the rest, the share-link choice changes no result.
  function formSig(vals, profile, parsed) {
    const fromTable = new Set(parsed.mapped.map(m => m.field.k));
    return JSON.stringify([Object.entries(vals || {}).filter(([k]) => !fromTable.has(k)), { ...profile, shareIncludeCfg: undefined }]);
  }

  function runChunked({ parsed, spec, ctx, chunkMs = CHUNK_MS, onProgress, onDone, isCancelled }) {
    const items = parsed && parsed.ok ? parsed.rows : [];
    const total = items.length;
    const outputLabels = [];
    const outputSet = new Set();
    const outRows = [];
    let index = 0, okCount = 0, errCount = 0;

    function finish(stopped) {
      const result = { rows: outRows, outputLabels, total, done: index, okCount, errCount, stopped };
      if (onDone) onDone(result);
      return result;
    }

    function step() {
      if (isCancelled && isCancelled()) return finish(true);
      const t0 = nowMs();
      while (index < total) {
        if (isCancelled && isCancelled()) return finish(true);
        const item = items[index++];
        if (item.error) {
          errCount++;
          outRows.push({ n: item.n, name: item.name, inputCells: item.inputCells, ok: false, error: item.error, valuesByLabel: {} });
        } else {
          const res = CalcRunner.run(spec, item.vals, ctx);
          if (res.errors && res.errors.length) {
            errCount++;
            outRows.push({ n: item.n, name: item.name, inputCells: item.inputCells, ok: false, error: res.errors.join(" "), valuesByLabel: {} });
          } else {
            okCount++;
            const valuesByLabel = {};
            for (const r of res.results || []) {
              if (!r || !r.label) continue;
              if (!outputSet.has(r.label)) { outputSet.add(r.label); outputLabels.push(r.label); }
              valuesByLabel[r.label] = r;
            }
            outRows.push({ n: item.n, name: item.name, inputCells: item.inputCells, ok: true, error: "", valuesByLabel, res });
          }
        }
        if (nowMs() - t0 >= chunkMs) break;
      }
      if (onProgress) onProgress({ done: index, total, okCount, errCount });
      if (index < total) {
        setTimeout(step, 0);
        return null;
      }
      return finish(false);
    }

    setTimeout(step, 0);
    return { total };
  }

  function formatExportValue(r) {
    if (!r) return "";
    if (r.text != null) return String(r.text);
    if (!Number.isFinite(r.v)) return "";
    return r.pct ? Num.pct(r.v, r.d) : Num.fmt(r.v, r.d);
  }

  const warningsOf = row => (row.res && Array.isArray(row.res.warnings) ? row.res.warnings.join(" ") : "");
  const hasWarnings = result => Boolean(result && result.rows && result.rows.some(warningsOf));

  function buildExport(parsed, result) {
    const hasName = Boolean(parsed && parsed.nameCol);
    const hasWarn = hasWarnings(result);
    const headers = [
      "Dòng",
      ...(hasName ? [parsed.nameCol.header] : []),
      ...(parsed && parsed.mapped ? parsed.mapped.map(m => m.header) : []),
      ...(result && result.outputLabels ? result.outputLabels : []),
      ...(hasWarn ? ["Cảnh báo"] : []),
      "Lỗi",
    ];
    const rows = (result && result.rows ? result.rows : []).map(row => [
      row.n,
      ...(hasName ? [row.name] : []),
      ...row.inputCells,
      ...(result.outputLabels || []).map(lbl => formatExportValue(row.valuesByLabel[lbl])),
      ...(hasWarn ? [warningsOf(row)] : []),
      row.error || "",
    ]);
    return { headers, rows };
  }

  return {
    MAX_ROWS, CHUNK_MS, isTableField, isRateField,
    sampleRow, detectHeader, parse, formSig, runChunked, buildExport, warningsOf, hasWarnings,
  };
})();

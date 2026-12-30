// Parses pasted DB catalog metadata (TSV, CSV, Markdown table, JSON array) into the exact shape of SqlDdlScript.parse.
const DbMetaToSchema = (() => {
  const EXPECTED_COLS = ["total", "kind", "schema_name", "table_name", "ordinal", "item_name", "type_text", "nullable", "default_text", "ref_schema", "ref_table", "ref_item", "extra"];
  const VALID_KINDS = new Set(["table", "column", "pk", "unique", "index", "fk", "enum"]);
  const NULL_TOKENS = new Set(["", "null", "<null>", "[null]", "(null)"]);
  const cleanCell = v => {
    const s = String(v ?? "").trim();
    return NULL_TOKENS.has(s.toLowerCase()) ? "" : s;
  };
  const keyOf = (schema, name) => `${String(schema || "").toLowerCase()}\0${String(name || "").toLowerCase()}`;

  function normalizeMssqlType(typeName, maxLength, precision, scale) {
    const t = String(typeName || "").trim().toLowerCase();
    const len = Number(maxLength);
    if (t === "nvarchar" || t === "nchar") return `${t}(${len === -1 ? "max" : Math.floor(len / 2)})`;
    if (t === "varchar" || t === "char" || t === "varbinary" || t === "binary") return `${t}(${len === -1 ? "max" : len})`;
    if (t === "decimal" || t === "numeric") return `${t}(${Number(precision)},${Number(scale)})`;
    if (/^(?:datetime2|time|datetimeoffset)$/.test(t) && scale !== undefined && Number(scale) !== 7) return `${t}(${Number(scale)})`;
    return t;
  }

  function splitCsvLine(line, delim) {
    const out = [];
    let cur = "", inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur += ch;
      } else if (ch === '"' && cur === "") {
        inQ = true;
      } else if (ch === delim) {
        out.push(cur); cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  function parseCsv(text, delim) {
    const rows = [], lines = text.replace(/\r\n?/g, "\n").split("\n");
    for (const line of lines) {
      if (!line.replace(/[ \t]/g, "")) continue;
      rows.push(splitCsvLine(line, delim));
    }
    return rows;
  }

  function parseMarkdown(text) {
    const rows = [], lines = text.replace(/\r\n?/g, "\n").split("\n");
    for (const raw of lines) {
      const t = raw.trim();
      if (!t || !t.includes("|")) continue;
      const stripped = t.replace(/^\||(?<!\\)\|$/g, "");
      const cells = stripped.split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, "|"));
      if (cells.every(c => /^:?-+:?$/.test(c))) continue;
      rows.push(cells);
    }
    return rows;
  }

  function parseJson(text) {
    const data = JSON.parse(text);
    if (!Array.isArray(data)) throw new Error(T("JSON phải là một mảng các dòng."));
    if (!data.length) return [];
    if (Array.isArray(data[0])) return data;
    return [EXPECTED_COLS, ...data.map(obj => {
      if (!obj || typeof obj !== "object") throw new Error(T("Mỗi phần tử JSON phải là object hoặc mảng."));
      const lower = new Map(Object.entries(obj).map(([k, v]) => [k.toLowerCase(), v]));
      return EXPECTED_COLS.map(c => lower.has(c) ? lower.get(c) : "");
    })];
  }

  function parseRawRows(text) {
    // Preserve trailing tabs on the last TSV line so empty trailing columns are not stripped.
    const t = String(text ?? "").replace(/^\uFEFF/, "").replace(/^(?:\r?\n)+|(?:\r?\n)+$/g, "");
    if (!t.trim()) throw new Error(T("Chưa có dữ liệu kết quả query để đọc."));
    const trimmed = t.trimStart();
    if (trimmed[0] === "[" || trimmed[0] === "{") return parseJson(trimmed);
    const first = t.split(/\r?\n/, 1)[0];
    if (/^\|.*\|$/.test(first.trim()) || (first.includes("|") && /\n\s*\|?\s*:?-+:?\s*\|/.test(t))) return parseMarkdown(t);
    if (first.includes("\t")) return parseCsv(t, "\t");
    return parseCsv(t, ",");
  }

  function isHeaderRow(cells) {
    const lower = cells.map(c => String(c ?? "").trim().toLowerCase());
    return lower.includes("kind") && (lower.includes("table_name") || lower.includes("total"));
  }

  function parseExtra(extra) {
    const out = { auto: false, calc: false, unique: false, expr: false, note: "", onDelete: "", onUpdate: "" };
    if (!extra) return out;
    let s = extra;
    const noteIdx = s.search(/(?:^|;)note=/i);
    if (noteIdx >= 0) {
      out.note = s.slice(noteIdx + (s[noteIdx] === ";" ? 6 : 5)).trim();
      s = s.slice(0, noteIdx);
    }
    const parts = s.split(";").map(p => p.trim()).filter(Boolean);
    let recognized = !!out.note;
    for (const p of parts) {
      const m = /^([A-Za-z]+)=(.*)$/.exec(p);
      if (!m) continue;
      const k = m[1].toLowerCase(), v = m[2].trim();
      if (k === "auto") { out.auto = v === "1" || v === "true"; recognized = true; }
      else if (k === "calc") { out.calc = v === "1" || v === "true"; recognized = true; }
      else if (k === "unique") { out.unique = v === "1" || v === "true"; recognized = true; }
      else if (k === "expr") { out.expr = v === "1"; recognized = true; }
      else if (k === "ondelete") { out.onDelete = v.toLowerCase(); recognized = true; }
      else if (k === "onupdate") { out.onUpdate = v.toLowerCase(); recognized = true; }
    }
    if (!recognized) out.note = extra.trim();
    return out;
  }

  function parseDefault(raw) {
    let s = String(raw || "").trim();
    if (!s) return null;
    if (/nextval\s*\(/i.test(s)) return { auto: true };
    while (s.startsWith("(") && s.endsWith(")")) {
      let depth = 0, wraps = true;
      for (let i = 0; i < s.length - 1; i++) {
        if (s[i] === "(") depth++;
        else if (s[i] === ")") { depth--; if (depth === 0) { wraps = false; break; } }
      }
      if (!wraps) break;
      s = s.slice(1, -1).trim();
    }
    // Strip trailing PostgreSQL type cast such as 'pending'::character varying
    s = s.replace(/::[\w\s."[\]]+$/, "").trim();
    if (/^N?'(?:''|[^'])*'$/.test(s)) {
      const inner = s.replace(/^N?'/, "").replace(/'$/, "").replace(/''/g, "'");
      return { def: { kind: "string", v: inner } };
    }
    if (/^-?\d+(?:\.\d+)?$/.test(s)) return { def: { kind: "number", v: s } };
    if (/^(?:true|false|null)$/i.test(s)) return { def: { kind: "word", v: s.toLowerCase() } };
    return { def: { kind: "expr", v: s } };
  }

  function parseInlineEnum(typeText) {
    const m = /^enum\s*\(([\s\S]*)\)$/i.exec(String(typeText || "").trim());
    if (!m) return null;
    const vals = [];
    for (const vm of m[1].matchAll(/'((?:\\'|''|[^'])*)'/g)) vals.push(vm[1].replace(/\\'|''/g, "'"));
    return vals.length ? vals : null;
  }

  function normalizeTypeText(raw) {
    const full = String(raw || "").trim(), arr = /(?:\[\d*\])+$/.exec(full)?.[0] || "", t = full.slice(0, full.length - arr.length);
    if (!t) return "text";
    if (arr) return normalizeTypeText(t) + arr;
    if (/^character varying(?:\((\d+)\))?$/i.test(t)) return t.replace(/^character varying/i, "varchar");
    if (/^character(?:\((\d+)\))?$/i.test(t)) return t.replace(/^character/i, "char");
    const clock = /^(timestamp|time)(\(\d+\))? with(out)? time zone$/i.exec(t);
    if (clock) return clock[1].toLowerCase() + (clock[3] ? "" : "tz") + (clock[2] || "");
    return t;
  }

  function parse(text) {
    const rawRows = parseRawRows(text);
    if (!rawRows.length) throw new Error(T("Không có dòng dữ liệu nào trong kết quả dán."));

    let colIdx = EXPECTED_COLS.map((_, i) => i), start = 0;
    if (isHeaderRow(rawRows[0])) {
      const hdr = rawRows[0].map(c => String(c ?? "").trim().toLowerCase());
      const missing = EXPECTED_COLS.filter(c => !hdr.includes(c));
      if (missing.length) throw new Error(T("Thiếu cột trong kết quả query: {cols}.", { cols: missing.join(", ") }));
      colIdx = EXPECTED_COLS.map(c => hdr.indexOf(c));
      start = 1;
    } else if (rawRows[0].length < EXPECTED_COLS.length) {
      throw new Error(T("Cần đủ {need} cột (total, kind, schema_name, …), nhưng chỉ có {got} cột.", { need: EXPECTED_COLS.length, got: rawRows[0].length }));
    }

    const dataRows = rawRows.slice(start);
    if (!dataRows.length) throw new Error(T("Chỉ có dòng tiêu đề, chưa có dữ liệu bảng nào."));

    let expectedTotal = 0;
    const records = [], seen = new Set();
    for (let i = 0; i < dataRows.length; i++) {
      const r = dataRows[i];
      if (r.length < EXPECTED_COLS.length) {
        throw new Error(T("Dòng {line} chỉ có {got}/{need} cột — có thể dán nhầm bảng hoặc bị cắt.", { line: start + i + 1, got: r.length, need: EXPECTED_COLS.length }));
      }
      if (isHeaderRow(r)) continue;
      const get = k => cleanCell(r[colIdx[k]]);
      const same = JSON.stringify(colIdx.slice(1).map(c => String(r[c] ?? "").trim()));
      const total = Number(String(r[colIdx[0]] ?? "").replace(/,/g, "").trim());
      if (Number.isFinite(total) && total > expectedTotal) expectedTotal = total;
      const kind = get(1).toLowerCase();
      if (!VALID_KINDS.has(kind)) {
        throw new Error(T("Dòng {line} có kind không hợp lệ (“{kind}”) — hãy kiểm tra xem bạn có dán nhầm bảng khác không.", { line: start + i + 1, kind: get(1) }));
      }
      if (seen.has(same)) continue;
      seen.add(same);
      records.push({
        kind, schema: get(2), table: get(3), ordinal: Number(get(4)) || 0,
        item: get(5), typeText: get(6), nullable: get(7), defText: get(8),
        refSchema: get(9), refTable: get(10), refItem: get(11), extra: get(12),
      });
    }

    if (expectedTotal > records.length) {
      throw new Error(T("Kết quả bị thiếu dòng: mới có {got}/{total} dòng. Hãy tắt giới hạn số dòng (SSMS: không chọn TOP; DBeaver/DataGrip: xuất toàn bộ; pgAdmin/Workbench: bỏ LIMIT) rồi dán lại.", { got: records.length, total: expectedTotal }));
    }

    const tableMap = new Map(), tables = [], enumMap = new Map(), enums = [], skipped = [];
    const constraintGroups = new Map();
    const fkGroups = new Map();

    const ensureTable = (schema, name) => {
      const k = keyOf(schema, name);
      if (!tableMap.has(k)) {
        const t = { name, schema, exact: false, at: 0, cols: [], pk: null, uks: [], uniques: [], indexes: [] };
        tableMap.set(k, t); tables.push(t);
      }
      return tableMap.get(k);
    };

    for (const rec of records) {
      if (rec.kind === "table") {
        const t = ensureTable(rec.schema, rec.table);
        if (rec.extra) t.note = rec.extra;
      } else if (rec.kind === "enum") {
        const k = keyOf(rec.schema, rec.table);
        if (!enumMap.has(k)) { const e = { name: rec.table, schema: rec.schema, items: [] }; enumMap.set(k, e); enums.push(e); }
        enumMap.get(k).items.push({ ord: rec.ordinal, val: rec.item });
      }
    }
    for (const e of enums) {
      e.items.sort((a, b) => a.ord - b.ord);
      e.values = e.items.map(x => x.val);
      delete e.items;
    }

    const colRecords = records.filter(r => r.kind === "column").sort((a, b) => a.ordinal - b.ordinal);
    for (const rec of colRecords) {
      const t = ensureTable(rec.schema, rec.table), ex = parseExtra(rec.extra);
      const inlineEnum = parseInlineEnum(rec.typeText);
      const enumRef = rec.refTable && enumMap.has(keyOf(rec.refSchema || rec.schema, rec.refTable));
      const c = {
        name: rec.item,
        type: enumRef ? rec.refTable : normalizeTypeText(rec.typeText),
        notNull: rec.nullable === "0" || /^no$/i.test(rec.nullable) || /^false$/i.test(rec.nullable),
        pk: false, uk: false, fk: false,
      };
      if (enumRef && rec.refSchema) c.typeSchema = rec.refSchema;
      if (inlineEnum) c.enum = inlineEnum;
      if (ex.auto) c.auto = true;
      if (ex.calc) c.calc = true;
      if (ex.note) c.note = ex.note;
      const d = parseDefault(rec.defText);
      if (d?.auto) c.auto = true;
      else if (d?.def) c.def = d.def;
      t.cols.push(c);
    }

    for (const rec of records) {
      if (rec.kind === "pk" || rec.kind === "unique" || rec.kind === "index") {
        const k = `${rec.kind}\0${keyOf(rec.schema, rec.table)}\0${rec.item}`;
        if (!constraintGroups.has(k)) constraintGroups.set(k, { kind: rec.kind, schema: rec.schema, table: rec.table, name: rec.item, unique: false, cols: [] });
        const g = constraintGroups.get(k);
        if (rec.kind === "index" && parseExtra(rec.extra).unique) g.unique = true;
        g.cols.push({ ord: rec.ordinal, name: rec.kind === "index" && parseExtra(rec.extra).expr ? { expr: rec.typeText } : rec.typeText });
      } else if (rec.kind === "fk") {
        const k = `${keyOf(rec.schema, rec.table)}\0${rec.item}`;
        if (!fkGroups.has(k)) {
          const ex = parseExtra(rec.extra);
          fkGroups.set(k, { schema: rec.schema, table: rec.table, name: rec.item, refSchema: rec.refSchema, refTable: rec.refTable, onDelete: ex.onDelete, onUpdate: ex.onUpdate, pairs: [] });
        }
        fkGroups.get(k).pairs.push({ ord: rec.ordinal, fromCol: rec.typeText, toCol: rec.refItem });
      }
    }

    for (const g of constraintGroups.values()) {
      const t = ensureTable(g.schema, g.table);
      g.cols.sort((a, b) => a.ord - b.ord);
      const colNames = g.cols.map(c => c.name);
      const findCol = n => t.cols.find(c => c.name.toLowerCase() === n.toLowerCase());
      if (g.kind === "pk") {
        t.pk = { name: g.name, cols: colNames };
        colNames.forEach(n => { const c = findCol(n); if (c) c.pk = c.notNull = true; });
      } else if (g.kind === "unique") {
        t.uks.push(colNames);
        t.uniques.push({ name: g.name, cols: colNames });
        if (colNames.length === 1) { const c = findCol(colNames[0]); if (c) c.uk = true; }
      } else if (colNames.every(Boolean)) {
        t.indexes.push({ name: g.name, cols: colNames, unique: g.unique });
      } else skipped.push(`INDEX ${g.name} (${T("theo biểu thức")})`);
    }

    const fks = [];
    for (const g of fkGroups.values()) {
      g.pairs.sort((a, b) => a.ord - b.ord);
      const fromT = ensureTable(g.schema, g.table);
      const toT = tableMap.get(keyOf(g.refSchema || g.schema, g.refTable)) || null;
      const fromCols = g.pairs.map(p => p.fromCol);
      const toCols = g.pairs.map(p => p.toCol);
      fromCols.forEach(n => { const c = fromT.cols.find(x => x.name.toLowerCase() === n.toLowerCase()); if (c) c.fk = true; });
      fks.push({
        name: g.name,
        fromTable: fromT.name, fromSchema: fromT.schema, fromCol: fromCols[0], fromCols,
        toTable: toT ? toT.name : g.refTable, toSchema: toT ? toT.schema : g.refSchema, toCol: toCols[0], toCols,
        ...(toT ? {} : { outside: true }),
        ...(g.onDelete && { onDelete: g.onDelete }),
        ...(g.onUpdate && { onUpdate: g.onUpdate }),
      });
    }

    return { tables, fks, enums, skipped };
  }

  return { parse, normalizeMssqlType, EXPECTED_COLS };
})();
if (typeof module !== "undefined") module.exports = { DbMetaToSchema };

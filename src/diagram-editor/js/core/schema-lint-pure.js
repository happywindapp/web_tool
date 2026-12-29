// Read-only schema linter for DBML / DDL schema objects ({ tables, fks, enums }). Reports issues; never mutates input.
const SchemaLint = (() => {
  const RULES = [
    { id: "fk-type-mismatch", level: "error", label: "FK khác kiểu cột đích" },
    { id: "fk-target-not-key", level: "error", label: "FK không trỏ tới PK/UNIQUE" },
    { id: "duplicate-name", level: "error", label: "Trùng tên bảng / cột" },
    { id: "no-pk", level: "warn", label: "Bảng thiếu khoá chính (PK)" },
    { id: "fk-missing-index", level: "warn", label: "Cột FK thiếu index" },
    { id: "money-float", level: "warn", label: "Cột tiền dùng kiểu float/double/real" },
    { id: "orphan-table", level: "info", label: "Bảng không có liên kết FK" },
    { id: "unused-enum", level: "info", label: "Enum không được dùng" },
    { id: "fk-guess", level: "info", label: "Cột giống FK chưa khai báo" },
    { id: "mixed-naming", level: "info", label: "Cách đặt tên lẫn lộn" },
  ];

  const MONEY_NAME = /(?:^|_)(?:amount|price|cost|total|balance|salary|fee|tax|revenue|profit|payment|commission|credit|debit)(?:_|$)/i;
  const FLOAT_TYPE = /^(?:float|float4|float8|double|double precision|real|binary_float|binary_double)$/i;
  const plainSchema = s => /^(?:|dbo|public)$/i.test(s || "") ? "" : String(s).toLowerCase();
  const tKey = (s, n) => `${plainSchema(s)}.${String(n || "").toLowerCase()}`;
  const tLabel = t => plainSchema(t.schema) ? `${t.schema}.${t.name}` : t.name;

  function normType(raw) {
    const t = String(raw || "").trim().toLowerCase().replace(/\s+/g, " ");
    return t
      .replace(/^bigserial\d?$/, "bigint")
      .replace(/^smallserial\d?$/, "smallint")
      .replace(/^serial\d?$/, "int")
      .replace(/^integer$|^int4$/, "int")
      .replace(/^int8$/, "bigint")
      .replace(/^int2$/, "smallint")
      .replace(/^character varying/, "varchar")
      .replace(/^decimal(?=\(|$)/, "numeric")
      .replace(/^bool$/, "boolean")
      .replace(/\s+unsigned$/, "");
  }

  function hasPrefixIndex(t, fkCols) {
    const want = fkCols.map(c => c.toLowerCase());
    const matches = cols => {
      if (!cols || cols.length < want.length) return false;
      for (let i = 0; i < want.length; i++) {
        const c = typeof cols[i] === "string" ? cols[i] : cols[i]?.name;
        if (!c || c.toLowerCase() !== want[i]) return false;
      }
      return true;
    };
    if (t.pk && matches(t.pk.cols)) return true;
    for (const u of t.uks || []) if (matches(u)) return true;
    for (const ix of t.indexes || []) if (matches(ix.cols)) return true;
    return false;
  }

  function isTargetKey(t, targetCols) {
    const want = targetCols.map(c => c.toLowerCase()).sort().join(",");
    const exact = cols => {
      if (!cols || cols.length !== targetCols.length) return false;
      const got = cols.map(c => (typeof c === "string" ? c : c?.name || "").toLowerCase()).sort().join(",");
      return got === want;
    };
    if (t.pk && exact(t.pk.cols)) return true;
    for (const u of t.uks || []) if (exact(u)) return true;
    for (const ix of t.indexes || []) if (ix.unique && exact(ix.cols)) return true;
    return false;
  }

  function lint(schema, opts = {}) {
    const tables = schema?.tables || [], fks = schema?.fks || [], enums = schema?.enums || [];
    const disabled = opts.disabled instanceof Set ? opts.disabled : new Set(opts.disabled || []);
    const on = id => !disabled.has(id);
    const tr = (s, p) => typeof T === "function" ? T(s, p) : s.replace(/\{(\w+)\}/g, (_, k) => p?.[k] ?? "");
    const out = [];
    const push = (rule, level, table, col, msg) => { if (on(rule)) out.push({ rule, level, table, col, msg }); };

    const byKey = new Map(), byName = new Map();
    const dupTableSeen = new Set();
    const linked = new Set();
    const usedEnums = new Set();

    for (const t of tables) {
      const k = tKey(t.schema, t.name), lbl = tLabel(t);
      if (on("duplicate-name")) {
        if (dupTableSeen.has(k)) push("duplicate-name", "error", lbl, "", tr("Bảng “{name}” bị trùng tên (bỏ qua hoa thường).", { name: lbl }));
        dupTableSeen.add(k);
        const colSeen = new Set();
        for (const c of t.cols || []) {
          const ck = c.name.toLowerCase();
          if (colSeen.has(ck)) push("duplicate-name", "error", lbl, c.name, tr("Cột “{col}” bị trùng tên trong bảng {table}.", { col: c.name, table: lbl }));
          colSeen.add(ck);
        }
      }
      if (!byKey.has(k)) byKey.set(k, t);
      const ln = t.name.toLowerCase();
      if (!byName.has(ln)) byName.set(ln, t);

      if (on("no-pk") && (!t.pk || !t.pk.cols?.length)) {
        push("no-pk", "warn", lbl, "", tr("Bảng “{table}” chưa có khoá chính (PRIMARY KEY).", { table: lbl }));
      }
      for (const c of t.cols || []) {
        usedEnums.add(String(c.type || "").toLowerCase().replace(/\[\]$/, ""));
        if (on("money-float") && MONEY_NAME.test(c.name) && FLOAT_TYPE.test(String(c.type || "").replace(/\([^)]*\)/g, "").trim())) {
          push("money-float", "warn", lbl, c.name, tr("Cột tiền “{table}.{col}” dùng kiểu {type} — nên dùng numeric/decimal.", { table: lbl, col: c.name, type: c.type }));
        }
      }
    }

    for (const f of fks) {
      const fromT = byKey.get(tKey(f.fromSchema, f.fromTable)) || byName.get(String(f.fromTable || "").toLowerCase());
      const toT = byKey.get(tKey(f.toSchema, f.toTable)) || (f.toSchema ? null : byName.get(String(f.toTable || "").toLowerCase()));
      if (fromT) linked.add(tKey(fromT.schema, fromT.name));
      if (toT) linked.add(tKey(toT.schema, toT.name));
      if (!fromT || !toT) continue;
      const fromLbl = tLabel(fromT), toLbl = tLabel(toT);
      const fCols = f.fromCols || (f.fromCol ? [f.fromCol] : []);
      const tCols = f.toCols || (f.toCol ? [f.toCol] : []);

      if (on("fk-type-mismatch")) {
        for (let i = 0; i < Math.min(fCols.length, tCols.length); i++) {
          const fc = fromT.cols.find(c => c.name.toLowerCase() === fCols[i].toLowerCase());
          const tc = toT.cols.find(c => c.name.toLowerCase() === tCols[i].toLowerCase());
          if (fc && tc && normType(fc.type) !== normType(tc.type)) {
            push("fk-type-mismatch", "error", fromLbl, fc.name, tr("FK {from}.{fc} ({ft}) khác kiểu với {to}.{tc} ({tt}).", { from: fromLbl, fc: fc.name, ft: fc.type, to: toLbl, tc: tc.name, tt: tc.type }));
          }
        }
      }
      if (on("fk-target-not-key") && tCols.length && !isTargetKey(toT, tCols)) {
        push("fk-target-not-key", "error", fromLbl, fCols[0] || "", tr("FK {from}({fc}) trỏ tới {to}({tc}) nhưng đích không phải PK/UNIQUE.", { from: fromLbl, fc: fCols.join(", "), to: toLbl, tc: tCols.join(", ") }));
      }
      if (on("fk-missing-index") && fCols.length && !hasPrefixIndex(fromT, fCols)) {
        push("fk-missing-index", "warn", fromLbl, fCols[0], tr("FK {from}({fc}) chưa có index bắt đầu bằng cột khoá ngoại.", { from: fromLbl, fc: fCols.join(", ") }));
      }
    }

    if (on("orphan-table")) {
      for (const t of tables) {
        if (!linked.has(tKey(t.schema, t.name))) {
          const lbl = tLabel(t);
          push("orphan-table", "info", lbl, "", tr("Bảng “{table}” không có liên kết khoá ngoại nào.", { table: lbl }));
        }
      }
    }
    if (on("unused-enum")) {
      for (const e of enums) {
        if (!usedEnums.has(String(e.name || "").toLowerCase())) {
          push("unused-enum", "info", e.name, "", tr("Enum “{name}” được khai báo nhưng chưa có cột nào dùng.", { name: e.name }));
        }
      }
    }
    if (on("fk-guess") && typeof FkGuess !== "undefined") {
      for (const g of FkGuess.suggest(schema)) {
        const fromLbl = plainSchema(g.fromSchema) ? `${g.fromSchema}.${g.fromTable}` : g.fromTable;
        const toLbl = plainSchema(g.toSchema) ? `${g.toSchema}.${g.toTable}` : g.toTable;
        push("fk-guess", "info", fromLbl, g.fromCol, tr("Cột {from}.{fc} có thể là FK tới {to}.{tc} (chưa khai báo).", { from: fromLbl, fc: g.fromCol, to: toLbl, tc: g.toCol }));
      }
    }
    if (on("mixed-naming")) {
      let snake = 0, camel = 0;
      const check = name => {
        if (/^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(name)) snake++;
        else if (/^[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*$/.test(name) || /^[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*$/.test(name)) camel++;
      };
      for (const t of tables) { check(t.name); for (const c of t.cols || []) check(c.name); }
      if (snake >= 2 && camel >= 2) {
        push("mixed-naming", "info", "", "", tr("Tên bảng/cột đang lẫn snake_case ({s}) và camelCase/PascalCase ({c}).", { s: snake, c: camel }));
      }
    }

    const rank = { error: 0, warn: 1, info: 2 };
    out.sort((a, b) => rank[a.level] - rank[b.level] || a.table.localeCompare(b.table, "en"));
    return out;
  }

  return { RULES, lint, normType };
})();
if (typeof module !== "undefined") module.exports = { SchemaLint };

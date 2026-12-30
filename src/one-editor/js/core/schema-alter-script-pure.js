// SchemaDiff result → draft script that makes side a like side b (tsql, pg). What loses data or replaces a key stays in comments (held); nothing here is ever run.
const SchemaAlter = (() => {
  const RESERVED = new Set("all analyse analyze and any array as asc asymmetric both case cast check collate column constraint create current_date current_role current_time current_timestamp current_user default deferrable desc distinct do else end except false fetch for foreign from grant group having in initially intersect into lateral leading limit localtime localtimestamp not null offset on only or order placing primary references returning select session_user some symmetric table then to trailing true union unique user using variadic when where window with".split(" "));
  const line = s => String(s).replace(/\s*[\r\n]+\s*/g, " ");

  function write(diff, dialect) {
    const pg = dialect === "pg", my = dialect === "mysql";
    const id = s => pg ? (/^[a-z_][a-z0-9_$]*$/.test(s) && !RESERVED.has(s) ? s : '"' + s.replace(/"/g, '""') + '"') : my ? "`" + s.replace(/`/g, "``") + "`" : "[" + s.replace(/]/g, "]]") + "]";
    const schemaOf = t => my ? (t.schema && !/^(?:dbo|public)$/i.test(t.schema) ? t.schema : "") : t.schema || (pg ? "" : "dbo"), full = (schema, name) => (schema ? id(schema) + "." : "") + id(name), T1 = t => full(schemaOf(t), t.name);
    const text = s => "'" + (my ? s.replace(/\\/g, "\\\\") : s).replace(/'/g, "''") + "'", list = l => l.map(id).join(", ");
    const steps = { types: [], tables: [], columns: [], alters: [], keys: [], links: [] }, held = { links: [], keys: [], columns: [], tables: [], types: [] };
    let n = 0, risky = 0;
    const note = s => "-- " + line(s), hold = (where, why, sql) => held[where].push([...(why ? [note(why)] : []), ...sql.split("\n").map(x => "-- " + x)].join("\n"));

    // MySQL takes an expression, and any default of a TEXT, BLOB or JSON column, only in brackets.
    const bracketed = c => my && (/^(?:(?:tiny|medium|long)?(?:text|blob)|json|geometry)\b/i.test(c.type) || (c.def.kind === "expr" && !/^(?:current_timestamp|now|localtimestamp|localtime)(?:\(\d?\))?$/i.test(c.def.v)));
    const defSql = c => bracketed(c) ? `(${c.def.kind === "string" ? text(c.def.v) : c.def.v})` : c.def.kind === "string" ? (!pg && !my && (/^n/.test(c.norm.base) || /[^\x00-\x7f]/.test(c.def.v)) ? "N" : "") + text(c.def.v) : c.def.kind !== "expr" || /^[\w.]+(?:\([^()']*\))?$/.test(c.def.v) ? c.def.v : `(${c.def.v})`;
    const collate = c => c.collate && SchemaNorm.chars(c.norm) ? " COLLATE " + c.collate : "";
    const hasDef = c => !!c.defKey;
    const typeSql = c => c.auto && (pg || my) ? c.type.replace(/^(big|small)?serial\d?$/i, (m, k) => (k || "").toLowerCase() + (k ? "int" : pg ? "integer" : "int")) : c.type;
    function colSql(c, nullable = false) {
      if (c.calc) return pg || my ? `${id(c.name)} ${c.type === "computed" ? "text" : c.type} GENERATED ALWAYS AS (${c.expr.replace(/^\(([\s\S]*)\)$/, "$1")}) STORED${c.notNull ? " NOT NULL" : ""}` : `${id(c.name)} AS ${c.expr}`;
      const autoSql = c.auto ? (pg ? ` GENERATED ${c.always ? "ALWAYS" : "BY DEFAULT"} AS IDENTITY` : my ? " AUTO_INCREMENT" : ` IDENTITY(${c.seed || "1,1"})`) : "";
      return `${id(c.name)} ${typeSql(c)}${collate(c)}${autoSql}${c.notNull && !nullable ? " NOT NULL" : pg ? "" : " NULL"}${hasDef(c) && !c.auto ? " DEFAULT " + defSql(c) : ""}`;
    }
    // Names in use, without the ones a replaced index gives back.
    const taken = new Set(diff.tables.flatMap(x => { const back = new Set(x.keys.filter(k => k.state === "change").map(k => k.a.name)); return [...(x.a?.indexes || []).filter(i => !back.has(i.name)), ...(x.b?.indexes || [])]; }).map(i => (i.name || "").toLowerCase()));
    function freshName(base) { let name = base; for (let i = 2; taken.has(name.toLowerCase()); i++) name = base + "_" + i; taken.add(name.toLowerCase()); return name; }
    const named = x => x.name ? "CONSTRAINT " + id(x.name) + " " : "";
    const colList = x => x.cols.map(c => (c.name !== undefined ? id(c.name) : "(" + c.expr + ")") + (c.ops ? " " + c.ops : "") + (c.desc ? " DESC" : "") + (c.nulls ? " NULLS " + c.nulls : "")).join(", "), mode = x => x.mode ? x.mode + " " : "";
    const pkSql = x => `${named(x)}PRIMARY KEY ${mode(x)}(${list(x.cols)})`, ukSql = x => `${named(x)}UNIQUE ${mode(x)}(${colList(x)})`;
    function keySql(t, x) {
      if (x.kind === "pk") return `ALTER TABLE ${T1(t)} ADD ${pkSql(x)};`;
      if (x.kind === "unique") return `ALTER TABLE ${T1(t)} ADD ${ukSql(x)};`;
      if (x.kind === "fk") return `ALTER TABLE ${T1(t)} ADD ${named(x)}FOREIGN KEY (${list(x.cols)}) REFERENCES ${full(my ? (x.toSchema && !/^(?:dbo|public)$/i.test(x.toSchema) ? x.toSchema : "") : x.toSchema || (pg ? "" : "dbo"), x.toTable)} (${list(x.toCols)})${x.onDelete ? " ON DELETE " + x.onDelete.toUpperCase() : ""}${x.onUpdate ? " ON UPDATE " + x.onUpdate.toUpperCase() : ""}${x.defer ? " " + x.defer : ""};`;
      const name = x.name || freshName(("ix_" + t.name + "_" + x.cols.map(c => c.name ?? "expr").join("_")).slice(0, 60));
      return `CREATE ${x.unique ? "UNIQUE " : ""}${mode(x)}INDEX ${id(name)} ON ${T1(t)} ${x.using ? "USING " + x.using + " " : ""}(${colList(x)})${x.include?.length ? ` INCLUDE (${list(x.include)})` : ""}${x.where ? " WHERE " + x.where : ""};`;
    }
    const dropKey = (t, x) => x.kind === "index" ? pg ? `DROP INDEX ${x.name ? full(schemaOf(t), x.name) : "<" + T("tên index") + ">"};` : `DROP INDEX ${x.name ? id(x.name) : "<" + T("tên index") + ">"} ON ${T1(t)};`
      : my ? (x.kind === "pk" ? `ALTER TABLE ${T1(t)} DROP PRIMARY KEY;` : x.kind === "fk" ? `ALTER TABLE ${T1(t)} DROP FOREIGN KEY ${x.name ? id(x.name) : "<" + T("tên ràng buộc") + ">"};` : `DROP INDEX ${x.name ? id(x.name) : "<" + T("tên ràng buộc") + ">"} ON ${T1(t)};`)
      : `ALTER TABLE ${T1(t)} DROP CONSTRAINT ${x.name ? id(x.name) : "<" + T("tên ràng buộc") + ">"};`;
    // Rows that would stop the new key.
    const checkSql = (t, x) => x.kind === "fk" ? `SELECT COUNT(*) FROM ${T1(t)} c WHERE ${x.cols.map(c => `c.${id(c)} IS NOT NULL`).join(" AND ")} AND NOT EXISTS (SELECT 1 FROM ${full(my ? (x.toSchema && !/^(?:dbo|public)$/i.test(x.toSchema) ? x.toSchema : "") : x.toSchema || (pg ? "" : "dbo"), x.toTable)} p WHERE ${x.cols.map((c, i) => `p.${id(x.toCols[i] ?? c)} = c.${id(c)}`).join(" AND ")});`
      : x.cols.every(c => typeof c === "string" || c.name !== undefined) ? `SELECT ${list(x.cols.map(c => c.name ?? c))}, COUNT(*) FROM ${T1(t)} GROUP BY ${list(x.cols.map(c => c.name ?? c))} HAVING COUNT(*) > 1;` : "";
    function addKey(t, x, fresh) {
      const sql = keySql(t, x), check = fresh || (!x.unique && x.kind !== "pk" && x.kind !== "fk") ? "" : checkSql(t, x);
      (x.kind === "fk" ? steps.links : steps.keys).push((check ? note(T("Tìm dòng vi phạm trước")) + "\n" + note(check) + "\n" : "") + sql);
    }

    // SQL Server names a default itself, so the name is looked up when the script runs.
    function dropDefault(t, c) {
      if (pg || my) return `ALTER TABLE ${T1(t)} ALTER COLUMN ${id(c.name)} DROP DEFAULT;`;
      const v = "@df" + ++n, u = s => "N" + text(s);
      return `DECLARE ${v} nvarchar(300) = (SELECT QUOTENAME(d.name) FROM sys.default_constraints d JOIN sys.columns c ON c.object_id = d.parent_object_id AND c.column_id = d.parent_column_id WHERE d.parent_object_id = OBJECT_ID(${u(T1(t))}) AND c.name = ${u(c.name)});\nIF ${v} IS NOT NULL EXEC(${u(`ALTER TABLE ${T1(t)} DROP CONSTRAINT `)} + ${v});`;
    }
    const setDefault = (t, c) => pg || my ? `ALTER TABLE ${T1(t)} ALTER COLUMN ${id(c.name)} SET DEFAULT ${defSql(c)};` : `ALTER TABLE ${T1(t)} ADD DEFAULT ${defSql(c)} FOR ${id(c.name)};`;
    const usedBy = (t, name) => t.pk?.cols.includes(name) || t.indexes.some(x => x.cols.some(c => c.name === name) || x.include?.includes(name)) || t.fks.some(f => f.cols.includes(name));

    function alterColumn(t, c) {
      const { a } = c, has = w => c.changes.find(x => x.what === w), type = has("type"), keyed = has("null") && !c.b.notNull && t.pk?.cols.includes(c.a.name), nul = !keyed && has("null"), b = keyed ? { ...c.b, notNull: true } : c.b, def = has("default"), out = [], name = id(a.name), calc = has("calc"), auto = has("auto");
      if (calc || a.calc || ((type || nul) && [a, b].some(x => x.norm.base === "rowversion"))) { hold("columns", T("{col}: cột này không đổi tại chỗ được, phải xoá cột rồi thêm lại.", { col: t.name + "." + a.name }), `ALTER TABLE ${T1(t)} DROP COLUMN ${name};\nALTER TABLE ${T1(t)} ADD ${pg || my ? "COLUMN " : ""}${colSql({ ...b, name: a.name })};`); return; }
      if (keyed) hold("columns", T("{col}: chỉ cho phép NULL được sau khi đã bỏ khoá chính.", { col: t.name + "." + a.name }), my ? `ALTER TABLE ${T1(t)} MODIFY COLUMN ${colSql({ ...b, name: a.name }, true)};` : `ALTER TABLE ${T1(t)} ALTER COLUMN ${name} ${pg ? "DROP NOT NULL" : b.type + collate({ ...b, collate: a.collate }) + " NULL"};`);
      if (auto) hold("columns", T("{col}: thêm hoặc bỏ số tự tăng phải làm tay, và đặt lại số bắt đầu theo giá trị lớn nhất đang có.", { col: t.name + "." + a.name }), pg ? (b.auto ? `ALTER TABLE ${T1(t)} ALTER COLUMN ${name} ADD GENERATED BY DEFAULT AS IDENTITY;` : `ALTER TABLE ${T1(t)} ALTER COLUMN ${name} DROP IDENTITY;`) : my ? `ALTER TABLE ${T1(t)} MODIFY COLUMN ${colSql({ ...b, name: a.name })};` : T("SQL Server không đổi được IDENTITY của cột đang có: tạo cột hoặc bảng mới rồi chép dữ liệu."));
      if (type && type.risk !== "safe") {
        risky++;
        out.push(note("⚠ " + T("Có thể mất dữ liệu hoặc chạy lỗi: {from} → {to}.", { from: type.from, to: type.to })));
        if (type.risk === "narrow" && SchemaNorm.chars(b.norm) && Number.isFinite(SchemaNorm.len(b.norm))) out.push(note(`SELECT COUNT(*) FROM ${T1(t)} WHERE ${pg || my ? "char_length" : "LEN"}(${name}) > ${SchemaNorm.len(b.norm)};`));
      }
      if (nul && b.notNull) out.push(note(T("Chạy lỗi nếu cột còn dòng NULL:") + ` SELECT COUNT(*) FROM ${T1(t)} WHERE ${name} IS NULL;`), note(`TODO: UPDATE ${T1(t)} SET ${name} = <${T("giá trị")}> WHERE ${name} IS NULL;`));
      if ((type || (nul && !pg)) && usedBy(t, a.name)) out.push(note(T("Cột nằm trong khoá hoặc index: database có thể không cho đổi, khi đó phải bỏ khoá / index rồi tạo lại.")));
      const redo = type && hasDef(a) && !a.auto && (!pg || type.risk === "convert");
      if (!my && ((def && hasDef(a)) || redo)) if (!pg || redo || !hasDef(b)) out.push(dropDefault(t, a));
      if (pg) {
        if (type) out.push(`ALTER TABLE ${T1(t)} ALTER COLUMN ${name} TYPE ${typeSql({ ...b, auto: true })}${collate({ ...b, collate: a.collate })}${type.risk === "convert" ? ` USING ${name}::${typeSql({ ...b, auto: true })}` : ""};`);
        if (nul) out.push(`ALTER TABLE ${T1(t)} ALTER COLUMN ${name} ${b.notNull ? "SET" : "DROP"} NOT NULL;`);
      } else if (my) {
        if ((def || redo) && hasDef(a) && !hasDef(b)) out.push(dropDefault(t, a));
        if (type || nul || def) out.push(`ALTER TABLE ${T1(t)} MODIFY COLUMN ${colSql({ ...b, name: a.name, auto: a.auto })};`);
      } else if (type || nul) out.push(`ALTER TABLE ${T1(t)} ALTER COLUMN ${name} ${b.type}${collate({ ...b, collate: a.collate })} ${b.notNull ? "NOT NULL" : "NULL"};`);
      if (!my && (def || redo) && hasDef(b) && !b.auto) out.push(setDefault(t, { ...b, name: a.name }));
      if (out.length) steps.alters.push(out.join("\n"));
    }

    for (const e of diff.enums) {
      if (my) { hold("types", T("Kiểu {name}: MySQL khai báo ENUM trực tiếp trên cột.", { name: e.name }), ""); continue; }
      const make = e.b && `CREATE TYPE ${full(e.b.schema, e.name)} AS ENUM (${e.b.values.map(text).join(", ")});`;
      if (e.state === "add") steps.types.push(make);
      else if (e.state === "drop") hold("types", "", `DROP TYPE ${full(e.a.schema, e.name)};`);
      else { const more = e.b.values.filter(v => !e.a.values.includes(v)), less = e.a.values.filter(v => !e.b.values.includes(v)); hold("types", T("Kiểu {name}: thêm giá trị thì chạy câu dưới ngoài transaction; bỏ hoặc đổi thứ tự giá trị thì phải tạo kiểu mới.", { name: e.name }) + (less.length ? " (− " + less.join(", ") + ")" : ""), more.map(v => `ALTER TYPE ${full(e.a.schema, e.name)} ADD VALUE ${text(v)};`).join("\n") || "—"); }
    }
    // A computed column read from INFORMATION_SCHEMA may come without its formula.
    const blind = c => c.calc && !c.expr, tell = (t, c) => hold("columns", T("{col}: cột tính toán, nguồn không có công thức nên phải tự viết.", { col: t.name + "." + c.name }), `ALTER TABLE ${T1(t)} ADD ${id(c.name)} …;`);
    const made = new Set(diff.schemas || []), plain = s => /^(?:dbo|public)?$/i.test(s || "") ? "" : s.toLowerCase();
    const room = t => { if (made.has(plain(t.schema))) return ""; made.add(plain(t.schema)); return plain(t.schema) ? note(T("Schema {name} chưa thấy ở bên được sửa. Nếu chưa có thì chạy riêng câu này trước:", { name: t.schema })) + "\n" + note(`CREATE SCHEMA ${id(t.schema)};`) + "\n" : ""; };
    for (const x of diff.tables) {
      if (x.state === "add") {
        x.b.cols.filter(blind).forEach(c => tell(x.b, c));
        const t = x.b, inner = t.indexes.filter(i => i.kind === "unique");
        steps.tables.push(room(t) + (diff.noKeys ? note(T("{name}: nguồn không có thông tin khoá và index, tự thêm.", { name: t.name })) + "\n" : "") + `CREATE TABLE ${T1(t)} (\n  ${[...t.cols.filter(c => !blind(c)).map(c => colSql(c)), ...(t.pk?.cols.length ? [pkSql(t.pk)] : []), ...inner.map(ukSql)].join(",\n  ")}\n);`);
        t.indexes.filter(i => i.kind === "index").forEach(i => addKey(t, i, true));
        t.fks.forEach(f => addKey(t, { ...f, kind: "fk" }, true));
      } else if (x.state === "drop") hold("tables", "", `DROP TABLE ${T1(x.a)};`);
      else {
        for (const c of x.cols) {
          if (c.state === "drop") hold("columns", "", `ALTER TABLE ${T1(x.a)} DROP COLUMN ${id(c.a.name)};`);
          else if (c.state === "change") alterColumn(x.a, c);
          else if (blind(c.b)) tell(x.a, c.b);
          else if (c.b.calc) steps.alters.push(`ALTER TABLE ${T1(x.a)} ADD ${pg || my ? "COLUMN " : ""}${colSql(c.b)};`);
          else {
            const wait = c.b.notNull && !hasDef(c.b) && !c.b.auto && c.b.norm.base !== "rowversion";
            steps.columns.push(`ALTER TABLE ${T1(x.a)} ADD ${pg || my ? "COLUMN " : ""}${colSql(c.b, wait)};`);
            if (wait) steps.alters.push(note(T("Điền dữ liệu cho cột mới trước, nếu bảng đã có dòng:")) + "\n" + note(`TODO: UPDATE ${T1(x.a)} SET ${id(c.b.name)} = <${T("giá trị")}> WHERE ${id(c.b.name)} IS NULL;`) + "\n" + (pg ? `ALTER TABLE ${T1(x.a)} ALTER COLUMN ${id(c.b.name)} SET NOT NULL;` : my ? `ALTER TABLE ${T1(x.a)} MODIFY COLUMN ${colSql({ ...c.b })};` : `ALTER TABLE ${T1(x.a)} ALTER COLUMN ${id(c.b.name)} ${c.b.type}${collate(c.b)} NOT NULL;`));
          }
        }
        for (const k of x.keys) {
          const where = k.kind === "fk" ? "links" : "keys";
          if (k.state === "add") addKey(x.a, k.b); else if (k.state === "drop") hold(where, "", dropKey(x.a, k.a)); else hold(where, T("{table}: thay khoá hoặc index cũ bằng bản mới.", { table: x.a.name }), dropKey(x.a, k.a) + "\n" + keySql(x.a, k.b));
        }
      }
    }
    const guess = diff.renames.map(r => note(T("Có thể là đổi tên: {from} → {to}. Đúng vậy thì dùng câu dưới, thay cho thêm và xoá.", { from: (r.table ? r.table + "." : "") + r.from, to: r.to })) + "\n" + note(pg || my ? r.kind === "table" ? `ALTER TABLE ${T1(r.t)} RENAME TO ${id(r.to)};` : `ALTER TABLE ${T1(r.t)} RENAME COLUMN ${id(r.from)} TO ${id(r.to)};` : r.kind === "table" ? `EXEC sp_rename N${text(T1(r.t))}, N${text(r.to)};` : `EXEC sp_rename N${text(T1(r.t) + "." + id(r.from))}, N${text(r.to)}, N'COLUMN';`));
    const phases = Object.values(steps).filter(l => l.length), kept = Object.values(held).flat();
    // SQL Server checks a whole batch before running it, so a new column can only be used after GO.
    const body = phases.map(l => l.join("\n")).join(pg || my ? "\n\n" : "\nGO\n\n");
    return { body, held: [...(guess.length ? guess : []), ...kept], ran: phases.reduce((s, l) => s + l.length, 0), risky, renames: guess.length };
  }
  return { write };
})();
if (typeof module !== "undefined") module.exports = { SchemaAlter };

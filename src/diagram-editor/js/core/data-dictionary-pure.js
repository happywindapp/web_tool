// Exports a DBML / DDL schema ({ tables, fks, enums }) as a Markdown or Excel (.xlsx via shared XlsxWrite) data dictionary.
const DataDict = (() => {
  const tr = (s, p) => typeof T === "function" ? T(s, p) : s.replace(/\{(\w+)\}/g, (_, k) => p?.[k] ?? "");
  const plainSchema = s => /^(?:|dbo|public)$/i.test(s || "") ? "" : String(s).toLowerCase();
  const fullName = t => plainSchema(t.schema) ? `${t.schema}.${t.name}` : t.name;
  const fullKey = (s, n) => `${s && !/^(?:dbo|public)$/i.test(s) ? s + "." : ""}${n}`;
  const defText = d => !d ? "" : d.kind === "string" ? `'${d.v}'` : String(d.v ?? "");
  const mdCell = s => String(s ?? "").replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");

  function filterSchema(schema, filterKeys) {
    if (!filterKeys) return schema;
    const keys = new Set([...filterKeys].map(k => k.toLowerCase()));
    const match = (s, n) => keys.has(`${String(s || "public").toLowerCase()}.${String(n || "").toLowerCase()}`);
    const tables = (schema.tables || []).filter(t => match(t.schema, t.name));
    const names = new Set(tables.map(t => `${plainSchema(t.schema)}\0${t.name.toLowerCase()}`));
    const fks = (schema.fks || []).filter(f =>
      names.has(`${plainSchema(f.fromSchema)}\0${f.fromTable.toLowerCase()}`) ||
      names.has(`${plainSchema(f.toSchema)}\0${f.toTable.toLowerCase()}`)
    );
    const usedEnums = new Set(tables.flatMap(t => (t.cols || []).map(c => String(c.type || "").toLowerCase())));
    const enums = (schema.enums || []).filter(e => usedEnums.has(e.name.toLowerCase()));
    return { tables, fks, enums, skipped: schema.skipped || [] };
  }

  function fkRefMap(schema) {
    const map = new Map();
    for (const f of schema.fks || []) {
      const to = fullKey(f.toSchema, f.toTable);
      (f.fromCols || []).forEach((fc, i) => {
        const k = `${plainSchema(f.fromSchema)}\0${f.fromTable.toLowerCase()}\0${fc.toLowerCase()}`;
        const tc = f.toCols?.[i] || f.toCols?.[0] || "";
        const target = tc ? `${to}.${tc}` : to;
        map.set(k, map.has(k) ? `${map.get(k)}; ${target}` : target);
      });
    }
    return map;
  }

  function sheets(schema, { scopeLabel = "" } = {}) {
    const refs = fkRefMap(schema);
    const colHeaders = [tr("STT"), tr("Bảng"), tr("Cột"), tr("Kiểu"), tr("Khoá"), tr("Bắt buộc"), tr("Mặc định"), tr("Tham chiếu"), tr("Mô tả")];
    const colRows = [];
    let idx = 1;
    for (const t of schema.tables || []) {
      const tName = fullName(t);
      const pkSet = new Set((t.pk?.cols || []).map(c => c.toLowerCase()));
      for (const c of t.cols || []) {
        const rk = `${plainSchema(t.schema)}\0${t.name.toLowerCase()}\0${c.name.toLowerCase()}`;
        const ref = refs.get(rk) || "";
        const keys = [pkSet.has(c.name.toLowerCase()) || c.pk ? "PK" : "", ref || c.fk ? "FK" : "", c.uk ? "UQ" : ""].filter(Boolean).join(", ");
        colRows.push([idx++, tName, c.name, c.type || "", keys, c.notNull ? tr("Có") : tr("Không"), defText(c.def), ref, c.note || ""]);
      }
    }

    const tblHeaders = [tr("STT"), tr("Schema"), tr("Bảng"), tr("Số cột"), tr("Khoá chính"), tr("Số FK"), tr("Mô tả")];
    const fkCounts = new Map();
    for (const f of schema.fks || []) {
      const k = `${plainSchema(f.fromSchema)}\0${f.fromTable.toLowerCase()}`;
      fkCounts.set(k, (fkCounts.get(k) || 0) + 1);
    }
    const tblRows = (schema.tables || []).map((t, i) => [
      i + 1,
      t.schema || "public",
      t.name,
      (t.cols || []).length,
      (t.pk?.cols || []).join(", "),
      fkCounts.get(`${plainSchema(t.schema)}\0${t.name.toLowerCase()}`) || 0,
      t.note || "",
    ]);

    const enumHeaders = [tr("STT"), "Enum", tr("Giá trị")];
    const enumRows = (schema.enums || []).map((e, i) => [i + 1, fullKey(e.schema, e.name), (e.values || []).join(", ")]);

    const relHeaders = [tr("STT"), tr("Từ bảng"), tr("Cột nguồn"), tr("Tới bảng"), tr("Cột đích"), tr("Khi xoá"), tr("Khi sửa")];
    const relRows = (schema.fks || []).map((f, i) => [
      i + 1,
      fullKey(f.fromSchema, f.fromTable),
      (f.fromCols || []).join(", "),
      fullKey(f.toSchema, f.toTable),
      (f.toCols || []).join(", "),
      f.onDelete || "",
      f.onUpdate || "",
    ]);

    // First sheet notes the export scope cleanly inside the first row description when provided, or a dedicated sheet header.
    const metaRows = [[tr("Phạm vi"), scopeLabel || tr("Toàn bộ schema")], [tr("Số bảng"), (schema.tables || []).length], [tr("Số quan hệ"), (schema.fks || []).length], [tr("Số enum"), (schema.enums || []).length]];

    return [
      { name: tr("Từ điển cột"), cols: colHeaders, rows: colRows, typed: true },
      { name: tr("Danh sách bảng"), cols: tblHeaders, rows: tblRows, typed: true },
      { name: "Enum", cols: enumHeaders, rows: enumRows, typed: true },
      { name: tr("Quan hệ"), cols: relHeaders, rows: relRows, typed: true },
      { name: tr("Thông tin"), cols: [tr("Mục"), tr("Giá trị")], rows: metaRows, typed: true },
    ];
  }

  function toXlsxParts(schema, opts = {}) {
    const writer = opts.xlsxWrite || (typeof XlsxWrite !== "undefined" ? XlsxWrite : xlsxWriteFactory());
    const data = filterSchema(schema, opts.filterKeys);
    return writer.build(sheets(data, { scopeLabel: opts.scopeLabel }), { dates: false });
  }

  function toMarkdown(schema, opts = {}) {
    const data = filterSchema(schema, opts.filterKeys);
    const refs = fkRefMap(data);
    const hTitle = tr("Từ điển dữ liệu"), hScope = tr("Phạm vi"), hTables = tr("bảng");
    const hNo = tr("STT"), hCol = tr("Cột"), hType = tr("Kiểu"), hKey = tr("Khoá"), hReq = tr("Bắt buộc");
    const hDef = tr("Mặc định"), hRef = tr("Tham chiếu"), hDesc = tr("Mô tả"), hYes = tr("Có"), hNoV = tr("Không");
    const hVal = tr("Giá trị"), hRel = tr("Quan hệ"), hFrom = tr("Từ bảng"), hSrcC = tr("Cột nguồn");
    const hTo = tr("Tới bảng"), hDstC = tr("Cột đích"), hDel = tr("Khi xoá"), hUpd = tr("Khi sửa");
    const scope = opts.scopeLabel || tr("Toàn bộ schema");
    const lines = [
      `# ${hTitle}`,
      "",
      `> ${hScope}: ${scope} · ${(data.tables || []).length} ${hTables} · ${(data.fks || []).length} FK · ${(data.enums || []).length} enum`,
      "",
    ];
    for (const t of data.tables || []) {
      const tName = fullName(t);
      const pkSet = new Set((t.pk?.cols || []).map(c => c.toLowerCase()));
      lines.push(`## ${tName}`);
      if (t.note) lines.push("", mdCell(t.note));
      lines.push("", `| ${hNo} | ${hCol} | ${hType} | ${hKey} | ${hReq} | ${hDef} | ${hRef} | ${hDesc} |`);
      lines.push("| --- | --- | --- | --- | --- | --- | --- | --- |");
      (t.cols || []).forEach((c, i) => {
        const rk = `${plainSchema(t.schema)}\0${t.name.toLowerCase()}\0${c.name.toLowerCase()}`;
        const ref = refs.get(rk) || "";
        const keys = [pkSet.has(c.name.toLowerCase()) || c.pk ? "PK" : "", ref || c.fk ? "FK" : "", c.uk ? "UQ" : ""].filter(Boolean).join(", ");
        lines.push(`| ${i + 1} | ${mdCell(c.name)} | ${mdCell(c.type || "")} | ${mdCell(keys)} | ${c.notNull ? hYes : hNoV} | ${mdCell(defText(c.def))} | ${mdCell(ref)} | ${mdCell(c.note || "")} |`);
      });
      lines.push("");
    }
    if (data.enums?.length) {
      lines.push("## Enum", "", `| ${hNo} | Enum | ${hVal} |`, "| --- | --- | --- |");
      data.enums.forEach((e, i) => lines.push(`| ${i + 1} | ${mdCell(fullKey(e.schema, e.name))} | ${mdCell((e.values || []).join(", "))} |`));
      lines.push("");
    }
    if (data.fks?.length) {
      lines.push(`## ${hRel}`, "", `| ${hNo} | ${hFrom} | ${hSrcC} | ${hTo} | ${hDstC} | ${hDel} | ${hUpd} |`, "| --- | --- | --- | --- | --- | --- | --- |");
      data.fks.forEach((f, i) => lines.push(`| ${i + 1} | ${mdCell(fullKey(f.fromSchema, f.fromTable))} | ${mdCell((f.fromCols || []).join(", "))} | ${mdCell(fullKey(f.toSchema, f.toTable))} | ${mdCell((f.toCols || []).join(", "))} | ${mdCell(f.onDelete || "")} | ${mdCell(f.onUpdate || "")} |`));
      lines.push("");
    }
    return lines.join("\n").trimEnd() + "\n";
  }

  return { sheets, toXlsxParts, toMarkdown, filterSchema };
})();
if (typeof module !== "undefined") module.exports = { DataDict };

// Fake data generator wrapper around One Editor's FakeData: accepts JSON Schema, column spec, or infers schema from source JSON (never copying source values).
const FakeDataTool = (() => {
  const NOTE_MSG = {
    pattern: "Biểu thức pattern phức tạp ở {p} — chưa sinh được đúng mẫu, đang dùng chuỗi thay thế",
    badPattern: "Biểu thức pattern không hợp lệ ở {p} — đang dùng chuỗi thay thế",
    ref: "Không hỗ trợ $ref ngoài tài liệu ở {p}",
    missing: "Không tìm thấy $ref ở {p}",
    depth: "Schema lồng quá sâu ở {p} — đã dừng",
    budget: "Dữ liệu vượt giới hạn kích thước tại {p} — đã dừng sớm",
    clamp: "Đã giới hạn độ dài/số phần tử ở {p} để tránh treo trình duyệt",
  };

  const clampCount = raw => Math.max(1, Math.min(FakeData.MAX_ROWS, Math.floor(Number(raw)) || 10));
  const cleanSeed = raw => { const s = String(raw ?? "").trim().slice(0, 64); return s || "1"; };

  // The schema box still holds what was inferred last time ⇒ infer again, the source may have changed.
  const specOf = (typed, inferred, source) => inferred && typed === inferred && String(source || "").trim() ? "" : typed;

  function run(specRaw, sourceText, opts = {}) {
    const count = clampCount(opts.count);
    const seed = cleanSeed(opts.seed);
    const indent = opts.indent ?? "  ";
    const trimmed = String(specRaw || "").trim();
    const notes = [];
    let kind = "schema", schemaText = "", rows = [], validation = null;

    if (!trimmed) {
      if (!String(sourceText || "").trim()) throw new Error(T("Chưa có JSON Schema, danh sách cột hoặc dữ liệu JSON nguồn."));
      const gen = JsonSchemaGen.generate(sourceText);
      schemaText = gen.text.trimEnd();
      kind = "inferred";
      notes.push({ line: 0, msg: T("Đã suy JSON Schema từ dữ liệu nguồn — không lấy lại giá trị thật.") });
      for (const f of gen.fixes) notes.push({ line: f.line || 0, col: f.col || 1, msg: f.msg });
    } else if (/^[\[{]/.test(trimmed)) {
      schemaText = trimmed;
      kind = "schema";
    } else {
      const parsed = FakeData.parseCols(trimmed);
      if (parsed.bad.length) throw new Error(T("Không hiểu kiểu cột: {cols}", { cols: parsed.bad.join(", ") }));
      if (!parsed.cols.length) throw new Error(T("Chưa có cột hợp lệ. Ví dụ: id:uuid, name:name, price:price"));
      rows = FakeData.fromColumns(parsed.cols, count, seed);
      kind = "cols";
    }

    if (kind !== "cols") {
      let schema;
      try { schema = JSON.parse(TextUtil.stripBom(schemaText)); }
      catch (e) { throw new Error(T("JSON Schema không hợp lệ: {msg}", { msg: e.message })); }
      if (!schema || typeof schema !== "object" || Array.isArray(schema)) throw new Error(T("JSON Schema phải là một object."));
      const res = FakeData.fromSchema(schema, count, seed);
      rows = res.rows;
      for (const n of res.notes) {
        const tpl = NOTE_MSG[n.kind] || "Lưu ý schema tại {p}";
        notes.push({ line: 0, msg: T(tpl, { p: n.path || "$" }) });
      }
      const checkSchema = (schema.type === "array" || (!schema.type && schema.items)) && schema.items ? schema : { type: "array", items: schema };
      validation = FormatExtras.validateSchema(rows, JSON.stringify(checkSchema));
      if (validation.unchecked.length) {
        notes.push({ line: 0, msg: T("Chưa kiểm được từ khóa: {k} — kết quả chưa xét các ràng buộc này", { k: validation.unchecked.join(", ") }) });
      }
      for (const e of validation.errors) notes.push({ line: 0, msg: `${e.path}: ${e.msg}` });
    }

    return {
      kind, count, seed, rows, schemaText, validation, notes,
      text: JSON.stringify(rows, null, indent),
      hasWarn: notes.length > 0 || (validation ? !validation.valid : false),
    };
  }

  return { run, specOf, clampCount, cleanSeed };
})();

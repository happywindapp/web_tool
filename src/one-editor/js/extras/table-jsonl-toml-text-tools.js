// Phase 15c ▶ ops on the text-tool dialog (TextTools): table operations (transpose · pivot · unpivot · dedupe), JSONL / NDJSON, TOML ⇄ JSON (smol-toml, loaded on first use).
const TomlLib = (() => {
  // Path kept here, not in VendorPaths of the main page: only this bundle loads it.
  VendorPaths.PATHS.smolToml ??= "vendor/smol-toml-1.9.1/smol-toml.js";
  let lib = null;
  async function load() {
    if (lib) return lib;
    await VendorPaths.load("smolToml").catch(e => { throw new Error(T("Không nạp được thư viện ({file}) — cần thư mục vendor nằm cạnh one-editor.html.", { file: e.message })); });
    return lib = globalThis.OEWorkerLibs.smolToml();
  }
  return { load, get: () => lib };
})();

Object.assign(TextTools.TOOLS, (() => {
  const n = x => I18n.num(x), S = SqlTabsPure, J = JsonlTomlEnv, WHAT = { row: "cột làm dòng", column: "cột", value: "cột giá trị", id: "cột id" };
  function table(t, c) {
    try { return S.readTable(t, c?.lang, true); } catch (e) { throw new Error(e.message === "JSON must be an array of objects" ? T("JSON phải là mảng các object (mỗi object 1 dòng).") : T("Không đọc được bảng: {msg}", { msg: e.message })); }
  }
  const pivot = o => o.op === "pivot", unpivot = o => o.op === "unpivot", dedupe = o => o.op === "dedupe";
  return {
    "table-ops": {
      title: "Phép bảng", clean: TableOps.clean, columns: (t, c) => { try { return table(t, c).cols; } catch { return []; } },
      fields: [
        { k: "op", label: "Phép", type: "select", options: [["transpose", "Chuyển vị (dòng ⇄ cột)"], ["pivot", "Pivot (dòng × cột → giá trị)"], ["unpivot", "Unpivot (cột → key / value)"], ["dedupe", "Bỏ dòng trùng theo cột"]] },
        { k: "row", label: "Cột làm dòng", type: "col", when: pivot }, { k: "col", label: "Cột làm cột", type: "col", when: pivot }, { k: "val", label: "Cột giá trị", type: "col", when: pivot },
        { k: "agg", label: "Gộp", type: "select", options: [["sum", "Tổng (sum)"], ["count", "Đếm (count)"], ["avg", "Trung bình (avg)"], ["min", "Nhỏ nhất (min)"], ["max", "Lớn nhất (max)"]], when: pivot },
        { k: "ids", label: "Cột id (giữ nguyên)", type: "cols", when: unpivot }, { k: "keyName", label: "Tên cột key", type: "text", when: unpivot }, { k: "valName", label: "Tên cột value", type: "text", when: unpivot },
        { k: "by", label: "Theo cột (trống = cả dòng)", type: "cols", when: dedupe }, { k: "keep", label: "Giữ", type: "select", options: [["first", "Dòng đầu"], ["last", "Dòng cuối"]], when: dedupe },
        { k: "trim", label: "Bỏ khoảng trắng đầu / cuối", type: "check", when: dedupe }, { k: "ci", label: "Bỏ qua hoa / thường", type: "check", when: dedupe },
      ],
      run: (t, o, c) => {
        let r;
        const tb = table(t, c);
        try { r = TableOps.run(tb, o); } catch (e) { throw e.code === "col" ? new Error(T("Chưa chọn hoặc không có {what} “{name}”.", { what: T(WHAT[e.what]), name: e.name || "?" })) : e; }
        const notes = [T("{rows} dòng × {cols} cột.", { rows: n(r.rows.length), cols: n(r.cols.length) })];
        if (tb.extra) notes.push(T("{n} dòng có nhiều ô hơn tiêu đề — ô thừa bị bỏ.", { n: n(tb.extra) }));
        if (r.skipped) notes.push(T("Bỏ qua {n} ô không phải số.", { n: n(r.skipped) }));
        if (r.dropped != null) notes.push(T("Bỏ {n} dòng trùng.", { n: n(r.dropped) }));
        return { text: TableOps.toText(r.cols, r.rows, c?.lang === "TSV" ? "\t" : ","), notes };
      },
    },
    "jsonl": {
      title: "JSONL / NDJSON", clean: J.cleanJsonl,
      fields: [{ k: "mode", label: "Kiểu", type: "select", options: [["auto", "Tự chọn (JSON array → JSONL, còn lại format từng dòng)"], ["lines", "Format từng dòng (gọn, vẫn là JSONL)"], ["pretty", "Đẹp từng bản ghi (để đọc)"], ["array", "→ JSON array"], ["csv", "→ bảng CSV"], ["from-array", "JSON array → JSONL"]] }],
      run: (t, o, c) => {
        let r;
        try { r = J.jsonl(t, o, S.readTable, S.toCsv); } catch (e) { throw Object.assign(new Error(e.code === "array" ? T("JSON phải là 1 mảng.") : T("JSON lỗi: {msg}", { msg: e.message })), { line: e.line }); }
        if (c?.id) PowerTools.state(c.id, "jsonl").mode = r.mode;
        const e = r.errors[0];
        return { text: r.text, notes: [T("{n} bản ghi.", { n: n(r.n) })],
          error: e && Object.assign(new Error(T("JSONL: {n} dòng lỗi — dòng {line}, cột {col}: {msg}", { n: n(r.errors.length), line: e.line, col: e.col, msg: e.msg === "not an object" ? T("không phải object") : e.msg })), { warn: true, line: e.line }) };
      },
    },
    "toml-json": {
      title: "TOML ⇄ JSON", clean: () => ({}), fields: [], prepare: TomlLib.load,
      run: (t, o, c) => {
        const toToml = c?.lang === "JSON";
        try { return { text: toToml ? J.jsonToToml(t, TomlLib.get()) : J.tomlToJson(t, TomlLib.get()), notes: [toToml ? T("JSON → TOML (TOML không có null; chuỗi ngày vẫn là chuỗi).") : T("TOML → JSON (ngày giờ thành chuỗi).")] }; } catch (e) {
          const msg = e.code === "null" ? T("TOML không có null — đổi / bỏ “{path}” trước.", { path: e.message }) : e.code === "object" ? T("TOML cần 1 object ở gốc (không phải mảng / giá trị đơn).")
            : T("{what} lỗi (dòng {line}, cột {col}): {msg}", { what: e.code === "toml" ? "TOML" : "JSON", line: e.line || "?", col: e.col || "?", msg: e.message });
          throw Object.assign(new Error(msg), { line: e.line });
        }
      },
    },
  };
})());

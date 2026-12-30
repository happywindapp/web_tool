// Wraps SchemaAlter.write(diff, dialect) with draft banner, dialect transaction rules (PG/MSSQL ROLLBACK, MySQL no txn), and held comments.
const AlterScriptWrap = (() => {
  const NAME = { pg: "PostgreSQL", tsql: "SQL Server", mysql: "MySQL" };
  const tr = (s, p) => typeof T === "function" ? T(s, p) : s.replace(/\{(\w+)\}/g, (_, k) => p?.[k] ?? "");
  const cmt = s => "-- " + String(s).replace(/\s*[\r\n]+\s*/g, " ");

  function format(diff, dialect = "pg", { fromName = "", toName = "" } = {}) {
    const d = dialect === "tsql" || dialect === "mysql" ? dialect : "pg";
    const mapped = AlterTypeMap.forDialect(diff, d), made = SchemaAlter.write(mapped.diff, d);
    const lit = s => "'" + String(s).replace(/'/g, "''") + "'", br = s => "[" + String(s).replace(/]/g, "]]") + "]";
    if (mapped.checks.length) made.held.push([cmt(tr("SQL Server không có kiểu ENUM: cột dùng nvarchar(64), muốn chặn giá trị lạ thì thêm CHECK.")),
      ...mapped.checks.map(c => cmt(`ALTER TABLE ${br(c.table.schema || "dbo")}.${br(c.table.name)} ADD CHECK (${br(c.col)} IN (${c.values.map(v => "N" + lit(v)).join(", ")}));`))].join("\n"));
    const head = [
      cmt(tr("Bản nháp, đọc lại trước khi chạy. Tool không chạy câu lệnh nào.")),
      ...(fromName || toName ? [cmt(tr("Sửa “{a}” cho giống “{b}” ({db}).", { a: fromName || "old", b: toName || "new", db: NAME[d] }))] : [cmt(NAME[d])]),
      ...(d === "mysql" ? [cmt(tr("MySQL tự commit câu DDL nên không bọc transaction. Hãy kiểm tra kỹ từng câu trước khi chạy."))] : []),
      ...(d === "mysql" && /\bMODIFY COLUMN\b/.test(made.body + made.held.join("\n")) ? [cmt("⚠ " + tr("MODIFY COLUMN ghi lại cả cột: ON UPDATE, COMMENT và CHARACTER SET cũ sẽ mất nếu không thêm lại vào câu đó."))] : []),
      ...(made.risky ? [cmt("⚠ " + tr("{n} cột đổi kiểu có thể mất dữ liệu hoặc chạy lỗi, xem chỗ có dấu ⚠.", { n: made.risky }))] : []),
      ...(made.renames ? [cmt(tr("Có {n} gợi ý đổi tên để trong comment — xem lại trước khi chạy.", { n: made.renames }))] : []),
    ];
    const heldBlock = made.held.length
      ? "\n\n" + cmt(tr("Các mục dưới để trong comment vì có thể mất dữ liệu hoặc phải tự quyết. Bỏ dấu -- ở câu nào thì câu đó mới chạy.")) + "\n\n" + made.held.join("\n\n")
      : "";

    if (!made.body && !made.held.length) return { text: head.join("\n") + "\n\n" + cmt(tr("Không có câu lệnh cần sinh — hai schema giống nhau.")) + "\n", made };

    // The held statements sit before ROLLBACK, so one that gets uncommented still runs inside the transaction.
    const work = (made.body + heldBlock).trim();
    let wrapped = work;
    if (d === "pg") wrapped = `BEGIN;\n\n${work}\n\nROLLBACK;\n-- COMMIT;`;
    else if (d === "tsql") {
      // GO starts a new batch even after an error: without this check the rest would run outside the transaction.
      const guard = "GO\nIF @@ERROR <> 0 AND @@TRANCOUNT > 0 ROLLBACK TRAN;\nIF @@TRANCOUNT = 0 SET NOEXEC ON;\nGO";
      const last = cmt(tr("Chạy thử thì giữ ROLLBACK; chạy thật thì đổi dòng dưới thành COMMIT TRAN."));
      wrapped = `SET XACT_ABORT ON;\nGO\nBEGIN TRAN;\nGO\n\n${(made.body ? made.body + "\nGO" : "").replace(/^GO$/gm, guard)}${heldBlock}\n${guard}\n\n${last}\nIF @@TRANCOUNT > 0\nROLLBACK TRAN;\n-- COMMIT TRAN;\nGO\nSET NOEXEC OFF;`;
    }
    return { text: `${head.join("\n")}\n\n${wrapped}\n`, made };
  }

  return { format, NAME };
})();
if (typeof module !== "undefined") module.exports = { AlterScriptWrap };

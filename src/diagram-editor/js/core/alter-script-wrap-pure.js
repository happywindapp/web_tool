// Wraps SchemaAlter.write(diff, dialect) with draft banner, dialect transaction rules (PG/MSSQL ROLLBACK, MySQL no txn), and held comments.
const AlterScriptWrap = (() => {
  const NAME = { pg: "PostgreSQL", tsql: "SQL Server", mysql: "MySQL" };
  const tr = (s, p) => typeof T === "function" ? T(s, p) : s.replace(/\{(\w+)\}/g, (_, k) => p?.[k] ?? "");
  const cmt = s => "-- " + String(s).replace(/\s*[\r\n]+\s*/g, " ");

  function format(diff, dialect = "pg", { fromName = "", toName = "" } = {}) {
    const d = dialect === "tsql" || dialect === "mysql" ? dialect : "pg";
    const made = SchemaAlter.write(diff, d);
    const head = [
      cmt(tr("Bản nháp, đọc lại trước khi chạy. Tool không chạy câu lệnh nào.")),
      ...(fromName || toName ? [cmt(tr("Sửa “{a}” cho giống “{b}” ({db}).", { a: fromName || "old", b: toName || "new", db: NAME[d] }))] : [cmt(NAME[d])]),
      ...(d === "mysql" ? [cmt(tr("MySQL tự commit câu DDL nên không bọc transaction. Hãy kiểm tra kỹ từng câu trước khi chạy."))] : []),
      ...(made.risky ? [cmt("⚠ " + tr("{n} cột đổi kiểu có thể mất dữ liệu hoặc chạy lỗi, xem chỗ có dấu ⚠.", { n: made.risky }))] : []),
      ...(made.renames ? [cmt(tr("Có {n} gợi ý đổi tên để trong comment — xem lại trước khi chạy.", { n: made.renames }))] : []),
    ];
    const heldBlock = made.held.length
      ? "\n\n" + cmt(tr("Các mục dưới để trong comment vì có thể mất dữ liệu hoặc phải tự quyết. Bỏ dấu -- ở câu nào thì câu đó mới chạy.")) + "\n\n" + made.held.join("\n\n")
      : "";

    if (!made.body) {
      const emptyNote = made.held.length ? "" : "\n\n" + cmt(tr("Không có câu lệnh cần sinh — hai schema giống nhau."));
      return { text: head.join("\n") + emptyNote + heldBlock + "\n", made };
    }

    let wrapped;
    if (d === "pg") {
      wrapped = `BEGIN;\n\n${made.body}\n\nROLLBACK;\n-- COMMIT;`;
    } else if (d === "tsql") {
      wrapped = `BEGIN TRAN;\nGO\n\n${made.body}\nGO\n\nROLLBACK TRAN;\n-- COMMIT TRAN;`;
    } else {
      wrapped = made.body;
    }
    return { text: `${head.join("\n")}\n\n${wrapped}${heldBlock}\n`, made };
  }

  return { format, NAME };
})();
if (typeof module !== "undefined") module.exports = { AlterScriptWrap };

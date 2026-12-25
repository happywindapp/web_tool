// Phase 30 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/extras/phase-30-*-demos.js).
(() => {
  const LIST = {
    "sql-plan-mssql": "Execution plan SQL Server: đủ các cờ",
    "sql-plan-pg": "Execution plan PostgreSQL (EXPLAIN ANALYZE)",
    "sql-plan-broken": "Execution plan bị cắt cụt (báo lỗi)",
    "schema-diff-mssql": "So 2 schema SQL Server + script ALTER nháp",
    "schema-diff-pg": "So 2 schema PostgreSQL: pg_dump với migration",
    "schema-diff-broken": "So 2 schema: file thứ hai thiếu ngoặc (báo lỗi)",
  };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();

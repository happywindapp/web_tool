// CSV cells for spreadsheets, pure: quoted when needed; text a spreadsheet would run as a formula gets an apostrophe in front (plain numbers stay numbers).
function csvSafeFactory() {
  const NUM = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  const guard = s => /^[\s]*[=+\-@\t\r]/.test(s) && !NUM.test(s) ? "'" + s : s;
  function cell(v, safe = true) {
    if (v == null) return "";
    const s = safe ? guard(String(v)) : String(v);
    return /[",\r\n]|^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  const row = (list, safe) => list.map(v => cell(v, safe)).join(",") + "\n";
  return { cell, row, guard };
}
const CsvSafe = csvSafeFactory();

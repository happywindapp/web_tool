// Unit tests for phase 04: XlsxOpen (cell conversion, 1900/1904 dates, raw numbers, >=16-digit warning, error codes, vendor workbook round-trip).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const vendorPath = path.resolve(root, "../../tools/vendor/sheetjs-mini-0.20.3/xlsx-mini.js");
const ctx = vm.createContext({ console, TextEncoder, TextDecoder });
vm.runInContext([
  fs.readFileSync(path.join(root, "js/core/i18n-ui-language-vi-en.js"), "utf8"),
  fs.readFileSync(path.join(root, "js/parsers/csv-parser.js"), "utf8"),
  fs.readFileSync(path.join(root, "js/parsers/xlsx-open.js"), "utf8"),
  fs.readFileSync(vendorPath, "utf8"),
].join("\n;\n") + "\n;globalThis.M = { XlsxOpen, CsvTool, XLSX: globalThis.OEWorkerLibs.sheetjs() };", ctx);
const { XlsxOpen, CsvTool, XLSX } = ctx.M;

test("XlsxOpen.cellToText: raw numbers, >=16-digit warning, error codes, booleans, leading-zero strings, Unicode", () => {
  const st = { longNums: 0 };
  assert.equal(XlsxOpen.cellToText({ t: "s", v: "00123" }, false, st), "00123");
  assert.equal(XlsxOpen.cellToText({ t: "s", v: "Nguyễn Văn A" }, false, st), "Nguyễn Văn A");
  assert.equal(XlsxOpen.cellToText({ t: "n", v: 12.3456, w: "12.35", z: "0.00" }, false, st), "12.3456");
  assert.equal(XlsxOpen.cellToText({ t: "n", v: 1234567890123456, z: "0" }, false, st), "1234567890123456");
  assert.equal(st.longNums, 1);
  assert.equal(XlsxOpen.cellToText({ t: "e", v: 0x07, w: "#DIV/0!" }, false, st), "#DIV/0!");
  assert.equal(XlsxOpen.cellToText({ t: "e", v: 0x2a }, false, st), "#N/A");
  assert.equal(XlsxOpen.cellToText({ t: "b", v: true }, false, st), "true");
  assert.equal(XlsxOpen.cellToText({ t: "b", v: false }, false, st), "false");
  assert.equal(XlsxOpen.cellToText(null, false, st), "");
});

test("XlsxOpen dates: 1900 and 1904 systems, date-only vs date+time, format sniffing", () => {
  assert.equal(XlsxOpen.looksDateFmt("yyyy-mm-dd"), true);
  assert.equal(XlsxOpen.looksDateFmt("dd/mm/yyyy hh:mm:ss"), true);
  assert.equal(XlsxOpen.looksDateFmt("#,##0.00"), false);
  assert.equal(XlsxOpen.looksDateFmt("0.00%"), false);
  assert.equal(XlsxOpen.looksDateFmt("General"), false);

  // 2026-12-30 in 1900 system = 46386
  assert.equal(XlsxOpen.serialToDateText(46386, false), "2026-12-30");
  // + 0.5 day = 12:00:00
  assert.equal(XlsxOpen.serialToDateText(46386.5, false), "2026-12-30 12:00:00");
  // 1904 system: 2026-12-30 = 46386 - 1462 = 44924
  assert.equal(XlsxOpen.serialToDateText(44924, true), "2026-12-30");
  assert.equal(XlsxOpen.cellToText({ t: "n", v: 44924, z: "yyyy-mm-dd" }, true, { longNums: 0 }), "2026-12-30");
});

test("XlsxOpen file checks: .xlsx/.xlsm vs old .xls vs OLE2 encrypted header", () => {
  assert.equal(XlsxOpen.isXlsx({ name: "report.XLSX" }), true);
  assert.equal(XlsxOpen.isXlsx({ name: "macro.xlsm" }), true);
  assert.equal(XlsxOpen.isXlsx({ name: "old.xls" }), false);
  assert.equal(XlsxOpen.isOldXls({ name: "old.xls" }), true);
  assert.equal(XlsxOpen.isOldXls({ name: "new.xlsx" }), false);
  assert.equal(XlsxOpen.isOleHeader(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0x00])), true);
  assert.equal(XlsxOpen.isOleHeader(new Uint8Array([0x50, 0x4b, 0x03, 0x04])), false);
});

test("SheetJS generated multi-sheet workbook converts cleanly preserving codes, decimals, Vietnamese, formula cache", () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Code", "Name", "Qty", "Price", "Date", "Sum"],
    ["000123", "Trần Thị B", 10, 27.55, 46386, 275.5],
  ]);
  ws.E2.z = "yyyy-mm-dd";
  ws.D2.z = "0.0"; // display rounds to 27.6, raw must stay 27.55
  ws.F2.f = "C2*D2";
  XLSX.utils.book_append_sheet(wb, ws, "Orders");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["k", "v"], ["a", 1]]), "Meta");

  const u8 = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
  const back = XLSX.read(u8, { type: "array", dense: true, cellFormula: false, cellNF: true });
  assert.equal(JSON.stringify(back.SheetNames), JSON.stringify(["Orders", "Meta"]));
  const sh = back.Sheets.Orders;
  const st = { longNums: 0 };
  const row = sh["!data"][1].map(c => XlsxOpen.cellToText(c, false, st));
  assert.equal(JSON.stringify(row), JSON.stringify(["000123", "Trần Thị B", "10", "27.55", "2026-12-30", "275.5"]));
  assert.equal(CsvTool.stringify([sh["!data"][0].map(c => XlsxOpen.cellToText(c, false, st)), row], ",").includes("000123,Trần Thị B"), true);
});

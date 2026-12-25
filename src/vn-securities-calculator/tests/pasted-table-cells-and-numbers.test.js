// Unit tests for PasteTable: separators, quoted cells, thousands vs decimal marks, lines too ambiguous to read, and text that round-trips.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load-vn-securities-calculator-modules.js");

const M = { vi: loadModules({ lang: "vi" }).PasteTable, en: loadModules({ lang: "en" }).PasteTable };
const LANGS = ["vi", "en"];
const NBSP = String.fromCharCode(160), BOM = String.fromCharCode(0xFEFF);
const cells = (P, line, min, max) => [...P.read(line, { min, max }).rows[0].cells];
const column = (P, texts, kind) => {
  const t = P.read(texts.map(x => `A\t${x}`).join("\n"), { min: 2, max: 2 });
  return { values: [...t.rows].map(r => t[kind](r, 1).value), notes: [...t.notes()] };
};

test("one line is split by tab, then semicolon, then comma, then spaces, and quoted cells stay whole", () => {
  for (const lang of LANGS) {
    const P = M[lang];
    assert.deepEqual(cells(P, "AAA\t1,500\t35,000", 3, 3), ["AAA", "1,500", "35,000"]);
    assert.deepEqual(cells(P, "AAA; 1,500; 35,000", 3, 3), ["AAA", "1,500", "35,000"]);
    assert.deepEqual(cells(P, "AAA, 1500, 35000", 3, 3), ["AAA", "1500", "35000"]);
    assert.deepEqual(cells(P, "AAA 1,500 35,000", 3, 3), ["AAA", "1,500", "35,000"]);
    assert.deepEqual(cells(P, 'AAA,"1,500","35,000"', 3, 3), ["AAA", "1,500", "35,000"]);
    assert.deepEqual(cells(P, 'AAA,"nạp ""đợt 1"", quý 2",5', 3, 3), ["AAA", 'nạp "đợt 1", quý 2', "5"]);
    assert.deepEqual(cells(P, "\tBUY\t1000", 3, 5), ["", "BUY", "1000"], "a leading empty Excel cell keeps its column");
    assert.deepEqual(cells(P, BOM + "AAA\t1,500\t35,000", 3, 3), ["AAA", "1,500", "35,000"], "the byte order mark of an exported file is not part of the ticker");
  }
});

test("rows keep the line number the user sees, a lone dash is a blank cell, and an empty first Excel column is dropped", () => {
  const t = M.vi.read("\n\nAAA\t–\t35000\n\nBBB\t1000\t-", { min: 3, max: 3 });
  assert.deepEqual([...t.rows].map(r => [r.n, ...r.cells]), [[3, "AAA", "", "35000"], [5, "BBB", "1000", ""]]);
  const shifted = (text, min, max) => [...M.vi.read(text, { min, max }).rows].map(r => [...r.cells]);
  assert.deepEqual(shifted("\t01/01/2026\t25000\n\t01/07/2026\t26000", 2, 3), [["01/01/2026", "25000"], ["01/07/2026", "26000"]]);
  assert.deepEqual(shifted("\tBUY\t1000\n\tSELL\t500", 3, 5), [["", "BUY", "1000"], ["", "SELL", "500"]], "not when the line would lose a column it needs");
});

test("in a ', ' separated line a bare comma belongs to the number", () => {
  for (const lang of LANGS) {
    const P = M[lang];
    assert.deepEqual(cells(P, "AAA, BUY, HOSE, 1,500, 35,000, 15/06/2026", 5, 6), ["AAA", "BUY", "HOSE", "1,500", "35,000", "15/06/2026"]);
    assert.deepEqual(cells(P, "365, 1,5", 2, 2), ["365", "1,5"]);
    assert.deepEqual(cells(P, "365, 1,2345", 2, 2), ["365", "1,2345"]);
    assert.deepEqual(cells(P, "15/06/2026, 12.345,6789", 2, 3), ["15/06/2026", "12.345,6789"]);
    assert.deepEqual(cells(P, "15/06/2026, BUY, 1000, 35000, 0,0275%", 3, 5), ["15/06/2026", "BUY", "1000", "35000", "0,0275%"]);
    assert.deepEqual(cells(P, "AAA, 100,200", 3, 3), ["AAA", "100", "200"], "never merges below the required column count");
  }
});

test("spaces that group thousands stay inside the number", () => {
  for (const lang of LANGS) {
    const P = M[lang];
    assert.deepEqual(cells(P, "15/06/2026, BUY, 1 000, 35 250,5", 4, 5), ["15/06/2026", "BUY", "1000", "35250,5"]);
    assert.deepEqual(cells(P, "GB05A, 5,125, 4,875, 109 800,5", 4, 4), ["GB05A", "5,125", "4,875", "109800,5"]);
    const amounts = line => { const t = P.read(line, { min: 3, max: 3 }), r = t.rows[0]; return r.problem || r.cells.length !== 3 ? "?" : [t.num(r, 1).value, t.num(r, 2).value]; };
    assert.deepEqual(amounts(`AAA,1${NBSP}602${NBSP}548,146${NBSP}600`), [1602548, 146600]);
    assert.deepEqual(amounts(`AAA 1${NBSP}500 35${NBSP}000`), [1500, 35000]);
  }
});

test("a line whose commas or spaces may be separators or part of a number is reported, not guessed", () => {
  const problem = (line, min, max) => M.vi.read(line, { min, max }).rows[0].problem;
  for (const [line, min, max] of [
    ["AAA,BUY,HOSE,1,500,35,000,15/06/2026", 5, 6],
    ["AAA,BUY,HOSE,1,500,35,500,15/06/2026", 5, 6],
    ["15/06/2026,BUY,35,000", 4, 5],
    ["AAA 35 000", 3, 3],
    ["15/06/2026,BUY,1000,35250,5", 4, 5],
    ["15/06/2026, BUY, 1000, 35000,0", 4, 5],
    ["15/06/2026,DIV_STOCK,1,500", 3, 5],
    ["AAA,1.500,25.350,5", 3, 3],
    ["01/01/2026, 1000,500", 2, 3],
    ["01/01/2026,-10,000,000", 2, 2],
    ["01/01/2026,-1.500,5", 2, 2],
    ["01/01/2026 25 500", 2, 3],
    ["01/01/2026 10 000 000", 2, 2],
    ["365,1,5", 2, 2],
    ["10/01/2024,6000,5,21000", 3, 3],
  ]) assert.match(problem(line, min, max), /^Dòng 1: không rõ/, line);
  for (const [line, min, max] of [
    ["AAA,BUY,HOSE,1000,35000,15/06/2026", 5, 6],
    ["AAA, BUY, HOSE, 1000,35000, 15/06/2026", 5, 6],
    ["15/06/2026,BUY,1000,35000,0.15,ghi chú", 4, 5],
    ["15/06/2026,DIV_CASH,0,500", 4, 5],
    ["FPT,1.000,132.000,50,120.000", 4, 5],
    ["AAA,20000,30000,12.5", 3, 3],
    ["10/01/2024,6000,21000,126000000", 3, 3],
    ["01/01/2026,-10000000,nạp lần 1", 2, 2],
    ["01/01/2026,-169130381,00", 2, 2],
    ["tprl,SELL,10,100000000,9.5,2,15/09/2028,19/06/2026,100500000,3", 10, 10],
    ["tprl,SELL,10,100000000,9.5,2,15/09/2028,19/06/2026,100500000,3,khớp 1 phần", 10, 10],
  ]) assert.equal(problem(line, min, max), "", line);
});

test("orZero: a last ',0' is accepted where 0 means none, because both readings give the same row", () => {
  for (const lang of LANGS) {
    const read = (line, min) => { const r = M[lang].read(line, { min, max: 3 }).rows[0]; return r.problem ? "?" : [...r.cells]; };
    assert.deepEqual(read("01/01/2026, 26000,0", M[lang].orZero(2)), ["01/01/2026", "26000", "0"], lang);
    assert.equal(read("01/01/2026, 26000,0", 2), "?", lang);
    assert.equal(read("01/01/2026, 26000,5", M[lang].orZero(2)).length, 2, lang);
  }
});

test("money and quantity columns read one 3-digit group as thousands in both languages, with a note when that differs from the UI language", () => {
  for (const lang of LANGS) {
    const P = M[lang];
    for (const x of ["35,000", "35.000", "35000", "35,000.00", "35.000,00", "35 000", "+35,000"]) assert.deepEqual(column(P, [x], "num").values, [35000], `${lang} ${x}`);
    for (const x of ["1,234,567", "1.234.567"]) assert.deepEqual(column(P, [x], "num").values, [1234567], `${lang} ${x}`);
    assert.deepEqual(column(P, ["35250,5", "35250.5"], "num").values, [35250.5, 35250.5]);
    assert.deepEqual(column(P, ["(10.000.000)", "−1.500", "-1500"], "num").values, [-10000000, -1500, -1500]);
    assert.deepEqual(column(P, ["0,125", "0.125"], "num").values, [0.125, 0.125]);
  }
  assert.equal(column(M.vi, ["35,000"], "num").notes.length, 1);
  assert.equal(column(M.vi, ["35.000"], "num").notes.length, 0);
  assert.equal(column(M.en, ["35.000"], "num").notes.length, 1);
  assert.equal(column(M.en, ["35,000"], "num").notes.length, 0);
  assert.match(column(M.vi, ["985,125"], "num").notes[0], /“985\.1250”/, "the advice is a spelling both languages read as a decimal");
});

test("a date, a time, a ratio, a percent or two values never become a price", () => {
  for (const lang of LANGS) {
    for (const x of ["abc", "", "15/06/2026", "2026-06-15", "14:16", "10:1", "1000/1000", "15%", "35000-36000", "3000 150", "1 215 5"])
      assert.ok(Number.isNaN(column(M[lang], [x], "num").values[0]), `${lang} ${x}`);
  }
});

test("the rest of the column settles which mark is the decimal one, unless the sizes say otherwise", () => {
  for (const lang of LANGS) {
    const P = M[lang];
    assert.deepEqual(column(P, ["123,456", "1234,5"], "num").values, [123.456, 1234.5], lang);
    assert.deepEqual(column(P, ["35,000", "36,250.5"], "num"), { values: [35000, 36250.5], notes: [] }, lang);
    assert.deepEqual(column(P, ["35.000", "1.250.000"], "num"), { values: [35000, 1250000], notes: [] }, lang);
    assert.deepEqual(column(P, ["985.125", "990.250", "1001.375"], "num").values, [985.125, 990.25, 1001.375], `${lang}: index points`);
    for (const [one, two] of [["1.215", "1190.5"], ["1,215", "1190,5"]]) {
      const c = column(P, [one, two], "num");
      assert.deepEqual([c.values, c.notes.length], [[1215, 1190.5], 1], `${lang} ${one}: one neighbour must not turn 1215 into 1.215`);
    }
    assert.equal(column(P, ["36.000", "35250.5"], "num").values[0], 36000, lang);
    assert.deepEqual(column(P, ["1.250", "1234.125"], "num").values, [1.25, 1234.125], `${lang}: 3 decimals elsewhere in the column settle it, whatever the sizes`);
  }
  assert.equal(column(M.vi, ["123,456", "1234,5"], "num").notes.length, 0);
  assert.equal(column(M.en, ["123,456", "1234,5"], "num").notes.length, 1, "EN users would have expected 123456");
});

test("a line that cannot be read does not influence the numbers of the other lines", () => {
  const t = M.vi.read("A,985.5,1,500\nB\t36.000\t1000", { min: 3, max: 3 });
  assert.ok(t.rows[0].problem && !t.rows[1].problem);
  assert.equal(t.num(t.rows[1], 1).value, 36000);
});

test("percent and year columns read a single mark as decimal in both languages", () => {
  for (const lang of LANGS) {
    const P = M[lang];
    assert.deepEqual(column(P, ["5,500", "5.500", "0,15%", "0.15", "9,5", "+3,125"], "rate").values, [5.5, 5.5, 0.15, 0.15, 9.5, 3.125]);
    const t = P.read("A\t0,15%\nB\t0.15", { min: 2, max: 2 });
    assert.deepEqual([...t.rows].map(r => t.rate(r, 1).pct), [true, false]);
  }
});

test("a first line is a heading only when none of its number columns starts like a number", () => {
  const rows = [...M.vi.read("Mã\tKL\tGiá\nMã\tKL\tGiá", { min: 3, max: 3 }).rows];
  assert.deepEqual(rows.map(r => M.vi.heading(r, 1, 2)), [true, false], "only the first line can be one");
  for (const line of ["KLB\t1000\t20000", "KLB\t\t20,000", "KLB\t#N/A\t20,000", "Số dư\t\t(20.000)"]) {
    assert.equal(M.vi.heading(M.vi.read(line, { min: 3, max: 3 }).rows[0], 1, 2), false, line);
  }
});

test("series: glued commas, decimal commas and thousands groups are told apart", () => {
  for (const lang of LANGS) {
    const s = (text, kind = "big") => { const r = M[lang].series(text, kind); return r.problem ? "?" : [...r.values]; };
    assert.deepEqual(s("1215.5, 1190"), [1215.5, 1190]);
    assert.deepEqual(s("1,215.5, 1,190.0"), [1215.5, 1190]);
    assert.deepEqual(s("1.215,5; 1.190"), [1215.5, 1190]);
    assert.deepEqual(s("1215,5 1190,0"), [1215.5, 1190]);
    assert.deepEqual(s("58,000\n59,000\n60,000"), [58000, 59000, 60000]);
    assert.deepEqual(s("58,000, 59,000, 60,000"), [58000, 59000, 60000]);
    assert.deepEqual(s("58000,59000"), [58000, 59000]);
    assert.deepEqual(s("985,990,987"), [985, 990, 987]);
    assert.deepEqual(s("5, -2, 8", "rate"), [5, -2, 8]);
    assert.deepEqual(s("2,5, -1,2, 3,1", "rate"), [2.5, -1.2, 3.1]);
    assert.deepEqual(s("5,7375, -1,2345; 5.6250", "rate"), [5.7375, -1.2345, 5.625]);
    assert.deepEqual(s("10,20,30", "rate"), [10, 20, 30]);
    for (const bad of ["58,000,59,000", "58 000 59 000", "1,215.5,1,190.0", "158,500,159,200,160,000"]) assert.equal(s(bad), "?", bad);
  }
});

test("series: spaces inside a number and spaces between numbers are told apart", () => {
  for (const lang of LANGS) {
    const s = text => { const r = M[lang].series(text, "big"); return r.problem ? "?" : [...r.values]; };
    assert.deepEqual(s("98.5 99 100.5 101 102"), [98.5, 99, 100.5, 101, 102]);
    assert.deepEqual(s("985 990 987"), [985, 990, 987]);
    assert.deepEqual(s("985 990 987 991"), [985, 990, 987, 991], "four close prices, although each pair could be one number");
    assert.deepEqual(s("1 215,5; 1 190,0"), [1215.5, 1190]);
    assert.deepEqual(s("1 215,5\n1 190,0"), [1215.5, 1190]);
    assert.deepEqual(s("985\n990\n1 001,5"), [985, 990, 1001.5]);
    assert.deepEqual(s(`${BOM}1${NBSP}215,5 1${NBSP}190,0`), [1215.5, 1190]);
    for (const bad of ["1 243,6 914,33", "105 500\n105 700", "158 000", "158 500", "158 050 99", "100 050 100 075", "99 100 98 101", "104 847 101 229", "105 178,00  96 726,00"]) assert.equal(s(bad), "?", bad);
    assert.ok(Number.isNaN(s("15/06/2026\t1215.5")[0]), "the date column of a pasted price table is not a price");
  }
});

test("a lone B is Buy next to S and Bán next to M, while a Mua/Bán heading proves nothing", () => {
  const b = (...raws) => M.vi.letterB(raws);
  assert.deepEqual([b("B", "S"), b("B", "Sell"), b("M", "B"), b("Mua", "B"), b("B", "B"), b("B")], ["BUY", "BUY", "SELL", "SELL", "", ""]);
  assert.deepEqual([b("Mua/Bán", "B", "S"), b("Mua/Bán", "B", "B"), b("B/S", "B"), b("M/B", "B")], ["BUY", "", "BUY", "SELL"]);
  assert.deepEqual(["BUY", "mua", "M", "BÁN", "Sell", "MBB", "SSI", "MS"].map(x => M.vi.side(x, "")), ["BUY", "BUY", "BUY", "SELL", "SELL", "", "", ""]);
});

test("join and text write cells back so both languages read the same table", () => {
  for (const lang of LANGS) {
    const P = M[lang];
    assert.equal(P.join([["15/06/2026", "BUY", "1000", "35000"]]), "15/06/2026, BUY, 1000, 35000");
    assert.equal(P.join([["365", "1,5"], ["+", "0"]]), "365; 1,5\n+; 0");
    assert.deepEqual(cells(P, P.join([["a;b\tc", "1,5"]]), 2, 2), ["a b c", "1,5"]);
    for (const reader of LANGS) for (const n of [35.125, 35250.5, 1000, 0.125, 1234567, 985.99]) {
      assert.deepEqual(column(M[reader], [P.text(n)], "num"), { values: [n], notes: [] }, `${n} written in ${lang}, read in ${reader}`);
    }
  }
});

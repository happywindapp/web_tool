// Excel workbook writer, pure (node test + worker): sheets { name, cols, rows, typed, dot: [columns whose "." is a decimal point] } → OOXML parts for Zip.create. Text never turns into a formula; a string becomes a number only when Excel shows it back unchanged.
function xlsxWriteFactory() {
  const MAX_ROWS = 1048576, MAX_COLS = 16384, MAX_CELL = 32767, BATCH = 2000;
  const NUM = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/, GROUPED = /^-?[1-9]\d{0,2}(?:([.,])\d{3})(?:\1\d{3})*(?:[.,]\d+)?$/, ISO = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?)?$/;
  // cellXfs: 0 general, 1 header, 2 wrap, 3 text, 4 text + wrap, 5 date, 6 date + time, 7 date + ms, DEC + n = n decimals, 23 whole number.
  const S = { head: 1, wrap: 2, text: 3, textWrap: 4, date: 5, time: 6, ms: 7, int: 23 }, DEC = 7;
  const fail = (code, x) => Object.assign(new Error(code), { code }, x);

  const col = i => { let s = ""; for (let n = i + 1; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const hex = c => "_x" + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0") + "_";
  // "_x0041_" in the data is escaped too: Excel reads that form as a character code.
  const esc = s => s.replace(/_(?=x[0-9a-fA-F]{4}_)/g, "_x005F_").replace(/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, hex)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function serial(s) {
    const m = ISO.exec(s);
    if (!m) return null;
    const [y, mo, d, h, mi, se] = [m[1], m[2], m[3], m[4] || 0, m[5] || 0, m[6] || 0].map(Number), ms = Number((m[7] || "0").padEnd(3, "0")), t = Date.UTC(y, mo - 1, d), x = new Date(t);
    if (y < 1900 || x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== d || h > 23 || mi > 59 || se > 59) return null;
    const day = t / 86400000 + 25569;
    // Excel counts a 29 Feb 1900 that never was: dates before 1 March 1900 would be a day off.
    return day < 61 ? null : { v: day + (h * 3600000 + mi * 60000 + se * 1000 + ms) / 86400000, s: m[4] == null ? S.date : ms ? S.ms : S.time };
  }

  // General shows 123456789012 as 1.23457E+11 and 42.10 as 42.1: such numbers get a format of their own.
  function numStyle(s) {
    const dec = s.includes(".") ? s.length - s.indexOf(".") - 1 : 0;
    return !NUM.test(s) || dec > 15 ? 0 : dec ? s.length > 10 || s.endsWith("0") ? DEC + dec : 0 : s.length > 10 ? S.int : 0;
  }

  // One column: is "." surely a decimal point here (25.5 seen, no 1.234.567)? Then 1.000 is a number, else it stays text.
  function dotIsDecimal(rows, c) {
    let yes = false;
    for (const r of rows) {
      const v = r[c];
      if (typeof v !== "string" || v.length > 40 || !v.includes(".")) continue;
      if (/^-?\d{1,3}(?:\.\d{3}){2,}(?:,\d+)?$|^-?\d{1,3}\.\d{3},\d+$/.test(v)) return false;
      if (!yes && NUM.test(v) && !GROUPED.test(v)) yes = true;
    }
    return yes;
  }

  // → { v: number, s } | { b } | { t: text, s } | null for an empty cell.
  function cell(v, o, rep) {
    if (v == null || v === "") return null;
    if (typeof v === "boolean") return { b: v };
    if (typeof v === "number") return Number.isFinite(v) && !/^-?\d{16,}$/.test(String(v)) ? { v, s: numStyle(String(v)) } : { t: String(v), s: S.text };
    let s = typeof v === "string" ? v : JSON.stringify(v);
    if (s.length < 40) {
      const d = o.dates ? serial(s) : null;
      if (d) { rep.dates++; return d; }
      if (!o.typed) {
        const grouped = GROUPED.test(s);
        if (NUM.test(s) && !/^-0(?:\.0+)?$/.test(s) && s.replace(/\D/g, "").length <= 15 && (!grouped || o.dot)) return { v: Number(s), s: numStyle(s) };
        if (grouped) rep.ambiguous++;
      }
    }
    s = s.replace(/\r\n?/g, "\n");
    if (s.length > MAX_CELL) { rep.cut++; s = s.slice(0, /[\ud800-\udbff]/.test(s[MAX_CELL - 1]) ? MAX_CELL - 1 : MAX_CELL); }
    const wrap = s.includes("\n"), plain = s.length <= 255 && /^\s*[-=+@.,\d(]/.test(s);
    return { t: s, s: plain ? wrap ? S.textWrap : S.text : wrap ? S.wrap : 0 };
  }

  const xml = (c, ref) => c.b !== undefined ? `<c r="${ref}" t="b"><v>${c.b ? 1 : 0}</v></c>` : c.t !== undefined ? `<c r="${ref}"${c.s ? ` s="${c.s}"` : ""} t="inlineStr"><is><t xml:space="preserve">${esc(c.t)}</t></is></c>` : `<c r="${ref}"${c.s ? ` s="${c.s}"` : ""}><v>${c.v}</v></c>`;

  // Excel's rules: ≤ 31 characters, none of []:*?/\, no ' at the ends, not "History", unique whatever the case.
  function sheetName(name, used) {
    const cut = (s, n) => { const x = s.slice(0, n); return /[\ud800-\udbff]$/.test(x) ? x.slice(0, -1) : x; };
    let base = cut(String(name ?? "").replace(/[[\]:*?/\\\p{Cc}]+/gu, "_").trim(), 31).replace(/^'+|'+$/g, "").trim() || "Sheet";
    if (/^history$/i.test(base)) base += "_";
    let n = base;
    for (let k = 2; used.has(n.toLowerCase()); k++) { const tail = " (" + k + ")"; n = cut(base, 31 - tail.length).trimEnd() + tail; }
    used.add(n.toLowerCase());
    return n;
  }

  const NS = "http://schemas.openxmlformats.org/", MAIN = NS + "spreadsheetml/2006/main", REL = NS + "officeDocument/2006/relationships", HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const lineWidth = s => { let w = 0; for (const l of s.split("\n", 20)) if (l.length > w) w = l.length; return w; };

  // rows[from, to) of a sheet → its XML bytes; widths and the header come first, as the schema wants them.
  function sheetPart(sh, from, to, o, rep, tick) {
    const enc = new TextEncoder(), out = [], n = sh.cols.length, wide = sh.cols.map(c => Math.min(60, lineWidth(String(c)) + 3)), last = Math.max(0, n - 1), refs = sh.cols.map((c, i) => col(i));
    for (let i = from; i < Math.min(to, from + 5000); i++) for (let c = 0; c < n; c++) { const v = sh.rows[i][c], w = v == null ? 0 : typeof v === "string" ? lineWidth(v.slice(0, 200)) : String(v).length; if (w + 2 > wide[c]) wide[c] = Math.min(60, w + 2); }
    const area = "A1:" + col(last) + (to - from + 1);
    let buf = HEAD + `<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"${o.first ? ' tabSelected="1"' : ""}>${n ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>' : ""}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>`
      + (n ? "<cols>" + wide.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(9, w)}" customWidth="1"/>`).join("") + "</cols>" : "") + "<sheetData>";
    if (n) buf += '<row r="1">' + sh.cols.map((c, i) => { const h = cell(String(c), { typed: true }, rep); return h ? xml({ ...h, s: S.head }, refs[i] + "1") : ""; }).join("") + "</row>";
    const dots = sh.dots, opts = sh.cols.map((c, i) => ({ typed: sh.typed, dates: o.dates, dot: dots[i] }));
    for (let i = from; i < to; i++) {
      const r = sh.rows[i], at = i - from + 2;
      let line = "";
      for (let c = 0; c < n; c++) { const x = cell(r[c], opts[c], rep); if (x) line += xml(x, refs[c] + at); }
      if (line) buf += `<row r="${at}">${line}</row>`;
      if ((i - from) % BATCH === BATCH - 1) { out.push(enc.encode(buf)); buf = ""; tick(BATCH); }
    }
    buf += "</sheetData>" + (n ? `<autoFilter ref="${area}"/>` : "") + '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>'
      + (n ? `<ignoredErrors><ignoredError sqref="${area}" numberStoredAsText="1"/></ignoredErrors>` : "") + "</worksheet>";
    out.push(enc.encode(buf));
    return join(out);
  }
  function join(list) {
    const all = new Uint8Array(list.reduce((s, b) => s + b.length, 0));
    let at = 0;
    for (const b of list) { all.set(b, at); at += b.length; }
    return all;
  }

  function styles() {
    const decimals = Array.from({ length: 15 }, (_, i) => `<numFmt numFmtId="${170 + i}" formatCode="0.${"0".repeat(i + 1)}"/>`).join("");
    const xf = (fmt, x = "", in_ = "") => `<xf numFmtId="${fmt}" fontId="${x === "h" ? 1 : 0}" fillId="${x === "h" ? 2 : 0}" borderId="0" xfId="0"${fmt ? ' applyNumberFormat="1"' : ""}${x === "h" ? ' applyFont="1" applyFill="1"' : ""}${in_ ? ` applyAlignment="1">${in_}</xf>` : "/>"}`;
    const wrap = '<alignment vertical="top" wrapText="1"/>';
    const xfs = [xf(0), xf(49, "h"), xf(0, "", wrap), xf(49), xf(49, "", wrap), xf(164), xf(165), xf(166), ...Array.from({ length: 15 }, (_, i) => xf(170 + i)), xf(1)];
    return HEAD + `<styleSheet xmlns="${MAIN}"><numFmts count="18"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd\\ hh:mm:ss"/><numFmt numFmtId="166" formatCode="yyyy\\-mm\\-dd\\ hh:mm:ss.000"/>${decimals}</numFmts>`
      + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>'
      + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill></fills>'
      + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + `<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }

  // o: { dates, maxRows } → { parts: [{ name, data }], report }; a table past the row limit goes on in the next sheet.
  function build(sheets, o = {}, progress = () => {}) {
    const enc = new TextEncoder(), used = new Set(), files = [], rep = { sheets: [], rows: 0, ambiguous: 0, cut: 0, dates: 0, split: 0 }, max = Math.min(MAX_ROWS, o.maxRows || MAX_ROWS) - 1;
    const total = sheets.reduce((s, x) => s + x.rows.length, 0) || 1;
    let done = 0;
    for (const sh of sheets.length ? sheets : [{ name: "Sheet1", cols: [], rows: [] }]) {
      if (sh.cols.length > MAX_COLS) throw fail("cols", { n: sh.cols.length });
      sh.dots = sh.cols.map((c, i) => !sh.typed && (!!sh.dot?.includes(i) || dotIsDecimal(sh.rows, i)));
      for (let from = 0; from === 0 || from < sh.rows.length; from += max) {
        const to = Math.min(sh.rows.length, from + max), name = sheetName(sh.name, used);
        files.push(sheetPart(sh, from, to, { dates: !!o.dates, first: !files.length }, rep, n => { done += n; progress(Math.min(1, done / total)); }));
        rep.sheets.push({ name, rows: to - from });
        if (from) rep.split++;
      }
      rep.rows += sh.rows.length;
    }
    const REL_P = NS + "package/2006/relationships", CT = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
    const part = (name, text) => ({ name, data: enc.encode(HEAD + text) });
    const parts = [
      part("[Content_Types].xml", `<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}sheet.main+xml"/>${files.map((f, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="${CT}styles+xml"/></Types>`),
      part("_rels/.rels", `<Relationships xmlns="${REL_P}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
      part("xl/workbook.xml", `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${rep.sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`),
      part("xl/_rels/workbook.xml.rels", `<Relationships xmlns="${REL_P}">${files.map((f, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${files.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`),
      { name: "xl/styles.xml", data: enc.encode(styles()) },
      ...files.map((data, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data })),
    ];
    return { parts, report: rep };
  }

  return { build, sheetName, cell, col, MAX_ROWS, MAX_CELL };
}

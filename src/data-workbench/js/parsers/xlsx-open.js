// Lazy .xlsx / .xlsm reader using vendor SheetJS mini in a Blob Worker (<= 30 MB, read-only, never loads at boot).
const XlsxOpen = (() => {
  const MAX_BYTES = 30 * 1024 * 1024;
  const VENDOR_SRC = "vendor/sheetjs-mini-0.20.3/xlsx-mini.js";
  const ERR_CODES = { 0x00: "#NULL!", 0x07: "#DIV/0!", 0x0f: "#VALUE!", 0x17: "#REF!", 0x1d: "#NAME?", 0x24: "#NUM!", 0x2a: "#N/A", 0x2b: "#GETTING_DATA" };

  const isXlsx = f => /\.(?:xlsx|xlsm)$/i.test(f?.name || "");
  const isOldXls = f => /\.xls$/i.test(f?.name || "");
  const isOleHeader = u8 => u8.length >= 4 && u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0;

  function looksDateFmt(z) {
    if (!z || typeof z !== "string") return false;
    const clean = z.replace(/"[^"]*"/g, "").replace(/[\\_*]./g, "").replace(/\[[^\]]*\]/g, "");
    return /[ydhs]|m/i.test(clean) && !/[#0].*%/.test(clean) && !/^\s*[0#.,]+(?:[eE][+-]?0+)?\s*$/.test(clean);
  }

  function pad2(n) { return String(n).padStart(2, "0"); }

  function formatUtcDate(d, withTime) {
    const day = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    if (!withTime) return day;
    return `${day} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
  }

  function serialToDateText(serial, date1904) {
    const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
    const whole = Math.floor(serial);
    const sec = Math.round((serial - whole) * 86400);
    const ms = base + whole * 86400000 + sec * 1000;
    return formatUtcDate(new Date(ms), sec > 0);
  }

  // "h:mm" shows only the time part, "[h]:mm" counts hours past 24; null = the format shows a date.
  function timeOnlyText(serial, z) {
    const clean = z.replace(/"[^"]*"/g, "").replace(/[\\_*]./g, ""), elapsed = /\[(?:h+|m+|s+)\]/i.test(clean), shown = clean.replace(/\[[^\]]*\]/g, "");
    if (!elapsed && (/[yd]/i.test(shown) || !/[hs]/i.test(shown) || serial < 0)) return null;
    const sec = Math.round(Math.abs(elapsed ? serial : serial - Math.floor(serial)) * 86400) % (elapsed ? Infinity : 86400);
    return (serial < 0 ? "-" : "") + [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].map(pad2).join(":");
  }

  function countIntDigits(v) {
    const s = String(v).trim().replace(/^[+-]/, "");
    if (/e/i.test(s)) {
      const [m, e] = s.toLowerCase().split("e");
      const digits = m.replace(".", "").replace(/^0+/, "").length;
      return Math.max(digits, Number(e) + 1);
    }
    return s.split(".")[0].replace(/^0+/, "").length;
  }

  // Shared pure converter (runs both in Node unit tests and inside the Blob Worker).
  function cellToText(cell, date1904, stats) {
    if (!cell || cell.v === undefined || cell.v === null) return "";
    if (cell.t === "e") return cell.w || ERR_CODES[cell.v] || "#ERR!";
    if (cell.t === "b") return cell.v ? "true" : "false";
    if (cell.t === "d" && cell.v instanceof Date) {
      const hasTime = cell.v.getUTCHours() || cell.v.getUTCMinutes() || cell.v.getUTCSeconds();
      return formatUtcDate(cell.v, !!hasTime);
    }
    if (cell.t === "n") {
      const time = cell.z ? timeOnlyText(cell.v, String(cell.z)) : null;
      if (time) return time;
      if (looksDateFmt(cell.z)) return serialToDateText(cell.v, date1904);
      if (stats && countIntDigits(cell.v) >= 16) stats.longNums++;
      return String(cell.v);
    }
    return String(cell.v);
  }

  function workerBody() {
    const X = self.sheetjs;
    const books = new Map();
    self.onmessage = e => {
      const { id, type, data } = e.data || {};
      try {
        if (type === "open") {
          const u8 = new Uint8Array(data.bytes);
          if (u8.length >= 4 && u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0) {
            return self.postMessage({ id, error: "ENCRYPTED" });
          }
          const wb = X.read(u8, { type: "array", dense: true, cellFormula: false, cellHTML: false, cellStyles: false, bookVBA: false, cellNF: true });
          const date1904 = !!(wb.Workbook && wb.Workbook.WBProps && wb.Workbook.WBProps.date1904);
          books.clear();
          books.set(data.token, { wb, date1904 });
          const sheets = wb.SheetNames.map(name => ({ name, ref: (wb.Sheets[name] || {})["!ref"] || "" }));
          return self.postMessage({ id, result: { sheets, date1904 } });
        }
        if (type === "sheet") {
          const rec = books.get(data.token);
          if (!rec) throw new Error("Workbook expired");
          const ws = rec.wb.Sheets[data.name];
          if (!ws || !ws["!ref"]) return self.postMessage({ id, result: { rows: [], longNums: 0, date1904: rec.date1904 } });
          const rng = X.utils.decode_range(ws["!ref"]), st = { longNums: 0 }, rows = [];
          for (let r = rng.s.r; r <= rng.e.r; r++) {
            const line = new Array(rng.e.c - rng.s.c + 1);
            let any = false;
            for (let c = rng.s.c; c <= rng.e.c; c++) {
              const cell = ws["!data"] ? (ws["!data"][r] && ws["!data"][r][c]) : ws[X.utils.encode_cell({ r, c })];
              const txt = cellToText(cell, rec.date1904, st);
              if (txt !== "") any = true;
              line[c - rng.s.c] = txt;
            }
            if (any) rows.push(line);
          }
          return self.postMessage({ id, result: { rows, longNums: st.longNums, date1904: rec.date1904 } });
        }
        throw new Error("Unknown op: " + type);
      } catch (err) {
        self.postMessage({ id, error: String((err && err.message) || err) });
      }
    };
  }

  let loadPromise = null, worker = null, workerUrl = "", seq = 0, dialog = null;
  const pending = new Map();

  function loadVendor() {
    if (typeof globalThis.OEWorkerLibs?.sheetjs === "function") return Promise.resolve();
    if (loadPromise) return loadPromise;
    loadPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = VENDOR_SRC;
      s.onload = () => typeof globalThis.OEWorkerLibs?.sheetjs === "function" ? resolve() : reject(new Error("missing"));
      s.onerror = () => { loadPromise = null; reject(new Error("missing")); };
      document.head.appendChild(s);
    }).catch(() => {
      throw new Error(T("Không nạp được thư viện đọc Excel ({path}) — cần thư mục vendor nằm cạnh data-workbench.html.", { path: VENDOR_SRC }));
    });
    return loadPromise;
  }

  async function ensureWorker() {
    if (worker) return worker;
    await loadVendor();
    const helpers = [`const ERR_CODES = ${JSON.stringify(ERR_CODES)};`, looksDateFmt, pad2, formatUtcDate, serialToDateText, timeOnlyText, countIntDigits, cellToText].map(String).join("\n");
    const src = `self.sheetjs = (${globalThis.OEWorkerLibs.sheetjs})();\n${helpers}\n(${workerBody})();`;
    workerUrl = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    worker = new Worker(workerUrl);
    worker.onmessage = e => {
      const m = e.data, p = m && pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      m.error ? p.no(new Error(m.error)) : p.ok(m.result);
    };
    worker.onerror = () => {
      const err = new Error(T("Worker đọc Excel gặp lỗi hoặc bị trình duyệt chặn."));
      for (const p of pending.values()) p.no(err);
      pending.clear();
      worker.terminate(); URL.revokeObjectURL(workerUrl); worker = null;
    };
    return worker;
  }

  async function call(type, data, transfer = []) {
    const w = await ensureWorker();
    const id = ++seq;
    return new Promise((ok, no) => { pending.set(id, { ok, no }); w.postMessage({ id, type, data }, transfer); });
  }

  function pickSheet(sheets, title, onPick) {
    if (!dialog) {
      dialog = Object.assign(document.body.appendChild(document.createElement("dialog")), { className: "pop xlsx-dlg" });
    }
    const items = sheets.map((s, i) => `<button type="button" class="xlsx-sheet" data-i="${i}"><b>${Dom.esc(s.name)}</b> <span class="muted">${Dom.esc(s.ref || "")}</span></button>`).join("");
    dialog.innerHTML = `<div class="xlsx-head"><b>${Dom.esc(T("Chọn sheet: {name}", { name: title }))}</b><button type="button" data-x>✕</button></div><div class="xlsx-list">${items}</div>`;
    dialog.querySelector("[data-x]").onclick = () => dialog.close();
    dialog.querySelectorAll(".xlsx-sheet").forEach(b => { b.onclick = () => { dialog.close(); onPick(sheets[+b.dataset.i].name); }; });
    dialog.showModal();
  }

  async function openFile(file, { onSheet, onError }) {
    try {
      if (isOldXls(file)) throw new Error(T("Định dạng .xls cũ chưa được hỗ trợ — hãy mở bằng Excel và lưu lại thành .xlsx."));
      if (file.size > MAX_BYTES) throw new Error(T("File Excel lớn hơn 30 MB — chưa hỗ trợ mở trực tiếp."));
      const bytes = await file.arrayBuffer();
      if (isOleHeader(new Uint8Array(bytes.slice(0, 8)))) throw new Error(T("File Excel có mật khẩu bảo vệ — hãy gỡ mật khẩu rồi mở lại."));
      const token = `${Date.now().toString(36)}-${++seq}`;
      let opened;
      try { opened = await call("open", { token, bytes }, [bytes]); }
      catch (e) {
        if (e.message === "ENCRYPTED" || /password|encrypt|decrypt/i.test(e.message)) {
          throw new Error(T("File Excel có mật khẩu bảo vệ — hãy gỡ mật khẩu rồi mở lại."));
        }
        throw e;
      }
      if (!opened.sheets.length) throw new Error(T("File Excel không có sheet nào."));
      const load = async name => {
        const res = await call("sheet", { token, name });
        const warnings = [];
        if (res.longNums) warnings.push(T("Phát hiện {n} ô số có ≥ 16 chữ số — Excel chỉ lưu chính xác 15 chữ số, ID dài dạng số có thể đã bị làm tròn trong file gốc.", { n: res.longNums }));
        if (res.date1904) warnings.push(T("Workbook dùng hệ ngày 1904 (Mac) — đã tự quy đổi sang yyyy-mm-dd."));
        const csv = CsvTool.stringify(res.rows, ",");
        onSheet({ name, rows: res.rows, csv, warnings, date1904: res.date1904, longNums: res.longNums });
      };
      if (opened.sheets.length === 1) await load(opened.sheets[0].name);
      else pickSheet(opened.sheets, file.name, n => load(n).catch(err => onError(err.message)));
    } catch (e) { onError(e.message); }
  }

  return { MAX_BYTES, VENDOR_SRC, isXlsx, isOldXls, isOleHeader, looksDateFmt, serialToDateText, cellToText, openFile, pickSheet };
})();

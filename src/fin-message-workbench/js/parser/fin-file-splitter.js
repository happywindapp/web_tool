// Cuts a .fin file / pasted text into raw messages (block spans + offsets) and scans text hygiene; never rewrites the input.
const FinSplit = (() => {
  const WS = new Set([" ", "\t", "\r", "\n"]);
  const ZERO_WIDTH = new Set([0x200B, 0x200C, 0x200D, 0x2060, 0xFEFF]);
  // Windows-1252 glyphs of bytes 0x80–0x9F: UTF-8 continuation bytes shown after a double decode.
  const CP1252_CONT = new Set([0x20AC, 0x201A, 0x192, 0x201E, 0x2026, 0x2020, 0x2021, 0x2C6, 0x2030, 0x160, 0x2039, 0x152, 0x17D,
    0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x2DC, 0x2122, 0x161, 0x203A, 0x153, 0x17E, 0x178]);

  function lineIndex(text) {
    const starts = [0];
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
    function pos(offset) {
      let lo = 0, hi = starts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= offset) lo = mid; else hi = mid - 1;
      }
      return { line: lo + 1, col: offset - starts[lo] + 1 };
    }
    return { starts, pos };
  }

  const isCont = cp => (cp >= 0x80 && cp <= 0xBF) || CP1252_CONT.has(cp);
  const contNeeded = cp => (cp >= 0xC2 && cp <= 0xDF ? 1 : cp >= 0xE0 && cp <= 0xEF ? 2 : cp >= 0xF0 && cp <= 0xF4 ? 3 : 0);

  // Offset of the first "Ã¡"-style run (UTF-8 decoded twice) in [from, to), or -1.
  function mojibakeAt(text, from, to) {
    for (let i = from; i < to; i++) {
      const need = contNeeded(text.charCodeAt(i));
      if (!need) continue;
      let ok = true;
      for (let k = 1; k <= need && ok; k++) ok = i + k < to && isCont(text.charCodeAt(i + k));
      if (ok) return i;
    }
    return -1;
  }

  // Line-level hygiene: EOL style, lone CR, trailing tab, zero-width, NFD marks, double-encoded UTF-8, raw (unescaped) Unicode.
  function scanText(text, add) {
    let crlf = 0, lf = 0, firstCrlf = -1, firstLf = -1;
    for (let start = 0; start < text.length;) {
      let end = text.indexOf("\n", start);
      const hasNl = end >= 0;
      if (!hasNl) end = text.length;
      let stop = end;
      if (hasNl && text[end - 1] === "\r") { crlf++; stop = end - 1; if (firstCrlf < 0) firstCrlf = stop; }
      else if (hasNl) { lf++; if (firstLf < 0) firstLf = end; }
      if (text[stop - 1] === "\t") add("warn", stop - 1, "fin.trailing-tab", "Tab ở cuối dòng (ký tự ngoài bộ SWIFT)");
      const moj = mojibakeAt(text, start, stop);
      if (moj >= 0) add("warn", moj, "fin.mojibake", "Chữ bị mã hoá UTF-8 hai lần (mojibake) — nội dung hiển thị sai");
      let nfd = false, raw = false;
      for (let i = start; i < stop; i++) {
        const cp = text.charCodeAt(i);
        if (cp < 0x80) { if (cp === 13) add("warn", i, "fin.lone-cr", "Ký tự CR đứng riêng giữa dòng"); continue; }
        if (ZERO_WIDTH.has(cp)) { add("warn", i, "fin.zero-width", "Ký tự vô hình U+{cp} (zero-width/BOM)", { cp: cp.toString(16).toUpperCase().padStart(4, "0") }); continue; }
        if (cp >= 0x300 && cp <= 0x36F) { if (!nfd) add("warn", i, "fin.nfd", "Dấu tiếng Việt dạng tổ hợp (NFD) — đã chuẩn hoá NFC để giải mã"); nfd = true; continue; }
        if (!raw && moj < 0) { add("warn", i, "fin.raw-unicode", "Chữ Unicode chưa mã hoá telex ?…? (VSD chỉ nhận ASCII)"); raw = true; }
      }
      start = hasNl ? end + 1 : text.length;
    }
    if (crlf && lf) {
      const at = crlf >= lf ? firstLf : firstCrlf;
      add("warn", at, "fin.mixed-eol", "Lẫn lộn xuống dòng CRLF và LF ({crlf} CRLF, {lf} LF)", { crlf, lf }, true);
    }
    return crlf && lf ? "mixed" : crlf ? "CRLF" : lf ? "LF" : "none";
  }

  // "{1:…}" plain block, "{5:{TAG:v}{TAG:v}}" sub-field block, or block-4 text ending at "\n-}".
  // Next occurrence of needle at or after "from"; callers only move forward, so the cached hit keeps the whole split linear.
  function finder(text, needle) {
    let hit = -2;
    return from => {
      if (hit === -1 || (hit >= from && hit !== -2)) return hit;
      hit = text.indexOf(needle, from);
      return hit;
    };
  }

  // "{" / "}" are outside the SWIFT X set; inside block 4 a gateway may cut the message there.
  function braces(text, from, to, add) {
    for (let p = from; p < to; p++) {
      const c = text[p];
      if (c === "{" || c === "}") add("error", p, "fin.b4-brace", "Dấu {c} trong block 4 — ngoài bộ ký tự SWIFT, có thể làm cắt điện", { c });
    }
  }

  function readBlock(text, i, add, find) {
    const colon = i + 1 + text.slice(i + 1, i + 5).indexOf(":");
    const id = colon > i + 1 ? text.slice(i + 1, colon) : "";
    if (!/^[0-9A-Za-z]+$/.test(id)) {
      add("error", i, "fin.block-id", "Không đọc được mã block sau dấu {");
      return null;
    }
    const body = colon + 1;
    let k = body;
    while (k < text.length && WS.has(text[k])) k++;
    if (id === "4" && text[k] !== "{") {
      const term = find.term(body), nextB1 = find.b1(body);
      if (term >= 0 && (nextB1 < 0 || term < nextB1)) {
        if (text[body] !== "\n" && text.slice(body, body + 2) !== "\r\n") add("warn", body, "fin.b4-no-newline", "Block 4 phải xuống dòng ngay sau {4:");
        braces(text, body, term, add);
        return { id, start: i, body, bodyEnd: term, end: term + 3, text: true };
      }
      add("error", i, "fin.b4-unterminated", "Block 4 không kết thúc bằng dòng \"-}\"");
      const stop = nextB1 >= 0 ? nextB1 : text.length;
      return { id, start: i, body, bodyEnd: stop, end: stop, text: true };
    }
    if (text[k] !== "{") {
      let stop = body;
      while (stop < text.length && text[stop] !== "}" && text[stop] !== "{") stop++;
      if (text[stop] === "}") return { id, start: i, body, bodyEnd: stop, end: stop + 1, subs: null };
      add("error", i, "fin.block-unclosed", "Block {id} thiếu dấu } đóng", { id });
      return { id, start: i, body, bodyEnd: stop, end: stop, subs: null };
    }
    const subs = [];
    let gapped = false;
    const gap = p => { if (!gapped) add("warn", p, "fin.subfield-gap", "Khoảng trắng/xuống dòng giữa các sub-field của block {id}", { id }); gapped = true; };
    if (k > body) gap(body);
    for (let j = k; j < text.length;) {
      if (WS.has(text[j])) { gap(j); j++; continue; }
      if (text[j] === "}") return { id, start: i, body, bodyEnd: j, end: j + 1, subs };
      if (text[j] === "{" && text[j + 1] === "{") { add("warn", j, "fin.double-brace", "Thừa dấu { trong block {id} (lỗi trailer của gateway)", { id }); j++; continue; }
      const close = text.indexOf("}", j), sc = close < 0 ? -1 : text.slice(j, close).indexOf(":") + j;
      if (text[j] !== "{" || sc < j) {
        add("error", j, "fin.subfield", "Sub-field sai dạng {TAG:giá trị} trong block {id}", { id });
        const stop = close >= 0 ? close + 1 : text.length;
        return { id, start: i, body, bodyEnd: stop, end: Math.min(text.length, stop + 1), subs };
      }
      const inner = text.slice(j + 1, close).indexOf("{");
      if (inner >= 0) add("error", j + 1 + inner, "fin.subfield-unclosed", "Sub-field {tag} thiếu dấu } đóng trước dấu { này", { tag: text.slice(j + 1, sc) });
      subs.push({ tag: text.slice(j + 1, sc), start: j, valueStart: sc + 1, valueEnd: close });
      j = close + 1;
    }
    add("error", i, "fin.block-unclosed", "Block {id} thiếu dấu } đóng", { id });
    return { id, start: i, body, bodyEnd: text.length, end: text.length, subs };
  }

  // Returns { messages: [{start, end, blocks}], issues (offset-based), eol }; block 1 opens a message, so an ACK/NAK is followed by its echo.
  function split(text) {
    const issues = [];
    const add = (level, offset, ruleId, msg, params, file, own) => issues.push({ level, offset, ruleId, msg, params: params || {}, file: !!file, own });
    const find = { term: finder(text, "\n-}"), b1: finder(text, "{1:") };
    const eol = scanText(text, add);
    const messages = [];
    let cur = null;
    for (let i = 0; i < text.length;) {
      const c = text[i];
      if (WS.has(c) || ZERO_WIDTH.has(text.charCodeAt(i))) { i++; continue; }
      if (c !== "{") {
        let j = i;
        while (j < text.length && text[j] !== "{" && text[j] !== "\n") j++;
        const close = text.slice(i, j).indexOf("}");
        // A stray "}" belongs to the message before it, so its row turns red instead of a footer-only note.
        if (close >= 0) add("error", i + close, "fin.brace-extra", "Thừa dấu } — không khớp dấu { nào", {}, false, messages.length - 1);
        else add("warn", i, "fin.stray-text", "Ký tự lạ ngoài block ({n} ký tự) — đã bỏ qua", { n: j - i });
        i = j;
        continue;
      }
      const b = readBlock(text, i, add, find);
      if (!b) { i++; continue; }
      if (cur && b.id !== "1" && i > cur.end && !text.slice(cur.end, i).trim()) add("warn", cur.end, "fin.block-gap", "Khoảng trắng/xuống dòng giữa các block của cùng điện");
      if (b.id === "1" || !cur) {
        if (b.id !== "1") add("error", i, "fin.block-before-b1", "Block {id} đứng trước block 1", { id: b.id });
        cur = { start: i, end: b.end, blocks: [] };
        messages.push(cur);
      } else if (cur.blocks.some(x => x.id === b.id)) {
        add("error", i, "fin.block-duplicate", "Block {id} lặp lại trong cùng điện — bỏ bản sau", { id: b.id });
        cur.end = Math.max(cur.end, b.end);
        i = Math.max(b.end, i + 1);
        continue;
      } else if (cur.blocks.some(x => x.id > b.id)) {
        add("warn", i, "fin.block-order", "Block {id} sai thứ tự", { id: b.id });
      }
      cur.blocks.push(b);
      cur.end = b.end;
      i = Math.max(b.end, i + 1);
    }
    return { messages, issues, eol };
  }

  return { split, lineIndex };
})();

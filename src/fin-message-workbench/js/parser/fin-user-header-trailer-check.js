// Block 3 (user header) and block 5 (trailer) sub-fields against the FIN tag list and value formats.
const FinHeaderTrailer = (() => {
  const X = "[A-Za-z0-9/\\-?:().,'+ ]";
  const x = n => new RegExp(`^${X}{1,${n}}$`);
  const MIR = "\\d{6}[A-Z0-9]{12}\\d{10}";
  const slashCode = (c, n) => new RegExp(`^/${c}{3}/${X}{0,${n}}$`);
  // Array order = the order the standard requires inside block 3.
  const B3 = new Map([
    ["103", [/^[A-Z]{3}$/, "3!a"]],
    ["113", [new RegExp(`^${X}{4}$`), "4!x"]],
    ["108", [x(16), "16x"]],
    ["119", [/^[A-Z0-9]{1,8}$/, "8c"]],
    ["423", [/^\d{12}(\d{2})?$/, "YYMMDDHHMMSS[ss]"]],
    ["106", [new RegExp(`^${MIR}$`), "28!c MIR"]],
    ["424", [x(16), "16x"]],
    ["111", [/^\d{3}$/, "3!n"]],
    ["121", [/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, "xxxxxxxx-xxxx-4xxx-[89ab]xxx-xxxxxxxxxxxx"]],
    ["115", [x(32), "32x"]],
    ["165", [slashCode("[A-Z0-9]", 34), "/3!c/[34x]"]],
    ["433", [slashCode("[A-Z]", 20), "/3!a/[20x]"]],
    ["434", [slashCode("[A-Z]", 20), "/3!a/[20x]"]],
  ]);
  const ORDER = [...B3.keys()];
  const hex = n => new RegExp(`^[0-9A-F]{${n}}$`), timeMir = new RegExp(`^(\\d{4}${MIR})?$`);
  // Empty format text = the trailer must carry no value.
  const B5 = new Map([
    ["MAC", [hex(8), "8!h"]], ["PAC", [hex(8), "8!h"]], ["CHK", [hex(12), "12!h"]], ["TNG", [/^$/, ""]], ["DLM", [/^$/, ""]],
    ["PDE", [timeMir, "[HHMM + MIR 28]"]], ["PDM", [timeMir, "[HHMM + MOR 28]"]], ["SYS", [timeMir, "[HHMM + MIR 28]"]],
    ["MRF", [new RegExp(`^\\d{10}${MIR}$`), "YYMMDDHHMM + MIR 28"]],
  ]);
  const shown = v => (v.length > 40 ? v.slice(0, 40) + "…" : v).replace(/\r?\n/g, "↵");

  // Block 3 breaks the FIN format (error); VSD does not check block 5 values, so those stay warnings.
  function check(id, subs, pos, add) {
    if (!subs.length) { add("warn", pos, "fin.block-empty", "Block {id} rỗng — bỏ hẳn block hoặc thêm sub-field", { id }); return; }
    const b3 = id === "3", table = b3 ? B3 : B5, level = b3 ? "error" : "warn", seen = new Set();
    let last = -1, prev = "";
    for (const s of subs) {
      const tag = s.tag, valueAt = { line: s.pos.line, col: s.pos.col + tag.length + 2 };
      if (seen.has(tag)) add("error", s.pos, `fin.b${id}-dup`, "Tag {tag} lặp lại trong block {id}", { tag, id });
      seen.add(tag);
      const spec = table.get(tag);
      if (!spec) { add(level, s.pos, `fin.b${id}-tag`, "Tag {tag} không có trong chuẩn block {id}", { tag, id }); continue; }
      const [re, fmt] = spec;
      if (!re.test(s.value)) {
        if (fmt) add(level, valueAt, `fin.b${id}-value`, "Tag {tag} block {id} sai định dạng \"{v}\" — chuẩn {fmt}", { tag, id, v: shown(s.value), fmt });
        else add(level, valueAt, `fin.b${id}-value`, "Tag {tag} block {id} phải để trống", { tag, id });
      }
      if (!b3) continue;
      const k = ORDER.indexOf(tag);
      if (k < last) add("warn", s.pos, "fin.b3-order", "Tag {tag} đứng sau {prev} — block 3 phải theo thứ tự 103·113·108·119·423·106·424·111·121·115·165·433·434", { tag, prev });
      else { last = k; prev = tag; }
    }
    if (!b3 && !seen.has("CHK")) add("warn", pos, "fin.b5-no-chk", "Block 5 thiếu {CHK:} (checksum chuẩn SWIFT)");
  }

  return { check };
})();

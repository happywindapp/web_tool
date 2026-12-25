// English strings for the phase 14 self-review fixes (extras): profile export, SQL / log merge caps, fake data clamps, split parts gap, patch without hunks, on-device AI.
I18n.add({
  "Không đọc được IndexedDB ({msg}) — chưa xuất profile.": "Could not read IndexedDB ({msg}) — the profile was not exported.",
  "⬇ CSV / JSON / XLSX và Mở thành tab chỉ lấy {kept} / {total} dòng đầu (trần 100.000 dòng / 100 MB).": "⬇ CSV / JSON / XLSX and Open as tab only take the first {kept} / {total} rows (cap 100,000 rows / 100 MB).",
  "Tab gộp chỉ giữ {n} dòng đầu (trần) — lọc bớt rồi mở lại để lấy phần sau.": "The merged tab keeps only the first {n} lines (cap) — filter, then open again for the rest.",
  "minItems / minLength ở {path} vượt trần ({items} phần tử / {str} ký tự) — đã hạ xuống, dữ liệu không đạt schema.": "minItems / minLength at {path} is over the cap ({items} items / {str} characters) — lowered, so the data does not meet the schema.",
  "Thiếu phần {n} — chỉ gộp {from}…{to}; còn {rest} không gộp. Kiểm lại trước khi gộp.": "Part {n} is missing — only {from}…{to} are joined; {rest} left out. Check before joining.",
  "Không ghi được bước hoàn tác: {msg}": "Could not record the undo step: {msg}",
  "File này trong patch không có hunk (@@) nào để áp vào “{name}”.": "This file in the patch has no hunk (@@) to apply to “{name}”.",
  "{api} không trả lời được ({msg}).": "{api} did not answer ({msg}).",
});

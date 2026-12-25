// Phase 29 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/extras/phase-29-demos.js).
(() => {
  const LIST = {
    "docx-export": "Xuất Word: Markdown đủ thành phần, 1 sơ đồ cố ý hỏng",
    "xlsx-export": "Xuất Excel: bảng có 007, số dài, công thức giả",
  };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();

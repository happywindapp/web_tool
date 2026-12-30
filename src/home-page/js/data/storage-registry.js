// Who owns which localStorage key: the longest matching prefix wins. A new tool must be listed here (tests/hub-backup.test.js scans the sources).
// skip: caches that are downloaded again anyway. own: personal data, said so next to the size. idb: handled through One Editor's own profile file.
const STORAGE_GROUPS = [
  { id: "vn-stock-price-board", prefixes: ["web_tool.vn-stock-price-board."], skip: /\.(?:universe|market\..*)$/, own: true },
  { id: "crypto-market-board", prefixes: ["web_tool.crypto-market-board."], own: true },
  { id: "vietnamese-lunar-calendar", prefixes: ["web_tool.vietnamese-lunar-calendar."], own: true },
  { id: "one-editor", prefixes: ["web_tool.one-editor."], own: true, idb: true },
  { id: "securities-exam-calculator", prefixes: ["web_tool.data-workbench.securities-exam-calculator."] },
  { id: "vn-securities-calculator", prefixes: ["vn-securities-calculator."] },
  { id: "fix-message-parser", prefixes: ["web_tool.fix-message-parser."], own: true },
  { id: "fin-message-workbench", prefixes: ["web_tool.fin-message-workbench."], own: true },
  { id: "data-workbench", prefixes: ["web_tool.data-workbench."], own: true },
  { id: "diagram-editor", prefixes: ["mermaid-editor:", "diagram-editor:"] },
  { id: "study", name: "Ôn thi chứng chỉ", prefixes: ["study."] },
  { id: "home", name: "Trang chủ, giao diện chung", prefixes: ["web_tool.home", "web_tool.theme", "web_tool.lang", "web-tool.ui-size", "web-tool.data-masking"] },
  { id: "other", name: "Khác", prefixes: ["web_tool."] },
];

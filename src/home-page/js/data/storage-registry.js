// Who owns which localStorage key: the longest matching prefix wins. A new tool must be listed here (tests/hub-backup.test.js scans the sources).
// skip: caches that are downloaded again anyway. prefs: UI-only settings kept in backups but ignored by backup reminders. own: personal data, said so next to the size. idb: handled through One Editor's own profile file.
const STORAGE_GROUPS = [
  { id: "vn-stock-price-board", prefixes: ["web_tool.vn-stock-price-board."], skip: /\.(?:universe|market\..*)$/, prefs: /\.(?:tab|dtab|opts|flowDays|flowFloor|flowMode|heatEx|heatN|ptMin|posNetFee|allocMode|corrPeriod|alertSound)$/, own: true },
  { id: "crypto-market-board", prefixes: ["web_tool.crypto-market-board."], prefs: /\.(?:tab|dtab|sel|opts|onchain\.chart|trend|net|corr\.(?:u|d|sort)|deriv\.period|alertSound)$/, own: true },
  { id: "vietnamese-lunar-calendar", prefixes: ["web_tool.vietnamese-lunar-calendar."], prefs: /\.(?:tab|cc|moon|trading|readsTab|wx|wxPlace)$/, own: true },
  { id: "one-editor", prefixes: ["web_tool.one-editor."], own: true, idb: true },
  { id: "securities-exam-calculator", prefixes: ["web_tool.data-workbench.securities-exam-calculator."] },
  { id: "vn-securities-calculator", prefixes: ["vn-securities-calculator."] },
  { id: "fix-message-parser", prefixes: ["web_tool.fix-message-parser."], prefs: /\.(?:cols3|wrap|tab|view|lifecycleRulesOff)$/, own: true },
  { id: "fin-message-workbench", prefixes: ["web_tool.fin-message-workbench."], prefs: /\.(?:tab|watchSec)$/, own: true },
  { id: "data-workbench", prefixes: ["web_tool.data-workbench."], prefs: /\.(?:tab|theme|opts)$/, own: true },
  { id: "diagram-editor", prefixes: ["mermaid-editor:", "diagram-editor:"] },
  { id: "study", name: "Ôn thi chứng chỉ", prefixes: ["study."], prefs: /^study\.(?:hub\.(?:theme|sort|density|chartRange|preferNew|lastBackup|backupSnooze)|game\.theme|[^.]+\.flowchart\.theme)$/ },
  { id: "home", name: "Trang chủ, giao diện chung", prefixes: ["web_tool.home", "web_tool.theme", "web_tool.lang", "web-tool.ui-size", "web-tool.data-masking"] },
  { id: "other", name: "Khác", prefixes: ["web_tool."] },
];

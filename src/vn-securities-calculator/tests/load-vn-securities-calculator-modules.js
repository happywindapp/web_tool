// Loads all non-DOM modules of vn-securities-calculator (exact template include order) into a Node vm context for unit tests.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const readFile = f => fs.readFileSync(path.join(root, f), "utf8");
// Older suites pass fixed module lists to map(read). Template-driven suites load every include directly.
const dependencies = {
  "js/i18n/en-enhancements-strings.js": ["js/i18n/en-shared-foundation-strings.js", "js/i18n/en-batch-actual-strings.js"],
  "js/app/pasted-table-cells-and-numbers.js": ["js/app/pasted-table-headers-and-dates.js"],
  "js/equity/equity-fees-and-wac.js": ["js/equity/parse-equity-trades.js", "js/equity/equity-wac-and-pnl.js"],
  "js/fund/fund-nav-redemption-and-inav.js": ["js/fund/parse-fund-tables.js"],
  "js/ui/bond-calc-specs-pricing.js": ["js/ui/bond-pricing-fields.js"],
  "js/derivatives/futures-cf-and-beta-hedge.js": ["js/app/line-chart-svg.js"],
  "js/app/trading-calendar-and-export-tools.js": ["js/app/result-table-and-file-export.js", "js/app/batch-actual-compare.js", "js/app/batch-difference-causes.js", "js/app/batch-results.js", "js/app/batch-order-check.js"],
};
const read = (f, index, files) => {
  const extra = files ? (dependencies[f] || []).filter(dep => !files.includes(dep)) : [];
  return [...extra, f].map(readFile).join("\n;\n");
};

function loadModules(opts = {}) {
  const store = new Map();
  if (opts.lang) store.set("web_tool.lang", opts.lang);
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  };
  const body = { querySelectorAll: () => [], matches: () => true, childNodes: [], hasAttribute: () => false };
  const document = {
    documentElement: {},
    title: "",
    body,
    readyState: opts.readyState || "complete",
    getElementById: () => null,
    querySelectorAll: () => [],
  };
  const ctx = vm.createContext({
    localStorage,
    console,
    setTimeout,
    clearTimeout,
    structuredClone,
    TextEncoder,
    TextDecoder,
    CompressionStream,
    DecompressionStream,
    Response,
    Blob,
    btoa,
    atob,
    URLSearchParams,
    document,
    $: () => null,
    PhoneLayout: { show: () => {}, showLast: () => {} },
    history: { replaceState: () => {} },
    location: {
      href: "https://example.test/tools/vn-securities-calculator.html",
      pathname: "/tools/vn-securities-calculator.html",
      search: opts.search || "",
      hash: opts.hash || "",
      protocol: "https:",
    },
  });
  const files = [
    "../data-workbench/js/core/i18n-ui-language-vi-en.js",
    "js/app/en-dict-capture.js",
    "../data-workbench/js/i18n/en-shared-theme-sessions-filters.js",
    "js/i18n/en-vn-securities-calculator-shell-strings.js",
    "js/i18n/en-bond-engine-strings.js",
    "js/i18n/en-enhancements-strings.js",
    "js/i18n/en-goal-seek-strings.js",
    "js/i18n/en-sensitivity-strings.js",
    "js/i18n/en-batch-run-strings.js",
    "js/i18n/en-cw-adjustment-strings.js",
    "js/i18n/en-holding-term-strings.js",
    "js/i18n/en-portfolio-pnl-strings.js",
    "js/i18n/en-export-and-tbill-strings.js",
    "../data-workbench/js/core/share-link-codec.js",
    "../data-workbench/js/core/text-utils.js",
    "../securities-exam-calculator/js/core/number-input-parse-and-format.js",
    "../securities-exam-calculator/js/core/calculator-registry-and-steps.js",
    "../securities-exam-calculator/js/model/time-value-and-rate-solver.js",
    "../securities-exam-calculator/js/model/exchange-price-rules-tick-and-limits.js",
    "../vietnamese-lunar-calendar/js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
    "../vietnamese-lunar-calendar/js/calendar/vietnam-solar-lunar-holidays.js",
    "../vietnamese-lunar-calendar/js/calendar/trading-days-vn.js",
    "js/app/pasted-table-cells-and-numbers.js",
    "js/app/ics-calendar-export.js",
    "js/app/excel-and-test-case-export.js",
    "js/derivatives/covered-warrant-corporate-action.js",
    "js/bond/day-count-conventions.js",
    "js/bond/coupon-schedule.js",
    "js/bond/accrued-interest-and-price-yield.js",
    "js/bond/duration-convexity-and-floating.js",
    "js/bond/bond-price-by-holding-term.js",
    "js/app/broker-profile-storage-and-dialog.js",
    "js/app/scenario-compare-and-saved-presets.js",
    "js/app/trading-calendar-and-export-tools.js",
    "js/app/calculator-form-and-solution-view.js",
    "js/app/calculation-runner.js",
    "js/app/goal-seek-solver.js",
    "js/app/line-chart-svg.js",
    "js/app/sensitivity-grid.js",
    "js/app/batch-run-current-calculator.js",
    "js/app/result-pane-modes.js",
    "js/ui/goal-seek-view.js",
    "js/ui/sensitivity-view.js",
    "js/ui/batch-run-view.js",
    "js/app/share-link-and-url-intake.js",
    "js/app/securities-calculator-app-and-tab-registry.js",
    "js/app/placeholder-tabs.js",
  ];
  if (opts.tabs) for (const tab of ["bond", "equity", "deriv", "fund"]) {
    for (const [, file] of readFile("partials/tab-" + tab + "-includes.html").matchAll(/@include (js\/\S+\.js)/g)) files.push(file);
  }
  const tabExports = opts.tabs ? ", BondBook, BondBookUi, BondForm, BondPricingFields, EquityFeesWac, PortfolioPnl" : "";
  vm.runInContext(
    files.map(read).join("\n;\n") +
      "\n;globalThis.__M = { I18n, SecEnDict, T, ShareCodec, TextUtil, Num, PasteTable, Calc, R, RP, RT, Fin, PriceRule, LunarCal, Holidays, TradingDays, DayCount, CouponSchedule, BondPricing, BondRisk, BondHoldingTerm, SecProfile, SecTools, SecTable, SecIcs, SecExport, BatchActual, BatchCauses, BatchResults, SecBatch, SecUtil, SecView, CalcRunner, GoalSeek, ResultModes, GoalSeekView, LineChartSvg, Sensitivity, SensView, BatchRun, BatchRunView, CwAdjust, SecLink, SecApp" + tabExports + " };",
    ctx
  );
  return { ...ctx.__M, store, localStorage };
}

module.exports = { loadModules, root, read };

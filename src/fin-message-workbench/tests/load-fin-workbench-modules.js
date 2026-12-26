// Loads parser + catalog + model scripts into one vm context in build order and returns their globals (shared by the model tests).
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const JS = path.join(__dirname, "..", "js");
const CATALOG = fs.readdirSync(path.join(JS, "catalog")).filter(f => f.endsWith("-catalog-data.js")).sort();
const CALENDAR = [
  "lunar-solar-conversion-ho-ngoc-duc.js",
  "vietnam-solar-lunar-holidays.js",
  "trading-days-vn.js",
].map(f => "../../vietnamese-lunar-calendar/js/calendar/" + f);
const ORDER = [
  ...["vietnamese-telex-codec.js", "zip-fin-reader.js", "ccp-margin-csv-parser.js", "fin-file-splitter.js", "fin-field-tokenizer.js", "fin-sequence-tree.js", "fin-user-header-trailer-check.js", "fin-block-parser.js"].map(f => "parser/" + f),
  ...["swift-field-formats-data.js", "profile-registry.js", "profile-dialects-data.js", ...CATALOG].map(f => "catalog/" + f),
  ...CALENDAR,
  ...["message-type-identifier.js", "swift-value-format-check.js", "spec-deviation-detectors.js", "cross-field-business-rules.js", "fin-message-validator.js",
    "message-explainer.js", "message-explain-document.js", "message-chain-linker.js", "message-flow-reconciliation.js", "sensitive-data-mask.js", "fin-message-composer.js", "compose-qa-tools.js",
    "fin-quick-fix-edits.js", "message-field-query.js", "message-field-diff.js", "message-set-diff.js", "reply-field-mapping.js", "cross-message-value-check.js", "flow-to-mermaid.js",
    "log-message-extractor.js", "batch-message-checks.js", "message-totals.js", "ccp-margin-reconciliation.js"].map(f => "model/" + f),
];
const NAMES = ["VnTelex", "FinZip", "FinCcpCsv", "FinSplit", "FinBlocks", "FinFormats", "FinCatalog", "FinIdentify", "FinFormatCheck", "FinDevRules", "FinCrossRules", "FinValidate", "FinExplain", "FinExplainDoc", "FinChain", "FinFlow", "FinMask", "FinCompose", "FinComposeQa", "FinQuickFix", "FinQuery", "FinDiff", "FinSetDiff", "FinReply", "FinValueCheck", "FinFlowMermaid", "FinLogExtract", "FinBatchCheck", "FinTotals", "FinCcpMargin"];

const ctx = vm.createContext({ TextDecoder });
vm.runInContext(ORDER.map(f => fs.readFileSync(path.join(JS, f), "utf8")).join("\n;\n") + `\n;globalThis.M = { ${NAMES.join(", ")} };`, ctx);

module.exports = { ...ctx.M, ORDER };

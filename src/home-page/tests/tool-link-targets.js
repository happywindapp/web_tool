// What each tool really accepts in ?demo= / ?tab= / ?calc=, read from the tool's own source.
const { readTool } = require("../../../scripts/load-tool-modules-for-node.js");

const DEMOS = {
  "data-workbench": "Object.values(DEMOS).flatMap(g => Object.keys(g))",
  "fix-message-parser": "DEMOS.keys",
  "fin-message-workbench": "['bond', 'carbon', 'ccp'].flatMap(t => FinDemos.forTab(t))",
  "diagram-editor": "Object.values(ENGINES).flatMap(e => Object.keys(e.samples || {}))",
  "vn-stock-price-board": "Object.keys(DEMOS)",
  "crypto-market-board": "Object.keys(DEMOS)",
  "vietnamese-lunar-calendar": "[...DEMOS.keys, ...HORO_DEMOS.keys, ...SIM_DEMOS.keys]",
  "securities-exam-calculator": "Demos.keys()",
  "vn-securities-calculator": "SecApp.tabs().flatMap(t => t.demos.map(d => d.key))",
  "one-editor": "Object.keys(DEMOS)",
};
const cache = new Map();
function ask(tool, code) {
  const key = tool + "|" + code;
  if (!cache.has(key)) cache.set(key, JSON.parse(readTool(tool, { x: `JSON.stringify(${code})` }).x || "[]"));
  return cache.get(key);
}
const demoKeys = tool => ask(tool, DEMOS[tool]);

module.exports = { ask, demoKeys };

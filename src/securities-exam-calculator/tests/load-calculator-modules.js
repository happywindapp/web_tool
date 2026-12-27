// Loads the non-DOM modules (same order as the template) into a vm context for tests.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const listJs = dir => fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith(".js")).sort().map(f => `${dir}/${f}`);

function loadCalculatorModules() {
  const body = { querySelectorAll: () => [], matches: () => true, childNodes: [], hasAttribute: () => false };
  const document = { documentElement: {}, title: "", body, querySelectorAll: () => [] };
  const ctx = vm.createContext({ localStorage: { getItem: () => "vi", setItem() {} }, console, document, Buffer, TextEncoder, btoa });
  const files = [
    "../data-workbench/js/core/i18n-ui-language-vi-en.js",
    ...listJs("js/i18n"),
    ...listJs("js/core"), ...listJs("js/model"),
    "js/calcs/shared-field-presets.js", ...listJs("js/calcs").filter(f => !f.endsWith("shared-field-presets.js")),
  ];
  vm.runInContext(files.map(read).join("\n;\n") + "\n;globalThis.M = { Calc, Num, I18n, Fin, Bond, Book, BookKrx, PriceRule, QuestionLink };", ctx);
  return ctx.M;
}

module.exports = { loadCalculatorModules, root, read, listJs };

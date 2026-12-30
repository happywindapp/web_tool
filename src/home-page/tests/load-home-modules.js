// Shared by the home page tests: runs the page's own modules in a VM without a DOM.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
const template = read("home-page.template.html");
const included = [...template.matchAll(/^\/\/ @include (\S+\.js)/gm)].map(m => m[1]);

// names: consts to hand back, e.g. load(["js/data/tool-cards.js"], ["TOOL_CARDS"]).
function load(files, names, globals = {}) {
  const ctx = vm.createContext({ localStorage: { getItem: () => null, setItem() {} }, console, TextEncoder, TextDecoder, URL, URLSearchParams, btoa, atob, ...globals });
  vm.runInContext(files.map(read).join("\n;\n") + `\n;globalThis.__out = { ${names.join(", ")} };`, ctx);
  return ctx.__out;
}
// Objects made inside the VM have other prototypes; compare them as plain data.
const plain = v => JSON.parse(JSON.stringify(v));

module.exports = { ROOT, read, template, included, load, plain };

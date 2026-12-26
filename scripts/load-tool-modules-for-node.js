// Runs the scripts a tool template includes against a page where every unknown name is a harmless stub, so Node can read the tool's own lists (samples, tabs, calculations).
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const stub = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === Symbol.iterator ? function* () {} : k === "length" ? 0 : stub),
  apply: () => stub, construct: () => stub, set: () => true, has: () => true,
});
// The list a caller wants is often declared in a file that never runs to its end outside a browser, hence one try per file.
const JS = new Set("Array ArrayBuffer BigInt Boolean DataView Date Error Function Infinity Int32Array Intl JSON Map Math NaN Number Object Promise Proxy RangeError Reflect RegExp Set String Symbol SyntaxError TextDecoder TextEncoder TypeError URL URLSearchParams Uint8Array Uint16Array Uint32Array WeakMap WeakSet atob btoa decodeURIComponent encodeURIComponent isFinite isNaN parseFloat parseInt structuredClone undefined".split(" "));

// Same include lines as scripts/build-single-file-tool.ps1; a .html partial may include more scripts.
function toolFiles(tool, file = tool + ".template.html") {
  const dir = path.join(ROOT, "src", tool), text = fs.readFileSync(path.join(dir, file), "utf8");
  return [...text.matchAll(/^[ \t]*(?:<!--|\/\/)[ \t]*@include[ \t]+(\S+\.(?:js|html))/gm)].flatMap(m => (m[1].endsWith(".html") ? toolFiles(tool, m[1]) : [path.join(dir, m[1])]));
}

// expressions: { name: "JS expression" } evaluated after the tool's scripts; a name that fails comes back undefined. strict: any failing file or expression throws.
function readTool(tool, expressions, { strict = false, files = toolFiles(tool).filter(f => !/app-boot\.js$/.test(f)) } = {}) {
  const page = { localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, console: { log() {}, warn() {}, error() {} } };
  // Only the language itself is real: the tool's timers and network calls must not run here.
  const ctx = vm.createContext(new Proxy(page, { has: () => true, get: (t, k) => (k in t ? t[k] : JS.has(k) ? globalThis[k] : stub) }));
  for (const f of files) { try { vm.runInContext(fs.readFileSync(f, "utf8"), ctx, { filename: f, timeout: 20000 }); } catch (e) { if (strict) throw e; /* needs a real page */ } }
  const out = {};
  for (const [name, code] of Object.entries(expressions)) { try { out[name] = vm.runInContext(code, ctx); } catch (e) { if (strict) throw e; out[name] = undefined; } }
  return out;
}

module.exports = { ROOT, readTool, toolFiles };

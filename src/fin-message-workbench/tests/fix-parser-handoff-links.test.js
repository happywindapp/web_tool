// Links between the two tools: MT tool → FIX Parser carries only FIX lines; FIX Parser → MT tool guesses the tab the MT tool itself would pick.
// Run: node --test src/fin-message-workbench/tests/fix-parser-handoff-links.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { ORDER } = require("./load-fin-workbench-modules.js");

const JS = path.join(__dirname, "..", "js");
const read = f => fs.readFileSync(path.join(JS, f), "utf8");
const ctx = vm.createContext({ TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Response, Blob, URL, btoa, atob, console,
  location: { href: "file:///C:/web/tools/fin-message-workbench.html?tab=bond" }, T: k => k, Dom: { esc: s => s } });
const files = [...ORDER, "samples/bond-samples.js", "samples/carbon-samples.js", "samples/ccp-samples.js", "samples/demo-sample-registry.js",
  "../../data-workbench/js/core/share-link-codec.js", "ui/fix-parser-handoff-link.js", "../../fix-message-parser/js/ui/fin-message-handoff-banner.js"];
vm.runInContext(files.map(read).join("\n;\n") + "\n;globalThis.M = { ShareCodec, FixHandoff, FinHandoff, FinDemos, FinBlocks, FinIdentify };", ctx);
const { ShareCodec, FixHandoff, FinHandoff, FinDemos, FinBlocks, FinIdentify } = ctx.M;
const payload = async href => ShareCodec.decode(decodeURIComponent(new URL(href).hash.slice(1)));

test("FIX Parser → MT tool: tab guess = the MT tool's own profile of the first message, payload opens in read mode", async () => {
  for (const key of FinDemos.keys) {
    const text = FinDemos.text(key), msgs = FinBlocks.parse(text).messages;
    const first = msgs.find(m => FinIdentify.profileByBic(m));
    const p = await payload(await FinHandoff.href(text));
    assert.equal(p.tab, FinIdentify.profileByBic(first), key);
    assert.equal(p.mode, "read", key);
    assert.equal(p.text, text, key);
    assert.equal(FinBlocks.parse(p.text).messages.length, msgs.length, key);
  }
});

test("MT tool → FIX Parser: payload {text} holds only the FIX lines", async () => {
  const fix = "8=FIX.4.4\x019=5\x0135=0\x0110=000\x01\n";
  const raw = FinDemos.text("bond-chain") + "\n" + fix + "8=FIX.4.4\x0135=1\x0110=000\x01";
  assert.ok(FixHandoff.has(raw));
  const p = await payload(await FixHandoff.href(raw));
  assert.deepEqual(Object.keys(p), ["text"]);
  assert.equal(p.text, fix + "8=FIX.4.4\x0135=1\x0110=000\x01");
  assert.ok(new URL(await FixHandoff.href(raw)).pathname.endsWith("/fix-message-parser.html"));
});

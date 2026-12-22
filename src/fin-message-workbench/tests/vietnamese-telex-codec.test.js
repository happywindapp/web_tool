// Telex codec round trip. Run: node --test src/fin-message-workbench/tests/vietnamese-telex-codec.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "parser", "vietnamese-telex-codec.js"), "utf8") + "\n;globalThis.VnTelex = VnTelex;", ctx);
const { VnTelex } = ctx;
const ch = (...cps) => String.fromCharCode(...cps);
// Objects from the vm realm have another Object.prototype → compare through JSON.
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test("table has the 139 VSD codes", () => {
  assert.equal(VnTelex.size(), 139);
});

test("vowel modifiers and the 5 tones encode to the VSD codes", () => {
  const cases = [["Ă", "?AW?"], ["Ơ", "?OW?"], ["Ư", "?UW?"], ["Â", "?AA?"], ["Ê", "?EE?"], ["Ô", "?OO?"], ["Đ", "?DD?"], ["đ", "?dd?"],
    ["À", "?AF?"], ["Á", "?AS?"], ["Ả", "?AR?"], ["Ã", "?AX?"], ["Ạ", "?AJ?"], ["ầ", "?aaf?"], ["Ữ", "?UWX?"], ["ợ", "?owj?"], ["Ỳ", "?YF?"], ["ỵ", "?yj?"]];
  for (const [c, code] of cases) {
    assert.equal(VnTelex.encode(c).text, code, c);
    assert.equal(VnTelex.decode(code), c, code);
  }
});

test("reserved symbols and email", () => {
  assert.equal(VnTelex.encode("A&B #1 100% \"x\" a/b").text, "A?_38?B ?_35?1 100?_37? ?_92?x?_92? a?_?b");
  assert.equal(VnTelex.decode("?_38??_35??_37??_92??_?"), "&#%\"/");
  assert.equal(VnTelex.encode("demo.user@example.com").text, "demo.user(at)example.com");
  assert.equal(VnTelex.decode("demo.user(at)example.com"), "demo.user@example.com");
});

test("round trip of a full Vietnamese sentence, upper and lower case", () => {
  const s = "Công ty Cổ phần Đầu tư Ứng dụng Ngữ Việt — SỐ 2 ĐƯỜNG DEMO, QUẬN 1";
  const plain = s.replace("—", "-");
  const enc = VnTelex.encode(plain);
  same(enc.bad.length, 0);
  assert.equal(VnTelex.decode(enc.text), plain);
  assert.ok(/^[\x20-\x7E\n]*$/.test(enc.text));
});

test("encodedLength counts the escaped form (field length rule)", () => {
  assert.equal(VnTelex.encodedLength("CÔNG"), 7);
  assert.equal(VnTelex.encodedLength("a@b"), 6);
  assert.equal(VnTelex.encodedLength("ABC"), 3);
});

test("NFD input is normalised to NFC before encoding and after decoding", () => {
  const nfd = "Co" + ch(0x302) + "ng";
  assert.equal(VnTelex.encode(nfd).text, "C?oo?ng");
  assert.equal(VnTelex.decode(nfd), "Công");
});

test("characters VSD rejects are reported, kept, never dropped", () => {
  const r = VnTelex.encode("A_B?{x}\\" + ch(0xD83D, 0xDE00));
  assert.equal(r.text, "A_B?{x}\\" + ch(0xD83D, 0xDE00));
  same(r.bad.map(b => b.char), ["_", "?", "{", "}", "\\", ch(0xD83D, 0xDE00)]);
  same(r.bad.map(b => b.index), [1, 3, 4, 6, 7, 8]);
});

test("unknown or lowercase-mixed codes stay as is and are reported by problems()", () => {
  assert.equal(VnTelex.decode("A?Aw?B"), "A?Aw?B");
  same(VnTelex.problems("A?Aw?B"), [1]);
  same(VnTelex.problems("C?OO?NG ?"), [8]);
  same(VnTelex.problems("A?B?OO?"), [1]);
  same(VnTelex.problems("?zz? ?_?"), [0]);
  same(VnTelex.encode("x (at) y").bad, [{ index: 2, char: "(at)" }]);
  assert.equal(VnTelex.decode("A?B?OO?"), "A?BÔ");
});

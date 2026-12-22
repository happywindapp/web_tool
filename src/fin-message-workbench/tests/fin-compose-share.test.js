// Compose share/draft (js/ui/compose-draft-share-and-read-handoff.js): member BIC never in payload, untrusted state cleaned, masking, drafts per tab + type.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { ORDER } = require("./load-fin-workbench-modules.js");

const JS = path.join(__dirname, "..", "js");
const ctx = vm.createContext({});
vm.runInContext(`const store = new Map(), member = { bic: "" };
const FinStore = { get: (k, d) => (store.has(k) ? JSON.parse(store.get(k)) : d), set: (k, v) => (store.set(k, JSON.stringify(v)), true) };
const FinMember = { get: () => member.bic };\n`
  + [...ORDER, "ui/compose-field-model.js", "ui/compose-draft-share-and-read-handoff.js"].map(f => fs.readFileSync(path.join(JS, f), "utf8")).join("\n;\n")
  + "\n;globalThis.M = { FinCatalog, FinCompose, FinComposeForm, FinComposeShare, member, store };", ctx);
const { FinCatalog, FinCompose, FinComposeForm: F, FinComposeShare: S, member, store } = ctx.M;

const MEMBER = "MEMBVNVX";
const plain = v => JSON.parse(JSON.stringify(v));
const nameType = () => {
  for (const t of FinCatalog.types()) {
    const f = F.fields(t).find(x => /^95Q/.test(x.key));
    if (!t.ack && f) return { t, f };
  }
  throw new Error("no type with a 95Q name field");
};

test("payload: the ⚙ member BIC in values and in the echoed original is replaced by the placeholder", () => {
  member.bic = MEMBER + "XXX";
  const t = FinCatalog.type("bond.mt518.newm"), list = F.fields(t), i = list.findIndex(f => /^95P/.test(f.key));
  assert.ok(i >= 0, "95P field");
  const state = { values: { [i]: list[i].def.replace(F.DEMO_BIC, MEMBER) }, off: [], head: {} };
  const p = S.payload(t, state, false);
  assert.equal(JSON.stringify(p).includes(MEMBER), false);
  assert.equal(state.values[i].includes(MEMBER), true, "form state untouched");

  const ack = FinCatalog.type("bond.ack"), echo = FinCompose.compose(t.id, { memberBic: MEMBER });
  const pa = S.payload(ack, { values: {}, off: [], head: {}, nak: true }, false, echo);
  assert.equal(JSON.stringify(pa).includes(MEMBER), false);
  assert.equal(pa.nak, true);
  member.bic = "";
});

test("payload masked: the name is masked, the original state is not changed", () => {
  const { t, f } = nameType(), state = { values: { [f.i]: "DEMO SECRET NAME" }, off: [], head: {} };
  const p = S.payload(t, state, true);
  assert.equal(typeof p.values[f.i], "string");
  assert.notEqual(p.values[f.i], "DEMO SECRET NAME");
  assert.equal(state.values[f.i], "DEMO SECRET NAME");
  const empty = { values: {}, off: [], head: {} };
  assert.notEqual(S.payload(t, empty, true).values, empty.values, "copy, not the same object");
});

test("clean/fromPayload: unknown keys, out-of-range indexes, non-strings and required 'off' are dropped; other tab ⇒ null", () => {
  const t = FinCatalog.type("bond.mt518.newm"), list = F.fields(t);
  const req = list.find(f => f.required).i, opt = list.find(f => !f.required).i;
  const p = { type: t.id, values: { 0: "X", [list.length]: "Y", 1: 5, a: "Z" }, off: [req, opt, opt], head: { session: "0001", bad: "1" }, evil: 1 };
  same(plain(S.fromPayload(p, "bond").state), { values: { 0: "X" }, off: [opt], head: { session: "0001" }, nak: false });
  assert.equal(S.fromPayload(p, "carbon"), null);
  assert.equal(S.fromPayload({ type: "nope" }, "bond"), null);

  const ack = S.fromPayload({ type: "bond.ack", nak: true, echo: "{1:F01}", echoFrom: "evil" }, "bond").state;
  assert.equal(ack.nak, true);
  assert.equal(ack.echoFrom, "paste");
});

test("drafts: saved per tab + type; last type and last non-ACK type remembered", () => {
  store.clear();
  const t = FinCatalog.type("bond.mt518.newm"), state = { values: { 0: "X" }, off: [], head: {}, nak: false };
  assert.equal(S.save("bond", t.id, state), true);
  assert.equal(S.save("bond", "bond.ack", { values: {}, off: [], head: {}, nak: true }), true);
  same(plain(S.load("bond", t.id)), state);
  assert.equal(S.lastType("bond"), "bond.ack");
  assert.equal(S.echoType("bond"), t.id);
  same(plain(S.load("carbon", t.id)), { values: {}, off: [] });
});

test("blank: only a state with nothing typed counts as blank", () => {
  assert.equal(S.blank({ values: {}, off: [] }), true);
  assert.equal(S.blank({ values: {}, off: [], head: {}, nak: false, echoFrom: "last" }), true);
  for (const s of [{ values: { 0: "X" } }, { off: [3] }, { head: { session: "0002" } }, { nak: true }, { echoFrom: "none" }, { echo: "{1:F01}" }])
    assert.equal(S.blank({ values: {}, off: [], ...s }), false, JSON.stringify(s));
});

function same(a, b, msg) { assert.equal(JSON.stringify(a), JSON.stringify(b), msg); }

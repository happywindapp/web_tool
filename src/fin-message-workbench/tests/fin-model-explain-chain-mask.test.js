// Explainer, chain linker and data mask on fake messages from catalog defaults. Run: node --test src/fin-message-workbench/tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const { FinBlocks, FinCatalog, FinCompose, FinValidate, FinIdentify, FinExplain, FinChain, FinMask } = require("./load-fin-workbench-modules.js");

const same = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);
const one = (typeId, opts) => FinBlocks.parse(FinCompose.compose(typeId, opts)).messages[0];
const idOf = (m, p) => FinIdentify.identify(m, p);

test("summary: type name + key facts, both languages; unknown and NAK", () => {
  const m = one("bond.mt544.link518");
  const vi = FinExplain.summary(m, idOf(m, "bond"), "vi"), en = FinExplain.summary(m, idOf(m, "bond"), "en");
  assert.equal(vi, "Ghi tăng TPRL cho bên mua — mã DEMB2601 · SL 10000 UNIT · TK DEM0000001 · ngày hạch toán 20260105 · ref VSD0000000011");
  assert.match(en, /^Private-bond credit to buyer — code DEMB2601 · qty 10000 UNIT/);
  const cash = one("ccp.mt910.margdepo");
  assert.match(FinExplain.summary(cash, idOf(cash, "ccp"), "vi"), /tiền 500000000 VND \(260102\)/);
  const unk = FinBlocks.parse(FinCompose.compose("bond.mt598.222").replace(":12:222", ":12:999")).messages[0];
  assert.match(FinExplain.summary(unk, idOf(unk, "bond"), "en"), /^Unknown type I598\.999 — status Confirmed/);
  const nak = one("bond.ack", { nak: true });
  assert.equal(FinExplain.summary(nak, idOf(nak, "bond"), "vi"), "NAK — bị từ chối [T32] Không tìm thấy dữ liệu: Input invalid[ADTXL1] ;");
});

test("fields: catalog meaning, enum meaning, sequence labels; dictionary fallback for unknown types", () => {
  const m = one("bond.mt598.222");
  const list = FinExplain.fields(m, FinCatalog.type("bond.mt598.222"));
  assert.equal(list.length, m.fields.length);
  const g = list.find(e => e.key === "23G");
  same(g.code, ["Điện mới", "New"]);
  same(list.find(e => e.f.tag === "16R").mean, ["Mở: Thông tin chung", "Start: General information"]);
  same(list.find(e => e.key === "25D::STAT").code, ["Xác nhận", "Confirmed"]);
  const plain = FinExplain.fields(m, null).find(e => e.key === "20C::PREV");
  assert.equal(plain.mean[1], "Previous message reference");
});

test("header parts and dev note lookup", () => {
  const h = FinExplain.header(one("bond.mt598.222"));
  same(h.find(x => x.label[1] === "Receiver").value, "VSDSVN01XXX");
  same(h.find(x => x.label[1] === "Direction").note, ["Gửi đi (Input)", "Sent (input)"]);
  assert.equal(FinExplain.dev("bond.dev.22h-single-colon").ref, "STP template.go:186, 207");
  same(FinExplain.nak("T98"), ["Mã điện bị trùng", "Duplicate message reference"]);
});

test("chain: MT518 → 598 222 → MT544 / MT546 with ACK echo; unrelated message stays alone", () => {
  const text = ["bond.mt518.newm", "bond.mt598.222", "bond.mt544.link518", "bond.mt546.link518", "carbon.mt598.301"].map(id => FinCompose.compose(id));
  text.splice(1, 0, FinCompose.compose("bond.ack"));
  const msgs = FinBlocks.parse(text.join("\n")).messages;
  const r = FinChain.link(msgs);
  same(r.chains, [[0, 1, 2, 3, 4]]);
  assert.equal(r.chainOf[5], -1);
  assert.ok(r.links.some(l => l.from === 1 && l.to === 2 && l.key === "ack"));
  assert.ok(r.links.some(l => l.from === 2 && l.to === 0 && l.key === "20C::PREV"));
});

test("chain: MT544/546 :20C::RELA carries the MT518 :20C::TRRF (as real messages do), not its SEME", () => {
  for (const p of ["bond", "carbon"]) {
    const msgs = FinBlocks.parse([`${p}.mt518.newm`, `${p}.mt544.link518`, `${p}.mt546.link518`].map(id => FinCompose.compose(id)).join("\n")).messages;
    const trrf = FinChain.refsOf(msgs[0]).find(x => x.key === "20C::TRRF").ref;
    const r = FinChain.link(msgs);
    for (const i of [1, 2]) assert.ok(r.links.some(l => l.from === i && l.key === "20C::RELA" && l.ref === trrf), `${p} #${i} RELA → 518 TRRF`);
    const type = FinCatalog.type(`${p}.mt544.link518`);
    assert.ok((type.links || []).some(l => l[0] === "20C::RELA" && l[2] === "20C::TRRF"), `${p} catalog link RELA → TRRF`);
  }
});

test("chain: CCP MT103 → MT900 by :21:, MT198 rejection by RELA", () => {
  const msgs = FinBlocks.parse(["ccp.mt103.margwith", "ccp.mt900.margwith", "ccp.mt198.rejt", "ccp.mt598.903"].map(id => FinCompose.compose(id)).join("\n")).messages;
  const r = FinChain.link(msgs);
  same(r.chains, [[0, 1, 2]]);
  assert.ok(r.links.some(l => l.from === 1 && l.to === 0 && l.key === "21"));
  const nonref = FinBlocks.parse(["ccp.mt103.margwith", "ccp.mt103.margwith"].map(id => FinCompose.compose(id)).join("\n").replace(/:20:[^\n\r]*/g, ":20:NONREF")).messages;
  same(FinChain.link(nonref).chains, [], "NONREF is no reference");
});

test("mask: accounts, names, contact, ID, member BIC; amounts only on request; structure and type kept", () => {
  const src = FinCompose.compose("bond.mt598.201", { memberBic: "ABCDVNVX" });
  const { text, count } = FinMask.mask(src);
  for (const secret of ["ABCDVNVX", "DEM0000001", "DEMO INVESTOR", "demo(at)example.com", "0900000000", "1 DEMO STREET", "000000000001"]) assert.ok(!text.includes(secret), secret);
  assert.ok(text.includes("VSDSVN01") && text.includes("VSDDEMXX") && count > 0);
  const m = FinBlocks.parse(text).messages[0];
  const c = FinValidate.check(m, "bond");
  assert.equal(c.identity.type.id, "bond.mt598.201");
  assert.ok(!c.issues.some(x => x.level === "error"), c.issues.map(x => x.ruleId).join());
  assert.equal(FinIdentify.view(m).get("95S::ALTE"), "VISD/IDNO/VN/ID0000000001");
});

test("mask: repeated values masked in free text only — dates and headers of other messages untouched", () => {
  const adtx = FinMask.mask(FinCompose.compose("carbon.mt598.301")).text;
  assert.ok(!adtx.includes("DEM0000001"), "account repeated in 70E::ADTX");
  const src = ["bond.mt598.001.open", "bond.mt540"].map(id => FinCompose.compose(id)).join("\n");
  for (const m of FinBlocks.parse(FinMask.mask(src).text).messages) {
    const bad = FinValidate.check(m, "bond").issues.filter(x => /^fin\.(format|date|b1-|b2-format|field)/.test(x.ruleId));
    same(bad, [], "masking one message must not touch dates/headers of another");
  }
});

test("mask: same value ⇒ same mask across messages, CCP business code kept, amounts optional", () => {
  const src = ["bond.mt544.link518", "bond.mt546.link518"].map(id => FinCompose.compose(id)).join("\n");
  const out = FinMask.mask(src).text;
  const accts = FinBlocks.parse(out).messages.map(m => FinIdentify.view(m).get("97A::SAFE"));
  assert.equal(accts[0], accts[1]);
  assert.ok(out.includes("UNIT/10000"), "amounts kept by default");
  const t = FinCatalog.type("ccp.mt910.setldepo"), i32 = FinCatalog.fields(t).findIndex(f => f.key === "32A");
  const raw = FinCompose.compose(t.id, { memberBic: "ABCDVNVX", values: { [i32]: "260102VND523456789," } });
  assert.ok(FinMask.mask(raw).text.includes(":32A:260102VND523456789,"));
  const ccp = FinMask.mask(raw, { amount: true }).text;
  assert.ok(ccp.includes(":72:SETLDEPO//VSDDEMXX") && !ccp.includes("ABCDVNVX"), "BIC masked, business code kept");
  assert.ok(ccp.includes(":32A:260102VND100000000,"), "date and currency kept, digits masked");
  const m = FinBlocks.parse(ccp).messages[0];
  assert.equal(FinValidate.check(m, "ccp").identity.type.id, "ccp.mt910.setldepo");
});

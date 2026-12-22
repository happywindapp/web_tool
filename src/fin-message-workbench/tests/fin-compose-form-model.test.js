// Compose form model (js/ui/compose-field-model.js): form text ⇄ raw values for all 78 types, telex length, per-field errors, header, clone, member BIC.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { ORDER } = require("./load-fin-workbench-modules.js");

const JS = path.join(__dirname, "..", "js");
const ctx = vm.createContext({});
vm.runInContext([...ORDER, "ui/compose-field-model.js"].map(f => fs.readFileSync(path.join(JS, f), "utf8")).join("\n;\n")
  + "\n;globalThis.M = { FinBlocks, FinCatalog, FinCompose, FinValidate, FinIdentify, FinComposeForm, VnTelex };", ctx);
const { FinBlocks, FinCatalog, FinCompose, FinValidate, FinIdentify, FinComposeForm: F, VnTelex } = ctx.M;

const same = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);
const run = (t, state, bic) => {
  const r = FinBlocks.parse(FinCompose.compose(t.id, F.composeOpts(state, bic)));
  return { r, m: r.messages[0], c: FinValidate.check(r.messages[0], t.profile) };
};
const errors = c => c.issues.filter(x => x.level === "error").map(x => `${x.ruleId} ${x.line}:${x.col}`);
const variants = () => FinCatalog.types().flatMap(t => (t.ack ? [[t, false], [t, true]] : [[t, false]]));

test("every type (×ACK/NAK): form text of each default encodes back to the same raw value", () => {
  for (const [t, nak] of variants()) for (const f of F.fields(t, nak)) {
    assert.equal(F.encode(f, F.shown(f, f.def)).raw, f.def, `${t.id} ${f.key}`);
    assert.equal(F.check(f, f.def, []), null, `${t.id} ${f.key}: default flagged`);
  }
});

test("every type: all fields sent as form values ⇒ parse ⇒ own type, 0 errors, values read back by field order", () => {
  for (const [t, nak] of variants()) {
    const list = F.fields(t, nak), values = Object.fromEntries(list.map(f => [f.i, F.encode(f, F.shown(f, f.def)).raw]));
    const k = F.refIndex(list);
    if (k >= 0) values[k] = FinCompose.nextRef(values[k]);
    const { r, m, c } = run(t, { values, nak });
    same(errors(c), [], t.id);
    if (t.ack) { assert.equal(m.ack.status, nak ? "NAK" : "ACK", t.id); continue; }
    assert.equal(r.messages.length, 1, t.id);
    assert.equal(c.identity.type && c.identity.type.id, t.id, t.id);
    same(FinIdentify.view(m).items.map(it => it.value), list.map(f => values[f.i].replace(/[ \t]+$/gm, "")), t.id);
  }
});

test("every type: optional fields left out ⇒ still own type, 0 errors, no empty sequence", () => {
  for (const [t, nak] of variants()) {
    const off = F.fields(t, nak).filter(f => !f.required).map(f => f.i);
    const { m, c, r } = run(t, { off, nak });
    same(errors(c), [], t.id);
    if (!t.ack) assert.equal(c.identity.type && c.identity.type.id, t.id, `${t.id} without ${off.length} optional fields`);
    assert.ok(!/:16R:(\w+)\r?\n:16S:\1/.test(r.messages.map(x => x.raw).join("\n")), t.id);
    if (!t.ack) assert.equal(FinIdentify.view(m).items.length, F.fields(t, nak).length - off.length, t.id);
  }
});

test("Vietnamese text: telex encoded, length counted after encoding, over-length is an error at the field", () => {
  const t = FinCatalog.type("carbon.mt598.301"), f = F.fields(t).find(x => x.key === "95Q::INVE");
  assert.ok(f.free && f.lines === 4 && f.width === 35);
  const e = F.encode(f, "Nguyễn Văn Ánh\n12/3 Lê Lợi");
  assert.equal(e.raw, "Nguy?eex?n V?aw?n ?AS?nh\n12?_?3 L?ee? L?owj?i");
  same(F.counter(f, e.raw), { lines: 2, maxLines: 4, longest: 24, width: 35 });
  const { m, c } = run(t, { values: { [f.i]: e.raw } });
  same(errors(c), []);
  assert.equal(VnTelex.decode(FinIdentify.view(m).get("95Q::INVE")), "Nguyễn Văn Ánh\n12/3 Lê Lợi");
  const long = F.encode(f, "Ữ".repeat(8));
  assert.equal(long.raw.length, 40, "8 letters ⇒ 40 characters once encoded");
  same(F.check(f, long.raw, long.bad), { msg: "Dòng dài hơn {width} ký tự sau mã hoá.", params: { width: 35 } });
  const five = F.encode(f, "A\nB\nC\nD\nE");
  assert.equal(F.check(f, five.raw, five.bad).msg, "Quá {lines} dòng × {width} ký tự sau mã hoá.");
  const ref = F.fields(t).find(x => x.key === "20");
  same(F.check(ref, "DEM00000000000001", []), { msg: "Dài {len} ký tự sau mã hoá — tối đa {max}.", params: { len: 17, max: 16 } });
  const bad = F.encode(ref, "DEM_01");
  same(F.check(ref, bad.raw, bad.bad), { msg: "Ký tự VSD không nhận: {chars}", params: { chars: "_" } });
  assert.equal(F.encode(F.fields(t).find(x => x.key === "94G::EMAI") || f, "a@b.vn").raw, "a(at)b.vn");
});

test("values are never cut or rewritten; required empty, wrong format and impossible dates are reported", () => {
  const t = FinCatalog.type("bond.mt518.newm"), list = F.fields(t);
  const sett = list.find(x => x.key === "98A::SETT"), trad = list.find(x => x.key === "98C::TRAD"), seme = list.find(x => x.key === "20C::SEME");
  assert.equal(F.dateText(sett, "20260105"), "05/01/2026");
  assert.equal(F.dateText(trad, "20260102093000.000000"), "02/01/2026 09:30:00");
  assert.equal(F.dateText(sett, "20260230"), null);
  same(F.check(sett, "20260230", []), { msg: "Ngày không tồn tại.", params: {} });
  same(F.check(sett, "2026-01-05", []), { msg: "Sai định dạng {fmt}.", params: { fmt: "8!n" } });
  same(F.check(seme, "  ", []), { msg: "Bắt buộc (M) — không được để trống.", params: {} });
  assert.equal(F.check(list.find(x => x.key === "20C::PREV"), "", []), null, "catalog allows it empty");
  const ack = F.fields(FinCatalog.type("ccp.ack"));
  assert.equal(F.dateText(ack.find(x => x.key === "177"), "20260102 10:15:00"), "02/01/2026 10:15:00");
  const text = FinCompose.compose(t.id, F.composeOpts({ values: { [seme.i]: "x".repeat(20) } }));
  assert.ok(text.includes(":20C::SEME//" + "x".repeat(20)), "kept as typed");
});

test("enum fields with a code default become selects; 12A::CLAS NORM/1 and CCP 72 stay text", () => {
  const sel = t => Object.fromEntries(F.fields(FinCatalog.type(t)).map(f => [f.key, f.select]));
  assert.equal(sel("bond.mt518.newm")["23G"], true);
  assert.equal(sel("bond.mt518.newm")["22H::BUSE"], true);
  assert.equal(sel("bond.mt540")["12A::CLAS"], false);
  assert.equal(sel("ccp.mt910.margdepo")["72"], false);
  assert.equal(sel("ccp.ack")["451"], true);
});

test("header parts: session/ISN always, date/time only for a full VSD output block 2; values go in as typed", () => {
  same(F.header(FinCatalog.type("bond.mt598.222")).map(p => p.id + "=" + p.def), ["session=0001", "seq=000205"]);
  same(F.header(FinCatalog.type("bond.mt544.link518")).map(p => p.id + "=" + p.def), ["session=0001", "seq=000001", "date=260102", "time=1015"]);
  same(F.header(FinCatalog.type("ccp.mt910.margdepo")).map(p => p.id), ["session", "seq"]);
  const t = FinCatalog.type("bond.mt544.link518"), head = { session: "0002", seq: "000777", date: "261231", time: "0930" };
  const { m, c } = run(t, { head });
  same(errors(c), []);
  assert.equal(m.b1.session + m.b1.sequence, "0002000777");
  assert.ok(m.b2.raw.includes("0930261231") && m.b2.raw.endsWith("2612310930N"));
  const [, , date, time] = F.header(t);
  same(F.headProblem(date, "260230"), { msg: "Ngày không tồn tại.", params: {} });
  same(F.headProblem(time, "2460"), { msg: "Giờ không hợp lệ.", params: {} });
  same(F.headProblem(F.header(t)[0], "12"), { msg: "Sai định dạng {fmt}.", params: { fmt: "4!n" } });
  assert.ok(run(t, { head: { seq: "12" } }).c.issues.some(x => x.ruleId === "fin.b1-length"), "short ISN reported, not padded");
});

test("member BIC joins only at compose time; stored values and clones keep the placeholder", () => {
  const t = FinCatalog.type("bond.mt518.newm"), list = F.fields(t), bic = "ABCDVNVX";
  const acow = list.find(f => f.def === F.DEMO_BIC) || list.find(f => f.def.includes(F.DEMO_BIC));
  assert.ok(acow, "a field with the member BIC");
  assert.equal(F.shown(acow, acow.def, bic).includes(bic), true);
  const stored = F.unmember(F.encode(acow, F.shown(acow, acow.def, bic)).raw, bic);
  assert.ok(!stored.includes(bic) && stored.includes(F.DEMO_BIC));
  const state = { values: { [acow.i]: stored } }, text = FinCompose.compose(t.id, F.composeOpts(state, bic));
  assert.ok(text.includes(bic) && !text.includes(F.DEMO_BIC));
  assert.ok(!JSON.stringify(state).includes(bic));
  assert.ok(!FinCompose.compose(t.id, F.composeOpts(state, "bad bic")).includes("bad bic"));
  const k = F.refIndex(list), next = F.clone(F.clone(state, list), list);
  assert.equal(next.values[k], FinCompose.nextRef(FinCompose.nextRef(list[k].def)));
  assert.equal(next.values[acow.i], stored);
  assert.equal(F.refIndex(F.fields(FinCatalog.type("bond.ack"))), -1);
});

test("ACK echo pasted with the member BIC is stored with the placeholder and gets the BIC back at compose time", () => {
  const bic = "ABCDVNVX", pasted = `{1:F01${bic}AXXX0000000000}{2:I598VSDSVN01XXXXN}{4:\n:20:X\n-}`;
  const stored = F.unmember(pasted, bic);
  assert.ok(!stored.includes(bic));
  assert.equal(F.composeOpts({ values: {}, echo: stored }, bic).echo, pasted);
  assert.equal(F.member(stored, "bad bic"), stored);
});

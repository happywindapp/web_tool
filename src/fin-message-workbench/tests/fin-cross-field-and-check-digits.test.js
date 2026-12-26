// Cross-field business rules and ISO 6166 (ISIN) / ISO 17442 (LEI) check digit tests. Run: node --test src/fin-message-workbench/tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const { FinBlocks, FinCatalog, FinCompose, FinValidate, FinFormatCheck, FinCrossRules } = require("./load-fin-workbench-modules.js");

const same = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);
const build = (typeId, edit = s => s, extra = {}) => {
  const t = FinCatalog.type(typeId);
  const text = edit(FinCompose.compose(typeId, { eol: "\n", ...extra }));
  const r = FinBlocks.parse(text);
  return { r, m: r.messages[0], ...FinValidate.check(r.messages[0], extra.profile || t.profile) };
};
const parseRaw = (raw, profile = "bond") => {
  const r = FinBlocks.parse(raw);
  return { r, m: r.messages[0], ...FinValidate.check(r.messages[0], profile) };
};
const swap = (from, to) => s => { assert.ok(s.includes(from), `fixture lacks ${from}`); return s.replace(from, to); };
const byRule = (c, id) => c.issues.filter(x => x.ruleId === id);

test("ISO 6166 isinOk: public standard examples, altered check digit, bad shapes", () => {
  for (const ok of ["US0378331005", "AU0000XVGZA3", "GB0002634946", "VN000DEMB266", "VN000DEMC264"]) {
    assert.equal(FinFormatCheck.isinOk(ok), true, ok);
  }
  for (const bad of ["US0378331004", "US0378331009", "AU0000XVGZA4", "GB0002634947", "VN000DEMB269", "VN000DEMC269"]) {
    assert.equal(FinFormatCheck.isinOk(bad), false, bad);
  }
  for (const bad of ["", "DEMB2601", "US037833100", "US03783310050", "us0378331005", "120378331005", "US037833100A", null, 123]) {
    assert.equal(FinFormatCheck.isinOk(bad), false, String(bad));
  }
});

test("ISO 17442 leiOk: public standard examples, altered check digit, 00/01/99, bad shapes", () => {
  for (const ok of ["529900T8BM49AURSDO55", "54930084UKLVMY22DS16", "00000000000000000098"]) {
    assert.equal(FinFormatCheck.leiOk(ok), true, ok);
  }
  for (const bad of ["529900T8BM49AURSDO56", "54930084UKLVMY22DS15", "00000000000000000001", "00000000000000000000", "00000000000000000099"]) {
    assert.equal(FinFormatCheck.leiOk(bad), false, bad);
  }
  for (const bad of ["", "529900T8BM49AURSDO5", "529900T8BM49AURSDO550", "529900t8bm49aursdo55", "529900T8BM49AURSDOAA", null]) {
    assert.equal(FinFormatCheck.leiOk(bad), false, String(bad));
  }
});

test("rule table shape: 7 rules with id, level, applies(msg), check(msg)", () => {
  same(FinCrossRules.RULES.map(r => [r.id, r.level]), [
    ["fin.x-settle-before-trade", "error"],
    ["fin.x-amount", "warn"],
    ["fin.x-currency", "warn"],
    ["fin.x-party-side", "warn"],
    ["fin.isin-check", "error"],
    ["fin.lei-check", "warn"],
    ["fin.x-closed-day", "warn"],
  ]);
  for (const r of FinCrossRules.RULES) {
    assert.equal(typeof r.applies, "function", r.id);
    assert.equal(typeof r.check, "function", r.id);
  }
});

test("fin.x-settle-before-trade: error when SETT < TRAD, silent on T+0 / valid / missing / bad calendar date", () => {
  const rule = FinCrossRules.RULES.find(r => r.id === "fin.x-settle-before-trade");
  const ok = build("bond.mt518.newm");
  assert.equal(rule.applies(ok.m), true);
  same(byRule(ok, "fin.x-settle-before-trade"), []);

  const t0 = build("bond.mt518.newm", swap(":98A::SETT//20260105", ":98A::SETT//20260102"));
  same(byRule(t0, "fin.x-settle-before-trade"), [], "T+0 same day is valid");

  const bad = build("bond.mt518.newm", swap(":98A::SETT//20260105", ":98A::SETT//20260101"));
  same(byRule(bad, "fin.x-settle-before-trade").map(x => [x.level, x.params]), [["error", { sett: "20260101", trad: "20260102" }]]);

  const trad98A = build("bond.mt518.newm", swap(":98C::TRAD//20260102093000.000000", ":98A::TRAD//20260106"));
  same(byRule(trad98A, "fin.x-settle-before-trade").map(x => [x.level, x.params]), [["error", { sett: "20260105", trad: "20260106" }]]);

  const missing = build("bond.mt518.newm", swap(":98A::SETT//20260105\n", ""));
  assert.equal(rule.applies(missing.m), false, "missing SETT ⇒ rule does not apply");

  const invalidDate = build("bond.mt518.newm", swap(":98A::SETT//20260105", ":98A::SETT//20260231"));
  assert.equal(rule.applies(invalidDate.m), false, "invalid calendar date already flagged by fin.date");
});

test("fin.x-amount: warn when |19A::SETT - 90B::DEAL * 36B UNIT| > 1; skips FAMT, PRCT, missing, diff ccy", () => {
  const rule = FinCrossRules.RULES.find(r => r.id === "fin.x-amount");
  // Bond dialect (no ACTU/) and Carbon standard (ACTU/)
  for (const id of ["bond.mt518.newm", "carbon.mt518.newm"]) {
    const ok = build(id);
    assert.equal(rule.applies(ok.m), true, id);
    same(byRule(ok, "fin.x-amount"), [], id);
  }
  // Within tolerance ±1 unit and ISO 15022 negative cash-leg sign "N"
  for (const v of ["VND1000000001", "VND999999999", "NVND1000000000"]) {
    same(byRule(build("bond.mt518.newm", swap(":19A::SETT//VND1000000000", `:19A::SETT//${v}`)), "fin.x-amount"), [], v);
  }
  // Decimal comma precision (100,1 * 10 = 1001, diff 1 ⇒ OK; diff 2 ⇒ warn)
  const decOk = build("carbon.mt518.newm", s => swap(":90B::DEAL//ACTU/VND100000", ":90B::DEAL//ACTU/VND100,1")(swap(":19A::SETT//VND1000000", ":19A::SETT//VND1000")(s)));
  same(byRule(decOk, "fin.x-amount"), [], "diff exactly 1 with decimal price stays silent");

  // Off by > 1 ⇒ warn
  const bad = build("bond.mt518.newm", swap(":19A::SETT//VND1000000000", ":19A::SETT//VND999000000"));
  same(byRule(bad, "fin.x-amount").map(x => [x.level, x.params]), [["warn", { amt: "999000000", calc: "1000000000", ccy: "VND" }]]);

  // FAMT skipped
  const famt = build("bond.mt518.newm", s => swap(":36B::CONF//UNIT/10000", ":36B::CONF//FAMT/10000")(swap(":19A::SETT//VND1000000000", ":19A::SETT//VND1")(s)));
  assert.equal(rule.applies(famt.m), false, "FAMT skipped");
  same(byRule(famt, "fin.x-amount"), []);

  // PRCT skipped
  const prct = build("carbon.mt518.newm", s => swap(":90B::DEAL//ACTU/VND100000", ":90B::DEAL//PRCT/VND98,5")(swap(":19A::SETT//VND1000000", ":19A::SETT//VND1")(s)));
  assert.equal(rule.applies(prct.m), false, "PRCT skipped");
  same(byRule(prct, "fin.x-amount"), []);

  // Missing 19A::SETT skipped
  const missing = build("bond.mt518.newm", swap(":19A::SETT//VND1000000000\n", ""));
  assert.equal(rule.applies(missing.m), false);
});

test("fin.x-currency: warn when 19A/90B/32A currencies differ; silent when matching or < 2 fields", () => {
  const rule = FinCrossRules.RULES.find(r => r.id === "fin.x-currency");
  const ok = build("bond.mt518.newm");
  assert.equal(rule.applies(ok.m), true);
  same(byRule(ok, "fin.x-currency"), []);

  const diff = build("carbon.mt518.newm", swap(":19A::SETT//VND1000000", ":19A::SETT//USD1000"));
  same(byRule(diff, "fin.x-currency").map(x => [x.level, x.params]), [["warn", { key: "19A::SETT", ccy: "USD", otherKey: "90B::DEAL", otherCcy: "VND" }]]);
  same(byRule(diff, "fin.x-amount"), [], "x-amount does not fire when currencies disagree");

  const oneField = build("ccp.mt910.margdepo");
  assert.equal(rule.applies(oneField.m), false, "single 32A ⇒ rule does not apply");

  const c32A = build("ccp.mt910.margdepo", swap(":32A:260102VND500000000,", ":32A:260102VND500000000,\n:19A::SETT//USD100,"));
  same(byRule(c32A, "fin.x-currency").map(x => [x.level, x.params]), [["warn", { key: "19A::SETT", ccy: "USD", otherKey: "32A", otherCcy: "VND" }]]);
});

test("fin.x-party-side: MT544/541 require DEAG, MT546/543 require REAG in SETPRTY", () => {
  const rule = FinCrossRules.RULES.find(r => r.id === "fin.x-party-side");
  same(byRule(build("bond.mt544.link518"), "fin.x-party-side"), []);
  same(byRule(build("bond.mt546.link518"), "fin.x-party-side"), []);
  assert.equal(rule.applies(build("bond.mt518.newm").m), false, "MT518 not applicable");

  const bad544 = build("bond.mt544.link518", swap(":95P::DEAG//VSDDEMXX", ":95P::REAG//VSDDEMXX"));
  same(byRule(bad544, "fin.x-party-side").map(x => [x.level, x.params]), [["warn", { mt: "544", want: "DEAG" }]]);

  const bad546 = build("bond.mt546.link518", swap(":95P::REAG//VSDDEMXX", ":95P::DEAG//VSDDEMXX"));
  same(byRule(bad546, "fin.x-party-side").map(x => [x.level, x.params]), [["warn", { mt: "546", want: "REAG" }]]);

  // MT541 / MT543 minimal raw messages
  const mk = (mt, party) => `{1:F01VSDSVN01AXXX0001000001}{2:I${mt}VSDSVN01XXXXN}{4:\n:16R:SETDET\n:16R:SETPRTY\n:95P::${party}//VSDDEMXX\n:16S:SETPRTY\n:16S:SETDET\n-}`;
  same(byRule(parseRaw(mk("541", "DEAG")), "fin.x-party-side"), []);
  same(byRule(parseRaw(mk("541", "REAG")), "fin.x-party-side").map(x => [x.level, x.params]), [["warn", { mt: "541", want: "DEAG" }]]);
  same(byRule(parseRaw(mk("543", "REAG")), "fin.x-party-side"), []);
  same(byRule(parseRaw(mk("543", "DEAG")), "fin.x-party-side").map(x => [x.level, x.params]), [["warn", { mt: "543", want: "REAG" }]]);

  // Truncated MT544 without SETDET/SETPRTY ⇒ does not apply
  const noSet = parseRaw("{1:F01VSDSVN01AXXX0001000001}{2:O5441015260102VSDDEMXXAXXX00010000012601021016N}{4:\n:16R:GENL\n:20C::SEME//VSD1\n:16S:GENL\n-}");
  assert.equal(rule.applies(noSet.m), false);
});

test("fin.isin-check: error on bad ISIN check digit, silent on valid ISIN and non-ISIN codes (DEMB2601)", () => {
  const rule = FinCrossRules.RULES.find(r => r.id === "fin.isin-check");
  const nonIsin = build("bond.mt518.newm");
  assert.equal(rule.applies(nonIsin.m), false, "/VN/DEMB2601 is not ISIN ⇒ skipped");

  const valid = build("bond.mt518.newm", swap(":35B:/VN/DEMB2601", ":35B:ISIN US0378331005"));
  assert.equal(rule.applies(valid.m), true);
  same(byRule(valid, "fin.isin-check"), []);

  const multiLine = build("bond.mt518.newm", swap(":35B:/VN/DEMB2601", ":35B:ISIN US0378331005\nDEMO DESCRIPTION"));
  same(byRule(multiLine, "fin.isin-check"), []);

  const bad = build("bond.mt518.newm", swap(":35B:/VN/DEMB2601", ":35B:ISIN US0378331009"));
  same(byRule(bad, "fin.isin-check").map(x => [x.level, x.params]), [["error", { code: "US0378331009" }]]);

  // Short local code after "ISIN " (Carbon MT546 dialect) is left to fin.format, not flagged as error fin.isin-check.
  const shortLocal = build("carbon.mt546.withdraw", swap(":35B:/VN/DEMC2601", ":35B:ISIN DEMC2601"));
  assert.equal(rule.applies(shortLocal.m), false, "non-12-char local code after ISIN skipped");
  same(byRule(shortLocal, "fin.isin-check"), []);
});

test("fin.lei-check: warn on bad LEI mod-97 in 95L, 95S, or LEI/ narrative; silent on valid or absent", () => {
  const rule = FinCrossRules.RULES.find(r => r.id === "fin.lei-check");
  assert.equal(rule.applies(build("bond.mt518.newm").m), false, "no LEI ⇒ skipped");

  const ok95L = build("bond.mt518.newm", swap(":95R::BUYR//VSDDEMXX", ":95R::BUYR//VSDDEMXX\n:95L::BUYR//529900T8BM49AURSDO55"));
  assert.equal(rule.applies(ok95L.m), true);
  same(byRule(ok95L, "fin.lei-check"), []);

  const bad95L = build("bond.mt518.newm", swap(":95R::BUYR//VSDDEMXX", ":95R::BUYR//VSDDEMXX\n:95L::BUYR//529900T8BM49AURSDO56"));
  same(byRule(bad95L, "fin.lei-check").map(x => [x.level, x.params]), [["warn", { code: "529900T8BM49AURSDO56", key: "95L::BUYR" }]]);

  const bad95S = build("bond.mt540", swap(":95S::ALTE/VISD/IDNO/VN/000000000001", ":95S::ALTE/VISD/LEI/VN/54930084UKLVMY22DS15"));
  same(byRule(bad95S, "fin.lei-check").map(x => [x.level, x.params]), [["warn", { code: "54930084UKLVMY22DS15", key: "95S::ALTE" }]]);

  const ok72 = build("ccp.mt910.margdepo", swap(":72:MARGDEPO//VSDDEMXX", ":72:MARGDEPO//VSDDEMXX\nLEI/54930084UKLVMY22DS16"));
  same(byRule(ok72, "fin.lei-check"), []);

  const bad72 = build("ccp.mt910.margdepo", swap(":72:MARGDEPO//VSDDEMXX", ":72:MARGDEPO//VSDDEMXX\nLEI/54930084UKLVMY22DS15"));
  same(byRule(bad72, "fin.lei-check").map(x => [x.level, x.params]), [["warn", { code: "54930084UKLVMY22DS15", key: "72" }]]);
});

test("ROOT_CAUSE / FOLLOW_ON: broken qualifier line gets no cross-field follow-on noise", () => {
  const broken = build("bond.mt518.newm", swap(":95R::BUYR//VSDDEMXX", ":95R::BUYR//VSDDEMXX\n:95L::buyr//529900T8BM49AURSDO56"));
  const qLine = broken.issues.find(x => x.ruleId === "fin.qual-format").line;
  same(broken.issues.filter(x => x.line === qLine).map(x => x.ruleId), ["fin.qual-format"]);
});

test("fin.x-closed-day: warns on weekend and official exchange holidays, ignores weekdays and 2030 estimated holidays", () => {
  const sun = build("bond.mt518.newm", swap(":98A::SETT//20260105", ":98A::SETT//20260104"));
  same(byRule(sun, "fin.x-closed-day").map(x => [x.level, x.msg, x.params]), [
    ["warn", "Ngày thanh toán :{key}: ({date}) rơi vào cuối tuần", { key: "98A::SETT", date: "2026-01-04" }],
  ]);

  const tet = build("bond.mt518.newm", swap(":98A::SETT//20260105", ":98A::SETT//20260217"));
  same(byRule(tet, "fin.x-closed-day").map(x => [x.level, x.msg, x.params]), [
    ["warn", "Ngày thanh toán :{key}: ({date}) rơi vào ngày nghỉ sàn", { key: "98A::SETT", date: "2026-02-17" }],
  ]);

  const swapDay = build("bond.mt544.link518", swap(":98A::ESET//20260105", ":98A::ESET//20260102"));
  same(byRule(swapDay, "fin.x-closed-day").map(x => [x.level, x.msg, x.params]), [
    ["warn", "Ngày thanh toán :{key}: ({date}) rơi vào ngày nghỉ sàn", { key: "98A::ESET", date: "2026-01-02" }],
  ]);

  const weekday = build("bond.mt518.newm"); // 2026-01-05 Monday
  same(byRule(weekday, "fin.x-closed-day"), []);

  // 2030 is outside official 2025-2027 table: Tuesday 2030-01-01 (estimated holiday) stays silent; Saturday 2030-01-05 warns weekend.
  const estHoliday = build("bond.mt518.newm", swap(":98A::SETT//20260105", ":98A::SETT//20300101"));
  same(byRule(estHoliday, "fin.x-closed-day"), []);

  const estWeekend = build("bond.mt518.newm", swap(":98A::SETT//20260105", ":98A::SETT//20300105"));
  same(byRule(estWeekend, "fin.x-closed-day").map(x => [x.level, x.msg, x.params]), [
    ["warn", "Ngày thanh toán :{key}: ({date}) rơi vào cuối tuần", { key: "98A::SETT", date: "2030-01-05" }],
  ]);
});

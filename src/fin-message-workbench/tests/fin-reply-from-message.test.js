// Reply-from-message & NAK edit-and-resend tests: every declared catalog pair (source → draft → compose → parse 0 errors + FinFlow same group), member BIC guard, fresh :20:, NAK 405 field hints.
// Run: node --test src/fin-message-workbench/tests/fin-reply-from-message.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const { FinBlocks, FinCatalog, FinIdentify, FinValidate, FinFlow, FinCompose, FinReply } = require("./load-fin-workbench-modules.js");

const parseOne = raw => {
  const r = FinBlocks.parse(raw);
  assert.equal(r.messages.length, 1, `expected 1 message, got ${r.messages.length}`);
  return r.messages[0];
};

// Build a fake source message with custom non-default values (and matching `when` if any) to prove values truly transfer from source.
function makeCustomSource(srcType, replyRule, seqNo) {
  const fields = FinCatalog.fields(srcType), values = {};
  const pad = String(seqNo).padStart(4, "0");
  const isCcp = srcType.profile === "ccp";
  fields.forEach((f, i) => {
    if (f.key === "20") values[i] = isCcp ? `20260201${pad}1` : `DEM990000${pad}`;
    else if (f.key === "20C::SEME") values[i] = `VSD990000${pad}`;
    else if (f.key === "20C::TRRF") values[i] = `TRD99-${pad}`;
    else if (f.key === "70D::REGI") values[i] = `DEM99${pad}`;
    else if (f.key === "98A::SETT") values[i] = "20260210";
    else if (f.key === "98C::TRAD") values[i] = "20260208093000.000000";
    else if (f.key === "35B") values[i] = srcType.profile === "carbon" ? "/VN/DEMC2699" : "/VN/DEMB2699";
    else if (f.key === "36B::CONF" || f.key === "36B::SETT") values[i] = "UNIT/250";
    else if (f.key === "90B::DEAL") values[i] = srcType.profile === "bond" ? "VND100000" : "ACTU/VND100000";
    else if (f.key === "19A::SETT") values[i] = "VND25000000";
    else if (f.key === "20C::PROC") values[i] = `PRC99${pad}`;
    else if (f.key === "20C::STAT") values[i] = `QS001DEM${pad}`;
    else if (f.key === "32A") values[i] = "260210VND750000000,";
    if (replyRule.when && f.key === replyRule.when.key) values[i] = replyRule.when.value;
  });
  return FinCompose.compose(srcType.id, { values });
}

test("every declared reply pair: fake source ⇒ draft ⇒ compose ⇒ parse 0 errors and FinFlow groups with source", () => {
  let tested = 0;
  for (const srcType of FinCatalog.types()) {
    for (const r of srcType.reply || []) {
      tested++;
      const label = `${srcType.id} → ${r.to}`;
      const srcRaw = makeCustomSource(srcType, r, tested);
      const srcMsg = parseOne(srcRaw);

      const opts = FinReply.options(srcMsg, srcType.profile);
      assert.ok(opts.some(o => o.to === r.to), `${label}: must appear in FinReply.options()`);

      const built = FinReply.buildReply(srcMsg, r.to, { profileId: srcType.profile });
      assert.ok(built, `${label}: buildReply returned null`);
      assert.equal(built.type, r.to, label);
      assert.equal(built.mapped.length, Object.keys(r.map).length, `${label}: all mapped fields populated`);

      const replyRaw = FinCompose.compose(r.to, { values: built.state.values });
      const replyMsg = parseOne(replyRaw);
      const chk = FinValidate.check(replyMsg, srcType.profile);
      const errs = chk.issues.filter(x => x.level === "error");
      assert.equal(errs.length, 0, `${label}: reply has errors: ${JSON.stringify(errs)}`);
      assert.equal(chk.identity.type && chk.identity.type.id, r.to, `${label}: parsed reply identified as ${r.to}`);

      // Verify every mapped field actually carries the source value.
      const srcFields = FinReply.readFields(srcMsg);
      const dstFields = FinReply.readFields(replyMsg);
      const match = (list, spec) => {
        if (!spec.includes("/")) return list.find(it => it.key === spec);
        const k = spec.lastIndexOf("/"), seq = spec.slice(0, k), key = spec.slice(k + 1);
        return list.find(it => it.key === key && (it.path === seq || it.path.endsWith("/" + seq)));
      };
      for (const [dstSpec, srcSpec] of Object.entries(r.map)) {
        const sv = match(srcFields, srcSpec), dv = match(dstFields, dstSpec);
        assert.ok(sv && dv, `${label}: missing ${dstSpec} ← ${srcSpec}`);
        assert.equal(dv.value, sv.value, `${label}: ${dstSpec} should equal source ${srcSpec}`);
      }

      // Target own reference must never equal source own reference.
      const srcOwn = (srcFields.find(f => f.key === "20" || f.key === "20C::SEME") || {}).value;
      const dstOwn = (dstFields.find(f => f.key === "20" || f.key === "20C::SEME") || {}).value;
      if (srcOwn && dstOwn) assert.notEqual(dstOwn, srcOwn, `${label}: reply own ref must differ from source`);

      // Phase 04 FinFlow must reconcile source + composed reply into the same group.
      const pairMsgs = FinBlocks.parse(srcRaw + "\n" + replyRaw).messages;
      const pairChks = pairMsgs.map(m => FinValidate.check(m, srcType.profile));
      const groups = FinFlow.build(pairMsgs, { profile: srcType.profile, chks: pairChks });
      assert.equal(groups.length, 1, `${label}: FinFlow should group source and reply together (got ${groups.length} groups)`);
      assert.equal(groups[0].steps.length, 2, `${label}: group must contain both messages`);
    }
  }
  assert.equal(tested, 21, `expected 21 pairs tested, got ${tested}`);
});

test("when filter: MT518 BUYI offers 544 (not 546); SELL offers 546 (not 544)", () => {
  const buyRaw = FinCompose.compose("bond.mt518.newm");
  const buyOpts = FinReply.options(parseOne(buyRaw), "bond").map(o => o.to);
  assert.deepEqual([...buyOpts], ["bond.mt598.222", "bond.mt544.link518"]);

  const sellRaw = buyRaw.replace(":22H::BUSE//BUYI", ":22H::BUSE//SELL");
  const sellOpts = FinReply.options(parseOne(sellRaw), "bond").map(o => o.to);
  assert.deepEqual([...sellOpts], ["bond.mt598.222", "bond.mt546.link518"]);
});

test("fresh :20: avoids colliding with already-loaded references in Read mode", () => {
  const src518 = parseOne(FinCompose.compose("bond.mt518.newm"));
  const built = FinReply.buildReply(src518, "bond.mt598.222", {
    profileId: "bond",
    usedRefs: new Set(["DEM0000000005", "DEM0000000006"]),
  });
  const replyRaw = FinCompose.compose("bond.mt598.222", { values: built.state.values });
  assert.match(replyRaw, /:20:DEM0000000007\b/);
  assert.ok(!built.mapped.includes(0), ":20: is generated, not marked as copied from source");
});

test("member BIC guard: foreign member BIC in source/echo is never copied when different from ⚙ BIC", () => {
  // CCP MT103 from foreign member OTHRVNXX → MT900 must keep .CM suffix with VSDDEMXX (or ⚙ BIC), never OTHRVNXX.
  const foreign103 = FinCompose.compose("ccp.mt103.margwith", { memberBic: "OTHRVNXX" });
  const builtNoBic = FinReply.buildReply(parseOne(foreign103), "ccp.mt900.margwith", { profileId: "ccp", memberBic: "" });
  const rawNoBic = FinCompose.compose("ccp.mt900.margwith", { values: builtNoBic.state.values });
  assert.equal(rawNoBic.includes("OTHRVNXX"), false, "foreign BIC must not leak when ⚙ BIC is unset");
  assert.match(rawNoBic, /:25:VSDDEMXX\.CM\b/);

  const builtOwn = FinReply.buildReply(parseOne(foreign103), "ccp.mt900.margwith", { profileId: "ccp", memberBic: "MEMBVNVX" });
  assert.equal(JSON.stringify(builtOwn.state).includes("MEMBVNVX"), false, "⚙ BIC must never be stored raw in state");
  assert.equal(JSON.stringify(builtOwn.state).includes("OTHRVNXX"), false, "foreign BIC must not be stored in state");
  const rawOwn = FinCompose.compose("ccp.mt900.margwith", { values: builtOwn.state.values, memberBic: "MEMBVNVX" });
  assert.match(rawOwn, /:25:MEMBVNVX\.CM\b/);

  // NAK echo with foreign member BIC in pure BIC slot 95P::ACOW → skipped, never copied.
  const foreign540 = FinCompose.compose("bond.mt540", { memberBic: "OTHRVNXX" });
  const nakRaw = "{1:F21OTHRVNXXASTP0001000205}{4:{177:20260102 10:15:00}{451:1}{405:[T98] REQUESTID is duplicated}}" + foreign540;
  const [nakMsg, echoMsg] = FinBlocks.parse(nakRaw).messages;
  const resend = FinReply.buildNakResend(nakMsg, echoMsg, { profileId: "bond", memberBic: "MEMBVNVX" });
  assert.ok(resend);
  assert.equal(JSON.stringify(resend.state).includes("OTHRVNXX"), false, "foreign BIC in NAK echo must not enter state");
  assert.ok(resend.skippedBic.length >= 1, "pure foreign BIC slot should be recorded as skipped");
  assert.equal(resend.nakHits.length, 1);
  assert.equal(resend.nakHits[0].key, "20C::SEME", "MT540 has no :20:, T98 falls back to 20C::SEME");
});

test("NAK 405 field hints: T98/REQUESTID ⇒ :20:, [ADTXL<n>] ⇒ 70E::ADTX, generic 405 ⇒ no highlight", () => {
  // 1) CCP NAK T98 on MT103 → highlights :20:
  const echo103 = FinCompose.compose("ccp.mt103.margwith");
  const nakT98 = "{1:F21VSDDEMXXAXXX0000000000}{4:{177:20260102 11:00:00}{451:1}{405:[T98]  REQUESTID is duplicated}}" + echo103;
  const [mNak1, mEcho1] = FinBlocks.parse(nakT98).messages;
  const r1 = FinReply.buildNakResend(mNak1, mEcho1, { profileId: "ccp" });
  assert.equal(r1.type, "ccp.mt103.margwith");
  assert.equal(r1.nakHits.length, 1);
  assert.equal(r1.nakHits[0].key, "20");
  assert.equal(r1.nakHits[0].code, "T98");

  // 2) Carbon NAK [T32] Input invalid[ADTXL2] on MT598.301 → highlights 70E::ADTX with lineNo 2
  const echo301 = FinCompose.compose("carbon.mt598.301");
  const nakAdtx = "{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:15:00}{451:1}{405:[T32] Input invalid[ADTXL2] ; }}" + echo301;
  const [mNak2, mEcho2] = FinBlocks.parse(nakAdtx).messages;
  const r2 = FinReply.buildNakResend(mNak2, mEcho2, { profileId: "carbon" });
  assert.equal(r2.type, "carbon.mt598.301");
  assert.equal(r2.nakHits.length, 1);
  assert.equal(r2.nakHits[0].key, "70E::ADTX");
  assert.equal(r2.nakHits[0].lineNo, 2);

  // 3) Generic NAK [T32] DEMO FORMAT ERROR (no field hint) → opens echo, 0 highlighted fields
  const echo222 = FinCompose.compose("bond.mt598.222");
  const nakGen = "{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:16:00}{451:1}{405:[T32] DEMO FORMAT ERROR}}" + echo222;
  const [mNak3, mEcho3] = FinBlocks.parse(nakGen).messages;
  const r3 = FinReply.buildNakResend(mNak3, mEcho3, { profileId: "bond" });
  assert.equal(r3.type, "bond.mt598.222");
  assert.equal(r3.nakHits.length, 0);

  // 4) Bare {405:T98} without brackets still highlights :20:
  const nakBare = "{1:F21VSDDEMXXAXXX0000000000}{4:{177:20260102 11:00:00}{451:1}{405:T98}}" + echo103;
  const [mNak4, mEcho4] = FinBlocks.parse(nakBare).messages;
  const r4 = FinReply.buildNakResend(mNak4, mEcho4, { profileId: "ccp" });
  assert.equal(r4.nakHits.length, 1);
  assert.equal(r4.nakHits[0].key, "20");

  // 5) Standalone NAK without echo → cannot resend
  const nakOnly = parseOne("{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:16:00}{451:1}{405:[T98] DUP}}");
  assert.equal(FinReply.canResendNak(nakOnly, null, "bond"), false);
  assert.equal(FinReply.buildNakResend(nakOnly, null, { profileId: "bond" }), null);
});

test("NAK resend reports echo fields the form cannot hold (dropped) and mandatory fields left at sample values (defaulted)", () => {
  const echo = FinCompose.compose("bond.mt598.222");
  const nak = body => FinBlocks.parse("{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:16:00}{451:1}{405:[T32] DEMO}}" + body).messages;
  const [n0, e0] = nak(echo);
  const full = FinReply.buildNakResend(n0, e0, { profileId: "bond" });
  assert.deepEqual([...full.dropped, ...full.defaulted], [], "a complete echo loses nothing");

  const [n1, e1] = nak(echo.replace(/\n-\}/, "\n:72:DEMO EXTRA\n-}"));
  assert.deepEqual([...FinReply.buildNakResend(n1, e1, { profileId: "bond" }).dropped], ["72"]);

  const rela = FinCatalog.fields(FinCatalog.type("bond.mt598.222")).findIndex(f => f.key === "20C::RELA");
  assert.ok(rela >= 0 && /:20C::RELA\/\/[^\n]*\n/.test(echo));
  const [n2, e2] = nak(echo.replace(/:20C::RELA\/\/[^\n]*\n/, ""));
  assert.ok(FinReply.buildNakResend(n2, e2, { profileId: "bond" }).defaulted.includes(rela), "missing mandatory RELA keeps the sample value");
});

test("single-colon dialect fields are read via FinCatalog.parseLine and optional omissions preserved in NAK echo", () => {
  const singleColon518 = FinCompose.compose("bond.mt518.newm").replace(":20C::TRRF//DEMB2601-000001", ":20C:TRRF//SINGLE-COLON-1");
  const built = FinReply.buildReply(parseOne(singleColon518), "bond.mt598.222", { profileId: "bond" });
  const composed = FinCompose.compose("bond.mt598.222", { values: built.state.values });
  assert.match(composed, /:20C::RELA\/\/SINGLE-COLON-1\b/);

  // Echo omitting optional 98A::PREP keeps it in state.off.
  const echoNoPrep = FinCompose.compose("carbon.mt598.305").replace(":98A::PREP//20260102\n", "");
  const [nak, echo] = FinBlocks.parse("{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:15:00}{451:1}{405:[T02] Unknown}}" + echoNoPrep).messages;
  const resend = FinReply.buildNakResend(nak, echo, { profileId: "carbon" });
  const prepIdx = FinCatalog.fields(FinCatalog.type("carbon.mt598.305")).findIndex(f => f.key === "98A::PREP");
  assert.ok(resend.state.off.includes(prepIdx), "omitted optional field should be in off[]");
});

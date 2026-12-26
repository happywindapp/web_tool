// Tests for UAT scenario generator (Phase 04): schema, all branches × buy/sell, 0 parse errors, FinFlow status, unique refs/filenames, member BIC, Zip round-trip.
// Run: node --test src/fin-message-workbench/tests/fin-uat-scenario.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { ORDER } = require("./load-fin-workbench-modules.js");

const JS = path.join(__dirname, "..", "js");
const EXTRA = [
  "catalog/uat-scenario-steps-data.js",
  "ui/compose-field-model.js",
  "model/uat-scenario-builder.js",
  "../../one-editor/js/core/zip-archive-deflate-raw.js",
];
const ctx = vm.createContext({ TextDecoder, TextEncoder, Blob, Response, CompressionStream, DecompressionStream, T: s => s });
vm.runInContext([...ORDER, ...EXTRA].map(f => fs.readFileSync(path.join(JS, f), "utf8")).join("\n;\n")
  + "\n;globalThis.M = { FinCatalog, FinBlocks, FinValidate, FinBatchCheck, FinValueCheck, FinChain, FinFlow, FinCompose, FinScenarioData, FinScenario, Zip, FinZip };", ctx);
const {
  FinCatalog, FinBlocks, FinValidate, FinBatchCheck, FinValueCheck, FinChain, FinFlow,
  FinCompose, FinScenarioData, FinScenario, Zip, FinZip,
} = ctx.M;

const analyse = (joined, profile) => {
  const r = FinBlocks.parse(joined);
  const msgs = r.messages;
  const chks = msgs.map(m => FinValidate.check(m, profile));
  FinBatchCheck.apply(msgs, chks);
  FinValueCheck.apply(msgs, chks);
  const chains = FinChain.link(msgs);
  const groups = FinFlow.build(msgs, { profile, chks, chains });
  return { r, msgs, chks, groups };
};

const ownRef = m => {
  if (m.kind === "ack") return "";
  const f = (m.fields || []).find(x => x.tag === "20" || (x.tag === "20C" && x.qual === "SEME"));
  return f ? f.value.trim() : "";
};

test("scenario schema: every type exists in catalog and matches the start message profile", () => {
  assert.ok(FinScenarioData.ALL.length >= 21, `expected >= 21 scenarios, got ${FinScenarioData.ALL.length}`);
  const ids = new Set();
  for (const s of FinScenarioData.ALL) {
    assert.ok(!ids.has(s.id), `duplicate scenario id ${s.id}`);
    ids.add(s.id);
    const start = FinCatalog.type(s.start);
    assert.ok(start, `${s.id}: start type ${s.start} missing`);
    assert.ok(Array.isArray(s.name) && s.name.length === 2 && s.name[0] && s.name[1], `${s.id}: bilingual name`);
    assert.ok(Array.isArray(s.desc) && s.desc.length === 2 && s.desc[0] && s.desc[1], `${s.id}: bilingual desc`);
    assert.ok(["ok", "missing", "mismatch", "error"].includes(s.expect), `${s.id}: expect ${s.expect}`);
    assert.ok(Array.isArray(s.steps) && s.steps.length > 0, `${s.id}: steps required`);
    for (const st of s.steps) {
      if (st.ack || st.nak) continue;
      const list = st.type ? [st.type] : st.types || [];
      assert.ok(list.length > 0, `${s.id}: step must declare type/types/ack/nak`);
      for (const tid of list) {
        const t = FinCatalog.type(tid);
        assert.ok(t, `${s.id}: target ${tid} missing`);
        assert.equal(t.profile, start.profile, `${s.id}: target ${tid} profile mismatch`);
      }
    }
  }
});

test("every scenario (BUYI + SELL for MT518): parse 0 errors, FinFlow status matches expect, unique refs & file names", () => {
  const fixedNow = Date.UTC(2026, 0, 5, 10, 15, 0);
  for (const s of FinScenarioData.ALL) {
    const startType = FinCatalog.type(s.start);
    const profile = startType.profile;
    const sides = startType.mt === "518" ? ["BUYI", "SELL"] : [null];
    for (const side of sides) {
      const tag = side ? `${s.id}[${side}]` : s.id;
      let startText = FinCompose.compose(s.start);
      if (side) startText = startText.replace(/:22H::BUSE\/\/(?:BUYI|SELL)/, `:22H::BUSE//${side}`);

      const items = FinScenario.build({ scenarioId: s.id, startText, now: fixedNow });
      assert.equal(items.length, 1 + s.steps.length, `${tag}: step count`);

      // Unique file names within each folder (and globally inside zip).
      const zipPaths = items.map(it => `${it.folder}/${it.fileName}`);
      assert.equal(new Set(zipPaths).size, zipPaths.length, `${tag}: duplicate zip file names: ${zipPaths.join(", ")}`);

      // Parse every message individually: 0 parse errors and 0 validator errors.
      const ownRefs = [];
      for (const it of items) {
        const pr = FinBlocks.parse(it.text);
        const pErrs = pr.issues.filter(x => x.level === "error");
        assert.equal(pErrs.length, 0, `${tag} ${it.typeId}: parse errors ${JSON.stringify(pErrs)}`);
        for (const m of pr.messages) {
          const chk = FinValidate.check(m, profile);
          const vErrs = chk.issues.filter(x => x.level === "error");
          assert.equal(vErrs.length, 0, `${tag} ${it.typeId}: validator errors ${JSON.stringify(vErrs)}`);
          assert.equal(chk.identity.type && chk.identity.type.id, it.typeId === `${profile}.ack` && m.kind !== "ack" ? chk.identity.type.id : it.typeId, `${tag}: type id mismatch`);
        }
        if (pr.messages[0] && pr.messages[0].kind !== "ack") {
          const ref = ownRef(pr.messages[0]);
          if (ref) ownRefs.push(ref);
        }
      }
      assert.equal(new Set(ownRefs).size, ownRefs.length, `${tag}: duplicate own references: ${ownRefs.join(", ")}`);

      // Buy uses 544 and Sell uses 546 on settlement posting scenarios.
      if (side && (s.id.endsWith(".full") || s.id.endsWith(".mismatch"))) {
        const last = items[items.length - 1];
        assert.equal(last.mt, side === "BUYI" ? "544" : "546", `${tag}: expected posting MT for ${side}`);
      }

      // Check FinFlow status on the full joined scenario.
      const joined = items.map(it => `// ${it.folder}/${it.fileName}\n${it.text}`).join("\n");
      const { groups } = analyse(joined, profile);
      assert.equal(groups.length, 1, `${tag}: expected 1 FinFlow group, got ${groups.length}`);
      assert.equal(groups[0].status, s.expect, `${tag}: expected FinFlow status "${s.expect}", got "${groups[0].status}" (${JSON.stringify(groups[0].issues)} / ${JSON.stringify(groups[0].missing)})`);

      // Reject branches set group.rejected for external reject messages (598.000, MT198).
      if (s.id.endsWith(".invalid") || s.id.endsWith(".rejt") && profile === "ccp") {
        assert.equal(groups[0].rejected, true, `${tag}: expected rejected=true`);
      }

      // Unsampled types must expose sampled === false so the UI shows "chưa đối chiếu mẫu thật".
      for (const it of items) {
        const t = FinCatalog.type(it.typeId);
        assert.equal(it.sampled, !!t.sampled, `${tag}: sampled flag on ${it.typeId}`);
      }
    }
  }
});

test("unsampled types used in scenarios are marked sampled: false", () => {
  const bondInv = FinScenario.build({ scenarioId: "bond.518.invalid" });
  assert.equal(bondInv.find(it => it.typeId === "bond.mt598.000").sampled, false);
  const bondCanc = FinScenario.build({ scenarioId: "bond.518.canc" });
  assert.equal(bondCanc.find(it => it.typeId === "bond.mt518.canc").sampled, false);
  const carbInv = FinScenario.build({ scenarioId: "carbon.518.invalid" });
  assert.equal(carbInv.find(it => it.typeId === "carbon.mt598.000").sampled, false);
});

test("member BIC is applied to generated output (including ACK echo) and defaults cleanly when unset", () => {
  const startText = FinCompose.compose("ccp.mt103.margwith", { memberBic: "MEMBVNVX" });
  const items = FinScenario.build({ scenarioId: "ccp.margwith.full", startText, memberBic: "MEMBVNVX", now: 1767600000000 });
  for (const it of items) {
    assert.ok(it.text.includes("MEMBVNVX"), `${it.typeId} should carry MEMBVNVX`);
    assert.equal(it.text.includes("VSDDEMXX"), false, `${it.typeId} should not leak placeholder VSDDEMXX`);
  }
});

test("Zip.create -> FinZip.extract round-trip keeps exact message count and Send/Receive folders", async () => {
  const scenarios = ["bond.518.full", "carbon.518.mismatch", "ccp.setltrnf.full", "ccp.911.cancel"];
  for (const id of scenarios) {
    const items = FinScenario.build({ scenarioId: id, now: 1767600000000 });
    const entries = FinScenario.zipEntries(items, new Date(1767600000000));
    const blob = await Zip.create(entries);
    const buf = new Uint8Array(await blob.arrayBuffer());
    assert.equal(FinZip.isZip(buf), true, `${id}: FinZip.isZip`);
    const extracted = await FinZip.extract(buf);
    assert.equal(extracted.errors.length, 0, `${id}: zip extract errors`);
    assert.equal(extracted.files.length, items.length, `${id}: extracted file count`);
    assert.deepEqual(
      extracted.files.map(f => f.name),
      items.map(it => `${it.folder}/${it.fileName}`),
      `${id}: folder/name preserved`
    );
    const dec = new TextDecoder();
    extracted.files.forEach((f, idx) => assert.equal(dec.decode(f.bytes), items[idx].text, `${id}: file ${idx} bytes identical`));
  }
});

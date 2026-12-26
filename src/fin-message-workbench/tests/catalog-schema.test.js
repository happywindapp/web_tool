// Catalog schema checks. Run: node --test src/fin-message-workbench/tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const dir = path.join(__dirname, "..", "js", "catalog");
const catalogs = fs.readdirSync(dir).filter(f => f.endsWith("-catalog-data.js")).sort();
const FILES = ["swift-field-formats-data.js", "profile-registry.js", "profile-dialects-data.js", ...catalogs];
const sources = FILES.map(f => [f, fs.readFileSync(path.join(dir, f), "utf8")]);
const ctx = vm.createContext({});
vm.runInContext(sources.map(s => s[1]).join("\n;\n") + "\n;globalThis.M = { FinCatalog, FinFormats };", ctx);
const { FinCatalog, FinFormats } = ctx.M;

const EXPECTED = { bond: 29, carbon: 30, ccp: 19 };
const VSD_BICS = new Set(["VSDSVN01", "VSDSVN02", "VSDSVN03", "VSDSVN18", "VSDCCP68"]);
const types = FinCatalog.types();
const bilingual = (v, what) => {
  assert.ok(Array.isArray(v) && v.length === 2, `${what}: must be [vi, en]`);
  assert.ok(v.every(s => typeof s === "string" && s.trim()), `${what}: VI and EN must be non-empty`);
};
const bics = s => (s || "").match(/VSD[A-Z]{3}[A-Z0-9]{2}|\b[A-Z]{4}VN[A-Z0-9]{2}/g) || [];
const seqNames = body => [...body.matchAll(/^:16R:(\w+)$/gm)].map(m => m[1]);

test("3 profiles with complete dialect", () => {
  assert.equal(FinCatalog.profiles().map(p => p.id).sort().join(), "bond,carbon,ccp");
  for (const p of FinCatalog.profiles()) {
    bilingual(p.name, `${p.id}.name`);
    assert.ok(p.vsdBics.includes(p.vsdBic), `${p.id}: vsdBic in vsdBics`);
    assert.equal(p.memberBic, "VSDDEMXX");
    for (const k of ["out", "in", "ack"]) assert.ok(p[k].b1, `${p.id}.${k}.b1`);
    assert.ok(p.out.b2 && p.in.b2 && p.trailer && p.eol.out && p.eol.in && p.tails.length);
    bilingual(p.fileName.out, `${p.id}.fileName.out`);
    bilingual(p.fileName.in, `${p.id}.fileName.in`);
    for (const d of p.dev) { assert.match(d.id, new RegExp(`^${p.id}\\.(dev|bug)\\.`)); assert.ok(d.ref && d.spec && d.code); bilingual(d.note, d.id); }
  }
});

test("type count per profile matches the hand-off table", () => {
  for (const [id, n] of Object.entries(EXPECTED)) assert.equal(FinCatalog.types(id).length, n, id);
  assert.equal(new Set(types.map(t => t.id)).size, types.length, "ids unique");
});

test("every type has the required schema fields", () => {
  for (const t of types) {
    assert.match(t.id, new RegExp(`^${t.profile}\\.[a-z0-9][a-z0-9.\\-]*$`), t.id);
    assert.match(t.mt, /^\d{3}$/, `${t.id}.mt`);
    assert.equal(typeof t.sub, "string", `${t.id}.sub`);
    assert.ok(["in", "out"].includes(t.dir), `${t.id}.dir`);
    assert.equal(typeof t.sampled, "boolean", `${t.id}.sampled`);
    for (const k of ["name", "desc", "step"]) bilingual(t[k], `${t.id}.${k}`);
    assert.ok(t.key.length && t.ref && t.body.trim(), `${t.id}: key/ref/body`);
    for (const d of t.dev || []) { assert.match(d.id, new RegExp(`^${t.profile}\\.(dev|bug)\\.`)); assert.ok(d.ref && d.spec && d.code, d.id); bilingual(d.note, d.id); }
  }
});

test("one ACK/NAK type per profile", () => {
  for (const id of Object.keys(EXPECTED)) {
    const acks = FinCatalog.types(id).filter(t => t.ack);
    assert.equal(acks.length, 1, id);
    assert.equal(acks[0].key.join(), "F21");
    assert.match(acks[0].body, /\{451:0\}/);
    assert.match(acks[0].nak, /\{451:1\}\{405:/);
  }
});

test("16R/16S balanced and every sequence and field is explained VI + EN", () => {
  for (const t of types) {
    const stack = [];
    for (const line of t.body.split("\n")) {
      const m = /^:16([RS]):(\w+)$/.exec(line);
      if (!m) continue;
      if (m[1] === "R") stack.push(m[2]);
      else assert.equal(stack.pop(), m[2], `${t.id}: 16S:${m[2]}`);
    }
    assert.equal(stack.length, 0, `${t.id}: unclosed ${stack}`);
    for (const s of seqNames(t.body)) bilingual(FinFormats.seq(s), `${t.id} seq ${s}`);
    for (const f of FinCatalog.fields(t)) {
      bilingual(f.mean, `${t.id} ${f.key}`);
      assert.ok(f.fmt, `${t.id} ${f.key}: format`);
    }
  }
});

test("opt / empty entries point at real fields or sequences", () => {
  for (const t of types) {
    const keys = new Set(FinCatalog.fields(t).map(f => f.key)), seqs = new Set(seqNames(t.body));
    for (const e of t.opt || []) {
      const ok = e.endsWith("/") ? seqs.has(e.slice(0, -1)) : keys.has(e.split("/").pop()) || FinFormats.has(e);
      assert.ok(ok, `${t.id}: opt ${e}`);
    }
    for (const e of t.empty || []) assert.ok(keys.has(e), `${t.id}: empty ${e}`);
  }
});

test("default body is recognised as its own type", () => {
  for (const t of types) {
    const list = FinCatalog.fields(t);
    const probe = { head: t.ack ? "F21" : (t.dir === "out" ? "I" : "O") + t.mt, get: k => list.find(f => f.key === k)?.value };
    assert.equal(FinCatalog.find(t.profile, probe)?.id, t.id, t.id);
  }
});

test("links point at existing types and fields", () => {
  for (const t of types) for (const [from, to, toField] of t.links || []) {
    assert.ok(FinCatalog.fields(t).some(f => f.key === from), `${t.id}: link field ${from}`);
    for (const id of [].concat(to)) {
      const target = FinCatalog.type(id);
      assert.ok(target, `${t.id}: link target ${id}`);
      assert.ok(FinCatalog.fields(target).some(f => f.key === toField), `${t.id} → ${id}.${toField}`);
    }
  }
  for (const t of types) for (const from of new Set((t.links || []).map(l => l[0]))) {
    const linked = t.links.filter(l => l[0] === from).flatMap(([, to, toField]) => [].concat(to).flatMap(id => FinCatalog.fields(FinCatalog.type(id)).filter(f => f.key === toField).map(f => f.value)));
    for (const f of FinCatalog.fields(t).filter(f => f.key === from)) assert.ok(linked.includes(f.value), `${t.id}: sample ${from}=${f.value} matches no linked message`);
  }
});

test("flow declarations follow schema and point at same-profile types and real fields", () => {
  const BY_FIELD = { PREV: "20C::PREV", RELA: "20C::RELA", TRRF: "20C::TRRF", CORP: "20C::CORP", PCTI: "20C::PCTI", SEME: "20C::SEME", 21: "21", 20: "20" };
  let count = 0;
  for (const t of types) {
    if (!t.flow) continue;
    count++;
    assert.ok(typeof t.flow === "object" && !Array.isArray(t.flow), `${t.id}.flow must be an object`);
    const afters = [].concat(t.flow.after);
    assert.ok(afters.length > 0 && afters.every(id => typeof id === "string" && id !== t.id), `${t.id}.flow.after`);
    for (const id of afters) {
      const target = FinCatalog.type(id);
      assert.ok(target, `${t.id}.flow.after target ${id} not found`);
      assert.equal(target.profile, t.profile, `${t.id}.flow.after target ${id} must stay in profile ${t.profile}`);
    }
    assert.equal(typeof t.flow.by, "string", `${t.id}.flow.by`);
    const parts = t.flow.by.split("|").filter(Boolean);
    assert.ok(parts.length > 0, `${t.id}.flow.by non-empty`);
    const fieldKeys = new Set(FinCatalog.fields(t).map(f => f.key));
    for (const p of parts) {
      assert.ok(BY_FIELD[p], `${t.id}.flow.by unknown key ${p}`);
      assert.ok(fieldKeys.has(BY_FIELD[p]), `${t.id}.flow.by field ${BY_FIELD[p]} missing in body`);
    }
    if ("optional" in t.flow) assert.equal(typeof t.flow.optional, "boolean", `${t.id}.flow.optional`);
    if ("closes" in t.flow) assert.equal(typeof t.flow.closes, "boolean", `${t.id}.flow.closes`);
    if ("check" in t.flow) assert.equal(typeof t.flow.check, "boolean", `${t.id}.flow.check`);
    if ("when" in t.flow) {
      assert.ok(t.flow.when && typeof t.flow.when.key === "string" && typeof t.flow.when.value === "string" && t.flow.when.value, `${t.id}.flow.when`);
      const anyHas = afters.some(id => FinCatalog.fields(FinCatalog.type(id)).some(f => f.key === t.flow.when.key));
      assert.ok(anyHas || FinFormats.has(t.flow.when.key), `${t.id}.flow.when key ${t.flow.when.key}`);
    }
  }
  assert.ok(count >= 15, `expected flow declarations across 3 profiles, got ${count}`);
});

test("reply declarations follow schema and map real fields within the same profile", () => {
  const hasField = (fields, spec) => {
    if (!spec.includes("/")) return fields.some(f => f.key === spec);
    const k = spec.lastIndexOf("/"), seq = spec.slice(0, k), key = spec.slice(k + 1);
    return fields.some(f => f.key === key && (f.path === seq || f.path.endsWith("/" + seq)));
  };
  let pairs = 0;
  for (const t of types) {
    if (!t.reply) continue;
    assert.ok(Array.isArray(t.reply) && t.reply.length > 0, `${t.id}.reply must be a non-empty array`);
    const srcFields = FinCatalog.fields(t), seenTo = new Set();
    for (const r of t.reply) {
      pairs++;
      assert.ok(r && typeof r === "object" && !Array.isArray(r), `${t.id}.reply entry`);
      assert.equal(typeof r.to, "string", `${t.id}.reply.to`);
      assert.notEqual(r.to, t.id, `${t.id}.reply.to must not self-loop`);
      assert.ok(!seenTo.has(r.to), `${t.id}.reply duplicate target ${r.to}`);
      seenTo.add(r.to);
      const target = FinCatalog.type(r.to);
      assert.ok(target, `${t.id}.reply target ${r.to} not found`);
      assert.equal(target.profile, t.profile, `${t.id}.reply target ${r.to} must stay in profile ${t.profile}`);
      assert.ok(!target.ack, `${t.id}.reply target ${r.to} must not be ACK/NAK`);
      assert.equal(typeof r.ref, "string", `${t.id} → ${r.to}: ref`);
      assert.ok(r.ref.trim().length > 0, `${t.id} → ${r.to}: ref must be non-empty`);
      assert.ok(r.map && typeof r.map === "object" && !Array.isArray(r.map), `${t.id} → ${r.to}: map`);
      const entries = Object.entries(r.map);
      assert.ok(entries.length > 0, `${t.id} → ${r.to}: map non-empty`);
      const dstFields = FinCatalog.fields(target);
      for (const [dst, src] of entries) {
        assert.equal(typeof src, "string", `${t.id} → ${r.to}: map[${dst}]`);
        assert.ok(hasField(dstFields, dst), `${t.id} → ${r.to}: target field ${dst} missing in ${r.to}`);
        assert.ok(hasField(srcFields, src), `${t.id} → ${r.to}: source field ${src} missing in ${t.id}`);
        assert.ok(dst !== "20" && dst !== "20C::SEME", `${t.id} → ${r.to}: target own ref ${dst} must be generated, not mapped`);
      }
      if ("when" in r) {
        assert.ok(r.when && typeof r.when.key === "string" && typeof r.when.value === "string" && r.when.value, `${t.id} → ${r.to}: when`);
        assert.ok(hasField(srcFields, r.when.key) || FinFormats.has(r.when.key), `${t.id} → ${r.to}: when key ${r.when.key}`);
      }
    }
  }
  assert.equal(pairs, 21, `expected 21 evidence-backed reply pairs across 3 profiles, got ${pairs}`);
});

test("default body follows code for .dev. rules and spec for .bug. rules", () => {
  const fragment = s => /^:\d\d[A-Z]?:\S*$/.test(s);
  for (const t of types) for (const d of t.dev || []) {
    const want = d.id.includes(".bug.") ? d.spec : d.code;
    if (fragment(want)) assert.ok(t.body.split(/\r?\n/).some(l => l.startsWith(want)), `${t.id}: ${d.id} default should contain ${want}`);
  }
});

test("same ruleId always carries the same content", () => {
  const seen = new Map();
  for (const d of [...FinCatalog.profiles().flatMap(p => p.dev), ...types.flatMap(t => t.dev || [])]) {
    const j = JSON.stringify(d);
    assert.ok(!seen.has(d.id) || seen.get(d.id) === j, `${d.id}: differing content`);
    seen.set(d.id, j);
  }
});

test("sample data is fake: member BIC VSDDEMXX only, VSD BICs kept", () => {
  for (const t of types) {
    const p = FinCatalog.profile(t.profile), h = FinCatalog.header(t);
    for (const b of bics([t.body, t.nak, h.b1, h.b2].join("\n"))) assert.ok(b === "VSDDEMXX" || p.vsdBics.includes(b), `${t.id}: ${b}`);
    for (const d of t.dev || []) for (const b of bics(d.spec + d.code)) assert.ok(b === "VSDDEMXX" || VSD_BICS.has(b), `${d.id}: ${b}`);
  }
  const banned = new RegExp(["h", "s", "c"].join(""), "i");
  for (const [f, src] of sources) assert.ok(!banned.test(src), `${f}: company name`);
});

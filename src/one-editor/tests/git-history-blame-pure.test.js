// Run: node --test src/one-editor/tests/git-history-blame-pure.test.js (needs the git CLI: the last test compares with real git on a temp repo)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const FILES = ["../data-workbench/js/diff/myers-sequence-diff.js", "js/core/line-diff-anchored-pure.js", "js/core/git-log-blame-pure.js"].map(src).join("\n");
const { SeqDiff, LineDiff, GitLogBlamePure: G } = new Function(FILES + "\nreturn { SeqDiff, LineDiff, GitLogBlamePure };")();
const plain = x => JSON.parse(JSON.stringify(x));

// log: { oid: [parents, text or null, author] } oldest first → io of one file "f".
function repo(log, gone = []) {
  const ids = Object.keys(log);
  return {
    commit: async oid => log[oid] && !gone.includes(oid) ? { oid, parents: log[oid][0], time: 100 + ids.indexOf(oid), when: 100 + ids.indexOf(oid), author: log[oid][2] || "A", message: oid + "\nbody" } : null,
    file: async c => log[c.oid][1] == null ? null : log[c.oid][1],
    lines: async text => G.splitLines(text),
  };
}
const who = async (io, head, o) => (await G.blame(io, head, "f", { diff: LineDiff.diff, ...o })).map(r => r.mark + r.oid);
const L = (n, p) => Array.from({ length: n }, (_, i) => p + i);

test("LineDiff: a valid edit script, also past the Myers limit", () => {
  const check = (a, b, limit) => {
    const ops = LineDiff.diff(a, b, limit);
    let i = 0, j = 0;
    for (const o of ops) { if (o.op !== "ins") assert.equal(o.a, i++); if (o.op !== "del") assert.equal(o.b, j++); if (o.op === "eq") assert.equal(a[o.a], b[o.b]); }
    assert.deepEqual([i, j], [a.length, b.length]);
    return ops;
  };
  const keep = L(500, "keep"), a = [], b = [];
  for (let i = 0; i < 500; i++) { a.push(...L(4, "old" + i + "-"), keep[i]); b.push(...L(4, "new" + i + "-"), keep[i]); }
  assert.equal(SeqDiff.diff(a, b, 1500), null);
  assert.equal(check(a, b, 1500).filter(o => o.op === "eq").length, 500);
  let x = 7;
  const r = n => (x = x * 48271 % 2147483647) % n;
  for (let k = 0; k < 200; k++) check(L(r(40), "").map(() => "w" + r(12)), L(r(40), "").map(() => "w" + r(12)), r(6));
  const none = check(L(60, "").map((_, i) => "d" + i % 3), L(60, "").map((_, i) => i % 5 ? "d" + (i * 7) % 3 : "only new"), 5);
  assert.ok(none.some(o => o.unk) && none.filter(o => o.op === "ins" && !o.unk).every(o => o.b % 5 === 0));
});

test("blame: 500 kept lines among 2,000 changed ones stay with their commit (2026-12-24 case)", async () => {
  const keep = L(500, "keep"), a = [], b = [];
  for (let i = 0; i < 500; i++) { a.push(...L(4, "old" + i + "-"), keep[i]); b.push(...L(4, "new" + i + "-"), keep[i]); }
  const rows = await who(repo({ one: [[], a.join("\n") + "\n"], two: [["one"], b.join("\n") + "\n"] }), "two");
  assert.deepEqual([rows.filter(x => x === "one").length, rows.filter(x => x === "two").length], [500, 2000]);
});

test("blame: edit, merge of two branches, delete + add again, unsure and cut history marks", async () => {
  assert.deepEqual(await who(repo({ a: [[], "1\n2\n3\n"], b: [["a"], "1\n2x\n3\n"] }), "b"), ["a", "b", "a"]);
  const merge = { base: [[], "1\n2\n3\n"], main: [["base"], "M\n1\n2\n3\n"], side: [["base"], "1\n2\n3\nS\n"], join: [["main", "side"], "M\n1\n2\n3\nS\n"] };
  assert.deepEqual(await who(repo(merge), "join"), ["main", "base", "base", "base", "side"]);
  assert.deepEqual(await who(repo({ a: [[], "1\n"], b: [["a"], null], c: [["b"], "1\n"] }), "c"), ["c"]);
  assert.deepEqual(await who(repo({ a: [[], "1\n2\n"], b: [["a"], "1\n2\n3\n"], c: [["b"], "1\n2\n3\n4\n"] }), "c", { maxDiffs: 1 }), ["^b", "^b", "^b", "c"]);
  assert.deepEqual(await who(repo({ a: [[], "1\n"], b: [["a"], "1\n2\n"] }, ["a"]), "b"), ["^b", "^b"]);
  assert.deepEqual(await who(repo({ a: [[], "1\n"], b: [["a"], "1\n2\n"] }), "b", { diff: (x, y) => y.map((_, b) => ({ op: "ins", b, unk: b === 0 })) }), ["?b", "b"]);
  assert.equal(await G.blame(repo({ a: [[], null] }), "a", "f", { diff: LineDiff.diff }), null);
});

test("walker: resumable pages, one path only, shallow end, a stop from tick", async () => {
  const log = { a: [[], "1"], b: [["a"], "1"], c: [["b"], "2"], d: [["c"], null] }, ids = r => r.commits.map(c => c.oid).join("");
  const w = await G.walker(repo(log), "d"), one = await w.next(3), two = await w.next(3);
  assert.deepEqual([ids(one), one.done, ids(two), two.done, two.shallow], ["dcb", false, "a", true, false]);
  assert.equal(ids(await (await G.walker(repo(log), "d", "f")).next(9)), "dca");
  const cut = await (await G.walker(repo(log, ["a"]), "d")).next(9);
  assert.deepEqual([ids(cut), cut.shallow], ["dcb", true]);
  await assert.rejects(w && (await G.walker(repo(log), "d")).next(9, () => { throw new Error("stop"); }), /stop/);
});

test("real git: log order, file log, changed files, blame", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oe-hist-")), env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1" };
  let t = 1700000000;
  const git = (...a) => execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@t.example", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", "-c", "core.quotepath=off", ...a], { cwd: dir, env: { ...env, GIT_AUTHOR_DATE: `${t} +0000`, GIT_COMMITTER_DATE: `${t} +0000` } }).toString();
  const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
  const commit = m => { t += 60; git("add", "-A"); git("commit", "-qm", m); };
  try {
    git("init", "-q", "-b", "main");
    put("src/a.txt", L(30, "line ").join("\n") + "\n"); put("báo cáo.txt", "x\n"); put("gone/deep/z.txt", "z\n"); commit("one");
    git("checkout", "-qb", "side"); put("src/a.txt", [...L(30, "line "), "side"].join("\n") + "\n"); commit("side");
    git("checkout", "-q", "main"); put("src/a.txt", ["top", ...L(30, "line ")].join("\n") + "\n"); fs.rmSync(path.join(dir, "gone"), { recursive: true }); put("b.bin", Buffer.from([0, 1, 2])); commit("two");
    t += 60; git("merge", "-q", "--no-ff", "-m", "join", "side");
    put("báo cáo.txt", "y\n"); commit("three"); git("tag", "-a", "v1", "-m", "tag");

    const iso = path.join(__dirname, "../../../tools/ven" + "dor/isomorphic-git-1.44.11/isomorphic-git-with-buffer.min.js"), box = globalThis;
    box.self ??= box;
    vm.runInThisContext(fs.readFileSync(iso, "utf8"));
    const P = fs.promises, at = p => path.join(dir, p), no = async () => { throw new Error("write"); };
    const adapter = { create: () => ({ readFile: async (p, o) => P.readFile(at(p), o), readdir: async p => P.readdir(at(p)), lstat: async p => P.lstat(at(p)), stat: async p => P.stat(at(p)), readlink: async p => P.readlink(at(p)), writeFile: no, mkdir: no, rmdir: no, unlink: no, symlink: no }) };
    const { GitHistory } = new Function("GitHandleFs", "VendorPaths", "GitStatusModel", "GitHead", "LocalFs", "T", "git", FILES + src("js/extras/git-history-reader.js") + "\nreturn { GitHistory };")(adapter, { load: async () => {} }, { packBytes: async () => 0, MAX_PACK_BYTES: 1 }, { MAX: 5 << 20 },
      { readText: async b => { const u = new Uint8Array(await b.arrayBuffer()); return u.includes(0) ? { binary: true } : { text: new TextDecoder().decode(u) }; } }, (s, p) => s.replace(/\{(\w+)\}/g, (m, k) => p?.[k] ?? m), box.git);
    const r = await GitHistory.open({ handle: 1, name: "t" }), head = await r.resolve("HEAD"), shas = s => s.trim().split("\n");
    assert.deepEqual((await (await G.walker(r, head.oid)).next(99)).commits.map(c => c.oid), shas(git("log", "--format=%H")));
    assert.deepEqual((await (await G.walker(r, head.oid, "src/a.txt")).next(99)).commits.map(c => c.oid), shas(git("log", "--format=%H", "--", "src/a.txt")));
    const names = async (a, b) => (await r.changes(a, b)).map(x => x.st + "\t" + x.path).sort();
    const first = await r.resolve(shas(git("rev-list", "--max-parents=0", "HEAD"))[0].slice(0, 8));
    assert.deepEqual(await names(first, head), shas(git("diff", "--no-renames", "--name-status", first.oid, "HEAD")).sort());
    assert.deepEqual(await names(null, first), ["A\tbáo cáo.txt", "A\tgone/deep/z.txt", "A\tsrc/a.txt"].sort());
    const rows = await G.blame(r, head.oid, "src/a.txt", { diff: LineDiff.diff });
    assert.deepEqual(rows.map(x => x.oid), shas(git("blame", "-l", "-s", "--root", "HEAD", "--", "src/a.txt")).map(x => x.slice(0, 40)));
    assert.deepEqual(plain((await r.refs()).map(x => [x.kind, x.name, x.oid === head.oid])), [["branch", "main", true], ["branch", "side", false], ["tag", "v1", true]]);
    assert.equal((await r.resolve("v1")).oid, head.oid);
    await assert.rejects(r.resolve("nope"), /nope/);
    const bin = (await r.changes(first, head)).find(x => x.path === "b.bin");
    assert.deepEqual(plain(await r.blob(bin.b)), { binary: true });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("review: an interrupted page loses no commit, and a replaced one stops", async () => {
  const all = Array.from({ length: 30 }, (_, i) => ({ oid: "c" + i, parents: i ? ["c" + (i - 1)] : [], time: i, author: "a", when: i, message: "" })), io = { commit: async o => all[+o.slice(1)], file: async () => null, lines: async () => [] };
  const w = await G.walker(io, "c29"), got = (await w.next(5)).commits.map(c => c.oid);
  let k = 0;
  await assert.rejects(w.next(10, async () => { if (++k === 4) throw new Error("stop"); }));
  const old = w.next(10), fresh = w.next(30);
  await assert.rejects(old, e => e.dead === true);
  got.push(...(await fresh).commits.map(c => c.oid));
  assert.deepEqual(got, all.map(c => c.oid).reverse());
});

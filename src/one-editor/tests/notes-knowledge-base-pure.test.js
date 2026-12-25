// Run: node --test src/one-editor/tests/notes-knowledge-base-pure.test.js
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const site = read("js/extras/note-site-export.js").split("const NoteSite = (")[0];
const { R, N, M, X, P } = new Function("T", [...["js/core/note-link-refs-pure.js", "js/preview/markdown-inline-parser.js", "js/preview/markdown-safe-renderer.js", "js/extras/note-index-pure.js", "js/core/my-ops-pure.js", "js/core/my-library-import-export-pure.js", "js/core/profile-backup-pure.js"].map(read), site, "return { R: NoteRefs, N: NoteScan, M: MdRender, X: NoteSitePure, P: ProfileFile };"].join("\n;\n"))((s, p) => p ? s.replace(/\{(\w+)\}/g, (m, k) => p[k] ?? m) : s);
const links = t => N.parse(t).links.map(l => [l.name, l.label, l.line]), wiki = t => M.toHtml(M.parse(t, { wiki: true }));

test("names: case, spaces, NFC and a .md ending do not matter", () => {
  assert.equal(R.key("  Sổ  Tay.MD "), "sổ tay");
  assert.equal(R.key("Sổ".normalize("NFD")), R.key("Sổ"));
  assert.deepEqual([...R.names("[[A]] [[b#x|y]] [[a\\|z]] [[]] [[__proto__]]")], ["a", "b"]);
});

test("links and tags: line of each, not in code, URLs, escapes; off without opts.wiki", () => {
  assert.deepEqual(links("one\ntwo [[B]] and [[C#Part|see]]\n\n- x\n- [[D]]\n\n> q\n> [[E]]"), [["B", "B", 2], ["C", "see", 2], ["D", "D", 5], ["E", "E", 8]]);
  assert.deepEqual(links("`[[A]]` \\[[B]] ![[C]] https://x.test/[[D\n\n```\n[[E]]\n```\n\n    [[F]]"), []);
  assert.deepEqual(links("|a|b|\n|-|-|\n|x|[[B\\|bee]]|"), [["B", "bee", 3]]);
  assert.deepEqual(N.parse("# T #head\n#một (#hai/ba) C# a#b #123 `#no` https://x.test/#frag [x](#y)").tags, [["head", 1], ["một", 2], ["hai/ba", 2]]);
  assert.equal(M.toHtml(M.parse("[[B]] #t")), "<p>[[B]] #t</p>");
  assert.equal(wiki("[[<img src=x>]]"), '<p><a href="#">&lt;img src=x&gt;</a></p>');
});

test("front matter: aliases and tags, one read-only block, body lines kept", () => {
  const t = "---\naliases: [Desk, \"Home\"]\ntags:\n  - x\n  - #y/z\n---\n# H\n[[B]]";
  assert.deepEqual(R.front(t), { lines: 6, aliases: ["Desk", "Home"], tags: ["x", "y/z"] });
  assert.deepEqual(links(t), [["B", "B", 8]]);
  assert.equal(M.parse(t, { wiki: true })[0].line, undefined);
  for (const s of ["---\n\ntext\n---\n", "---\na: b\n", "text"]) assert.equal(R.front(s).lines, 0);
});

test("open tasks only, with their line and own text", () => {
  assert.deepEqual(N.parse("- [ ] call **Ann**\n  - [ ] sub\n- [x] done\n- plain\n\n1. [ ] one").tasks, [{ text: "call Ann", line: 1 }, { text: "sub", line: 2 }, { text: "one", line: 6 }]);
});

test("Vietnamese search: without marks finds both, with marks only the exact ones", () => {
  const t = "Thanh toán bù trừ\nthanh toan\nĐơn hàng";
  assert.deepEqual([N.find(t, "thanh toan").n, N.find(t, "THANH TOÁN").n, N.find(t, "don hang").n, N.find(t.normalize("NFD"), "thanh toán").n, N.find(t, "zzz").n, N.find(t, " ").n], [2, 1, 1, 1, 0, 0]);
  assert.equal(N.find("x\n".repeat(50), "x", 5).hits.length, 5);
});

test("resolve: kept ID first, then a single name, then an alias; deleted and shared names told apart", () => {
  const has = id => ["b", "c", "d"].includes(id), by = k => ({ b: ["b"], twin: ["c", "d"] })[k] || [], al = k => ({ b: ["d"], nick: ["c"] })[k] || [];
  const q = (refs, k) => R.resolve(refs, k, has, by, al);
  assert.deepEqual([q(null, "b"), q({ b: "c" }, "b"), q({ b: "zz" }, "b"), q(null, "twin"), q(null, "nick"), q(null, "no")], [{ id: "b" }, { id: "c" }, { gone: "zz" }, { many: ["c", "d"] }, { id: "c" }, { none: true }]);
  assert.equal(R.clean({ ["__proto__x"]: 1, a: 2 }), null);
  assert.deepEqual(R.clean(JSON.parse('{"__proto__":"x","a":"id"}')), { a: "id" });
});

const note = (id, name, text, refs) => ({ id, name, refs, info: N.parse(text) });
test("graph: loops end, depth counts links both ways, every note once", () => {
  const notes = [note("a", "A", "[[B]]"), note("b", "B", "[[A]] [[C]] [[B]]"), note("c", "C", "[[D]]"), note("d", "D", ""), note("e", "E", "[[Nope]]")], { edges, bad } = N.relate(notes), ids = notes.map(n => n.id);
  assert.deepEqual([...N.near(ids, edges, "a", 1)], [["a", 0], ["b", 1]]);
  assert.deepEqual([...N.near(ids, edges, "a", 2).keys()], ["a", "b", "c"]);
  assert.equal(N.near(ids, edges, "a", 0).size, 5);
  assert.deepEqual(bad, [{ from: "e", name: "Nope", line: 1, why: "none" }]);
  const p = N.layout(40, Array.from({ length: 39 }, (_, i) => [i, i + 1]));
  assert.ok(p.flat().every(Number.isFinite));
  assert.deepEqual(p, N.layout(40, Array.from({ length: 39 }, (_, i) => [i, i + 1])));
});

test("profile merge: imported links follow their notes to new IDs, current links keep their target", () => {
  const n = (id, name, text, more) => ({ id, kind: "note", name, text, ...more });
  const cur = { meta: {}, notes: [n("a", "A", "[[B]]"), n("b", "B", "mine"), n("k", "K", "[[X]]"), n("x1", "X", "x")] };
  const inc = P.parse(JSON.stringify({ app: P.APP, version: 1, meta: {}, notes: [n("a", "A", "[[B]] v2"), n("b", "B", "theirs"), n("x2", "X", "other"), n("r", "R", "[[Old name]]", { refs: { "old name": "b" }, daily: "2026-12-24" })] }));
  const plan = P.plan(cur, inc, "keep", id => id + "-new"), at = id => plan.notes.find(x => x.id === id);
  assert.deepEqual([at("a-new").refs, at("r").refs, at("r").daily], [{ b: "b-new" }, { "old name": "b-new" }, "2026-12-24"]);
  assert.deepEqual(at("k").refs, { x: "x1" });
  assert.equal(at("a"), undefined);
  assert.equal(P.plan(cur, inc, "replace").notes.find(x => x.id === "a").refs.b, "b");
});

test("site: internal links, headings, missing list; a note left out leaks no title, even in code or a label", () => {
  const notes = [{ id: "1", name: "Sổ tay", text: "---\ntags: private\n---\n# Đầu mục\n[[B#Phần Hai]] [[Nope]] [[Secret plan|the plan]] `[[Secret plan]]`\n<script>x</script> [j](javascript:alert(1)) ![p](https://x.test/p.png)" }, { id: "2", name: "B", text: "## Phần Hai\n[[Sổ tay]]" }];
  const ids = { b: { id: "2" }, "sổ tay": { id: "1" }, "secret plan": { id: "9" } }, w = { title: "Site", menu: "Menu", missing: "Missing", left: n => n + " left", lost: "(left out)", none: "none", lang: "vi" };
  const r = X.build(notes, (_id, k) => ids[k] || { none: true }, w), all = r.files.map(f => f.text).join("");
  assert.deepEqual(r.files.map(f => f.name), ["index.html", "001-so-tay.html", "002-b.html"]);
  assert.ok(r.files[1].text.includes('href="002-b.html#ph%E1%BA%A7n-hai"') && r.files[2].text.includes('<h2 id="phần-hai">'));
  assert.deepEqual(all.match(/.{30}(Secret|the plan|private|<script|javascript:|src=).{10}/g), null);
  assert.ok(!/Secret|the plan|private|<script|javascript:|src=/.test(all) && /img-src data:/.test(all));
  assert.deepEqual([r.left, r.missing.length, /Nope ← <a href="001/.test(r.files[0].text)], [2, 1, true]);
});

test("profile merge: a renamed note and an alias taken over by a new note keep the links they had", () => {
  const n = (id, name, text) => ({ id, kind: "note", name, text }), file = notes => P.parse(JSON.stringify({ app: P.APP, version: 1, meta: {}, notes }));
  const cur = { meta: {}, notes: [n("k", "K", "[[B]] [[SBX]]"), n("b", "B", "one"), n("s", "Sandbox", "---\naliases: [SBX]\n---\nx")] };
  const at = (plan, id) => plan.notes.find(x => x.id === id);
  assert.equal(at(P.plan(cur, file([n("b", "C", "two")]), "replace"), "k").refs.b, "b");
  assert.equal(at(P.plan(cur, file([n("z", "SBX", "new")]), "keep"), "k").refs.sbx, "s");
  const inc = file([n("q", "Q", "[[SBX]]"), n("w", "Box", "---\naliases: [SBX]\n---\ny")]);
  assert.equal(at(P.plan({ meta: {}, notes: [n("z", "SBX", "mine")] }, inc, "keep"), "q").refs.sbx, "w");
});

test("site: a note in a code language is shown as is, a left-out title still replaced", () => {
  const r = X.build([{ id: "1", name: "Query", code: true, text: "# not a heading\nSELECT a_b_c * 2 -- [[Secret plan]] <x>" }], () => ({ id: "9" }), { title: "S", menu: "M", missing: "-", left: n => n, lost: "(left out)", none: "none", lang: "vi" });
  assert.ok(r.files[1].text.includes("<pre><code># not a heading\nSELECT a_b_c * 2 -- (left out) &lt;x&gt;</code></pre>"), r.files[1].text.slice(-300));
});

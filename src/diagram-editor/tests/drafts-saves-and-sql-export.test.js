// Run: node --test src/diagram-editor/tests/drafts-saves-and-sql-export.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const memory = data => ({ get: (k, d) => k in data ? structuredClone(data[k]) : d, set: (k, v) => { data[k] = structuredClone(v); return true; }, del: k => { delete data[k]; } });
// Each call is one browser tab: its own modules over the same storage.
const tab = () => vm.runInContext(`${read("js/core/version-history.js")}\n${read("js/core/draft-store.js")}\n;({ DraftStore, VersionHistory })`, vm.createContext({ Date, Map }));
const FIRST = { code: "sample", config: "{}" };

test("drafts: closing an untouched tab does not overwrite newer work of another tab", () => {
  const data = {}, store = memory(data), a = tab(), b = tab();
  a.DraftStore.load("m", store, FIRST); a.DraftStore.save("m", store, "old", "{}");
  b.DraftStore.load("m", store, FIRST); b.DraftStore.save("m", store, "new work", "{}");
  assert.equal(a.DraftStore.save("m", store, "old", "{}"), "same");
  assert.equal(data.draft.code, "new work");
});

test("drafts: when both tabs edited, the other tab's draft moves to the history", () => {
  const data = {}, store = memory(data), a = tab(), b = tab();
  a.DraftStore.load("m", store, FIRST); b.DraftStore.load("m", store, FIRST);
  b.DraftStore.save("m", store, "from B", "{}");
  assert.equal(a.DraftStore.save("m", store, "from A", "{}"), "kept");
  assert.equal(a.DraftStore.save("m", store, "from A 2", "{}"), "ok");
  assert.equal(data.draft.code, "from A 2");
  assert.deepEqual(data.history.map(h => h.code), ["from B"]);
});

test("backup import: keeps newer local copies and counts what does not fit", () => {
  const ctx = vm.createContext({});
  const merge = vm.runInContext(`${read("js/ui/history-dialog.js")}\n;mergeSaved`, ctx), item = (id, t) => ({ id, name: id, t, payload: { text: id + t } });
  const r = merge([item("a", 5), item("b", 1)], [item("a", 2), item("b", 9), item("c", 3), item("d", 4), null], 3);
  assert.deepEqual([...r.list.map(x => x.payload.text)], ["b9", "a5", "c3"]);
  assert.deepEqual([r.added, r.full], [1, 1]);
});

test("saved list: a full list asks before the oldest save is deleted", () => {
  const data = { saved: Array.from({ length: 30 }, (_, i) => ({ id: "s" + i, name: "n" + i, t: 100 - i, payload: { text: "x" } })) }, asked = [];
  let answer = false;
  const el = () => ({ value: "" }), saveBtn = el();
  const ctx = vm.createContext({ T: (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]), I18n: { lang: "vi" }, Date, prompt: () => "mới", confirm: m => { asked.push(m); return answer; } });
  const Saved = vm.runInContext(`${read("../data-workbench/js/core/saved-sessions-local-storage.js")}\n;SavedSessions`, ctx);
  Saved({ select: el(), saveBtn, delBtn: el(), store: memory(data), snapshot: () => ({ text: "y" }), open() {}, note() {} });
  saveBtn.onclick();
  assert.match(asked[0], /n29/); assert.equal(data.saved[29].name, "n29");
  answer = true; saveBtn.onclick();
  assert.equal(data.saved.length, 30); assert.equal(data.saved[0].name, "mới"); assert.equal(data.saved[29].name, "n28");
});

const sqlCtx = vm.createContext({ T: s => s, TextEncoder, TextDecoder });
vm.runInContext(fs.readFileSync(path.join(root, "../../tools/vendor/dbml-parse-11.0.0.min.js"), "utf8"), sqlCtx);
vm.runInContext(["tokenizer", "column-parser", "script-parser", "to-dbml"].map(n => read(`../one-editor/js/core/sql-ddl-${n}-pure.js`)).join("\n") + read("js/core/dbml-sql-converter.js") + ";globalThis.DbmlSql = DbmlSql;", sqlCtx);
function db(code) {
  const { DbmlParse: P } = sqlCtx, layout = new P.MemoryProjectLayout();
  layout.setSource(P.DEFAULT_ENTRY, code);
  return new P.Compiler(layout).interpretFile(P.DEFAULT_ENTRY).getValue();
}

test("DBML → SQL: many-to-many becomes a junction table, notes become comments", () => {
  const schema = db("Table student {\n id bigint [pk, increment, note: 'Mã \\'SV\\'']\n Note: 'Sinh viên'\n}\nTable course {\n code varchar(9) [pk]\n}\nRef: student.id <> course.code");
  const pg = sqlCtx.DbmlSql.toSql(schema, "postgres");
  assert.match(pg, /CREATE TABLE "student_course" \(\n  "student_id" bigint NOT NULL,\n  "course_code" varchar\(9\) NOT NULL,\n  PRIMARY KEY \("student_id", "course_code"\),\n  FOREIGN KEY \("student_id"\) REFERENCES "student" \("id"\),\n  FOREIGN KEY \("course_code"\) REFERENCES "course" \("code"\)\n\);/);
  assert.doesNotMatch(pg, /ALTER TABLE/);
  assert.match(pg, /COMMENT ON COLUMN "student"\."id" IS 'Mã ''SV''';/);
  assert.match(pg, /COMMENT ON TABLE "student" IS 'Sinh viên';/);
  assert.match(sqlCtx.DbmlSql.toSql(schema, "mysql"), /COMMENT 'Mã ''SV'''\n\) COMMENT='Sinh viên';/);
  assert.match(sqlCtx.DbmlSql.toSql(schema, "mssql"), /@value=N'Sinh viên', @level0type=N'SCHEMA', @level0name=N'dbo', @level1type=N'TABLE', @level1name=N'student';/);
});

test("DBML → SQL → DBML keeps tables and relationships in every dialect", () => {
  const src = "Table a {\n id int [pk]\n}\nTable b {\n id int [pk]\n a_id int [not null]\n}\nRef: b.a_id > a.id [delete: cascade]\nRef: a.id <> b.id";
  for (const d of ["postgres", "mysql", "mssql"]) {
    const r = sqlCtx.DbmlSql.importSql(sqlCtx.DbmlSql.toSql(db(src), d));
    assert.deepEqual([r.tables, r.refs, r.skipped.length], [3, 3, 0], d);
  }
});

test("DBML → SQL: key width, serial junction columns, backslashes and actions of <>", () => {
  const my = sqlCtx.DbmlSql.importSql("CREATE TABLE `u` (`id` bigint unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY); CREATE TABLE `p` (`u` bigint unsigned, FOREIGN KEY (`u`) REFERENCES `u` (`id`));").dbml;
  assert.match(sqlCtx.DbmlSql.toSql(db(my), "mysql"), /`id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY[\s\S]*`u` bigint unsigned/);
  assert.match(sqlCtx.DbmlSql.toSql(db("Table a {\n id smallint [pk, increment, note: 'C:\\\\']\n}"), "mssql"), /SMALLINT IDENTITY/);
  assert.match(sqlCtx.DbmlSql.toSql(db("Table a {\n id int [pk, note: 'C:\\\\']\n}"), "mysql"), /COMMENT 'C:\\\\'/);
  const j = sqlCtx.DbmlSql.toSql(db("Table a {\n id bigserial [pk]\n}\nTable b {\n id serial [pk]\n}\nRef: a.id <> b.id [delete: cascade]"), "mysql");
  assert.match(j, /`a_id` bigint NOT NULL,\n  `b_id` int NOT NULL/); assert.equal(j.match(/ON DELETE CASCADE/g).length, 2);
});

test("drafts: nothing is overwritten when the history has no room, and the unsaved text survives a switch", () => {
  const data = {}, store = memory(data), a = tab(), b = tab(), full = { ...store, set: (k, v) => k !== "history" && store.set(k, v) };
  a.DraftStore.load("m", store, FIRST); b.DraftStore.load("m", store, FIRST);
  b.DraftStore.save("m", store, "from B", "{}");
  assert.equal(a.DraftStore.save("m", full, "from A", "{}"), "fail");
  assert.equal(data.draft.code, "from B");
  assert.equal(a.DraftStore.load("m", store, FIRST).code, "from A");
  assert.equal(a.DraftStore.save("m", store, "from A", "{}"), "ok");
});

test("drafts: two tabs edited in turns keep one history entry each", async () => {
  const data = {}, store = memory(data), a = tab(), b = tab();
  a.DraftStore.load("m", store, FIRST); b.DraftStore.load("m", store, FIRST);
  for (let i = 0; i < 6; i++) for (const [t, n] of [[a, "A"], [b, "B"]]) { t.DraftStore.save("m", store, n + i, "{}"); await new Promise(ok => setTimeout(ok, 2)); }
  assert.deepEqual(data.history.map(h => h.code), ["A5", "B4"]);
});

// Baseline regression test pinning TableCmp's exact default behavior BEFORE phase 05 edits.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const oeCmp = fs.readFileSync(path.resolve(__dirname, "../../one-editor/js/extras/table-compare-by-key-pure.js"), "utf8");
const ctx = vm.createContext({ console });
vm.runInContext(oeCmp + "\n;globalThis.TableCmp = TableCmp;", ctx);
const T = ctx.TableCmp;
const eq = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test("TableCmp baseline: default options produce exact legacy result shape and counts", () => {
  const L = { cols: ["id", "price", "code", "note"], rows: [["1", "42.10", "00501", "a"], ["2", "10", "00502", "b"], ["3", "5", "00503", "c"]] };
  const R = { cols: ["id", "price", "code", "note"], rows: [["1", "42.1", "00501", "a"], ["2", "10", "502", "b"], ["4", "9", "00504", "d"]] };
  const o = T.clean({ keys: ["id"] });
  const res = T.compare(L, R, o);
  eq(res.kind, [0, 1, 2, 3]);
  eq(res.stats, { same: 1, diff: 1, left: 1, right: 1, pairs: 2, rowsL: 3, rowsR: 3, nullL: 0, nullR: 0, dupL: 0, dupR: 0 });
  eq(res.cmp, ["price", "code", "note"]);
  eq(res.diff, { 1: [1] });
  const csv = T.csvTable(L, R, res, o, T.order(res, "all"));
  eq(csv.cols, ["_status", "id", "price (L)", "price (R)", "code (L)", "code (R)", "note (L)", "note (R)"]);
  eq(csv.rows.map(r => r[0]), ["same", "diff", "left_only", "right_only"]);
});

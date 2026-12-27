const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./load-home-modules.js");
const { FEATURES_OTHER, FeatureSearch } = load(["js/data/feature-list-other-tools.js", "js/model/feature-search.js"], ["FEATURES_OTHER", "FeatureSearch"]);

test("find multi-source FIX logs in both languages", () => {
  const tools = Object.fromEntries(Object.keys(FEATURES_OTHER).map(id => [id, { vi: id, en: id, words: "" }]));
  const entries = FeatureSearch.build([FEATURES_OTHER], tools);
  for (const q of ["gộp log FIX nhiều nguồn", "merge FIX logs"]) {
    const hit = FeatureSearch.search(entries, q)[0];
    assert.deepEqual([hit.tool, hit.demo], ["fix-message-parser", "two-logs"]);
  }
});

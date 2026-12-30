// Run: node --test src/home-page/tests/home-state.test.js — saved choices survive broken data, unknown tools, blocked storage and a second tab.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, plain } = require("./load-home-modules.js");
const { HomeState } = load(["js/model/home-state.js"], ["HomeState"]);

const IDS = ["a", "b"];
const fakeStore = (v = null) => ({ v, getItem() { return this.v; }, setItem(k, x) { this.v = x; } });

test("read keeps only known tools and the right types", () => {
  const cases = [null, "", "{", "[]", "1", '"x"', "null", '{"pins":"a","seen":[1]}', '{"pins":{"0":"a"},"seen":5}'];
  for (const c of cases) assert.deepEqual(plain(HomeState.create(IDS, () => fakeStore(c)).read()).pins, [], String(c));
  const s = plain(HomeState.create(IDS, () => fakeStore('{"pins":["a","zzz","a",3],"seen":{"a":5,"b":"x","zzz":1}}')).read());
  assert.deepEqual([s.pins, s.seen], [["a"], { a: 5 }]);
});

test("view and intro choices: only the known values, absent until chosen", () => {
  const read = v => plain(HomeState.create(IDS, () => fakeStore(JSON.stringify(v))).read());
  assert.deepEqual(read({ view: "compact", facts: false }), { pins: [], seen: {}, view: "compact", facts: false });
  assert.deepEqual(read({ view: "tiny", facts: "yes" }), { pins: [], seen: {} });
});

test("two tabs: a write starts from what the other tab saved", () => {
  const store = fakeStore(), one = HomeState.create(IDS, () => store), two = HomeState.create(IDS, () => store);
  one.read(); two.read();
  one.update(s => { s.pins.push("a"); });
  two.update(s => { s.seen.b = 7; });
  assert.deepEqual([plain(one.read()).pins, plain(one.read()).seen], [["a"], { b: 7 }]);
});

test("blocked storage: choices last until reload, nothing throws", () => {
  const s = HomeState.create(IDS, () => { throw new Error("blocked"); });
  s.update(x => { x.pins.push("b"); });
  assert.deepEqual(plain(s.read()).pins, ["b"]);
});

test("pinOps, recentOps and backup timestamps are sanitized, deduplicated and capped", () => {
  const store = fakeStore();
  const s = HomeState.create(IDS, () => store);
  s.update(x => {
    x.pinOps = ["bad", "a|?1", "a|?1|m1", "a|?1|m1", "b|?2|m2", "c|?3|m3", "d|?4|m4", "e|?5|m5", "f|?6|m6", "g|?7|m7", "h|?8|m8", "i|?9|m9"];
    x.recentOps = [["a|?1|m1", 10], ["b|?2|m2", 30], ["a|?1|m1", 20], ["bad", 50], ["a|?1", 60], ["c|?3|m3", 40], ["d|?4|m4", 5], ["e|?5|m5", 15], ["f|?6|m6", 25], ["g|?7|m7", 35]];
    x.backupAt = 123456;
    x.backupSnooze = -5;
  });
  const r = plain(s.read());
  assert.equal(r.pinOps.length, HomeState.MAX_PIN_OPS);
  assert.ok(!r.pinOps.includes("a|?1"));
  assert.equal(r.recentOps.length, HomeState.MAX_RECENT_OPS);
  assert.equal(r.recentOps[0][0], "c|?3|m3");
  assert.equal(r.backupAt, 123456);
  assert.equal(r.backupSnooze, undefined);
});

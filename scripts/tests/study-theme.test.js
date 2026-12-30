const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function makeEnv(initial = {}, prefersDark = false) {
  const store = new Map(Object.entries(initial));
  const listeners = [];
  const dataset = {};
  const sandbox = {
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: k => { store.delete(k); }
    },
    matchMedia: () => ({ matches: prefersDark }),
    document: { documentElement: { dataset }, getElementById: () => null },
    window: { addEventListener: (ev, fn) => listeners.push([ev, fn]) }
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-theme.js"), "utf8"), sandbox, { filename: "study-theme.js" });
  const StudyTheme = vm.runInNewContext("StudyTheme", sandbox);
  return { StudyTheme, store, dataset, listeners };
}

describe("StudyTheme", () => {
  it("ưu tiên study.hub.theme, migrate từ legacyKey, fallback web_tool.theme", () => {
    const a = makeEnv({ "study.game.theme": "dark" });
    assert.equal(a.StudyTheme.resolve("study.game.theme"), "dark");
    assert.equal(a.store.get("study.hub.theme"), "dark");

    const b = makeEnv({ "web_tool.theme": "dark" });
    assert.equal(b.StudyTheme.resolve(), "dark");
    assert.equal(b.store.has("study.hub.theme"), false);

    const c = makeEnv({ "study.hub.theme": "light", "web_tool.theme": "dark" });
    assert.equal(c.StudyTheme.resolve(), "light");
  });

  it("toggle đổi sáng/tối, lưu study.hub.theme và đồng bộ qua sự kiện storage", () => {
    const btn = { textContent: "", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
    const env = makeEnv({}, false);
    env.StudyTheme.init(btn);
    assert.equal(btn.textContent, "🌙 Tối");
    btn.onclick();
    assert.equal(env.dataset.theme, "dark");
    assert.equal(env.store.get("study.hub.theme"), "dark");
    assert.equal(btn.textContent, "☀ Sáng");

    // Tab khác đổi về light
    env.store.set("study.hub.theme", "light");
    for (const [ev, fn] of env.listeners) if (ev === "storage") fn({ key: "study.hub.theme" });
    assert.equal(env.dataset.theme, "light");
    assert.equal(btn.textContent, "🌙 Tối");
  });

  it("bỏ qua giá trị lạ trong localStorage", () => {
    const env = makeEnv({ "study.hub.theme": "neon", "web_tool.theme": "invalid" }, true);
    assert.equal(env.StudyTheme.resolve(), "");
    assert.equal(env.StudyTheme.isDark(""), true);
  });
});

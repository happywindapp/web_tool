// Run: node --test src/one-editor/tests/blob-worker-host-signal.test.js — BlobWorker.call signal: a stopped dialog rejects its own call, the worker ends only when nothing else waits.
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path"), vm = require("vm");

function load() {
  const workers = [];
  class FakeWorker {
    constructor() { this.sent = []; this.dead = false; workers.push(this); }
    postMessage(m) { this.sent.push(m); }
    terminate() { this.dead = true; }
    reply(id, result) { this.onmessage({ data: { id, result } }); }
  }
  const ctx = vm.createContext({
    Worker: FakeWorker, Blob: class {}, URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} }, AbortController, setTimeout, clearTimeout,
    T: s => s, VendorPaths: { load: async () => {}, PATHS: {} }, OEWorkerLibs: {},
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/core/blob-worker-host.js"), "utf8") + "\n;globalThis.BlobWorker = BlobWorker;", ctx);
  return { BW: ctx.BlobWorker, workers };
}

test("BlobWorker signal: stop own call only while another waits; stop the worker when it was the only one", async () => {
  const { BW, workers } = load(), bw = BW.create({ libs: [], code: () => "" });
  const other = bw.call("save", {}), mine = new AbortController(), job = bw.call("nup", {}, { signal: mine.signal });
  await new Promise(r => setTimeout(r, 0));
  const w = workers[0];
  mine.abort();
  await assert.rejects(job, e => e.stopped === true);
  assert.equal(w.dead, false, "another call still waits ⇒ worker kept");
  w.reply(w.sent[0].id, "saved");
  assert.equal(await other, "saved");
  w.reply(w.sent[1].id, "late");
  assert.equal(bw.busy, false, "a late answer for the stopped call is dropped");

  const solo = new AbortController(), alone = bw.call("nup", {}, { signal: solo.signal });
  await new Promise(r => setTimeout(r, 0));
  solo.abort();
  await assert.rejects(alone, e => e.stopped === true);
  assert.equal(w.dead, true, "only call ⇒ worker terminated (frees CPU)");
  await assert.rejects(bw.call("nup", {}, { signal: solo.signal }), e => e.stopped === true, "already stopped ⇒ not sent");
});

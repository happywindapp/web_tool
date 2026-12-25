// Runs a recipe over many files, one after the other, in a Blob Worker holding its own copy of the recipe modules (recipeWorkerScope in the bundle template): a file that hangs is cut off after its time limit, the next one gets a fresh worker.
const RecipeWorker = (() => {
  const TIMEOUT = 30000;
  let worker = null, lang = "";

  // English texts of the messages inside the worker's modules.
  function dict(src) {
    if (I18n.lang === "vi") return {};
    const out = {};
    for (const m of src.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g)) {
      const raw = m[1] !== undefined ? m[1] : m[2].replace(/\\'/g, "'").replace(/(^|[^\\])"/g, '$1\\"');
      if (!/[^\x00-\x7f]/.test(raw)) continue;
      let k;
      try { k = JSON.parse('"' + raw + '"'); } catch { continue; }
      if (I18n.has(k)) out[k] = I18n.t(k);
    }
    // A quote inside a regex literal shifts the pairs above until the end of its line.
    for (const m of src.matchAll(/(?:T\(|label: )("(?:[^"\\\n]|\\.)*")/g)) { let k; try { k = JSON.parse(m[1]); } catch { continue; } if (I18n.has(k)) out[k] = I18n.t(k); }
    return out;
  }
  function code() {
    const src = String(recipeWorkerScope);
    return "const DICT = " + JSON.stringify(dict(src)) + ", LANG = " + JSON.stringify(I18n.lang) + ";\nconst T = (k, p) => { const s = Object.hasOwn(DICT, k) ? DICT[k] : k; return p ? s.replace(/\\{(\\w+)\\}/g, (m, x) => x in p ? String(p[x]) : m) : s; };\nconst I18n = { lang: LANG, num: n => (+n).toLocaleString(LANG === \"vi\" ? \"vi-VN\" : \"en-US\"), t: T, has: k => Object.hasOwn(DICT, k), onChange() {}, add() {} };\n"
      + "const M = (" + src + ")(T, I18n);\nconst HANDLERS = { async run(d) { const r = await M.RecipeRun.run(d.bytes, d.steps, undefined, true, { inner: d.inner }); if (r.error) return { error: r.error.message, step: r.error.i }; const out = M.RecipeOps.bytes(r.raw); return { bytes: out }; } };";
  }
  function w() {
    if (lang !== I18n.lang) { worker?.stop(); worker = null; lang = I18n.lang; }
    return worker ??= BlobWorker.create({ libs: [], code });
  }

  // → { bytes } | { error, step }; throws only when stopped.
  async function run(bytes, steps, inner = false) {
    try { return await w().call("run", { bytes, steps, inner }, { timeout: TIMEOUT }); }
    catch (e) { if (e.stopped) throw e; return { error: e.message, step: -1 }; }
  }
  return { run, stop: () => worker?.stop() };
})();

const RecipeBatchRun = (() => {
  const L = RecipeBatch.LIMITS, stepName = (steps, i) => i >= 0 && steps[i] ? i + 1 + ". " + RecipeRun.label(steps[i]) : T("đọc file / chạy");

  // Built-in steps go to the worker, which shares this page's storage; steps of the user's own code only ever go to the sandbox.
  async function chain(bytes, steps) {
    for (let i = 0, j; i < steps.length; i = j) {
      const own = steps[i].op === "my-op";
      for (j = i + 1; !own && j < steps.length && steps[j].op !== "my-op";) j++;
      if (own) { try { bytes = RecipeOps.bytes(await MyOpsUse.step(RecipeOps.text(bytes), steps[i].args)); } catch (e) { if (e.stopped) throw e; return { error: e.message, step: i }; } continue; }
      const r = await RecipeWorker.run(bytes, steps.slice(i, j), i > 0);
      if (r.error !== undefined) return { error: r.error, step: r.step < 0 ? -1 : r.step + i };
      bytes = r.bytes;
    }
    return { bytes };
  }

  // One file → a result row; blob holds the output.
  async function one(x, steps) {
    if (x.size > L.fileBytes) return { ok: false, step: T("đọc file / chạy"), error: T("lớn hơn {mb} MB", { mb: L.fileBytes / 1048576 }) };
    let bytes;
    try { bytes = await x.read(); } catch (e) { return { ok: false, step: T("đọc file / chạy"), error: e.message }; }
    if (bytes.length > L.fileBytes) return { ok: false, step: T("đọc file / chạy"), error: T("lớn hơn {mb} MB", { mb: L.fileBytes / 1048576 }) };
    const r = await chain(bytes, steps);
    return r.error !== undefined ? { ok: false, step: stepName(steps, r.step), error: r.error } : { ok: true, bytes: r.bytes.length, blob: new Blob([r.bytes]) };
  }

  // which: indexes to run. Stopping throws and leaves results untouched for files that did not finish.
  async function all(items, steps, results, which, progress, stopped) {
    let total = results.reduce((s, r, i) => s + (r?.ok && !which.includes(i) ? r.bytes : 0), 0), n = 0;
    for (const i of which) {
      if (stopped()) return false;
      let r;
      try { r = await one(items[i], steps); } catch (e) { if (e.stopped) return false; throw e; }
      if (stopped()) return false;
      if (r.ok && total + r.bytes > L.totalBytes) r = { ok: false, step: T("đọc file / chạy"), error: T("tổng kết quả vượt {mb} MB — chạy ít file hơn mỗi lần", { mb: L.totalBytes / 1048576 }) };
      if (r.ok) total += r.bytes;
      results[i] = r;
      progress(++n, which.length);
    }
    return true;
  }

  // Downloads one ZIP, or several when the results pass the size of one part; each carries the report.
  async function save(items, results, ext, base) {
    const p = RecipeBatch.pack(items, results, ext), report = new TextEncoder().encode("\ufeff" + p.report);
    if (!p.ok) { Dom.download(new Blob([report]), base + "-report.csv", "text/csv"); return p; }
    for (const [k, part] of p.parts.entries()) {
      const list = [{ name: "_report.csv", data: report }];
      for (const f of part) list.push({ name: f.name, data: new Uint8Array(await results[f.index].blob.arrayBuffer()) });
      Dom.download(await Zip.create(list), base + (p.parts.length > 1 ? "-" + (k + 1) : "") + ".zip", "application/zip");
    }
    return p;
  }
  return { one, all, save, stepName };
})();

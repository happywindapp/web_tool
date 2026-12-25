// "Run on many files" of a recipe: pick tabs / the open folder / files, tick, preview up to 3, run with progress and Stop, retry the failed ones, download a ZIP with a report. Nothing is written to the source folder.
const RecipeBatchDialog = (() => {
  const { mk, button } = PowerUi, L = RecipeBatch.LIMITS, HEAD = 400;
  const size = n => n < 1024 ? n + " B" : I18n.num(Math.round(n / 102.4) / 10) + " KB";
  const bytesOf = async f => new Uint8Array(await f.arrayBuffer());

  const fromTabs = () => Docs.list().filter(d => !Docs.isList(d) && !["clone", "output"].includes(d.kind) && !d.hex && !d.big && !d.crypt && !d.sealed && !PreviewPane.isPreview(d))
    .map(d => ({ path: d.name, size: new Blob([Docs.text(d)]).size, read: async () => { if (!Docs.get(d.id)) throw new Error(T("tab đã đóng")); await PowerUi.fresh(d); return new TextEncoder().encode(Docs.text(d)); }, stale: d.stale }));
  const fromFiles = list => [...list].map(f => ({ path: f.webkitRelativePath || f.name, size: f.size, read: () => bytesOf(f) }));
  // The folder open in the Explorer; .git, node_modules… are left out like in Find in files.
  async function fromFolder(skipped) {
    const root = Explorer.root(), out = [];
    if (!root) throw new Error(T("Chưa mở folder nào trong Explorer."));
    if (root.remote) throw new Error(T("Folder từ link Drive / OneDrive chưa chạy hàng loạt được."));
    const walk = async (node, rel) => {
      for (const k of await node.list()) {
        if (out.length >= L.files) { skipped.push([rel, T("quá {n} file", { n: I18n.num(L.files) })]); return; }
        const path = rel + k.name;
        if (k.dir) { if (FindCore.skipDir(k.name, false)) skipped.push([path + "/", T("folder kỹ thuật")]); else await walk(k, path + "/"); continue; }
        try { const { file } = await k.read(); out.push({ path, size: file.size, read: async () => bytesOf((await k.read()).file) }); } catch (e) { skipped.push([path, e.message]); }
      }
    };
    await walk(root, "");
    return out;
  }

  function open(steps, name) {
    const live = steps.filter(s => s.on);
    if (!live.length) { StatusBar.msg(T("Recipe chưa có bước nào đang bật."), "warn"); return; }
    const dlg = mk("dialog", "qp rb-dlg", null, { "aria-label": T("Chạy recipe cho nhiều file") });
    let items = [], results = [], off = new Set(), skipped = [], running = false, stop = false, token = 0;
    const head = mk("div", "rpv-head"), pickers = mk("div", "wst-acts"), opts = mk("div", "tpl-opts"), status = mk("p", "rpv-status", "", { role: "status" }), list = mk("div", "rpv-list rb-list"), foot = mk("div", "rpv-foot");
    const filter = mk("input", "", null, { type: "text", placeholder: "json, log", spellcheck: false }), ext = mk("input", "", null, { type: "text", placeholder: "csv", value: live.at(-1).op === "csv" ? "csv" : "", spellcheck: false }), bar = mk("progress", "rb-bar", null, { max: 1, value: 0, hidden: true });
    const file = mk("input", "", null, { type: "file", multiple: true, hidden: true }), dir = mk("input", "", null, { type: "file", hidden: true });
    dir.webkitdirectory = true;
    const say = (t, bad) => { status.textContent = t; status.classList.toggle("bad", !!bad); };
    const exts = () => filter.value.toLowerCase().split(/[\s,;]+/).map(x => x.replace(/^\*?\./, "")).filter(Boolean);
    const wanted = x => { const e = exts(); return !e.length || e.some(y => x.path.toLowerCase().endsWith("." + y)); };
    const chosen = () => items.map((x, i) => i).filter(i => !off.has(i) && wanted(items[i]));
    const failed = () => chosen().filter(i => results[i]?.ok === false), passed = () => chosen().filter(i => results[i]?.ok);

    const load = fn => async () => {
      const my = ++token;
      say(T("Đang đọc danh sách file…"));
      try {
        const drop = [], got = await fn(drop);
        if (my !== token || running) return;
        items = got.slice(0, L.files);
        skipped = got.length > L.files ? [...drop, ["…", T("quá {n} file", { n: I18n.num(L.files) })]] : drop;
        results = [];
        off = new Set();
        draw();
      } catch (e) { if (my === token) say(e.message, true); }
    };
    const src = [button(T("Các tab đang mở"), load(async () => fromTabs())), button(T("Folder đang mở"), load(fromFolder)), button(T("Chọn file…"), () => file.click()), button(T("Chọn folder…"), () => dir.click())];
    file.onchange = () => { const f = [...file.files]; file.value = ""; load(async () => fromFiles(f))(); };
    dir.onchange = () => { const f = [...dir.files]; dir.value = ""; load(async () => fromFiles(f))(); };
    pickers.append(...src);
    head.append(mk("b", "", T("Chạy recipe cho nhiều file")), mk("span", "rpv-hint", live.map(RecipeRun.label).join(" → ")));
    const fl = mk("label", "sql-f"), xl = mk("label", "sql-f");
    fl.append(T("Chỉ đuôi file") + " ", filter);
    xl.append(T("Đuôi file kết quả (trống = giữ nguyên)") + " ", ext);
    opts.append(fl, xl);
    filter.oninput = Dom.debounce(draw, 200);

    const prev = button(T("👁 Thử ≤ 3 file"), preview), go = button(T("▶ Chạy"), () => run(chosen())), halt = button(T("■ Dừng"), () => { stop = true; RecipeWorker.stop(); MyOpsRunner.stop(); }), again = button("", () => run(failed())), zip = button(T("⬇ ZIP"), save), shut = button(T("Đóng"), () => dlg.close());
    go.className = "main";
    foot.append(prev, go, halt, again, zip, mk("span", "rpv-hint", T("Chỉ tải xuống file kết quả — không ghi vào folder nguồn.")), shut);
    dlg.append(head, pickers, opts, status, bar, list, foot, file, dir);

    function buttons() {
      const n = chosen().length, bad = failed().length;
      [...src, filter, prev, go, again, zip].forEach(b => { b.disabled = running; });
      halt.disabled = !running;
      prev.disabled ||= !n;
      go.disabled ||= !n;
      go.textContent = T("▶ Chạy {n} file", { n: I18n.num(n) });
      again.hidden = !bad;
      again.textContent = T("↻ Chạy lại {n} file lỗi", { n: I18n.num(bad) });
      zip.disabled ||= !failed().length && !passed().length;
    }
    function line(i) {
      const x = items[i], r = results[i], l = mk("label", "rb-row" + (r && !r.ok ? " bad" : "")), c = mk("input", "", null, { type: "checkbox", checked: !off.has(i), disabled: running });
      c.onchange = () => { if (c.checked) off.delete(i); else off.add(i); buttons(); };
      l.append(c, mk("span", "rb-path", x.path), mk("small", "", size(x.size)), mk("span", "rb-state", r ? r.ok ? "✔ " + size(r.bytes) : "✖ " + r.step + " — " + RecipeBatch.reason(r.error) : x.size > L.fileBytes ? "⚠ " + T("lớn hơn {mb} MB", { mb: L.fileBytes / 1048576 }) : ""));
      return l;
    }
    // Failed files first, so they are seen without scrolling.
    function draw() {
      const shown = items.map((x, i) => i).filter(i => wanted(items[i])).sort((a, b) => (results[b]?.ok === false) - (results[a]?.ok === false) || a - b);
      list.replaceChildren(...(skipped.length ? [box(T("{n} mục bị loại", { n: I18n.num(skipped.length) }), skipped.slice(0, 200).map(([p, w]) => mk("div", "rb-skip", p + " — " + w)))] : []));
      PowerUi.appendSliced(list, shown, line, list, 200);
      if (!running) say(items.length ? T("{n} file, {size}.", { n: I18n.num(shown.length), size: size(shown.reduce((s, i) => s + items[i].size, 0)) }) + (results.some(Boolean) ? " " + T("Xong {ok}, lỗi {bad}.", { ok: I18n.num(passed().length), bad: I18n.num(failed().length) }) : "") : T("Chọn nguồn file ở trên."));
      buttons();
    }
    const box = (title, kids) => { const d = mk("details", "dg-table"); d.append(mk("summary", "", title), ...kids); return d; };

    async function preview() {
      if (!(await MyOpsUse.agreeSteps(live))) return;
      running = true; stop = false;
      buttons();
      const out = [], dec = new TextDecoder();
      try {
        for (const x of RecipeBatch.samples(chosen().map(i => items[i]))) {
          say(T("Đang thử {name}…", { name: x.path }));
          const r = await RecipeBatchRun.one(x, live);
          if (stop) break;
          const before = dec.decode((await x.read()).subarray(0, HEAD)), d = box(x.path + (r.ok ? " ✔" : " ✖"), []);
          d.open = true;
          d.append(mk("pre", "rb-pre", before), mk("pre", "rb-pre" + (r.ok ? "" : " rx-bad"), r.ok ? await r.blob.slice(0, HEAD).text() : r.step + " — " + r.error));
          out.push(d);
        }
      } catch (e) { if (!e.stopped) say(e.message, true); }
      running = false;
      draw();
      list.prepend(...out);
      if (!out.length) say(T("Không có file nào thử được (trống hoặc quá lớn)."), true);
      list.scrollTop = 0;
    }

    async function run(which) {
      if (running || !which.length || !(await MyOpsUse.agreeSteps(live)) || running) return;
      const next = results.slice();
      for (const i of which) next[i] = undefined;
      running = true; stop = false;
      bar.hidden = false; bar.value = 0;
      draw();
      let done = false, err = null;
      try { done = await RecipeBatchRun.all(items, live, next, which, (n, all) => { bar.value = n / all; say(T("Đang chạy {n} / {all}…", { n: I18n.num(n), all: I18n.num(all) })); }, () => stop); } catch (e) { err = e; }
      running = false;
      bar.hidden = true;
      if (!dlg.open) return;
      // A stopped run gives nothing to download; the results before it stay.
      if (done) results = next;
      draw();
      if (err) say(err.message, true); else if (!done) say(T("Đã dừng — không giữ kết quả dở của lượt này."), true);
    }
    async function save() {
      const ids = chosen();
      running = true;
      buttons();
      try { const p = await RecipeBatchRun.save(ids.map(i => items[i]), ids.map(i => results[i]), ext.value, (name || "recipe").replace(/\.[^.]*$/, "") + "-batch"); say(T("✔ Đã tạo {k} ZIP: {ok} file kết quả, {bad} lỗi (xem _report.csv).", { k: p.parts.length, ok: I18n.num(p.ok), bad: I18n.num(p.failed) })); }
      catch (e) { say(e.message, true); }
      running = false;
      buttons();
    }

    dlg.addEventListener("close", () => { token++; stop = true; if (running) { RecipeWorker.stop(); MyOpsRunner.stop(); } dlg.remove(); });
    document.body.append(dlg);
    dlg.showModal();
    draw();
    return { dlg, load, set: got => load(async () => got)() };
  }

  return { open, fromFiles };
})();

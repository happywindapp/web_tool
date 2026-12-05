// Two-way sync between View 2 (linked output / preview tabs) and View 1 (source tab), with loop suppression and a sync-back bar for reversible text outputs.
const TwoWaySync = (() => {
  const timers = new Map(), bars = new Map();
  let pushingOutId = null;
  const mk = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text !== undefined ? { textContent: text } : {});

  const sourceOf = outDoc => outDoc?.kind === "output" && outDoc.link ? Docs.get(outDoc.link.src) : null;
  const editableSource = src => !!src && !Docs.isList(src) && !src.readOnly && !src.stale && !src.hex && !src.big && !src.sealed;

  // Deterministic synchronous guard: only skips the sourceEdited event triggered by this exact pushFromOutput call.
  const shouldSkipSelf = outId => pushingOutId === outId;

  // Writes nextText into the source tab of outDoc using a minimal CM6 change (preserves View 1 undo & scroll).
  function pushFromOutput(outDoc, nextText, opts = {}) {
    const src = sourceOf(outDoc);
    if (!src) { StatusBar.msg(T("Tab nguồn đã đóng — không đồng bộ ngược được."), "warn"); return false; }
    if (!editableSource(src)) { StatusBar.msg(T("Tab nguồn đang chỉ đọc — không đồng bộ ngược được."), "warn"); return false; }
    const oldText = Docs.text(src);
    if (oldText === nextText) return true;
    const ch = TwoWayEdit.minimalChange(oldText, nextText);
    if (!ch) return true;
    const prev = pushingOutId;
    if (opts.skipSelf !== false) pushingOutId = outDoc.id;
    try {
      const g = Views.groups.find(x => x.active === src.id);
      const ann = CM.state.Transaction.userEvent.of("input.sync");
      if (g) {
        g.view.dispatch({ changes: ch, annotations: ann });
      } else if (src.state) {
        const tr = src.state.update({ changes: ch, annotations: ann });
        src.state = tr.state;
        CloneSync.forward(src, tr.changes, true);
        Docs.edited(src, true);
      } else {
        src.text = nextText;
        Docs.edited(src, true);
      }
    } finally {
      pushingOutId = prev;
    }
    return true;
  }

  // Reversible text output tabs (non-pane ops like Format, JSON pretty/minify, JSON ⇄ YAML ⇄ XML ⇄ CSV ⇄ TOML, HTML → MD).
  function specOf(doc) {
    if (!doc || doc.kind !== "output" || !doc.link || PreviewPane.isPane(doc)) return null;
    const src = sourceOf(doc);
    if (!src) return null;
    return TwoWayEdit.reverseSpec(doc.link.op, Docs.effectiveLang(src), Docs.effectiveLang(doc));
  }
  const canReverse = doc => !!specOf(doc);
  const syncOn = doc => !!doc?.link && canReverse(doc) && (doc.link.syncBack ?? !TwoWayEdit.lossyReverse(doc.link.op));

  async function convertBack(outDoc, text) {
    const spec = specOf(outDoc);
    if (!spec) return null;
    if (spec.mode === "direct") return text;
    if (spec.mode === "json-direct" || spec.mode === "json-pretty") {
      OutputOps.parseJson(text);
      const s = Docs.text(sourceOf(outDoc)), out = JsonSpan.reindent(text, /\n[ \t]*\S/.test(s.trim()) ? JsonSpan.indentUnit(s) : null);
      return /\n$/.test(s) ? out : out.slice(0, -1);
    }
    if (spec.mode === "convert") {
      const src = sourceOf(outDoc);
      return Convert.run(text, spec.from, spec.to, { fileName: src?.name || "" }).out.replace(/\n?$/, "\n");
    }
    if (spec.mode === "toml-to-json" || spec.mode === "json-to-toml") {
      const loaded = p => Promise.resolve(p).catch(e => { throw Object.assign(e instanceof Error ? e : new Error(String(e)), { load: true }); });
      await loaded(PowerTools.load());
      const lib = await loaded(TomlLib.load());
      return spec.mode === "toml-to-json" ? JsonlTomlEnv.tomlToJson(text, lib) : JsonlTomlEnv.jsonToToml(text, lib);
    }
    if (spec.mode === "md-to-html") return MdRender.toHtml(MdRender.parse(text)) + "\n";
    return null;
  }

  function setBarStatus(docId, msg, cls = "") {
    for (const g of Views.groups) {
      if (g.active !== docId) continue;
      const rec = bars.get(g.i);
      if (!rec) continue;
      rec.status.textContent = msg;
      rec.status.className = "tw-status" + (cls ? " " + cls : "");
    }
  }

  async function applyTextBack(outDoc, manual = false) {
    if (!outDoc || !Docs.get(outDoc.id)) return false;
    try {
      const next = await convertBack(outDoc, Docs.text(outDoc));
      if (next == null) return false;
      const ok = pushFromOutput(outDoc, next, { skipSelf: true });
      if (ok) {
        if (outDoc.edited) Docs.update(outDoc, { edited: false });
        setBarStatus(outDoc.id, T("✔ Đã đồng bộ về View nguồn"), "good");
        if (manual) StatusBar.msg(T("✔ Đã áp chỉnh sửa ở View 2 về tab nguồn."), "good");
      }
      return ok;
    } catch (e) {
      // Either way the hand edit stays pinned so a live re-run cannot wipe it.
      if (!outDoc.edited && Docs.get(outDoc.id)) Docs.update(outDoc, { edited: true });
      // A code bug or a failed library load is not "half-typed text": report it loudly.
      if (e instanceof TypeError || e instanceof ReferenceError || e?.load) {
        console.error(e);
        setBarStatus(outDoc.id, "✖ " + e.message, "bad");
        StatusBar.msg(T("Lỗi khi đồng bộ về nguồn: {msg}", { msg: e.message }), "bad");
        return false;
      }
      setBarStatus(outDoc.id, "⚠ " + e.message, "bad");
      if (manual) StatusBar.msg(T("Chưa áp về nguồn được: {msg}", { msg: e.message }), "bad");
      return false;
    }
  }

  function outputTextEdited(outDoc) {
    if (!syncOn(outDoc)) return;
    clearTimeout(timers.get(outDoc.id));
    timers.set(outDoc.id, setTimeout(() => { timers.delete(outDoc.id); applyTextBack(outDoc, false); }, 350));
  }

  function buildBar(g) {
    const bar = mk("div", "tw-bar"), chk = mk("input"), lbl = mk("label", "chk"), lblTxt = mk("span"), applyBtn = mk("button"), status = mk("span", "tw-status");
    bar.dataset.i18nSkip = "";
    chk.type = "checkbox";
    applyBtn.type = "button";
    lbl.append(chk, lblTxt);
    bar.append(lbl, applyBtn, status);
    chk.onchange = () => {
      const doc = Docs.get(g.active);
      if (!doc?.link) return;
      doc.link.syncBack = chk.checked;
      if (chk.checked) {
        // Hand edits made while off go back to the source; otherwise View 1 may be newer, so refresh View 2 from it.
        if (doc.edited) applyTextBack(doc, false);
        else if (sourceOf(doc)) OutputLink.run(sourceOf(doc), doc.link.op, true);
      } else {
        setBarStatus(doc.id, T("Chỉ sửa riêng View 2 (không tự ghi về nguồn)"));
      }
    };
    applyBtn.onclick = () => { const doc = Docs.get(g.active); if (doc) applyTextBack(doc, true); };
    const labels = () => {
      lblTxt.textContent = T("⇄ Tự đồng bộ về View nguồn");
      lbl.title = T("Sửa ở View 2 sẽ tự động cập nhật ngược về tab nguồn ở View 1");
      applyBtn.textContent = T("← Áp về nguồn");
      applyBtn.title = T("Chuyển đổi và ghi nội dung View 2 ngược về tab nguồn ngay lập tức");
    };
    labels();
    // Mount right after TextFormatBar (or at top of .host)
    const tfb = g.host.querySelector(".tfb");
    if (tfb) tfb.after(bar); else g.host.prepend(bar);
    const rec = { bar, chk, status, labels };
    bars.set(g.i, rec);
    return rec;
  }

  function mount(g) {
    const rec = bars.get(g.i) || (g.host ? buildBar(g) : null);
    if (!rec) return;
    const doc = Docs.get(g.active), show = canReverse(doc);
    rec.bar.hidden = !show;
    if (!show) return;
    rec.chk.checked = syncOn(doc);
    rec.status.textContent = "";
    rec.status.className = "tw-status";
  }

  function init() {
    I18n.onChange(() => bars.forEach(r => r.labels()));
    Docs.on((type, doc) => {
      if (type === "remove") { clearTimeout(timers.get(doc.id)); timers.delete(doc.id); }
    });
  }

  return { init, mount, pushFromOutput, shouldSkipSelf, sourceOf, editableSource, canReverse, syncOn, outputTextEdited, applyTextBack };
})();

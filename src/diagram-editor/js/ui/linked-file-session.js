// Manages per-tab linked local files (File System Access API with download fallback), conflict dialog, and 2s visibility-aware polling.
const LinkedFile = (() => {
  const canPick = typeof showOpenFilePicker === "function";
  const canSave = typeof showSaveFilePicker === "function";
  const states = new Map();
  const warnings = new Map();
  const POLL_MS = 2000;
  let pollTimer = null;
  let busy = null;
  let conflictCtx = null;

  // One disk operation at a time; the next one waits instead of being dropped.
  async function exclusive(fn) {
    while (busy) await busy;
    let done;
    busy = new Promise(r => { done = r; });
    try { return await fn(); } finally { busy = null; done(); }
  }

  const isAborted = e => !!e && e.name === "AbortError";
  const current = () => states.get(engine.id) || null;
  const metaKey = "linkedMeta";

  function saveMeta(id, st) {
    const s = EngineStore.of(id);
    if (!st) { s.set(metaKey, null); return; }
    s.set(metaKey, { name: st.name, isMd: !!st.block, line: st.block?.line || 0, engine: st.block?.engine || "" });
  }

  function restoreMeta(id) {
    if (states.has(id)) return;
    const meta = EngineStore.of(id).get(metaKey, null);
    if (meta && typeof meta.name === "string" && meta.name) {
      states.set(id, LinkedFilePure.createDetached(meta));
    }
  }

  function hasHandle(id = engine.id) {
    const st = states.get(id);
    return !!st && !st.detached && !!st.handle;
  }

  function canOverwrite(id = engine.id) {
    return hasHandle(id);
  }

  function isDirty(id = engine.id) {
    const st = states.get(id);
    if (!st || st.detached || id !== engine.id) return false;
    return LinkedFilePure.isDirty(st, $("src").value);
  }

  function renderLabel(st, dirty) {
    const base = st.block && st.block.line ? T("{name} (dòng {line})", { name: st.name, line: st.block.line }) : st.name;
    return dirty ? `${base} ●` : base;
  }

  function syncUi() {
    const bar = $("linkedBar");
    if (!bar) return;
    const st = current();
    const btnDl = $("btnDl");
    if (!st || engine.external) {
      bar.hidden = true;
      if (btnDl) btnDl.hidden = false;
      return;
    }
    const dirty = !st.detached && LinkedFilePure.isDirty(st, $("src").value);
    const warn = warnings.get(engine.id) || null;
    bar.hidden = false;
    bar.classList.toggle("dirty", dirty);
    bar.classList.toggle("warn", !!warn || st.detached);
    $("linkedName").textContent = renderLabel(st, dirty);
    $("linkedName").title = st.detached ? T("Mở lại file để ghi tiếp") : (dirty ? T("Chưa lưu vào file trên đĩa") : T("Đã đồng bộ với file trên đĩa"));

    const noteEl = $("linkedNote");
    if (st.detached) {
      noteEl.textContent = T("Mở lại file để ghi tiếp");
      noteEl.hidden = false;
    } else if (warn) {
      noteEl.textContent = warn.msg;
      noteEl.hidden = false;
    } else {
      noteEl.textContent = "";
      noteEl.hidden = true;
    }

    $("btnLinkedReopen").hidden = !st.detached;
    $("btnLinkedReload").hidden = !warn || warn.reason !== "changed";
    $("btnLinkedDiff").hidden = !warn || warn.diskEditorText === undefined;
    $("btnLinkedSave").hidden = st.detached || !st.handle;
    $("btnLinkedSaveAs").hidden = !canSave && !st.detached;
    $("btnLinkedSaveAs").textContent = canSave ? T("Lưu thành…") : T("Tải {ext}", { ext: engine.ext });
    if (btnDl) btnDl.hidden = !st.detached && !!st.handle;
    $("fname").textContent = "";
  }

  function setDirtyFlag() {
    const st = current();
    if (!st || st.detached) return;
    syncUi();
  }

  function unlink(id = engine.id, notify = false) {
    const had = states.has(id);
    states.delete(id);
    warnings.delete(id);
    saveMeta(id, null);
    if (id === engine.id) {
      syncUi();
      if (notify && had) flash(T("Đã bỏ gắn file (nội dung đang soạn vẫn giữ nguyên)."));
    }
  }

  function attach(id, st) {
    states.set(id, st);
    warnings.delete(id);
    saveMeta(id, st);
    if (id === engine.id) {
      fileName = st.name;
      syncUi();
    }
  }

  async function ensurePermission(handle, mode) {
    if (typeof handle.queryPermission !== "function") return true;
    const opts = { mode };
    if ((await handle.queryPermission(opts)) === "granted") return true;
    if (typeof handle.requestPermission !== "function") return false;
    return (await handle.requestPermission(opts)) === "granted";
  }

  async function readHandleBytes(handle) {
    const file = await handle.getFile();
    const bytes = new Uint8Array(await file.arrayBuffer());
    return { file, bytes };
  }

  function applyEditorTextKeepUndo(text) {
    const ta = $("src");
    const prevEl = document.activeElement;
    const scrollTop = ta.scrollTop, scrollLeft = ta.scrollLeft;
    const s = ta.selectionStart, e = ta.selectionEnd;
    replaceSourceKeepUndo(text);
    ta.setSelectionRange(Math.min(s, text.length), Math.min(e, text.length));
    ta.scrollTop = scrollTop; ta.scrollLeft = scrollLeft;
    if (prevEl && prevEl !== ta && typeof prevEl.focus === "function") prevEl.focus({ preventScroll: true });
  }

  function openLinkBlock(handle, file, bytes, blocks, idx) {
    const b = blocks[idx];
    const st = LinkedFilePure.createState({ name: file.name, handle, mtime: file.lastModified, size: file.size, bytes, block: b, blockIndex: idx });
    if (b.engine !== engine.id && Object.hasOwn(ENGINES, b.engine)) switchEngine(b.engine, false);
    const id = engine.id;
    setState({ code: st.base, config: $("cfg").value }, file.name, { keepLink: true });
    attach(id, st);
    flash(T("✔ Đã gắn khối #{n} (dòng {line}) trong “{name}”.", { n: idx + 1, line: b.line, name: file.name }), "good");
  }

  async function openHandle(handle) {
    if (!handle) return false;
    try {
      const ok = await ensurePermission(handle, "read");
      if (!ok) {
        flash(T("✖ Trình duyệt không cho đọc file."), true);
        return false;
      }
      const { file, bytes } = await readHandleBytes(handle);
      if (/\.png$/i.test(file.name) || file.type === "image/png") {
        const meta = DiagramMeta.extractFromPng(bytes);
        if (meta) openEmbeddedMeta(meta, file.name);
        else flash(T("✖ Ảnh PNG này không chứa mã nguồn sơ đồ nhúng từ Diagram Editor."), true);
        return true;
      }
      const decoded = LinkedFilePure.decodeBytes(bytes);
      const t = decoded.raw;
      if (/\.svg$/i.test(file.name) || /^\s*(?:<\?xml[\s\S]*?)?<svg\b/i.test(t)) {
        const meta = DiagramMeta.extractFromSvg(t);
        if (meta) { openEmbeddedMeta(meta, file.name); return true; }
      }
      if (/\.md$/i.test(file.name)) {
        const blocks = MdBlocks.extract(t);
        if (blocks.length > 1) {
          DiagramTools.pickMarkdownBlock(blocks, file.name, idx => openLinkBlock(handle, file, bytes, blocks, idx));
          return true;
        }
        if (blocks.length === 1) {
          openLinkBlock(handle, file, bytes, blocks, 0);
          return true;
        }
        setState({ code: LinkedFilePure.normalizeEol(t), config: $("cfg").value }, file.name);
        holdFlash(T("File Markdown không có khối sơ đồ — đã mở bản đọc rời (Ctrl+S sẽ tải file mới)."), "warn");
        return true;
      }
      const st = LinkedFilePure.createState({ name: file.name, handle, mtime: file.lastModified, size: file.size, bytes });
      const tab = LinkedFilePure.tabForName(file.name, ENGINES, engine.id);
      if (tab && tab !== engine.id) switchEngine(tab, false);
      const id = engine.id;
      setState({ code: st.base, config: $("cfg").value }, file.name, { keepLink: true });
      attach(id, st);
      flash(T("✔ Đã mở “{name}” — Ctrl+S sẽ ghi đè vào file này.", { name: file.name }), "good");
      return true;
    } catch (e) {
      flash(T("✖ Không mở được file: {msg}", { msg: e?.message || T("lỗi không rõ") }), true);
      return false;
    }
  }

  async function openPicker() {
    if (!canPick) { $("file").click(); return; }
    try {
      const [handle] = await showOpenFilePicker({ multiple: false });
      if (handle) await openHandle(handle);
    } catch (e) {
      if (isAborted(e)) return;
      $("file").click();
    }
  }

  function renderDiffInto(box, leftText, rightText, label) {
    const esc = Highlight.esc;
    const ops = SeqDiff.diff(leftText.split("\n"), rightText.split("\n"));
    if (!ops) {
      box.innerHTML = `<div class="muted">${esc(T("Hai bản khác nhau quá nhiều để hiển thị diff chi tiết."))}</div>`;
      box.hidden = false;
      return;
    }
    const a = leftText.split("\n"), b = rightText.split("\n");
    let ins = 0, del = 0;
    const html = ops.map(o => {
      if (o.op === "ins") { ins++; return `<div class="d-ins">+ ${esc(b[o.b])}</div>`; }
      if (o.op === "del") { del++; return `<div class="d-del">- ${esc(a[o.a])}</div>`; }
      return `<div class="d-eq">  ${esc(a[o.a])}</div>`;
    }).join("");
    box.innerHTML = `<div class="hdiff-head"><span>${esc(T("{label}: +{ins} / −{del} dòng", { label, ins, del }))}</span></div><pre class="hdiff-body">${html}</pre>`;
    box.hidden = false;
  }

  function closeConflict() {
    conflictCtx = null;
    const dlg = $("fileConflictDlg");
    $("fcDiff").hidden = true; $("fcDiff").replaceChildren();
    $("fcChoices").hidden = true; $("fcChoices").replaceChildren();
    $("fcMsg").textContent = "";
    if (dlg.open) dlg.close();
  }

  function showConflictDialog(ctx) {
    // The dialog talks about the tab the save came from, so that tab comes back with the text it had.
    if (ctx.id !== engine.id) {
      switchEngine(ctx.id, false);
      if ($("src").value !== ctx.text) { $("src").value = ctx.text; paint(); saveDraft(); }
      syncUi();
      render();
    }
    conflictCtx = ctx;
    const dlg = $("fileConflictDlg");
    const msg = $("fcMsg"), diffBox = $("fcDiff"), choices = $("fcChoices");
    diffBox.hidden = true; diffBox.replaceChildren();
    choices.hidden = true; choices.replaceChildren();

    $("fcBtnDiff").hidden = ctx.diskText === undefined;
    $("fcBtnOverwrite").hidden = ctx.kind !== "conflict";
    $("fcBtnReload").hidden = ctx.kind !== "conflict";
    $("fcBtnSaveAs").hidden = ctx.kind === "conflict" && !canSave;

    if (ctx.kind === "conflict") {
      $("fcTitle").textContent = T("File đã thay đổi trên đĩa");
      msg.textContent = T("File “{name}” đã bị sửa ở nơi khác so với bản gốc. Không tự ghi đè — hãy chọn cách xử lý.", { name: ctx.state.name });
    } else if (ctx.kind === "ambiguous") {
      $("fcTitle").textContent = T("Có nhiều khối giống hệt nhau");
      msg.textContent = ctx.again ? T("“{name}” vừa đổi trên đĩa nên chưa ghi gì. Hãy chọn lại khối muốn ghi đè hoặc lưu sang file mới.", { name: ctx.state.name })
        : T("Tìm thấy {n} khối có nội dung gốc giống hệt nhau trong “{name}”. Hãy chọn đúng khối muốn ghi đè hoặc lưu sang file mới.", { n: ctx.matches.length, name: ctx.state.name });
      choices.hidden = false;
      for (const m of ctx.matches) {
        const li = document.createElement("li");
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = T("Ghi vào khối #{n} (dòng {line})", { n: m.index + 1, line: m.block.line });
        b.onclick = () => {
          const picked = ctx;
          closeConflict();
          save({ explicitIndex: m.index, pickedFrom: picked.disk.raw, id: picked.id });
        };
        li.appendChild(b);
        choices.appendChild(li);
      }
    } else if (ctx.kind === "missing") {
      $("fcTitle").textContent = T("Không tìm thấy khối gốc");
      msg.textContent = T("Không tìm thấy khối sơ đồ gốc trong “{name}” (có thể đã bị sửa hoặc xoá ở ngoài). Không ghi đè để tránh mất phần còn lại.", { name: ctx.state.name });
    } else if (ctx.kind === "diff-only") {
      $("fcTitle").textContent = T("So khác biệt với bản trên đĩa");
      msg.textContent = T("So sánh bản trên đĩa (−) với bản đang soạn (+) của “{name}”.", { name: ctx.state.name });
      $("fcBtnOverwrite").hidden = true;
      $("fcBtnReload").hidden = !ctx.canReload;
      $("fcBtnSaveAs").hidden = true;
      renderDiffInto(diffBox, ctx.diskText, $("src").value, T("Trên đĩa → Đang soạn"));
    }

    if (!dlg.open) dlg.showModal();
  }

  async function writeAndVerify(handle, bytes) {
    const ok = await ensurePermission(handle, "readwrite");
    if (!ok) throw new Error(T("Trình duyệt không cho ghi file."));
    const w = await handle.createWritable();
    try {
      await w.write(bytes);
      await w.close();
    } catch (err) {
      if (typeof w.abort === "function") await w.abort().catch(() => {});
      throw err;
    }
    const confirmFile = await handle.getFile();
    const confirmBytes = new Uint8Array(await confirmFile.arrayBuffer());
    if (!LinkedFilePure.bytesEqual(confirmBytes, bytes)) {
      throw new Error(T("Nội dung đọc lại sau khi ghi không khớp — chưa đánh dấu đã lưu."));
    }
    return { mtime: confirmFile.lastModified, size: confirmFile.size };
  }

  function save(opts = {}) {
    const id = opts.id || engine.id, typed = $("src").value, own = id === engine.id;
    return exclusive(() => saveNow(opts, id, own && id !== engine.id ? typed : null));
  }

  async function saveNow(opts, id, typed) {
    const st = states.get(id);
    if (!st || st.detached || !st.handle) {
      $("btnDl").click();
      return false;
    }
    try {
      const editorText = id === engine.id ? $("src").value : typed ?? st.base;
      const { bytes: diskBytes } = await readHandleBytes(st.handle);
      const plan = LinkedFilePure.planSave(st, editorText, diskBytes, MdBlocks, opts);
      if (plan.action === "conflict") {
        showConflictDialog({ kind: "conflict", id, text: editorText, state: st, diskText: plan.diskEditorText, disk: plan.disk });
        return false;
      }
      if (plan.action === "ambiguous") {
        showConflictDialog({ kind: "ambiguous", id, text: editorText, state: st, matches: plan.matches, again: plan.again, disk: plan.disk, diskText: LinkedFilePure.normalizeEol(plan.disk.raw) });
        return false;
      }
      if (plan.action === "missing") {
        showConflictDialog({ kind: "missing", id, text: editorText, state: st, diskText: LinkedFilePure.normalizeEol(plan.disk.raw) });
        return false;
      }
      const confirmStat = await writeAndVerify(st.handle, plan.nextBytes);
      const nextState = LinkedFilePure.applySaveResult(st, plan, confirmStat);
      states.set(id, nextState);
      warnings.delete(id);
      saveMeta(id, nextState);
      if (id === engine.id) syncUi();
      flash(T("✔ Đã lưu và xác nhận “{name}”.", { name: st.name }), "good");
      return true;
    } catch (e) {
      flash(T("✖ Không lưu được “{name}”: {msg} — file vẫn ở trạng thái chưa lưu.", { name: st.name, msg: e?.message || T("lỗi không rõ") }), true);
      if (id === engine.id) syncUi();
      return false;
    }
  }

  async function saveAs() {
    if (!canSave) {
      $("btnDl").click();
      return false;
    }
    const st = current();
    const suggested = st && !st.block ? st.name : (baseName() + engine.ext);
    try {
      const handle = await showSaveFilePicker({ suggestedName: suggested });
      const editorText = $("src").value;
      const bom = st && !st.detached && !st.block ? st.bom : false;
      const eol = st && !st.detached && !st.block ? st.eol : "\n";
      const raw = LinkedFilePure.applyEol(LinkedFilePure.normalizeEol(editorText), eol);
      const bytes = LinkedFilePure.encodeText(raw, bom);
      const confirmStat = await writeAndVerify(handle, bytes);
      const nextState = LinkedFilePure.createState({
        name: handle.name,
        handle,
        mtime: confirmStat.mtime,
        size: confirmStat.size,
        bytes,
      });
      attach(engine.id, nextState);
      flash(T("✔ Đã lưu thành “{name}”.", { name: handle.name }), "good");
      return true;
    } catch (e) {
      if (isAborted(e)) return false;
      flash(T("✖ Không lưu được file mới: {msg}", { msg: e?.message || T("lỗi không rõ") }), true);
      return false;
    }
  }

  const reloadFromDisk = (id = engine.id) => exclusive(() => reloadNow(id));

  async function reloadNow(id) {
    const st = states.get(id);
    if (!st || st.detached || !st.handle) return false;
    try {
      const { file, bytes } = await readHandleBytes(st.handle);
      if (st.block) {
        flash(T("File Markdown không còn khớp khối gốc — không thể nạp tự động."), true);
        return false;
      }
      const nextState = LinkedFilePure.createState({
        name: st.name,
        handle: st.handle,
        mtime: file.lastModified,
        size: file.size,
        bytes,
      });
      states.set(id, nextState);
      warnings.delete(id);
      if (id === engine.id) {
        VersionHistory.add(store, $("src").value, $("cfg").value, true);
        const pz = PanZoom.getState();
        applyEditorTextKeepUndo(nextState.base);
        paint(); saveDraft(); syncUi();
        fitNext = false;
        await render();
        PanZoom.setPos(pz.x, pz.y, pz.s);
      }
      flash(T("✔ Đã lấy bản mới nhất của “{name}” từ đĩa.", { name: st.name }), "good");
      return true;
    } catch (e) {
      flash(T("✖ Không đọc lại được file: {msg}", { msg: e?.message || T("lỗi không rõ") }), true);
      return false;
    }
  }

  async function pollOnce() {
    if (!busy && !document.hidden && !engine.external) await exclusive(pollNow);
  }

  async function pollNow() {
    const id = engine.id;
    const st = states.get(id);
    if (!st || st.detached || !st.handle) return;
    try {
      const file = await st.handle.getFile();
      const stat = { mtime: file.lastModified, size: file.size };
      if (!LinkedFilePure.shouldReadDisk(st, stat)) return;
      // The same version on disk is reported once; undoing the edits asks again.
      const seen = () => `${stat.mtime}:${stat.size}:${LinkedFilePure.isDirty(st, $("src").value)}`;
      if (warnings.get(id)?.seen === seen()) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (engine.id !== id || states.get(id) !== st) return;
      const plan = LinkedFilePure.planReload(st, $("src").value, stat, bytes, MdBlocks);
      if (plan.action === "touch") {
        st.mtime = plan.mtime; st.size = plan.size;
        return;
      }
      if (plan.action === "rebase-md") {
        st.raw = plan.raw; st.bom = plan.bom; st.eol = plan.eol;
        st.mtime = plan.mtime; st.size = plan.size;
        st.block = plan.block;
        saveMeta(id, st);
        syncUi();
        return;
      }
      if (plan.action === "reload") {
        const nextState = { ...st, raw: plan.raw, bom: plan.bom, eol: plan.eol, mtime: plan.mtime, size: plan.size, base: plan.editorText };
        states.set(id, nextState);
        warnings.delete(id);
        const pz = PanZoom.getState();
        applyEditorTextKeepUndo(plan.editorText);
        paint(); saveDraft(); syncUi();
        fitNext = false;
        await render();
        PanZoom.setPos(pz.x, pz.y, pz.s);
        flash(T("↻ “{name}” đã đổi trên đĩa — đã tự nạp lại.", { name: st.name }), "good");
        return;
      }
      if (plan.action === "warn-dirty") {
        warnings.set(id, {
          msg: T("File đã đổi trên đĩa (bạn đang sửa dở, chưa ghi đè)."),
          reason: plan.reason,
          diskEditorText: plan.diskEditorText,
          seen: seen(),
        });
        syncUi();
        holdFlash(T("⚠ “{name}” đã đổi trên đĩa — đang giữ bản sửa của bạn.", { name: st.name }), "warn");
        return;
      }
      if (plan.action === "warn-md") {
        warnings.set(id, {
          msg: plan.reason === "ambiguous"
            ? T("Có nhiều khối giống hệt nhau trong file trên đĩa.")
            : T("Khối gốc trong file đã bị sửa hoặc xoá ở ngoài."),
          reason: plan.reason,
          diskEditorText: LinkedFilePure.normalizeEol(plan.disk.raw),
          seen: seen(),
        });
        syncUi();
      }
    } catch {
      /* file moved, deleted, or permission revoked — save() surfaces the exact error when clicked */
    }
  }

  function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(pollOnce, POLL_MS);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) pollOnce(); });
  }

  function bind() {
    $("btnOpenFile").onclick = openPicker;
    $("btnLinkedSave").onclick = () => save();
    $("btnLinkedSaveAs").onclick = () => saveAs();
    $("btnLinkedUnlink").onclick = () => unlink(engine.id, true);
    $("btnLinkedReopen").onclick = openPicker;
    $("btnLinkedReload").onclick = () => reloadFromDisk(engine.id);
    $("btnLinkedDiff").onclick = () => {
      const st = current(), warn = warnings.get(engine.id);
      if (!st || !warn || warn.diskEditorText === undefined) return;
      showConflictDialog({ kind: "diff-only", id: engine.id, state: st, diskText: warn.diskEditorText, canReload: warn.reason === "changed" });
    };

    $("fcClose").onclick = closeConflict;
    $("fcBtnCancel").onclick = closeConflict;
    $("fcBtnDiff").onclick = () => {
      if (!conflictCtx || conflictCtx.diskText === undefined) return;
      const box = $("fcDiff");
      if (!box.hidden) { box.hidden = true; return; }
      renderDiffInto(box, conflictCtx.diskText, $("src").value, T("Trên đĩa → Đang soạn"));
    };
    $("fcBtnOverwrite").onclick = () => {
      const id = conflictCtx?.id;
      closeConflict();
      if (id) save({ id, forceOverwrite: true });
    };
    $("fcBtnReload").onclick = () => {
      const id = conflictCtx?.id;
      closeConflict();
      if (id) reloadFromDisk(id);
    };
    $("fcBtnSaveAs").onclick = () => {
      closeConflict();
      saveAs();
    };
    $("src").addEventListener("input", setDirtyFlag);
    startPolling();
  }

  return {
    bind,
    openPicker,
    openHandle,
    save,
    saveAs,
    unlink,
    attach,
    restoreMeta,
    syncUi,
    canOverwrite,
    hasHandle,
    isDirty,
    reloadFromDisk,
    pollOnce,
    canPick,
    canSave,
  };
})();

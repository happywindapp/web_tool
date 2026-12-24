// Preview body for Markdown: DOM built from MdRender's whitelisted tree (no innerHTML), editable in place with two-way sync to View 1 and scroll sync (MdScrollSync).
const PvMarkdown = (() => {
  const ALIGN = new Set(["left", "center", "right"]);
  const mk = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text !== undefined ? { textContent: text } : {});

  function figure(n) {
    const f = mk("figure", "md-diagram");
    f.dataset.line = n.line;
    f.dataset.mdEngine = n.engine || "";
    f.dataset.mdCode = n.code || "";
    f.contentEditable = "false";
    if (n.src) { const img = mk("img"); img.src = n.src; img.alt = n.engine; if (n.w) img.style.width = Math.round(n.w) + "px"; f.append(img); return f; }
    const pre = mk("pre", n.pending ? "md-diagram-wait" : "md-diagram-err");
    pre.textContent = n.pending ? T("⏳ Đang vẽ {engine}…", { engine: n.engine }) : n.skipped ? T("Quá {n} sơ đồ — khối này không vẽ.", { n: n.skipped }) : "✖ " + n.error;
    f.append(pre);
    return f;
  }

  function build(n) {
    if (typeof n === "string") return document.createTextNode(n);
    if (n.t === "diagram") return figure(n);
    if (!Object.hasOwn(MdRender.TAGS, n.t)) return document.createTextNode("");
    const el = mk(n.t), allow = MdRender.TAGS[n.t];
    for (const [k, val] of Object.entries(n.a || {})) {
      if (!allow.includes(k)) continue;
      if (k === "align") { if (ALIGN.has(val)) el.style.textAlign = val; }
      else if (k === "style") { const st = MdInline.safeStyle(val); if (st) el.setAttribute("style", st); }
      else if (k === "href") { const u = MdInline.safeUrl(val); if (u) el.setAttribute("href", u); }
      else if (k === "src") { const u = MdInline.safeImg(val); if (u) el.setAttribute("src", u); }
      else el.setAttribute(k, val);
    }
    if (n.t === "a" && !/^#/.test(el.getAttribute("href") || "#")) { el.target = "_blank"; el.rel = "noopener noreferrer"; }
    if (n.line) el.dataset.line = n.line;
    if (n.slug) el.dataset.slug = n.slug;
    if (n.wiki !== undefined) el.dataset.wiki = n.wiki;
    if (n.tag) { el.className = "md-tag"; el.dataset.tag = n.tag; }
    if (n.t === "code" && n.lang) el.dataset.mdLang = n.lang;
    el.append(...(n.c || []).map(build));
    return el;
  }

  function jump(v, a) {
    let slug = a.getAttribute("href").slice(1);
    try { slug = decodeURIComponent(slug); } catch { /* keep the raw fragment */ }
    const h = [...v.el.querySelectorAll("[data-slug], [id]")].find(x => x.dataset.slug === slug.toLowerCase() || x.id === slug);
    if (h) v.el.scrollTop = MdScrollSync.topOf(v.el, h);
  }

  // Wraps the active selection inside rootEl in an inline <code> element (or unwraps if already inside one).
  function toggleInlineCode(rootEl) {
    const sel = getSelection();
    if (!sel || !sel.rangeCount || !rootEl.contains(sel.anchorNode)) return;
    const range = sel.getRangeAt(0), cur = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
    const existing = cur?.closest?.("code");
    if (existing && rootEl.contains(existing) && !existing.closest("pre")) {
      const txt = document.createTextNode(existing.textContent);
      existing.replaceWith(txt);
      return;
    }
    const code = document.createElement("code");
    code.textContent = sel.toString() || "code";
    range.deleteContents();
    range.insertNode(code);
    range.setStartAfter(code);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function create(p) {
    const v = { el: mk("div", "pv-md"), tools: [], srcId: Docs.get(p.doc)?.link?.src, last: null, marks: null, editing: true, timer: null, blk: null };
    const outDoc = () => Docs.get(p.doc);
    const canEdit = () => v.editing && TwoWaySync.editableSource(Docs.get(v.srcId));

    // A source changed behind the preview (View 1 edit not re-rendered yet) ⇒ re-render instead of splicing stale spans.
    const ready = () => {
      const d = outDoc(), src = Docs.get(v.srcId);
      if (v.editing && !TwoWaySync.editableSource(src)) { StatusBar.msg(T("Tab nguồn đang chỉ đọc — không sửa ở View 2 được."), "warn"); syncEditable(); return null; }
      if (!d || !src || !canEdit() || !v.blk) return null;
      if (Docs.text(src) !== v.blk.src) { OutputLink.run(src, d.link.op, true); StatusBar.msg(T("Nguồn ở View 1 vừa đổi — preview đã vẽ lại, gõ lại thay đổi vừa rồi nếu chưa thấy."), "warn"); return null; }
      return d;
    };
    const pushNow = (force = null) => {
      clearTimeout(v.timer); v.timer = null;
      const d = ready();
      if (!d) return;
      v.marks = null;
      if (!p.note.hidden && v.el.textContent.trim()) p.note.hidden = true;
      MdBlockEdit.apply(v.el, v.blk, text => TwoWaySync.pushFromOutput(d, text, { skipSelf: true }), force);
    };
    const schedulePush = () => {
      clearTimeout(v.timer);
      v.timer = setTimeout(pushNow, 260);
    };

    const editBtn = mk("button", "pv-edit-btn");
    editBtn.type = "button";
    const fmtBtns = [];
    const fbtn = (label, tip, html, fn) => {
      const b = mk("button", "pv-fmt-btn", html ? "" : label);
      b.type = "button";
      if (html) b.innerHTML = html;
      b.dataset.tipKey = tip;
      b.onmousedown = e => e.preventDefault();
      b.onclick = () => {
        if (!canEdit()) return;
        v.el.focus();
        fn();
        schedulePush();
      };
      fmtBtns.push(b);
      return b;
    };
    const exec = (cmd, arg) => document.execCommand(cmd, false, arg);
    fbtn("H1", "Tiêu đề cấp 1", "", () => exec("formatBlock", "H1"));
    fbtn("H2", "Tiêu đề cấp 2", "", () => exec("formatBlock", "H2"));
    fbtn("P", "Đoạn văn thường", "", () => exec("formatBlock", "P"));
    fbtn("", "Tô đậm (Ctrl+B)", "<b>B</b>", () => exec("bold"));
    fbtn("", "In nghiêng (Ctrl+I)", "<i>I</i>", () => exec("italic"));
    fbtn("", "Gạch chân (Ctrl+U)", "<u>U</u>", () => exec("underline"));
    fbtn("", "Gạch ngang", "<s>S</s>", () => exec("strikeThrough"));
    fbtn("`", "Code nội dòng", "", () => toggleInlineCode(v.el));
    fbtn("•", "Danh sách chấm", "", () => exec("insertUnorderedList"));
    fbtn("1.", "Danh sách số", "", () => exec("insertOrderedList"));
    fbtn("❝", "Trích dẫn", "", () => exec("formatBlock", "BLOCKQUOTE"));
    fbtn("🔗", "Chèn liên kết", "", () => {
      const url = prompt(T("Nhập địa chỉ liên kết (URL):"), "https://");
      if (url && MdInline.safeUrl(url)) exec("createLink", url);
    });
    v.tools = [editBtn, ...fmtBtns];

    function syncEditable() {
      const on = canEdit();
      v.el.contentEditable = on ? "true" : "false";
      v.el.classList.toggle("pv-editable", on);
      v.el.querySelectorAll("li.task > input[type='checkbox']").forEach(cb => { cb.disabled = !on; });
      editBtn.setAttribute("aria-pressed", String(on));
      editBtn.classList.toggle("on", on);
      fmtBtns.forEach(b => { b.hidden = !on; });
      p.type.textContent = on ? T("Markdown · sửa trực tiếp") : "Markdown";
    }

    editBtn.onclick = () => {
      if (!v.editing && !TwoWaySync.editableSource(Docs.get(v.srcId))) {
        StatusBar.msg(T("Tab nguồn đang chỉ đọc — không sửa ở View 2 được."), "warn");
        return;
      }
      v.editing = !v.editing;
      syncEditable();
      if (v.editing) v.el.focus();
    };

    v.el.addEventListener("input", () => { if (canEdit()) schedulePush(); });
    v.el.addEventListener("change", e => {
      const cb = e.target;
      if (!canEdit() || !cb.matches?.("li.task > input[type='checkbox']")) return;
      const d = ready();
      if (!d) return;
      if (!MdBlockEdit.toggleTask(v.el, v.blk, cb, text => TwoWaySync.pushFromOutput(d, text, { skipSelf: true }))) pushNow([...v.el.children].find(x => x.contains(cb)));
    });
    v.el.addEventListener("keydown", e => {
      if (!canEdit()) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "b" || k === "i" || k === "u") { e.preventDefault(); exec(k === "b" ? "bold" : k === "i" ? "italic" : "underline"); schedulePush(); }
      }
    });
    v.el.addEventListener("click", e => {
      const a = e.target.closest("a");
      if (!a) {
        const tag = e.target.closest(".md-tag");
        if (tag && (!canEdit() || e.ctrlKey || e.metaKey)) PowerTools.use(() => NotePanel.showTag(tag.dataset.tag));
        return;
      }
      if (a.dataset.wiki !== undefined) {
        e.preventDefault();
        // Touch has no Ctrl key: a tap on a note link always opens it.
        if (!canEdit() || e.ctrlKey || e.metaKey || SidePanelList.coarse()) NoteLinks.follow(v.srcId, a.dataset.wiki);
        return;
      }
      const href = a.getAttribute("href") || "";
      if (canEdit() && !e.ctrlKey && !e.metaKey) { e.preventDefault(); return; }
      if (href.startsWith("#")) { e.preventDefault(); jump(v, a); }
    });

    v.labels = () => {
      editBtn.textContent = v.editing ? T("✎ Đang sửa") : T("✎ Sửa");
      editBtn.title = T("Bật / tắt sửa trực tiếp ở View 2 — mọi thay đổi tự đồng bộ về Markdown ở View 1 (Ctrl+Click để mở liên kết khi đang sửa)");
      fmtBtns.forEach(b => { b.title = T(b.dataset.tipKey); });
      syncEditable();
    };
    v.mounted = () => { syncEditable(); requestAnimationFrame(() => MdScrollSync.syncNow(v)); };
    v.show = d => {
      const flushed = !!v.timer;
      if (flushed) pushNow();
      v.last = d;
      const built = d.empty ? [] : d.nodes.map(build), src = Docs.get(v.srcId);
      built.forEach(el => NoteLinks.decorate(el, v.srcId));
      v.el.replaceChildren(...built);
      syncEditable();
      v.blk = d.empty && !src ? null : MdBlockEdit.index(built, d.empty ? [] : d.nodes, d.src ?? (src ? Docs.text(src) : ""));
      // This render predates the edit just flushed into the source: draw again from the new source.
      if (flushed && src && v.blk && outDoc() && Docs.text(src) !== v.blk.src) OutputLink.run(src, outDoc().link.op, true);
      requestAnimationFrame(() => MdScrollSync.syncNow(v));
      return !d.empty;
    };
    v.destroy = () => { clearTimeout(v.timer); MdScrollSync.detach(v); };
    MdScrollSync.attach(v);
    return v;
  }

  return { create, build, init: () => MdScrollSync.init() };
})();

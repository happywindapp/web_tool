// Editor ergonomics for #src: Tab/Shift+Tab multi-line indent, Enter auto-indent, Ctrl+/ toggle comment, auto-close pairs, word wrap, Find/Replace, and snippet insertion.
const CodeEditor = (() => {
  const ta = $("src");
  const COMMENT = { mermaid: "%% ", plantuml: "' ", dbml: "// ", d2: "# ", structurizr: "// ", graphviz: "// " };
  const PAIRS = { "(": ")", "[": "]", "{": "}", '"': '"' };
  const CLOSERS = new Set(Object.values(PAIRS));

  function replaceRange(from, to, text, selStart, selEnd) {
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(from, to);
    const ok = text ? document.execCommand("insertText", false, text) : document.execCommand("delete");
    if (!ok) { ta.setRangeText(text, from, to, "end"); ta.dispatchEvent(new Event("input", { bubbles: true })); }
    if (selStart !== undefined) ta.setSelectionRange(selStart, selEnd ?? selStart);
  }

  function lineBounds(v, s, e) {
    const ls = v.lastIndexOf("\n", Math.max(0, s - 1)) + 1;
    const endAt = e > s && v[e - 1] === "\n" ? e - 1 : e;
    const nl = v.indexOf("\n", endAt);
    return [ls, nl < 0 ? v.length : nl];
  }

  function handleTab(shift) {
    const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
    if (!shift && s === e) { replaceRange(s, e, "    "); return; }
    const [ls, le] = lineBounds(v, s, e), block = v.slice(ls, le), lines = block.split("\n");
    let firstDelta = 0, totalDelta = 0;
    const next = lines.map((line, i) => {
      if (!shift) {
        if (i === 0) firstDelta = 4;
        totalDelta += 4;
        return "    " + line;
      }
      const m = /^(?: {1,4}|\t)/.exec(line);
      if (!m) return line;
      if (i === 0) firstDelta = -m[0].length;
      totalDelta -= m[0].length;
      return line.slice(m[0].length);
    }).join("\n");
    if (next !== block) replaceRange(ls, le, next, Math.max(ls, s + firstDelta), Math.max(ls, e + totalDelta));
  }

  function handleEnter() {
    const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
    const ls = v.lastIndexOf("\n", Math.max(0, s - 1)) + 1;
    const before = v.slice(ls, s), indent = /^[ \t]*/.exec(before)[0];
    const openBrace = /\{\s*$/.test(before), nextChar = v[e] || "";
    if (openBrace && nextChar === "}") {
      const ins = "\n" + indent + "  \n" + indent;
      replaceRange(s, e, ins, s + indent.length + 3);
      return;
    }
    const extra = openBrace ? "  " : "";
    replaceRange(s, e, "\n" + indent + extra);
  }

  function toggleComment() {
    const prefix = COMMENT[engine.id];
    if (!prefix) return;
    const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
    const [ls, le] = lineBounds(v, s, e), lines = v.slice(ls, le).split("\n");
    const nonEmpty = lines.filter(l => l.trim());
    const esc = prefix.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`^([ \\t]*)${esc} ?`);
    const allCommented = nonEmpty.length > 0 && nonEmpty.every(l => re.test(l));
    const next = lines.map(l => !l.trim() ? l : allCommented ? l.replace(re, "$1") : l.replace(/^([ \t]*)/, `$1${prefix}`)).join("\n");
    replaceRange(ls, le, next, ls, ls + next.length);
  }

  function handlePair(key) {
    const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd, close = PAIRS[key];
    if (s !== e) { replaceRange(s, e, key + v.slice(s, e) + close, s + 1, e + 1); return true; }
    if (key === '"' && v[s] === '"') { ta.setSelectionRange(s + 1, s + 1); return true; }
    const after = v[s] || "";
    if (after && !/[\s)\]}"',;:]/.test(after)) return false;
    replaceRange(s, e, key + close, s + 1);
    return true;
  }

  ta.addEventListener("keydown", e => {
    if (ta.readOnly) return;
    if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); handleTab(e.shiftKey); return; }
    if (e.key === "Enter" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); handleEnter(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === "/") { e.preventDefault(); toggleComment(); return; }
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (Object.hasOwn(PAIRS, e.key) && handlePair(e.key)) { e.preventDefault(); return; }
      if (CLOSERS.has(e.key) && ta.selectionStart === ta.selectionEnd && ta.value[ta.selectionStart] === e.key) {
        e.preventDefault(); ta.setSelectionRange(ta.selectionStart + 1, ta.selectionStart + 1);
      }
    }
  });

  let pasteOffer = null;

  function hidePasteHint() {
    pasteOffer = null;
    const el = $("pasteHint");
    if (el) { el.hidden = true; el.replaceChildren(); }
  }

  function showPasteHint(tab, code) {
    const el = $("pasteHint");
    if (!el || !Object.hasOwn(ENGINES, tab)) return;
    pasteOffer = { tab, code };
    const label = ENGINES[tab].label || tab;
    const msg = document.createElement("span");
    msg.textContent = T("Phát hiện mã {tab} trong nội dung vừa dán.", { tab: label });
    const btnOpen = document.createElement("button");
    btnOpen.type = "button";
    btnOpen.textContent = T("Mở ở tab {tab}", { tab: label });
    btnOpen.onclick = () => {
      const offer = pasteOffer;
      hidePasteHint();
      if (!offer) return;
      switchEngine(offer.tab, false);
      setState({ code: offer.code, config: ENGINES[offer.tab].defaultConfig }, "");
    };
    const btnClose = document.createElement("button");
    btnClose.type = "button";
    btnClose.textContent = "×";
    btnClose.title = T("Đóng");
    btnClose.onclick = hidePasteHint;
    el.replaceChildren(msg, btnOpen, btnClose);
    el.hidden = false;
  }

  // Paste share links first (keeps #pako:/#base64:/#enc: intact), then fenced or raw diagrams from AI replies.
  ta.addEventListener("paste", e => {
    const raw = e.clipboardData?.getData("text/plain") || "";
    const trimmed = raw.trim();
    if (!trimmed) return;
    const allSelected = ta.selectionStart === 0 && ta.selectionEnd === ta.value.length;
    const emptyOrAll = !ta.value.trim() || allSelected;
    if (/#(?:pako|base64|enc):/.test(trimmed) && emptyOrAll) {
      e.preventDefault();
      hidePasteHint();
      ShareLink.open(trimmed.slice(trimmed.indexOf("#")), "từ link");
      return;
    }
    if (typeof PasteDetect === "undefined") return;
    const det = PasteDetect.read(raw);
    if (det.kind === "plain") return;
    if (emptyOrAll) {
      e.preventDefault();
      hidePasteHint();
      if (det.kind === "many") {
        DiagramTools.pickMarkdownBlock(det.blocks, T("nội dung dán"));
      } else {
        const from = engine.id;
        if (det.tab !== engine.id && Object.hasOwn(ENGINES, det.tab)) switchEngine(det.tab, false);
        const keepLink = det.tab === from && LinkedFile.hasHandle();
        setState({ code: det.code, config: $("cfg").value }, keepLink ? fileName : "", { keepLink });
        flash(T("✔ Đã nhận sơ đồ {tab} từ nội dung dán.", { tab: ENGINES[det.tab]?.label || det.tab }), "good");
      }
    } else if (det.kind === "one" && det.tab !== engine.id && Object.hasOwn(ENGINES, det.tab)) {
      showPasteHint(det.tab, det.code);
    }
  });

  // Word wrap toggle
  const btnWrap = $("btnWrap");
  function applyWrap(on) {
    $("edCode").classList.toggle("wrap", on);
    btnWrap.classList.toggle("on", on);
    btnWrap.setAttribute("aria-pressed", String(on));
    EngineStore.ui.set("wrap", on);
    syncScroll();
  }
  btnWrap.onclick = () => applyWrap(!$("edCode").classList.contains("wrap"));
  applyWrap(EngineStore.ui.get("wrap", false));

  // Find & Replace via shared data-workbench FindReplace module
  const edAdapter = { el: ta, get value() { return ta.value; }, set(v) { ta.value = v; paint(); } };
  FindReplace.bind(edAdapter);
  $("btnFind").onclick = () => FindReplace.open(edAdapter, false);

  // Snippet quick-insert dropdown
  const snipSel = $("snipSel");
  function refreshSnippets() {
    const list = DIAGRAM_SNIPPETS[engine.id] || [];
    snipSel.hidden = !list.length || !!engine.external;
    snipSel.innerHTML = `<option value="">${T("+ Chèn khối")}</option>` +
      list.map(([label], i) => `<option value="${i}">${Highlight.esc(T(label))}</option>`).join("");
  }
  snipSel.onchange = () => {
    const list = DIAGRAM_SNIPPETS[engine.id] || [], item = list[+snipSel.value];
    snipSel.value = "";
    if (!item || ta.readOnly) return;
    showEditorTab("code");
    const s = ta.selectionStart, e = ta.selectionEnd;
    const prefix = s > 0 && ta.value[s - 1] !== "\n" ? "\n" : "";
    replaceRange(s, e, prefix + item[1]);
  };

  I18n.onChange(() => { refreshSnippets(); FindReplace.labels(); if (pasteOffer) showPasteHint(pasteOffer.tab, pasteOffer.code); });
  return { refreshSnippets, hidePasteHint };
})();

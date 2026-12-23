// Quick-fix UI: toolbar "Sửa tất cả (N)" + per-issue fix in detail pane; preserves textarea Ctrl+Z via execCommand, falls back to setRangeText with a note.
const FinQuickFixUi = (() => {
  let app = null, last = [];

  const allIssues = a => a.result.issues.concat(a.chks.flatMap(c => c.issues));

  function countFixable(raw, a) {
    const issues = allIssues(a);
    if (!issues.length) return 0;
    const idx = FinSplit.lineIndex(raw);
    let n = 0;
    for (const x of issues) if (FinQuickFix.edit(raw, x, idx)) n++;
    return n;
  }

  function sync(raw, a) {
    const btn = $("fixAll");
    if (!btn) return;
    const n = countFixable(raw, a);
    btn.hidden = n === 0;
    btn.textContent = T("✎ Sửa tất cả ({n})", { n: I18n.num(n) });
  }

  // Minimal differing slice [from, to) → insert between two view strings so one execCommand makes one atomic Ctrl+Z step.
  function diffSpan(oldStr, newStr) {
    let head = 0;
    const minLen = Math.min(oldStr.length, newStr.length);
    while (head < minLen && oldStr.charCodeAt(head) === newStr.charCodeAt(head)) head++;
    let tail = 0;
    const maxTail = minLen - head;
    while (tail < maxTail && oldStr.charCodeAt(oldStr.length - 1 - tail) === newStr.charCodeAt(newStr.length - 1 - tail)) tail++;
    return { from: head, to: oldStr.length - tail, insert: newStr.slice(head, newStr.length - tail) };
  }

  // Applies nextRaw to the textarea keeping native Ctrl+Z undo when possible; returns { undoOk }.
  function commit(nextRaw) {
    const ta = $("src"), work = $("readMode"), oldView = ta.value, newView = nextRaw.replace(/\r\n?/g, "\n");
    const st = ta.scrollTop, sl = ta.scrollLeft, wsl = work ? work.scrollLeft : 0;
    let undoOk = true;
    if (oldView !== newView) {
      const d = diffSpan(oldView, newView);
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(d.from, d.to);
      let ok = false;
      try {
        ok = d.insert === "" ? document.execCommand("delete") : document.execCommand("insertText", false, d.insert);
      } catch { ok = false; }
      if (!ok || ta.value !== newView) {
        ta.value = oldView;
        ta.setRangeText(d.insert, d.from, d.to, "end");
        ta.dispatchEvent(new Event("input", { bubbles: true }));
        undoOk = false;
      }
      ta.setSelectionRange(d.from + d.insert.length, d.from + d.insert.length);
      ta.scrollTop = st; ta.scrollLeft = sl;
      if (work && work.scrollLeft !== wsl) work.scrollLeft = wsl;
    } else {
      // Only CR characters changed (e.g. mixed-eol normalized to CRLF): textarea cannot hold \r, so native Ctrl+Z cannot revert it.
      undoOk = false;
    }
    const saved = app.applyRaw(nextRaw);
    return { undoOk, saved };
  }

  function report(fixes, undoOk, saved) {
    last = fixes.map(({ line, col, msg, ruleId }) => ({ line, col, msg, ruleId }));
    const list = fixes.slice(0, 4).map(f => `${f.line}:${f.col} ${T(f.msg)}`).join("; ") + (fixes.length > 4 ? ` (+${I18n.num(fixes.length - 4)})` : "");
    const tail = (undoOk ? " (" + T("Ctrl+Z để hoàn tác") + ")" : " — " + T("không giữ được undo Ctrl+Z")) + (saved === false ? " " + T(app.tooBig) : "");
    app.note(T("✔ Đã sửa {n} lỗi: {list}", { n: I18n.num(fixes.length), list }) + tail, saved === false ? "bad" : undoOk ? "good" : "warn");
  }

  function fixOne(issue) {
    const raw = app.raw();
    // The button may come from the analysis before the last keystrokes (debounced), so re-check the issue on the current text.
    if (!allIssues(app.analyse(raw)).some(x => x.ruleId === issue.ruleId && x.line === issue.line && x.col === issue.col)) return false;
    const e = FinQuickFix.edit(raw, issue);
    if (!e) return false;
    const res = FinQuickFix.apply(raw, [e]);
    if (res.text === raw) return false;
    const { undoOk, saved } = commit(res.text);
    report(res.fixes, undoOk, saved);
    return true;
  }

  function fixAll() {
    const raw = app.raw();
    const res = FinQuickFix.fixAll(raw, t => allIssues(app.analyse(t)));
    if (!res.fixes.length || res.text === raw) return false;
    const { undoOk, saved } = commit(res.text);
    report(res.fixes, undoOk, saved);
    return true;
  }

  function init(deps) {
    app = deps;
    $("fixAll").onclick = fixAll;
  }

  return { init, sync, fixOne, fixAll, lastFixes: () => last.slice() };
})();

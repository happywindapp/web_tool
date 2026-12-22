// DOM events of the read mode: typing/caret, list rows + 🔗, detail actions (issues ⇒ input line), banners, modes, keyboard.
const FinAppEvents = (() => {
  // a: the app internals FinApp.start passes in (state S, select, load, …).
  function bind(a) {
    const later = Dom.debounce(() => { a.flush(); a.parse(); }, 250);
    // A paste/drop that replaces the whole box is new data: pick its first error once parsed (the caret must not pick first).
    $("src").addEventListener("beforeinput", e => {
      const s = e.target;
      if (/^insertFrom(Paste|Drop)$/.test(e.inputType) && s.selectionStart === 0 && s.selectionEnd === s.value.length) { a.S.sel = -1; a.S.auto = true; }
    });
    $("src").addEventListener("input", () => { a.S.raw = $("src").value; a.dirty(true); later(); });
    addEventListener("pagehide", a.flush);
    $("src").addEventListener("click", a.fromCaret);
    $("src").addEventListener("keyup", a.fromCaret);
    $("grid").addEventListener("click", e => {
      const c = e.target.closest("button[data-chain]");
      if (c) { FinFilter.followChain(+c.dataset.chain); return; }
      const tr = e.target.closest("tr[data-i]");
      if (tr) { a.select(+tr.dataset.i); PhoneLayout.show(2); }
    });
    const closeReplyMenus = () => $("detail").querySelectorAll(".reply-menu:not([hidden])").forEach(m => { m.hidden = true; const b = m.previousElementSibling; if (b) b.setAttribute("aria-expanded", "false"); });
    document.addEventListener("click", e => { if (!e.target.closest(".reply-grp")) closeReplyMenus(); });
    $("detail").addEventListener("click", e => {
      const act = e.target.closest("button[data-act]");
      if (act) {
        const m = a.msgs()[a.S.sel];
        if (act.dataset.act === "reply-menu") {
          const menu = act.nextElementSibling, open = menu && menu.hidden;
          closeReplyMenus();
          if (menu && open) { menu.hidden = false; act.setAttribute("aria-expanded", "true"); }
        } else if (act.dataset.act === "reply" && m && typeof FinComposeShare !== "undefined") {
          closeReplyMenus();
          FinComposeShare.fromRead({ kind: "reply", msg: m, targetId: act.dataset.to, msgs: a.msgs(), tab: a.S.tab, index: a.S.sel });
        } else if (act.dataset.act === "nak-resend" && typeof FinComposeShare !== "undefined") {
          const nakIdx = +act.dataset.nak, echoIdx = +act.dataset.echo;
          FinComposeShare.fromRead({ kind: "nak", nakMsg: a.msgs()[nakIdx], echoMsg: a.msgs()[echoIdx], msgs: a.msgs(), tab: a.S.tab, index: nakIdx });
        } else if (act.dataset.act === "go") a.select(+act.dataset.i);
        else if (act.dataset.act === "chain") FinFilter.followChain(a.S.sel);
        else if (act.dataset.act === "fix") { const x = a.S.a.chks[a.S.sel]?.issues[+act.dataset.k]; if (x) FinQuickFixUi.fixOne(x); }
        else if (act.dataset.act === "diff" && typeof FinDiffMode !== "undefined") FinDiffMode.openPicker(a.S.sel);
        else if (act.dataset.act === "copy" && m) Dom.copy(m.raw).then(ok => a.note(ok ? T("✔ Đã chép điện #{n}.", { n: a.S.sel + 1 }) : T("✖ Trình duyệt chặn sao chép."), ok ? "good" : "bad"));
        return;
      }
      const hit = e.target.closest("li[data-line], .fr[data-line]");
      if (hit && !e.target.closest("summary")) {
        FinDetail.revealAt({ line: +hit.dataset.line, col: +hit.dataset.col });
        // Only an issue sends the phone carousel to the input; tapping a field row while reading must not move it.
        if (hit.matches("li")) PhoneLayout.show(0);
      }
    });
    $("banner").addEventListener("click", e => {
      const b = e.target.closest("button[data-move]");
      if (!b) return;
      const ok = a.load(b.dataset.move, a.S.raw, { keep: true });
      a.note(ok ? T("Đã chuyển dữ liệu sang tab {tab}.", { tab: FinTabs.label(b.dataset.move) }) : T(a.TOO_BIG), ok ? "muted" : "bad");
    });
    $("undo").onclick = a.restore;
    $("clear").onclick = () => { a.load(a.S.tab, "", { keep: true }); a.note(""); };
    $("note").onclick = e => e.currentTarget.classList.toggle("open");
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") closeReplyMenus();
      if (a.S.mode !== "read") return;
      const inGrid = e.target === document.body || e.target.closest("#gridBox");
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && (e.ctrlKey || inGrid)) { e.preventDefault(); a.move(e.key === "ArrowDown" ? 1 : -1); }
    });
  }
  return { bind };
})();

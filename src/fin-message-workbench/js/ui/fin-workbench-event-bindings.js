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
      const th = e.target.closest("th[data-sort]");
      if (th && FinList.toggleSort(th.dataset.sort)) { a.refresh(); return; }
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
        } else if (act.dataset.act === "scenario" && m && typeof FinComposeMode !== "undefined") {
          closeReplyMenus();
          FinComposeMode.openScenario({ tab: a.S.tab, typeId: act.dataset.start, text: m.raw });
        } else if (act.dataset.act === "nak-resend" && typeof FinComposeShare !== "undefined") {
          const nakIdx = +act.dataset.nak, echoIdx = +act.dataset.echo;
          FinComposeShare.fromRead({ kind: "nak", nakMsg: a.msgs()[nakIdx], echoMsg: a.msgs()[echoIdx], msgs: a.msgs(), tab: a.S.tab, index: nakIdx });
        } else if (act.dataset.act === "edit-compose" && m && typeof FinComposeShare !== "undefined") {
          FinComposeShare.fromRead({ kind: "edit", msg: m, msgs: a.msgs(), tab: a.S.tab, index: a.S.sel });
        } else if (act.dataset.act === "calc-bond" && m && typeof FinBondCalcLink !== "undefined") {
          FinBondCalcLink.open(m, a.S.a.chks[a.S.sel]?.identity);
        } else if (act.dataset.act === "diff-sample" && m && typeof FinDiffMode !== "undefined" && typeof FinCompose !== "undefined") {
          const idr = a.S.a.chks[a.S.sel]?.identity;
          if (idr && idr.type) {
            const sample = FinCompose.compose(idr.type.id, { memberBic: FinMember.get(a.S.tab).slice(0, 8) });
            FinDiffMode.openPair(m.raw, sample, { ignoreTech: true });
            a.note(T("Đang so sánh điện #{n} với mẫu chuẩn trong catalog.", { n: a.S.sel + 1 }));
          }
        } else if (act.dataset.act === "filter-q" && act.dataset.q) {
          FinFilter.setQuery(act.dataset.q);
          a.note(T("Đã lọc: {q}", { q: act.dataset.q }));
          PhoneLayout.show(1);
        } else if (act.dataset.act === "toggle-seqs") {
          const open = act.dataset.open === "1";
          $("detail").querySelectorAll("details.seq").forEach(d => { d.open = !open; });
          act.dataset.open = open ? "0" : "1";
          act.textContent = (open ? "⊞ " + T("Mở rộng tất cả sequence") : "⊟ " + T("Thu gọn tất cả sequence"));
        } else if (act.dataset.act === "go") a.select(+act.dataset.i);
        else if (act.dataset.act === "chain") FinFilter.followChain(a.S.sel);
        else if (act.dataset.act === "fix") { const x = a.S.a.chks[a.S.sel]?.issues[+act.dataset.k]; if (x) FinQuickFixUi.fixOne(x); }
        else if (act.dataset.act === "diff" && typeof FinDiffMode !== "undefined") FinDiffMode.openPicker(a.S.sel);
        else if (act.dataset.act === "copy" && m) Dom.copy(m.raw).then(ok => a.note(ok ? T("✔ Đã chép điện #{n}.", { n: a.S.sel + 1 }) : T("✖ Trình duyệt chặn sao chép."), ok ? "good" : "bad"));
        else if (act.dataset.act === "copy-masked" && m) {
          const masked = FinLink.maskText(m.raw);
          if (FinBlocks.parse(masked).messages.length !== 1) a.note(T("✖ Không che an toàn được điện này."), "bad");
          else Dom.copy(masked).then(ok => a.note(ok ? T("✔ Đã chép điện #{n} (đã che dữ liệu).", { n: a.S.sel + 1 }) : T("✖ Trình duyệt chặn sao chép."), ok ? "good" : "bad"));
        } else if (act.dataset.act === "explain-menu") {
          const menu = act.nextElementSibling, open = menu && menu.hidden;
          closeReplyMenus();
          if (menu && open) { menu.hidden = false; act.setAttribute("aria-expanded", "true"); }
        } else if (act.dataset.act === "explain-md" && m && typeof FinExplainMenu !== "undefined") {
          closeReplyMenus();
          FinExplainMenu.copyMarkdown(m, a.S.tab, a.analyse, a.note, a.S.sel);
        } else if (act.dataset.act === "explain-print" && m && typeof FinExplainMenu !== "undefined") {
          closeReplyMenus();
          FinExplainMenu.printMessage(m, a.S.tab, a.analyse, a.note);
        } else if (act.dataset.act === "download-one" && m) {
          const isMask = $("maskShare").checked;
          const out = isMask ? FinLink.maskText(m.raw) : m.raw;
          if (isMask && FinBlocks.parse(out).messages.length !== 1) return a.note(T("✖ Không che an toàn được điện này."), "bad");
          const idr = a.S.a.chks[a.S.sel]?.identity;
          let name = idr && idr.type && typeof FinCompose !== "undefined" ? FinCompose.fileName(idr.type.id, out) : `message-${a.S.sel + 1}.fin`;
          if (isMask) name = name.replace(/\.fin$/i, "-masked.fin");
          Dom.download(out, name, "application/octet-stream");
          a.note(T("Đã tải {name}", { name }) + (isMask ? " · " + T("Dữ liệu đã che.") : ""), "good");
        }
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
      const ex = e.target.closest("button[data-extract]");
      if (ex && typeof FinLogExtract !== "undefined") {
        const hit = FinLogExtract.detect(a.S.raw);
        if (!hit) return;
        const ok = a.load(a.S.tab, hit.text, { keep: true });
        a.note(ok ? T("✔ Đã rút {n} điện từ log (bấm ↶ để lấy lại văn bản gốc).", { n: I18n.num(hit.count) }) : T(a.TOO_BIG), ok ? "good" : "bad");
        return;
      }
      const b = e.target.closest("button[data-move]");
      if (!b) return;
      const ok = a.load(b.dataset.move, a.S.raw, { keep: true });
      a.note(ok ? T("Đã chuyển dữ liệu sang tab {tab}.", { tab: FinTabs.label(b.dataset.move) }) : T(a.TOO_BIG), ok ? "muted" : "bad");
    });
    $("undo").onclick = a.restore;
    $("clear").onclick = () => { if (a.S.tab === "ccp" && typeof FinAttach !== "undefined") FinAttach.clear("ccp"); a.load(a.S.tab, "", { keep: true }); a.note(""); };
    $("note").onclick = e => e.currentTarget.classList.toggle("open");
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") closeReplyMenus();
      if (a.S.mode !== "read") return;
      if (e.key === "F8") {
        e.preventDefault();
        const bads = a.S.vis.filter(i => a.S.a.rows[i] && a.S.a.rows[i].e > 0);
        if (!bads.length) return a.note(T("Không có điện lỗi nào trong danh sách đang lọc."));
        const cur = bads.indexOf(a.S.sel);
        const next = e.shiftKey ? bads[(cur <= 0 ? bads.length : cur) - 1] : bads[(cur + 1) % bads.length];
        a.select(next);
        return;
      }
      const inGrid = e.target === document.body || e.target.closest("#gridBox");
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && (e.ctrlKey || inGrid)) { e.preventDefault(); a.move(e.key === "ArrowDown" ? 1 : -1); }
    });
  }
  return { bind };
})();

// Opens a FinFlow Mermaid sequenceDiagram in Diagram Editor via its #pako: payload ({code, mermaid, autoSync, updateDiagram}), plus "Chép Mermaid".
// Follows FixHandoff: <a> has no href until ShareCodec.encode resolves; > 2 MB or too many messages disables the link and guides to "Chép Mermaid".
const DiagramHandoff = (() => {
  const MAX_URL = 2e6;
  const MERMAID_CFG = '{\n  "theme": "default"\n}';
  let seq = 0, lastBlockedNote = "";

  const payload = code => ({ code, mermaid: MERMAID_CFG, autoSync: true, updateDiagram: true });

  async function href(code) {
    if (!code) return null;
    const u = new URL("diagram-editor.html", location.href);
    u.hash = await ShareCodec.encode(payload(code));
    return u.href.length > MAX_URL ? null : u.href;
  }

  function disableLink(a, reason) {
    a.removeAttribute("href");
    a.classList.add("is-disabled");
    a.setAttribute("aria-disabled", "true");
    if (reason) a.title = reason;
  }

  function enableLink(a, url, tip) {
    a.href = url;
    a.classList.remove("is-disabled");
    a.removeAttribute("aria-disabled");
    if (tip) a.title = tip;
  }

  function controlsHtml(opts) {
    const esc = Dom.esc;
    const hasGroups = !!opts.hasGroups;
    const selChip = opts.selectedLabel
      ? ` <span class="rc-sel-chip" title="${esc(T("Đang chọn 1 nhóm cho sơ đồ luồng"))}"><span>${esc(opts.selectedLabel)}</span><button type="button" id="rcClearSel" title="${esc(T("Bỏ chọn nhóm để xuất toàn bộ nhóm đang lọc"))}" aria-label="${esc(T("Bỏ chọn nhóm"))}">×</button></span>`
      : "";
    return ` <a class="btn${hasGroups ? "" : " is-disabled"}" id="rcDiagOpen" data-diagram-handoff target="_blank" rel="noopener"${hasGroups ? "" : ' aria-disabled="true"'} title="${esc(T("Mở sơ đồ luồng Mermaid ở Diagram Editor (tab mới; tôn trọng Che dữ liệu và BIC ⚙)"))}">🗺 ${esc(T("Sơ đồ luồng"))}</a>`
      + ` <button type="button" id="rcDiagCopy" title="${esc(T("Chép mã Mermaid sequenceDiagram vào clipboard (tôn trọng Che dữ liệu và BIC ⚙)"))}"${hasGroups ? "" : " disabled"}>${esc(T("Chép Mermaid"))}</button>`
      + selChip;
  }

  function bind(tools, ctx) {
    const a = tools.querySelector("a[data-diagram-handoff]");
    const copyBtn = tools.querySelector("#rcDiagCopy");
    const clearBtn = tools.querySelector("#rcClearSel");
    if (clearBtn && ctx.onClearSel) clearBtn.onclick = ctx.onClearSel;

    const groups = ctx.groups || [];
    if (!a || !copyBtn || !groups.length) {
      if (a) disableLink(a);
      return null;
    }

    const res = FinFlowMermaid.render(groups, {
      messages: ctx.msgs,
      profile: ctx.tab,
      mask: !!ctx.masked,
      lang: I18n.lang,
      scrub: FinLink.scrub,
    });

    const num = I18n.num;
    const openTip = T("Mở sơ đồ luồng Mermaid ở Diagram Editor (tab mới; tôn trọng Che dữ liệu và BIC ⚙)");
    let blockedReason = "";

    copyBtn.onclick = async () => {
      if (!res.code) return ctx.onNote(T("Không có nhóm nào để tạo sơ đồ."), "bad");
      if (await Dom.copy(res.code)) {
        const extra = (ctx.masked ? " " + T("Dữ liệu đã che.") : "")
          + (res.truncated ? " " + T("Chỉ đưa {g}/{tg} nhóm đầu vào sơ đồ.", { g: num(res.groupCount), tg: num(res.totalGroups) }) : "");
        ctx.onNote(T("✔ Đã chép mã Mermaid ({g} nhóm · {s} điện).", { g: num(res.groupCount), s: num(res.stepCount) }) + extra, res.truncated ? "warn" : "good");
      } else {
        ctx.onNote(T("✖ Trình duyệt chặn sao chép."), "bad");
      }
    };

    a.onclick = e => {
      if (!a.getAttribute("href")) {
        e.preventDefault();
        if (blockedReason) ctx.onNote(blockedReason, "warn");
      }
    };

    const n = ++seq;
    const clearOwnNote = () => {
      if (lastBlockedNote && $("note") && $("note").textContent === lastBlockedNote) ctx.onNote("");
      lastBlockedNote = "";
    };
    if (res.tooMany) {
      blockedReason = T("Quá nhiều điện ({s} điện · {g} nhóm) để mở qua link — hãy chọn 1 nhóm hoặc bấm “Chép Mermaid”.", { s: num(res.totalSteps), g: num(res.totalGroups) });
      disableLink(a, blockedReason);
      lastBlockedNote = blockedReason;
      ctx.onNote(blockedReason, "warn");
      return res;
    }

    disableLink(a, T("Đang tạo link sơ đồ…"));
    (async () => {
      let url = null, err = null;
      try { url = await href(res.code); } catch (e) { err = e; console.error(e); }
      if (n !== seq || !a.isConnected) return;
      if (url) {
        enableLink(a, url, openTip);
        clearOwnNote();
      } else {
        blockedReason = err
          ? T("Không tạo được link sơ đồ ({msg}) — hãy bấm “Chép Mermaid” rồi dán vào Diagram Editor.", { msg: err.message })
          : T("Link sơ đồ vượt 2 MB — hãy bấm “Chép Mermaid” rồi dán vào Diagram Editor.");
        disableLink(a, blockedReason);
        lastBlockedNote = blockedReason;
        ctx.onNote(blockedReason, "warn");
      }
    })();

    return res;
  }

  return { MAX_URL, MERMAID_CFG, payload, href, controlsHtml, bind };
})();

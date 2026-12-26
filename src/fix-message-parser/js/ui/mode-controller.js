// Mode router for Read / Orders / Diff / Compose / Stats / Reference views and their callbacks back into Read mode.
const FixModes = (() => {
  const MODES = ["read", "orders", "diff", "compose", "stats", "ref"];
  let current = "read", app = null;

  function set(m) {
    if (!MODES.includes(m)) m = "read";
    current = m;
    document.querySelectorAll("#modeSeg button").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
    $("modeSel").value = m;
    const isRead = m === "read";
    $("modeRead").hidden = !isRead;
    $("readSwitch").hidden = !isRead;
    $("modeOrders").hidden = m !== "orders";
    $("modeDiff").hidden = m !== "diff";
    $("modeCompose").hidden = m !== "compose";
    $("modeStats").hidden = m !== "stats";
    $("modeRef").hidden = m !== "ref";
    document.body.classList.toggle("alt-mode", !isRead);
    if (m === "orders") FixOrdersView.render();
    else if (m === "diff") FixDiffView.render();
    else if (m === "compose") FixComposeView.render();
    else if (m === "stats") FixStatsView.render();
    else if (m === "ref") FixRefView.render();
  }

  function jumpChain(root) {
    Dom.writeOpts({ q: "", type: "", onlyNotes: false, onlyBad: false, hideAdmin: false, hideBc: false });
    ColView.set({ filters: [], layout: ColView.layout() });
    ChainPick.choose("c:" + root);
    set("read");
    app.refresh();
    PhoneLayout.show(1);
  }

  function init(deps) {
    app = deps;
    $("modeSeg").addEventListener("click", e => { const b = e.target.closest("button[data-mode]"); if (b) set(b.dataset.mode); });
    $("modeSel").onchange = e => set(e.target.value);

    FixOrdersView.init($("modeOrders"), { ...app, jumpChain, stats: () => set("stats") });
    FixDiffView.init($("modeDiff"), { msgs: app.msgs, dict: app.dict, tz: app.tz });
    FixComposeView.init($("modeCompose"), {
      dict: app.dict,
      appendMessage: wire => {
        LinkIO.keep();
        const cur = $("src").value.replace(/\s+$/, "");
        $("src").value = cur ? cur + "\n" + wire : wire;
        app.parse(false);
        set("read");
        if (app.msgs().length) app.select(app.msgs().length - 1, true);
        LinkIO.note(T("✔ Đã thêm message vào cuối ô Dữ liệu FIX."), "good");
      },
      replaceMessage: (idx, wire) => {
        const m = app.msgs()[idx];
        if (!m) return;
        LinkIO.keep();
        const lines = $("src").value.split("\n");
        let rep = wire;
        if (!m.raw.endsWith(m.delim) && rep.endsWith(m.delim)) rep = rep.slice(0, -m.delim.length);
        lines[m.line - 1] = lines[m.line - 1].replace(m.raw, () => rep);
        $("src").value = lines.join("\n");
        app.parse(true);
        set("read");
        if (idx < app.msgs().length) app.select(idx, true);
        LinkIO.note(T("✔ Đã thay thế message #{n}.", { n: idx + 1 }), "good");
      },
    });
    FixStatsView.init($("modeStats"), {
      lifecycle: app.lifecycle, off: app.off, toggleRule: app.toggleRule,
      msgs: app.msgs, dict: app.dict, session: app.session, latency: app.latency,
      jumpFilter: f => {
        ChainPick.clear();
        Dom.writeOpts({ q: f.q || "", type: f.type || "", onlyBad: !!f.onlyBad, hideAdmin: f.type ? false : app.opts().hideAdmin });
        if (f.col && f.v) ColView.set({ filters: [{ col: f.col, op: "eq", v: f.v, v2: "" }], layout: ColView.layout() });
        else ColView.set({ filters: [], layout: ColView.layout() });
        set("read");
        app.refresh();
      },
      jumpMsg: i => {
        Dom.writeOpts({ q: "", type: "", onlyBad: false, onlyNotes: false, hideAdmin: false, hideBc: false });
        ChainPick.clear();
        ColView.set({ filters: [], layout: ColView.layout() });
        set("read");
        app.refresh();
        app.revealIndex(i);
        PhoneLayout.show(2);
      },
    });
    FixRefView.init($("modeRef"), { dict: app.dict, composeType: mt => { FixComposeView.openTemplate(mt); set("compose"); } });
  }

  return { init, set, current: () => current, MODES };
})();

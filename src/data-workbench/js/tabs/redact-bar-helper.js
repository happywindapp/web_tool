// Shared UI helper for consistent-anonymizer controls: kind toggles, RAM-only mapping table, restore box, clear button.
// Used by both Format tab and CSV Grid tab. Never reads or writes localStorage / URL / sessions.
const RedactUi = (() => {
  const esc = Dom.esc;

  function buildKinds(host) {
    const checks = {};
    host.innerHTML = "";
    for (const [k, label] of AnonTool.KINDS) {
      const lb = document.createElement("label");
      lb.className = "chk";
      const ck = document.createElement("input");
      ck.type = "checkbox"; ck.checked = true; ck.dataset.kind = k;
      checks[k] = ck;
      const span = document.createElement("span");
      span.textContent = T(label);
      lb.append(ck, span);
      host.append(lb);
    }
    return {
      read: () => Object.fromEntries(Object.entries(checks).map(([k, ck]) => [k, ck.checked])),
      relang() {
        for (const [k, label] of AnonTool.KINDS) checks[k].nextSibling.textContent = T(label);
      },
    };
  }

  function renderMap(box, session, showOrig) {
    const entries = [...session.forward.entries()].map(([orig, { token, kind }]) => ({ token, kind, orig }));
    if (!entries.length) {
      box.innerHTML = `<div class="muted">${esc(T("Chưa có ánh xạ nào trong bộ nhớ trang."))}</div>`;
      return;
    }
    const rows = entries.slice(0, 200).map(e => `<tr><td>${esc(e.token)}</td><td>${esc(e.kind)}</td><td>${esc(showOrig ? e.orig : "••••••")}</td></tr>`).join("");
    const more = entries.length > 200 ? `<div class="muted">${esc(T("… và {n} mục nữa", { n: entries.length - 200 }))}</div>` : "";
    box.innerHTML = `<table class="rx-tab"><thead><tr><th>${esc(T("Bí danh"))}</th><th>${esc(T("Loại"))}</th><th>${esc(T("Giá trị gốc"))}</th></tr></thead><tbody>${rows}</tbody></table>${more}`;
  }

  function mount(cfg) {
    const session = SmartAnonPure.createSession();
    const kinds = buildKinds(cfg.kindsEl);
    let showOrig = false;

    const refresh = () => {
      cfg.mapToggle.textContent = T("Bảng ánh xạ ({n})", { n: session.forward.size });
      cfg.showBtn.textContent = showOrig ? T("Ẩn giá trị gốc") : T("Hiện giá trị gốc");
      if (!cfg.mapWrap.hidden) renderMap(cfg.mapBox, session, showOrig);
    };

    cfg.mapToggle.onclick = () => { cfg.mapWrap.hidden = !cfg.mapWrap.hidden; cfg.restoreWrap.hidden = true; refresh(); };
    cfg.showBtn.onclick = () => { showOrig = !showOrig; refresh(); };
    cfg.restoreToggle.onclick = () => { cfg.restoreWrap.hidden = !cfg.restoreWrap.hidden; cfg.mapWrap.hidden = true; if (!cfg.restoreWrap.hidden) cfg.restoreIn.focus(); };
    cfg.clearBtn.onclick = () => {
      session.clear();
      refresh();
      cfg.onStatus(T("✔ Đã xoá bảng ánh xạ trong bộ nhớ trang."), "good");
    };
    cfg.restoreRun.onclick = () => {
      const r = AnonTool.restore(cfg.restoreIn.value, session);
      cfg.onRestored(r);
    };
    refresh();
    return {
      session,
      readKinds: kinds.read,
      refresh,
      relang() { kinds.relang(); refresh(); },
    };
  }

  function bindCsv(ctx) {
    const ui = mount({
      kindsEl: $("csv-red-kinds"),
      mapToggle: $("csv-red-map-toggle"),
      mapWrap: $("csv-red-map-wrap"),
      mapBox: $("csv-red-map-box"),
      showBtn: $("csv-red-show"),
      restoreToggle: $("csv-red-restore-toggle"),
      restoreWrap: $("csv-red-restore-wrap"),
      restoreIn: $("csv-red-restore-in"),
      restoreRun: $("csv-red-restore-run"),
      clearBtn: $("csv-red-clear"),
      onStatus: ctx.report,
      onRestored: r => {
        const out = $("csv-red-restore-out");
        out.value = r.text; out.hidden = false; $("csv-red-restore-copy").hidden = false;
        ctx.report(T("✔ Đã khôi phục {n} bí danh về giá trị gốc.", { n: r.restored }), r.restored ? "good" : "warn");
      },
    });
    let lastColsKey = "";
    const syncCols = () => {
      const host = $("csv-red-cols"), head = ctx.head(), key = head.join("\u0001");
      const prev = key === lastColsKey ? new Set([...host.querySelectorAll("input:checked")].map(x => +x.dataset.col)) : null;
      lastColsKey = key;
      host.innerHTML = "";
      if (!head.length) { host.innerHTML = `<span class="muted">${esc(T("Chưa có cột nào."))}</span>`; return; }
      head.forEach((h, c) => {
        const lb = document.createElement("label");
        lb.className = "chk";
        const ck = document.createElement("input");
        ck.type = "checkbox"; ck.dataset.col = String(c);
        ck.checked = prev ? prev.has(c) : !!AnonTool.matchBuiltIn(h);
        lb.append(ck, document.createTextNode(h || T("Cột {n}", { n: c + 1 })));
        host.append(lb);
      });
    };
    const syncMode = () => {
      const isMask = $("csv-red-mode").value === "mask";
      $("csv-red-map-toggle").hidden = isMask;
      $("csv-red-restore-toggle").hidden = isMask;
      $("csv-red-clear").hidden = isMask;
      if (isMask) { $("csv-red-map-wrap").hidden = true; $("csv-red-restore-wrap").hidden = true; }
    };
    $("csv-redact-toggle").onclick = () => { $("csv-redact-bar").hidden = !$("csv-redact-bar").hidden; if (!$("csv-redact-bar").hidden) syncCols(); };
    $("csv-red-close").onclick = () => { $("csv-redact-bar").hidden = true; };
    $("csv-red-mode").onchange = syncMode;
    $("csv-red-restore-copy").onclick = () => Dom.copy($("csv-red-restore-out").value).then(ok => ctx.report(ok ? T("Đã sao chép kết quả.") : T("Trình duyệt chặn sao chép — hãy bôi đen kết quả rồi nhấn Ctrl+C."), ok ? "good" : "warn"));
    $("csv-red-run").onclick = () => {
      const cols = [...$("csv-red-cols").querySelectorAll("input:checked")].map(x => +x.dataset.col);
      if (!cols.length) return ctx.report(T("Hãy chọn ít nhất 1 cột để che."), "warn");
      const mode = $("csv-red-mode").value, opts = ui.readKinds();
      if (mode === "mask") {
        let count = 0;
        const next = ctx.rows().map(r => r.map((v, c) => cols.includes(c) && String(v ?? "").trim() ? (count++, FormatExtras.maskText(v)) : v));
        if (!count) return ctx.report(T("Không có ô có dữ liệu trong các cột đã chọn."), "muted");
        ctx.apply(next);
        return ctx.report(T("✔ Đã che {n} ô trong {k} cột.", { n: count, k: cols.length }), "good");
      }
      const r = AnonTool.redactCsvColumns(ctx.head(), ctx.rows(), cols, opts, ui.session);
      if (!r.count) return ctx.report(T("Không có ô có dữ liệu trong các cột đã chọn."), "muted");
      ctx.apply(r.rows);
      ui.refresh();
      ctx.report(T("✔ Đã che {n} vị trí ({k} bí danh duy nhất). Tự động che có thể sót — hãy đọc lại trước khi gửi.", { n: r.count, k: r.entries.length }), "good");
    };
    syncMode();
    return { syncCols, relang: () => { ui.relang(); syncCols(); } };
  }

  return { mount, renderMap, bindCsv };
})();

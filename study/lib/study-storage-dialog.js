// Hai hộp thoại trên study.html: (1) chọn Gộp 2 máy / Ghi đè khi khôi phục, (2) Quản lý dung lượng localStorage study.*.
const StudyStorageDialog = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const fmtKb = b => b >= 1000000 ? `${(b / 1000000).toFixed(2).replace(".", ",")} triệu ký tự` : b >= 1000 ? `${Math.round(b / 1000)} nghìn ký tự` : `${b} ký tự`;
  let importDlg = null, storageDlg = null;

  function readLocalStudy() {
    const out = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("study.")) out[k] = localStorage.getItem(k);
      }
    } catch { /* ignore */ }
    return out;
  }

  // Ghi an toàn theo quy tắc rollback: xóa các khóa đã đổi trước rồi mới ghi lại bản cũ nếu đầy bộ nhớ.
  function commitSafe(targetMap, prevMap) {
    const keys = Object.keys(targetMap);
    const changed = keys.filter(k => prevMap[k] !== targetMap[k]);
    const removed = Object.keys(prevMap).filter(k => !(k in targetMap));
    for (const k of removed) try { localStorage.removeItem(k); } catch { /* ignore */ }

    const written = [];
    let failed = false;
    for (const k of changed) {
      if (StudyProgress.restoreItem(k, targetMap[k])) written.push(k);
      else { failed = true; break; }
    }
    if (!failed) return { ok: true, count: keys.length };

    // Rollback: xóa hết mọi khóa đã đụng (gồm cả history bị freeSpace rút gọn) trước để giải phóng chỗ, rồi mới ghi lại bản cũ.
    const touched = new Set([...written, ...removed]);
    for (const k of Object.keys(prevMap)) {
      try { if (localStorage.getItem(k) !== prevMap[k]) touched.add(k); } catch { touched.add(k); }
    }
    for (const k of touched) try { localStorage.removeItem(k); } catch { /* ignore */ }
    const lost = [];
    for (const k of touched) {
      if (!(k in prevMap)) continue;
      try { localStorage.setItem(k, prevMap[k]); } catch { lost.push(k); }
    }
    return { ok: false, lost };
  }

  function ensureImportDlg() {
    if (importDlg) return importDlg;
    importDlg = el("dialog", "study-dlg");
    importDlg.id = "import-dialog";
    document.body.append(importDlg);
    return importDlg;
  }

  function openImport({ fileName, exportedAt, entries, onDone, onError }) {
    const dlg = ensureImportDlg();
    const when = exportedAt ? ` · xuất lúc ${new Date(exportedAt).toLocaleString("vi-VN")}` : "";
    const box = el("div", "dlg-body");
    box.append(
      el("h3", "dlg-title", "Khôi phục tiến độ học tập"),
      el("p", "dlg-desc", `File "${fileName}" chứa ${entries.length} mục dữ liệu${when}. Chọn cách khôi phục:`)
    );
    const optMerge = el("div", "dlg-opt is-rec");
    optMerge.append(
      el("b", "", "🔀 Gộp tiến độ (khuyên dùng cho 2 máy)"),
      el("p", "", "Gộp lịch sử thi, câu sai/SRS, câu đã gặp, ghi chú, Flashcard và XP của cả 2 máy mà không làm mất dữ liệu bên nào. Nhập lại cùng file không cộng trùng.")
    );
    const optOver = el("div", "dlg-opt is-warn");
    optOver.append(
      el("b", "", "♻ Ghi đè toàn bộ"),
      el("p", "", "Thay thế các khóa trùng trong file sao lưu bằng dữ liệu trong file (giống cách cũ). Dữ liệu mới hơn trên máy hiện tại ở các khóa trùng sẽ bị ghi đè.")
    );
    const actions = el("div", "dlg-actions");
    const btnMerge = el("button", "btn main", "🔀 Gộp tiến độ");
    const btnOver = el("button", "btn warn", "♻ Ghi đè toàn bộ");
    const btnCancel = el("button", "btn", "Hủy");
    btnMerge.type = btnOver.type = btnCancel.type = "button";
    btnCancel.onclick = () => dlg.close();

    const applyMode = mode => {
      const prev = readLocalStudy();
      const incoming = Object.fromEntries(entries);
      let target, msg;
      if (mode === "merge") {
        const { merged, stats } = StudyBackupMerge.mergeEntries(prev, incoming);
        target = merged;
        msg = `Đã gộp tiến độ: thêm ${stats.added}, cập nhật ${stats.updated}, giữ nguyên ${stats.kept} mục.`;
      } else {
        target = { ...prev, ...incoming };
        msg = `Đã khôi phục (ghi đè) ${entries.length} mục tiến độ.`;
      }
      const res = commitSafe(target, prev);
      dlg.close();
      if (!res.ok) {
        onError(res.lost.length
          ? `Bộ nhớ trình duyệt quá đầy, không thể ghi và không hoàn tác được ${res.lost.length} mục. Hãy nén lịch sử trong «💾 Bộ nhớ» rồi thử lại.`
          : "Bộ nhớ trình duyệt đầy, đã giữ nguyên dữ liệu cũ. Hãy mở «💾 Bộ nhớ» để nén lịch sử cũ rồi thử lại.");
        return;
      }
      if (typeof StudySeen !== "undefined") StudySeen.fillFromHistories();
      if (typeof StudyBookmarks !== "undefined") StudyBookmarks.migrateLegacy();
      onDone(msg);
    };

    btnMerge.onclick = () => applyMode("merge");
    btnOver.onclick = () => applyMode("overwrite");
    actions.append(btnMerge, btnOver, btnCancel);
    box.append(optMerge, optOver, actions);
    dlg.replaceChildren(box);
    dlg.showModal();
  }

  function ensureStorageDlg() {
    if (storageDlg) return storageDlg;
    storageDlg = el("dialog", "study-dlg wide");
    storageDlg.id = "storage-dialog";
    document.body.append(storageDlg);
    return storageDlg;
  }

  function renderStorage(dlg, onChange) {
    const info = StudyBackupMerge.estimateUsage(localStorage);
    const pct = Math.min(100, Math.round((info.totalBytes / info.limitBytes) * 100));
    const box = el("div", "dlg-body");
    const head = el("div", "dlg-head");
    head.append(el("h3", "dlg-title", "💾 Quản lý bộ nhớ ôn tập (localStorage)"));
    const closeBtn = el("button", "btn sm", "Đóng");
    closeBtn.type = "button"; closeBtn.onclick = () => dlg.close();
    head.append(closeBtn);
    box.append(head);

    box.append(el("p", "dlg-desc", `Đang dùng ${fmtKb(info.totalBytes)} / ~5,24 triệu ký tự (${pct}%). Lịch sử thi chiếm nhiều nhất — nén lịch sử chỉ rút gọn văn bản câu cũ, vẫn giữ đủ điểm số và biểu đồ.`));
    const bar = el("div", "st-bar");
    for (const c of Object.values(info.categories)) {
      if (!c.bytes) continue;
      const seg = el("span", "st-seg");
      seg.style.width = `${Math.max(1.5, (c.bytes / Math.max(info.totalBytes, 1)) * 100)}%`;
      seg.style.background = c.color;
      seg.title = `${c.label}: ${fmtKb(c.bytes)}`;
      bar.append(seg);
    }
    const leg = el("div", "st-legend");
    for (const c of Object.values(info.categories)) {
      if (!c.bytes) continue;
      const item = el("span", "st-leg");
      const dot = el("i"); dot.style.background = c.color;
      item.append(dot, document.createTextNode(`${c.label}: ${fmtKb(c.bytes)}`));
      leg.append(item);
    }
    const topAct = el("div", "dlg-actions left");
    const btnCompress = el("button", "btn main sm", "🗜 Nén toàn bộ lịch sử cũ");
    btnCompress.type = "button";
    btnCompress.onclick = () => { StudyProgress.freeSpace(); onChange(); renderStorage(dlg, onChange); };
    topAct.append(btnCompress);
    box.append(bar, leg, topAct);

    const rows = Object.values(info.bySlug).sort((a, b) => b.bytes - a.bytes);
    if (!rows.length) {
      box.append(el("p", "dash-muted", "Chưa có dữ liệu môn học nào trong trình duyệt."));
    } else {
      const tbl = el("table", "st-tbl");
      tbl.append(el("thead"));
      tbl.querySelector("thead").innerHTML = "<tr><th>Môn</th><th>Lịch sử</th><th>Dung lượng</th><th>Thao tác</th></tr>";
      const tb = el("tbody");
      for (const r of rows) {
        const tr = el("tr"), code = r.slug.toUpperCase();
        tr.append(el("td", "", code), el("td", "", `${r.historyCount} lần (${r.fullCount} đầy đủ)`), el("td", "", fmtKb(r.bytes)));
        const td = el("td", "st-act");
        if (r.fullCount > 1) {
          const bSlim = el("button", "btn sm", "Rút gọn"); bSlim.type = "button";
          bSlim.title = "Chỉ giữ nguyên văn 1 lần thi gần nhất của môn này";
          bSlim.onclick = () => {
            try {
              const hk = `study.${r.slug}.history`, h = JSON.parse(localStorage.getItem(hk));
              if (Array.isArray(h)) localStorage.setItem(hk, JSON.stringify(StudyProgress.compactHistory(h, 1)));
            } catch { /* ignore */ }
            onChange(); renderStorage(dlg, onChange);
          };
          td.append(bSlim);
        }
        if (r.historyCount > 0) {
          const bDel = el("button", "btn sm warn", "Xóa lịch sử"); bDel.type = "button";
          bDel.onclick = () => {
            if (!confirm(`Xóa ${r.historyCount} lần lịch sử thi môn ${code}?\n(Câu sai, câu đã gặp và ghi chú vẫn được giữ nguyên.)`)) return;
            try { localStorage.removeItem(`study.${r.slug}.history`); } catch { /* ignore */ }
            onChange(); renderStorage(dlg, onChange);
          };
          td.append(bDel);
        }
        tr.append(td); tb.append(tr);
      }
      tbl.append(tb); box.append(tbl);
    }
    dlg.replaceChildren(box);
  }

  function openStorage(onChange) {
    const dlg = ensureStorageDlg();
    renderStorage(dlg, onChange);
    dlg.showModal();
  }

  function updateBadge(btn) {
    if (!btn || typeof StudyBackupMerge === "undefined") return;
    const { totalBytes } = StudyBackupMerge.estimateUsage(localStorage);
    const high = totalBytes > 3.5 * 1024 * 1024;
    btn.textContent = high ? `⚠ Bộ nhớ (${fmtKb(totalBytes)})` : "💾 Bộ nhớ";
    btn.title = `Quản lý dung lượng localStorage study.* (đang dùng ${fmtKb(totalBytes)} / ~5,24 triệu ký tự)`;
  }

  return { openImport, openStorage, updateBadge, commitSafe };
})();
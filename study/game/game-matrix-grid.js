// Game #11: Ô ma trận — kéo thả thẻ nội dung vào đúng ô bị che trong bảng ma trận so sánh.
const GameMatrixGrid = (() => {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function setup(ctx) {
    const matrices = GameMatrixGridLogic.selectMatrices(ctx.data, ctx.opts.topic);
    if (!matrices.length) {
      ctx.root.replaceChildren(el("div", "card", "Môn chưa có dữ liệu ma trận so sánh."));
      return () => {};
    }

    let dd = null, selId = null, curIdx = 0;
    const timers = new Set();
    const clearTimers = () => { timers.forEach(clearTimeout); timers.clear(); };
    const clearDd = () => { if (dd) { dd.destroy(); dd = null; } };

    const bar = el("div", "g-bar");
    const sel = document.createElement("select");
    sel.setAttribute("aria-label", "Chọn ma trận so sánh");
    matrices.forEach((m, i) => {
      const opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = m.label || ("Ma trận " + (i + 1));
      sel.append(opt);
    });
    const progChip = el("span", "chip");
    const bonusChip = el("span", "chip ok");
    bonusChip.hidden = true;
    bar.append(sel, progChip, bonusChip);

    const card = el("div", "g-card");
    const tblWrap = el("div", "mx-game-wrap");
    const fb = el("div", "g-fb");
    fb.hidden = true;
    const trayHead = el("div", "g-meta");
    const tray = el("div", "df-tray");
    card.append(tblWrap, fb, trayHead, tray);
    ctx.root.replaceChildren(bar, card);

    function startMatrix(mIdx) {
      clearDd();
      clearTimers();
      selId = null;
      curIdx = mIdx;
      const round = GameMatrixGridLogic.buildRound(matrices[mIdx], ctx.rng);
      const cardMap = new Map(round.cards.map(c => [c.id, c]));
      const remaining = new Set(round.cards.map(c => c.id));
      const filled = new Map();
      const doneRows = new Set(), doneCols = new Set();
      let rightCount = 0, bonus = 0, penalty = 0;
      const cellEls = new Map();

      fb.hidden = true;
      bonusChip.hidden = true;

      const syncProg = () => {
        progChip.textContent = "Đã điền " + filled.size + "/" + round.hiddenKeys.size;
        if (bonus > 0) { bonusChip.textContent = "Thưởng hàng/cột: +" + bonus; bonusChip.hidden = false; }
        trayHead.replaceChildren(
          el("strong", null, "Khay thẻ (" + remaining.size + " còn lại)"),
          el("span", "muted", "Kéo thẻ vào ô trống hoặc chọn thẻ rồi chọn ô")
        );
      };

      const renderTable = () => {
        const m = round.matrix;
        const tbl = el("table", "mx-game-tbl");
        const thead = el("thead"), trh = el("tr");
        trh.append(el("th", null, m.rowHead || "Tiêu chí"));
        m.cols.forEach(c => trh.append(el("th", null, c)));
        thead.append(trh);

        const tbody = el("tbody");
        cellEls.clear();
        m.rows.forEach((row, r) => {
          const tr = el("tr");
          const rh = el("th", null, row.h);
          rh.scope = "row";
          tr.append(rh);
          m.cols.forEach((colLabel, c) => {
            const key = r + ":" + c, info = round.cellsByKey.get(key), td = el("td", "mx-gcell");
            if (!info || !info.hidden) { td.classList.add("is-hint"); td.textContent = info ? info.t : "—"; }
            else if (filled.has(key)) { td.classList.add("is-filled"); td.textContent = filled.get(key); }
            else {
              td.classList.add("is-blank"); td.dataset.drop = key;
              td.setAttribute("tabindex", "0"); td.setAttribute("role", "button");
              td.setAttribute("aria-label", "Ô trống: " + row.h + " — " + colLabel);
              td.textContent = "?";
              td.onclick = () => { if (selId) tryPlace(selId, key, td); };
            }
            cellEls.set(key, td);
            tr.append(td);
          });
          tbody.append(tr);
        });
        tbl.append(thead, tbody);
        tblWrap.replaceChildren(tbl);
      };

      const renderTray = () => {
        tray.replaceChildren();
        for (const c of round.cards) {
          if (!remaining.has(c.id)) continue;
          const b = el("button", "df-chip" + (selId === c.id ? " is-sel" : ""), c.text);
          b.type = "button";
          b.dataset.drag = c.id;
          b.onclick = () => { selId = selId === c.id ? null : c.id; renderTray(); };
          tray.append(b);
        }
        if (dd) dd.refresh();
      };

      function appendPostGameRefs(matrix) {
        const refs = GameMatrixGridLogic.collectRefQuestions(matrix);
        if (!refs.length) return;
        const box = el("div", "card mx-refs-card");
        box.append(el("h3", null, "Câu căn cứ trong ma trận (" + refs.length + ")"));
        const wrap = el("div", "res-links");
        for (const r of refs) {
          const a = el("a", "btn sm", r.label);
          a.href = ctx.links.browse({ q: r.q });
          wrap.append(a);
        }
        box.append(wrap);
        ctx.root.append(box);
      }

      function tryPlace(cid, cellKey, zoneEl) {
        const c = cardMap.get(cid);
        const cell = round.cellsByKey.get(cellKey);
        if (!c || !cell || !remaining.has(cid)) return false;
        selId = null;
        if (GameMatrixGridLogic.canPlace(round, c.text, cellKey, filled)) {
          remaining.delete(cid);
          filled.set(cellKey, c.text);
          rightCount++;
          const lines = GameMatrixGridLogic.completedLines(round, filled, doneRows, doneCols);
          const lineCount = lines.newRows.length + lines.newCols.length;
          const addBonus = lineCount * 15;
          bonus += addBonus;
          ctx.correct({ title: c.text, points: 10 + addBonus });
          fb.className = "g-fb ok";
          const msg = addBonus ? ("Đúng ô! Thưởng +" + addBonus + " điểm đủ " + lineCount + " hàng/cột.") : "Đúng ô!";
          fb.replaceChildren(el("b", null, msg));
          fb.hidden = false;
          syncProg();
          renderTable();
          renderTray();
          if (remaining.size === 0) {
            clearDd(); clearTimers();
            ctx.finish({ score: Math.max(0, rightCount * 10 + bonus - penalty) });
            appendPostGameRefs(round.matrix);
          }
          return true;
        }
        penalty += 3;
        const rowTitle = round.matrix.rows[cell.r]?.h || "";
        const colTitle = round.matrix.cols[cell.c] || "";
        ctx.wrong(
          { title: rowTitle + " · " + colTitle },
          { answer: cell.t, topic: round.matrix.topic || "", q: cell.q[0] || "" }
        );
        const td = zoneEl || cellEls.get(cellKey);
        if (td) {
          td.classList.add("is-wrong");
          const tid = setTimeout(() => { timers.delete(tid); td.classList.remove("is-wrong"); }, 450);
          timers.add(tid);
        }
        fb.className = "g-fb bad";
        fb.replaceChildren(el("b", null, "Chưa khớp ô này (−3 điểm) — thẻ bật về khay."));
        fb.hidden = false;
        renderTray();
        return false;
      }

      syncProg();
      renderTable();
      renderTray();
      dd = DragDrop.attach(card, {
        cardSelector: "[data-drag]",
        dropSelector: "[data-drop]",
        onDrop: (cardEl, zoneEl) => tryPlace(cardEl.dataset.drag, zoneEl.dataset.drop, zoneEl)
      });
    }

    sel.onchange = () => startMatrix(Number(sel.value) || 0);
    startMatrix(curIdx);
    return () => { clearDd(); clearTimers(); };
  }

  if (typeof GameEngine !== "undefined") GameEngine.register({ id: "matrix-grid", setup });
  return { setup };
})();

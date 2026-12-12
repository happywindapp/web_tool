// Game #2: Xếp quy trình — kéo thẻ hoặc dùng nút ↑/↓ sắp xếp đúng trình tự bước.
const GameProcessSequence = (() => {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const mkBtn = (cls, txt, label, fn, dis) => {
    const b = el("button", cls, txt);
    b.type = "button";
    if (label) b.setAttribute("aria-label", label);
    if (dis) b.disabled = true;
    b.onclick = fn;
    return b;
  };

  function setup(ctx) {
    const procs = GameProcessSequenceLogic.extractProcesses(ctx.data);
    if (!procs.length) {
      ctx.root.replaceChildren(el("div", "card", "Môn chưa có quy trình 4–8 bước phù hợp."));
      return () => {};
    }

    let dd = null;
    const bar = el("div", "g-bar");
    const sel = el("select");
    sel.setAttribute("aria-label", "Chọn quy trình");
    procs.forEach((p, i) => {
      const o = el("option", null, p.label + " (" + p.steps.length + " bước)");
      o.value = String(i);
      sel.append(o);
    });
    bar.append(sel);
    const stage = el("div");
    ctx.root.replaceChildren(bar, stage);

    function mountProcess(proc) {
      if (dd) { dd.destroy(); dd = null; }
      const n = proc.steps.length;
      const byId = new Map(proc.steps.map(s => [s.id, s]));
      let slots = Array(n).fill(null);
      let tray = GameProcessSequenceLogic.shuffleSteps(proc.steps, ctx.rng).map(s => s.id);
      const locked = Array(n).fill(false);
      let wrongSlots = new Set(), selectedId = null, checks = 0, hints = 0, penalty = 0;

      const card = el("div", "g-card");
      const meta = el("div", "g-meta");
      meta.append(el("span", "chip", n + " bước"), el("span", "muted", "Kéo thẻ vào ô 1.." + n + ", chạm thẻ rồi chạm ô, hoặc dùng nút ↑/↓."));
      const layout = el("div", "ps-layout");
      const slotsCol = el("div", "ps-slots"), trayCol = el("div", "ps-tray");
      layout.append(slotsCol, trayCol);
      const fb = el("div", "g-fb"); fb.hidden = true;
      const btnCheck = mkBtn("main", "Kiểm tra", "", onCheck, true);
      const btnHint = mkBtn("warn", "Gợi ý (−5đ)", "", onHint, false);
      const acts = el("div", "actions");
      acts.append(btnCheck, btnHint);
      card.append(meta, layout, fb, acts);
      stage.replaceChildren(card);

      function placeCard(stepId, slotIdx) {
        if (locked[slotIdx] || !byId.has(stepId)) return false;
        const fromSlot = slots.indexOf(stepId);
        if (fromSlot >= 0 && locked[fromSlot]) return false;
        const prev = slots[slotIdx];
        if (fromSlot >= 0) { slots[fromSlot] = prev || null; slots[slotIdx] = stepId; }
        else { tray = tray.filter(id => id !== stepId); if (prev) tray.push(prev); slots[slotIdx] = stepId; }
        wrongSlots.delete(slotIdx);
        selectedId = null;
        render();
        return true;
      }

      function moveSlot(idx, delta) {
        const target = idx + delta;
        if (target < 0 || target >= n || locked[idx] || locked[target]) return;
        [slots[target], slots[idx]] = [slots[idx], slots[target]];
        wrongSlots.delete(idx); wrongSlots.delete(target);
        render();
      }

      function removeFromSlot(idx) {
        if (locked[idx] || !slots[idx]) return;
        tray.push(slots[idx]);
        slots[idx] = null;
        wrongSlots.delete(idx);
        render();
      }

      function render() {
        slotsCol.replaceChildren();
        for (let i = 0; i < n; i++) {
          const sid = slots[i];
          const cls = "ps-slot" + (sid ? " has-card" : "") + (locked[i] ? " is-right" : "") + (wrongSlots.has(i) ? " is-wrong" : "");
          const row = el("div", cls);
          row.dataset.drop = String(i);
          row.append(el("span", "ps-num", String(i + 1)));
          const body = el("div", "ps-body" + (sid ? "" : " muted"), sid ? byId.get(sid).text : "Thả bước " + (i + 1) + " vào đây");
          row.append(body);
          if (sid && !locked[i]) {
            row.dataset.drag = sid;
            const act = el("div", "ps-acts");
            act.append(
              mkBtn("sm", "↑", "Đưa bước lên trên", e => { e.stopPropagation(); moveSlot(i, -1); }, i === 0 || locked[i - 1]),
              mkBtn("sm", "↓", "Đưa bước xuống dưới", e => { e.stopPropagation(); moveSlot(i, 1); }, i === n - 1 || locked[i + 1]),
              mkBtn("sm danger", "×", "Trả thẻ về khay", e => { e.stopPropagation(); removeFromSlot(i); }, false)
            );
            row.append(act);
          }
          row.onclick = () => { if (selectedId && !locked[i]) placeCard(selectedId, i); };
          slotsCol.append(row);
        }

        trayCol.replaceChildren(el("strong", null, "Khay thẻ bước (" + tray.length + " còn lại)"));
        for (const sid of tray) {
          const b = mkBtn("ps-card" + (selectedId === sid ? " is-sel" : ""), byId.get(sid).text, "", () => {
            if (selectedId === sid) {
              const emptyIdx = slots.findIndex(x => x === null);
              if (emptyIdx >= 0) { placeCard(sid, emptyIdx); return; }
              selectedId = null;
            } else selectedId = sid;
            render();
          }, false);
          b.dataset.drag = sid;
          trayCol.append(b);
        }

        btnCheck.disabled = slots.some(x => x === null);
        btnHint.disabled = locked.every(Boolean);
        if (dd) dd.refresh();
      }

      function onHint() {
        const idx = proc.steps.findIndex((st, i) => !locked[i] && slots[i] !== st.id);
        if (idx < 0) return;
        const expected = proc.steps[idx];
        placeCard(expected.id, idx);
        locked[idx] = true;
        hints++; penalty += 5;
        fb.className = "g-fb ok";
        fb.replaceChildren(el("b", null, "Gợi ý Bước " + (idx + 1) + ": " + expected.text), el("div", "g-exp", expected.desc || ""));
        fb.hidden = false;
        render();
      }

      function onCheck() {
        checks++;
        wrongSlots = new Set();
        const wrongNotes = [];
        for (let i = 0; i < n; i++) {
          if (locked[i]) continue;
          const expected = proc.steps[i];
          if (slots[i] === expected.id) {
            locked[i] = true;
            ctx.correct({ title: expected.text });
          } else {
            wrongSlots.add(i);
            ctx.wrong(proc.label + " — Bước " + (i + 1), { answer: expected.text, explain: expected.desc, topic: proc.topic });
            wrongNotes.push("Bước " + (i + 1) + ": " + expected.text + (expected.desc ? " — " + expected.desc : ""));
          }
        }
        if (wrongSlots.size === 0) {
          ctx.finish({ score: Math.max(0, n * 10 - penalty), stars: GameProcessSequenceLogic.calcProcessStars(checks, hints) });
          return;
        }
        fb.className = "g-fb bad";
        fb.replaceChildren(el("b", null, "Còn " + wrongSlots.size + " bước chưa đúng vị trí (tô đỏ)."), ...wrongNotes.map(t => el("div", "g-exp", t)));
        fb.hidden = false;
        render();
      }

      dd = DragDrop.attach(card, {
        cardSelector: "[data-drag]", dropSelector: "[data-drop]",
        onDrop: (cardEl, zoneEl) => placeCard(cardEl.dataset.drag, Number(zoneEl.dataset.drop))
      });
      render();
    }

    sel.onchange = () => mountProcess(procs[Number(sel.value)] || procs[0]);
    mountProcess(procs[0]);
    return () => { if (dd) { dd.destroy(); dd = null; } };
  }

  if (typeof GameEngine !== "undefined") GameEngine.register({ id: "process-sequence", setup });
  return { setup };
})();

// Game #4: Ba giỏ phân loại — phân loại đặc điểm vào đúng vùng của sơ đồ Venn 2 hoặc 3 vòng.
const GameVennThreeBaskets = (() => {
  const MODE2_KEYS = ["left", "both", "right"];
  const MODE3_KEYS = ["a", "b", "c", "ab", "ac", "bc", "all"];

  function extractVenns(data) {
    const raw = data?.diagram?.venns || [];
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const v = raw[i];
      if (!v) continue;
      const mode = v.mode === 3 ? 3 : 2;
      const keys = mode === 3 ? MODE3_KEYS : MODE2_KEYS;
      const zones = [];
      for (const k of keys) {
        const z = v[k];
        if (!z || !Array.isArray(z.items) || !z.items.length) continue;
        zones.push({ key: k, title: z.title || k.toUpperCase(), items: z.items.filter(Boolean) });
      }
      if (zones.length >= 2) {
        out.push({ id: v.id || ("venn-" + i), label: v.label || ("Sơ đồ Venn " + (i + 1)), mode, zones });
      }
    }
    return out;
  }

  function buildVennRound(venn, rng) {
    const cards = [];
    let seq = 0;
    for (const z of (venn?.zones || [])) {
      for (const text of z.items) {
        cards.push({ id: "vc-" + (++seq), text, zoneKey: z.key, zoneTitle: z.title });
      }
    }
    return { venn, zones: venn?.zones || [], cards: rng.shuffle(cards) };
  }

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function setup(ctx) {
    const venns = extractVenns(ctx.data);
    if (!venns.length) {
      ctx.root.replaceChildren(el("div", "card", "Môn chưa có sơ đồ Venn phù hợp."));
      return () => {};
    }

    let dd = null, selId = null, curIdx = 0;
    const clearDd = () => { if (dd) { dd.destroy(); dd = null; } };

    const bar = el("div", "g-bar");
    const sel = document.createElement("select");
    sel.setAttribute("aria-label", "Chọn sơ đồ Venn");
    venns.forEach((v, i) => {
      const opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = v.label + (v.mode === 3 ? " (Nâng cao)" : "");
      sel.append(opt);
    });
    const modeChip = el("span", "chip");
    const progChip = el("span", "chip");
    bar.append(sel, modeChip, progChip);

    const card = el("div", "g-card");
    const board = el("div", "venn-board");
    const fb = el("div", "g-fb");
    fb.hidden = true;
    const trayHead = el("div", "g-meta");
    const tray = el("div", "df-tray");
    card.append(board, fb, trayHead, tray);
    ctx.root.replaceChildren(bar, card);

    function startVenn(vIdx) {
      clearDd();
      selId = null;
      curIdx = vIdx;
      const round = buildVennRound(venns[vIdx], ctx.rng);
      const cardMap = new Map(round.cards.map(c => [c.id, c]));
      const remaining = new Set(round.cards.map(c => c.id));
      const placed = new Map(round.zones.map(z => [z.key, []]));

      modeChip.textContent = round.venn.mode === 3 ? "Nâng cao (" + round.zones.length + " vùng)" : "3 giỏ cơ bản";
      modeChip.className = round.venn.mode === 3 ? "chip warn" : "chip";
      fb.hidden = true;

      const syncProg = () => {
        const done = round.cards.length - remaining.size;
        progChip.textContent = "Đã xếp " + done + "/" + round.cards.length;
        trayHead.replaceChildren(
          el("strong", null, "Khay thẻ (" + remaining.size + " còn lại)"),
          el("span", "muted", "Kéo thẻ hoặc chạm chọn thẻ rồi chạm giỏ")
        );
      };

      const renderZones = () => {
        board.className = "venn-board" + (round.zones.length > 3 ? " is-adv" : "");
        board.replaceChildren();
        for (const z of round.zones) {
          const box = el("div", "venn-zone");
          box.dataset.drop = z.key;
          box.setAttribute("tabindex", "0");
          const head = el("div", "venn-zh");
          const list = placed.get(z.key);
          head.append(el("span", null, z.title), el("span", "chip", list.length + "/" + z.items.length));
          const itemsEl = el("div", "venn-items");
          for (const c of list) itemsEl.append(el("div", "venn-placed", c.text));
          if (!list.length) itemsEl.append(el("div", "muted venn-empty", "Thả thẻ vào đây"));
          box.append(head, itemsEl);
          box.onclick = () => { if (selId) tryPlace(selId, z.key, box); };
          board.append(box);
        }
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

      function tryPlace(cid, zKey, zoneEl) {
        const c = cardMap.get(cid);
        if (!c || !remaining.has(cid)) return false;
        selId = null;
        if (c.zoneKey === zKey) {
          remaining.delete(cid);
          placed.get(zKey).push(c);
          ctx.correct({ title: c.text });
          fb.className = "g-fb ok";
          fb.replaceChildren(el("b", null, "Đúng giỏ!"), el("div", null, c.text + " → " + c.zoneTitle));
          fb.hidden = false;
          syncProg();
          renderZones();
          renderTray();
          if (remaining.size === 0) { clearDd(); ctx.finish(); }
          return true;
        }
        ctx.wrong({ title: c.text }, { answer: c.zoneTitle, explain: "Thuộc vùng: " + c.zoneTitle });
        if (zoneEl) {
          zoneEl.classList.add("is-wrong");
          setTimeout(() => zoneEl.classList.remove("is-wrong"), 450);
        }
        fb.className = "g-fb bad";
        fb.replaceChildren(
          el("b", null, "Chưa đúng giỏ — thẻ quay lại khay."),
          el("div", null, "Vùng đúng: " + c.zoneTitle)
        );
        fb.hidden = false;
        renderTray();
        return false;
      }

      syncProg();
      renderZones();
      renderTray();
      dd = DragDrop.attach(card, {
        cardSelector: "[data-drag]",
        dropSelector: "[data-drop]",
        onDrop: (cardEl, zoneEl) => tryPlace(cardEl.dataset.drag, zoneEl.dataset.drop, zoneEl)
      });
    }

    sel.onchange = () => startVenn(Number(sel.value) || 0);
    startVenn(curIdx);
    return clearDd;
  }

  if (typeof GameEngine !== "undefined") GameEngine.register({ id: "venn-three-baskets", setup });
  return { extractVenns, buildVennRound, MODE2_KEYS, MODE3_KEYS };
})();

// Vẽ tab "Nhận dạng bài" và "Cornell Notes" cho 11 trang Study Flowchart.
const FlowchartRecognizeCornell = (() => {
  const { $, el, norm } = FlowchartSvg;

  function renderRecognize(ctx) {
    const { RECOGNIZE } = ctx;
    const { code, tabs, items } = RECOGNIZE, words = norm($("rc-search").value).split(/\s+/).filter(Boolean);
    const hits = items.filter(it => {
      const hay = norm([it.t, it.kw, ...it.ask, ...it.give].join(" "));
      return words.every(w => hay.includes(w));
    });
    $("rc-sub").textContent = `${items.length} dạng bài tính toán của môn ${code}, nhóm theo chủ đề. Đọc đề → khớp "Đề hỏi" và "Đề cho" → mở máy tính giải từng bước.`;
    $("rc-count").textContent = `Hiển thị ${hits.length}/${items.length} dạng`;
    $("rc-groups").replaceChildren(...tabs.map(([tab, label]) => {
      const list = hits.filter(it => it.tab === tab);
      if (!list.length) return document.createTextNode("");
      const g = el("details", "rc-group"), grid = el("div", "rc-list");
      g.open = true;
      g.append(el("summary", null, `${label} (${list.length} dạng)`), grid);
      grid.append(...list.map(it => {
        const card = el("div", "rc-item"), ask = el("p"), give = el("p");
        ask.append(el("b", null, "Đề hỏi: "), document.createTextNode(it.ask.join(" · ")));
        give.append(el("b", null, "Đề cho: "), document.createTextNode(it.give.join(" · ")));
        const a = el("a", "practice-link", "Giải bằng máy tính →");
        a.href = "../tools/securities-exam-calculator.html?subject=" + encodeURIComponent(code) + (it.id ? "&calc=" + encodeURIComponent(it.id) : "&tab=" + encodeURIComponent(it.tab));
        card.append(el("h4", null, it.t), ask, give, a);
        return card;
      }));
      return g;
    }));
  }

  function initCornellFilter(ctx) {
    const { CORNELL } = ctx;
    $("cn-filter").replaceChildren(
      new Option(`Tất cả ${CORNELL.length} chủ đề`, ""),
      ...CORNELL.map(c => new Option(c.topic, c.id))
    );
  }

  function renderCornell(ctx) {
    const { state, CORNELL } = ctx;
    const f = $("cn-filter").value, recall = $("cn-recall").checked;
    $("cn-reveal-all").hidden = !recall;
    const list = $("cn-list");
    list.classList.toggle("recall-on", recall);

    let items = f ? CORNELL.filter(c => c.id === f) : CORNELL;
    if (ctx.filterCornell) items = ctx.filterCornell(items);
    if (!items.length) {
      list.replaceChildren(el("p", "muted", "Không có chủ đề nào khớp bộ lọc hiện tại."));
      return;
    }
    list.replaceChildren(...items.map(c => {
      const mastered = state.mastered.has(c.id);
      const sheet = el("article", "cornell-sheet" + (mastered ? " is-mastered" : ""));
      sheet.dataset.id = c.id;

      const head = el("div", "cornell-head");
      head.append(el("h3", null, c.topic));

      const rightCtrl = el("div");
      rightCtrl.style.cssText = "display:flex;align-items:center;gap:8px;flex-wrap:wrap";
      if (ctx.cornellBadgeEl) {
        const bEl = ctx.cornellBadgeEl(c.id);
        if (bEl) rightCtrl.append(bEl);
      }
      if (recall) {
        const revBtn = el("button", "sm", "Hiện/Ẩn đáp án");
        revBtn.onclick = () => sheet.classList.toggle("revealed");
        rightCtrl.append(revBtn);
      }
      const lbl = el("label", "mastered-chk"), chk = el("input");
      chk.type = "checkbox"; chk.checked = mastered;
      chk.onchange = () => {
        chk.checked ? state.mastered.add(c.id) : state.mastered.delete(c.id);
        ctx.saveMastered();
        sheet.classList.toggle("is-mastered", chk.checked);
      };
      lbl.append(chk, document.createTextNode("Đã thuộc"));
      rightCtrl.append(...ctx.makeTopicActions(c.id), lbl);
      head.append(rightCtrl);

      const body = el("div", "cornell-body"), cues = el("div", "cornell-cues"), notes = el("div", "cornell-notes");
      cues.append(el("div", "cornell-col-title", "Cues · Câu hỏi gợi nhớ"));
      const cul = el("ul"); c.cues.forEach(q => cul.append(el("li", null, q))); cues.append(cul);

      notes.append(el("div", "cornell-col-title", "Notes · Nội dung cốt lõi"), el("div", "recall-hint", "💡 Tự trả lời cột bên trái rồi bấm vào vùng mờ để kiểm tra"));
      const nul = el("ul", "note-blur"); c.notes.forEach(n => nul.append(el("li", null, n)));
      nul.onclick = () => { if (recall) sheet.classList.toggle("revealed"); };
      notes.append(nul);
      body.append(cues, notes);

      const sum = el("div", "cornell-summary"), span = el("span", "note-blur", c.summary);
      span.onclick = () => { if (recall) sheet.classList.toggle("revealed"); };
      sum.append(el("b", null, "Tóm tắt 1 câu: "), span);

      sheet.append(head, body, sum);
      return sheet;
    }));
  }

  return { renderRecognize, initCornellFilter, renderCornell };
})();

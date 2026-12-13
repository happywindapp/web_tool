// Hiển thị màn kết quả trò chơi: điểm, tỷ lệ đúng, sao, danh sách câu sai và nút điều hướng.
const GameResult = (() => {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function render(root, p) {
    const { title, score, pct, right, total, timeText, stars, wrongs, links, reward, next, onAgain, onSwitch, onExit } = p;
    root.replaceChildren();
    const card = el("div", "card res-card");
    card.append(el("h2", null, "Kết quả: " + title));

    const starRow = el("div", "res-stars", "★".repeat(stars) + "☆".repeat(3 - stars));
    starRow.setAttribute("aria-label", stars + " trên 3 sao");
    card.append(starRow);

    const tiles = el("div", "tiles");
    [
      ["acc", String(score), "Điểm"],
      ["ok", pct + "% (" + right + "/" + total + ")", "Tỷ lệ đúng"],
      ["warn", timeText, "Thời gian"],
      ["acc", stars + " / 3 ★", "Đánh giá"]
    ].forEach(([tone, val, lbl]) => {
      const t = el("div", "tile " + tone);
      t.append(el("b", null, val), el("span", null, lbl));
      tiles.append(t);
    });
    card.append(tiles);
    if (reward && typeof GameRewardsView !== "undefined") {
      const rw = GameRewardsView.renderResultReward(reward);
      if (rw) card.append(rw);
    }

    if (wrongs && wrongs.length) {
      card.append(el("h3", null, "Mục cần xem lại (" + wrongs.length + ")"));
      const list = el("div", "res-wrongs");
      for (const w of wrongs) {
        const item = el("div", "res-item");
        item.append(el("div", "res-q", w.title || ""));
        if (w.answer) item.append(el("div", "res-ans", "Đáp án đúng: " + w.answer));
        if (w.explain) item.append(el("div", "res-exp", w.explain));
        const row = el("div", "res-links");
        if (w.topic || w.q) {
          const a1 = el("a", "btn sm", "Xem trong ngân hàng đề");
          a1.href = links.browse({ topic: w.topic, q: w.q });
          row.append(a1);
        }
        if (w.topic) {
          const a2 = el("a", "btn sm", "Xem sơ đồ");
          a2.href = links.flowchart(w.topic);
          row.append(a2);
        }
        if (row.childNodes.length) item.append(row);
        list.append(item);
      }
      card.append(list);
    }

    const acts = el("div", "actions");
    const mkBtn = (cls, label, fn) => {
      const b = el("button", cls, label);
      b.type = "button";
      b.onclick = () => { if (fn) fn(); };
      return b;
    };
    if (next && typeof next.run === "function") {
      acts.append(mkBtn("main", next.label || "Tiếp tục", next.run));
    } else {
      acts.append(mkBtn("main", "Chơi lại", onAgain));
    }
    if (onSwitch) acts.append(mkBtn(null, "Đổi game", onSwitch));
    acts.append(mkBtn(null, "Về hub", onExit));
    card.append(acts);
    root.append(card);
  }

  return { render };
})();

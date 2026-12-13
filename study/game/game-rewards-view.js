// Giao diện lớp thưởng: dải XP hub, bảng 10 huy hiệu, dòng thưởng kết quả và tổng kết thử thách ngày.
const GameRewardsView = (() => {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function fmtDate(ts) {
    const d = new Date(ts);
    return String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0") + "/" + d.getFullYear();
  }

  function renderHubStrip(profile, opts = {}) {
    const lv = GameRewardsProfile.levelOf(profile.xp);
    const badges = profile.badges || {};
    const earned = Object.keys(badges).length;
    const total = GameRewardsProfile.BADGES.length;
    const wrap = el("div", "card rw-strip");
    const row = el("div", "rw-row");

    const lvPill = el("span", "code-pill", "Cấp " + lv.level);
    const xpTxt = el("strong", "rw-xp", profile.xp + " XP");
    const bar = el("div", "rw-bar");
    bar.title = "Tiến độ tới Cấp " + (lv.level + 1) + ": " + lv.inLevel + "/" + lv.needed + " XP";
    const fill = el("div", "rw-fill");
    fill.style.width = lv.pct + "%";
    bar.append(fill);
    const nextTxt = el("span", "muted rw-next", lv.inLevel + "/" + lv.needed);

    const streak = el("span", "chip" + (profile.streak.cur > 0 ? " ok" : ""), "🔥 " + profile.streak.cur + " ngày");
    if (profile.streak.best > 0) streak.title = "Chuỗi dài nhất: " + profile.streak.best + " ngày";

    const badgeBtn = el("button", "sm rw-badge-btn", "🏅 " + earned + "/" + total);
    badgeBtn.type = "button";
    badgeBtn.setAttribute("aria-expanded", "false");

    row.append(lvPill, xpTxt, bar, nextTxt, streak, badgeBtn);
    wrap.append(row);

    if (opts.storageErr) {
      const warn = el("div", "rw-warn", "⚠ " + opts.storageErr);
      warn.setAttribute("role", "status");
      wrap.append(warn);
    }

    const drawer = el("div", "rw-badges");
    drawer.hidden = true;
    const grid = el("div", "rw-badge-grid");
    for (const b of GameRewardsProfile.BADGES) {
      const ts = badges[b.id];
      const item = el("div", "rw-badge" + (ts ? "" : " is-locked"));
      item.dataset.badge = b.id;
      const top = el("div", "rw-b-top");
      top.append(el("span", "rw-b-ico", b.icon), el("strong", null, b.name));
      item.append(top, el("div", "rw-b-desc", b.desc));
      if (ts) item.append(el("div", "rw-b-date", "Đạt ngày " + fmtDate(ts)));
      grid.append(item);
    }
    drawer.append(grid);
    wrap.append(drawer);

    badgeBtn.onclick = () => {
      const open = drawer.hidden;
      drawer.hidden = !open;
      badgeBtn.setAttribute("aria-expanded", String(open));
    };
    return wrap;
  }

  function renderDailyBar(plan, done, onStart) {
    const bar = el("div", "card rw-daily-bar" + (plan.ok ? "" : " is-disabled"));
    const info = el("div", "rw-daily-info");
    if (!plan.ok) {
      info.append(el("strong", null, "⚡ Thử thách hôm nay"), el("p", "muted", plan.reason));
      bar.append(info);
      return bar;
    }
    const names = plan.games.map(g => g.title).join(" → ");
    info.append(
      el("strong", null, "⚡ Thử thách hôm nay (~5 phút)"),
      el("p", "muted", names + (done ? " · Đã nhận +30 XP hôm nay (có thể chơi lại)" : " · Hoàn thành nhận +30 XP"))
    );
    const btn = el("button", done ? "sm rw-daily-done" : "main sm", done ? "✓ Đã xong hôm nay" : "⚡ Thử thách hôm nay");
    btn.type = "button";
    btn.id = "btn-daily";
    btn.onclick = () => { if (onStart) onStart(); };
    bar.append(info, btn);
    return bar;
  }

  function renderResultReward(reward) {
    if (!reward) return null;
    const box = el("div", "rw-res");
    const top = el("div", "rw-res-top");
    top.append(
      el("strong", "rw-gain", "+" + (reward.xpGain || 0) + " XP"),
      el("span", "chip", "Cấp " + reward.level)
    );
    if (reward.levelUp) top.append(el("span", "chip ok", "🎉 Lên cấp " + reward.level + "!"));
    box.append(top);
    if (Array.isArray(reward.reasons) && reward.reasons.length) {
      box.append(el("div", "rw-reasons muted", reward.reasons.join(" · ")));
    }
    if (Array.isArray(reward.newBadges) && reward.newBadges.length) {
      const list = el("div", "rw-new-list");
      for (const b of reward.newBadges) {
        list.append(el("div", "rw-new-badge", "🏅 Huy hiệu mới: " + b.icon + " " + b.name + " — " + b.desc));
      }
      box.append(list);
    }
    return box;
  }

  function renderDailySummary(root, info) {
    const { results = [], timedOut, isDone, dailyBonus, onExit } = info;
    root.replaceChildren();
    const card = el("div", "card res-card daily-summary");
    card.append(el("h2", null, isDone ? "⚡ Hoàn thành Thử thách hôm nay!" : "⚡ Kết thúc Thử thách hôm nay"));
    if (timedOut) card.append(el("p", "muted", "Đã hết 5 phút thử thách."));

    const totalRight = results.reduce((s, r) => s + (r.summary.right || 0), 0);
    const totalQ = results.reduce((s, r) => s + (r.summary.total || 0), 0);
    const gamesXp = results.reduce((s, r) => s + (r.reward?.xpGain || 0), 0);
    const bonusXp = isDone && dailyBonus && !dailyBonus.alreadyDone ? (dailyBonus.xpGain || 0) : 0;

    const tiles = el("div", "tiles");
    [
      ["acc", String(results.length), "Game đã xong"],
      ["ok", totalRight + "/" + totalQ, "Tổng câu đúng"],
      ["warn", "+" + (gamesXp + bonusXp) + " XP", "Tổng XP nhận"]
    ].forEach(([tone, val, lbl]) => {
      const t = el("div", "tile " + tone);
      t.append(el("b", null, val), el("span", null, lbl));
      tiles.append(t);
    });
    card.append(tiles);

    const note = el("div", "rw-res");
    if (isDone && dailyBonus && !dailyBonus.alreadyDone) {
      note.append(el("strong", "rw-gain", "🎉 +" + dailyBonus.xpGain + " XP thưởng hoàn thành thử thách ngày!"));
      if (dailyBonus.levelUp) note.append(el("div", "rw-new-badge", "Lên cấp " + dailyBonus.level + "!"));
      for (const b of (dailyBonus.newBadges || [])) {
        note.append(el("div", "rw-new-badge", "🏅 Huy hiệu mới: " + b.icon + " " + b.name + " — " + b.desc));
      }
    } else if (isDone && dailyBonus?.alreadyDone) {
      note.append(el("div", "muted", "✓ Hôm nay bạn đã nhận thưởng +30 XP thử thách ngày rồi."));
    } else {
      note.append(el("div", "muted", "Hoàn thành ít nhất 2 game (hoặc hết giờ sau ≥ 1 game) để nhận +30 XP thưởng ngày."));
    }
    card.append(note);

    if (results.length) {
      const list = el("div", "res-wrongs");
      for (const r of results) {
        const it = el("div", "rw-daily-item");
        it.append(
          el("strong", null, r.game.title),
          el("span", "muted", "Đúng " + r.summary.right + "/" + r.summary.total + " (" + r.summary.pct + "%) · +" + (r.reward?.xpGain || 0) + " XP")
        );
        list.append(it);
      }
      card.append(list);
    }

    const acts = el("div", "actions");
    const back = el("button", "main", "Về hub");
    back.type = "button";
    back.onclick = () => { if (onExit) onExit(); };
    acts.append(back);
    card.append(acts);
    root.append(card);
  }

  return { renderHubStrip, renderDailyBar, renderResultReward, renderDailySummary };
})();

// ⚙ Settings ▸ Keyboard shortcuts (R19): every command × its keys × source; filter by name or by a pressed key; ✎ / ＋ record a key (2-step chords too), clashes shown and taken off the other command; ↺ per row / all. Saved by KeyStore.
const KeyEditor = (() => {
  const { el, btn } = FolderRows;
  const B = KeyBindings;
  let ui = null, cap = null, resetArmed = 0, filterRec = false;
  // CodeMirror keys every profile has: a command on them wins over the editor.
  const BASIC = ["Ctrl+z", "Ctrl+y", "Ctrl+Shift+z", "Ctrl+c", "Ctrl+v", "Ctrl+x", "Ctrl+a"];

  const label = c => typeof c.label === "function" ? c.label() : T(c.label);
  const pretty = k => Commands.pretty(k);
  const coarse = () => matchMedia("(pointer:coarse)").matches;
  const mods = e => e.ctrlKey || e.metaKey || e.altKey;
  const goodStart = B.goodStart;

  function msg(text, tone = "") {
    if (!ui) return;
    ui.msg.textContent = text;
    ui.msg.className = "kb-msg" + (tone ? " " + tone : "");
  }

  // "Mod-Shift-d" (CodeMirror) → "Ctrl+Shift+d".
  function cmKey(k) {
    const parts = k.split("-"), key = parts.pop(), has = m => parts.includes(m);
    return (has("Mod") || has("Ctrl") ? "Ctrl+" : "") + (has("Alt") ? "Alt+" : "") + (has("Shift") ? "Shift+" : "") + (/^[A-Za-z]$/.test(key) ? key.toLowerCase() : key);
  }
  // The editor key profile (or the basic editor keys) using the first step of key.
  function editorUse(key) {
    const first = key.split(" ")[0];
    if (BASIC.includes(first)) return T("phím soạn thảo cơ bản");
    if (Prefs.get("vim", false) === true && /^Ctrl\+[a-z]$/.test(first)) return T("Vim (Normal mode)");
    const id = typeof KeyProfiles !== "undefined" ? KeyProfiles.current() : "";
    return id && KeyProfiles.PROFILES[id]?.some(([k]) => cmKey(k) === first) ? T("bộ phím {name}", { name: KeyProfiles.label() }) : "";
  }

  function rows() {
    const over = Commands.overrides(), q = NameMatch.fold(ui.q.value.trim()), words = q.split(/\s+/).filter(Boolean), mine = ui.mine.checked;
    return Commands.list().filter(c => !mine || Object.hasOwn(over, c.id)).filter(c => {
      if (!words.length) return true;
      const hay = NameMatch.fold([label(c), typeof c.label === "string" ? EnglishText(c.label) : "", c.id, ...c.keys.map(pretty)].join(" "));
      return words.every(w => hay.includes(w));
    });
  }

  function chip(c, k) {
    const kbd = el("kbd", "kb-key", pretty(k));
    if (B.LOCKED[c.id]?.includes(k)) { kbd.classList.add("locked"); kbd.title = T("Luôn giữ — Ctrl+Shift+P / F1 không đổi được"); return kbd; }
    const x = btn("kb-x", "✕", () => change(c, () => B.unbind(Commands.defaults(), Commands.overrides(), c.id, k), T("Đã gỡ {key} khỏi “{cmd}”.", { key: pretty(k), cmd: label(c) })));
    x.title = T("Gỡ phím {key}", { key: pretty(k) });
    x.setAttribute("aria-label", x.title);
    kbd.append(x);
    return kbd;
  }

  function row(c, over) {
    const mine = Object.hasOwn(over, c.id), r = el("div", "kb-row" + (mine ? " mod" : "")), keys = el("div", "kb-keys"), acts = el("div", "kb-acts");
    r.dataset.cmd = c.id;
    const name = el("div", "kb-name");
    name.append(el("span", "", label(c)), el("small", "kb-id", c.id));
    keys.append(...(c.keys.length ? c.keys.map(k => chip(c, k)) : [el("span", "kb-none", "—")]));
    const src = el("span", "kb-src", mine ? T("bạn đặt") : T("mặc định"));
    const edit = btn("kb-btn", "✎", () => record(c, r, "replace")), plus = btn("kb-btn", "＋", () => record(c, r, "add"));
    edit.title = T("Đổi phím (bấm tổ hợp mới)");
    plus.title = T("Thêm 1 phím nữa");
    acts.append(edit, plus);
    if (mine) { const back = btn("kb-btn", "↺", () => change(c, () => B.reset(Commands.overrides(), c.id), T("“{cmd}” về phím mặc định.", { cmd: label(c) }))); back.title = T("Về mặc định"); acts.append(back); }
    r.append(name, keys, src, acts);
    return r;
  }

  function paint() {
    if (!ui?.root.isConnected) return;
    stopCap();
    const over = Commands.overrides(), list = rows(), n = Object.keys(over).length;
    ui.count.textContent = T("{n} lệnh · {m} bạn đặt", { n: I18n.num(list.length), m: I18n.num(n) });
    ui.all.disabled = !n;
    ui.list.replaceChildren(...list.map(c => row(c, over)));
    if (!list.length) ui.list.append(el("p", "fi-empty", T("Không có lệnh khớp “{q}”.", { q: ui.q.value.trim() })));
  }

  async function change(c, fn, done) {
    const next = fn();
    const why = await KeyStore.save(next);
    paint();
    msg(why ? done + " " + T("Chỉ áp trong phiên này — không lưu được ({msg}).", { msg: why }) : done, why ? "warn" : "good");
  }

  // Key capture: steps typed into the capture box; a second step makes a chord, a third starts over. Enter saves, Esc cancels, Backspace drops a step.
  function record(c, r, mode) {
    stopCap();
    const box = el("div", "kb-cap"), line = el("div", "kb-capline"), info = el("div", "kb-capinfo"), ok = btn("kb-btn main", "✓ " + T("Lưu"), () => commit()), no = btn("kb-btn", "✕ " + T("Huỷ"), () => stopCap());
    box.tabIndex = 0;
    // Keep focus in the box: a click that moved it (Safari) would end the capture before ✓ runs.
    ok.onpointerdown = no.onpointerdown = e => e.preventDefault();
    box.setAttribute("role", "textbox");
    box.setAttribute("aria-label", T("Bấm tổ hợp phím cho “{cmd}”", { cmd: label(c) }));
    line.append(box, ok, no);
    r.classList.add("capturing");
    r.after(info);
    r.querySelector(".kb-keys").replaceChildren(line);
    cap = { c, r, mode, box, info, ok, steps: [] };
    show();
    box.focus();
    box.addEventListener("blur", () => setTimeout(() => { if (cap?.box === box && !r.contains(document.activeElement)) stopCap(); }, 150));
  }

  function show() {
    const { box, info, ok, steps, c } = cap, key = steps.join(" ");
    box.textContent = key ? pretty(key) + (steps.length === 1 ? " …" : "") : T("Bấm tổ hợp phím…");
    box.classList.toggle("empty", !key);
    ok.disabled = !key;
    const notes = [];
    if (!key) notes.push([T("Bấm 1 tổ hợp, hoặc 2 bước như Ctrl+K V · Enter lưu · Esc huỷ · Backspace xoá bước."), ""]);
    if (!key && coarse()) notes.push([T("Đổi phím cần bàn phím vật lý (màn cảm ứng chỉ xem được)."), "warn"]);
    if (key && B.lockedClash(c.id, key)) { notes.push([T("Ctrl+Shift+P / F1 luôn dành cho Command Palette — chọn phím khác."), "bad"]); ok.disabled = true; }
    else if (key) {
      const hits = B.conflicts(B.effective(Commands.defaults(), Commands.overrides()), c.id, key).filter(h => h.id !== c.id || cap.mode === "add");
      for (const h of hits) notes.push([T("Trùng “{cmd}” ({key}) — Lưu sẽ gỡ phím đó khỏi lệnh kia.", { cmd: label(Commands.find(h.id)), key: pretty(h.key) }), "warn"]);
      const ed = editorUse(key);
      if (ed) notes.push([T("{key} đang là phím của {what} — lệnh sẽ thay phím đó.", { key: pretty(key.split(" ")[0]), what: ed }), "warn"]);
      if (/(?:^| )Ctrl\+Alt\+(?:Shift\+)?[a-z0-9](?: |$)/.test(key)) notes.push([T("Ctrl+Alt+<chữ / số> là AltGr trên bàn phím châu Âu (vd AltGr+Q = @): nếu phím đó gõ ra ký tự thì One Editor để gõ ký tự, không chạy lệnh."), "warn"]);
      if (!hits.length && !ed) notes.push([T("Phím trống — Enter để lưu."), "good"]);
    }
    info.replaceChildren(...notes.map(([text, tone]) => el("div", tone, text)));
  }

  function stopCap() {
    if (!cap) return;
    const { r, info } = cap;
    cap = null;
    info.remove();
    r.classList.remove("capturing");
    if (r.isConnected) r.replaceWith(row(Commands.find(r.dataset.cmd), Commands.overrides()));
  }

  async function commit() {
    if (!cap?.steps.length) return;
    const { c, mode } = cap, key = cap.steps.join(" ");
    const res = B.bind(Commands.defaults(), Commands.overrides(), c.id, key, mode);
    if (res.error) { msg(res.error === "locked" ? T("Ctrl+Shift+P / F1 luôn dành cho Command Palette — chọn phím khác.") : T("Phím không hợp lệ."), "bad"); return; }
    const gone = res.removed.filter(h => h.id !== c.id).map(h => "“" + label(Commands.find(h.id)) + "”");
    cap.r.classList.remove("capturing");
    await change(c, () => res.over, T("Đã đặt {key} cho “{cmd}”.", { key: pretty(key), cmd: label(c) }) + (gone.length ? " " + T("Đã gỡ khỏi: {list}.", { list: gone.join(", ") }) : ""));
  }

  // Window capture: runs before Commands.onKey (document capture), so a recorded key never fires its command.
  function onKey(e) {
    if (filterRec && document.activeElement === ui?.keyBtn) return filterKey(e);
    if (!cap || document.activeElement !== cap.box) return;
    if (/^(?:Control|Shift|Alt|Meta)$/.test(e.key)) return;
    const bare = !mods(e) && !e.shiftKey;
    if (bare && e.key === "Tab") return;
    e.preventDefault();
    e.stopPropagation();
    if (bare && e.key === "Escape") return stopCap();
    if (bare && e.key === "Enter" && cap.steps.length) return commit();
    if (bare && e.key === "Backspace") { cap.steps.pop(); return show(); }
    const k = Commands.keyOf(e);
    if (cap.steps.length !== 1) {
      if (!goodStart(k)) { cap.steps = []; show(); cap.info.prepend(el("div", "warn", T("Bước đầu cần Ctrl / Alt hoặc phím F1–F12 (phím gõ chữ sẽ chặn việc gõ)."))); return; }
      cap.steps = [k];
    } else cap.steps.push(k);
    show();
  }

  // ⌨ filter: the next combo pressed becomes the filter text.
  function filterKey(e) {
    if (/^(?:Control|Shift|Alt|Meta)$/.test(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    filterRec = false;
    ui.keyBtn.classList.remove("on");
    if (e.key !== "Escape" || mods(e)) setQuery(pretty(Commands.keyOf(e)));
    ui.keyBtn.textContent = "⌨ " + T("Lọc theo phím");
  }

  function setQuery(q) {
    ui.q.value = q;
    ui.onQuery(q);
    paint();
  }

  function resetAll() {
    if (Date.now() - resetArmed > 4000) {
      resetArmed = Date.now();
      ui.all.textContent = "↺ " + T("Bấm lần nữa để xác nhận");
      setTimeout(() => { if (ui && Date.now() - resetArmed >= 4000) ui.all.textContent = "↺ " + T("Tất cả về mặc định"); }, 4100);
      return;
    }
    resetArmed = 0;
    ui.all.textContent = "↺ " + T("Tất cả về mặc định");
    change(null, () => ({}), T("Mọi phím tắt về mặc định."));
  }

  // host: the ⚙ group "keys" slot; o: { q, onQuery(q) } (the filter is kept with the settings tab).
  function mount(host, o) {
    const root = el("div", "kb"), head = el("div", "st-head"), bar = el("div", "kb-bar");
    ui = { root, onQuery: o.onQuery, q: el("input", "fi-find kb-q"), keyBtn: btn("kb-btn", "⌨ " + T("Lọc theo phím"), () => {
      filterRec = !filterRec;
      ui.keyBtn.classList.toggle("on", filterRec);
      ui.keyBtn.textContent = filterRec ? "⌨ " + T("Bấm phím để lọc…") : "⌨ " + T("Lọc theo phím");
      ui.keyBtn.focus();
    }), mine: el("input"), count: el("span", "kb-count"), msg: el("div", "kb-msg"), list: el("div", "kb-list"), all: btn("st-act", "↺ " + T("Tất cả về mặc định"), resetAll) };
    ui.keyBtn.title = T("Bấm nút rồi bấm tổ hợp phím để tìm lệnh đang dùng phím đó");
    ui.keyBtn.addEventListener("blur", () => { if (filterRec) { filterRec = false; ui.keyBtn.classList.remove("on"); ui.keyBtn.textContent = "⌨ " + T("Lọc theo phím"); } });
    Object.assign(ui.q, { type: "search", spellcheck: false, autocomplete: "off", value: o.q || "", placeholder: T("🔍 Lọc theo tên lệnh hoặc phím (vd ctrl+k)") });
    ui.q.setAttribute("aria-label", T("Lọc lệnh theo tên hoặc phím"));
    ui.q.oninput = () => { ui.onQuery(ui.q.value); paint(); };
    ui.q.onkeydown = e => { if (e.key === "Escape" && ui.q.value) { e.preventDefault(); e.stopPropagation(); setQuery(""); } };
    ui.mine.type = "checkbox";
    ui.mine.onchange = paint;
    const mineLabel = el("label", "kb-mine");
    mineLabel.append(ui.mine, el("span", "", T("Chỉ phím bạn đặt")));
    ui.msg.setAttribute("role", "status");
    head.append(el("h3", "", T("Phím tắt của lệnh")), ui.all);
    bar.append(ui.q, ui.keyBtn, mineLabel, ui.count);
    const hint = el("p", "st-hint", T("Áp lên mọi bộ phím (Notepad++ / Sublime / VS Code) và cả Vim — phím trùng phím soạn thảo sẽ thay phím đó. Ctrl+Shift+P / F1 luôn mở Command Palette. Ctrl+N / T / W thuộc trình duyệt, không bắt được."));
    root.append(head, hint, ...(coarse() ? [el("p", "st-hint kb-touch", T("Màn cảm ứng: bảng chỉ để xem — đổi phím cần bàn phím vật lý."))] : []), bar, ui.msg, ui.list);
    host.replaceChildren(root);
    paint();
  }

  addEventListener("keydown", onKey, true);
  Commands.onKeysChange(() => { if (!cap) paint(); });
  return { mount };
})();

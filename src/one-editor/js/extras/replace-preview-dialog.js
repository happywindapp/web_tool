// Preview of Replace in files (Find in files ⇄): every edit computed from the current text, before / after per match, tick what to apply. Changed sources are computed again instead of being touched.
const ReplacePreview = (() => {
  const { mk, button } = PowerUi, FIRST = 20, MORE = 200;
  const el = (...a) => mk(...a);

  // → { g, sign, edits, off: Set of unticked indexes, note } — edits is empty when the file cannot be changed (note says why).
  async function plan(g, re, repl, regex, note = "") {
    const none = why => ({ g, sign: "", edits: [], off: new Set(), note: why, bad: true });
    try {
      const st = FindSources.stats(), text = await FindSources.current(g, st);
      if (text == null) return none(st.denied.length ? T("chưa đọc lại từ đĩa — bấm vào tab để cấp quyền rồi thay lại") : T("không đọc được dạng văn bản"));
      const why = g.doc && !g.doc.stale ? FindReplace.why(g.doc) : "";
      if (why) return none(why);
      const edits = FindCore.edits(text, re, repl, regex, FindCore.LIMITS.editsPerFile);
      if (!edits) return none(T("hơn {n} chỗ — thu hẹp nội dung tìm rồi thử lại", { n: I18n.num(FindCore.LIMITS.editsPerFile) }));
      return edits.length ? { g, sign: FindReplace.sign(text), edits, off: new Set(), note } : none(T("không còn kết quả (nội dung đã đổi)"));
    } catch (e) { return none(e.message); }
  }

  const left = p => p.edits.length - p.off.size;
  const picked = p => p.off.size ? p.edits.filter((_, i) => !p.off.has(i)) : p.edits;
  // Line breaks, tabs and spaces at the ends stay visible in the short before / after pieces.
  const show = s => s.replace(/\n/g, "⏎").replace(/\t/g, "→");

  // o: { groups, re, regex, query, repl, partial, files, onRepl } → true when something was applied.
  function open(o) {
    return new Promise(done => {
      const { ctl, dlg } = build(o, done);
      document.body.append(dlg);
      dlg.showModal();
      ctl.compute(o.groups);
    });
  }

  function build(o, done) {
    const dlg = el("dialog", "qp rpv-dlg", null, { "aria-label": T("Xem trước thay thế") });
    let plans = [], repl = o.repl, gen = 0, working = false, running = false, applied = false;
    const query = el("code", "rpv-q", o.query), input = el("input", "rpv-in", null, { type: "text", value: repl, spellcheck: false, autocomplete: "off", "aria-label": T("Thay bằng") });
    const head = el("div", "rpv-head"), partial = el("p", "rpv-warn", o.partial ? T("⚠ Lần tìm này dừng giữa chừng: bản xem trước chỉ gồm {n} file đã quét.", { n: I18n.num(o.files) }) : ""), status = el("p", "rpv-status", "", { role: "status" }), list = el("div", "rpv-list");
    head.append(el("b", "", T("Xem trước thay thế")), query, el("span", "", "→"), input);
    const all = button(T("☑ Chọn hết"), () => { plans.forEach(p => p.off.clear()); draw(); }), nothing = button(T("☐ Bỏ chọn hết"), () => { plans.forEach(p => { p.off = new Set(p.edits.keys()); }); draw(); });
    const go = button("", apply), cancel = button(T("Đóng"), () => dlg.close()), foot = el("div", "rpv-foot");
    go.className = "main";
    foot.append(all, nothing, el("span", "rpv-hint", T("Chưa ghi ra đĩa: xem lại rồi Ctrl+S từng file; Ctrl+Z trong tab để hoàn tác.")), go, cancel);
    partial.hidden = !o.partial;
    dlg.append(head, partial, status, list, foot);

    function totals() {
      const n = plans.reduce((s, p) => s + left(p), 0), sum = plans.reduce((s, p) => s + p.edits.length, 0), files = plans.filter(left).length;
      go.textContent = T("⇄ Thay {n} chỗ đã chọn", { n: I18n.num(n) });
      go.disabled = working || !n;
      all.disabled = nothing.disabled = working || !sum;
      if (working) return;
      const closed = plans.filter(p => left(p) && (!p.g.doc || Views.where(p.g.doc.id) < 0)).length;
      status.textContent = T("Đã chọn {n} / {sum} chỗ trong {files} file.", { n: I18n.num(n), sum: I18n.num(sum), files: I18n.num(files) }) + (closed ? " " + T("{n} file chưa mở sẽ được mở thành tab rồi mới thay.", { n: closed }) : "");
    }

    function fileBox(p) {
      const d = el("details", "rpv-file" + (p.bad ? " bad" : "")), s = el("summary"), c = el("input", "", null, { type: "checkbox", disabled: !p.edits.length, "aria-label": T("Chọn cả file {name}", { name: p.g.name }) }), n = el("span", "rpv-n"), rows = el("div", "rpv-rows"), checks = [];
      const sync = () => { c.checked = left(p) > 0; c.indeterminate = left(p) > 0 && p.off.size > 0; n.textContent = p.edits.length ? I18n.num(left(p)) + " / " + I18n.num(p.edits.length) : ""; totals(); };
      c.onclick = e => e.stopPropagation();
      c.onchange = () => { if (c.checked) p.off.clear(); else p.off = new Set(p.edits.keys()); checks.forEach((x, i) => { x.checked = !p.off.has(i); }); sync(); };
      s.append(c, el("b", "", p.g.icon + " " + p.g.name), el("small", "", p.g.path || ""), n);
      if (p.note) s.append(el("em", "", p.note));
      d.append(s, rows);
      async function more(count) {
        const from = checks.length;
        let text = null;
        try { text = await FindSources.current(p.g, FindSources.stats()); } catch { /* closed / removed: told below */ }
        if (from !== checks.length) return;
        if (text == null || FindReplace.sign(text) !== p.sign) { rows.append(el("p", "rpv-warn", T("Nội dung đã đổi — bấm Thay để tính lại file này."))); return; }
        const starts = FindCore.lineStarts(text);
        rows.querySelector(".rpv-more")?.remove();
        for (let i = from; i < Math.min(p.edits.length, from + count); i++) rows.append(row(p, i, FindCore.editRow(text, starts, p.edits[i]), checks, sync));
        const rest = p.edits.length - checks.length;
        if (rest) { const b = button(T("Hiện thêm {n} chỗ (còn {rest})", { n: I18n.num(Math.min(MORE, rest)), rest: I18n.num(rest) }), () => more(MORE)); b.className = "rpv-more"; rows.append(b); }
      }
      // Only opened files build their rows.
      d.addEventListener("toggle", () => { if (d.open && !checks.length && p.edits.length) more(FIRST); });
      d.open = p.edits.length > 0 && plans.indexOf(p) < 10;
      sync();
      return d;
    }

    function row(p, i, r, checks, sync) {
      const l = el("label", "rpv-row"), c = el("input", "", null, { type: "checkbox", checked: !p.off.has(i) }), before = el("span", "rpv-side"), after = el("span", "rpv-side"), pre = (r.cut ? "…" : "") + show(r.pre);
      c.onchange = () => { if (c.checked) p.off.delete(i); else p.off.add(i); sync(); };
      checks[i] = c;
      before.append(pre, el("del", "", show(r.old)), show(r.post));
      after.append(pre, el("ins", "", show(r.neu)), show(r.post));
      l.append(c, el("small", "", String(r.line)), before, after);
      return l;
    }

    const draw = () => { PowerUi.appendSliced((list.replaceChildren(), list), plans, fileBox, list, 25); totals(); };

    async function compute(groups, notes = new Map()) {
      const my = ++gen, out = [];
      working = true;
      totals();
      status.textContent = T("Đang tính bản xem trước…");
      await FindCore.sliced(groups, async g => { out.push(await plan(g, o.re, repl, o.regex, notes.get(g))); }, { stop: () => my !== gen, progress: n => { status.textContent = T("Đang tính bản xem trước… {n} / {all} file", { n: I18n.num(n), all: I18n.num(groups.length) }); } });
      if (my !== gen) return false;
      working = false;
      // Same text, same matches (only the replacement changed): what was unticked stays unticked.
      for (const p of out) { const old = plans.find(x => x.g === p.g); if (old?.sign && old.sign === p.sign && old.edits.length === p.edits.length) p.off = new Set(old.off); }
      plans = out;
      draw();
      return true;
    }

    async function apply() {
      const use = plans.filter(left);
      if (working || !use.length) return;
      working = running = input.disabled = true;
      totals();
      let r;
      try { r = await FindReplace.run(use.map(p => ({ g: p.g, sign: p.sign, edits: picked(p) })), () => !dlg.open); }
      catch (e) { working = running = input.disabled = false; totals(); if (!dlg.open) done(applied); StatusBar.msg(T("Thay bị ngắt vì lỗi: {msg} — các tab đã thay vẫn giữ, Ctrl+Z để hoàn tác.", { msg: e.message }), "bad"); return; }
      running = input.disabled = false;
      applied ||= r.replaced > 0;
      const msg = T("Đã thay {n} chỗ trong {files} file — chưa lưu ra đĩa.", { n: I18n.num(r.replaced), files: r.files }) + (r.skipped.length ? " " + T("Bỏ qua: {list}", { list: r.skipped.join("; ") }) : "");
      // Closed while files were being replaced: the rest was left alone.
      if (!dlg.open) { done(applied); StatusBar.msg((r.stopped ? T("Đã dừng.") + " " : "") + msg, "warn"); return; }
      if (!r.changed.length) { dlg.close(); StatusBar.msg(msg, r.skipped.length ? "warn" : "good"); return; }
      plans = plans.filter(p => r.changed.some(c => c.g === p.g));
      // Files whose text moved on were not touched: show them again with fresh edits.
      const again = r.changed.map(p => p.g), why = T("nội dung đã đổi sau khi xem trước — đã tính lại, chưa thay");
      if (await compute(again, new Map(again.map(g => [g, why])))) status.textContent = msg + " " + T("{n} file đổi nội dung nên chưa thay — xem lại bên dưới.", { n: again.length }) + " " + status.textContent;
    }

    // Another replacement text: the shown preview is no longer true, so it is built again.
    const later = Dom.debounce(() => { if (dlg.open) compute(plans.length ? plans.map(p => p.g) : o.groups); }, 250);
    input.oninput = () => { repl = input.value; o.onRepl?.(repl); gen++; working = true; totals(); later(); };
    dlg.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go.click(); } });
    dlg.addEventListener("close", () => { gen++; dlg.remove(); if (!running) done(applied); });
    return { dlg, ctl: { compute } };
  }

  return { open };
})();

// Using my operations: ▶ run, recipe step, "agree to this code first" dialog, try / save / samples from the code tab, edit from the library.
const MyOpsUse = (() => {
  // Key of the run whose "Running…" is in the status bar; the run that takes its place clears it.
  let told = "";
  const { mk, button } = PowerUi, P = MyOpsPure, TRY = "my-try";
  const warn = msg => Object.assign(new Error(msg), { warn: true });
  const langOf = v => LangDetect.ids.includes(v) ? v : "";
  const input = (o, text, name, lang, args = o.args) => ({ code: o.code, text, name, lang, args });
  const said = logs => logs.length ? [T("Console ({n} dòng): {text}", { n: I18n.num(logs.length), text: logs.slice(0, 3).map(x => x.text).join(" · ").slice(0, 200) })] : [];
  const failed = (name, e) => e.stopped ? e : Object.assign(new Error(e.codeLine ? T("Phép “{name}” lỗi ở dòng {line}: {msg}", { name, line: e.codeLine, msg: e.message }) : T("Phép “{name}”: {msg}", { name, msg: e.message })), { codeLine: e.codeLine, logs: e.logs });

  // Shows the code; true once the user agrees. The agreement is stored for exactly this code.
  async function agree(o) {
    if (o.ok) return true;
    const dlg = mk("dialog", "qp mo-dlg", null, { "aria-label": T("Duyệt phép trước khi chạy") }), acts = mk("div", "pw-acts");
    const yes = button(T("Đồng ý và chạy"), () => dlg.close("yes")), no = button(T("Không chạy"), () => dlg.close(""));
    yes.className = "main";
    acts.append(yes, no);
    dlg.append(mk("b", "", T("Phép “{name}” đến từ file nhập vào và chưa được duyệt", { name: o.name })), mk("p", "muted", T("Đọc code dưới đây. Đồng ý rồi mới chạy, các lần sau không hỏi lại nếu code không đổi. Code chạy trong sandbox: không có mạng, không đọc được dữ liệu của One Editor ngoài nội dung bạn đưa vào.")), mk("pre", "mo-code", o.code, { tabIndex: 0 }), acts);
    document.body.append(dlg);
    const ok = await new Promise(done => { dlg.onclose = () => { done(dlg.returnValue === "yes"); dlg.remove(); }; dlg.showModal(); no.focus(); });
    if (ok) await MyOps.approve(o);
    return ok;
  }
  function find(id, name) {
    const o = MyOps.get(id);
    if (!o) throw warn(name ? T("chưa có phép “{name}” trên máy này (đã xoá, hoặc chưa nhập file thư viện)", { name }) : T("chưa chọn phép nào"));
    return o;
  }

  async function run(id, text, c) {
    const o = find(id);
    if (!o.ok && (c.quiet || !(await agree(o)))) throw warn(T("Phép “{name}” chưa được duyệt nên không chạy. Bấm ▶ Chạy để xem code.", { name: o.name }));
    const key = c.id + " " + id, note = setTimeout(() => { told = key; StatusBar.msg(T("Đang chạy “{name}”… Bấm vào đây để dừng.", { name: o.name }), "", () => MyOpsRunner.stop(), T("■ Dừng")); }, 400);
    try {
      const r = await MyOpsRunner.call(input(o, text, c.name, c.lang), key);
      c.outLang = langOf(r.lang) || langOf(o.lang);
      if (told === key && c.quiet) StatusBar.msg(T("✔ “{name}” chạy xong.", { name: o.name }), "good");
      if (told === key) told = "";
      return { text: r.text, notes: [...r.notes, ...said(r.logs)] };
    } catch (e) { throw failed(o.name, e); } finally { clearTimeout(note); }
  }

  // Recipe step: args { id, name, args }; never asks, agreeSteps does that before a run the user started. env { current, key }: a live recipe overtaken by a newer run stops here.
  async function step(text, a, env = {}) {
    await MyOps.load();
    if (env.current && !env.current()) throw Object.assign(new Error(T("⏹ Đã dừng.")), { stopped: true });
    const o = find(a.id, a.name);
    if (!o.ok) throw warn(T("phép “{name}” chưa được duyệt, bấm ▶ Chạy để xem code", { name: o.name }));
    try { return (await MyOpsRunner.call(input(o, text, "", "", a.args || o.args), env.key)).text; }
    catch (e) { throw e.stopped || !e.codeLine ? e : new Error(T("dòng {line} trong code: {msg}", { line: e.codeLine, msg: e.message })); }
  }
  async function agreeSteps(steps) {
    if (!steps.some(s => s.op === P.STEP)) return true;
    await MyOps.load();
    for (const s of steps) { const o = s.on && s.op === P.STEP && MyOps.get(s.args.id); if (o && !o.ok && !(await agree(o))) return false; }
    return true;
  }

  // The tab shown in another view, or the source of the result this code made last time.
  function dataTab(code) {
    for (const g of Views.groups.slice(0, Views.count)) {
      let d = Docs.get(g.active);
      if (d?.link?.op === TRY) d = Docs.get(d.link.src);
      if (d && Docs.root(d) !== code && !Docs.isList(d) && !PreviewPane.isPane(d) && !["pdf", "image"].includes(d.kind)) return Docs.root(d);
    }
    return null;
  }
  function showTry(src, r, o) {
    const secret = HotExit.hidden(src) || HotExit.fromSecret(src), lang = langOf(r.lang) || langOf(o.lang) || Docs.effectiveLang(src);
    let out = Docs.list().find(d => d.kind === "output" && d.link?.src === src.id && d.link.op === TRY);
    if (out?.edited) { Docs.update(out, { link: null, kind: "temp" }); out = null; }
    if (!out) out = Docs.create({ kind: "output", name: src.name + " ⇢ " + T("thử"), lang, text: r.text, link: { src: src.id, op: TRY } });
    else { Views.replaceText(out, r.text); if (out.lang !== lang) Docs.update(out, { lang }, "lang"); }
    out.noKeep = secret ? "secret" : undefined;
    const at = Views.where(out.id), g = at >= 0 ? at : Math.max(0, Views.where(src.id));
    if (at < 0) Views.open(out, g, false); else Views.activate(g, out.id, false);
  }
  function rows(ui, list) {
    ui.log.hidden = !list.length;
    ui.log.replaceChildren(...list.map(({ cls, text, line }) => {
      const r = mk("div", "mo-row " + cls);
      if (line) { const b = button(T("dòng {n}", { n: line }), () => ui.line(line)); b.className = "run-line"; r.append(b); }
      r.append(mk("span", "", text));
      return r;
    }));
  }
  const logRows = logs => logs.slice(0, 200).map(x => ({ cls: x.type === "error" ? "bad" : x.type === "warn" ? "warn" : "", text: x.text, line: x.line }));

  async function tryCode(code, ui) {
    const src = dataTab(code), o = { ...P.head(Docs.text(code)), code: Docs.text(code) };
    if (!src) { StatusBar.msg(T("Mở tab dữ liệu ở view kia rồi bấm ▶ Thử."), "warn"); return; }
    ui.busy(true);
    const t0 = performance.now();
    try {
      await PowerUi.fresh(src);
      const text = Docs.text(src), r = await MyOpsRunner.call(input(o, text, src.name, Docs.effectiveLang(src)), "try " + code.id), part = BigFile.scope(src);
      showTry(src, r, o);
      rows(ui, [{ cls: "good", text: T("✔ {name}: {a} → {b} ký tự · {ms} ms", { name: src.name, a: I18n.num(text.length), b: I18n.num(r.text.length), ms: I18n.num(Math.round(performance.now() - t0)) }) }, ...(part ? [{ cls: "warn", text: "⚠ " + part }] : []), ...r.notes.map(n => ({ cls: "", text: n })), ...logRows(r.logs)]);
    } catch (e) {
      rows(ui, [{ cls: e.stopped ? "" : "bad", text: (e.stopped ? "" : "✖ ") + e.message, line: e.codeLine }, ...logRows(e.logs || [])]);
    } finally { ui.busy(false); }
  }

  async function save(doc, ui) {
    const code = Docs.text(doc), h = P.head(code), bad = msg => StatusBar.msg(T("Chưa lưu được phép: {msg}", { msg }), "warn");
    await MyOps.load();
    if (!h.name) { bad(T("ghi tên ở dòng // @name")); return; }
    if (code.length > P.MAX_CODE - 200) { bad(T("code quá {kb} KB", { kb: P.MAX_CODE / 1000 })); return; }
    if (!/\brun\b/.test(code)) { bad(T("không thấy hàm run(text, ctx)")); return; }
    if (h.lang && !langOf(h.lang)) { bad(T("không có ngôn ngữ “{lang}” (@lang)", { lang: h.lang })); return; }
    const twin = MyOps.list().find(o => o.name === h.name);
    let old = twin || MyOps.get(h.id);
    if (twin && twin.id !== h.id && !confirm(T("Đã có phép “{name}”. Thay code của nó?", { name: h.name }))) return;
    // The @id line of a copy still points at the operation it was copied from.
    if (!twin && old && !confirm(T("Code này mang id của phép “{old}”.\nOK = đổi tên và thay code của phép đó · Huỷ = lưu thành phép mới “{name}”.", { old: old.name, name: h.name }))) old = null;
    const id = old?.id || P.newId(), next = P.withHead(code, { name: h.name, id });
    try { await MyOps.save({ id, name: h.name, lang: h.lang, args: h.args, code: next, ok: true }); } catch (e) { bad(e.message); return; }
    const v = next !== code && !doc.readOnly && PowerUi.viewOf(doc);
    if (v) v.dispatch({ changes: FormatActions.minimalChange(code, next) });
    rows(ui, []);
    StatusBar.msg(T("✔ Đã lưu phép “{name}”: có trong ▶ Chạy, Command Palette và Recipe. Bấm để gán phím tắt.", { name: h.name }), "good", () => SettingsTab.open("keys"), T("Mở ⚙ Phím tắt"));
  }

  function openCode(name, code) {
    const d = Docs.create({ kind: "temp", name: name.replace(/[\\/:*?"<>|]+/g, "_") + ".js", lang: "JavaScript", text: code });
    Views.open(d, Views.focused, true);
    return d;
  }
  const sample = k => openCode(P.head(MyOpsSamples.code(k)).name, MyOpsSamples.code(k));
  const edit = o => openCode(o.name, P.withHead(o.code, o));
  return { run, step, agree, agreeSteps, tryCode, save, sample, edit };
})();

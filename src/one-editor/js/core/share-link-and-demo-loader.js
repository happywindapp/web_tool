// Share link (#pako:… hash, ADR #9), ?data=, ?demo=: tabs open as temp tabs next to the current work, so loading never replaces what the user is editing.
const ShareLoader = (() => {
  // done(n) → the "opened" message, shown before the op runs so a run error stays visible.
  function load(obj, done) {
    const p = ShareState.parse(obj);
    if (typeof obj.wrap === "boolean") Actions.setWrap(p.wrap);
    if (p.layout && (Layouts.get(p.layout).n > Views.count || obj.layout)) Actions.setLayout(p.layout);
    const first = p.views.map(() => null), made = [];
    p.views.forEach((list, gi) => list.forEach((t, k) => {
      const doc = Docs.create({ kind: "temp", name: t.name || T("Tab {n}", { n: k + 1 }), lang: t.lang, text: t.text });
      Views.add(doc, gi);
      first[gi] ??= doc;
      made.push(doc);
    }));
    first.forEach(d => d && Views.activate(Views.where(d.id), d.id, false));
    const src = first.find(Boolean);
    Views.focus(Views.where(src.id));
    StatusBar.msg(done(p.views.flat().length), "good");
    if (p.held) {
      if (p.opts) Object.assign(PowerTools.state(src.id, p.held), { link: p.opts });
      RunOp.pick(src, p.held);
      Toolbar.sync();
      StatusBar.msg(T("Link có regex hoặc phép tự viết — chưa tự chạy; bấm ▶ Chạy để chạy “{op}”.", { op: T(OutputOps.get(p.held).label) }), "warn");
    }
    if (p.run) {
      // Marked tabs each get their preview / ▶ Format result back; an older link without marks previews its first previewable tab.
      const marked = made.filter((d, k) => p.views.flat()[k].preview);
      const runOn = marked.length ? marked : [p.run === "preview" ? made.find(d => PreviewPane.kindOf(d)) || src : src];
      runOn.forEach(d => RunOp.pick(d, p.run));
      Toolbar.sync();
      if (p.opts) runOn.forEach(d => Object.assign(PowerTools.state(d.id, p.run), { link: p.opts }));
      (async () => { for (const d of runOn) await OutputLink.run(d, p.run); })().catch(e => StatusBar.msg(e.message, "bad"));
    }
    if (p.compare === "json") Compare.jsonTree(); else if (p.compare) Compare.start(Views.where(src.id));
  }

  const fromLink = n => T("Đã mở {n} tab từ link (tab tạm — sửa thì được giữ thành ghi chú).", { n });

  async function fromUrl() {
    const q = new URLSearchParams(location.search), hash = location.hash.slice(1), demo = q.get("demo");
    if (!hash && !q.has("data") && !demo) return;
    try {
      if (demo && Object.hasOwn(DEMOS, demo)) loadDemo(demo);
      else if (hash.startsWith("enc:")) {
        // Password link: nothing is decoded before the password is typed; a wrong one says only that.
        history.replaceState(null, "", location.pathname);
        await EditorExtras.load();
        for (let title = T("Link này có mật khẩu — nhập mật khẩu để mở"); ;) {
          const pw = await Crypt.ask({ title });
          if (!pw) { StatusBar.msg(T("Đã huỷ mở link có mật khẩu."), "warn"); break; }
          try { load(await Crypt.decodeLink(hash, pw), fromLink); break; } catch (e) { title = e.message + " " + T("Thử lại:"); }
        }
      } else if (hash) {
        const obj = await ShareCodec.decode(decodeURIComponent(hash));
        if (!obj) throw new Error(T("Link không đúng định dạng của One Editor."));
        load(obj, fromLink);
      } else if (q.has("data")) {
        const raw = q.get("data"), obj = await ShareCodec.decode(raw);
        load(obj || { v: 1, views: [[{ n: "", t: raw }], []] }, fromLink);
      }
    } catch (e) {
      StatusBar.msg(T("Link hỏng: {msg}", { msg: e.message }), "bad");
    }
    history.replaceState(null, "", location.pathname);
  }

  function loadDemo(key) {
    if (!Object.hasOwn(DEMOS, key)) return;
    if (DEMOS[key].file) { FileOpen.openMany([{ file: DEMOS[key].file(), handle: null }]); return; }
    if (DEMOS[key].open) { DEMOS[key].open(); return; }
    // Phase 9 demos live in the lazily loaded bundle.
    if (DEMOS[key].lazy) { PowerTools.use(() => { const d = PowerDemos[key]; load(d.payload(), () => T("Đã nạp mẫu “{name}”.", { name: T(DEMOS[key].label) })); d.after?.(); }); return; }
    load(DEMOS[key].payload(), () => T("Đã nạp mẫu “{name}”.", { name: T(DEMOS[key].label) }));
    if (DEMOS[key].after) DEMOS[key].after();
  }

  // → { url, masked } of the open tabs, null when there is none; pw: encrypt the payload into a "#enc:" link (Crypt).
  async function link(pw = "") {
    if (DataMasking.on()) await OutputLink.remask();
    const left = d => d.bare && DataMasking.on();
    // A preview tab has no text and a ▶ Format result is made again: the source tab is marked and the link re-runs the op on it (format with its options).
    const docs = Views.groups.slice(0, Views.count).map(g => g.tabs.map(Docs.get).filter(d => d && d.kind !== "clone" && !Docs.isList(d))), all = docs.flat();
    let ran = all.filter(PreviewPane.isPreview), run = ran.length ? "preview" : "";
    if (!run) { ran = all.filter(d => d.kind === "output" && d.link?.op === "format" && all.some(s => s.id === d.link.src)); run = ran.length ? "format" : ""; }
    const shown = new Set(ran.map(d => d.link.src));
    const views = docs.map(list => list.filter(d => !ran.includes(d) && !left(d)).map(d => ({ name: d.name, lang: d.lang, text: BigFile.shared(d) ?? Docs.text(d), preview: shown.has(d.id), doc: d })));
    if (!views.some(v => v.length)) return null;
    // An open .env compare keeps the values masked in this link too.
    const envMask = all.some(d => d.link?.op === "env-compare"), harMask = all.some(d => d.link?.op === "har"), apiMask = all.some(d => d.link?.op === "api-studio") || views.flat().some(x => /^\uFEFF?\s*\{\s*"oneEditorApi"/.test(x.text.slice(0, 200)));
    // The source of an open plan pane is masked whatever its text looks like.
    const plans = new Set(all.filter(d => d.link?.op === "sql-plan").map(d => d.link.src)), isPlan = x => x.doc.link?.op !== "sql-plan" && (plans.has(x.doc.id) || PasteDetect.hasPlan(x.text)), planMask = views.flat().some(isPlan);
    // A tab restored by hot exit may not have loaded the masker yet: never link unmasked values.
    const found = envMask || harMask || apiMask || planMask, hide = found && DataMasking.on();
    if (hide) try { await PowerTools.load(); } catch (e) { StatusBar.msg(T("Không nạp được bộ che giá trị .env / HAR — chưa tạo link: {msg}", { msg: e.message }), "error"); return false; }
    if (hide && envMask) EnvCmpOp.maskViews(views);
    if (hide && harMask) HarOp.maskViews(views);
    if (hide && apiMask) ApiStudio.maskViews(views);
    if (hide && planMask) SqlPlanOp.maskViews(views.flat().filter(isPlan));
    const payload = ShareState.build(views, CmSetup.settings.wrap, Views.layout, Compare.active, run);
    if (run === "format") payload.opts = { ...Formatter.opts, ...PowerTools.state(ran[0].link.src, "format").link };
    return { url: location.href.split(/[?#]/)[0] + "#" + (pw ? await Crypt.encodeLink(payload, pw) : await ShareCodec.encode(payload)), masked: hide, plan: hide && planMask, raw: found && !hide, left: all.filter(left).length };
  }
  const qr = (r, pw) => PowerTools.use(() => ShareQr.show(r.url, { kind: "link", locked: !!pw, masked: r.masked }));
  // PDF / picture tabs are binary: never put in a link.
  const binary = () => Views.groups.slice(0, Views.count).some(g => g.tabs.some(id => ["pdf", "image"].includes(Docs.get(id)?.kind)));
  const BIN = "Tab PDF / ảnh là file nhị phân — không gửi qua link (gửi chính file đó).";
  const none = () => StatusBar.msg(T(binary() ? BIN : "Chưa có tab nào để chia sẻ."), "warn");
  async function showQr(pw = "") { const r = await link(pw); if (r) qr(r, pw); else if (r !== false) none(); }

  async function share(pw = "") {
    const r = await link(pw);
    if (!r) { if (r !== false) none(); return; }
    const url = r.url, copied = await Dom.copy(url);
    if (!copied) prompt(T("Chép link này:"), url);
    const notes = [T("🔗 Đã chép link ({n} ký tự) — dữ liệu nằm sau dấu #, không gửi lên máy chủ.", { n: I18n.num(url.length) })];
    if (pw) notes.push(T("🔒 Link đã mã hoá — gửi mật khẩu qua kênh khác."));
    if (r.raw && !pw) notes.push(T("⚠ Link chưa che dữ liệu."));
    if (r.left) notes.push(T("⚠ Bỏ khỏi link {n} kết quả tạo lúc tắt che dữ liệu — chạy lại trên tab nguồn.", { n: I18n.num(r.left) }));
    if (r.plan) notes.push(T("Tab execution plan được thay bằng báo cáo đã bỏ dữ liệu."));
    if (binary()) notes.push(T(BIN));
    if (location.protocol === "file:") notes.push(T("Link file:// chỉ mở được trên máy này."));
    if (url.length > 60000) notes.push(T("Link dài — vài ứng dụng chat có thể cắt mất."));
    notes.push(T("▦ Bấm để xem QR."));
    StatusBar.msg(notes.join(" "), copied ? "good" : "warn", () => qr(r, pw), T("Bấm để xem QR"));
  }

  return { fromUrl, loadDemo, share, link, showQr };
})();

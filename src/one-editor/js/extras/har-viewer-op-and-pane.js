// "har" op: a .har tab → request table (text) + pane: filter by text / status / type, waterfall, detail (headers, query, cookies, post data, body: base64 decoded, JSON pretty, image preview), Copy as cURL, body → tab.
// Secret headers / cookies / query / body fields show •••• until 👁 (RAM only); 🔗 links (pane and app) carry a masked copy. HAR > 20 MB is parsed in a Blob Worker.
const HarModel = harModelFactory(CurlConv.SECRET);
const HarOp = (() => {
  const OP = "har", BIG = 20 * 1048576, TIMEOUT = 120000, STATUS = ["", "2", "3", "4", "5", "err"];
  const clean = o => ({ q: typeof o?.q === "string" ? o.q.slice(0, 200) : "", status: STATUS.includes(o?.status) ? o.status : "", type: HarModel.TYPES.includes(o?.type) ? o.type : "" });
  const opts = srcId => PowerUi.opts(srcId, OP, clean, () => clean({}));
  const local = new Map();
  let worker = null, owner = null;
  const big = () => worker ??= BlobWorker.create({ libs: [], code: () => "const Har = (" + harModelFactory + ")(new RegExp(" + JSON.stringify(CurlConv.SECRET.source) + ", " + JSON.stringify(CurlConv.SECRET.flags) + "));\nconst HANDLERS = (" + harWorkerHandlers + ")(Har);" });
  const wcall = (type, d) => big().call(type, d, { timeout: TIMEOUT });
  // The shared worker keeps one HAR: another tab's (or a restarted worker) ⇒ reload this tab's text first.
  async function bigCall(srcId, type, d) {
    if (type === "load") { owner = null; const r = await wcall(type, d); owner = srcId; return r; }
    const reload = async () => { const src = Docs.get(srcId); if (!src) throw new Error(T("Tab nguồn của kết quả này đã đóng.")); await wcall("load", { text: Docs.text(src) }); owner = srcId; };
    if (owner !== srcId) await reload();
    try { return await wcall(type, d); }
    catch (e) { if (!/not loaded/.test(e.message)) throw e; await reload(); return wcall(type, d); }
  }
  // Engine per source tab: page handlers, or the shared worker for a big HAR.
  function engine(srcId, size) {
    for (const id of engines.keys()) if (!Docs.get(id)) { engines.delete(id); local.delete(id); }
    if (size > BIG) { local.delete(srcId); return { call: (type, d) => bigCall(srcId, type, d), big: true }; }
    if (!local.has(srcId)) local.set(srcId, harWorkerHandlers(HarModel));
    const h = local.get(srcId);
    return { call: async (type, d) => h[type](d), big: false };
  }
  const engines = new Map();
  const warn = msg => Object.assign(new Error(msg), { warn: true });

  async function run(t, c) {
    const eng = engine(c.id, t.length);
    engines.set(c.id, eng);
    let r;
    try { r = await eng.call("load", { text: t }); }
    catch (e) { throw warn(/notHar/.test(e.message) ? T("Không phải HAR — cần JSON có log.entries (DevTools ▸ Network ▸ Save all as HAR).") : T("HAR không đọc được (JSON lỗi): {msg}", { msg: e.message })); }
    const o = opts(c.id), n = I18n.num, bytes = r.rows.reduce((s, x) => s + Math.max(0, x.size), 0), fails = r.rows.filter(x => !x.status || x.status >= 400).length;
    const notes = [T("{n} request · {size} · {time} · lỗi {bad}", { n: n(r.rows.length), size: HarModel.size(bytes), time: HarModel.ms(r.total), bad: n(fails) })];
    if (r.notes.includes("noBodies")) notes.push(T("HAR không lưu body response — DevTools: chọn “Save all as HAR with content”."));
    if (eng.big) notes.push(T("HAR lớn — đọc trong Worker."));
    return { text: HarModel.table(r.rows, DataMasking.on()), notes, tone: fails ? "warn" : "good", view: { kind: "har", srcId: c.id, ...r, o } };
  }

  const call = (srcId, type, d) => { const e = engines.get(srcId); if (!e) throw new Error(T("Tab nguồn của kết quả này đã đóng.")); return e.call(type, d); };
  const detail = (srcId, i) => call(srcId, "detail", { i });
  const save = (srcId, o) => PowerUi.saveOpts(srcId, OP, clean(o));

  async function share(srcId) {
    const src = Docs.get(srcId);
    if (!src) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
    const hide = DataMasking.on();
    if (hide) await call(srcId, "load", { text: Docs.text(src) });
    const text = hide ? await call(srcId, "masked", {}) : Docs.text(src);
    await PowerUi.shareLink({ v: 1, views: [[{ n: src.name, l: "JSON", t: text }], []], run: OP, opts: opts(srcId) }, n => !hide ? T("🔗 Đã chép link ({n} ký tự).", { n }) + " " + T("⚠ Link chưa che dữ liệu.") : T("🔗 Đã chép link HAR ({n} ký tự) — token, cookie, khoá API đã thay bằng <hidden>.", { n }));
  }
  // App 🔗 with a HAR viewer open: every HAR tab of the payload gets the masked copy.
  function maskViews(views) {
    let n = 0;
    for (const x of views.flat()) {
      if (!/\.har$/i.test(x.name) && !/^\s*\{\s*"log"\s*:/.test(x.text.slice(0, 200))) continue;
      // Unreadable HAR may still hold raw tokens ⇒ never share it as-is.
      try { x.text = HarModel.masked(HarModel.parse(x.text)); } catch { x.text = T("(HAR không đọc được — nội dung không đưa vào link để tránh lộ token.)"); }
      n++;
    }
    return n;
  }

  return { run, detail, save, share, maskViews, opts };
})();

const PvHar = {
  create(p) {
    const { mk, button } = PowerUi, H = HarModel, PRE = 200000, bare = () => v.reveal || !DataMasking.on();
    const q = mk("input", "dq-input har-q", null, { type: "search", spellcheck: false, autocomplete: "off" }), st = mk("select", "har-sel"), ty = mk("select", "har-sel");
    const eye = button("", () => { v.reveal = !v.reveal; render(); if (v.sel != null) open(v.sel); }), link = button("", () => v.last && HarOp.share(v.last.srcId));
    const v = { el: mk("div", "pv-har"), tools: [q, st, ty, eye, link], last: null, reveal: false, sel: null };
    const info = mk("div", "sql-info"), grid = mk("div", "sql-grid har-grid"), box = mk("div", "har-detail");
    v.el.append(info, grid, box);
    const read = () => ({ q: q.value, status: st.value, type: ty.value });
    const change = () => { if (!v.last) return; v.last.o = read(); HarOp.save(v.last.srcId, v.last.o); render(); };
    q.oninput = Dom.debounce(change, 200);
    st.onchange = ty.onchange = change;
    const hide = (k, val) => !bare() && H.isSecret(k) ? "••••" : val;

    function render() {
      const d = v.last, rows = H.filter(d.rows, d.o), span = Math.max(1, d.total);
      p.type.textContent = T("HAR · {n} request", { n: I18n.num(d.rows.length) }) + (rows.length !== d.rows.length ? " · " + T("lọc còn {n}", { n: I18n.num(rows.length) }) : "");
      eye.textContent = bare() ? T("🙈 Che") : T("👁 Hiện");
      eye.setAttribute("aria-pressed", bare());
      eye.hidden = !DataMasking.on();
      link.title = DataMasking.on() ? T("Chép link chia sẻ: HAR đã che token / cookie + bộ lọc") : T("Chép link chia sẻ");
      info.textContent = (d.creator ? d.creator + " · " : "") + T("Bấm 1 dòng để xem chi tiết. Chỉ xem — không gửi lại request.");
      const tb = mk("table", "rx-tab sql-tab har-tab"), head = mk("tr");
      ["#", "Method", T("Trạng thái"), T("Kiểu"), T("Cỡ"), T("Thời gian"), "URL", "Waterfall"].forEach(h => head.append(mk("th", "", h)));
      tb.append(head);
      PowerUi.appendSliced(tb, rows, r => {
        const tr = mk("tr", "har-row" + (!r.status || r.status >= 400 ? " har-bad" : "") + (v.sel === r.i ? " on" : ""), null, { tabIndex: 0 });
        tr.append(mk("td", "", String(r.i + 1)), mk("td", "har-m", r.method), mk("td", "", r.status ? String(r.status) : r.error || "—"), mk("td", "", r.type), mk("td", "har-num", H.size(r.size)), mk("td", "har-num", H.ms(r.time)));
        const u = mk("td", "har-url", r.path || r.url);
        u.title = bare() ? r.url : H.maskUrl(r.url);
        const w = mk("td", "har-wf"), bar = mk("span", "har-bar");
        bar.style.left = (r.start / span * 100).toFixed(2) + "%";
        bar.style.width = Math.max(0.5, r.time / span * 100).toFixed(2) + "%";
        bar.title = T("bắt đầu +{s} · {t}", { s: H.ms(r.start), t: H.ms(r.time) });
        w.append(bar);
        tr.append(u, w);
        tr.onclick = () => open(r.i);
        tr.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(r.i); } };
        return tr;
      }, tb);
      grid.replaceChildren(rows.length ? tb : mk("div", "rp-none", T("Không có request nào khớp bộ lọc.")));
    }

    const table = list => { const tb = mk("table", "rx-tab har-kv"); for (const [k, val] of list) { const tr = mk("tr"); tr.append(mk("th", "", k), mk("td", H.isSecret(k) && !bare() ? "cu-mask" : "", hide(k, val))); tb.append(tr); } return tb; };
    const sec = (title, ...kids) => { const s = mk("details", "har-sec"); s.open = true; s.append(mk("summary", "", title), ...kids); return s; };

    async function open(i) {
      v.sel = i;
      grid.querySelectorAll("tr.on").forEach(x => x.classList.remove("on"));
      grid.querySelectorAll("tr.har-row")[H.filter(v.last.rows, v.last.o).findIndex(r => r.i === i)]?.classList.add("on");
      let d;
      try { d = await HarOp.detail(v.last.srcId, i); } catch (e) { box.replaceChildren(mk("div", "x5-warn", e.message)); return; }
      const parts = [mk("div", "har-line", d.method + " " + (bare() ? d.url : H.maskUrl(d.url)) + "  →  " + (d.status > 0 ? d.status + " " + d.statusText : "—"))];
      const acts = mk("div", "sql-actions");
      acts.append(button(T("⧉ Copy as cURL"), () => copyCurl(d)), button(T("⇢ cURL ⇄ code"), () => toTab(d, "curl")), ...(d.body.text != null ? [button(T("⇢ Mở body thành tab"), () => toTab(d, "body"))] : []),
        ...(d.body.b64 ? [button(T("⬇ Tải body"), () => { try { Dom.download(H.b64bytes(d.body.b64), name(d), d.body.mime || "application/octet-stream"); } catch (e) { StatusBar.msg(T("Body base64 hỏng — không tải được: {msg}", { msg: e.message }), "bad"); } })] : []));
      parts.push(acts, sec(T("Request headers ({n})", { n: d.reqHeaders.length }), table(d.reqHeaders)));
      if (d.query.length) parts.push(sec(T("Query ({n})", { n: d.query.length }), table(d.query)));
      if (d.reqCookies.length) parts.push(sec(T("Cookie gửi ({n})", { n: d.reqCookies.length }), table(d.reqCookies.map(([k, x]) => [k, bare() ? x : "••••"]))));
      if (d.post) parts.push(sec(T("Post data · {mime}", { mime: d.post.mime || "?" }), d.post.params.length ? table(d.post.params) : mk("pre", "har-pre", (bare() ? d.post.text || "" : H.maskBody(d.post.text || "", d.post.mime)).slice(0, PRE))));
      parts.push(sec(T("Response headers ({n})", { n: d.resHeaders.length }), table(d.resHeaders)));
      parts.push(sec(T("Response body · {mime} · {size}", { mime: d.body.mime || "?", size: H.size(d.body.size) }), bodyView(d.body)));
      if (Object.keys(d.timings).length) parts.push(sec(T("Thời gian"), table(Object.entries(d.timings).map(([k, x]) => [k, H.ms(x)]))));
      box.replaceChildren(...parts);
    }
    function bodyView(b) {
      if (b.missing) return mk("div", "rp-none", T("HAR không lưu body này."));
      if (b.image && b.size <= 5 * 1048576) { const img = mk("img", "har-img", null, { alt: b.mime }); img.src = "data:" + b.mime + ";base64," + (b.b64 || btoa(unescape(encodeURIComponent(b.text || "")))); return img; }
      if (b.binary || b.text == null) return mk("div", "rp-none", T("Body nhị phân ({mime}) — bấm ⬇ Tải body.", { mime: b.mime || "?" }));
      const text = bare() ? b.text : H.maskBody(b.text, b.json ? "application/json" : b.mime);
      const pre = mk("pre", "har-pre", text.length > PRE ? text.slice(0, PRE) + "\n…" : text);
      if (!b.charset) return pre;
      const box = mk("div");
      box.append(mk("div", "rp-none", T("Bảng mã {cs} trình duyệt không hỗ trợ — đã đọc như UTF-8 (chữ có dấu có thể sai).", { cs: b.charset })), pre);
      return box;
    }
    const name = d => { const last = (d.url.split(/[?#]/)[0].split("/").pop() || "body").replace(/[\\/:*?"<>|]+/g, "_"); return /\.\w+$/.test(last) ? last : last + (d.body.json ? ".json" : ""); };
    const curlOf = d => CurlGen.gen(H.request(d, !bare()), "curl");
    async function copyCurl(d) {
      const ok = await Dom.copy(curlOf(d));
      StatusBar.msg(ok ? (bare() ? T("⧉ Đã chép lệnh cURL (có giá trị thật).") : T("⧉ Đã chép lệnh cURL — token / cookie là <hidden>; bấm 👁 rồi chép lại nếu cần giá trị thật.")) : T("Không chép được vào clipboard."), ok ? "good" : "warn");
    }
    function toTab(d, what) {
      const gi = Views.other(Views.where(p.doc)), noKeep = bare() && HotExit.fromSecret(p.doc) ? "secret" : undefined;
      if (what === "curl") { const doc = Docs.create({ kind: "temp", name: "request-" + (d.i + 1) + ".sh", lang: "Shell", text: curlOf(d) }); doc.noKeep = noKeep; Views.open(doc, gi, true); OutputLink.run(doc, "curl-convert"); return; }
      const text = bare() ? d.body.text : H.maskBody(d.body.text, d.body.json ? "application/json" : d.body.mime);
      const doc = Docs.create({ kind: "temp", name: name(d), lang: d.body.json ? "JSON" : "", text });
      doc.noKeep = noKeep;
      Views.open(doc, gi, true);
    }

    v.labels = () => {
      q.placeholder = T("Lọc URL / method / mime"); q.title = T("Lọc request (chuỗi thường, không regex)");
      st.replaceChildren(...[["", T("Mọi status")], ["2", "2xx"], ["3", "3xx"], ["4", "4xx"], ["5", "5xx"], ["err", T("Lỗi mạng / 0")]].map(([val, t]) => mk("option", "", t, { value: val })));
      ty.replaceChildren(mk("option", "", T("Mọi loại"), { value: "" }), ...HarModel.TYPES.map(t => mk("option", "", t, { value: t })));
      st.title = T("Lọc theo status"); ty.title = T("Lọc theo loại tài nguyên");
      eye.title = T("Hiện / che token, cookie, khoá API trên pane này (không lưu, không vào link)");
      link.textContent = T("🔗 Link");
      if (v.last) { st.value = v.last.o.status; ty.value = v.last.o.type; render(); if (v.sel != null) open(v.sel); }
    };
    v.show = d => {
      if (v.last?.srcId !== d.srcId) { v.reveal = false; v.sel = null; box.replaceChildren(); }
      v.last = d;
      if (document.activeElement !== q) q.value = d.o.q;
      st.value = d.o.status; ty.value = d.o.type;
      render();
      if (v.sel != null && d.rows[v.sel]) open(v.sel); else { v.sel = null; box.replaceChildren(); }
      return true;
    };
    return v;
  },
};

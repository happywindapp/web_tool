// Share links (#pako: / ?data=), ?demo= + Samples, CSV/JSON export; "Che dữ liệu" masks link + exports; member BICs from ⚙ never leave the page.
const FinLink = (() => {
  const LONG = 8000;
  const RESERVED = new Set(["tab", "mode", "text", "opts", "sel"]);
  // Key a mode sets on its snapshot when it holds sample values only (no user data); a Symbol never reaches the link payload.
  const SAMPLE = Symbol("sample-only");
  let app = null, asked = false, dropped = 0;
  const note = (msg, cls) => app.note(msg, cls);
  const masked = () => DataMasking.on() && $("maskShare").checked;

  // Tool state that is not user data (opts, mode extras): ⚙ values are replaced, keys named like the setting dropped — on every write path.
  function scrub(v) {
    const bics = DataMasking.on() ? FinMember.all() : [];
    if (typeof v === "string") return bics.reduce((s, b) => s.split(b).join("VSDDEMXX").split(b.slice(0, 8)).join("VSDDEMXX"), v);
    if (Array.isArray(v)) return v.map(scrub);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([k]) => !/member/i.test(k)).map(([k, x]) => [k, scrub(x)]));
    return v;
  }
  function cleanOpts(o) {
    const f = { ...FinFilter.get(), mask: o && o.mask === true };
    if (typeof f.q === "string") {
      const q = f.mask && typeof FinQuery !== "undefined" ? FinQuery.mask(f.q) : f.q.trim();
      if (q) f.q = q; else delete f.q;
    }
    return scrub(f);
  }
  // "Che dữ liệu": FinMask only edits fields of parsed messages, so text outside them (FIX lines, notes, "// file" dividers) is dropped
  // and counted; then any ⚙ BIC still left (e.g. inside :20: or free text) becomes VSDDEMXX.
  function stripOutside(text) {
    const src = text || "", starts = FinSplit.lineIndex(src).starts, msgs = FinBlocks.parse(src).messages, out = [];
    let at = 0, cut = 0;
    const gap = (g, between) => {
      if (!g.trim()) return g;
      cut += g.split(/\r\n|\r|\n/).filter(l => l.trim()).length;
      return between ? (g.match(/\r\n|\r|\n/) || [""])[0] : "";
    };
    for (const m of msgs) {
      const a = starts[m.pos.line - 1] + m.pos.col - 1;
      out.push(gap(src.slice(at, a), out.length > 0), m.raw);
      at = a + m.raw.length;
    }
    out.push(gap(src.slice(at), false));
    return { clean: out.join(""), count: msgs.length, dropped: cut };
  }
  function maskText(text) {
    const r = stripOutside(text);
    dropped = r.dropped;
    return scrub(FinMask.mask(r.clean).text);
  }
  // Masks two .fin texts in one FinMask pass so identical accounts/names/BICs across A and B map to identical tokens.
  function maskPair(a, b) {
    const ra = stripOutside(a), rb = stripOutside(b);
    dropped = ra.dropped + rb.dropped;
    if (!ra.count && !rb.count) return { a: "", b: "", dropped };
    const joined = [ra.count ? ra.clean : "", rb.count ? rb.clean : ""].filter(Boolean).join("\n");
    const masked = scrub(FinMask.mask(joined).text);
    const msgs = FinBlocks.parse(masked).messages;
    if (msgs.length !== ra.count + rb.count) throw new Error(T("Bản đã che có số điện khác bản gốc — không tạo link."));
    return { a: msgs.slice(0, ra.count).map(m => m.raw).join("\n"), b: msgs.slice(ra.count).map(m => m.raw).join("\n"), dropped };
  }

  // s: app.snapshot(); the mode's own extra fields (phase 04 compose) ride along beside the reserved ones.
  // Outside read mode an empty/sample read text is left out (shorter link; the receiver keeps their own draft).
  function payload(s, mask) {
    const skip = s.mode !== "read" && (!s.text.trim() || FinDemos.isSample(s.text));
    const text = skip ? {} : { text: mask ? maskText(s.text) : s.text };
    const extra = Object.fromEntries(Object.entries(scrub(s.extra || {})).filter(([k]) => !RESERVED.has(k)));
    return { tab: s.tab, mode: s.mode, ...text, opts: cleanOpts({ mask }), sel: s.sel, ...extra };
  }

  const hasMemberBic = text => FinMember.all().some(b => text.includes(b.slice(0, 8)));
  // Unmasked real data (read text that is not a sample, or a mode extra not tagged SAMPLE): ask once per page, again when it holds a ⚙ BIC.
  const userData = s => (s.text.trim() && !FinDemos.isSample(s.text) ? s.text : "") + (s.extra && !s.extra[SAMPLE] && Object.keys(s.extra).length ? JSON.stringify(s.extra) : "");
  function okToShare(s) {
    const data = userData(s);
    if (!DataMasking.on() || masked() || !data) return true;
    const q = FinFilter.get().q || "";
    const own = hasMemberBic(data + q);
    if (asked && !own) return true;
    const ok = confirm(own ? T("Dữ liệu chưa che và có BIC thành viên của bạn. Vẫn tạo link? (Tick “Che dữ liệu” để che tài khoản, tên, BIC.)")
      : T("Dữ liệu chưa che — link sẽ mang nguyên tài khoản, tên, BIC trong điện. Vẫn tạo link? (Tick “Che dữ liệu” để che.)"));
    if (ok) asked = true;
    return ok;
  }

  async function share() {
    let s, link;
    dropped = 0;
    try { s = app.snapshot({ mask: masked() }); }
    catch (e) { console.error(e); return note(T("✖ Không tạo được link: {msg}", { msg: e.message }), "bad"); }
    if (!s.text.trim() && !s.extra) return note(T("Chưa có dữ liệu để chia sẻ."), "bad");
    if (!okToShare(s)) return note(T("Đã huỷ tạo link."));
    const extraDropped = dropped;
    dropped = 0;
    try {
      const u = new URL(location.href);
      u.search = ""; u.searchParams.set("tab", s.tab); u.hash = await ShareCodec.encode(payload(s, masked()));
      link = u.href;
    } catch (e) { return note(T("✖ Không tạo được link: {msg}", { msg: e.message }), "bad"); }
    const totalDropped = extraDropped + dropped;
    const csvCount = typeof FinAttach !== "undefined" ? FinAttach.count(s.tab) : 0;
    const csvNote = csvCount ? " " + T("{n} file CSV không đi theo link.", { n: I18n.num(csvCount) }) : "";
    const local = location.protocol === "file:" ? " " + T("Đang mở bằng file:// nên link chỉ dùng được trên máy này.") : "";
    const long = link.length > LONG ? " " + T("⚠ Link dài — ứng dụng chat/email có thể cắt mất; nên gửi file .fin hoặc bớt điện.") : "";
    const raw = !DataMasking.on() && userData(s) ? " " + T("⚠ Link chưa che dữ liệu.") : "";
    const cut = masked() && totalDropped ? " " + T("{n} dòng ngoài điện (FIX, ghi chú, dòng chia tên file) không đưa vào link.", { n: I18n.num(totalDropped) }) : "";
    if (await Dom.copy(link)) note(T("✔ Đã chép link chia sẻ ({n} ký tự).", { n: I18n.num(link.length) }) + (masked() ? " " + T("Dữ liệu đã che.") : "") + raw + csvNote + cut + long + local, raw || long || cut || csvCount ? "warn" : "good");
    else { note(T("✖ Trình duyệt chặn sao chép."), "warn"); prompt(T("Trình duyệt chặn sao chép — hãy tự chép link này:"), link); }
  }

  // Payload is untrusted: text must be a string; tab/mode/opts go through known values only.
  async function openLink(raw) {
    let p;
    note("");
    try { p = await ShareCodec.decode(raw); }
    catch (e) { return note(T("✖ Link chia sẻ bị hỏng hoặc không đúng định dạng: {msg}", { msg: e.message }), "bad"); }
    if (p === null) p = { text: raw };
    const mode = p && typeof p.mode === "string" ? p.mode : "read";
    const textOk = p && (typeof p.text === "string" || (p.text === undefined && mode !== "read"));
    if (!p || typeof p !== "object" || !textOk || (p.opts != null && typeof p.opts !== "object"))
      return note(T("✖ Link không chứa dữ liệu của tool Điện MT."), "bad");
    const extra = Object.fromEntries(Object.entries(p).filter(([k]) => !RESERVED.has(k)));
    let saved;
    try { saved = app.open({ tab: typeof p.tab === "string" ? p.tab : null, mode, text: p.text, opts: p.opts || {}, sel: Number.isInteger(p.sel) ? p.sel : 0, extra }); }
    catch (e) { console.error(e); return note(T("✖ Link chia sẻ bị hỏng hoặc không đúng định dạng: {msg}", { msg: e.message }), "bad"); }
    if (p.opts && p.opts.mask === true) $("maskShare").checked = true;
    if (!saved) return note(T(app.tooBig), "bad");
    const badTab = typeof p.tab === "string" && !FinCatalog.profile(p.tab);
    if ($("note").className !== "bad") note(T("Đã nạp dữ liệu từ link.") + (badTab ? " " + T("Link ghi tab “{tab}” không có trong tool — đang dùng tab hiện tại.", { tab: p.tab }) : ""), badTab ? "warn" : undefined);
  }

  function fillDemos(tab) {
    $("demo").innerHTML = `<option value="">${Dom.esc(T("Samples"))}</option>` + FinDemos.forTab(tab).map(k => `<option value="${k}">${Dom.esc(T(FinDemos.name(k)))}</option>`).join("");
  }

  // Export the filtered list: CSV of rows, JSON of messages; "Che dữ liệu" ⇒ the masked text is analysed again (must keep the message count, else nothing is written).
  function exportAs(kind) {
    const st = app.state(), a = masked() ? app.analyse(maskText(st.text), st.tab) : st.a;
    if (a.msgs.length !== st.a.msgs.length) return note(T("✖ Bản đã che có số điện khác bản gốc — không xuất."), "bad");
    const x = { tab: st.tab, ...a, vis: st.vis };
    if (!x.vis.length) return note(T("Không có điện nào để xuất."), "bad");
    const base = `fin-messages-${x.tab}${masked() ? "-masked" : ""}`;
    if (kind === "csv") {
      const head = ["#", "I/O", "MT", T("Loại"), T("Mã loại"), T("Tham chiếu"), T("Ngày"), T("Mã CK"), T("SL/Tiền"), T("Lỗi"), T("Cảnh báo"), T("Chi tiết lỗi")];
      const body = x.vis.map(i => { const r = x.rows[i]; return [r.n, r.io, r.mt, r.type, r.typeKey, r.ref, r.date, r.sec, r.amt, r.e, r.w, x.chks[i].issues.map(z => `${z.line}:${z.col} ${T(z.msg, z.params)}`).join("; ")]; });
      Dom.download(FinRows.csv(head, body), base + ".csv", "text/csv;charset=utf-8");
    } else {
      const say = z => T(z.msg, z.params);
      const out = { tool: "fin-message-workbench", tab: x.tab, masked: masked(), messages: x.vis.map(i => FinRows.toJson(x.msgs[i], x.chks[i], say, I18n.lang)) };
      Dom.download(JSON.stringify(out, null, 2), base + ".json", "application/json");
    }
    const cut = masked() && dropped ? " " + T("{n} dòng ngoài điện (FIX, ghi chú, dòng chia tên file) không đưa vào link.", { n: I18n.num(dropped) }) : "";
    note(T("Đã xuất {n} điện.", { n: I18n.num(x.vis.length) }) + (masked() ? " " + T("Dữ liệu đã che.") : "") + cut, cut ? "warn" : "good");
  }

  function cleanUrl() {
    try {
      const u = new URL(location.href);
      u.searchParams.delete("demo"); u.searchParams.delete("data"); u.hash = "";
      history.replaceState(null, "", u);
    } catch { /* file:// may refuse replaceState */ }
  }

  // deps: { snapshot({mask}), open(payload) → saved, demo(key), loadDefault(), analyse(raw, tab), state() → {tab, text, a, vis}, note(msg, cls), tooBig }
  function init(deps) {
    app = deps;
    $("share").onclick = share;
    DataMasking.onChange(() => $("maskShare").dispatchEvent(new Event("change")));
    $("csv").onclick = () => exportAs("csv");
    $("json").onclick = () => exportAs("json");
    $("demo").onchange = e => { const k = e.target.value; e.target.value = ""; if (k) app.demo(k); };
    const fromHash = () => { const h = location.hash.slice(1); try { return decodeURIComponent(h); } catch { return h; } };
    addEventListener("hashchange", () => { if (location.hash.length > 1) { const h = fromHash(); cleanUrl(); openLink(h); } });
    const q = new URLSearchParams(location.search), key = q.get("demo");
    const raw = location.hash.length > 1 ? fromHash() : q.get("data");
    // A link replaces the tab's draft (kept for ↶); a broken one leaves the draft on screen with the error.
    if (raw) { app.loadDefault(); openLink(raw); }
    else if (key && FinDemos.has(key)) app.demo(key);
    else { app.loadDefault(); if (key) note(T("✖ Không có mẫu “{key}”.", { key }), "bad"); }
    if (raw || key) cleanUrl();
  }

  return { init, fillDemos, payload, masked, scrub, maskText, maskPair, SAMPLE };
})();

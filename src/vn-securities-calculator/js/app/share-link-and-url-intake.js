// Share link (#pako: / #base64: / ?data=), URL query intake (?tab= / ?calc= / ?demo=), and undo backup for VN Securities Calculator.
const SecLink = (() => {
  let pending = null, backup = null, resolved = false;

  const syncUndo = () => { const b = $("undo"); if (b) b.hidden = !backup; };

  function keepBackup(snap) {
    if (!snap) return;
    backup = snap;
    syncUndo();
  }

  function popBackup() {
    const b = backup;
    backup = null;
    syncUndo();
    return b;
  }

  function cleanUrl() {
    try { history.replaceState(null, "", location.pathname); }
    catch { /* file:// may restrict replaceState */ }
  }

  async function copyShare(payload, say) {
    let url;
    try {
      url = location.href.split(/[?#]/)[0] + "?tab=" + encodeURIComponent(payload.tab) + "#" + await ShareCodec.encode(payload);
    } catch { say("bad", "Trình duyệt không hỗ trợ nén link (cần Chrome/Edge/Firefox/Safari mới)."); return null; }
    if (!(await Dom.copy(url))) { prompt(T("Chép link này:"), url); return url; }
    say("good", location.protocol === "file:"
      ? "✔ Đã chép link ({n} ký tự) — mở bằng file:// nên link chỉ dùng được trên máy này."
      : "✔ Đã chép link ({n} ký tự).", { n: I18n.num(url.length) });
    return url;
  }

  async function readIncoming(api) {
    resolved = false;
    const q = new URLSearchParams(location.search), hash = location.hash.slice(1);
    const defer = document.readyState !== "complete";
    const hadParams = Boolean(hash) || ["data", "demo", "calc", "tab"].some(k => q.has(k));
    let status = null;
    try {
      if (hash || q.has("data")) {
        const raw = hash ? decodeURIComponent(hash) : q.get("data");
        const decoded = await ShareCodec.decode(raw);
        const ok = api.applyShare(decoded, { defer });
        if (ok === true) status = { cls: "good", vi: "✔ Đã nạp từ link chia sẻ.", showLast: true };
        else if (ok === "defer") pending = { type: "share", payload: decoded };
        else status = { cls: "bad", vi: "✖ Link chia sẻ không hợp lệ — giữ nguyên phiên hiện tại." };
      } else if (q.has("demo")) {
        const key = q.get("demo"), res = api.loadDemo(key, { defer });
        if (res && res !== "defer") status = { cls: "good", vi: "✔ Đã nạp mẫu: {name}", params: { name: T(res.label) }, showLast: true };
        else if (res === "defer") pending = { type: "demo", key };
        else status = { cls: "bad", vi: "✖ Không có mẫu “{key}”.", params: { key } };
      } else if (q.has("calc")) {
        const id = q.get("calc");
        if (!api.selectCalc(id) && defer) pending = { type: "calc", id };
      } else if (q.has("tab")) {
        const id = q.get("tab");
        if (!api.selectTab(id) && defer) pending = { type: "tab", id };
      }
    } catch (e) {
      console.error(e);
      status = { cls: "bad", vi: "✖ Link chia sẻ không hợp lệ — giữ nguyên phiên hiện tại." };
    }
    if (hadParams) cleanUrl();
    return status;
  }

  function resolvePending(api) {
    if (!pending) return false;
    const p = pending;
    if (p.type === "share" && api.applyShare(p.payload) === true) {
      pending = null; resolved = true; api.afterLoad("good", "✔ Đã nạp từ link chia sẻ.", null, true); return true;
    }
    if (p.type === "demo") {
      const d = api.loadDemo(p.key);
      if (d) { pending = null; resolved = true; api.afterLoad("good", "✔ Đã nạp mẫu: {name}", { name: T(d.label) }, true); return true; }
    }
    if (p.type === "calc" && api.selectCalc(p.id)) { pending = null; resolved = true; api.render(); return true; }
    if (p.type === "tab" && api.selectTab(p.id)) { pending = null; resolved = true; api.render(); return true; }
    return false;
  }

  function flushMissing(say) {
    if (!pending) return;
    const p = pending;
    pending = null;
    if (p.type === "demo") say("bad", "✖ Không có mẫu “{key}”.", { key: p.key });
    else if (p.type === "share") say("bad", "✖ Link chia sẻ không hợp lệ — giữ nguyên phiên hiện tại.");
  }

  function sanitizeInputs(spec, raw, defaults) {
    if (typeof spec.sanitize === "function") return spec.sanitize(raw);
    const out = defaults;
    if (!raw || typeof raw !== "object") return out;
    for (const f of spec.fields || []) {
      const x = raw[f.k];
      if (typeof x === "number" && Number.isFinite(x)) out[f.k] = x;
      else if (typeof x === "string") out[f.k] = x;
      else if (Array.isArray(x) && x.every(n => typeof n === "number" && Number.isFinite(n))) out[f.k] = x;
    }
    return out;
  }

  return { keepBackup, popBackup, copyShare, readIncoming, resolvePending, flushMissing, sanitizeInputs, wasResolved: () => resolved };
})();

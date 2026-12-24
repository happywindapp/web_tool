// API Test Studio ▶ Send (ADR #38): one request, one environment, only from a click. No cookies, no redirect followed, no retry; time and size limits; the answer stays in RAM.
const ApiSender = (() => {
  const LIMIT = { ms: 30000, bytes: 5 * 1048576 }, jobs = new Map(), known = new Set(), S = ApiStudio, P = ApiSendPlan;
  const key = (...a) => JSON.stringify(a), state = (srcId, id, env) => jobs.get(key(srcId, id, env));
  const warn = msg => Object.assign(new Error(msg), { warn: true });
  const ERR = { missing: "Chưa gửi: thiếu giá trị của biến {v}.", method: "Chưa gửi: trình duyệt không cho dùng method {v}.", url: "Chưa gửi: URL sau khi thay biến không hợp lệ.", scheme: "Chưa gửi: URL phải bắt đầu bằng http:// hoặc https://, đang là “{v}”.", header: "Chưa gửi: header “{v}” có ký tự không hợp lệ.", getBody: "Chưa gửi: trình duyệt không gửi được body với {v} — bỏ body hoặc đổi method.", file: "Chưa gửi: body có phần file — One Editor không tự đọc file, dùng cURL đã sinh." };
  const NOTE = { locked: "Trình duyệt không cho đặt các header này nên sẽ không được gửi: {v}.", json: "Body không phải JSON hợp lệ.", plain: "Kết nối http không mã hoá — giá trị bí mật có thể bị đọc trên đường truyền." };
  const MAYBE = () => T("Server có thể đã nhận và xử lý request.");

  const shown = (srcId, url) => ApiEval.hideHeader("url", url, S.typed(srcId).flatMap(v => [v, encodeURIComponent(v)]));
  function plan(srcId, id, env) {
    const c = S.read(srcId, env), r = c.coll.requests.find(x => x.id === id);
    if (!r) throw warn(T("Chưa có request nào."));
    try { return P.build(r, c.values); } catch (e) { throw ERR[e.code] ? warn(T(ERR[e.code], { v: e.v })) : e; }
  }
  const notesOf = p => p.notes.map(n => T(NOTE[n.code], { v: n.v }));
  // Every write asks; a read asks once per destination.
  function agree(p, url, env) {
    if (!p.write && known.has(p.origin)) return true;
    const lines = [p.write ? T("⚠ {method} có thể thay đổi dữ liệu trên server.", { method: p.method }) : T("Gửi request ra khỏi One Editor lần đầu tới {origin}.", { origin: p.origin }), "", p.method + " " + url, T("Môi trường") + ": " + env, ...notesOf(p).map(t => "• " + t), "", T("Gửi thật ngay bây giờ?")];
    if (!confirm(lines.join("\n"))) return false;
    known.add(p.origin);
    return true;
  }

  async function read(res, ctl) {
    if (!res.body) return new Uint8Array();
    const rd = res.body.getReader(), parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      n += value.length;
      if (n > LIMIT.bytes) { ctl.abort(); return null; }
      parts.push(value);
    }
    const out = new Uint8Array(n);
    n = 0;
    for (const p of parts) { out.set(p, n); n += p.length; }
    return out;
  }

  async function exchange(p, job) {
    const t0 = performance.now(), body = p.form ? p.form.reduce((d, [k, v]) => (d.append(k, v), d), new FormData()) : p.body;
    const res = await fetch(p.url, { method: p.method, headers: p.headers, body, credentials: "omit", redirect: "manual", cache: "no-store", referrerPolicy: "no-referrer", signal: job.ctl.signal });
    if (res.type === "opaqueredirect") return { err: T("Server trả lời bằng chuyển hướng — One Editor không tự đi theo và trình duyệt không cho đọc địa chỉ mới.") + " " + MAYBE() };
    const bytes = await read(res, job.ctl), resp = { status: res.status, statusText: res.statusText, headers: [...res.headers], body: null, time: null }, notes = [];
    if (bytes) { resp.time = performance.now() - t0; if (p.method !== "HEAD") { resp.body = P.decode(bytes, res.headers.get("content-type")); if (resp.body === null) notes.push(T("Body không phải văn bản — không hiện.")); } }
    else notes.push(T("Response quá {mb} MB — đã ngừng đọc, chỉ giữ status và header.", { mb: I18n.num(LIMIT.bytes / 1048576) }));
    if (res.type === "cors") notes.push(T("Trình duyệt chỉ cho đọc các header mà server cho phép (CORS)."));
    resp.notes = notes;
    return { resp };
  }

  async function send(srcId, id, env) {
    const k = key(srcId, id, env);
    if (jobs.get(k)?.busy) return;
    const p = plan(srcId, id, env), url = shown(srcId, p.url);
    if (!agree(p, url, env)) { StatusBar.msg(T("Chưa gửi request nào.")); return; }
    const job = { busy: true, ctl: new AbortController(), to: p.method + " " + url };
    const timer = setTimeout(() => { job.why = "time"; job.ctl.abort(); }, LIMIT.ms);
    jobs.set(k, job);
    StatusBar.msg(T("Đang gửi: {to}", { to: job.to }));
    S.redraw(srcId);
    let r;
    try { r = await exchange(p, job); } catch (e) {
      if (job.why === "time") r = { err: T("Quá {n} giây chưa xong — đã ngừng chờ.", { n: I18n.num(LIMIT.ms / 1000) }) + " " + MAYBE() };
      else if (job.why === "stop") r = { err: T("Đã dừng.") + " " + MAYBE() };
      else { console.warn("API Studio send failed", e?.name); r = { err: T("Không đọc được phản hồi: server chưa cho phép trang này đọc (CORS), lỗi mạng / chứng chỉ, hoặc trang https gọi địa chỉ http.") + " " + MAYBE() }; }
    }
    clearTimeout(timer);
    if (!Docs.get(srcId)) { jobs.delete(k); return; }
    if (r.err) { jobs.set(k, { err: r.err, to: job.to }); StatusBar.msg(r.err, "warn"); return S.redraw(srcId); }
    jobs.delete(k);
    const done = await S.received(srcId, id, env, { ...r.resp, sent: job.to });
    if (done) StatusBar.msg(T("Đã gửi: {to}", { to: job.to }) + " · HTTP " + r.resp.status, r.resp.status < 400 ? "good" : "warn");
  }
  function stop(srcId, id, env) { const j = state(srcId, id, env); if (j?.busy) { j.why = "stop"; j.ctl.abort(); } }
  const clear = (srcId, id, env) => { if (!state(srcId, id, env)?.busy) jobs.delete(key(srcId, id, env)); };
  // What the pane shows next to the button: the real destination after variables, or why it cannot be sent.
  function preview(srcId, id, env) { try { const p = plan(srcId, id, env); return { to: p.method + " " + shown(srcId, p.url), write: p.write, notes: notesOf(p) }; } catch (e) { return { bad: e.message }; } }
  return { LIMIT, send, stop, state, clear, preview };
})();

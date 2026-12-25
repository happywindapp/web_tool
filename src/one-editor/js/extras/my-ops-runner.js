// Main-page side of SandboxCall: one hidden copy of the sandbox page, jobs one after the other. A newer job with the same key takes the place of the older one.
const MyOpsRunner = (() => {
  const PAGE = "one-editor-preview-sandbox.html", LIMIT = 10000, MAX_IN = 20 * 1024 * 1024, LOG = ["log", "info", "warn", "error", "debug"];
  let frame = null, ready = null, booted = null, cur = null, seq = 0, watch = 0;
  const queue = [];
  const stopped = () => Object.assign(new Error(T("⏹ Đã dừng.")), { stopped: true });
  const send = m => frame?.contentWindow?.postMessage({ run: m }, "*");

  function boot() {
    return ready ??= new Promise((ok, no) => {
      frame = Object.assign(document.createElement("iframe"), { title: "my operations sandbox", hidden: true });
      if (location.protocol !== "file:") frame.setAttribute("sandbox", "allow-scripts");
      const t = setTimeout(() => { reset(); no(new Error(T("Không nạp được trang sandbox ({file}) — cần file này nằm cạnh one-editor.html.", { file: PAGE }))); }, 15000);
      booted = () => { clearTimeout(t); ok(); };
      frame.src = PAGE;
      document.body.append(frame);
    });
  }
  function reset() { frame?.remove(); frame = ready = booted = null; }

  // The sandbox page keeps the 10 s itself; this only covers a page that no longer answers at all.
  function alive() { clearTimeout(watch); watch = setTimeout(() => { reset(); end(null, slow()); }, LIMIT + 5000); }
  const slow = () => new Error(T("quá {s} giây không có kết quả hay dòng console nào nên đã dừng (vòng lặp vô hạn, hoặc await không bao giờ xong?)", { s: LIMIT / 1000 }));

  function end(result, err) {
    const job = cur;
    if (!job) return;
    clearTimeout(watch);
    cur = null;
    if (err) job.no(Object.assign(err, { logs: job.logs })); else job.ok(result);
    next();
  }
  async function next() {
    if (cur || !queue.length) return;
    const job = cur = queue.shift();
    try { await boot(); } catch (e) { if (cur === job) end(null, e); return; }
    if (cur !== job) return;
    job.seq = ++seq;
    alive();
    send({ seq: job.seq, mode: "call", timeout: LIMIT, ...job.input });
  }
  function abort(job) {
    if (job === cur) { send({ stop: true }); end(null, stopped()); return; }
    queue.splice(queue.indexOf(job), 1);
    job.no(stopped());
  }

  const WHY = {
    norun: () => T("không thấy hàm run(text, ctx)"),
    type: m => T("run phải trả về chuỗi hoặc {shape}, ở đây trả về {type}", { shape: "{ text, lang, notes }", type: m.text }),
    big: m => T("kết quả quá {mb} MB", { mb: 20 }),
  };
  addEventListener("message", e => {
    const m = e.data;
    if (!frame || e.source !== frame.contentWindow || !m || typeof m !== "object") return;
    if (m.ready === true) { booted?.(); return; }
    if (!cur || m.run !== cur.seq) return;
    const text = typeof m.text === "string" ? m.text : "", line = Number.isInteger(m.line) ? m.line : 0;
    if (m.type === "result") end({ text, lang: typeof m.lang === "string" ? m.lang : "", notes: Array.isArray(m.notes) ? m.notes.filter(x => typeof x === "string") : [], logs: cur.logs });
    else if (m.type === "fail") end(null, Object.assign(new Error(Object.hasOwn(WHY, m.kind) ? WHY[m.kind](m) : text.replace(/^Uncaught /, "")), { codeLine: line }));
    else if (m.type === "timeout") end(null, slow());
    else if (m.type === "limit") end(null, new Error(T("quá 1000 dòng console nên đã dừng")));
    else if (LOG.includes(m.type)) { alive(); cur.logs.push({ type: m.type, text, line }); }
  });

  // input: { code, text, name, lang, args } → { text, lang, notes, logs }; a failure carries .codeLine (line in the user's code) and .logs.
  function call(input, key = "") {
    if (input.text.length > MAX_IN) return Promise.reject(new Error(T("đầu vào quá {mb} MB", { mb: MAX_IN / 1048576 })));
    if (key) [cur, ...queue].filter(j => j?.key === key).forEach(abort);
    return new Promise((ok, no) => { queue.push({ input, key, ok, no, logs: [] }); next(); });
  }
  const stop = () => { queue.slice().forEach(abort); if (cur) abort(cur); };
  return { call, stop, get busy() { return !!cur; } };
})();

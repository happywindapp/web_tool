// "ai-summarize" / "ai-explain" / "ai-proofread" ops on Chrome's built-in model (Summarizer, LanguageModel, Proofreader / Rewriter): the first use may download the model (progress in the status bar, click = cancel); nothing leaves the machine.
const LocalAiOps = (() => {
  const MAX = 20000;
  let busy = null;
  const api = name => (typeof globalThis[name]?.create === "function" ? globalThis[name] : null);
  const stopped = () => Object.assign(new Error(T("Đã huỷ.")), { stopped: true });
  const cancel = () => busy?.abort();

  // create() options shared by every API: download progress + cancel.
  function common(ac) {
    return {
      signal: ac.signal,
      monitor(m) { m.addEventListener("downloadprogress", e => StatusBar.msg(T("Đang tải model AI trên máy {p}% (chỉ lần đầu) — bấm để huỷ.", { p: Math.round((e.loaded || 0) * 100) }), "", cancel, T("Bấm để huỷ"))); },
    };
  }
  async function make(name, opts, ac) {
    // unavailable ⇒ exec tries the next API; the reason of a failed availability() is kept.
    const A = api(name), avail = await A.availability(opts).catch(e => {
      throw Object.assign(new Error(T("{api} không trả lời được ({msg}).", { api: name, msg: e?.message || String(e) })), { warn: true, unavailable: true });
    });
    if (avail === "unavailable") throw Object.assign(new Error(T("Máy / trình duyệt này không chạy được {api} (thiếu phần cứng hoặc chưa bật).", { api: name })), { warn: true, unavailable: true });
    if (avail !== "available") StatusBar.msg(T("Đang chuẩn bị model AI trên máy — bấm để huỷ."), "", cancel, T("Bấm để huỷ"));
    return A.create({ ...opts, ...common(ac) });
  }

  // Cut to the model's inputQuota (when the API has measureInputUsage) instead of failing with QuotaExceededError.
  async function fit(s, text, ac) {
    const quota = s?.inputQuota;
    if (!Number.isFinite(quota) || typeof s.measureInputUsage !== "function") return text;
    for (let i = 0; i < 4 && text; i++) {
      const used = await s.measureInputUsage(text, { signal: ac.signal });
      if (!(used > quota * 0.9)) return text;
      text = text.slice(0, Math.floor(text.length * quota * 0.85 / used));
    }
    return text;
  }

  const SYS = {
    summarize: "Summarize the user's text as short Markdown bullet points. Keep names, numbers and identifiers exact.",
    explain: "You explain code, regular expressions and log excerpts to a developer. Answer in Markdown: what it does, step by step, then pitfalls. Be concise.",
    proofread: "Fix grammar, spelling and punctuation of the user's English text. Keep its meaning, tone and formatting. Reply with the corrected text only.",
  };
  const LM_OPTS = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };
  async function prompt(kind, text, ac, hint = "") {
    const s = await make("LanguageModel", LM_OPTS, ac);
    try { const t = await fit(s, text, ac); return { out: await s.prompt([{ role: "system", content: SYS[kind] }, { role: "user", content: (hint ? hint + "\n\n" : "") + t }], { signal: ac.signal }), sent: t.length }; }
    finally { s.destroy?.(); }
  }

  // Each API in turn (Summarizer → LanguageModel, Proofreader → Rewriter → LanguageModel): one that is present but unavailable passes to the next.
  async function exec(kind, text, ac, lang) {
    const hint = kind === "explain" ? "Explain this " + (lang === "Log" ? "log excerpt" : /regex/i.test(lang) ? "regular expression" : lang && lang !== "Plain Text" ? lang + " code" : "text") + ":" : "";
    const STEPS = {
      Summarizer: async () => {
        const s = await make("Summarizer", { type: "key-points", format: "markdown", length: "medium", expectedInputLanguages: ["en"], outputLanguage: "en" }, ac);
        try { const t = await fit(s, text, ac); return { out: await s.summarize(t, { signal: ac.signal }), by: "Summarizer", sent: t.length }; } finally { s.destroy?.(); }
      },
      Proofreader: async () => {
        const p = await make("Proofreader", { expectedInputLanguages: ["en"] }, ac);
        try { const t = await fit(p, text, ac), r = await p.proofread(t, { signal: ac.signal }); return { out: r?.correctedInput ?? String(r ?? ""), by: "Proofreader", n: r?.corrections?.length, sent: t.length }; } finally { p.destroy?.(); }
      },
      Rewriter: async () => {
        const r = await make("Rewriter", { tone: "as-is", format: "as-is", length: "as-is", sharedContext: SYS.proofread }, ac);
        try { const t = await fit(r, text, ac); return { out: await r.rewrite(t, { signal: ac.signal, context: SYS.proofread }), by: "Rewriter", sent: t.length }; } finally { r.destroy?.(); }
      },
      LanguageModel: async () => ({ ...await prompt(kind, text, ac, hint), by: "LanguageModel" }),
    };
    const order = { summarize: ["Summarizer", "LanguageModel"], proofread: ["Proofreader", "Rewriter", "LanguageModel"], explain: ["LanguageModel"] }[kind];
    let last = null;
    for (const name of order) {
      if (!api(name)) continue;
      try { return await STEPS[name](); } catch (e) { if (!e.unavailable) throw e; last = e; }
    }
    throw last || Object.assign(new Error(T("Trình duyệt này không có API AI trên máy cho việc này.")), { warn: true });
  }

  async function run(kind, t, c) {
    const text = t.trim();
    if (!text) throw Object.assign(new Error(T("Tab trống — không có gì để gửi cho AI.")), { warn: true });
    busy?.abort();
    const ac = busy = new AbortController(), src = Docs.get(c.id), lang = src ? Docs.effectiveLang(src) : "";
    try {
      const r = await exec(kind, text.slice(0, MAX), ac, lang), sent = r.sent ?? Math.min(text.length, MAX);
      StatusBar.msg(T("✔ AI trên máy ({api}) đã xong — dữ liệu không rời máy.", { api: r.by }), "good");
      const notes = [T("Kết quả do model nhỏ trên máy tạo ({api}) — hãy kiểm lại.", { api: r.by }), sent < text.length ? T("Chỉ gửi {n} / {total} ký tự đầu (giới hạn của model).", { n: I18n.num(sent), total: I18n.num(text.length) }) : "", r.n != null ? T("{n} chỗ sửa.", { n: r.n }) : ""].filter(Boolean);
      return { text: String(r.out ?? "").replace(/\n?$/, "\n"), notes, ...(sent < text.length ? { tone: "warn" } : {}) };
    } catch (e) {
      if (ac.signal.aborted || e?.name === "AbortError") throw stopped();
      throw e;
    } finally { if (busy === ac) busy = null; }
  }

  return { run, cancel };
})();

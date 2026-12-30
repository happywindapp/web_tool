const D2Engine = (() => {
  const keywords = new Set("direction shape label style near icon vars classes class layers scenarios steps constraint tooltip link width height grid-rows grid-columns grid-gap sql_table sequence_diagram".split(" "));
  const DARK = { 200: "#1e1e2e" }, TIMEOUT_MS = 15000;
  let d2 = null, queue = Promise.resolve();

  async function ready() {
    await VendorScripts.load("d2");
    d2 ??= new D2();
    await d2.ready;
  }

  function resetWorker() {
    try { d2?.worker?.terminate?.(); } catch { /* ignore */ }
    d2 = null;
  }

  // Compile errors arrive as a JSON array whose entries read "index:<line>:<col>: message".
  function errorOf(message) {
    let items;
    try { items = JSON.parse(message); } catch { return new DiagramError(message); }
    if (!Array.isArray(items)) return new DiagramError(message);
    const text = items.map(i => String(i.errmsg ?? "").replace(/^index:/, "")).join("\n");
    return new DiagramError(text || message, { line: +(/^(\d+):/.exec(text) || [])[1] || 0, syntax: true });
  }

  function withTimeout(promise, ms) {
    let tid;
    return Promise.race([
      promise.finally(() => clearTimeout(tid)),
      new Promise((_, reject) => {
        tid = setTimeout(() => {
          resetWorker();
          reject(new DiagramError(T("D2 xử lý quá {s} giây — đã khởi động lại worker, hãy thử lại hoặc rút gọn sơ đồ.", { s: Math.round(ms / 1000) })));
        }, ms);
      }),
    ]);
  }

  const boardNames = d => ["layers", "scenarios", "steps"].flatMap(k => (d?.[k] || []).flatMap(b => [b.name, ...boardNames(b)]));

  function boardList(d, prefix = "") {
    const out = [];
    for (const k of ["layers", "scenarios", "steps"]) {
      for (const b of d?.[k] || []) {
        const p = prefix ? `${prefix}.${k}.${b.name}` : `${k}.${b.name}`;
        out.push({ path: p, kind: k, name: b.name });
        out.push(...boardList(b, p));
      }
    }
    return out;
  }

  function stepNavOf(boards, active) {
    const parent = active.includes(".steps.")
      ? active.slice(0, active.lastIndexOf(".steps."))
      : active.startsWith("steps.") ? "" : active;
    const prefix = parent ? `${parent}.steps.` : "steps.";
    const steps = boards.filter(b => b.path.startsWith(prefix) && !b.path.slice(prefix.length).includes("."));
    if (!steps.length) return null;
    const seq = [parent, ...steps.map(s => s.path)];
    const idx = seq.indexOf(active);
    return { seq, idx: idx >= 0 ? idx : 0 };
  }

  const escAttr = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Rewrite internal D2 board links (root / root.layers.x / layers.x) to data-d2-board; external URLs stay untouched so SvgSanitizer strips them.
  function rewriteBoardLinks(svg, boards) {
    if (!boards.length) return svg;
    const valid = new Set(["", ...boards.map(b => b.path)]);
    return svg.replace(/<a\b([^>]*)>/gi, (whole, attrs) => {
      const m = /\bhref="([^"]*)"/i.exec(attrs);
      if (!m) return whole;
      const raw = m[1].trim();
      const target = raw === "root" ? "" : raw.startsWith("root.") ? raw.slice(5) : raw;
      if (!valid.has(target)) return whole;
      const cleaned = attrs.replace(/\s+(?:xlink:)?href="[^"]*"/gi, "");
      return `<a${cleaned} data-d2-board="${escAttr(target)}" class="d2-board-link">`;
    });
  }

  const enqueue = fn => {
    const job = queue.then(async () => {
      if (!d2) { d2 = new D2(); await d2.ready; }
      return fn();
    });
    queue = job.catch(() => {});
    return job;
  };

  const makeOpts = cfg => {
    const themeID = Number(cfg.themeID) || 0;
    return { themeID, opts: { layout: cfg.layout === "elk" ? "elk" : "dagre", sketch: cfg.sketch === true, themeID, noXMLTag: true } };
  };

  // The worker keeps a single pending promise, so overlapping calls must wait their turn.
  function render(code, cfg = {}) {
    return enqueue(async () => {
      const { themeID, opts } = makeOpts(cfg);
      try {
        const res = await withTimeout(d2.compile(code, opts), TIMEOUT_MS);
        const boards = boardList(res.diagram);
        const warnings = [];
        let active = typeof cfg.board === "string" ? cfg.board : "";
        if (active && !boards.some(b => b.path === active)) {
          warnings.push(T("Không tìm thấy board “{name}” — đang hiện board gốc.", { name: active }));
          active = "";
        }
        const renderOpts = active ? { ...res.renderOptions, target: active } : res.renderOptions;
        const rawSvg = await withTimeout(d2.render(res.diagram, renderOpts), TIMEOUT_MS);
        const svg = rewriteBoardLinks(rawSvg, boards);
        const pick = boards.length ? {
          key: "board", value: active, title: T("Chọn board D2 cần vẽ"),
          options: [["", T("Gốc")], ...boards.map(b => [b.path, b.path])],
        } : null;
        return {
          svg, type: active ? `${opts.layout} · ${active}` : opts.layout, bg: DARK[themeID] || "#ffffff",
          warnings, pick, stepNav: boards.length ? stepNavOf(boards, active) : null,
          boardCount: boards.length, viewCount: boards.length ? boards.length + 1 : 1,
        };
      } catch (e) {
        if (e instanceof DiagramError) throw e;
        throw errorOf(String(e?.message || e));
      }
    });
  }

  function renderAllViews(code, cfg = {}) {
    return enqueue(async () => {
      const { themeID, opts } = makeOpts(cfg);
      try {
        const res = await withTimeout(d2.compile(code, opts), TIMEOUT_MS);
        const boards = boardList(res.diagram), bg = DARK[themeID] || "#ffffff";
        const targets = [{ id: "root", label: T("Gốc"), target: "" }, ...boards.map(b => ({ id: b.path, label: b.path, target: b.path }))];
        const items = [];
        for (const t of targets) {
          const ro = t.target ? { ...res.renderOptions, target: t.target } : res.renderOptions;
          const svg = rewriteBoardLinks(await withTimeout(d2.render(res.diagram, ro), TIMEOUT_MS), boards);
          items.push({ id: t.id, label: t.label, svg, bg });
        }
        return items;
      } catch (e) {
        if (e instanceof DiagramError) throw e;
        throw errorOf(String(e?.message || e));
      }
    });
  }

  function renderAnimated(code, cfg = {}, animateInterval = 1500) {
    return enqueue(async () => {
      const { themeID, opts } = makeOpts(cfg);
      try {
        const res = await withTimeout(d2.compile(code, opts), TIMEOUT_MS);
        const svg = await withTimeout(d2.render(res.diagram, { ...res.renderOptions, target: "*", animateInterval }), TIMEOUT_MS);
        return { svg, bg: DARK[themeID] || "#ffffff" };
      } catch (e) {
        if (e instanceof DiagramError) throw e;
        throw errorOf(String(e?.message || e));
      }
    });
  }

  return {
    id: "d2", label: "D2", lib: "D2", ext: ".d2", accept: ".d2,.md,.txt", fence: "d2",
    defaultConfig: "{}", comment: "#.*$", keywords, errorOf, boardNames, boardList, stepNavOf, rewriteBoardLinks, resetWorker,
    placeholder: "Gõ mã D2, ví dụ: web -> api: HTTPS",
    get samples() { return D2_SAMPLES; },
    firstSample: "architecture",
    controls: [
      { key: "layout", title: "Thuật toán bố cục", dflt: "dagre", options: [["dagre", "Bố cục: dagre"], ["elk", "Bố cục: ELK"]] },
      { key: "themeID", title: "Theme", dflt: "0", options: [["0", "Theme: Neutral"], ["1", "Theme: Neutral grey"], ["3", "Theme: Terrastruct"], ["4", "Theme: Cool classics"], ["8", "Theme: Colorblind clear"], ["100", "Theme: Vanilla nitro"], ["103", "Theme: Earth tones"], ["200", "Theme: Dark mauve"], ["300", "Theme: Terminal"]] },
      { key: "sketch", title: "Kiểu nét", dflt: false, options: [[false, "Nét chuẩn"], [true, "Vẽ tay"]] },
    ],
    ready, render, renderAllViews, renderAnimated,
  };
})();
if (typeof module !== "undefined") module.exports = { D2Engine };

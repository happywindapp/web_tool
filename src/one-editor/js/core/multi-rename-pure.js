// Pure multi-rename planner (Total Commander Ctrl+M style): mask [N]/[E]/[C]/[D]/[P], find/replace (text or regex), case/slug, clash detection, and safe two-phase rename plan.
const MultiRenamePure = (() => {
  const INVALID = /[\\/:*?"<>|\x00-\x1f]/;

  function splitExt(name, isDir) {
    if (isDir) return [name, ""];
    const i = name.lastIndexOf(".");
    return i > 0 ? [name.slice(0, i), name.slice(i + 1)] : [name, ""];
  }

  function formatDate(ms) {
    if (!ms) return "";
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return "";
    const p = n => String(n).padStart(2, "0");
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
  }

  function slug(s) {
    return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function applyCase(s, mode) {
    if (!mode || mode === "none") return s;
    if (mode === "lower") return s.toLowerCase();
    if (mode === "upper") return s.toUpperCase();
    if (mode === "title") return s.toLowerCase().replace(/(^|[\s_\-.])(\S)/g, (_, a, b) => a + b.toUpperCase());
    if (mode === "snake") return s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[\s\-]+/g, "_").toLowerCase();
    if (mode === "kebab") return s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/[\s_]+/g, "-").toLowerCase();
    if (mode === "slug") return slug(s);
    return s;
  }

  function makeRegex(opts) {
    if (!opts.find) return null;
    if (!opts.regex) return { text: opts.find, ci: !opts.matchCase };
    return new RegExp(opts.find, (opts.matchCase ? "" : "i") + "g");
  }

  function replaceAll(str, rx, rep) {
    if (!rx) return str;
    if (rx instanceof RegExp) return str.replace(rx, rep);
    if (!rx.ci) return str.split(rx.text).join(rep);
    const esc = rx.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return str.replace(new RegExp(esc, "gi"), () => rep);
  }

  function applyMask(mask, ctx) {
    return mask.replace(/\[([NECDP])(?::(\d+))?\]/gi, (m, code, width) => {
      const k = code.toUpperCase();
      if (k === "N") return ctx.base;
      if (k === "E") return ctx.ext;
      if (k === "D") return ctx.date;
      if (k === "P") return ctx.parent;
      if (k === "C") {
        const w = Math.min(Math.max(Number(width) || ctx.digits || 3, 1), 10);
        return String(ctx.counter).padStart(w, "0");
      }
      return m;
    });
  }

  // items: [{ name, dir, modified, parentName }]; existing: Set<string> of all sibling names in folder.
  function plan(items, opts = {}, existing = new Set()) {
    const start = Number.isFinite(+opts.start) ? Math.trunc(+opts.start) : 1;
    const step = Number.isFinite(+opts.step) && +opts.step !== 0 ? Math.trunc(+opts.step) : 1;
    const digits = Math.min(Math.max(Math.trunc(+opts.digits) || 3, 1), 10);
    const mask = (opts.mask || "[N]").trim() || "[N]";
    const extMask = opts.extMask !== undefined ? String(opts.extMask) : "[E]";
    const prefix = String(opts.prefix || "");
    const suffix = String(opts.suffix || "");
    let rx = null, rxError = "";
    try { rx = makeRegex(opts); } catch (e) { rxError = e.message; }

    const rows = items.map((it, idx) => {
      const [base, ext] = splitExt(it.name, it.dir);
      const ctx = { base, ext, counter: start + idx * step, digits, date: formatDate(it.modified), parent: it.parentName || "" };
      let nextBase = prefix + applyMask(mask, ctx) + suffix;
      let nextExt = it.dir ? "" : applyMask(extMask, ctx);
      if (rx) {
        if (opts.includeExt && nextExt) {
          const full = replaceAll(nextBase + "." + nextExt, rx, opts.replace || "");
          [nextBase, nextExt] = splitExt(full, false);
        } else {
          nextBase = replaceAll(nextBase, rx, opts.replace || "");
        }
      }
      nextBase = applyCase(nextBase, opts.nameCase);
      nextExt = applyCase(nextExt, opts.extCase);
      const to = it.dir || !nextExt ? nextBase : nextBase + "." + nextExt;
      const changed = to !== it.name;
      let error = rxError ? "regex" : "";
      if (!error && (!to || to === "." || to === ".." || to.endsWith(" ") || to.endsWith("."))) error = "empty";
      else if (!error && INVALID.test(to)) error = "invalid";
      return { from: it.name, to, changed, error, dir: !!it.dir, index: idx };
    });

    const sourceLower = new Set(items.map(i => i.name.toLowerCase()));
    const targetCount = new Map();
    for (const r of rows) {
      const k = r.to.toLowerCase();
      targetCount.set(k, (targetCount.get(k) || 0) + 1);
    }
    const existLower = new Set([...existing].map(n => n.toLowerCase()));
    for (const r of rows) {
      if (r.error) continue;
      const k = r.to.toLowerCase();
      if (targetCount.get(k) > 1) r.error = "duplicate";
      else if (r.changed && existLower.has(k) && !sourceLower.has(k)) r.error = "exists";
    }
    const hasError = rows.some(r => !!r.error);
    const changes = rows.filter(r => r.changed);
    return { rows, hasError, rxError, changedCount: changes.length, steps: hasError ? [] : buildSteps(changes) };
  }

  // Two-phase steps so swapping/shifting names (a→b, b→c or a→b, b→a) never collides.
  function buildSteps(changes) {
    const active = new Set(changes.map(c => c.from.toLowerCase()));
    const direct = [], staged = [];
    changes.forEach((c, k) => {
      if (active.has(c.to.toLowerCase()) && c.to.toLowerCase() !== c.from.toLowerCase()) {
        const tmp = ".__oe_rn_" + Date.now().toString(36) + "_" + k + "_" + Math.random().toString(36).slice(2, 6);
        staged.push({ ...c, tmp });
      } else direct.push(c);
    });
    const steps = [];
    for (const s of staged) steps.push({ index: s.index, from: s.from, to: s.tmp, phase: "temp" });
    for (const d of direct) steps.push({ index: d.index, from: d.from, to: d.to, phase: "final" });
    for (const s of staged) steps.push({ index: s.index, from: s.tmp, to: s.to, phase: "final" });
    return steps;
  }

  return { plan, splitExt, applyCase, slug, formatDate };
})();

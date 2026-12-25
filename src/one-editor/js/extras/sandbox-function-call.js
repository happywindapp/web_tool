// Runs inside tools/one-editor-preview-sandbox.html: calls run(text, ctx) of the user's code in a Worker of an opaque-origin iframe and hands back one result. No heartbeat: 10 s without a result or a console line counts as hung, also for an await that never ends.
const SandboxCall = (() => {
  // Text of this function goes in front of the user's code; skip = its line count, total = lines of the user's code.
  function workerSide(tok, max, skip, total) {
    const send = self.postMessage.bind(self);
    let input = null, fn;
    const at = n => n > skip && n <= skip + total ? n - skip : 0;
    const lineOf = e => { for (const l of String(e && e.stack).split("\n")) { const m = /:(\d+):\d+\)?$/.exec(l); if (m && l.includes("blob:") && at(+m[1])) return at(+m[1]); } return 0; };
    const show = (v, d) => {
      if (typeof v === "string") return d ? JSON.stringify(v) : v;
      if (v instanceof Error) return v.name + ": " + v.message;
      if (typeof v === "function") return "function " + v.name;
      if (!v || typeof v !== "object") return String(v);
      if (d > 2) return "…";
      if (Array.isArray(v)) return "[" + v.slice(0, 50).map(x => show(x, d + 1)).join(", ") + (v.length > 50 ? ", …" : "") + "]";
      return "{" + Object.keys(v).slice(0, 50).map(k => k + ": " + show(v[k], d + 1)).join(", ") + "}";
    };
    const text = v => { try { return show(v, 0); } catch (e) { return "?"; } };
    const fail = (kind, msg, line) => send({ __rc: tok, type: "fail", kind, text: String(msg).slice(0, 2000), line: line || 0 });
    for (const k of ["log", "info", "warn", "error", "debug"]) console[k] = (...a) => send({ __rc: tok, type: k, text: a.map(text).join(" "), line: lineOf(new Error()) });
    console.table = console.dir = console.log;
    self.addEventListener("error", e => { e.preventDefault(); fail("error", e.message, at(e.lineno)); });
    self.addEventListener("unhandledrejection", e => { e.preventDefault(); fail("error", text(e.reason), lineOf(e.reason)); });

    // Rows of cells; { header: true } gives objects, { delimiter } instead of the guess from the first line.
    function parse(src, o) {
      const s = String(src).replace(/^\ufeff/, ""), first = s.slice(0, 10000).split("\n")[0], d = o && o.delimiter || [",", ";", "\t", "|"].reduce((a, b) => first.split(b).length > first.split(a).length ? b : a);
      const rows = []; let row = [], i = 0;
      while (i < s.length) {
        let cell = "";
        if (s[i] === '"') { for (i++; i < s.length; i++) { if (s[i] !== '"') { const e = s.indexOf('"', i), n = e < 0 ? s.length : e; cell += s.slice(i, n); i = n - 1; } else if (s[i + 1] === '"') { cell += '"'; i++; } else { i++; break; } } }
        const from = i;
        while (i < s.length && s[i] !== d && s[i] !== "\n" && s[i] !== "\r") i++;
        row.push(cell + s.slice(from, i));
        if (s[i] === d) { i++; if (i >= s.length) row.push(""); else continue; }
        if (s[i] === "\r") i++;
        if (s[i] === "\n") i++;
        rows.push(row); row = [];
      }
      if (row.length) rows.push(row);
      if (!o || !o.header) return rows;
      const keys = rows.shift() || [];
      return rows.map(r => Object.fromEntries(keys.map((k, n) => [k, r[n] === undefined ? "" : r[n]])));
    }
    function stringify(rows, o) {
      const d = o && o.delimiter || ",", list = Array.from(rows || []);
      const cell = v => { const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); return s.includes(d) || /["\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      const out = r => r.map(cell).join(d) + "\n";
      if (!list.length || Array.isArray(list[0])) return list.map(out).join("");
      const keys = [...new Set(list.flatMap(Object.keys))];
      return out(keys) + list.map(r => out(keys.map(k => r[k]))).join("");
    }

    function done(r) {
      const v = typeof r === "string" ? { text: r } : r;
      if (!v || typeof v !== "object" || typeof v.text !== "string") { fail("type", r === null ? "null" : Array.isArray(r) ? "Array" : typeof r === "object" ? "object" : typeof r); return; }
      if (v.text.length > max) { fail("big", v.text.length); return; }
      send({ __rc: tok, type: "result", text: v.text, lang: typeof v.lang === "string" ? v.lang.slice(0, 40) : "", notes: [].concat(v.notes || []).filter(x => typeof x === "string").slice(0, 20).map(x => x.slice(0, 500)) });
    }
    async function go() {
      const src = input.text, ctx = { name: input.name, lang: input.lang, args: input.args, csv: { parse, stringify } };
      let lines;
      Object.defineProperty(ctx, "lines", { enumerable: true, get: () => lines || (lines = src.split(/\r\n|\r|\n/)) });
      try { done(await fn(src, ctx)); } catch (e) { fail("error", text(e), lineOf(e)); }
    }
    self.addEventListener("message", e => { if (!input) { input = e.data; go(); } });
    self.__oeRun = f => { fn = f; if (!f) fail("norun", ""); };
  }

  // The page of the child iframe: no user text in it, the code comes by message.
  function host(tok, skip, total) {
    addEventListener("message", function (e) {
      if (e.source !== parent || !e.data || e.data.__in !== tok) return;
      var w = new Worker(URL.createObjectURL(new Blob([e.data.src], { type: "text/javascript" })));
      w.onmessage = function (m) { parent.postMessage(m.data, "*"); };
      w.onerror = function (x) { x.preventDefault(); parent.postMessage({ __rc: tok, type: "fail", kind: "error", text: String(x.message), line: Math.min(Math.max((x.lineno || 0) - skip, 0), total) }, "*"); };
      w.postMessage(e.data.input);
    });
    parent.postMessage({ __rc: tok, type: "boot" }, "*");
  }

  // → { html: page of the child, message: what to post to it once it says "boot" }.
  function make(r, tok) {
    const code = r.code.replace(/^#!/, "//"), total = code.split("\n").length, skip = String(workerSide).split("\n").length, TAG = "scr" + "ipt";
    const src = "(" + workerSide + ")(" + [tok, 20 * 1024 * 1024, skip, total] + ");\n" + code + "\n;self.__oeRun(typeof run === \"function\" ? run : null);\n";
    const s = v => typeof v === "string" ? v : "";
    return { html: "<" + TAG + ">(" + host + ")(" + [tok, skip, total] + ")</" + TAG + ">", message: { __in: tok, src, input: { text: s(r.text), name: s(r.name), lang: s(r.lang), args: s(r.args) } } };
  }
  return { make, workerSide };
})();

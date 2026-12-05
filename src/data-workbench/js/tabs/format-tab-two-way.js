// Format tab ⇄ helpers: result → source (JSON keeps the source's layout token by token), result → model for the tree, and in-place editing of tree leaves.
const FmtTwoWay = (() => {
  const escXml = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // <textarea> is RCDATA: entities decode, markup never parses or runs.
  const decode = s => { const t = document.createElement("textarea"); t.innerHTML = s; return t.value; };
  const unescape = (text, mode) => {
    if (mode !== "escape") return text;
    const v = JSON.parse(text);
    if (typeof v !== "string") throw new SyntaxError(T("Kết quả phải là 1 chuỗi JSON."));
    return v;
  };

  function serialize(model, k, mode, indent) {
    const out = k === "json" ? JsonTool.stringify(model, mode === "pretty" ? indent : "")
      : mode === "pretty" ? MarkupTool.serialize(model, indent, k === "html") : MarkupTool.minify(model, k === "html");
    return mode === "escape" ? JSON.stringify(out) : out;
  }

  // Result text → new source text. A valid JSON source keeps its own indentation (or one-line form) and trailing newline; anything else takes the result as is.
  function reverse(text, { mode, k, src }) {
    const t = unescape(text, mode);
    if (k !== "json") return t;
    JsonSpan.parse(t);
    if (JsonTool.check(src)) return t;
    const out = JsonSpan.reindent(t, /\n[ \t]*\S/.test(src.trim()) ? JsonSpan.indentUnit(src) : null);
    return /\n$/.test(src) ? out : out.slice(0, -1);
  }

  function reparse(text, { mode, k }) {
    const t = unescape(text, mode);
    return k === "json" ? JsonTool.parse(t).ast : MarkupTool.build(t, k === "html").root;
  }

  const initial = (n, k) => k === "json" ? (n.t === "str" ? n.v : n.t === "num" ? n.raw : String(n.v)) : decode(n.text.trim());

  // Mutates the leaf in place; a JSON typo in a number / literal throws (JsonSpan.valueText).
  function setLeaf(n, k, val) {
    if (k === "json") {
      const next = JsonTool.parse(JsonSpan.valueText(val, n.t === "str" ? "str" : n.t === "num" ? "num" : null)).ast;
      for (const key of Object.keys(n)) delete n[key];
      Object.assign(n, next);
      return;
    }
    const t = n.text.trim(), at = n.text.indexOf(t);
    n.text = n.text.slice(0, at) + escXml(val) + n.text.slice(at + t.length);
  }

  // Click a value in the tree ⇒ inline input; Enter / blur commits through commit(node, value), Esc cancels.
  function bindTree(treeEl, ctx) {
    treeEl.addEventListener("click", e => {
      const el = e.target.closest("[data-lf]");
      if (!el || el.querySelector("input")) return;
      const n = ctx.leaves()[+el.dataset.lf];
      if (!n) return;
      e.preventDefault();
      const old = el.textContent, input = Object.assign(document.createElement("input"), { type: "text", className: "tv-in", value: initial(n, ctx.kind()) });
      el.textContent = "";
      el.append(input);
      input.focus();
      input.select();
      let done = false;
      const finish = ok => {
        if (done) return;
        done = true;
        const val = input.value;
        el.textContent = old;
        if (ok && val !== initial(n, ctx.kind())) ctx.commit(n, val);
      };
      input.addEventListener("click", ev => ev.stopPropagation());
      input.addEventListener("keydown", ev => {
        if (ev.key === "Enter") { ev.preventDefault(); finish(true); }
        else if (ev.key === "Escape") { ev.preventDefault(); finish(false); }
      });
      input.addEventListener("blur", () => finish(true));
    });
  }

  return { serialize, reverse, reparse, setLeaf, bindTree };
})();

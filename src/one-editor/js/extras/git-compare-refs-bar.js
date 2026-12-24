// Two-ref picker of the Git history tab: branch / tag / SHA A → B with suggestions, ⇄ swap; run(a, b) shows the files that differ.
const GitCompareRefs = (() => {
  function bar(v, run) {
    const { mk, button } = PowerUi, root = mk("div", "fi-bar gh-refs"), names = mk("datalist", "", null, { id: "ghRefs" + v.doc.id });
    const input = () => { const i = mk("input", "gh-refin", null, { type: "text", spellcheck: false, autocomplete: "off" }); i.setAttribute("list", names.id); return i; };
    const a = input(), b = input(), lab = mk("span", "fi-count", "→");
    const go = button("", () => { if (!a.value.trim() || !b.value.trim()) { StatusBar.msg(T("Chọn cả 2 bản để so."), "warn"); return; } run(a.value.trim(), b.value.trim()); });
    const swap = button("⇄", () => { [a.value, b.value] = [b.value, a.value]; });
    for (const i of [a, b]) i.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go.click(); } });
    root.append(a, lab, b, swap, go, names);
    function labels() {
      a.placeholder = T("bản cũ: nhánh / tag / SHA"); b.placeholder = T("bản mới: nhánh / tag / SHA");
      a.setAttribute("aria-label", a.placeholder); b.setAttribute("aria-label", b.placeholder);
      swap.title = T("Đổi chỗ 2 bản"); go.textContent = T("▶ So sánh");
    }
    function fill(refs, branch) {
      names.replaceChildren(...["HEAD", ...refs.map(r => r.name)].map(n => new Option(n)));
      b.value ||= branch || "HEAD";
      a.value ||= (refs.find(r => r.kind === "branch" && r.name !== branch) || refs.find(r => r.kind === "remote") || refs.find(r => r.kind === "tag"))?.name || "";
    }
    return { root, labels, fill, focus: () => a.focus() };
  }

  return { bar };
})();

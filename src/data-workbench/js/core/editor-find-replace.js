// Floating Ctrl+F / Ctrl+H find-and-replace bar for any LineEditor textarea in Data Workbench.
const FindReplace = (() => {
  let bar = null, activeEd = null, matches = [], cur = -1;

  function ensure() {
    if (bar) return bar;
    bar = document.createElement("div");
    bar.className = "fr-bar";
    bar.hidden = true;
    bar.innerHTML = `<input type="text" data-fr="q" placeholder=""><input type="text" data-fr="r" placeholder="">`
      + `<label class="chk"><input type="checkbox" data-fr="re">Regex</label><label class="chk"><input type="checkbox" data-fr="cs">Aa</label>`
      + `<span class="muted" data-fr="cnt"></span>`
      + `<button data-fr="prev" title="">↑</button><button data-fr="next" title="">↓</button>`
      + `<button data-fr="one"></button><button data-fr="all"></button><button data-fr="close">✕</button>`;
    document.body.appendChild(bar);
    const q = bar.querySelector('[data-fr="q"]'), r = bar.querySelector('[data-fr="r"]');
    const re = bar.querySelector('[data-fr="re"]'), cs = bar.querySelector('[data-fr="cs"]');
    const run = () => { recompute(); if (matches.length) go(0); };
    q.oninput = run; re.onchange = run; cs.onchange = run;
    bar.querySelector('[data-fr="next"]').onclick = () => go(1);
    bar.querySelector('[data-fr="prev"]').onclick = () => go(-1);
    bar.querySelector('[data-fr="one"]').onclick = replaceOne;
    bar.querySelector('[data-fr="all"]').onclick = replaceAll;
    bar.querySelector('[data-fr="close"]').onclick = close;
    bar.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "Enter") { e.preventDefault(); go(e.shiftKey ? -1 : 1); }
    });
    labels();
    return bar;
  }

  function labels() {
    if (!bar) return;
    bar.querySelector('[data-fr="q"]').placeholder = T("Tìm trong ô đang chọn…");
    bar.querySelector('[data-fr="r"]').placeholder = T("Thay bằng…");
    bar.querySelector('[data-fr="prev"]').title = T("Kết quả trước (Shift+Enter)");
    bar.querySelector('[data-fr="next"]').title = T("Kết quả tiếp (Enter)");
    bar.querySelector('[data-fr="one"]').textContent = T("Thay");
    bar.querySelector('[data-fr="all"]').textContent = T("Thay hết");
  }

  function buildRe() {
    const pat = bar.querySelector('[data-fr="q"]').value;
    if (!pat) return null;
    const flags = bar.querySelector('[data-fr="cs"]').checked ? "g" : "gi";
    const src = bar.querySelector('[data-fr="re"]').checked ? pat : pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(src, flags);
  }

  function recompute() {
    matches = []; cur = -1;
    const cnt = bar.querySelector('[data-fr="cnt"]');
    if (!activeEd) return;
    let rx;
    try { rx = buildRe(); } catch { cnt.textContent = T("Regex lỗi"); return; }
    if (!rx) { cnt.textContent = ""; return; }
    const text = activeEd.value;
    let m;
    while ((m = rx.exec(text)) && matches.length < 10000) {
      if (!m[0].length) { rx.lastIndex++; continue; }
      matches.push([m.index, m.index + m[0].length]);
    }
    cnt.textContent = matches.length ? T("{n} khớp", { n: matches.length }) : T("0 khớp");
  }

  function selectMatch(idx) {
    if (!activeEd || !matches.length) return;
    cur = ((idx % matches.length) + matches.length) % matches.length;
    const [a, b] = matches[cur];
    const ta = activeEd.el;
    ta.setSelectionRange(a, b);
    const line = ta.value.slice(0, a).split("\n").length;
    ta.scrollTop = Math.max(0, (line - 5) * parseFloat(getComputedStyle(ta).lineHeight));
    bar.querySelector('[data-fr="cnt"]').textContent = `${cur + 1}/${matches.length}`;
  }

  function go(step) {
    if (!matches.length) recompute();
    if (!matches.length) return;
    selectMatch(cur < 0 ? 0 : cur + step);
  }

  function replaceOne() {
    if (!activeEd || !matches.length || cur < 0) return;
    const [a, b] = matches[cur], rep = bar.querySelector('[data-fr="r"]').value;
    const v = activeEd.value;
    activeEd.set(v.slice(0, a) + rep + v.slice(b));
    activeEd.el.dispatchEvent(new Event("input", { bubbles: true }));
    recompute();
    if (matches.length) selectMatch(Math.min(cur, matches.length - 1));
  }

  function replaceAll() {
    if (!activeEd) return;
    let rx;
    try { rx = buildRe(); } catch { return; }
    if (!rx) return;
    const rep = bar.querySelector('[data-fr="r"]').value;
    activeEd.set(activeEd.value.replace(rx, rep));
    activeEd.el.dispatchEvent(new Event("input", { bubbles: true }));
    recompute();
  }

  function open(ed, showReplace = false) {
    activeEd = ed;
    ensure();
    labels();
    bar.hidden = false;
    const sel = ed.el.value.slice(ed.el.selectionStart, ed.el.selectionEnd);
    const q = bar.querySelector('[data-fr="q"]'), r = bar.querySelector('[data-fr="r"]');
    if (sel && !sel.includes("\n") && sel.length <= 120) q.value = sel;
    r.hidden = !showReplace;
    bar.querySelector('[data-fr="one"]').hidden = !showReplace;
    bar.querySelector('[data-fr="all"]').hidden = !showReplace;
    recompute();
    (showReplace && q.value ? r : q).focus();
    (showReplace && q.value ? r : q).select();
  }

  function close() { if (bar) bar.hidden = true; if (activeEd) activeEd.el.focus(); }

  function bind(ed) {
    ed.el.addEventListener("keydown", e => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "f" || e.key === "F")) { e.preventDefault(); open(ed, false); }
      else if ((e.ctrlKey || e.metaKey) && (e.key === "h" || e.key === "H")) { e.preventDefault(); open(ed, true); }
    });
  }

  return { bind, open, close, labels };
})();

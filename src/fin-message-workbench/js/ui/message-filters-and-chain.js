// Message filters: "Lọc loại ▾" popover (types present, OR), "Chỉ điện lỗi", chain filter from 🔗; chips through the core ColFilter.chips; share-link form.
const FinFilter = (() => {
  // chain: index into ctx.chains.chains, re-found after every parse by chainKey (raw of its first message) so edits / tab switches never point at another chain.
  let types = new Set(), onlyBad = false, chain = null, chainKey = null, linkChain = null, onChange = () => {}, ctx = { rows: [], chains: null, msgs: [] };
  let pop = null;
  const esc = s => Dom.esc(s);

  const keyOf = k => { const g = ctx.chains && ctx.chains.chains[k]; return g ? ctx.msgs[g[0]].raw : null; };
  // ctx: { rows (FinRows.row), chains (FinChain.link), msgs } after every parse; types and a chain no longer in the data are dropped (their chips go too).
  function bind(c) {
    ctx = c;
    const present = new Set(ctx.rows.map(r => r.typeKey));
    types = new Set([...types].filter(k => present.has(k)));
    if (linkChain !== null) { chainKey = keyOf(linkChain); linkChain = null; }
    chain = chainKey === null || !ctx.chains ? -1 : ctx.chains.chains.findIndex(g => ctx.msgs[g[0]].raw === chainKey);
    if (chain < 0) { chain = null; chainKey = null; }
    chips();
  }

  const members = () => chain === null ? null : new Set(ctx.chains.chains[chain]);
  // Indexes of the rows left after every active filter.
  function visible() {
    const set = members();
    return ctx.rows.flatMap((r, i) => (types.size && !types.has(r.typeKey)) || (onlyBad && !r.e) || (set && !set.has(i)) ? [] : [i]);
  }

  const labelOfType = k => { const r = ctx.rows.find(x => x.typeKey === k); return r ? r.type : k; };
  function chips() {
    const list = [...types].map(k => ({ col: "type", op: "eq", v: labelOfType(k), k }));
    if (chain !== null && ctx.chains) list.push({ col: "chain", op: "eq", v: T("{n} điện", { n: ctx.chains.chains[chain].length }) });
    ColFilter.chips($("filterChips"), list, col => col === "type" ? T("Loại") : "🔗 " + T("Chuỗi"), k => {
      const f = list[k];
      if (f.col === "type") types.delete(f.k); else chain = chainKey = null;
      changed();
    });
    $("typeBtn").classList.toggle("on", types.size > 0);
  }
  const changed = () => { chips(); onChange(); };

  const closePop = () => { if (pop) pop.hidden = true; };
  // Popover of the types in the current data with their counts; ticks apply right away.
  function openTypes() {
    if (!pop) {
      pop = Object.assign(document.body.appendChild(document.createElement("div")), { className: "pop type-pop", hidden: true });
      document.addEventListener("mousedown", e => { if (!pop.hidden && !pop.contains(e.target) && e.target !== $("typeBtn")) closePop(); });
      document.addEventListener("keydown", e => { if (e.key === "Escape") closePop(); });
      pop.addEventListener("change", e => {
        const k = e.target.dataset.k;
        if (k === undefined) return;
        if (e.target.checked) types.add(k); else types.delete(k);
        changed();
      });
      pop.addEventListener("click", e => { if (e.target.dataset.a === "none") { types.clear(); pop.querySelectorAll("input").forEach(i => { i.checked = false; }); changed(); } if (e.target.dataset.a === "x") closePop(); });
    }
    if (!pop.hidden) return closePop();
    const counts = new Map();
    ctx.rows.forEach(r => { const c = counts.get(r.typeKey) || { label: r.type, n: 0, sampled: r.sampled }; c.n++; counts.set(r.typeKey, c); });
    const list = [...counts].sort((a, b) => a[1].label.localeCompare(b[1].label));
    pop.innerHTML = `<b>${esc(T("Lọc loại điện"))}</b>` + (list.length ? list.map(([k, c]) =>
      `<label class="chk"><input type="checkbox" data-k="${esc(k)}" ${types.has(k) ? "checked" : ""}>${esc(c.label)}${c.sampled ? "" : " ⚑"} <span class="muted">(${I18n.num(c.n)})</span></label>`).join("")
      : `<div class="muted">${esc(T("Chưa có điện nào."))}</div>`) +
      `<div class="row"><button data-a="none">${esc(T("Bỏ chọn hết"))}</button><button data-a="x">${esc(T("Đóng"))}</button></div>`;
    pop.hidden = false;
    const r = $("typeBtn").getBoundingClientRect();
    pop.style.left = Math.max(4, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + "px";
    pop.style.top = Math.max(4, Math.min(r.bottom + 4, innerHeight - pop.offsetHeight - 8)) + "px";
  }

  // 🔗 on a row / in the details: keep only the chain of message i (again ⇒ off).
  function followChain(i) {
    const k = ctx.chains ? ctx.chains.chainOf[i] : -1;
    chain = k < 0 || k === chain ? null : k;
    chainKey = chain === null ? null : keyOf(chain);
    changed();
  }

  // Share-link form; payload values are untrusted (only known keys, checked types).
  const get = () => ({ types: [...types], onlyBad, chain });
  function set(o = {}) {
    types = new Set(Array.isArray(o.types) ? o.types.filter(t => typeof t === "string").slice(0, 200) : []);
    onlyBad = o.onlyBad === true;
    chain = chainKey = null;
    linkChain = Number.isInteger(o.chain) && o.chain >= 0 ? o.chain : null;
    $("onlyBad").checked = onlyBad;
  }
  const clear = () => set({});

  function init(deps) {
    onChange = deps.onChange;
    $("typeBtn").onclick = openTypes;
    $("onlyBad").onchange = e => { onlyBad = e.target.checked; changed(); };
  }

  return { init, bind, visible, followChain, get, set, clear, chainOf: i => (ctx.chains ? ctx.chains.chainOf[i] : -1), active: () => types.size > 0 || onlyBad || chain !== null };
})();

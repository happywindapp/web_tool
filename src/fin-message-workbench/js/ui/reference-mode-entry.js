// Mode "📖 Tra cứu" (registerMode("ref"), ?mode=ref): browses the 78-type catalog, NAK 405 & SWIFT tag dictionary, Vietnamese ⇄ Telex lab, and known spec deviations.
const FinReferenceMode = (() => {
  const esc = s => Dom.esc(s);
  const L = pair => (Array.isArray(pair) ? pair[I18n.lang === "en" ? 1 : 0] || pair[0] : pair || "");
  let el = null, tools = null, mounted = false, subTab = "catalog", q = "", dirFilter = "all", devFilter = "all", selType = "", curTab = "bond";

  const mtCode = t => (t.ack ? "ACK/NAK" : `MT${t.mt}${t.sub ? "." + t.sub : ""}`);
  const dirLabel = t => (t.ack ? "ACK/NAK" : t.dir === "out" ? T("Gửi đi (I)") : T("Nhận về (O)"));

  function collectDevs(tab) {
    const p = FinCatalog.profile(tab), map = new Map();
    const put = (d, typeId) => {
      if (!map.has(d.id)) map.set(d.id, { ...d, types: [] });
      if (typeId) map.get(d.id).types.push(typeId);
    };
    for (const d of (p && p.dev) || []) put(d, "");
    for (const t of FinCatalog.types(tab)) for (const d of t.dev || []) put(d, t.id);
    return [...map.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  function renderCatalog(box) {
    const all = FinCatalog.types(curTab), needle = q.trim().toLowerCase();
    const list = all.filter(t => {
      if (dirFilter === "out" && (t.dir !== "out" || t.ack)) return false;
      if (dirFilter === "in" && (t.dir !== "in" || t.ack)) return false;
      if (!needle) return true;
      const hay = [t.id, mtCode(t), L(t.name), L(t.desc), ...(t.key || []), t.body || ""].join(" ").toLowerCase();
      return hay.includes(needle);
    });
    if (!list.some(t => t.id === selType)) selType = list[0] ? list[0].id : "";
    const cur = list.find(t => t.id === selType) || null;

    const left = list.length ? list.map(t =>
      `<button type="button" class="ref-item${t.id === selType ? " on" : ""}" data-type="${esc(t.id)}">`
      + `<code>${esc(mtCode(t))}</code><span class="ref-io">${t.ack ? "A" : t.dir === "out" ? "I" : "O"}</span>`
      + `<span class="ref-nm">${esc(L(t.name))}${t.sampled ? "" : " ⚑"}</span></button>`
    ).join("") : `<div class="empty">${esc(T("Không tìm thấy loại điện khớp từ khoá."))}</div>`;

    let right = `<div class="empty">${esc(T("Chọn 1 loại điện để xem cấu trúc chi tiết."))}</div>`;
    if (cur) {
      const fields = FinCatalog.fields(cur);
      const rows = fields.map(f => {
        const codes = Object.entries(f.enums || {}).map(([k, m]) => `<code>${esc(k)}</code> ${esc(L(m))}`).join(" · ");
        return `<tr><td><code>${esc(f.path || "—")}</code></td><td><code>:${esc(f.key)}</code></td>`
          + `<td><span class="ref-mo ${f.mo === "M" ? "m" : "o"}">${f.mo}</span></td>`
          + `<td><code>${esc(f.fmt || "—")}</code></td>`
          + `<td>${esc(L(f.mean))}${codes ? `<div class="muted ref-en">${codes}</div>` : ""}</td></tr>`;
      }).join("");
      const devs = (cur.dev || []).map(d =>
        `<li><code>${esc(d.id)}</code> — ${esc(T("Hệ thống"))}: <code>${esc(d.code)}</code> · Spec: <code>${esc(d.spec)}</code> <span class="muted">(${esc(d.note)})</span></li>`
      ).join("");
      right = `<div class="ref-dhead"><div><b>${esc(mtCode(cur))} — ${esc(L(cur.name))}</b>`
        + `<div class="muted">${esc(dirLabel(cur))} · <code>${esc(cur.id)}</code>${cur.sampled ? "" : " · ⚑ " + esc(T("chưa đối chiếu mẫu thật"))}</div></div>`
        + `<button type="button" class="main" data-compose="${esc(cur.id)}">↗ ${esc(T("Mở trong Tạo điện"))}</button></div>`
        + `<p class="ref-desc">${esc(L(cur.desc))}</p>`
        + (devs ? `<div class="ref-devs"><b>${esc(T("Lệch spec / bug đã biết"))}</b><ul>${devs}</ul></div>` : "")
        + `<div class="scroll"><table class="st-tbl ref-ftbl"><thead><tr><th>Sequence</th><th>Field</th><th>M/O</th><th>Format</th><th>${esc(T("Ý nghĩa & mã enum"))}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    }

    box.innerHTML = `<div class="ref-cat-bar">`
      + `<input type="text" id="refQ" class="search-q" value="${esc(q)}" placeholder="${esc(T("Tìm loại điện, MT, sub-code, tag (vd 598, 222, 35B)…"))}">`
      + `<span class="seg">${[["all", "Tất cả"], ["out", "Gửi (I)"], ["in", "Nhận (O)"]].map(([k, lb]) =>
        `<button type="button" data-dir="${k}" class="${dirFilter === k ? "on" : ""}">${esc(T(lb))}</button>`).join("")}</span>`
      + `<span class="muted">${esc(T("{n}/{all} loại", { n: I18n.num(list.length), all: I18n.num(all.length) }))}</span>`
      + `</div><div class="ref-split"><div class="ref-list scroll">${left}</div><div class="ref-detail scroll">${right}</div></div>`;
  }

  function renderDict(box) {
    const needle = q.trim().toLowerCase();
    const naks = FinFormats.nakCodes().map(c => ({ code: c, mean: L(FinFormats.nak(c)) }))
      .filter(x => !needle || x.code.toLowerCase().includes(needle) || x.mean.toLowerCase().includes(needle));
    const tags = FinFormats.keys().map(k => ({ key: k, fmt: FinFormats.fmt(k), mean: L(FinFormats.mean(k)), enums: FinFormats.enums(k) }))
      .filter(x => {
        if (!needle) return true;
        const eTxt = Object.entries(x.enums).map(([c, m]) => c + " " + L(m)).join(" ");
        return [x.key, x.fmt, x.mean, eTxt].join(" ").toLowerCase().includes(needle);
      });

    const nakRows = naks.length ? naks.map(x => `<tr><td><code>${esc(x.code)}</code></td><td>${esc(x.mean)}</td></tr>`).join("")
      : `<tr><td colspan="2" class="muted">${esc(T("Không có mã NAK khớp."))}</td></tr>`;
    const tagRows = tags.length ? tags.map(x => {
      const codes = Object.entries(x.enums).map(([c, m]) => `<code>${esc(c)}</code> ${esc(L(m))}`).join(" · ");
      return `<tr><td><code>:${esc(x.key)}</code></td><td><code>${esc(x.fmt || "—")}</code></td><td>${esc(x.mean)}${codes ? `<div class="muted ref-en">${codes}</div>` : ""}</td></tr>`;
    }).join("") : `<tr><td colspan="3" class="muted">${esc(T("Không có tag khớp."))}</td></tr>`;

    box.innerHTML = `<div class="ref-cat-bar"><input type="text" id="refQ" class="search-q" value="${esc(q)}" placeholder="${esc(T("Tìm mã NAK (T98, T33), tag (22F, 35B), hoặc mã enum (BUYI, NPAR)…"))}"></div>`
      + `<div class="ref-dict-grid">`
      + `<section class="st-card"><h3>${esc(T("Bảng mã lỗi NAK (sub-field 405)"))}</h3><div class="scroll"><table class="st-tbl"><thead><tr><th>${esc(T("Mã"))}</th><th>${esc(T("Ý nghĩa"))}</th></tr></thead><tbody>${nakRows}</tbody></table></div></section>`
      + `<section class="st-card st-wide"><h3>${esc(T("Từ điển Tag & Enum SWIFT VSD ({n})", { n: I18n.num(tags.length) }))}</h3><div class="scroll"><table class="st-tbl"><thead><tr><th>Tag / Qualifier</th><th>Format</th><th>${esc(T("Ý nghĩa & mã enum"))}</th></tr></thead><tbody>${tagRows}</tbody></table></div></section>`
      + `</div>`;
  }

  function renderDevs(box) {
    const all = collectDevs(curTab), needle = q.trim().toLowerCase();
    const list = all.filter(d => {
      const isBug = d.id.includes(".bug.");
      if (devFilter === "bug" && !isBug) return false;
      if (devFilter === "dev" && isBug) return false;
      if (!needle) return true;
      return [d.id, d.spec, d.code, d.note, ...d.types].join(" ").toLowerCase().includes(needle);
    });
    const rows = list.length ? list.map(d => {
      const isBug = d.id.includes(".bug.");
      const types = d.types.length ? d.types.map(id => `<button type="button" class="ref-tlink" data-jump="${esc(id)}">${esc(id.replace(curTab + ".", ""))}</button>`).join(" ") : `<span class="muted">${esc(T("(cả tab)"))}</span>`;
      return `<tr><td class="${isBug ? "lv-error" : "lv-warn"}">${isBug ? "BUG" : "DEV"}</td>`
        + `<td><code>${esc(d.id)}</code></td><td>${types}</td>`
        + `<td><code>${esc(d.spec)}</code></td><td><code>${esc(d.code)}</code></td><td>${esc(d.note)}</td></tr>`;
    }).join("") : `<tr><td colspan="6" class="muted">${esc(T("Không có mục lệch spec nào khớp."))}</td></tr>`;

    box.innerHTML = `<div class="ref-cat-bar">`
      + `<input type="text" id="refQ" class="search-q" value="${esc(q)}" placeholder="${esc(T("Tìm ruleId, tag, mô tả lệch spec…"))}">`
      + `<span class="seg">${[["all", "Tất cả"], ["dev", "Lệch spec"], ["bug", "Bug hệ thống"]].map(([k, lb]) =>
        `<button type="button" data-dev="${k}" class="${devFilter === k ? "on" : ""}">${esc(T(lb))}</button>`).join("")}</span>`
      + `<span class="muted">${esc(T("{n} mục", { n: I18n.num(list.length) }))}</span>`
      + `</div><div class="st-card"><div class="scroll"><table class="st-tbl"><thead><tr><th>${esc(T("Loại"))}</th><th>ruleId</th><th>${esc(T("Loại điện"))}</th><th>Spec</th><th>${esc(T("Hệ thống"))}</th><th>${esc(T("Ghi chú"))}</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  function render() {
    if (!el || !tools) return;
    const tabs = [["catalog", "Danh mục điện"], ["dict", "NAK 405 & Từ điển Tag"], ["telex", "Tiếng Việt ⇄ Telex"], ["devs", "Lệch Spec & Bug"]];
    tools.innerHTML = `<span class="seg ref-sub">${tabs.map(([k, lb]) =>
      `<button type="button" data-sub="${k}" class="${subTab === k ? "on" : ""}">${esc(T(lb))}</button>`).join("")}</span>`
      + `<button type="button" id="refBack">← ${esc(T("Về chế độ Đọc"))}</button>`;
    tools.querySelectorAll("button[data-sub]").forEach(b => { b.onclick = () => { subTab = b.dataset.sub; render(); }; });
    const back = $("refBack");
    if (back) back.onclick = () => FinApp.setMode("read");

    el.innerHTML = `<div class="ref-root" id="refBody"></div>`;
    const body = $("refBody");
    if (subTab === "catalog") renderCatalog(body);
    else if (subTab === "dict") renderDict(body);
    else if (subTab === "telex") FinTelexLab.render(body);
    else renderDevs(body);

    const qi = $("refQ");
    if (qi) {
      qi.oninput = () => {
        q = qi.value;
        const pos = qi.selectionStart;
        render();
        const next = $("refQ");
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      };
    }
  }

  function mount(ctx) {
    curTab = ctx.tab;
    if (!el) {
      el = ctx.el; tools = ctx.tools;
      el.setAttribute("data-i18n-skip", "");
      tools.setAttribute("data-i18n-skip", "");
      el.addEventListener("click", e => {
        const it = e.target.closest("button[data-type]");
        if (it) { selType = it.dataset.type; render(); return; }
        const dir = e.target.closest("button[data-dir]");
        if (dir) { dirFilter = dir.dataset.dir; render(); return; }
        const dv = e.target.closest("button[data-dev]");
        if (dv) { devFilter = dv.dataset.dev; render(); return; }
        const jp = e.target.closest("button[data-jump]");
        if (jp) { subTab = "catalog"; selType = jp.dataset.jump; q = ""; render(); return; }
        const cp = e.target.closest("button[data-compose]");
        if (cp && typeof FinComposeMode !== "undefined") {
          FinComposeMode.openHandoff({ tab: curTab, type: cp.dataset.compose, state: FinComposeShare.load(curTab, cp.dataset.compose), origin: null });
        }
      });
      I18n.onChange(() => { if (mounted) render(); });
    }
    mounted = true;
    render();
  }

  const unmount = () => { mounted = false; };
  FinApp.registerMode("ref", { label: "📖 Tra cứu", mount, unmount });
  return { render };
})();

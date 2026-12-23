// Reference Lookup mode: standalone offline browser for FIX 4.4 / Server Sàn / FIX 5.0SP2 / custom tags, MsgTypes, and CBTS error codes (373).
const FixRefView = (() => {
  const esc = s => Dom.esc(s);
  let root = null, deps = null;
  const st = { tab: "tags", q: "", sel: "35" };

  function renderTagDetail(el, dict, tag) {
    const def = FixDict.field(dict, tag);
    if (!def) { el.innerHTML = `<div class="empty">${esc(T("Chọn 1 tag bên trái để xem chi tiết."))}</div>`; return; }
    const doc = FixKnow.fieldDoc(tag), notes = FixKnow.allNotesForTag(tag);
    const enumsHtml = def.enums && def.enums.size
      ? `<table class="fields"><thead><tr><th>${esc(T("Giá trị"))}</th><th>Enum</th><th>${esc(T("Mô tả"))}</th></tr></thead><tbody>` +
        [...def.enums.entries()].map(([v, name]) => `<tr><td class="v">${esc(v)}</td><td>${esc(name)}</td><td class="muted">${esc(FixKnow.codeDoc(tag, v))}</td></tr>`).join("") + `</tbody></table>`
      : "";
    const notesHtml = notes.length
      ? `<h4>${esc(T("Ghi chú spec {venue} v1.15 ({n} bảng message)", { venue: FixKnow.venue(), n: notes.length }))}</h4>` +
        notes.map(n => `<div class="rf-note"><b>${esc(n.title)}</b> <span class="muted">(${n.req === "Y" ? esc(T("Bắt buộc")) : esc(T("Tuỳ chọn"))})</span><div>${n.lines.map(esc).join("<br>")}</div></div>`).join("")
      : "";
    el.innerHTML = `<div class="dhead"><b>Tag ${esc(tag)} · ${esc(def.name)}</b><span class="muted">${esc(def.type)}${def.fix50 ? " · FIX 5.0" : ""}${def.custom ? " · " + esc(T("từ điển riêng")) : ""}</span></div>` +
      (doc ? `<p>${esc(doc)}</p>` : "") + enumsHtml + notesHtml;
  }

  function renderMsgDetail(el, dict, type) {
    const m = dict.msgs.get(type);
    if (!m) { el.innerHTML = `<div class="empty">${esc(T("Chọn 1 loại message bên trái để xem chi tiết."))}</div>`; return; }
    const doc = FixKnow.msgDoc(type), vp = FixKnow.venuePurpose({ type, get: () => "" });
    const reqRows = m.req.map(t => `<tr><td class="tg">${esc(t)}</td><td>${esc(FixDict.name(dict, t) || "?")}</td><td class="muted">${esc((FixDict.field(dict, t) || {}).type || "")}</td></tr>`).join("");
    el.innerHTML = `<div class="dhead"><b>35=${esc(type)} · ${esc(m.name)}</b><span class="muted">${esc(m.cat)}</span>` +
      `<button class="main" id="rfCompose" data-mt="${esc(type)}">🔧 ${esc(T("Tạo mẫu message này"))}</button></div>` +
      (vp && vp.purpose ? `<p>${esc(vp.purpose)}</p>` : "") +
      (doc ? `<p class="muted">${esc(doc)}</p>` : "") +
      `<h4>${esc(T("Tag bắt buộc ({n})", { n: m.req.length }))}</h4>` +
      (m.req.length ? `<table class="fields"><thead><tr><th>Tag</th><th>${esc(T("Tên"))}</th><th>${esc(T("Kiểu"))}</th></tr></thead><tbody>${reqRows}</tbody></table>` : `<div class="muted">${esc(T("Không có tag body bắt buộc."))}</div>`);
    const btn = el.querySelector("#rfCompose");
    if (btn) btn.onclick = () => deps.composeType(type);
  }

  function paintList() {
    if (!root) return;
    const dict = deps.dict(), q = st.q.trim().toLowerCase();
    const listEl = root.querySelector("#rfList"), detEl = root.querySelector("#rfDet");
    if (st.tab === "tags") {
      const items = [...dict.fields.values()].filter(f => !q || f.tag === q || f.tag.includes(q) || f.name.toLowerCase().includes(q) || FixKnow.fieldDoc(f.tag).toLowerCase().includes(q))
        .sort((a, b) => (+a.tag || 0) - (+b.tag || 0));
      const shown = items.slice(0, 400);
      listEl.innerHTML = `<table class="fields rf-tbl"><thead><tr><th>Tag</th><th>${esc(T("Tên"))}</th><th>${esc(T("Kiểu"))}</th></tr></thead><tbody>` +
        shown.map(f => `<tr data-id="${esc(f.tag)}" class="${f.tag === st.sel ? "sel" : ""}"><td class="tg">${esc(f.tag)}</td><td>${esc(f.name)}${f.fix50 ? ' <span class="x50">5.0</span>' : ""}</td><td class="muted">${esc(f.type)}</td></tr>`).join("") +
        (items.length > 400 ? `<tr><td colspan="3" class="more">${esc(T("Hiện {n}/{total} kết quả — gõ thêm để thu hẹp.", { n: 400, total: items.length }))}</td></tr>` : "") + `</tbody></table>`;
      renderTagDetail(detEl, dict, dict.fields.has(st.sel) ? st.sel : (shown[0] && shown[0].tag));
    } else if (st.tab === "msgs") {
      const items = [...dict.msgs.entries()].filter(([k, v]) => !q || k.toLowerCase().includes(q) || v.name.toLowerCase().includes(q) || FixKnow.msgDoc(k).toLowerCase().includes(q))
        .sort((a, b) => a[0].localeCompare(b[0]));
      listEl.innerHTML = `<table class="fields rf-tbl"><thead><tr><th>35=</th><th>${esc(T("Tên"))}</th><th>${esc(T("Nhóm"))}</th></tr></thead><tbody>` +
        items.map(([k, v]) => `<tr data-id="${esc(k)}" class="${k === st.sel ? "sel" : ""}"><td class="tg">${esc(k)}</td><td>${esc(v.name)}</td><td class="muted">${esc(v.cat)}</td></tr>`).join("") + `</tbody></table>`;
      renderMsgDetail(detEl, dict, dict.msgs.has(st.sel) ? st.sel : (items[0] && items[0][0]));
    } else {
      const items = FixKnow.allErrors().filter(e => !q || e.code.toLowerCase().includes(q) || e.desc.toLowerCase().includes(q));
      listEl.innerHTML = `<table class="fields"><thead><tr><th>${esc(T("Mã lỗi 373"))}</th><th>${esc(T("Mô tả (spec {venue} v1.15)", { venue: FixKnow.venue() }))}</th></tr></thead><tbody>` +
        items.map(e => `<tr><td class="tg">${esc(e.code)}</td><td>${esc(e.desc)}</td></tr>`).join("") + `</tbody></table>`;
      detEl.innerHTML = `<div class="empty">${esc(T("Bảng mã lỗi Phụ lục 01 ({n} mã) — dùng ở tag 373 (SessionRejectReason) trên kết nối Server Sàn.", { n: items.length }))}</div>`;
    }
    listEl.querySelectorAll("tr[data-id]").forEach(tr => {
      tr.onclick = () => {
        st.sel = tr.dataset.id;
        listEl.querySelectorAll("tr.sel").forEach(r => r.classList.remove("sel"));
        tr.classList.add("sel");
        if (st.tab === "tags") renderTagDetail(detEl, dict, st.sel);
        else if (st.tab === "msgs") renderMsgDetail(detEl, dict, st.sel);
      };
    });
  }

  function render() {
    if (!root) return;
    const tabBtn = (id, label) => `<button class="${st.tab === id ? "on" : ""}" data-tab="${id}">${esc(label)}</button>`;
    root.innerHTML =
      `<div class="mode-bar">` +
        `<span class="seg">${tabBtn("tags", T("Tag & Enum"))}${tabBtn("msgs", T("Loại message (35=)"))}${tabBtn("errs", T("Mã lỗi 373 (CBTS)"))}</span>` +
        `<input type="text" id="rfQ" value="${esc(st.q)}" placeholder="${esc(T("Tìm theo số tag, tên, mã lỗi (-34056) hoặc từ khoá…"))}">` +
      `</div>` +
      `<div class="rf-grid">` +
        `<div class="pane"><div class="scroll" id="rfList" data-i18n-skip></div></div>` +
        `<div class="pane"><div class="scroll rf-det" id="rfDet" data-i18n-skip></div></div>` +
      `</div>`;
    root.querySelectorAll("[data-tab]").forEach(b => { b.onclick = () => { st.tab = b.dataset.tab; render(); }; });
    root.querySelector("#rfQ").addEventListener("input", Dom.debounce(e => { st.q = e.target.value; paintList(); }, 150));
    paintList();
  }

  function init(container, d) { root = container; deps = d; }
  return { init, render };
})();

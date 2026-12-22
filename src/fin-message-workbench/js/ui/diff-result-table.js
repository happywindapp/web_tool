// Renders the Diff mode summary strip (filter chips, MT mismatch / identical banners) and responsive field-level diff table (desktop 4 cols, phone 1 col with stacked A/B).
const FinDiffTable = (() => {
  const esc = s => Dom.esc(s);
  const STATE_META = {
    diff: ["≠", "Khác", "df-st-diff"],
    onlyA: ["−", "Chỉ A", "df-st-a"],
    onlyB: ["+", "Chỉ B", "df-st-b"],
    same: ["=", "Giống", "df-st-same"],
  };

  function fieldTag(r) {
    if (r.section === "B4" && r.path !== "SYS") {
      return r.qual ? `:${r.tag}::${r.qual}` : `:${r.tag}:`;
    }
    return r.section === "B4" ? `{${r.tag}:}` : `${r.section} · ${r.tag}`;
  }

  function formatVal(val, decoded) {
    if (val === null) return `<span class="df-none muted">—</span>`;
    if (val === "") return `<span class="df-empty muted">${esc(T("(rỗng)"))}</span>`;
    const dec = decoded ? `<div class="fd">→ ${esc(decoded)}</div>` : "";
    return `<div class="df-val">${esc(val)}</div>${dec}`;
  }

  function chip(key, label, count, active, cls) {
    const on = active === key ? " df-on" : "";
    return `<button type="button" class="df-chip ${cls || ""}${on}" data-f="${key}" aria-pressed="${active === key}">${esc(label)} <b>${I18n.num(count)}</b></button>`;
  }

  function renderSummary(res, opts) {
    const s = res.summary, m = res.meta, active = opts.filter || "all";
    const chips = [
      chip("all", T("Tất cả"), s.total, active, ""),
      chip("diff", T("≠ Khác"), s.diff, active, s.diff ? "df-st-diff" : ""),
      chip("onlyA", T("− Chỉ A"), s.onlyA, active, s.onlyA ? "df-st-a" : ""),
      chip("onlyB", T("+ Chỉ B"), s.onlyB, active, s.onlyB ? "df-st-b" : ""),
      chip("same", T("= Giống"), s.same, active, ""),
    ].join("");

    const notices = [];
    if (m.hasA && m.hasB && !m.sameMt && m.mtA && m.mtB) {
      notices.push(`<span class="df-note df-note-warn">⚠ ${esc(T("Khác loại điện: {a} ↔ {b}", { a: m.mtA, b: m.mtB }))}</span>`);
    }
    if (m.hasA && m.hasB && s.changed === 0) {
      const msg = opts.ignoreTech && s.ignoredTech
        ? T("Không có khác biệt nghiệp vụ (đã bỏ qua {n} field kỹ thuật).", { n: I18n.num(s.ignoredTech) })
        : T("Hai điện giống nhau hoàn toàn.");
      notices.push(`<span class="df-note df-note-ok">✔ ${esc(msg)}</span>`);
    } else if (opts.ignoreTech && s.ignoredTech) {
      notices.push(`<span class="muted df-tech-note">${esc(T("Đã bỏ qua {n} field kỹ thuật.", { n: I18n.num(s.ignoredTech) }))}</span>`);
    }
    return `<div class="df-sum"><div class="df-chips">${chips}</div>${notices.length ? `<div class="df-notices">${notices.join("")}</div>` : ""}</div>`;
  }

  function renderRow(r) {
    const [icon, label, cls] = STATE_META[r.state];
    const path = r.section === "B4" && r.path && r.path !== "SYS" ? `<span class="df-path">${esc(r.path)}</span> ` : "";
    const occ = r.occ > 1 ? ` <span class="df-occ">#${r.occ}</span>` : "";
    const tech = r.tech ? ` <span class="df-tech" title="${esc(T("Field kỹ thuật (session/ISN, MIR, block 5, :20:/SEME)"))}">${esc(T("Kỹ thuật"))}</span>` : "";
    const mean = FinDiff.label(r, I18n.lang);
    const meanHtml = mean ? `<div class="df-mean muted">${esc(mean)}</div>` : "";
    return `<tr class="df-row ${cls}${r.tech ? " df-is-tech" : ""}">`
      + `<td class="df-c-field"><div class="df-fhead">${path}<code class="ft">${esc(fieldTag(r))}</code>${occ}${tech}`
      + `<span class="df-badge-m ${cls}">${icon} ${esc(T(label))}</span></div>${meanHtml}</td>`
      + `<td class="df-c-state"><span class="df-badge ${cls}">${icon} ${esc(T(label))}</span></td>`
      + `<td class="df-c-a"><span class="df-side">A</span><div class="df-cell">${formatVal(r.a, r.textA)}</div></td>`
      + `<td class="df-c-b"><span class="df-side">B</span><div class="df-cell">${formatVal(r.b, r.textB)}</div></td>`
      + `</tr>`;
  }

  function render(el, res, opts = {}) {
    if (!res.meta.hasA && !res.meta.hasB) {
      el.innerHTML = `<div class="empty">${esc(T("Dán hoặc mở 2 điện .fin vào ô A và B để so sánh theo từng field (hoặc bấm “Mẫu so sánh”)."))}</div>`;
      return;
    }
    const filter = opts.filter || "all";
    const shown = filter === "all" ? res.rows : res.rows.filter(r => r.state === filter);
    const oneSide = res.meta.hasA !== res.meta.hasB
      ? `<p class="df-hint muted">${esc(T("Mới có 1 bên dữ liệu — dán hoặc mở điện vào ô còn lại để so sánh đối chiếu."))}</p>` : "";
    const body = shown.length
      ? shown.map(renderRow).join("")
      : `<tr><td colspan="4" class="more">${esc(T("Không có dòng nào khớp bộ lọc."))}</td></tr>`;

    el.innerHTML = renderSummary(res, opts) + oneSide
      + `<div class="df-tbl-wrap"><table class="df-tbl"><thead><tr>`
      + `<th>${esc(T("Đường dẫn / Field"))}</th><th>${esc(T("Trạng thái"))}</th><th>${esc(T("Điện A"))}</th><th>${esc(T("Điện B"))}</th>`
      + `</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  // Picks a sensible default partner B for message A (echo/ACK counterpart → same chain neighbor → next message).
  function defaultPartner(msgs, chains, i) {
    const m = msgs[i];
    if (m && m.kind === "ack" && m.ack.echoIndex >= 0 && msgs[m.ack.echoIndex]) return m.ack.echoIndex;
    if (m && m.ackIndex >= 0 && msgs[m.ackIndex]) return m.ackIndex;
    const chain = chains && chains.chains ? chains.chains.find(c => c.includes(i) && c.length > 1) : null;
    if (chain) {
      const other = chain.find(k => k !== i && msgs[k] && msgs[k].kind === m.kind) ?? chain.find(k => k !== i);
      if (other !== undefined) return other;
    }
    return (i + 1) % msgs.length;
  }

  // Modal picker to select 2 messages from Read mode and hand them off to onPick(aRaw, bRaw, aIdx, bIdx, tab).
  function openPicker(fromIndex, onPick) {
    const appSt = FinApp.state(), msgs = appSt.result ? appSt.result.messages : [], rows = appSt.rows || [];
    if (msgs.length < 2) return FinApp.note(T("Cần ít nhất 2 điện ở chế độ Đọc để so sánh."), "bad");
    const iA = fromIndex >= 0 && fromIndex < msgs.length ? fromIndex : 0;
    const iB = defaultPartner(msgs, appSt.chains, iA);
    const optHtml = sel => rows.map((r, i) => {
      const ref = r.ref ? ` · ${r.ref}` : "";
      return `<option value="${i}"${i === sel ? " selected" : ""}>${esc(`#${r.n} ${r.io}${r.mt} — ${r.type}${ref}`)}</option>`;
    }).join("");
    const d = $("dlg");
    d.innerHTML = `<h3>⇄ ${esc(T("So sánh 2 điện"))}</h3>`
      + `<p class="muted">${esc(T("Chọn 2 điện trong danh sách đã nạp ở chế độ Đọc để mở sang chế độ So sánh."))}</p>`
      + `<div class="df-dlg-fields">`
      + `<label>${esc(T("Điện A"))} <select id="dfDlgA">${optHtml(iA)}</select></label>`
      + `<label>${esc(T("Điện B"))} <select id="dfDlgB">${optHtml(iB)}</select></label>`
      + `</div>`
      + `<div class="row"><button type="button" class="main" data-a="ok">⇄ ${esc(T("So sánh"))}</button><button type="button" data-a="close">${esc(T("Huỷ"))}</button></div>`;
    d.querySelector("[data-a=close]").onclick = () => d.close();
    d.querySelector("[data-a=ok]").onclick = () => {
      const aIdx = +d.querySelector("#dfDlgA").value, bIdx = +d.querySelector("#dfDlgB").value;
      d.close();
      if (msgs[aIdx] && msgs[bIdx]) onPick(msgs[aIdx].raw, msgs[bIdx].raw, aIdx, bIdx, appSt.tab);
    };
    d.showModal();
  }

  return { render, openPicker };
})();

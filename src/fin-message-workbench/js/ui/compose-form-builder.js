// Compose form DOM generated from the catalog: header (block 1/2, ACK/NAK + echoed original), fields grouped by 16R/16S sequence, error at the field, ⓘ meaning + format.
const FinComposeFields = (() => {
  const L = arr => (arr ? arr[I18n.lang === "en" ? 1 : 0] : "");
  const esc = s => Dom.esc(s);
  let ctx = null;

  const HEAD = { session: "Phiên (session)", seq: "Số thứ tự (ISN)", date: "Ngày YYMMDD", time: "Giờ HHMM" };

  function tipOf(f) {
    const codes = Object.entries(f.enums).map(([c, m]) => `${c} = ${L(m)}`).join(" · ");
    return [L(f.mean), T("Định dạng: {fmt}", { fmt: f.fmt || "—" }) + (f.free ? " · " + T("chữ tự do: “/” mã hoá ?_?") : ""), codes].filter(Boolean).join("\n");
  }

  function control(f, text, off) {
    const dis = off ? " disabled" : "", at = `data-i="${f.i}" id="cf${f.i}" spellcheck="false" autocomplete="off"${dis}`;
    if (f.select) {
      const opts = Object.entries(f.enums).map(([c, m]) => `<option value="${esc(c)}"${c === text ? " selected" : ""}>${esc(c + " — " + L(m))}</option>`);
      if (!Object.hasOwn(f.enums, text)) opts.unshift(`<option value="${esc(text)}" selected>${esc(text)}</option>`);
      return `<select ${at}>${opts.join("")}</select>`;
    }
    if (f.lines > 1) return `<textarea ${at} rows="${Math.min(f.lines, 4)}">${esc(text)}</textarea>`;
    const mode = /^\d+!n$/.test(f.vf) || f.kind !== "text" ? ' inputmode="numeric"' : "";
    return `<input type="text" ${at}${mode} value="${esc(text)}">`;
  }

  function originBanner() {
    const o = ctx.origin;
    if (!o) return "";
    if (o.kind === "nak") {
      const code = o.nakCode ? ` <code>${esc(o.nakCode)}</code>` : "";
      const reason = o.nakReason ? ` — ${esc(o.nakReason)}` : "";
      const note = !o.nakHits || !o.nakHits.length ? ` <span class="muted">(${esc(T("mã 405 không chỉ rõ field cụ thể"))})</span>` : "";
      return `<div class="cm-origin cm-origin-nak">✎ ${esc(T("Đang sửa bản echo bị NAK từ {from}", { from: o.fromLabel }))}${code}${reason}${note}</div>`;
    }
    if (o.kind === "edit") {
      return `<div class="cm-origin cm-origin-reply">✎ ${esc(T("Đang chỉnh sửa bản sao của {from} ({n} field giữ từ điện gốc).", { from: o.fromLabel, n: (o.mapped || []).length }))}</div>`;
    }
    return `<div class="cm-origin cm-origin-reply">↪ ${esc(T("Đang tạo điện tiếp theo từ {from} ({n} field điền sẵn từ điện gốc).", { from: o.fromLabel, n: (o.mapped || []).length }))}</div>`;
  }

  function row(f) {
    const off = (ctx.state.off || []).includes(f.i), raw = ctx.state.values?.[f.i] ?? f.def;
    const o = ctx.origin;
    const fromSrc = !!(o && o.kind === "reply" && (o.mapped || []).includes(f.i));
    const nakHit = o && o.kind === "nak" ? (o.nakHits || []).find(h => h.index === f.i) : null;
    const cls = ["cf-row", off ? "off" : "", fromSrc ? "cf-mapped" : "", nakHit ? "cf-nak" : ""].filter(Boolean).join(" ");
    const box = f.required ? "" : `<input type="checkbox" data-on="${f.i}"${off ? "" : " checked"} title="${esc(T("Bỏ chọn ⇒ không đưa field tuỳ chọn này vào điện"))}">`;
    const badges = [
      fromSrc ? `<span class="cf-from" title="${esc(T("Field điền sẵn từ điện gốc — kiểm tra lại trước khi tải .fin"))}">↪ ${esc(T("từ điện gốc"))}</span>` : "",
      nakHit ? `<span class="cf-nak-tag">⚠ ${esc(T("Bị NAK ({code})", { code: nakHit.code }))}${nakHit.lineNo ? ` · ${esc(T("dòng {n}", { n: nakHit.lineNo }))}` : ""}</span>` : "",
    ].filter(Boolean).join(" ");
    return `<div class="${cls}" data-row="${f.i}">
      <label class="cf-lab" for="cf${f.i}">${box}<code>:${esc(f.tag)}:${f.qual ? ":" + esc(f.qual) : ""}</code>${f.required ? '<b class="req" title="M">*</b>' : ""}</label>
      <button type="button" class="cf-info" data-tip="${f.i}" title="${esc(tipOf(f))}" aria-expanded="false">ⓘ</button>
      ${control(f, FinComposeForm.shown(f, raw, ctx.bic()), off)}
      ${badges ? `<div class="cf-badges">${badges}</div>` : ""}
      <div class="cf-tip" hidden>${esc(tipOf(f))}</div>
      <div class="cf-meta"></div>
    </div>`;
  }

  // Header: direction ⇒ block 2 I…/O… from the catalog; editable session/ISN (+ date/time of a VSD output header); ACK/NAK picks the echoed original.
  function head() {
    const t = ctx.t, h = FinCatalog.header(t, ctx.bic());
    const dir = t.ack ? T("ACK/NAK — VSD trả lời điện gốc") : t.dir === "out" ? T("Gửi đi — block 2 I (gửi tới VSD/CCP)") : T("Giả lập VSD/CCP gửi về — block 2 O");
    const parts = FinComposeForm.header(t).map(p => `<label class="cf-h">${esc(T(HEAD[p.id]))}
      <input type="text" data-head="${p.id}" inputmode="numeric" spellcheck="false" value="${esc(ctx.state.head?.[p.id] ?? p.def)}"><span class="cf-meta"></span></label>`).join("");
    let ack = "";
    if (t.ack) {
      const src = ctx.state.echo ? "paste" : ctx.state.echoFrom || "last";
      const last = ctx.lastLabel ? T("Điện vừa soạn: {type}", { type: ctx.lastLabel }) : T("Điện vừa soạn (chưa có)");
      ack = `<div class="cf-ack"><span class="seg" data-nak>${["ACK", "NAK"].map((k, i) => `<button type="button" data-nak="${i}" class="${!!ctx.state.nak === !!i ? "on" : ""}" aria-pressed="${!!ctx.state.nak === !!i}">${k}</button>`).join("")}</span>
        <label class="cf-h">${esc(T("Điện gốc kèm theo"))} <select data-echo>
          <option value="last"${src === "last" ? " selected" : ""}>${esc(last)}</option>
          <option value="paste"${src === "paste" ? " selected" : ""}>${esc(T("Dán điện gốc"))}</option>
          <option value="none"${src === "none" ? " selected" : ""}>${esc(T("Không kèm điện gốc"))}</option></select></label>
        <textarea data-echo-text rows="4" spellcheck="false" placeholder="${esc(T("Dán điện gốc {1:F01…}{2:…}{4:…-} vào đây"))}"${src === "paste" ? "" : " hidden"}>${esc(FinComposeForm.member(ctx.state.echo || "", ctx.bic()))}</textarea></div>`;
    }
    const b2 = h.b2 ? ` · <code>{2:${esc(h.b2)}}</code>` : "";
    return `<fieldset class="cf-group cf-head"><legend>${esc(T("Header"))}</legend><div class="muted cf-dir">${esc(dir)}${b2}</div><div class="cf-hrow">${parts}</div>${ack}</fieldset>`;
  }

  function groups() {
    const out = [];
    let cur = null;
    for (const f of ctx.list) {
      if (!cur || cur.path !== f.path) out.push(cur = { path: f.path, rows: [] });
      cur.rows.push(row(f));
    }
    return out.map(g => {
      const name = g.path.split("/").pop(), mean = name ? L(FinFormats.seq(name)) : T("Đầu điện");
      return `<fieldset class="cf-group"><legend>${g.path ? `<code>${esc(g.path)}</code> ` : ""}${esc(mean)}</legend>${g.rows.join("")}</fieldset>`;
    }).join("");
  }

  // Counter after encoding, date preview, first problem — for one field row.
  function meta(f, text) {
    const el = ctx.box.querySelector(`[data-row="${f.i}"] .cf-meta`), off = (ctx.state.off || []).includes(f.i);
    if (!el) return;
    const e = FinComposeForm.encode(f, text), c = FinComposeForm.counter(f, e.raw), d = FinComposeForm.dateText(f, e.raw);
    const changed = ctx.state.values?.[f.i] !== undefined, bad = !off && changed ? FinComposeForm.check(f, e.raw, e.bad) : null;
    const n = c ? (c.max ? T("{len}/{max} ký tự sau mã hoá", c) : T("{lines}/{maxLines} dòng · dòng dài nhất {longest}/{width}", c)) : "";
    const over = c && (c.max ? c.len > c.max : c.lines > c.maxLines || c.longest > c.width);
    el.innerHTML = [n && `<span class="${over ? "bad" : "muted"}">${esc(n)}</span>`, d && `<span class="good">= ${esc(d)}</span>`,
      bad && `<span class="bad">✖ ${esc(T(bad.msg, bad.params))}</span>`].filter(Boolean).join(" ");
    el.closest(".cf-row").classList.toggle("err", !!bad);
  }

  function headMeta(input) {
    const part = FinComposeForm.header(ctx.t).find(p => p.id === input.dataset.head), bad = FinComposeForm.headProblem(part, input.value);
    input.nextElementSibling.innerHTML = bad ? `<span class="bad">✖ ${esc(T(bad.msg, bad.params))}</span>` : "";
    input.closest(".cf-h").classList.toggle("err", !!bad);
  }

  // Typed text ⇒ stored raw value (placeholder BIC), dropped again when it equals the default.
  function onInput(e) {
    const el = e.target, s = ctx.state;
    if (el.dataset.head) {
      const part = FinComposeForm.header(ctx.t).find(p => p.id === el.dataset.head);
      s.head = { ...s.head };
      if (el.value === part.def) delete s.head[part.id]; else s.head[part.id] = el.value;
      headMeta(el);
    } else if (el.matches("[data-echo-text]")) s.echo = FinComposeForm.unmember(el.value, ctx.bic());
    else if (el.dataset.i !== undefined) {
      const f = ctx.list[+el.dataset.i], raw = FinComposeForm.unmember(FinComposeForm.encode(f, el.value).raw, ctx.bic());
      s.values = { ...s.values };
      if (raw === f.def) delete s.values[f.i]; else s.values[f.i] = raw;
      meta(f, el.value);
    } else return;
    ctx.onChange(s);
  }

  function onClick(e) {
    const tip = e.target.closest("[data-tip]"), nak = e.target.closest("button[data-nak]");
    if (tip) {
      const t = tip.parentElement.querySelector(".cf-tip");
      t.hidden = !t.hidden;
      tip.setAttribute("aria-expanded", !t.hidden);
    } else if (nak && !!ctx.state.nak !== (nak.dataset.nak === "1")) ctx.onChange({ ...ctx.state, nak: nak.dataset.nak === "1", values: {}, off: [] }, true);
  }

  function onToggle(e) {
    const el = e.target;
    if (el.matches("[data-echo]")) {
      ctx.onChange({ ...ctx.state, echoFrom: el.value === "paste" ? "paste" : el.value, echo: el.value === "paste" ? ctx.state.echo || "" : "" }, true);
    } else if (el.dataset.on !== undefined) {
      const i = +el.dataset.on, off = new Set(ctx.state.off || []);
      if (el.checked) off.delete(i); else off.add(i);
      ctx.state.off = [...off].sort((a, b) => a - b);
      const r = el.closest(".cf-row");
      r.classList.toggle("off", !el.checked);
      r.querySelector("[data-i]").disabled = !el.checked;
      meta(ctx.list[i], r.querySelector("[data-i]").value);
      ctx.onChange(ctx.state);
    }
  }

  // c: {box, t, list, state, bic() → member BIC now (⚙ may change while the form is open), origin?, lastLabel, onChange(state, rerender)}
  function render(c) {
    ctx = c;
    c.box.innerHTML = originBanner() + head() + groups();
    for (const f of c.list) meta(f, c.box.querySelector(`#cf${f.i}`).value);
    c.box.querySelectorAll("[data-head]").forEach(headMeta);
    if (!c.box.dataset.bound) {
      c.box.dataset.bound = "1";
      c.box.addEventListener("input", e => { if (!e.target.matches("select")) onInput(e); });
      c.box.addEventListener("change", e => { if (e.target.matches("select[data-i]")) onInput(e); else onToggle(e); });
      c.box.addEventListener("click", onClick);
    }
  }

  // Fields with an error at the field (for the toolbar note).
  const errorCount = () => (ctx ? ctx.box.querySelectorAll(".cf-row.err, .cf-h.err").length : 0);

  return { render, errorCount };
})();

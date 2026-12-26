// "Chi tiết" pane: business summary, flags, actions, ACK/NAK, issues (click ⇒ mark + scroll the input to {line, col}, no focus), block 1/2 meaning, 16R/16S tree with field meanings.
const FinDetail = (() => {
  const ICON = { error: "✖", warn: "⚠" };
  const esc = s => Dom.esc(s);
  const L = () => (I18n.lang === "en" ? 1 : 0);
  const pick = pair => (Array.isArray(pair) ? pair[L()] || pair[0] : pair || "");

  // Notes for BICs in block 1/2: VSD/CCP of a tab, or the member BIC set in ⚙.
  function bicNote(value, member) {
    const b8 = String(value).slice(0, 8);
    const p = FinCatalog.profiles().find(x => x.vsdBics.includes(b8));
    if (p) return T("VSD — tab {tab}", { tab: FinTabs.label(p.id) });
    return member && b8 === member.slice(0, 8) ? "★ " + T("BIC thành viên (của mình)") : "";
  }

  function header(m, member) {
    const rows = FinExplain.header(m).map(h => {
      const note = [pick(h.note), /^[A-Z0-9]{8,12}$/.test(h.value) ? bicNote(h.value, member) : ""].filter(Boolean).join(" · ");
      return `<tr><th>${esc(pick(h.label))}</th><td><code>${esc(h.value)}</code></td><td class="muted">${esc(note)}</td></tr>`;
    });
    for (const [label, sub] of [["Block 3", m.b3], ["Block 5", m.b5]]) if (sub && sub.length)
      rows.push(`<tr><th>${label}</th><td colspan="2"><code>${esc(sub.map(s => s.tag ? `{${s.tag}:${s.value}}` : s.value).join(""))}</code></td></tr>`);
    return rows.length ? `<details class="hdr" open><summary>${esc(T("Header block 1/2"))}</summary><table class="kv">${rows.join("")}</table></details>` : "";
  }

  // Issues by first line of each field (a field spans f.lines.length lines).
  function issueLines(issues) {
    const by = new Map();
    for (const x of issues) { if (!by.has(x.line)) by.set(x.line, []); by.get(x.line).push(x); }
    return f => { const out = []; for (let k = 0; k < f.lines.length; k++) out.push(...(by.get(f.pos.line + k) || [])); return out; };
  }

  const FILTER_TAGS = new Set(["12", "20", "20C", "21", "22F", "22H", "25", "25D", "35B", "50K", "59", "70", "70D", "72", "95P", "95R", "97A"]);
  function fieldQueryOf(e) {
    const f = e.f;
    if (!FILTER_TAGS.has(f.tag)) return "";
    const first = (f.value || "").split("\n")[0].trim();
    if (!first || first.length > 60) return "";
    const val = f.tag === "35B" ? (first.split(/[/ ]/).filter(Boolean).pop() || first) : first;
    const key = f.qual ? `${f.tag}::${f.qual}` : f.tag;
    return /\s/.test(val) ? `${key}="${val.replace(/"/g, "")}"` : `${key}=${val}`;
  }

  function fieldRow(e, issuesOf) {
    const f = e.f, hits = issuesOf(f), lv = hits.some(x => x.level === "error") ? "lv-error" : hits.length ? "lv-warn" : "";
    const tag = e.key.includes("::") ? `:${e.key}` : `:${e.key}:`;
    const decoded = f.text !== f.value && f.text.trim() ? `<div class="fd">→ ${esc(f.text)}</div>` : "";
    const code = e.code ? ` — <b>${esc(pick(e.code))}</b>` : "";
    const tip = hits.map(x => `${x.line}:${x.col} ${T(x.msg, x.params)}`).join("\n");
    const fq = fieldQueryOf(e);
    const fBtn = fq ? `<button type="button" class="fr-q" data-act="filter-q" data-q="${esc(fq)}" title="${esc(T("Lọc các điện có {q}", { q: fq }))}">🔍</button>` : "";
    return `<div class="fr ${lv}" data-line="${f.pos.line}" data-col="${f.pos.col}"${tip ? ` title="${esc(tip)}"` : ""}><span class="ft">${esc(tag)}</span>` +
      `<div class="fr-main"><div class="fv">${esc(f.value)}${fBtn}</div>${decoded}<div class="fm">${esc(pick(e.mean))}${code}${e.fmt ? ` <span class="muted">${esc(e.fmt)}</span>` : ""}</div></div></div>`;
  }

  // Fields and sub-sequences of a node in source order; 16R/16S become the <details> of their sequence.
  function node(n, byField, issuesOf) {
    const before = (a, b) => a.line - b.line || a.col - b.col;
    const items = n.fields.filter(f => f.tag !== "16R" && f.tag !== "16S").map(f => ({ pos: f.pos, f })).concat(n.children.map(c => ({ pos: c.pos, c })));
    const body = items.sort((a, b) => before(a.pos, b.pos)).map(it => it.f ? (byField.get(it.f) ? fieldRow(byField.get(it.f), issuesOf) : "") : seq(it.c, byField, issuesOf)).join("");
    return body;
  }
  function seq(n, byField, issuesOf) {
    const mean = FinFormats.seq(n.name);
    return `<details class="seq" open><summary><code>16R ${esc(n.name)}</code> ${esc(pick(mean))}</summary><div class="seq-body">${node(n, byField, issuesOf)}</div></details>`;
  }

  function ackBox(m, msgs) {
    const a = m.ack || {}, nak = a.code ? FinExplain.nak(a.code) : null;
    const echo = a.echoIndex >= 0 && msgs[a.echoIndex] ? `<button data-act="go" data-i="${a.echoIndex}">→ ${esc(T("Điện gốc #{n}", { n: a.echoIndex + 1 }))}</button>` : `<span class="muted">${esc(T("Không có điện gốc đi kèm"))}</span>`;
    const st = a.status === "ACK" ? "good" : "bad";
    return `<div class="ackbox"><b class="${st}">${esc(a.status || "?")}</b>${a.code ? ` <code>${esc(a.code)}</code> ${esc(pick(nak))}` : ""}` +
      `${a.reason ? `<div>${esc(T("Lý do"))}: ${esc(a.reason)}</div>` : ""}${a.time ? `<div class="muted">${esc(a.time)}</div>` : ""}<div>${echo}</div></div>`;
  }

  const mtCode = t => (t.ack ? "ACK/NAK" : `MT${t.mt}${t.sub ? "." + t.sub : ""}`);

  function replyAction(m, ctx, idr) {
    if (m.kind === "ack") {
      if (m.ack && m.ack.status === "NAK" && m.ack.echoIndex >= 0 && FinReply.canResendNak(m, ctx.msgs[m.ack.echoIndex], ctx.tab)) {
        return `<button data-act="nak-resend" data-nak="${m.index}" data-echo="${m.ack.echoIndex}" class="nak-btn" title="${esc(T("Mở bản điện gốc trong chế độ Tạo điện để sửa và tạo lại"))}">✎ ${esc(T("Sửa và gửi lại"))}</button>`;
      }
      return "";
    }
    const out = [];
    if (m.ackIndex >= 0 && FinReply.canResendNak(ctx.msgs[m.ackIndex], m, ctx.tab)) {
      out.push(`<button data-act="nak-resend" data-nak="${m.ackIndex}" data-echo="${m.index}" class="nak-btn" title="${esc(T("Mở bản điện gốc trong chế độ Tạo điện để sửa và tạo lại"))}">✎ ${esc(T("Sửa và gửi lại"))}</button>`);
    }
    const opts = FinReply.options(m, ctx.tab, idr.type);
    if (opts.length === 1) {
      out.push(`<button data-act="reply" data-to="${esc(opts[0].to)}" class="reply-btn" title="${esc(T("Mở chế độ Tạo điện với các field điền sẵn từ điện này"))}">↪ ${esc(T("Tạo điện tiếp theo"))}</button>`);
    } else if (opts.length > 1) {
      const items = opts.map(o => `<button type="button" role="menuitem" data-act="reply" data-to="${esc(o.to)}"><code>${esc(mtCode(o.target))}</code><span>${esc(pick(o.target.name))}</span></button>`).join("");
      out.push(`<span class="reply-grp"><button type="button" data-act="reply-menu" class="reply-btn" aria-haspopup="menu" aria-expanded="false" title="${esc(T("Chọn loại điện tiếp theo để mở ở chế độ Tạo điện"))}">↪ ${esc(T("Tạo điện tiếp theo"))} ▾</button><div class="reply-menu" role="menu" hidden>${items}</div></span>`);
    }
    if (idr && idr.type && typeof FinScenarioData !== "undefined" && FinScenarioData.forStart(idr.type.id).length) {
      out.push(`<button data-act="scenario" data-start="${esc(idr.type.id)}" title="${esc(T("Sinh đủ luồng điện UAT từ điện này và tải file zip"))}">🎬 ${esc(T("Sinh cả luồng"))}</button>`);
    }
    return out.join("");
  }

  // ctx: { msg, chk, row, msgs, chainSize, member, tab }
  function render(el, ctx) {
    const m = ctx.msg;
    if (!m) { el.innerHTML = `<div class="empty">${esc(T("Chọn 1 điện trong danh sách để xem chi tiết."))}</div>`; return; }
    const idr = ctx.chk.identity, r = ctx.row, issues = ctx.chk.issues;
    const flags = [!r.sampled ? `<span class="flag warn" title="${esc(T("Loại điện dựng theo spec/code, chưa có điện thật để đối chiếu"))}">⚑ ${esc(T("chưa đối chiếu mẫu thật"))}</span>` : "",
      ctx.mine ? `<span class="flag">★ ${esc(T("điện của mình"))}</span>` : ""].join("");
    const acts = [replyAction(m, ctx, idr),
      idr.type && !idr.type.ack ? `<button data-act="edit-compose" title="${esc(T("Mở điện này trong chế độ Tạo điện để chỉnh sửa"))}">✎ ${esc(T("Mở trong Tạo điện"))}</button>` : "",
      typeof FinBondCalcLink !== "undefined" && FinBondCalcLink.canHandle(m, idr) ? `<button data-act="calc-bond" title="${esc(T("Mở Máy tính chứng khoán chuyên nghiệp để đối chiếu tiền thanh toán"))}">🧮 ${esc(T("Đối chiếu thanh toán"))}</button>` : "",
      ctx.chainSize > 1 ? `<button data-act="chain">🔗 ${esc(T("Lọc chuỗi ({n} điện)", { n: ctx.chainSize }))}</button>` : "",
      m.ackIndex >= 0 && ctx.msgs[m.ackIndex] ? `<button data-act="go" data-i="${m.ackIndex}">← ${esc(T("ACK/NAK #{n}", { n: m.ackIndex + 1 }))}</button>` : "",
      ctx.msgs.length >= 2 ? `<button data-act="diff">⇄ ${esc(T("So sánh với…"))}</button>` : "",
      idr.type ? `<button data-act="diff-sample" title="${esc(T("So sánh điện này với mẫu chuẩn trong catalog"))}">⇄ ${esc(T("So với mẫu"))}</button>` : "",
      `<button data-act="copy">📋 ${esc(T("Chép điện"))}</button>`,
      `<button data-act="copy-masked" title="${esc(T("Chép bản đã che tài khoản, tên, BIC thành viên để dán vào chat / ticket"))}">🔒 ${esc(T("Chép đã che"))}</button>`,
      `<button data-act="download-one" title="${esc(T("Tải riêng điện này thành file .fin (tôn trọng Che dữ liệu)"))}">⬇ .fin</button>`,
      `<span class="reply-grp explain-grp"><button type="button" data-act="explain-menu" aria-haspopup="menu" aria-expanded="false" title="${esc(T("Chép Markdown hoặc in / lưu PDF bản diễn giải field của điện này"))}">📄 ${esc(T("Diễn giải"))} ▾</button><div class="reply-menu" role="menu" hidden><button type="button" role="menuitem" data-act="explain-md"><span>${esc(T("Chép Markdown"))}</span></button><button type="button" role="menuitem" data-act="explain-print"><span>${esc(T("In / PDF"))}</span></button></div></span>`].join("");
    const idx = issues.length && typeof ctx.raw === "string" ? FinSplit.lineIndex(ctx.raw) : null;
    const list = issues.map((x, k) => {
      const fix = idx && FinQuickFix.edit(ctx.raw, x, idx) ? ` <button class="qfix" data-act="fix" data-k="${k}" title="${esc(T("Sửa nhanh lỗi này"))}">✎ ${esc(T("Sửa"))}</button>` : "";
      return `<li class="${x.level}" data-line="${x.line}" data-col="${x.col}" title="${esc(x.ruleId)}">${ICON[x.level] || "ℹ"} <span class="muted">${x.line}:${x.col}</span> ${esc(T(x.msg, x.params))}${fix}</li>`;
    }).join("");
    const byField = new Map(FinExplain.fields(m, idr.type).map(e => [e.f, e]));
    const tree = m.tree ? node(m.tree, byField, issueLines(issues)) : "";
    const seqCount = (tree.match(/<details class="seq"/g) || []).length;
    const seqCtrl = seqCount >= 2 ? `<div class="seq-ctrl"><button type="button" data-act="toggle-seqs" data-open="1">⊟ ${esc(T("Thu gọn tất cả sequence"))}</button></div>` : "";
    el.innerHTML =
      `<div class="dhead"><b>${esc(r.type)}</b><code>${esc(idr.head + (idr.sub ? "." + idr.sub : ""))}</code><span class="muted">#${r.n} · ${esc(T("dòng {n}", { n: m.pos.line }))}</span>${flags}</div>` +
      `<div class="purpose">${esc(FinExplain.summary(m, idr, I18n.lang))}</div>` +
      `<div class="dacts">${acts}</div>` + (m.kind === "ack" ? ackBox(m, ctx.msgs) : "") +
      (list ? `<ul class="issues">${list}</ul>` : `<div class="good">✔ ${esc(T("Không có lỗi hay cảnh báo."))}</div>`) +
      header(m, ctx.member) + (tree ? `${seqCtrl}<div class="tree">${tree}</div>` : "");
  }

  // Marks the line of pos in the input and scrolls there; the caret moves but focus stays put (the phone carousel must not jump).
  function revealAt(pos) {
    const ta = $("src"), pre = $("srcHl"), at = FinInput.viewOffset(pos);
    const end = ta.value.indexOf("\n", at), to = end < 0 ? ta.value.length : end;
    ta.setSelectionRange(at, Math.max(at, to));
    const cs = getComputedStyle(ta), lh = parseFloat(cs.lineHeight) || 19, padTop = parseFloat(cs.paddingTop) || 0;
    const y = padTop + (ta.value.slice(0, at).split("\n").length - 1) * lh;
    const x = (at - (ta.value.lastIndexOf("\n", at - 1) + 1)) * (parseFloat(cs.fontSize) || 12.5) * 0.55;
    ta.scrollTop = Math.max(0, y - ta.clientHeight / 3);
    ta.scrollLeft = x > ta.clientWidth * 0.7 ? x - ta.clientWidth / 3 : 0;
    pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft;
    pre.querySelectorAll(".hl-flag").forEach(e => e.remove());
    const flag = pre.appendChild(document.createElement("div"));
    flag.className = "hl-flag";
    flag.style.top = y + "px"; flag.style.height = lh + "px";
  }

  return { render, revealAt };
})();

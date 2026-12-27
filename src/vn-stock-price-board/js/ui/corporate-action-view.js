// "Sự kiện quyền" panel on the "Đang giữ" tab of the 💼 dialog: every proposal waits for the user's click; changes go through LedgerView.commit so they can be undone.
const CorpView = (() => {
  const NAME = { DIVIDEND: "Cổ tức tiền", STOCKDIV: "Cổ tức cổ phiếu", KINDDIV: "Cổ phiếu thưởng", ISSUE: "Quyền mua" };
  const CASH = "DIV_CASH", RIGHTS = "RIGHTS";
  let typed = {}, acted = false;
  const e = s => Dom.esc(s ?? "");
  const dmy = TradeInput.dmy, num = v => Fmt.en(v, v % 1 ? 2 : 0), today = () => QuoteModel.vnIso();
  const btn = (a, label, x = {}, cls = "") => `<button data-ca="${a}"${x.id ? ` data-id="${e(x.id)}"` : ""}${x.s ? ` data-s="${e(x.s)}"` : ""}${x.off ? " disabled" : ""}${cls ? ` class="${cls}"` : ""}>${e(label)}</button>`;
  const box = (k, id, value, label, attr) => `<label><span>${e(label)}</span><input data-c="${k}" data-id="${e(id)}" value="${e(value)}" autocomplete="off" ${attr}></label>`;
  const own = ev => typed[ev.id] ||= { qty: "", price: ev.price ? String(ev.price / 1000) : "" };

  function title(ev) {
    const v = ev.kind === CASH ? (ev.value ? T("{n} đ/CP", { n: num(ev.value) }) : "") : ev.value ? `100:${Fmt.en(ev.value, 3).replace(/\.?0+$/, "")}` : "";
    const term = ev.kind === CASH && ev.year ? (ev.period ? T("đợt {p}/{y}", { p: ev.period, y: ev.year }) : T("năm {y}", { y: ev.year })) : "";
    return `<b>${e(ev.sym)}</b> · ${e([T(NAME[ev.type]), v, term].filter(Boolean).join(" · "))} <span class="muted">· ${e(T("GDKHQ {d}", { d: dmy(ev.date) }))}</span>`;
  }

  // Quantity and cost price now → after this event, on today's holding.
  function effect(it, all) {
    const { ev, held, qty, frac } = it;
    if (it.blocked) return T("Tính được sau khi bạn xử lý sự kiện chia cổ phiếu trước đó của mã này.");
    if (it.manual) return T("VNDirect không ghi tỷ lệ — bấm Sửa số để nhập tay.");
    if (ev.kind === RIGHTS) return T("Hưởng quyền {h} CP → được mua tối đa {q} CP.", { h: Fmt.en(held), q: Fmt.en(qty) }) + (ev.due ? " " + T("Hạn nộp tiền {d}.", { d: dmy(ev.due) }) : "");
    const x = CorpAction.toEntry(ev, held, today());
    if (!x) return "";
    if (ev.kind === CASH) return T("Hưởng quyền {h} CP → nhận {n} đ sau thuế 5%; giá vốn không đổi.", { h: Fmt.en(held), n: Fmt.en(x.qty * x.price * 1000 - x.tax) }) + (ev.pay ? " " + T("Ngày trả {d}.", { d: dmy(ev.pay) }) : "");
    const mine = all.filter(y => y.sym === ev.sym), a = Ledger.replay(mine)[ev.sym], b = Ledger.replay([...mine, x])[ev.sym];
    return T("Hưởng quyền {h} CP → thêm {q} CP.", { h: Fmt.en(held), q: Fmt.en(qty) }) + (frac ? " " + T("Phần lẻ {f} CP không ghi.", { f: Fmt.en(frac, 2) }) : "")
      + (a.qty ? " " + T("Đang giữ {a} → {b} CP, giá vốn {c} → {d}.", { a: Fmt.en(a.qty), b: Fmt.en(b.qty), c: Fmt.price(a.avgCost), d: Fmt.price(b.avgCost) }) : "");
  }

  function itemHtml(it, all) {
    const { ev } = it, rights = ev.kind === RIGHTS, o = rights ? own(ev) : null;
    const warn = it.twin ? T("Sổ đã có dòng {t} ngày {d} — có thể chính là sự kiện này.", { t: LedgerView.label(ev.kind), d: dmy(it.twin.date) }) : it.dup ? T("VNDirect ghi sự kiện này hai lần giống hệt nhau — thường chỉ áp dụng một lần.") : "";
    return `<li data-ev="${e(ev.id)}"><div>${title(ev)}</div><div class="ca-eff">${e(effect(it, all))}</div>${warn ? `<div class="ca-warn">⚠ ${e(warn)}</div>` : ""}<div class="ca-go">`
      + (rights && !it.blocked && !it.manual ? box("qty", ev.id, o.qty, T("Số CP đăng ký mua"), `type="number" min="1" max="${it.qty}" step="1" inputmode="numeric"`) + box("price", ev.id, o.price, T("Giá (nghìn đ)"), `type="number" min="0" step="any" inputmode="decimal"`) : "")
      + (it.twin ? btn("same", T("Đúng, đã ghi rồi"), { id: ev.id }, "main") : "")
      + (it.manual ? "" : btn("apply", rights ? T("Ghi quyền mua") : T("Áp dụng"), { id: ev.id, off: it.blocked }, it.twin ? "" : "main"))
      + ((rights && !it.manual) || it.blocked ? "" : btn("form", T("Sửa số"), { id: ev.id })) + btn("skip", rights ? T("Không mua") : T("Bỏ qua sự kiện"), { id: ev.id }) + `</div></li>`;
  }

  function askHtml(sym) {
    const n = CorpStore.inYear(sym);
    return `<li data-ask="${e(sym)}"><div>${e(T("{s}: số dư đầu chưa có ngày mua nên chưa biết sự kiện nào được hưởng.", { s: sym }))}${n ? ` <span class="muted">${e(T("12 tháng qua mã này có {n} sự kiện.", { n }))}</span>` : ""}</div><div class="ca-go">`
      + box("since", sym, typed[sym] || "", T("Ngày mua (dd/mm/yyyy)"), `type="text" inputmode="numeric" placeholder="dd/mm/yyyy"`) + btn("dated", T("Lưu ngày mua"), { s: sym }, "main") + btn("fromNow", T("Chỉ xét sự kiện từ hôm nay"), { s: sym }) + `</div></li>`;
  }

  function changedHtml(c) {
    const why = c.api ? T("VNDirect đã sửa sự kiện này sau khi bạn áp dụng.") : T("Số CP hưởng quyền trong sổ đã đổi từ {a} thành {b}.", { a: Fmt.en(c.was), b: Fmt.en(c.held) });
    return `<li data-ev="${e(c.ev.id)}"><div>${title(c.ev)}</div><div class="ca-warn">⚠ ${e(why)}</div><div class="ca-go">`
      + (c.ev.kind === RIGHTS || !c.ev.value ? "" : btn("redo", T("Tính lại"), { id: c.ev.id }, "main")) + btn("keep", T("Giữ số đã ghi"), { id: c.ev.id }) + `</div></li>`;
  }

  function html() {
    const p = CorpStore.pending(), all = LedgerStore.all(), n = CorpStore.count(), bulk = p.items.filter(x => x.bulk).length, failed = CorpStore.state() === "error";
    if (!n && !p.hidden && !failed && !acted) return "";
    const list = [...p.changed.map(changedHtml), ...p.ask.map(askHtml), ...p.items.map(x => itemHtml(x, all))].join("");
    return `<section class="ca-box${n ? " on" : ""}" aria-label="${e(T("Sự kiện quyền"))}"><div class="ca-head"><b>${e(n ? T("{n} sự kiện quyền chờ xác nhận", { n }) : T("Không còn sự kiện quyền nào chờ xác nhận"))}</b>`
      + (bulk > 1 ? btn("all", T("Áp dụng {n} sự kiện cổ tức", { n: bulk })) : "") + (p.ask.length > 1 ? btn("allFromNow", T("Mọi mã: chỉ xét từ hôm nay")) : "")
      + (acted && LedgerView.canUndo() ? `<button data-lg="undo">↶ ${e(T("Hoàn tác"))}</button>` : "")
      + (p.hidden ? btn("unskip", T("Hiện lại {n} sự kiện đã bỏ qua", { n: p.hidden })) : "") + `</div>`
      + (failed ? `<p class="bad">${e(T("Không tải được sự kiện quyền từ VNDirect."))} ${btn("retry", T("Thử lại"))}</p>` : "")
      + (list ? `<ul>${list}</ul>` : "") + `</section>`;
  }

  // Runs a ledger change with undo: rows that disappear or differ are the ones to restore.
  function commit(change, sym, done, params) {
    const before = LedgerStore.all(), after = change(before), next = new Map(after.map(x => [x.id, x])), had = new Set(before.map(x => x.id));
    const removed = before.map((x, i) => ({ e: x, i })).filter(r => next.get(r.e.id) !== r.e), added = after.filter(x => !had.has(x.id)).map(x => x.id);
    if (!removed.length && !added.length) { PortfolioDlg.tell("warn", "Sổ không thay đổi — sự kiện này có thể vừa được xử lý ở tab khác."); return; }
    acted = true;
    if (!LedgerView.commit(change, { added, removed }, sym)) PortfolioDlg.tell("good", done, params);
  }

  function apply(it) {
    const { ev } = it, o = {};
    if (ev.kind === RIGHTS) {
      const t = own(ev), qty = +t.qty, price = parseFloat(t.price);
      if (!Number.isSafeInteger(qty) || qty < 1 || qty > it.qty) { PortfolioDlg.tell("bad", "Nhập số CP đăng ký mua từ 1 đến {n}.", { n: Fmt.en(it.qty) }); return; }
      if (!(price > 0)) { PortfolioDlg.tell("bad", "Giá phải lớn hơn 0"); return; }
      o[ev.id] = { qty, price };
    }
    commit(es => CorpAction.apply(es, [ev], today(), o), ev.sym, "✔ Đã ghi {t} của {s} vào sổ.", { t: T(NAME[ev.type]), s: ev.sym });
  }

  // Undated opening balances of the tickers get a purchase date, or a day before which events are ignored.
  const stamp = (syms, x) => es => es.map(y => syms.includes(y.sym) && y.type === "OPEN" && !y.date ? { ...y, ...x } : y);
  const fromNow = syms => commit(stamp(syms, { since: today() }), syms[0], "✔ Từ nay chỉ xét sự kiện quyền từ hôm nay trở đi.");
  function dated(sym) {
    const date = TradeInput.date(typed[sym]);
    if (!date) { PortfolioDlg.tell("bad", "Ngày không hợp lệ (dd/mm/yyyy)"); return; }
    if (date > today()) { PortfolioDlg.tell("bad", "Ngày nằm trong tương lai"); return; }
    commit(stamp([sym], { date, since: undefined }), sym, "✔ Đã lưu ngày mua của {s}.", { s: sym });
  }

  function act(b) {
    const a = b.dataset.ca, id = b.dataset.id, sym = b.dataset.s, p = CorpStore.pending(), it = p.items.find(x => x.ev.id === id), c = p.changed.find(x => x.ev.id === id);
    if (a === "apply" && it && !it.blocked) apply(it);
    else if (a === "all") { const evs = p.items.filter(x => x.bulk).map(x => x.ev); commit(es => CorpAction.apply(es, evs, today()), evs[0]?.sym, "✔ Đã ghi {n} sự kiện vào sổ.", { n: evs.length }); }
    else if (a === "same" && it?.twin) commit(es => CorpAction.accept(es, it.ev, it.twin.id), it.ev.sym, "✔ Đã gắn sự kiện với dòng có sẵn trong sổ.");
    else if (a === "form" && it) {
      const { ev, held, qty } = it;
      LedgerView.draftFrom({ type: ev.kind, sym: ev.sym, date: dmy(ev.date), qty: qty || "", price: ev.kind === CASH ? ev.value || "" : ev.price / 1000 || "", link: { type: ev.kind, sym: ev.sym, id: CorpAction.entryId(ev), ...CorpAction.link(ev, held), wait: CorpAction.waits(ev, today()) } });
      PortfolioDlg.show("ledger"); $("toolDlg").querySelector("[data-f=qty]")?.focus(); return;
    }
    else if (a === "skip" && it) { if (CorpStore.skip(id)) PortfolioDlg.tell("muted", "Đã bỏ qua 1 sự kiện của {s}.", { s: it.ev.sym }); else PortfolioDlg.fail("storage"); }
    else if (a === "unskip") CorpStore.unskip();
    else if (a === "redo" && c) commit(es => CorpAction.redo(es, c.ev, today()), c.ev.sym, "✔ Đã tính lại {t} của {s}.", { t: T(NAME[c.ev.type]), s: c.ev.sym });
    else if (a === "keep" && c) commit(es => CorpAction.accept(es, c.ev, c.entry.id), c.ev.sym, "✔ Giữ nguyên số đã ghi.");
    else if (a === "dated") dated(sym);
    else if (a === "fromNow") fromNow([sym]);
    else if (a === "allFromNow") fromNow(p.ask);
    else if (a === "arrived") commit(es => es.map(x => { if (x.sym !== sym || !x.wait) return x; const { wait, ...rest } = x; return rest; }), sym, "✔ Đã ghi nhận CP của {s} về tài khoản.", { s: sym });
    else if (a === "retry") CorpStore.load();
    PortfolioDlg.render();
  }

  function onInput(el) {
    const k = el.dataset.c, id = el.dataset.id;
    if (k === "since") {
      if (/^(\d{2}|\d{2}\/\d{2})$/.test(el.value) && el.value.length > (typed[id] || "").length) el.value += "/";
      el.value = el.value.replace(/\/{2,}/g, "/");
      typed[id] = el.value;
    } else (typed[id] ||= { qty: "", price: "" })[k] = el.value;
  }
  const enter = el => el.closest("li")?.querySelector("[data-ca=apply], [data-ca=dated]") || null;
  const tag = sym => CorpStore.pending().unadjusted.has(sym) ? `<div class="ca-warn">⚠ ${e(T("chưa điều chỉnh quyền"))}</div>` : "";
  const opened = () => { acted = false; CorpStore.ensure(); };

  return { html, act, onInput, enter, tag, opened };
})();

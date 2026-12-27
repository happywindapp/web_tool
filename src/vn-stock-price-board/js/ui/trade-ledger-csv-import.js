// CSV import step inside "Sổ lệnh": paste or pick a file → per-row preview (ok / duplicate / error) → write all valid rows at once.
const LedgerImport = (() => {
  const SHOW = 300;
  let text = "", unit = "auto", skipDup = true, replaceOpen = false;
  const e = s => Dom.esc(s ?? "");
  const NAME = { date: "Ngày GD", type: "Loại", sym: "Mã", qty: "Số lượng", price: "Giá" };
  const reset = () => { text = ""; unit = "auto"; skipDup = true; replaceOpen = false; };

  function result() {
    const p = TradeCsv.parse(text, { unit, today: QuoteModel.vnIso(), feePct: LedgerView.feePct() });
    const all = LedgerStore.all(), opens = TradeCsv.overlaps(all, p.rows), drop = new Set(replaceOpen ? opens.map(x => x.id) : []);
    return { ...p, ...TradeCsv.check(all, p.rows, skipDup, drop), opens, drop, all };
  }

  function previewHtml() {
    if (!text.trim()) return "";
    const r = result();
    if (r.missing.length) return `<p class="bad pad">${e(T("Không tìm thấy cột: {c}. Cần đủ Ngày GD, Loại (Mua/Bán), Mã, Số lượng, Giá.", { c: r.missing.map(k => T(NAME[k])).join(", ") }))}</p>`;
    const bad = r.rows.filter(x => x.err).length, dup = r.rows.filter(x => x.dup && !x.err).length;
    const status = x => x.err ? `<td class="bad">✕ ${e(T(x.err))}</td>` : x.dup ? `<td class="warn">${e(T("Đã có trong sổ"))}</td>` : `<td class="good">✔</td>`;
    const row = x => x.entry ? `<tr class="${x.err || (x.dup && skipDup) ? "off" : ""}"><td>${x.line}</td>${status(x)}<td>${e(TradeInput.dmy(x.entry.date) || "–")}</td><td>${e(LedgerView.label(x.entry.type))}</td><td><b>${e(x.entry.sym)}</b></td>`
      + `<td>${Fmt.en(x.entry.qty)}</td><td>${Fmt.en(x.entry.price, 3)}</td><td>${Fmt.en(x.entry.fee)}</td><td>${Fmt.en(x.entry.tax)}</td></tr>`
      : `<tr class="off"><td>${x.line}</td>${status(x)}<td colspan="7" class="lg-raw">${e(x.text.slice(0, 160))}</td></tr>`;
    const th = ["Dòng", "Kết quả", "Ngày GD", "Loại", "Mã", "SL", "Giá (nghìn đ)", "Phí (đ)", "Thuế (đ)"].map(h => `<th>${e(T(h))}</th>`).join("");
    return `<p class="pad">${e(T("{ok} dòng sẽ ghi · {dup} dòng đã có · {bad} dòng lỗi · giá trong file đang hiểu là {u}.", { ok: r.entries.length, dup, bad, u: r.unit === "d" ? T("đồng") : T("nghìn đồng") }))}</p>`
      + (r.unsure ? `<p class="warn pad">${e(T("Không chắc giá trong file tính bằng đồng hay nghìn đồng — kiểm cột Giá bên dưới và chọn lại đơn vị nếu sai."))}</p>` : "")
      + (r.opens.length ? `<p class="warn pad">${e(T("File có lệnh mua của {list}, trong khi sổ đang có số dư đầu của các mã này — giữ cả hai có thể tính trùng số CP.", { list: r.opens.map(x => x.sym).join(", ") }))}`
        + ` <label class="chk"><input type="checkbox" data-i="open"${replaceOpen ? " checked" : ""}>${e(T("Thay số dư đầu bằng lệnh trong file"))}</label></p>` : "")
      + (r.breaks ? `<p class="bad pad">${e(T("Các lệnh bán trong file làm lệnh đã có trong sổ bị bán quá số đang giữ — chưa thể ghi. Kiểm lại lệnh mua còn thiếu."))}</p>` : "")
      + `<div class="cbar"><button class="main" data-lg="importSave"${r.entries.length && !r.breaks ? "" : " disabled"}>${e(T("Ghi {n} lệnh vào sổ", { n: r.entries.length }))}</button></div>`
      + `<div class="fscroll"><table class="dtable lg-table"><thead><tr>${th}</tr></thead><tbody>${[...r.rows].sort((a, b) => !!b.err - !!a.err || a.line - b.line).slice(0, SHOW).map(row).join("")}</tbody></table></div>`
      + (r.rows.length > SHOW ? `<p class="muted pad">${e(T("Chỉ hiện {n} dòng (dòng lỗi xếp trước); mọi dòng hợp lệ vẫn được ghi.", { n: SHOW }))}</p>` : "");
  }

  function html() {
    const opt = (v, l) => `<option value="${v}"${v === unit ? " selected" : ""}>${e(l)}</option>`;
    return `<div class="cbar"><button data-lg="importClose">← ${e(T("Về sổ lệnh"))}</button><label class="btn">⬆ ${e(T("Chọn file CSV"))}<input type="file" data-i="file" accept=".csv,.tsv,.txt,text/csv,text/plain"></label>`
      + `<label class="chk">${e(T("Đơn vị giá"))} <select data-i="unit">${opt("auto", T("Tự nhận"))}${opt("k", T("nghìn đồng"))}${opt("d", T("đồng"))}</select></label>`
      + `<label class="chk"><input type="checkbox" data-i="dup"${skipDup ? " checked" : ""}>${e(T("Bỏ qua dòng đã có trong sổ"))}</label></div>`
      + `<p class="muted pad">${e(T("Dán bảng từ Excel / sao kê hoặc chọn file CSV có các cột: Ngày GD, Loại (Mua/Bán), Mã, Số lượng, Giá, Phí, Thuế. Thiếu Phí / Thuế thì dùng mức mặc định. File chỉ đọc trong trình duyệt."))}</p>`
      + `<div class="pad"><textarea data-i="text" rows="5" spellcheck="false" aria-label="${e(T("Nội dung CSV"))}">${e(text)}</textarea></div><div id="lgPreview">${previewHtml()}</div>`;
  }

  const redraw = () => { const box = $("lgPreview"); if (box) box.innerHTML = previewHtml(); };
  const redrawSoon = Dom.debounce(redraw, 250);
  function onInput(el) { if (el.dataset.i === "text") { text = el.value; redrawSoon(); } }
  function onChange(el) {
    const k = el.dataset.i;
    if (k === "unit") { unit = el.value; redraw(); }
    if (k === "open") { replaceOpen = el.checked; redraw(); $("lgPreview").querySelector("[data-i=open]")?.focus(); }
    if (k === "dup") { skipDup = el.checked; redraw(); }
    if (k !== "file" || !el.files[0]) return;
    Dom.readFile(el.files[0], (name, t) => {
      if (t == null) { PortfolioDlg.tell("bad", "Không đọc được file."); } else text = t;
      PortfolioDlg.render();
    });
  }

  function act(a) {
    if (a !== "importSave") return false;
    const r = result();
    if (!r.entries.length || r.breaks) { redraw(); return true; }
    const code = LedgerView.commit(es => [...es.filter(x => !r.drop.has(x.id)), ...r.entries], { added: r.entries.map(x => x.id), removed: r.all.map((x, i) => ({ e: x, i })).filter(x => r.drop.has(x.e.id)) }, T("các mã trong file"));
    if (!code || code === "storage") { Watch.add(Portfolio.symbols()); if (!code) PortfolioDlg.tell("good", "✔ Đã ghi {n} lệnh vào sổ. Bấm ↶ Hoàn tác nếu nhập nhầm.", { n: r.entries.length }); reset(); LedgerView.closeImport(); }
    PortfolioDlg.render();
    return true;
  }

  return { html, act, onInput, onChange, reset };
})();

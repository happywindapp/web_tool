// Exchange CSV import dialog: drop/paste CSV (local only), 8-select column mapping with saved header signatures, preview + daily price fetch, before/after WAC impact, and undo state.
const TxCsvImport = (() => {
  const MAP_META = [
    ["time", "Thời gian", true], ["pair", "Cặp giao dịch", true], ["side", "Chiều (Mua/Bán)", true],
    ["qty", "Số lượng", false], ["price", "Giá", false], ["total", "Tổng giá trị", false],
    ["fee", "Phí", false], ["feeCoin", "Đơn vị phí", false],
  ];
  const CAP_LIST = 100, DAY_MS = 86400e3;
  const e = s => Dom.esc(s ?? "");
  let rawText = "", fileName = "", parsed = null, map = {}, guessedStatus = null, useStatus = true;
  let utc = true, dateFormat = "", decimal = "", mergeFills = true, savedHit = false;
  let prices = new Map(), priceState = "idle", priceText = "", priceMissing = [], feeZeroOk = false, lastFetchKey = "";
  let fetchSeq = 0, pasteTimer = 0, lastImport = null, lastResult = null, onBack = null;

  function resetDraft() {
    fetchSeq++;
    clearTimeout(pasteTimer);
    rawText = ""; fileName = ""; parsed = null; map = {}; guessedStatus = null; useStatus = true;
    utc = true; dateFormat = ""; decimal = ""; mergeFills = true; savedHit = false;
    prices = new Map(); priceState = "idle"; priceText = ""; priceMissing = []; feeZeroOk = false; lastFetchKey = "";
    lastResult = null;
  }

  function applyText(text, name = "") {
    rawText = String(text ?? "");
    fileName = name;
    prices = new Map(); priceState = "idle"; priceText = ""; priceMissing = []; feeZeroOk = false; lastFetchKey = "";
    fetchSeq++;
    if (!rawText.trim()) { parsed = null; map = {}; guessedStatus = null; savedHit = false; lastResult = null; render(); return; }
    parsed = TxCsv.parse(rawText);
    if (!parsed.header.length || !parsed.rows.length) {
      map = {}; guessedStatus = null; savedHit = false; lastResult = null; render(); return;
    }
    const g = TxCsv.guess(parsed.header);
    guessedStatus = g.status;
    useStatus = g.status != null;
    const saved = TxCsvHelp.findHeaderMap(Prefs.get("txCsv.map", []), parsed.header);
    if (saved) {
      map = { ...saved.map };
      utc = saved.utc;
      dateFormat = saved.dateFormat;
      decimal = saved.decimal;
      savedHit = true;
    } else {
      map = {};
      for (const [k] of MAP_META) map[k] = g[k] ?? null;
      utc = g.utc;
      dateFormat = "";
      decimal = "";
      savedHit = false;
    }
    render();
    maybeAutoFetch();
  }

  function compute() {
    if (!parsed || !parsed.header.length || !parsed.rows.length) return null;
    const miss = TxCsvHelp.requiredMissing(map);
    if (miss.length) return { miss, txs: [], rawCount: 0, rejected: [], warnings: [], needPrice: [], duplicate: 0, fresh: [], accepted: [], overflow: 0, toAdd: 0, impact: [] };
    const runMap = { ...map, status: useStatus ? guessedStatus : null };
    const res = TxCsv.toTxs(parsed.rows, runMap, { utc, dateFormat: dateFormat || undefined, decimal: decimal || undefined, filledQty: TxCsv.isFilledHeader(parsed.header[map.qty]), mergeFills, delim: parsed.delim, lines: parsed.lines, prices });
    const existing = TxLog.all();
    const ded = TxCsvHelp.countDuplicates(existing, res.txs, TxLog.MAX);
    const impact = TxCsvHelp.computeImpact(existing, ded.accepted);
    return { miss: [], ...res, ...ded, impact };
  }

  function needKey(needPrice) {
    return TxCsvHelp.groupNeedPrices(needPrice).map(g => `${g.coin}|${g.minDay}|${g.maxDay}`).join(";");
  }

  function maybeAutoFetch() {
    const r = compute();
    if (!r || !r.needPrice.length) return;
    const k = needKey(r.needPrice);
    if (k && k !== lastFetchKey && priceState !== "loading") fetchPrices(r.needPrice);
  }

  async function fetchPrices(needList) {
    const groups = TxCsvHelp.groupNeedPrices(needList);
    if (!groups.length) return;
    const my = ++fetchSeq;
    lastFetchKey = needKey(needList);
    priceState = "loading"; priceMissing = []; feeZeroOk = false;
    const failed = [], noPair = [];
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (my !== fetchSeq) return;
      priceText = T("Đang tải giá ngày cho {i}/{n} coin ({c})…", { i: i + 1, n: groups.length, c: g.coin });
      updateDynamic();
      const pair = Coins.pair(g.coin);
      if (!pair) { noPair.push(g.coin); continue; }
      try {
        const minMs = Date.parse(g.minDay + "T00:00:00Z");
        const daysAgo = Math.ceil((Date.now() - minMs) / DAY_MS) + 2;
        const limit = Math.min(5000, Math.max(2, Number.isFinite(daysAgo) ? daysAgo : 30));
        const bars = await Spot.klines(pair, "1d", limit);
        if (my !== fetchSeq) return;
        const mapObj = TxCsvHelp.extractDailyPrices(g.coin, bars, Spot.TZ);
        for (const [k, v] of Object.entries(mapObj)) prices.set(k, v);
      } catch (err) {
        if (my !== fetchSeq) return;
        console.warn("TxCsvImport.fetchPrices - fail", g.coin, err.message);
        failed.push(g.coin);
      }
    }
    if (my !== fetchSeq) return;
    priceMissing = [...failed, ...noPair];
    if (failed.length || noPair.length) {
      priceState = "error";
      const parts = [];
      if (failed.length) parts.push(T("Lỗi tải giá ({list}). Phí thiếu giá có thể tạm tính = 0 sau khi xác nhận; cặp coin–coin thiếu giá sẽ không được nhập.", { list: failed.join(", ") }));
      if (noPair.length) parts.push(T("Chưa có cặp USDT trên Binance: {list}", { list: noPair.join(", ") }));
      priceText = parts.join(" ");
    } else {
      priceState = "done";
      priceText = T("Đã tải giá ngày cho {n} coin.", { n: groups.length });
    }
    updateDynamic();
  }

  function mapHtml() {
    if (!parsed || !parsed.header.length || !parsed.rows.length) return "";
    const miss = new Set(TxCsvHelp.requiredMissing(map));
    const opts = sel => `<option value="">${e(T("— Bỏ qua —"))}</option>` + parsed.header.map((h, i) => `<option value="${i}"${sel === i ? " selected" : ""}>${e(h || `#${i + 1}`)}</option>`).join("");
    const fields = MAP_META.map(([k, lbl, req]) => {
      const bad = miss.has(k);
      const star = req || bad ? " *" : "";
      return `<label class="${bad ? "csv-req-miss" : ""}" data-csv-lbl="${k}"><span>${e(T(lbl))}${star}</span><select data-csv-map="${k}">${opts(map[k])}</select></label>`;
    }).join("");
    const statusCol = guessedStatus != null ? (parsed.header[guessedStatus] || `#${guessedStatus + 1}`) : "";
    return `<section class="csv-sec"><div class="csv-sec-h"><b>${e(T("1. Ghép cột"))}</b>${savedHit ? `<span class="badge">${e(T("Đã nhớ cách ghép cột cho file này."))}</span>` : ""}</div>`
      + `<div class="csv-map-grid">${fields}</div>`
      + `<div class="csv-opts"><label class="opt-sel">${e(T("Múi giờ trong file"))}<select id="csvTz"><option value="utc"${utc ? " selected" : ""}>UTC</option><option value="local"${!utc ? " selected" : ""}>${e(T("Giờ máy (Local)"))}</option></select></label>`
      + `<label class="opt-sel">${e(T("Định dạng ngày"))}<select id="csvDf"><option value=""${!dateFormat ? " selected" : ""}>${e(T("Tự nhận (báo nếu mơ hồ)"))}</option><option value="DMY"${dateFormat === "DMY" ? " selected" : ""}>dd/mm/yyyy</option><option value="MDY"${dateFormat === "MDY" ? " selected" : ""}>mm/dd/yyyy</option></select></label>`
      + `<label class="opt-sel">${e(T("Dấu thập phân"))}<select id="csvDec"><option value=""${!decimal ? " selected" : ""}>${e(T("Tự nhận (báo nếu mơ hồ)"))}</option><option value="."${decimal === "." ? " selected" : ""}>1,234.56</option><option value=","${decimal === "," ? " selected" : ""}>1.234,56</option></select></label>`
      + `<label class="chk"><input type="checkbox" id="csvMerge"${mergeFills ? " checked" : ""}>${e(T("Gộp khớp lẻ liên tiếp cùng phút"))}</label>`
      + (guessedStatus != null ? `<label class="chk"><input type="checkbox" id="csvStatus"${useStatus ? " checked" : ""}>${e(T("Lọc trạng thái lệnh (cột: {c})", { c: statusCol }))}</label>` : "")
      + `</div></section>`;
  }

  function priceBarHtml(r) {
    if (!r) return "";
    const showFeeConfirm = r.warnings.length > 0 && priceState !== "loading";
    if (!r.needPrice.length && priceState === "idle" && !showFeeConfirm) return "";
    const nCoins = TxCsvHelp.groupNeedPrices(r.needPrice).length;
    const isWarn = priceState === "error" || showFeeConfirm;
    let body = "";
    if (priceState === "loading") body = `<span>${e(priceText)}</span>`;
    else if (priceState === "error") body = `<span>${e(priceText)}</span><button type="button" data-csv="fetchPrices">${e(T("Thử lại tải giá"))}</button>`;
    else if (priceState === "done" && !r.needPrice.length) body = `<span class="good">${e(priceText)}</span>`;
    else if (r.needPrice.length) body = `<span>${e(T("Cần tải giá ngày Binance (UTC) để quy đổi phí hoặc cặp coin–coin."))}</span><button type="button" data-csv="fetchPrices">${e(T("Tải giá ngày ({n} coin)", { n: nCoins }))}</button>`;
    if (showFeeConfirm) body += `<label class="chk"><input type="checkbox" id="csvFeeZero"${feeZeroOk ? " checked" : ""}>${e(T("Xác nhận tạm tính phí = 0 cho {n} dòng thiếu giá coin phí", { n: r.warnings.length }))}</label>`;
    return `<div class="csv-price-bar${isWarn ? " warn" : ""}">${body}</div>`;
  }

  function listHtml(items) {
    const shown = items.slice(0, CAP_LIST).map(x => `<li>${e(T("Dòng {l}: {r}", { l: x.line, r: T(x.reason, x.params) }))}</li>`).join("");
    const more = items.length > CAP_LIST ? `<li class="muted">${e(T("… và {n} dòng nữa.", { n: items.length - CAP_LIST }))}</li>` : "";
    return `<ul class="csv-list">${shown}${more}</ul>`;
  }

  function previewHtml(r) {
    if (!parsed) return "";
    if (!parsed.header.length || !parsed.rows.length) return `<section class="csv-sec"><p class="csv-note warn">${e(T("Không thấy dòng tiêu đề và dữ liệu hợp lệ trong CSV."))}</p></section>`;
    if (r.miss.length) {
      const names = r.miss.map(k => T(MAP_META.find(x => x[0] === k)?.[1] || k)).join(", ");
      return `<section class="csv-sec"><div class="csv-sec-h"><b>${e(T("2. Xem trước"))}</b></div><p class="csv-note warn">${e(T("Chưa ghép đủ cột bắt buộc (đã tô đỏ): {list}.", { list: names }))}</p></section>`;
    }
    const stat = T("{n} lệnh · {g} sau gộp · {d} trùng · {x} bị từ chối", { n: r.rawCount, g: r.txs.length, d: r.duplicate, x: r.rejected.length });
    const rows = r.txs.slice(0, 20).map(t => `<tr><td class="muted">${e(TxCsvHelp.fmtDmy(t.time, t.dateOnly))}</td><td><b>${e(t.sym)}</b></td>`
      + `<td class="${t.side === "buy" ? "up" : "down"}">${e(t.side === "buy" ? T("Mua") : T("Bán"))}</td>`
      + `<td>${e(Fmt.qty(t.qty))}</td><td>${e(Fmt.money(t.price))}</td><td class="muted">${e(Fmt.money(t.fee))}</td><td class="muted">${e(t.note)}</td></tr>`).join("");
    const tbl = r.txs.length
      ? `<p class="csv-note">${e(T("Hiển thị 20 / {n} lệnh đầu tiên sau khi xử lý.", { n: r.txs.length }))}</p><div class="csv-scroll"><table class="dtable"><thead><tr><th>${e(T("Ngày"))}</th><th>Coin</th><th>${e(T("Loại"))}</th><th>${e(T("Số lượng"))}</th><th>${e(T("Giá"))}</th><th>${e(T("Phí"))}</th><th>${e(T("Cặp / Ghi chú"))}</th></tr></thead><tbody>${rows}</tbody></table></div>`
      : `<p class="csv-note">${e(T("Không có lệnh hợp lệ để xem trước."))}</p>`;
    return `<section class="csv-sec"><div class="csv-sec-h"><b>${e(T("2. Xem trước"))}</b></div>`
      + `<p class="csv-stat">${e(stat)}</p>` + priceBarHtml(r)
      + (r.overflow > 0 ? `<p class="csv-note warn">${e(T("Cảnh báo: vượt trần {m} lệnh, sẽ bỏ qua {n} lệnh.", { m: TxLog.MAX, n: r.overflow }))}</p>` : "")
      + tbl
      + (r.warnings.length ? `<details class="csv-rej"><summary>${e(T("Cảnh báo phí ({n})", { n: r.warnings.length }))}</summary>${listHtml(r.warnings)}</details>` : "")
      + (r.rejected.length ? `<details class="csv-rej"><summary>${e(T("Dòng bị từ chối ({n})", { n: r.rejected.length }))}</summary>${listHtml(r.rejected)}</details>` : "")
      + `</section>`;
  }

  function impactHtml(r) {
    if (!parsed || !parsed.rows.length || !r || r.miss.length) return "";
    const over = r.impact.filter(x => x.afterOver > 0);
    const body = r.impact.length
      ? `<div class="csv-scroll"><table class="dtable"><thead><tr><th>Coin</th><th>${e(T("Số còn giữ (trước → sau)"))}</th><th>${e(T("Giá vốn WAC (trước → sau)"))}</th><th>${e(T("Trạng thái"))}</th></tr></thead><tbody>`
        + r.impact.map(x => `<tr><td><b>${e(x.sym)}</b></td><td>${e(Fmt.qty(x.beforeQty))} → ${e(Fmt.qty(x.afterQty))}</td>`
          + `<td>${x.beforeCost ? e(Fmt.money(x.beforeCost)) : "—"} → ${x.afterCost ? e(Fmt.money(x.afterCost)) : "—"}</td>`
          + `<td class="${x.afterOver > 0 ? "down" : "muted"}">${x.afterOver > 0 ? e(T("⚠ Bán vượt {x}", { x: Fmt.qty(x.afterOver) })) : "—"}</td></tr>`).join("")
        + `</tbody></table></div>`
        + (over.length ? `<p class="csv-note warn">${e(T("Bán vượt {list}: thường do file thiếu giai đoạn đầu hoặc coin nạp từ ví. Phần thiếu lệnh mua sẽ không tính vào lãi đã chốt và không đồng bộ sang ★.", { list: over.map(x => `${x.sym} ${Fmt.qty(x.afterOver)}`).join(", ") }))}</p>` : "")
      : `<p class="csv-note">${e(T("Không có thay đổi so với sổ hiện tại (tất cả đều trùng hoặc chưa đủ cột)."))}</p>`;
    return `<section class="csv-sec"><div class="csv-sec-h"><b>${e(T("3. Tác động"))}</b></div>${body}<p class="csv-note">${e(T("Vị thế ★ không tự đổi — dùng nút \"Đồng bộ sang vị thế ★\" trong Nhật ký khi bạn đã kiểm xong."))}</p></section>`;
  }

  function footHtml(r) {
    const blockedFee = r && r.warnings.length > 0 && !feeZeroOk;
    const can = !!(r && !r.miss.length && r.toAdd > 0 && priceState !== "loading" && !blockedFee);
    const label = r && r.toAdd > 0 ? T("Nhập {n} lệnh", { n: r.toAdd }) : T("Chưa có lệnh mới");
    return `<span class="muted">${e(T("Đóng giữa chừng không ghi gì vào sổ."))}</span>`
      + `<button type="button" data-csv="cancel">${e(T("Huỷ"))}</button>`
      + `<button type="button" class="main" data-csv="commit"${can ? "" : " disabled"}>${e(label)}</button>`;
  }

  function updateDynamic() {
    const dlg = $("toolDlg");
    if (!dlg.open || dlg.dataset.kind !== "csvImport") return;
    lastResult = compute();
    const miss = new Set(lastResult ? lastResult.miss : []);
    dlg.querySelectorAll("[data-csv-lbl]").forEach(el => el.classList.toggle("csv-req-miss", miss.has(el.dataset.csvLbl)));
    const pEl = $("csvPreview"), iEl = $("csvImpact"), fEl = $("csvFoot");
    if (pEl) pEl.innerHTML = previewHtml(lastResult);
    if (iEl) iEl.innerHTML = impactHtml(lastResult);
    if (fEl) fEl.innerHTML = footHtml(lastResult);
  }

  function render() {
    const dlg = $("toolDlg");
    dlg.dataset.kind = "csvImport";
    lastResult = compute();
    const pasteVal = fileName ? "" : rawText;
    dlg.innerHTML = `<div class="dlg-head"><b>⬆ ${e(T("Nhập CSV lịch sử lệnh từ sàn"))}</b><button type="button" data-csv="back">${e(T("← Quay lại Nhật ký"))}</button><button type="button" data-csv="close">✕</button></div>`
      + `<div class="dlg-body"><section class="csv-sec"><p class="csv-privacy">🔒 ${e(T("File chỉ đọc hoàn toàn trong trình duyệt, không gửi đi đâu. Hỗ trợ dấu phẩy, chấm phẩy hoặc tab."))}</p>`
      + `<div class="csv-drop" id="csvDrop"><label class="btn">📁 ${e(T("Chọn file CSV / TSV / TXT"))}<input type="file" id="csvFile" accept=".csv,.tsv,.txt,text/csv,text/plain"></label>`
      + (fileName ? `<span class="good">${e(T("Đã nạp file {f} ({n} dòng dữ liệu)", { f: fileName, n: parsed ? parsed.rows.length : 0 }))}</span><button type="button" data-csv="clear">${e(T("Xoá file"))}</button>`
        : `<span class="muted">${e(T("Kéo-thả file CSV vào đây hoặc chọn từ máy"))}</span>`) + `</div>`
      + `<label class="csv-paste-lbl" for="csvPaste">${e(T("Hoặc dán nội dung CSV vào đây"))}</label>`
      + `<textarea id="csvPaste" class="csv-paste" spellcheck="false" placeholder="${e(T("Dán tiêu đề và các dòng lệnh Spot CSV…"))}">${e(pasteVal)}</textarea></section>`
      + mapHtml() + `<div id="csvPreview">${previewHtml(lastResult)}</div><div id="csvImpact">${impactHtml(lastResult)}</div></div>`
      + `<div class="csv-dlg-foot" id="csvFoot">${footHtml(lastResult)}</div>`;
  }

  function open(backFn) {
    if (typeof backFn === "function") onBack = backFn;
    resetDraft();
    render();
    if (!$("toolDlg").open) $("toolDlg").showModal();
  }

  function commitImport() {
    const r = compute();
    if (!r || r.miss.length || !r.toAdd || priceState === "loading" || (r.warnings.length > 0 && !feeZeroOk)) return;
    const res = TxLog.merge(r.txs);
    if (!res.saved) {
      PersonalUI.toast(T("Không lưu được nhật ký: bộ nhớ trình duyệt đầy, sổ cũ được giữ nguyên."), "down");
      return;
    }
    const saved = TxCsvHelp.saveHeaderMap(Prefs.get("txCsv.map", []), parsed.header, map, { utc, dateFormat, decimal });
    Prefs.set("txCsv.map", saved);
    lastImport = { ids: res.ids, added: res.added, duplicate: res.duplicate, overflow: res.overflow, name: fileName || T("văn bản dán"), at: Date.now() };
    const msg = res.overflow > 0
      ? T("⚠ Đã nhập {n} lệnh, bỏ qua {o} vượt giới hạn {m}.", { n: res.added, o: res.overflow, m: TxLog.MAX })
      : T("✔ Đã nhập {n} lệnh ({d} trùng bỏ qua).", { n: res.added, d: res.duplicate });
    PersonalUI.toast(msg, res.overflow > 0 ? "down" : "up");
    resetDraft();
    if (onBack) onBack(); else $("toolDlg").close();
  }

  function undoLast() {
    if (!lastImport || !lastImport.ids.length) return false;
    const res = TxLog.removeMany(lastImport.ids);
    if (!res.saved) { PersonalUI.toast(T("Không hoàn tác được: bộ nhớ trình duyệt đầy."), "down"); return false; }
    lastImport = null;
    PersonalUI.toast(T("↶ Đã hoàn tác lần nhập: xoá {n} lệnh.", { n: res.removed }), "up");
    return true;
  }

  function readCsvFile(file) {
    if (!file) return;
    Dom.readFile(file, (name, text) => {
      if (text == null) { PersonalUI.toast(T("Không đọc được file CSV."), "down"); return; }
      applyText(text, name || file.name);
    });
  }

  function init() {
    const dlg = $("toolDlg");
    dlg.addEventListener("click", ev => {
      if (dlg.dataset.kind !== "csvImport") return;
      const b = ev.target.closest("[data-csv]");
      if (!b) return;
      const a = b.dataset.csv;
      if (a === "close" || a === "cancel") { resetDraft(); dlg.close(); }
      if (a === "back") { resetDraft(); if (onBack) onBack(); else dlg.close(); }
      if (a === "clear") { resetDraft(); render(); }
      if (a === "fetchPrices" && lastResult && lastResult.needPrice.length) fetchPrices(lastResult.needPrice);
      if (a === "commit") commitImport();
    });
    dlg.addEventListener("change", ev => {
      if (dlg.dataset.kind !== "csvImport") return;
      const t = ev.target;
      if (t.id === "csvFile") { const f = t.files && t.files[0]; t.value = ""; readCsvFile(f); return; }
      if (t.dataset.csvMap) { map[t.dataset.csvMap] = t.value === "" ? null : +t.value; priceState = "idle"; lastFetchKey = ""; updateDynamic(); maybeAutoFetch(); return; }
      if (t.id === "csvTz") { utc = t.value === "utc"; updateDynamic(); maybeAutoFetch(); }
      if (t.id === "csvDf") { dateFormat = t.value; updateDynamic(); maybeAutoFetch(); }
      if (t.id === "csvDec") { decimal = t.value; updateDynamic(); maybeAutoFetch(); }
      if (t.id === "csvMerge") { mergeFills = t.checked; updateDynamic(); }
      if (t.id === "csvStatus") { useStatus = t.checked; updateDynamic(); maybeAutoFetch(); }
      if (t.id === "csvFeeZero") { feeZeroOk = t.checked; updateDynamic(); }
    });
    dlg.addEventListener("input", ev => {
      if (dlg.dataset.kind !== "csvImport" || ev.target.id !== "csvPaste") return;
      const val = ev.target.value;
      clearTimeout(pasteTimer);
      pasteTimer = setTimeout(() => applyText(val, ""), 200);
    });
    dlg.addEventListener("dragover", ev => {
      if (dlg.dataset.kind !== "csvImport") return;
      const d = ev.target.closest("#csvDrop");
      if (d) { ev.preventDefault(); d.classList.add("over"); }
    });
    dlg.addEventListener("dragleave", ev => {
      const d = ev.target.closest && ev.target.closest("#csvDrop");
      if (d && !d.contains(ev.relatedTarget)) d.classList.remove("over");
    });
    dlg.addEventListener("drop", ev => {
      if (dlg.dataset.kind !== "csvImport") return;
      const d = ev.target.closest("#csvDrop");
      if (!d) return;
      ev.preventDefault(); d.classList.remove("over");
      const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (f) readCsvFile(f);
    });
    dlg.addEventListener("close", () => { if (dlg.dataset.kind === "csvImport") resetDraft(); });
    I18n.onChange(() => { if (dlg.open && dlg.dataset.kind === "csvImport") render(); });
  }

  return { init, open, undoLast, getLastImport: () => lastImport };
})();

// Interactive Vietnamese ⇄ VSD Telex (?OO?) converter sub-tab inside Reference mode (zero network, live length & invalid-char checks).
const FinTelexLab = (() => {
  const esc = s => Dom.esc(s);
  const state = { vi: "Công ty chứng khoán mẫu — Hà Nội (demo@example.com)", telex: "C?oo?ng ty ch?uws?ng kho?as?n m?aax?u", free: true };

  function render(el) {
    el.innerHTML = `<div class="ref-telex">`
      + `<section class="ref-tx-card">`
      + `<div class="ref-tx-head"><b>${esc(T("Tiếng Việt → Telex VSD (?OO?)"))}</b>`
      + `<label class="chk" title="${esc(T("Bật: mã hoá dấu / thành ?_? (tên, địa chỉ, lý do). Tắt: giữ / làm dấu ngăn cách."))}"><input type="checkbox" id="txFree"${state.free ? " checked" : ""}>${esc(T("Văn bản tự do (escape /)"))}</label>`
      + `</div>`
      + `<textarea id="txVi" class="code ref-tx-ta" rows="4" spellcheck="false" placeholder="${esc(T("Nhập chữ tiếng Việt để xem mã Telex VSD…"))}">${esc(state.vi)}</textarea>`
      + `<div class="ref-tx-out-head"><span class="muted">${esc(T("Kết quả Telex (gửi VSD)"))}</span><button type="button" id="txCopyEnc">📋 ${esc(T("Chép"))}</button></div>`
      + `<pre id="txEncOut" class="code ref-tx-pre"></pre>`
      + `<div id="txEncMeta" class="ref-tx-meta"></div>`
      + `</section>`
      + `<section class="ref-tx-card">`
      + `<div class="ref-tx-head"><b>${esc(T("Telex VSD (?OO?) → Tiếng Việt"))}</b><span class="muted">${esc(T("{n} mã chuẩn VSD", { n: I18n.num(VnTelex.size()) }))}</span></div>`
      + `<textarea id="txRaw" class="code ref-tx-ta" rows="4" spellcheck="false" placeholder="${esc(T("Dán chuỗi Telex ?OO? cần giải mã…"))}">${esc(state.telex)}</textarea>`
      + `<div class="ref-tx-out-head"><span class="muted">${esc(T("Chữ tiếng Việt đã giải mã"))}</span><button type="button" id="txCopyDec">📋 ${esc(T("Chép"))}</button></div>`
      + `<pre id="txDecOut" class="code ref-tx-pre"></pre>`
      + `<div id="txDecMeta" class="ref-tx-meta"></div>`
      + `</section>`
      + `</div>`;

    const viEl = $("txVi"), rawEl = $("txRaw"), freeEl = $("txFree");
    const syncEnc = () => {
      state.vi = viEl.value;
      state.free = freeEl.checked;
      const r = typeof FinCompose !== "undefined" ? FinCompose.encodeText(state.vi, state.free) : VnTelex.encode(state.vi);
      $("txEncOut").textContent = r.text;
      const lines = r.text.split("\n"), longest = Math.max(...lines.map(l => l.length));
      const notes = [
        `<span class="${longest > 35 ? "lv-warn" : "good"}">${esc(T("Tổng {len} ký tự · dòng dài nhất {max} (chuẩn SWIFT 35x / 70x)", { len: I18n.num(r.text.length), max: I18n.num(longest) }))}</span>`,
      ];
      if (r.bad.length) {
        const chars = [...new Set(r.bad.map(b => b.char))].join(" ");
        notes.push(`<span class="lv-error">✖ ${esc(T("Ký tự VSD không nhận: {chars}", { chars }))}</span>`);
      } else {
        notes.push(`<span class="good">✔ ${esc(T("Hợp lệ bộ ký tự SWIFT X"))}</span>`);
      }
      $("txEncMeta").innerHTML = notes.join(" · ");
    };
    const syncDec = () => {
      state.telex = rawEl.value;
      $("txDecOut").textContent = VnTelex.decode(state.telex);
      const probs = VnTelex.problems(state.telex);
      $("txDecMeta").innerHTML = probs.length
        ? `<span class="lv-warn">⚠ ${esc(T("Có {n} vị trí dấu ? không khớp mã Telex hợp lệ (vị trí: {pos})", { n: I18n.num(probs.length), pos: probs.slice(0, 6).map(i => i + 1).join(", ") }))}</span>`
        : `<span class="good">✔ ${esc(T("Không có mã ?...? lỗi"))}</span>`;
    };

    viEl.oninput = syncEnc;
    freeEl.onchange = syncEnc;
    rawEl.oninput = syncDec;
    $("txCopyEnc").onclick = () => Dom.copy($("txEncOut").textContent).then(ok => FinApp.note(ok ? T("✔ Đã chép chuỗi Telex.") : T("✖ Trình duyệt chặn sao chép."), ok ? "good" : "bad"));
    $("txCopyDec").onclick = () => Dom.copy($("txDecOut").textContent).then(ok => FinApp.note(ok ? T("✔ Đã chép chữ đã giải mã.") : T("✖ Trình duyệt chặn sao chép."), ok ? "good" : "bad"));
    syncEnc();
    syncDec();
  }

  return { render };
})();

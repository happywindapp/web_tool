// Field search box in the Read toolbar: free text or KEY=value (SEME=..., 35B=..., MT=..., rule=...), debounced live input + instant Enter/clear + syntax help popover.
const FinSearchBox = (() => {
  const HINTS = [
    ["MT=544", "Lọc theo mã MT / sub-code (MT=598.222, MT=F21)"],
    ["io=I", "Chiều điện: I (gửi đi) hoặc O (nhận về)"],
    ["SEME=", "Số tham chiếu điện (:20C::SEME)"],
    ["35B=", "Mã chứng khoán / hạn ngạch / tín chỉ"],
    ["97A=", "Số tài khoản lưu ký / giao dịch"],
    ["date=2026-01-05", "Ngày giao dịch / thanh toán (hoặc date=none)"],
    ["lv=error", "Mức vấn đề: error hoặc warn"],
    ["rule=fin.dup-ref", "Mã luật lỗi / cảnh báo cụ thể"],
    ["405=T98", "Mã lỗi NAK trong sub-field 405"],
  ];
  let input = null, clearBtn = null, helpBtn = null, pop = null, timer = null, onChange = () => {};

  const syncClear = () => { if (clearBtn && input) clearBtn.hidden = !input.value; };
  const closePop = () => { if (pop) pop.hidden = true; };

  function fire(now) {
    clearTimeout(timer);
    if (now) { onChange(input ? input.value : ""); return; }
    timer = setTimeout(() => onChange(input ? input.value : ""), 120);
  }

  function setValue(v) {
    if (!input) return;
    clearTimeout(timer);
    input.value = v || "";
    syncClear();
  }

  function insertToken(tok) {
    if (!input) return;
    const cur = input.value.trim();
    const next = cur ? cur + " " + tok : tok;
    setValue(next);
    closePop();
    if (!tok.endsWith("=")) fire(true);
    if (innerWidth > 640) { input.focus(); input.setSelectionRange(next.length, next.length); }
  }

  function toggleHelp() {
    if (!pop) {
      pop = Object.assign(document.body.appendChild(document.createElement("div")), { className: "pop search-pop", hidden: true });
      document.addEventListener("mousedown", e => { if (!pop.hidden && !pop.contains(e.target) && e.target !== helpBtn) closePop(); });
      document.addEventListener("keydown", e => { if (e.key === "Escape") closePop(); });
      pop.addEventListener("click", e => {
        const b = e.target.closest("button[data-tok]");
        if (b) insertToken(b.dataset.tok);
      });
    }
    if (!pop.hidden) return closePop();
    const esc = Dom.esc;
    pop.innerHTML = `<b>${esc(T("Cú pháp tìm nhanh"))}</b>`
      + `<p class="muted">${esc(T("Ghép nhiều điều kiện cách nhau bằng dấu cách (AND). Bấm mẫu để chèn:"))}</p>`
      + `<div class="sh-list">${HINTS.map(([tok, desc]) =>
        `<button type="button" class="sh-item" data-tok="${esc(tok)}"><code>${esc(tok)}</code><span>${esc(T(desc))}</span></button>`).join("")}</div>`;
    pop.hidden = false;
    const r = helpBtn.getBoundingClientRect();
    pop.style.left = Math.max(4, Math.min(r.left - 220, innerWidth - pop.offsetWidth - 8)) + "px";
    pop.style.top = Math.max(4, Math.min(r.bottom + 4, innerHeight - pop.offsetHeight - 8)) + "px";
  }

  function init(deps) {
    onChange = (deps && deps.onChange) || (() => {});
    input = $("searchQ");
    clearBtn = $("searchClear");
    helpBtn = $("searchHelp");
    if (!input) return;
    syncClear();
    input.addEventListener("input", () => { syncClear(); fire(false); });
    input.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); fire(true); }
      else if (e.key === "Escape" && input.value) { e.preventDefault(); setValue(""); onChange(""); }
    });
    if (clearBtn) clearBtn.addEventListener("click", () => { setValue(""); onChange(""); if (innerWidth > 640) input.focus(); });
    if (helpBtn) helpBtn.addEventListener("click", toggleHelp);
  }

  return { init, setValue, value: () => (input ? input.value : "") };
})();

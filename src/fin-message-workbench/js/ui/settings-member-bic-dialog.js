// ⚙ "BIC thành viên": the user's own member BIC per tab, kept only in this browser's localStorage — never in share links, exports or samples.
const FinMember = (() => {
  const VALID = /^[A-Z0-9]{8}([A-Z0-9]{3})?$/;
  const key = tab => "memberBic." + tab;
  let onChange = () => {};

  const get = tab => { const v = FinStore.get(key(tab), ""); return typeof v === "string" && VALID.test(v) ? v : ""; };
  // Every value set in ⚙ (all tabs): share/export code checks its output against these.
  const all = () => FinCatalog.profiles().map(p => get(p.id)).filter(Boolean);

  function open() {
    const d = $("dlg"), esc = Dom.esc;
    const rows = FinCatalog.profiles().map(p => `<label>${esc(FinTabs.label(p.id))} <input type="text" data-tab="${p.id}" value="${esc(get(p.id))}" maxlength="11" placeholder="VSDDEMXX" autocomplete="off" spellcheck="false"></label>`).join("");
    d.innerHTML = `<h3>${esc(T("BIC thành viên"))}</h3>` +
      `<p class="muted">${esc(T("BIC 8 hoặc 11 ký tự của công ty bạn ở từng kết nối — dùng để đánh dấu ★ điện của mình và điền sẵn khi tạo điện. Chỉ lưu trong trình duyệt này, không đi vào link chia sẻ, file xuất hay mẫu."))}</p>` +
      `<div class="member-bics">${rows}</div><div id="memberErr" class="bad" aria-live="polite"></div>` +
      `<div class="row"><button class="main" data-a="ok">${esc(T("Lưu"))}</button><button data-a="close">${esc(T("Huỷ"))}</button></div>`;
    d.querySelector("[data-a=close]").onclick = () => d.close();
    d.querySelector("[data-a=ok]").onclick = () => {
      const vals = [...d.querySelectorAll("input[data-tab]")].map(i => [i.dataset.tab, i.value.trim().toUpperCase()]);
      const bad = vals.filter(([, v]) => v && !VALID.test(v));
      if (bad.length) { d.querySelector("#memberErr").textContent = T("BIC không hợp lệ ở tab {tabs} — cần 8 hoặc 11 chữ/số.", { tabs: bad.map(([t]) => FinTabs.label(t)).join(", ") }); return; }
      const failed = vals.filter(([t, v]) => !FinStore.set(key(t), v));
      // Tabs saved before the failure already changed: refresh ★ now, keep the dialog open with the error.
      if (failed.length) { d.querySelector("#memberErr").textContent = T("✖ Không lưu được — bộ nhớ trình duyệt đầy hoặc bị chặn."); if (failed.length < vals.length) onChange(); return; }
      d.close();
      onChange();
    };
    d.showModal();
  }

  function init(deps) { onChange = deps.onChange; $("settings").onclick = open; }

  return { init, get, all, open };
})();

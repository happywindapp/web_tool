// Excel formula export (benchmark-verified functions only), dev test-case JSON export, and Result pane Export menu.
const SecExport = (() => {
  const defaultSep = () => (I18n.lang === "en" ? "," : ";");
  const decSep = sep => (sep === ";" ? "," : ".");

  function fmtNum(x, dec = 6, sep = defaultSep()) {
    if (typeof x !== "number" || !Number.isFinite(x)) return "";
    const fixed = Number(x.toFixed(dec));
    const s = String(fixed);
    return decSep(sep) === "," ? s.replace(".", ",") : s;
  }

  function fmtDate(input, sep = defaultSep()) {
    const jd = DayCount.toJd(input);
    if (!Number.isInteger(jd)) return "";
    const p = DayCount.toParts(jd);
    return `DATE(${p.y}${sep}${p.m}${sep}${p.d})`;
  }

  const fnCall = (name, args, sep = defaultSep()) => `=${name}(${args.join(sep)})`;

  function cleanProfile(profile) {
    const src = profile && typeof profile === "object" ? profile : {};
    const out = {};
    if (typeof SecProfile !== "undefined" && Array.isArray(SecProfile.FIELDS)) {
      for (const f of SecProfile.FIELDS) {
        if (typeof src[f.k] === "number" && Number.isFinite(src[f.k])) out[f.k] = src[f.k];
      }
    }
    return out;
  }

  function todayIso() {
    const d = new Date();
    const pad = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  // Test-case JSON with raw unrounded numeric expected values for cross-system verification.
  function buildTestCase(spec, vals, res, profile, dateIso = todayIso()) {
    const expected = ((res && res.results) || []).map(r => ({
      label: r.label,
      value: r.text != null ? r.text : r.v,
    }));
    const inputs = (() => {
      try { return structuredClone(vals || {}); }
      catch { return { ...(vals || {}) }; }
    })();
    return {
      tool: "vn-securities-calculator",
      calc: spec ? spec.id : "",
      inputs,
      profile: cleanProfile(profile),
      expected,
      date: dateIso,
    };
  }

  const COUPON_FN = /^=(PRICE|YIELD|ODDF[A-Z]+|ACCRINT|M?DURATION|COUP[A-Z]+)\(/;
  const FREQ12_NOTE = "Excel chỉ nhận 1, 2 hoặc 4 kỳ trả lãi mỗi năm nên công thức này sẽ báo #NUM! với trái phiếu trả lãi hằng tháng.";

  function excelItems(spec, vals, res, ctx, sep = defaultSep()) {
    if (!spec || typeof spec.excel !== "function" || !res || (res.errors && res.errors.length)) return [];
    const items = spec.excel(vals, res, ctx, sep);
    if (!Array.isArray(items)) return [];
    const monthly = Number(vals.frequency) === 12;
    return items.filter(it => it && it.formula).map(it => (monthly && COUPON_FN.test(it.formula) ? { ...it, note: FREQ12_NOTE } : it));
  }

  function formatExcelCopy(items) {
    const lines = [];
    for (const it of items || []) {
      const lbl = SecTable.guard(T(it.label || ""));
      lines.push(`${lbl}: ${it.formula}`);
      if (it.note) lines.push(SecTable.guard(T(it.note)));
    }
    return lines.join("\n");
  }

  function openExcelDialog(spec, vals, res, ctx) {
    const dlg = $("toolDlg");
    if (!dlg) return;
    let sep = defaultSep();
    dlg.innerHTML = "";
    const h3 = document.createElement("h3"); h3.textContent = T("𝑓x Công thức Excel tương đương");
    const sub = document.createElement("p"); sub.className = "dlg-sub";
    sub.textContent = T("Chỉ sinh công thức cho các phép tính có ca đối chiếu Excel chuẩn. Dấu ngăn tham số phụ thuộc thiết lập vùng Windows của Excel.");

    const sepRow = document.createElement("div"); sepRow.className = "xl-sep-row";
    const sepLbl = document.createElement("label"); sepLbl.textContent = T("Dấu ngăn tham số:");
    const sepSel = document.createElement("select");
    sepSel.add(new Option(T("; (dấu chấm phẩy — vùng VN / EU)"), ";"));
    sepSel.add(new Option(T(", (dấu phẩy — vùng US / UK)"), ","));
    sepSel.value = sep;
    sepRow.append(sepLbl, sepSel);

    const list = document.createElement("div"); list.className = "xl-list";

    const renderList = () => {
      list.innerHTML = "";
      const items = excelItems(spec, vals, res, ctx, sep);
      if (!items.length) {
        const empty = document.createElement("p"); empty.className = "muted";
        empty.textContent = T("Phép tính hiện tại không có công thức Excel tương đương.");
        list.append(empty);
        return;
      }
      for (const it of items) {
        const card = document.createElement("div"); card.className = "xl-card";
        const head = document.createElement("div"); head.className = "xl-head";
        const title = document.createElement("b"); title.textContent = SecTable.guard(T(it.label));
        const cp = document.createElement("button"); cp.type = "button"; cp.textContent = T("Chép công thức");
        cp.onclick = async () => {
          const ok = await Dom.copy(it.formula);
          SecApp.say(ok ? "good" : "bad", ok ? "✔ Đã chép công thức Excel." : "Trình duyệt chặn clipboard — chưa chép được.");
        };
        head.append(title, cp);
        const pre = document.createElement("code"); pre.className = "xl-formula"; pre.textContent = it.formula;
        card.append(head, pre);
        if (it.note) {
          const note = document.createElement("div"); note.className = "xl-note"; note.textContent = T(it.note);
          card.append(note);
        }
        if (it.sheetRows && it.sheetRows.length) {
          const tsvBtn = document.createElement("button"); tsvBtn.type = "button";
          tsvBtn.textContent = T("Chép bảng kèm công thức (dán vào ô A1)");
          tsvBtn.onclick = async () => {
            const tsv = it.sheetRows.map(row => row.map(c => (typeof c === "string" && !c.startsWith("=")) ? SecTable.guard(c) : String(c ?? "")).join("\t")).join("\n");
            const ok = await Dom.copy(tsv);
            SecApp.say(ok ? "good" : "bad", ok ? "✔ Đã chép bảng kèm công thức XIRR (dán vào ô A1)." : "Trình duyệt chặn clipboard — chưa chép được.");
          };
          const tblWrap = document.createElement("div"); tblWrap.className = "tbl-wrap";
          const tbl = document.createElement("table"); tbl.className = "grid";
          tbl.innerHTML = "<tbody></tbody>";
          for (const row of it.sheetRows) {
            const tr = document.createElement("tr");
            for (const c of row) {
              const td = document.createElement("td"); td.className = "l";
              td.textContent = String(c ?? "");
              tr.append(td);
            }
            tbl.tBodies[0].append(tr);
          }
          tblWrap.append(tbl);
          card.append(tsvBtn, tblWrap);
        }
        list.append(card);
      }
    };
    sepSel.onchange = () => { sep = sepSel.value === "," ? "," : ";"; renderList(); };

    const acts = document.createElement("div"); acts.className = "dlg-acts";
    const cpAll = document.createElement("button"); cpAll.type = "button"; cpAll.textContent = T("Chép tất cả");
    cpAll.onclick = async () => {
      const ok = await Dom.copy(formatExcelCopy(excelItems(spec, vals, res, ctx, sep)));
      SecApp.say(ok ? "good" : "bad", ok ? "✔ Đã chép công thức Excel." : "Trình duyệt chặn clipboard — chưa chép được.");
    };
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "push main"; closeBtn.textContent = T("Đóng");
    closeBtn.onclick = () => dlg.close();
    acts.append(cpAll, closeBtn);
    dlg.append(h3, sub, sepRow, list, acts);
    renderList();
    dlg.showModal();
  }

  let outsideHandler = null, keyHandler = null;
  function closeMenu() {
    const menu = $("exportMenu"), btn = $("exportBtn");
    if (menu) { menu.hidden = true; menu.innerHTML = ""; }
    if (btn) btn.setAttribute("aria-expanded", "false");
    if (outsideHandler) { document.removeEventListener("pointerdown", outsideHandler, true); outsideHandler = null; }
    if (keyHandler) { document.removeEventListener("keydown", keyHandler); keyHandler = null; }
  }

  function toggleMenu(btn, actions) {
    const menu = $("exportMenu");
    if (!menu || !btn) return;
    if (!menu.hidden) { closeMenu(); return; }
    menu.innerHTML = "";
    for (const a of actions || []) {
      if (!a) continue;
      const item = document.createElement("button");
      item.type = "button"; item.setAttribute("role", "menuitem");
      item.textContent = T(a.label);
      if (a.title) item.title = T(a.title);
      item.onclick = () => { closeMenu(); a.run(); };
      menu.append(item);
    }
    if (!menu.childElementCount) return;
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    const r = btn.getBoundingClientRect();
    const mw = Math.max(210, menu.offsetWidth || 220);
    const left = Math.max(8, Math.min(window.innerWidth - mw - 8, r.right - mw));
    const top = Math.min(window.innerHeight - (menu.offsetHeight || 160) - 8, r.bottom + 4);
    menu.style.left = `${left}px`;
    menu.style.top = `${Math.max(8, top)}px`;
    outsideHandler = e => { if (!menu.contains(e.target) && !btn.contains(e.target)) closeMenu(); };
    keyHandler = e => { if (e.key === "Escape") closeMenu(); };
    document.addEventListener("pointerdown", outsideHandler, true);
    document.addEventListener("keydown", keyHandler);
  }

  return { defaultSep, fmtNum, fmtDate, fnCall, cleanProfile, buildTestCase, excelItems, formatExcelCopy, openExcelDialog, closeMenu, toggleMenu };
})();

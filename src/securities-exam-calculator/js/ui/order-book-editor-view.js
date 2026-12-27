// "Khớp lệnh" tab: session options + editable order rows (time order = priority); solving lives in order-book-solution-view.js.
const BookView = (() => {
  const TYPES = ["LO", "ATO", "ATC", "MP", "MTL", "MOK", "MAK"];
  const row = (side, type, price, qty, name = "", t = "") => ({ t, name, side, type, price, qty });
  const SAMPLES = {
    ato: { mode: "call", exch: "HOSE", unit: 1000, ref: 33, last: "", minImb: false, rows: [
      row("B", "ATO", "", 3500, "M1"), row("B", "LO", 35, 2000, "M2"), row("B", "LO", 34.9, 2500, "M3"), row("B", "LO", 34, 3000, "M4"), row("B", "LO", 33.6, 2300, "M5"), row("B", "LO", 33.5, 5000, "M6"), row("B", "LO", 32, 4000, "M7"),
      row("S", "ATO", "", 2000, "B7"), row("S", "LO", 35, 2500, "B6"), row("S", "LO", 34.9, 2000, "B5"), row("S", "LO", 34.5, 5000, "B4"), row("S", "LO", 33.9, 2000, "A", "09:00"), row("S", "LO", 33.9, 1500, "C", "09:08"),
      row("S", "LO", 33.9, 1500, "B", "09:10"), row("S", "LO", 33.5, 5000, "B2"), row("S", "LO", 32, 3500, "B1")] },
    atc: { mode: "call", exch: "HOSE", unit: 1000, ref: 10, last: 10, minImb: false, rows: [
      row("B", "LO", 10.3, 1000), row("B", "LO", 10.2, 2000), row("B", "LO", 10.1, 3000), row("S", "LO", 10, 1500), row("S", "LO", 10.1, 1500), row("S", "LO", 10.2, 2000), row("S", "LO", 10.3, 1000)] },
    mp: { mode: "cont", exch: "HOSE", unit: 1000, ref: 78.8, last: "", minImb: false, rows: [
      row("B", "LO", 75, 5200, "X"), row("B", "LO", 79, 8000, "Y"), row("S", "LO", 80, 6000, "Z"), row("S", "LO", 83, 3300, "W"), row("S", "LO", 84.3, 2800, "V"), row("S", "MP", "", 15000, "Investor")] },
    lo: { mode: "cont", exch: "HOSE", unit: 1, ref: 20500, last: "", minImb: false, rows: [
      row("B", "LO", 20000, 2000, "", "09:10"), row("B", "LO", 20500, 1000, "", "09:11"), row("S", "LO", 20500, 2000, "", "09:13"), row("B", "LO", 21000, 3000, "", "09:14"), row("S", "LO", 20000, 2000, "", "09:15")] },
    bad: { mode: "cont", exch: "HOSE", unit: 1, ref: 20000, last: "", minImb: false, rows: [
      row("B", "LO", 20020, 1000, "Bad tick"), row("S", "LO", 22000, 500, "Above ceiling"), row("S", "LO", 20000, 150, "Odd lot"), row("B", "ATO", "", 1000, "ATO in continuous")] },
    krxGap: { mode: "call", exch: "HOSE", rule: "krx", unit: 1000, ref: 125, last: "", minImb: false, rows: [
      row("B", "LO", 125.4, 500, "1"), row("S", "LO", 125.3, 300, "2"), row("B", "LO", 125, 400, "3"), row("S", "LO", 124.9, 400, "4"), row("S", "ATO", "", 100, "5")] },
    krxCeil: { mode: "call", exch: "HOSE", rule: "krx", unit: 1000, ref: 20, last: "", minImb: false, rows: [
      row("B", "LO", 21.4, 1000, "LO ceil"), row("B", "ATO", "", 1000, "ATO"), row("S", "LO", 20, 1000, "Sell")] },
    krxMtl: { mode: "cont", exch: "HOSE", rule: "krx", unit: 1000, ref: 40, last: "", minImb: false, rows: [
      row("S", "LO", 40.5, 500, "S1"), row("S", "LO", 40.6, 400, "S2"), row("B", "MTL", "", 1200, "MTL")] },
  };
  const clone = x => JSON.parse(JSON.stringify(x));
  let st = clone(SAMPLES.ato), onChange = () => {};

  const sample = k => clone(SAMPLES[k] || SAMPLES.ato);
  const get = () => clone(st);
  // Untrusted payload: keep only known options and well-typed rows.
  function set(p) {
    if (!p) { st = clone(SAMPLES.ato); return true; }
    if (typeof p !== "object" || !Array.isArray(p.rows)) return false;
    const num = x => typeof x === "number" && Number.isFinite(x) ? x : "";
    st = { mode: p.mode === "cont" ? "cont" : "call", exch: ["HOSE", "HNX", "UPCOM"].includes(p.exch) ? p.exch : "HOSE",
      rule: p.rule === "krx" ? "krx" : "old", unit: p.unit === 1 ? 1 : 1000,
      ref: num(p.ref), last: num(p.last), minImb: p.minImb === true,
      rows: p.rows.slice(0, 200).filter(r => r && typeof r === "object").map(r => row(r.side === "S" ? "S" : "B", TYPES.includes(r.type) ? r.type : "LO", num(r.price), num(r.qty), String(r.name ?? "").slice(0, 30), String(r.t ?? "").slice(0, 8))) };
    return true;
  }

  const input = (val, fn, cls = "") => { const i = document.createElement("input"); i.type = "text"; i.inputMode = "decimal"; i.value = typeof val === "number" ? Num.fmt(val, 6) : val; i.className = cls; i.oninput = () => fn(i.value, i); return i; };
  const select = (opts, val, fn) => { const s = document.createElement("select"); for (const [v, t] of opts) s.add(new Option(T(t), v)); s.value = val; s.onchange = () => fn(s.value); return s; };
  const readNum = (text, el) => { const r = Num.read(text).value; el.classList.toggle("bad", !!String(text).trim() && Number.isNaN(r)); return Number.isNaN(r) ? "" : r; };

  function render(box, changed) {
    onChange = changed;
    box.innerHTML = `<h2 class="calc-title"></h2><p class="calc-src"></p><div class="book-opts"></div><div class="tbl-wrap"></div><div class="row-acts"></div>`;
    box.querySelector(".calc-title").textContent = T("Sổ lệnh");
    box.querySelector(".calc-src").textContent = T("Thứ tự dòng = thứ tự thời gian (điền cột Giờ thì sắp theo giờ). Lệnh ATO/ATC/MP… để trống giá.");
    const opts = box.querySelector(".book-opts"), lab = (vi, el) => { const l = document.createElement("label"); l.append(T(vi), el); opts.append(l); return l; };
    const isUpcom = st.exch === "UPCOM", effKrx = st.rule === "krx" && !isUpcom;
    lab("Phương thức", select([["call", "Khớp định kỳ (ATO/ATC)"], ["cont", "Khớp liên tục"]], st.mode, v => { st.mode = v; onChange(); }));
    lab("Sàn", select([["HOSE", "HOSE"], ["HNX", "HNX"], ["UPCOM", "UPCoM"]], st.exch, v => { st.exch = v; if (v === "UPCOM") st.rule = "old"; render(box, onChange); onChange(); }));
    const ruleSel = select([["old", "Theo giáo trình"], ["krx", "Theo KRX (từ 05/2025)"]], effKrx ? "krx" : "old", v => { st.rule = v === "krx" ? "krx" : "old"; render(box, onChange); onChange(); });
    ruleSel.disabled = isUpcom;
    const ruleLab = lab("Quy chế", ruleSel);
    if (isUpcom) ruleLab.title = T("Chưa có nguồn quy định KRX cho UPCoM");
    lab("Đơn vị giá", select([["1000", "nghìn đồng"], ["1", "đồng"]], String(st.unit), v => { st.unit = +v; onChange(); }));
    lab("Giá tham chiếu", input(st.ref, (t, el) => { st.ref = readNum(t, el); onChange(); }));
    lab("Giá khớp gần nhất", input(st.last, (t, el) => { st.last = readNum(t, el); onChange(); }));
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = st.minImb; cb.onchange = () => { st.minImb = cb.checked; onChange(); };
    const l2 = document.createElement("label"); l2.title = T("Một số bản quy chế HNX cũ xét thêm bước này; giáo trình chỉ có 3 bước"); l2.hidden = effKrx; l2.append(cb, T("Xét KL dư nhỏ nhất")); opts.append(l2);
    table(box.querySelector(".tbl-wrap"));
    const acts = box.querySelector(".row-acts"), btn = (vi, fn) => { const b = document.createElement("button"); b.type = "button"; b.textContent = T(vi); b.onclick = fn; acts.append(b); return b; };
    btn("+ Lệnh mua", () => { st.rows.push(row("B", "LO", "", 1000)); render(box, onChange); onChange(); });
    btn("+ Lệnh bán", () => { st.rows.push(row("S", "LO", "", 1000)); render(box, onChange); onChange(); });
    const pasteArea = document.createElement("div"); pasteArea.className = "paste-box"; pasteArea.hidden = true;
    pasteArea.innerHTML = `<textarea rows="4"></textarea><div class="row-acts"></div>`;
    const ta = pasteArea.querySelector("textarea");
    ta.placeholder = T("Dán bảng lệnh từ đề / Excel (mỗi dòng: [Giờ] [NĐT] Mua/Bán [ATO/LO/MP] [Giá] KL)\nVí dụ:\nM ATO 3500\nM LO 35 2000\nB LO 33.9 2000");
    const pActs = pasteArea.querySelector(".row-acts");
    const applyPaste = append => {
      const parsed = ExamHelper.parseOrderBookText(ta.value);
      if (!parsed.rows.length) { App.say("bad", "Không đọc được dòng lệnh nào — kiểm tra lại định dạng."); return; }
      st.rows = (append ? st.rows.concat(parsed.rows) : parsed.rows).slice(0, 200);
      pasteArea.hidden = true; ta.value = "";
      render(box, onChange); onChange();
      App.say(parsed.skipped.length ? "warn" : "good", parsed.skipped.length ? "✔ Đã nạp {n} lệnh (bỏ qua {k} dòng không đọc được)." : "✔ Đã nạp {n} lệnh từ văn bản.", { n: parsed.rows.length, k: parsed.skipped.length });
    };
    const mkP = (vi, fn) => { const b = document.createElement("button"); b.type = "button"; b.textContent = T(vi); b.onclick = fn; pActs.append(b); };
    mkP("✔ Thay sổ lệnh", () => applyPaste(false));
    mkP("+ Nối thêm vào sổ", () => applyPaste(true));
    mkP("Đóng", () => { pasteArea.hidden = true; });
    btn("📋 Dán sổ lệnh", () => { pasteArea.hidden = !pasteArea.hidden; if (!pasteArea.hidden) ta.focus(); });
    btn("🗑 Xoá hết lệnh", () => { st.rows = []; render(box, onChange); onChange(); });
    box.append(pasteArea);
  }

  function table(wrap) {
    const t = document.createElement("table"); t.className = "grid";
    t.innerHTML = "<thead><tr><th>#</th><th></th><th></th><th></th><th></th><th></th><th></th><th></th></tr></thead><tbody></tbody>";
    ["Giờ", "NĐT", "Bên", "Loại", "Giá", "KL", ""].forEach((h, i) => { t.tHead.rows[0].cells[i + 1].textContent = T(h); });
    st.rows.forEach((r, i) => {
      const tr = t.tBodies[0].insertRow(), td = el => { const c = tr.insertCell(); if (el) c.append(el); return c; };
      td().textContent = i + 1;
      td(input(r.t, v => { r.t = v.trim(); onChange(); })).querySelector("input").inputMode = "text";
      td(input(r.name, v => { r.name = v; onChange(); })).querySelector("input").inputMode = "text";
      td(select([["B", "Mua"], ["S", "Bán"]], r.side, v => { r.side = v; onChange(); })).className = r.side === "B" ? "buy" : "sell";
      td(select(TYPES.map(x => [x, x]), r.type, v => { r.type = v; onChange(); }));
      td(input(r.price, (v, el) => { r.price = readNum(v, el); onChange(); }));
      td(input(r.qty, (v, el) => { r.qty = readNum(v, el); onChange(); }));
      const ops = document.createElement("span"); ops.className = "row-ops";
      const mk = (txt, title, fn, dis = false) => { const b = document.createElement("button"); b.type = "button"; b.textContent = txt; b.title = T(title); b.disabled = dis; b.onclick = fn; ops.append(b); };
      mk("↑", "Đưa lên trước", () => { [st.rows[i - 1], st.rows[i]] = [st.rows[i], st.rows[i - 1]]; table(wrap); onChange(); }, i === 0);
      mk("↓", "Đưa xuống sau", () => { [st.rows[i + 1], st.rows[i]] = [st.rows[i], st.rows[i + 1]]; table(wrap); onChange(); }, i === st.rows.length - 1);
      mk("⧉", "Nhân bản lệnh", () => { st.rows.splice(i + 1, 0, { ...r }); table(wrap); onChange(); });
      mk("✕", "Xoá lệnh", () => { st.rows.splice(i, 1); table(wrap); onChange(); });
      td(ops);
    });
    wrap.innerHTML = ""; wrap.append(t);
  }

  const title = () => st.mode === "call" ? "Khớp lệnh định kỳ" : "Khớp lệnh liên tục";
  const solve = () => BookSolve.run(st, $("outBody"));

  return { render, get, set, sample, solve, title };
})();

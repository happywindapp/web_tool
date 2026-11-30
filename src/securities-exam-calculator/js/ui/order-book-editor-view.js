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
    st = { mode: p.mode === "cont" ? "cont" : "call", exch: ["HOSE", "HNX", "UPCOM"].includes(p.exch) ? p.exch : "HOSE", unit: p.unit === 1 ? 1 : 1000,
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
    const opts = box.querySelector(".book-opts"), lab = (vi, el) => { const l = document.createElement("label"); l.append(T(vi), el); opts.append(l); };
    lab("Phương thức", select([["call", "Khớp định kỳ (ATO/ATC)"], ["cont", "Khớp liên tục"]], st.mode, v => { st.mode = v; onChange(); }));
    lab("Sàn", select([["HOSE", "HOSE"], ["HNX", "HNX"], ["UPCOM", "UPCoM"]], st.exch, v => { st.exch = v; onChange(); }));
    lab("Đơn vị giá", select([["1000", "nghìn đồng"], ["1", "đồng"]], String(st.unit), v => { st.unit = +v; onChange(); }));
    lab("Giá tham chiếu", input(st.ref, (t, el) => { st.ref = readNum(t, el); onChange(); }));
    lab("Giá khớp gần nhất", input(st.last, (t, el) => { st.last = readNum(t, el); onChange(); }));
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = st.minImb; cb.onchange = () => { st.minImb = cb.checked; onChange(); };
    const l2 = document.createElement("label"); l2.title = T("Một số bản quy chế HNX cũ xét thêm bước này; giáo trình chỉ có 3 bước"); l2.append(cb, T("Xét KL dư nhỏ nhất")); opts.append(l2);
    table(box.querySelector(".tbl-wrap"));
    const acts = box.querySelector(".row-acts"), btn = (vi, fn) => { const b = document.createElement("button"); b.textContent = T(vi); b.onclick = fn; acts.append(b); };
    btn("+ Lệnh mua", () => { st.rows.push(row("B", "LO", "", 1000)); render(box, onChange); onChange(); });
    btn("+ Lệnh bán", () => { st.rows.push(row("S", "LO", "", 1000)); render(box, onChange); onChange(); });
    btn("🗑 Xoá hết lệnh", () => { st.rows = []; render(box, onChange); onChange(); });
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
      const x = document.createElement("button"); x.textContent = "✕"; x.title = T("Xoá lệnh"); x.onclick = () => { st.rows.splice(i, 1); table(wrap); onChange(); };
      td(x);
    });
    wrap.innerHTML = ""; wrap.append(t);
  }

  const title = () => st.mode === "call" ? "Khớp lệnh định kỳ" : "Khớp lệnh liên tục";
  const solve = () => BookSolve.run(st, $("outBody"));

  return { render, get, set, sample, solve, title };
})();

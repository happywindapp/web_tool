const BatchResults = (() => {
  const labels = { match: "Khớp", different: "Lệch", missing: "Thiếu số" };
  const names = { sym: "Mã", bondType: "Loại", side: "Chiều", mkt: "Sàn", qty: "KL", price: "Giá", dividends: "CP cổ tức",
    dirty: "Giá gộp", gross: "GTGD", exchFee: "Phí Sở", ai: "AI/TP", totalFee: "Tổng phí", tax: "Thuế", net: "Tiền ròng", t2: "Ngày T+2" };
  function layout(rows, bond) {
    const present = new Set(rows.flatMap(x => x.diffs.map(d => d.k)));
    const hasBondSym = bond && rows.some(x => x.sym);
    const fields = bond ? (hasBondSym ? ["sym", "bondType", "side", "qty", "ai", "dirty"] : ["bondType", "side", "qty", "ai", "dirty"]) : ["sym", "side", "mkt", "qty", "price"];
    if (!bond && rows.some(x => x.dividends)) fields.push("dividends");
    fields.push("gross", "exchFee", ...BatchActual.keys);
    if (!bond) fields.push("t2");
    const firstKey = fields.shift();
    const cols = [{ title: T(hasBondSym && firstKey === "sym" ? "Mã TP" : names[firstKey]), get: x => x.sym ?? x.bondType },
      { title: T("Kết quả"), get: x => T(labels[x.status]) }, { title: "#", get: x => x.idx }];
    for (const k of fields) {
      const name = T(names[k]), group = present.has(k);
      cols.push({ title: group ? name + " · " + T("Tính") : name, get: x => x[k], k });
      if (group) for (const [key, label] of [["actual", "Thực tế"], ["delta", "Lệch"]])
        cols.push({ title: name + " · " + T(label), get: x => x.diffs.find(d => d.k === k)?.[key] ?? "", delta: key === "delta" });
    }
    if (present.size) cols.push({ title: T("Gợi ý"), get: () => "" });
    return cols;
  }

  function summary(rows) {
    const count = { match: 0, different: 0, missing: 0 };
    let net = 0;
    for (const x of rows) {
      count[x.status]++;
      const delta = x.diffs.find(d => d.k === "net")?.delta ?? 0;
      net += x.side === "BUY" ? -delta : delta;
    }
    return T("Khớp {m} · Lệch {d} · Thiếu số {s} · Tổng tiền lệch (âm = thiệt) {v} đ", {
      m: count.match, d: count.different, s: count.missing, v: Num.fmt(net, 8),
    });
  }

  function render(out, result, bond, only, tol, ready) {
    const cols = layout(result.rows, bond);
    const rows = only ? result.rows.filter(x => x.status === "different") : result.rows;
    const headers = cols.map(c => c.title);
    const data = rows.map(x => cols.map(c => c.get(x)));
    const info = document.createElement("div"); info.className = "batch-summary";
    info.textContent = summary(result.rows);
    out.prepend(info);
    if (!rows.length) return;
    const footer = document.createElement("tr"); footer.className = "tot-row";
    const label = document.createElement("td"); label.colSpan = 3;
    const totals = document.createElement("div");
    totals.textContent = T("Tổng ({n} lệnh) · Dòng tiền ròng: {net} đ", { n: result.rows.length, net: Num.fmt(result.totals.netFlow, 0) })
      + (result.errors.length ? " · " + T("⚠ chưa tính {k} dòng lỗi", { k: result.errors.length }) : "");
    info.append(totals);
    label.textContent = T("Tổng");
    footer.append(label);
    for (const { k } of cols.slice(3)) {
      const td = document.createElement("td"), v = result.totals[k === "net" ? "netFlow" : k];
      if (v != null) td.textContent = Num.fmt(v, 8);
      footer.append(td);
    }
    const formatted = data.map(row => row.map((v, i) => typeof v === "number" && i !== 2
      ? (cols[i].delta && v > 0 ? "+" : "") + Num.fmt(v, 10) : v));
    const wrap = SecTable.render(headers, formatted, only ? null : footer);
    out.append(wrap);
    const trs = wrap.querySelector("tbody").rows, pending = [];
    const pin = () => wrap.style.setProperty("--symbol-width", trs[0].cells[0].getBoundingClientRect().width + "px");
    pin();
    new ResizeObserver(pin).observe(trs[0].cells[0]);
    rows.forEach((x, i) => {
      trs[i].cells[1].className = x.status;
      if (x.status === "different") pending.push(i);
    });
    let pos = 0, lastKey, lastHint;
    function next() {
      if (!wrap.isConnected) return;
      const end = performance.now() + 12;
      while (pos < pending.length && performance.now() < end) {
        const i = pending[pos++], x = rows[i];
        const key = x.terms && x.diffs.length === 1 && x.diffs[0].k === "ai"
          ? [x.qty, ...Object.values(x.terms), x.diffs[0].actual].join("|") : null;
        if (!key || key !== lastKey) lastHint = BatchCauses.explain(x, tol);
        lastKey = key;
        const hint = lastHint;
        data[i][cols.length - 1] = hint;
        trs[i].lastElementChild.textContent = hint;
      }
      if (pos < pending.length) setTimeout(next, 0);
      else ready(headers, data);
    }
    if (pending.length) requestAnimationFrame(() => setTimeout(next, 0));
    else ready(headers, data);
  }
  return { layout, summary, render };
})();

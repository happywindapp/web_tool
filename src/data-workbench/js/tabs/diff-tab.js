// Tab "So sánh": line diff (Myers), JSON structural diff (ignore keys, array order/key, RFC 6902 patch, click path → jump), XML/HTML formatted diff, and Key-based Table Diff (CSV/JSON).
(() => {
  const LABEL = { text: "theo dòng", json: "JSON theo cấu trúc", markup: "XML/HTML đã format", table: "bảng theo khóa" };
  const EMPTY = "Chưa có nội dung để so sánh.";
  const AUTO_LIMIT = 200 * 1024, JSON_LIST_MAX = 500;
  let edA, edB, report, hidden = [], cursor = -1, lastState = null;

  function mode(a, b) {
    const m = $("df-mode").value;
    if (m !== "auto") return m;
    const both = re => re.test(a) && re.test(b);
    return both(/^\s*[\[{]/) ? "json" : both(/^\s*</) ? "markup" : "text";
  }

  function syncModeUi(m) {
    document.querySelectorAll("[data-df-line]").forEach(el => { el.hidden = m === "table"; });
    document.querySelectorAll("[data-df-json]").forEach(el => { el.hidden = m !== "json"; });
    document.querySelectorAll("[data-df-tbl]").forEach(el => { el.hidden = m !== "table"; });
  }

  function prepare(text, m, side, notes) {
    if (m === "json") {
      const r = JsonTool.parse(text);
      if (r.fixes.length) notes.push({ line: 0, msg: T("Bên {side}: tự sửa {n} lỗi cú pháp JSON trước khi so (xem ở tab Format)", { side: T(side), n: r.fixes.length }) });
      const norm = DiffExtras.normalizeAst(r.ast, { ignoreKeys: $("df-ignore").value, ignoreArrayOrder: $("df-arr-order").checked, arrayKey: $("df-arr-key").value });
      return { lines: JsonTool.stringify(norm, "  ").split("\n"), value: Val.fromAst(norm) };
    }
    if (m === "markup") {
      const html = Detect.markup(text) === "html", r = MarkupTool.build(text, html);
      if (r.fixes.length) notes.push({ line: 0, msg: T("Bên {side}: tự sửa {n} lỗi cấu trúc trước khi so", { side: T(side), n: r.fixes.length }) });
      return { lines: MarkupTool.serialize(r.root, "  ", html).split("\n") };
    }
    return { lines: text.split(/\r?\n/) };
  }

  function key(line) {
    let k = line;
    if ($("df-ws").checked) k = k.trim().replace(/\s+/g, " ");
    if ($("df-case").checked) k = k.toLowerCase();
    return k;
  }

  function jumpToRow(tr) {
    if (!tr) return false;
    $("df-result").querySelectorAll("tr.cur").forEach(x => x.classList.remove("cur"));
    tr.classList.add("cur");
    tr.scrollIntoView({ block: "center" });
    return true;
  }

  function expandAllSkips() {
    $("df-result").querySelectorAll("tr.skip").forEach(tr => { tr.outerHTML = hidden[+tr.dataset.skip]; });
  }

  function jumpByItem(item) {
    if (!item.jump) return false;
    const find = () => {
      const box = $("df-result");
      if (item.jump.lb) { const hit = box.querySelector(`tr[data-lb="${item.jump.lb}"]`); if (hit) return hit; }
      if (item.jump.la) { const hit = box.querySelector(`tr[data-la="${item.jump.la}"]`); if (hit) return hit; }
      return null;
    };
    let tr = find();
    if (!tr) { expandAllSkips(); tr = find(); }
    return jumpToRow(tr);
  }

  function run() {
    const a = edA.value, b = edB.value;
    const m = mode(a, b);
    syncModeUi(m);
    if (!a.trim() && !b.trim()) { lastState = null; return report.show(T(EMPTY), "muted"); }
    if (m === "table") {
      try {
        const extra = {
          tol: $("df-tbl-tol").value,
          colMap: $("df-tbl-map").value,
          norm: { numL: $("df-tbl-num-l").value, numR: $("df-tbl-num-r").value, dateL: $("df-tbl-date-l").value, dateR: $("df-tbl-date-r").value },
        };
        const t = DiffTableView.run(a, b, $("df-tbl-key").value, $("df-tbl-show").value, extra);
        $("df-result").innerHTML = t.html; hidden = []; cursor = -1;
        lastState = { mode: "table", csv: t.csv };
        const s = t.stats, changed = s.diff + s.left + s.right, approx = s.approx || 0;
        const warnItems = t.warnings.map(w => ({ line: 0, msg: w.kind === "ambiguous-date"
          ? T("Ngày mơ hồ ({side}, cột {col}): “{sample}” — hãy chọn rõ kiểu ngày thay vì tự đoán", w)
          : T("Số mơ hồ ({side}, cột {col}): “{sample}” — đang tạm đọc theo kiểu EN, hãy kiểm tra lại", w) }));
        for (const c of t.unknownCols) warnItems.push({ line: 0, msg: T("Không có cột “{c}” trong bảng — dung sai / ghép cột này bị bỏ qua", { c }) });
        const names = a => a.slice(0, 10).join(", ") + (a.length > 10 ? "…" : ""), sk = t.skipped;
        if (sk.L.length) warnItems.push({ line: 0, msg: T("Cột chỉ có ở bảng trái, không được so: {cols}", { cols: names(sk.L) }) });
        if (sk.R.length) warnItems.push({ line: 0, msg: T("Cột chỉ có ở bảng phải, không được so: {cols}", { cols: names(sk.R) }) });
        const items = [...xlsxNotes.a, ...xlsxNotes.b, ...warnItems, ...t.dups.map(d => ({ line: 0, msg: T("Khóa trùng ({side}): {key} ({n} lần)", d) }))];
        const approxMsg = approx ? " · " + T("{n} khớp nhờ chuẩn hoá/dung sai ({tol} do dung sai)", { n: approx, tol: s.tolMatched || 0 }) : "";
        return report.show((changed
          ? T("≠ So bảng theo khóa ({keys}): {diff} khác, {left} chỉ có trái, {right} chỉ có phải, {same} giống.", { keys: t.keys.join(", "), diff: s.diff, left: s.left, right: s.right, same: s.same })
          : sk.L.length || sk.R.length ? T("≈ Các cột đã so giống nhau theo khóa ({keys}) · {same} hàng — nhưng có cột không được so.", { keys: t.keys.join(", "), same: s.same })
          : T("✔ Hai bảng giống nhau theo khóa ({keys}) · {same} hàng.", { keys: t.keys.join(", "), same: s.same })) + approxMsg,
          changed || approx || warnItems.length || xlsxNotes.a.length || xlsxNotes.b.length ? "warn" : "good", items);
      } catch (e) { lastState = null; return report.show(T("✖ Không so được bảng: {msg}", { msg: e.message }), "bad"); }
    }
    const notes = [];
    let A, B;
    try { A = prepare(a, m, "trái", notes); B = prepare(b, m, "phải", notes); }
    catch (e) { lastState = null; return report.show(T("✖ Không đọc được nội dung ({msg}) — thử kiểu “Văn bản theo dòng”.", { msg: e.message }), "bad"); }
    const ops = SeqDiff.diff(A.lines.map(key), B.lines.map(key));
    if (!ops) { lastState = null; return report.show(T("✖ Hai bên khác nhau quá nhiều (hơn 3.000 chỗ) — hãy so từng phần nhỏ hơn."), "bad"); }
    const r = DiffRender.render(A.lines, B.lines, ops, $("df-ctx").checked);
    hidden = r.hidden; cursor = -1;
    $("df-result").innerHTML = r.html;
    const items = [...notes];
    let diffs = [];
    if (m === "json") {
      diffs = JsonDiff.compare(A.value, B.value, JSON_LIST_MAX);
      const mapA = DiffExtras.indexJsonLines(A.lines), mapB = DiffExtras.indexJsonLines(B.lines);
      items.push(...diffs.map(d => ({ line: 0, msg: JsonDiff.describe(d), jump: { la: mapA.get(d.path), lb: mapB.get(d.path) } })));
      if (diffs.length === JSON_LIST_MAX) items.push({ line: 0, msg: T("Chỉ liệt kê {n} đường dẫn khác đầu tiên", { n: JSON_LIST_MAX }) });
    }
    lastState = { mode: m, aLines: A.lines, bLines: B.lines, ops, diffs };
    const { del, ins, mod } = r.stats;
    report.show(del + ins + mod
      ? T("≠ Có khác biệt (so {how}): {mod} dòng bị sửa, {del} dòng chỉ có bên trái, {ins} dòng chỉ có bên phải.", { how: T(LABEL[m]), mod, del, ins })
      : T("✔ Hai bên giống nhau (so {how}).", { how: T(LABEL[m]) }), del + ins + mod ? "warn" : "good", items);
  }

  function stepChange(dir) {
    const starts = [...$("df-result").querySelectorAll("tr.del, tr.ins, tr.mod")]
      .filter(tr => !/\b(del|ins|mod)\b/.test(tr.previousElementSibling ? tr.previousElementSibling.className : ""));
    if (!starts.length) return;
    cursor = cursor < 0 ? (dir > 0 ? 0 : starts.length - 1) : (cursor + dir + starts.length) % starts.length;
    jumpToRow(starts[cursor]);
  }

  function exportDiff(what) {
    if (!lastState) return report.show(T("Chưa có kết quả so sánh để xuất."), "muted");
    if (what === "csv") {
      if (lastState.mode === "table") return Dom.download("\uFEFF" + lastState.csv(), "table-diff.csv", "text/csv;charset=utf-8");
      if (lastState.mode === "json" && lastState.diffs.length) {
        const rows = [["type", "path", "left", "right"], ...lastState.diffs.map(d => [d.type, d.path, d.a === undefined ? "" : Val.text(d.a), d.b === undefined ? "" : Val.text(d.b)])];
        return Dom.download("\uFEFF" + CsvTool.stringify(rows, ","), "json-diff.csv", "text/csv;charset=utf-8");
      }
      return report.show(T("Xuất CSV chỉ áp dụng cho so sánh JSON hoặc Bảng theo khóa."), "warn");
    }
    if (what === "jsonpatch") {
      if (lastState.mode !== "json") return report.show(T("JSON Patch chỉ áp dụng cho chế độ so sánh JSON."), "warn");
      const text = JSON.stringify(DiffExtras.toJsonPatch(lastState.diffs), null, 2);
      return Dom.copy(text).then(ok => report.show(ok ? T("✔ Đã sao chép JSON Patch ({n} phép toán).", { n: lastState.diffs.length }) : T("Trình duyệt chặn sao chép — hãy bôi đen kết quả rồi nhấn Ctrl+C."), ok ? "good" : "warn"));
    }
    if (what === "unified") {
      if (lastState.mode === "table") return report.show(T("Chế độ Bảng hãy chọn “Tải CSV đối chiếu”."), "warn");
      const text = DiffExtras.toUnified(lastState.aLines, lastState.bLines, lastState.ops);
      return Dom.copy(text).then(ok => report.show(ok ? T("✔ Đã sao chép Unified diff (.patch).") : T("Trình duyệt chặn sao chép — hãy bôi đen kết quả rồi nhấn Ctrl+C."), ok ? "good" : "warn"));
    }
  }

  const autoRun = () => { if (edA.value && edB.value && edA.value.length + edB.value.length < AUTO_LIMIT) run(); else syncModeUi(mode(edA.value, edB.value)); };
  const xlsxNotes = { a: [], b: [] };
  const readInto = (ed, f) => {
    const side = ed === edA ? "a" : "b";
    if (XlsxOpen.isXlsx(f) || XlsxOpen.isOldXls(f)) {
      return XlsxOpen.openFile(f, {
        onSheet: res => {
          xlsxNotes[side] = res.warnings.map(msg => ({ line: 0, msg: `${side === "a" ? T("Bên trái") : T("Bên phải")}: ${msg}` }));
          $("df-mode").value = "table";
          ed.set(res.csv);
          autoRun();
        },
        onError: msg => report.show(`✖ ${msg}`, "bad"),
      });
    }
    xlsxNotes[side] = [];
    Dom.readFile(f, (name, text) => { if (text === null) report.show(T("✖ Không đọc được file {name}", { name }), "bad"); else { ed.set(text); autoRun(); } });
  };
  const clear = () => { edA.set(""); edB.set(""); xlsxNotes.a = []; xlsxNotes.b = []; $("df-result").innerHTML = ""; lastState = null; report.show(T(EMPTY), "muted"); };
  const isSample = () => Object.values(DEMOS.diff).some(d => edA.value === d.left && edB.value === d.right);
  const intoFreeSide = fill => { if (isSample()) clear(); fill(edA.value.trim() ? edB : edA); };

  function demo(name) {
    const d = DEMOS.diff[name];
    if (!d) return;
    $("df-mode").value = name === "table" || name === "tablenorm" ? "table" : "auto";
    if (name === "tablenorm") {
      $("df-tbl-tol").value = "0.01";
      $("df-tbl-num-l").value = "vn"; $("df-tbl-num-r").value = "en";
      $("df-tbl-date-l").value = "dmy"; $("df-tbl-date-r").value = "iso";
      $("df-tbl-map").value = "ma_lenh=orderId";
    }
    edA.set(d.left); edB.set(d.right);
    run();
  }

  function init() {
    edA = LineEditor($("df-a"), { draftKey: "diff-a", onChange: autoRun });
    edB = LineEditor($("df-b"), { draftKey: "diff-b", onChange: autoRun });
    report = ReportPanel($("df-status"), $("df-msgs"), null, jumpByItem);
    $("df-file-a").onchange = e => { if (e.target.files[0]) readInto(edA, e.target.files[0]); e.target.value = ""; };
    $("df-file-b").onchange = e => { if (e.target.files[0]) readInto(edB, e.target.files[0]); e.target.value = ""; };
    $("df-run").onclick = run;
    $("df-prev").onclick = () => stepChange(-1);
    $("df-next").onclick = () => stepChange(1);
    $("df-swap").onclick = () => { const t = edA.value; edA.set(edB.value); edB.set(t); autoRun(); };
    $("df-clear").onclick = clear;
    $("df-export").onchange = e => { if (e.target.value) exportDiff(e.target.value); e.target.value = ""; };
    document.querySelectorAll("#df-mode, #df-ws, #df-case, #df-ctx, #df-ignore, #df-arr-order, #df-arr-key, #df-tbl-key, #df-tbl-tol, #df-tbl-num-l, #df-tbl-num-r, #df-tbl-date-l, #df-tbl-date-r, #df-tbl-map, #df-tbl-show")
      .forEach(el => el.addEventListener("change", autoRun));
    $("df-result").onclick = e => { const tr = e.target.closest("tr.skip"); if (tr) tr.outerHTML = hidden[+tr.dataset.skip]; };
    $("df-demo").onchange = e => { Workbench.demo("diff", e.target.value); e.target.value = ""; };
    if (edA.value.trim() || edB.value.trim()) autoRun(); else demo("json");
  }

  Workbench.register("diff", {
    label: "So sánh", init, demo, primary: run,
    onFile: f => intoFreeSide(ed => readInto(ed, f)),
    receive: text => intoFreeSide(ed => { ed.set(text); autoRun(); }),
    relang: run,
    snapshot: () => ({ text: edA.value, text2: edB.value }),
    open: p => { edA.set(p.text); edB.set(p.text2 || ""); run(); },
  });
})();

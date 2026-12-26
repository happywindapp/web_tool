// Compose & Quick-Edit mode: build a FIX message from dictionary template or clone/edit an existing message,
// auto-compute BodyLength(9) & CheckSum(10), inject QA test faults, copy or push back into the Read input.
const FixComposeView = (() => {
  const esc = s => Dom.esc(s);
  let root = null, deps = null;
  const st = { begin: "FIX.4.4", msgType: "D", rows: [], sourceIdx: -1, fault: "", delim: "|" };
  const SAMPLE_DEFAULTS = {
    "34": "1", "49": "FIRM001", "56": "EXCH", "52": () => FixTime.now(), "60": () => FixTime.now(),
    "11": () => "ORD-" + Date.now().toString().slice(-6), "55": "ABC12401", "54": "1", "38": "1000", "40": "2",
    "44": "100000", "59": "0", "1": "001C000101", "2": "001C000102", "369": "0", "448": "001", "449": "001",
    "549": "1", "640": "100000", "6363": "1", "6464": "0", "98": "0", "108": "30",
  };
  const defVal = tag => { const d = SAMPLE_DEFAULTS[tag]; return typeof d === "function" ? d() : (d ?? ""); };

  function loadTemplate(msgType) {
    const dict = deps.dict(), m = dict.msgs.get(msgType);
    st.msgType = msgType; st.sourceIdx = -1; st.fault = "";
    const seen = new Set(["8", "9", "10", "35"]);
    const rows = [{ tag: "35", value: msgType }];
    const push = tag => { if (!seen.has(tag)) { seen.add(tag); rows.push({ tag, value: defVal(tag) }); } };
    for (const t of dict.headerReq) push(t);
    if (m) for (const t of m.req) push(t);
    st.rows = rows;
  }

  function loadFromMessage(msg, idx) {
    st.sourceIdx = idx; st.fault = "";
    const f8 = msg.fields.find(f => f.tag === "8");
    st.begin = f8 ? f8.value : "FIX.4.4";
    st.msgType = msg.type || "D";
    st.delim = msg.delim || "|";
    st.rows = msg.fields.filter(f => f.tag !== null && f.tag !== "8" && f.tag !== "9" && f.tag !== "10")
      .map(f => ({ tag: f.tag, value: f.value }));
  }

  function buildWire(delim) {
    const clean = st.rows.filter(r => /^\d+$/.test(r.tag.trim())).map(r => ({ tag: r.tag.trim(), value: r.value }));
    if (st.fault === "bad-enum") {
      const enums = FixDict.field(deps.dict(), "54").enums;
      let code = "0".codePointAt(0);
      while (enums.has(String.fromCodePoint(code)) || "=|".includes(String.fromCodePoint(code))) code++;
      const value = String.fromCodePoint(code);
      const side = clean.find(f => f.tag === "54");
      if (side) side.value = value;
      else clean.push({ tag: "54", value });
    }
    let fields = FixCodec.rebuild([{ tag: "8", value: st.begin }, ...clean]);
    if (st.fault === "bad-cs") fields[fields.length - 1] = { tag: "10", value: "999" };
    else if (st.fault === "bad-len") fields[1] = { tag: "9", value: String(Number(fields[1].value) + 7) };
    else if (st.fault === "no-10") fields = fields.slice(0, -1);
    return FixCodec.toWire(fields, delim);
  }

  function updatePreview() {
    if (!root) return;
    const dict = deps.dict(), wirePipe = buildWire("|");
    const analysed = FixCheck.analyse({ line: 1, prefix: "", raw: wirePipe, delim: "|" }, dict);
    const prev = root.querySelector("#cpWire"), status = root.querySelector("#cpStatus");
    prev.textContent = wirePipe;
    const errs = analysed.issues.filter(x => x.level === "error").length;
    const warns = analysed.issues.filter(x => x.level === "warn").length;
    status.innerHTML = analysed.issues.length
      ? `<span class="${errs ? "lv-error" : warns ? "lv-warn" : "muted"}">${esc(T("Kiểm tra: {e} lỗi · {w} cảnh báo", { e: errs, w: warns }))}</span>` +
        `<ul class="issues">${analysed.issues.map(x => `<li class="${x.level}">${esc(T(x.key, x.params))}</li>`).join("")}</ul>`
      : `<span class="good">✔ ${esc(T("Hợp lệ (9 BodyLength & 10 CheckSum tự tính đúng)."))}</span>`;
  }

  function render() {
    if (!root) return;
    const dict = deps.dict();
    if (!st.rows.length) loadTemplate(st.msgType);
    const msgOpts = [...dict.msgs.entries()].sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, v]) => `<option value="${esc(k)}" ${k === st.msgType ? "selected" : ""}>${esc(`${k} · ${v.name}`)}</option>`).join("");
    const rowsHtml = st.rows.map((r, k) => {
      const def = FixDict.field(dict, r.tag), en = def && def.enums;
      const valCtrl = en && en.size && en.size <= 40
        ? `<select class="cp-v" data-k="${k}">${!en.has(r.value) ? `<option value="${esc(r.value)}" selected>${esc(r.value)}</option>` : ""}` +
          [...en.entries()].map(([ev, em]) => `<option value="${esc(ev)}" ${ev === r.value ? "selected" : ""}>${esc(`${ev} = ${em}`)}</option>`).join("") + `</select>`
        : `<input type="text" class="cp-v" data-k="${k}" value="${esc(r.value)}">`;
      return `<tr data-k="${k}">` +
        `<td><input type="text" class="cp-t" data-k="${k}" value="${esc(r.tag)}" placeholder="tag"></td>` +
        `<td>${esc(def ? def.name : T("(không rõ)"))}</td>` +
        `<td>${valCtrl}</td>` +
        `<td class="muted">${esc(def ? def.type : "")}</td>` +
        `<td class="cp-ops"><button data-mv="-1" data-k="${k}" title="${esc(T("Lên"))}">↑</button><button data-mv="1" data-k="${k}" title="${esc(T("Xuống"))}">↓</button><button data-del="${k}" title="${esc(T("Xoá tag"))}">✕</button></td></tr>`;
    }).join("");

    root.innerHTML =
      `<div class="mode-bar">` +
        `<label class="chk">BeginString <input type="text" id="cpBegin" class="short" value="${esc(st.begin)}"></label>` +
        `<label class="chk">MsgType <select id="cpType">${msgOpts}</select></label>` +
        `<button id="cpNew">${esc(T("Nạp khung mẫu"))}</button>` +
        `<span class="sep"></span>` +
        `<button id="cpNow" title="${esc(T("Cập nhật 52/60 về giờ UTC hiện tại"))}">↻ ${esc(T("Giờ UTC"))}</button>` +
        `<button id="cpSeq" title="${esc(T("Tăng tag 34 MsgSeqNum thêm 1"))}">↻ +1 Seq</button>` +
        `<button id="cpId" title="${esc(T("Sinh mã ClOrdID (11) mới"))}">↻ ClOrdID</button>` +
        `<label class="chk">🧪 <select id="cpFault" title="${esc(T("Chèn lỗi test QA vào bản xem trước"))}">` +
          `<option value="" ${!st.fault ? "selected" : ""}>${esc(T("Không chèn lỗi"))}</option>` +
          `<option value="bad-cs" ${st.fault === "bad-cs" ? "selected" : ""}>${esc(T("Sai CheckSum (10)"))}</option>` +
          `<option value="bad-len" ${st.fault === "bad-len" ? "selected" : ""}>${esc(T("Sai BodyLength (9)"))}</option>` +
          `<option value="no-10" ${st.fault === "no-10" ? "selected" : ""}>${esc(T("Cắt mất tag 10"))}</option>` +
          `<option value="bad-enum" ${st.fault === "bad-enum" ? "selected" : ""}>${esc(T("Side (54) sai enum"))}</option>` +
        `</select></label>` +
      `</div>` +
      `<div class="cp-grid">` +
        `<div class="pane"><div class="bar"><b>${esc(T("Danh sách tag"))}</b>` +
          (st.sourceIdx >= 0 ? `<span class="muted">${esc(T("Đang sửa bản sao của message #{n}", { n: st.sourceIdx + 1 }))}</span>` : "") +
          `<button id="cpAdd">+ ${esc(T("Thêm tag"))}</button></div>` +
          `<div class="scroll"><table class="fields cp-table"><thead><tr><th>Tag</th><th>${esc(T("Tên"))}</th><th>${esc(T("Giá trị"))}</th><th>${esc(T("Kiểu"))}</th><th></th></tr></thead><tbody>${rowsHtml}</tbody></table></div></div>` +
        `<div class="pane"><div class="bar"><b>${esc(T("Bản xem trước (tự tính 9/10)"))}</b>` +
          `<button id="cpCopyPipe">${esc(T("Chép (|)"))}</button><button id="cpCopySoh">${esc(T("Chép (SOH)"))}</button>` +
          `<button id="cpAppend" class="main">➕ ${esc(T("Thêm vào ô Dữ liệu FIX"))}</button>` +
          (st.sourceIdx >= 0 ? `<button id="cpReplace">🔄 ${esc(T("Thay thế message #{n}", { n: st.sourceIdx + 1 }))}</button>` : "") +
        `</div><div class="scroll cp-prev-box"><pre id="cpWire" class="raw" data-i18n-skip></pre><div id="cpStatus"></div></div></div>` +
      `</div>`;

    root.querySelector("#cpBegin").oninput = e => { st.begin = e.target.value.trim() || "FIX.4.4"; updatePreview(); };
    root.querySelector("#cpType").onchange = e => { st.msgType = e.target.value; };
    root.querySelector("#cpNew").onclick = () => { loadTemplate(root.querySelector("#cpType").value); render(); };
    root.querySelector("#cpFault").onchange = e => { st.fault = e.target.value; updatePreview(); };
    root.querySelector("#cpNow").onclick = () => {
      const now = FixTime.now();
      for (const r of st.rows) if (r.tag === "52" || r.tag === "60") r.value = now;
      render();
    };
    root.querySelector("#cpSeq").onclick = () => {
      const r = st.rows.find(x => x.tag === "34");
      if (r) r.value = String((Number(r.value) || 0) + 1);
      else st.rows.push({ tag: "34", value: "1" });
      render();
    };
    root.querySelector("#cpId").onclick = () => {
      const r = st.rows.find(x => x.tag === "11");
      const id = "ORD-" + Date.now().toString().slice(-6);
      if (r) r.value = id; else st.rows.push({ tag: "11", value: id });
      render();
    };
    root.querySelector("#cpAdd").onclick = () => { st.rows.push({ tag: "", value: "" }); render(); const inputs = root.querySelectorAll(".cp-t"); if (inputs.length) inputs[inputs.length - 1].focus(); };
    root.querySelector(".cp-table").addEventListener("input", e => {
      const k = +e.target.dataset.k;
      if (e.target.classList.contains("cp-t")) { st.rows[k].tag = e.target.value; updatePreview(); }
      else if (e.target.classList.contains("cp-v")) { st.rows[k].value = e.target.value; updatePreview(); }
    });
    root.querySelector(".cp-table").addEventListener("change", e => {
      if (e.target.classList.contains("cp-t")) render();
      else if (e.target.classList.contains("cp-v")) { st.rows[+e.target.dataset.k].value = e.target.value; updatePreview(); }
    });
    root.querySelector(".cp-table").addEventListener("click", e => {
      const del = e.target.closest("[data-del]"), mv = e.target.closest("[data-mv]");
      if (del) { st.rows.splice(+del.dataset.del, 1); render(); }
      else if (mv) {
        const k = +mv.dataset.k, d = +mv.dataset.mv, to = k + d;
        if (to >= 0 && to < st.rows.length) { [st.rows[k], st.rows[to]] = [st.rows[to], st.rows[k]]; render(); }
      }
    });
    const copyAs = async delim => {
      const ok = await Dom.copy(buildWire(delim));
      LinkIO.note(ok ? T("✔ Đã chép.") : T("✖ Trình duyệt chặn sao chép."), ok ? "good" : "bad");
    };
    root.querySelector("#cpCopyPipe").onclick = () => copyAs("|");
    root.querySelector("#cpCopySoh").onclick = () => copyAs(FixCodec.SOH);
    root.querySelector("#cpAppend").onclick = () => deps.appendMessage(buildWire("|"));
    const rep = root.querySelector("#cpReplace");
    if (rep) rep.onclick = () => deps.replaceMessage(st.sourceIdx, buildWire(st.delim));
    updatePreview();
  }

  function openMessage(msg, idx) { loadFromMessage(msg, idx); render(); }
  function openTemplate(msgType) { loadTemplate(msgType); render(); }
  function init(container, d) { root = container; deps = d; }
  return { init, render, openMessage, openTemplate };
})();

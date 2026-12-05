// Editable result pane: hand edits flow back to the source editor (⇄ on by default for lossless ops, off for lossy ones, "←" applies by hand), and a hand edit that is not synced pins the result until the next explicit run.
const TwoWayOut = (() => {
  // tab: Workbench id · src: source LineEditor · out: result <textarea> · bar: pane header · kind(): colour kind · reverse(text) → source text (throws while half-typed, null = one-way) · onSynced(text) after a write-back · applyBtn: optional manual "←".
  function attach({ tab, src, out, bar, kind, reverse, onSynced = () => {}, applyBtn = null }) {
    const outEd = LineEditor(out, { highlight: kind, onChange: () => typed() });
    const box = document.createElement("label"), cb = document.createElement("input"), label = document.createElement("span"), status = document.createElement("span");
    box.className = "chk tw-sync";
    cb.type = "checkbox";
    status.className = "tw-st muted";
    box.append(cb, label);
    bar.querySelector("b").after(box, status);
    let shown = "", op = { key: "", lossy: true, reversible: false }, override = null, kept = false;
    const st = { pinned: false };
    const syncOn = () => op.reversible && (override ?? !op.lossy);
    const say = (msg, cls = "muted") => { status.textContent = msg; status.className = "tw-st " + cls; };

    function labels() {
      label.textContent = T("⇄ Tự đồng bộ về nguồn");
      box.title = op.reversible
        ? T("Sửa ở ô Kết quả sẽ tự ghi ngược về ô nguồn. Mặc định tắt với phép làm mất thông tin (thu gọn markup, chuyển định dạng, sắp xếp khoá…) — khi đó dùng nút ← để áp tay.")
        : T("Phép này không chuyển ngược về nguồn được — sửa ở ô Kết quả chỉ để chép / tải về.");
      cb.checked = syncOn();
      cb.disabled = !op.reversible;
      if (applyBtn) { applyBtn.textContent = T("← Áp về nguồn"); applyBtn.title = T("Chuyển nội dung ô Kết quả ngược về định dạng nguồn rồi ghi vào ô bên trái"); applyBtn.disabled = !op.reversible; }
    }

    // Forward run result (info: { key, lossy, reversible }); a new kind of run resets the user's ⇄ choice.
    function show(text, info) {
      if (info.key !== op.key) override = null;
      op = info; shown = text; st.pinned = false; kept = false;
      outEd.set(text);
      labels();
      say("");
    }

    function typed() {
      if (outEd.value === shown) return;
      if (syncOn()) { push(false); return; }
      st.pinned = true;
      say(op.reversible ? T("Đã sửa tay — chưa áp về nguồn (bật ⇄ hoặc bấm ← để áp).") : T("Đã sửa tay — phép này không chuyển ngược về nguồn được."), "warn");
    }

    function push(manual) {
      const text = outEd.value;
      let next;
      try { next = reverse(text); }
      catch (e) {
        st.pinned = true;
        if (!(e instanceof Error) || e instanceof TypeError || e instanceof ReferenceError) console.error(e);
        say("⚠ " + (e?.message || e), "bad");
        return false;
      }
      if (next == null) { say(T("Phép này không chuyển ngược về nguồn được."), "warn"); return false; }
      if (next !== src.value) {
        // The first write-back of a run keeps the old source for "↶ Khôi phục bản trước".
        if (!kept) { Workbench.keep(tab); kept = true; }
        src.set(next);
      }
      shown = text; st.pinned = false;
      say(manual ? T("✔ Đã áp kết quả về ô nguồn.") : T("✔ Đã đồng bộ về nguồn"), "good");
      onSynced(text);
      return true;
    }

    cb.onchange = () => {
      override = cb.checked;
      if (cb.checked && outEd.value !== shown) push(false);
      else if (!cb.checked) say("");
    };
    if (applyBtn) applyBtn.onclick = () => { if (op.reversible) push(true); };
    TextSelSync.pair(src, outEd);
    labels();

    return {
      ed: outEd, st, show, labels,
      get value() { return outEd.value; },
      // A view of the result (e.g. the tree) changed it: treat as typed.
      edit(text) { outEd.set(text); typed(); },
      // Live re-run skips a hand-edited result; an explicit run asks first.
      mayReplace: explicit => !st.pinned || (explicit && confirm(T("Kết quả đã sửa tay và chưa áp về nguồn. Ghi đè bằng kết quả mới?"))),
    };
  }

  return { attach };
})();

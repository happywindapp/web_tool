// In PDF đề thi trắng (không lộ đáp án) kèm Phiếu đáp án tách sang trang cuối.
const StudyBlankPrint = (() => {
  const { el, LETTERS } = StudyExamUi;
  let activeCleanup = null;

  function print(core, ids, { minutes = 60, withExplain = false } = {}) {
    if (!ids?.length) return;
    if (activeCleanup) activeCleanup();
    const old = document.getElementById("print-blank");
    if (old) old.remove();

    const host = el("section", "print-blank");
    host.id = "print-blank";
    const head = el("div", "pb-head");
    const titleText = document.querySelector("header h1")?.textContent || core.code;
    head.append(
      el("h1", null, `ĐỀ THI THỬ: ${titleText}`),
      el("p", null, `Mã đề: ${core.code} · Số câu: ${ids.length} câu · Thời gian: ${minutes} phút · Ngày tạo: ${StudyExamUi.fmtDate(Date.now())}`),
      el("p", "pb-line", "Họ tên: ....................................................   Ngày làm: ..../..../........   Điểm: ......../10")
    );
    host.append(head);

    const orders = ids.map(id => StudyOptions.orderOf(core.bank[id]));
    const ansList = [];

    ids.forEach((id, i) => {
      const q = core.bank[id], ord = orders[i];
      const box = el("div", "pb-q");
      const qh = el("p", "pb-qt");
      qh.append(el("b", null, `Câu ${i + 1}: `), document.createTextNode(q.q));
      const ul = el("div", "pb-opts");
      ord.forEach((o, k) => {
        const line = el("div", "pb-opt");
        line.append(el("b", null, `${LETTERS[k]}. `), document.createTextNode(q.options[o]));
        ul.append(line);
      });
      box.append(qh, ul);
      host.append(box);
      const ansLetter = LETTERS[ord.indexOf(q.answer)];
      ansList.push({ no: i + 1, letter: ansLetter, topic: q.topic, explain: q.explain || "" });
    });

    const keySec = el("div", "pb-key");
    keySec.append(el("h2", null, `PHIẾU ĐÁP ÁN — ${core.code} (${ids.length} câu)`));
    const grid = el("div", "pb-grid");
    ansList.forEach(a => grid.append(el("div", "pb-cell", `${a.no}. ${a.letter}`)));
    keySec.append(grid);

    if (withExplain) {
      keySec.append(el("h3", null, "Giải thích ngắn"));
      const list = el("div", "pb-exps");
      ansList.forEach(a => {
        if (!a.explain) return;
        const p = el("p", "pb-exp");
        p.append(el("b", null, `Câu ${a.no} (${a.letter}): `), document.createTextNode(a.explain));
        list.append(p);
      });
      keySec.append(list);
    }
    host.append(keySec);
    document.body.append(host);

    const origTitle = document.title;
    const cleanup = () => {
      document.body.classList.remove("printing-blank");
      document.title = origTitle;
      host.remove();
      window.removeEventListener("afterprint", cleanup);
      if (activeCleanup === cleanup) activeCleanup = null;
    };
    activeCleanup = cleanup;
    window.addEventListener("afterprint", cleanup);
    document.body.classList.add("printing-blank");
    document.title = `${core.code}-de-trang-${StudyExamUi.fileStamp(Date.now())}`;
    window.print();
  }

  return { print };
})();

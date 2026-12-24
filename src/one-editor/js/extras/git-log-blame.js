// Read-only Git Blame of the active file (its HEAD version) into a text tab; running the command again stops a blame in progress.
const GitLogBlame = (() => {
  let running = null;

  async function blameActive() {
    if (running) { running.stop = true; return; }
    const doc = Views.activeDoc() && Docs.root(Views.activeDoc());
    if (!doc || !doc.handle || Docs.isList(doc)) { StatusBar.msg(T("Mở 1 file trong repo Git ở Explorer để xem Git Blame."), "warn"); return; }
    const job = running = { stop: false }, name = doc.name;
    let last = performance.now();
    const tick = async n => {
      if (performance.now() - last < 40) return;
      StatusBar.msg(T("Đang tính Git Blame “{name}”: đã xem {n} commit — chạy lại lệnh để dừng.", { name, n: I18n.num(n) }));
      await new Promise(r => setTimeout(r));
      last = performance.now();
      if (job.stop) throw new Error(T("Đã dừng."));
    };
    try {
      const hit = await GitHistoryTab.find(doc);
      if (!hit) { StatusBar.msg(T("File này không nằm trong repo Git đang mở ở Explorer."), "warn"); return; }
      const repo = await GitHistory.open(hit.repo), head = await repo.resolve("HEAD");
      const rows = await GitLogBlamePure.blame(repo, head.oid, hit.rel, { diff: LineDiff.diff, tick });
      if (!rows) { StatusBar.msg(T("“{name}” chưa có trong HEAD (file mới).", { name }), "warn"); return; }
      const out = rows.map(r => (r.mark || " ") + r.short + "  " + r.date + "  " + r.author.padEnd(16).slice(0, 16) + "  " + String(r.line).padStart(4) + " | " + r.text);
      const gi = Views.count > 1 ? Views.other(Views.focused) : Views.focused;
      Views.open(Docs.create({ kind: "temp", name: name + ".blame.txt", lang: "Plain Text", text: out.join("\n") + "\n", readOnly: true }), gi, true);
      const unk = rows.filter(r => r.mark === "?").length, old = rows.filter(r => r.mark === "^").length;
      StatusBar.msg(T("✔ Git Blame “{name}” ({n} dòng từ {c} commit).", { name, n: I18n.num(rows.length), c: I18n.num(new Set(rows.map(r => r.oid)).size) })
        + (unk ? " " + T("{n} dòng ghi “?”: khác biệt quá lớn, không chắc commit.", { n: I18n.num(unk) }) : "") + (old ? " " + T("{n} dòng ghi “^”: lịch sử bị cắt ở đó, có thể cũ hơn.", { n: I18n.num(old) }) : "")
        + (doc.dirty ? " " + T("Tính trên bản HEAD, không gồm phần chưa lưu.") : ""), unk ? "warn" : "good");
    } catch (e) {
      StatusBar.msg(job.stop ? e.message : e.code === "EBIGPACK" ? e.message : T("Không tính được Git Blame: {msg}", { msg: e.message }), job.stop || e.code ? "warn" : "bad");
    } finally { if (running === job) running = null; }
  }

  return { blameActive };
})();

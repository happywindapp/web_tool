// Read-only Git Log & Git Blame using the already-vendored isomorphic-git + GitHandleFs (zero writes to .git).
const GitLogBlame = (() => {
  const MAX_LOG = 50, MAX_BLAME_DEPTH = 150;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  async function openLog(repoNode) {
    if (!repoNode?.handle) { StatusBar.msg(T("Chưa mở repo Git có quyền đọc .git."), "warn"); return; }
    try {
      await VendorPaths.load("isoGit");
      const fs = GitHandleFs.create(repoNode.handle);
      if (await GitStatusModel.packBytes(fs) > GitStatusModel.MAX_PACK_BYTES) {
        StatusBar.msg(T("“{name}”: packfile git lớn hơn 300 MB — không đọc log để khỏi treo trang.", { name: repoNode.name }), "warn");
        return;
      }
      StatusBar.msg(T("Đang đọc Git Log “{name}”…", { name: repoNode.name }));
      const commits = await git.log({ fs, dir: "/", depth: MAX_LOG });
      const lines = [
        "# Git Log — " + repoNode.name + " (" + commits.length + " commits)",
        "",
        "| SHA | Date | Author | Message |",
        "|---|---|---|---|",
        ...commits.map(c => {
          const msg = String(c.commit.message || "").split("\n")[0].replace(/\|/g, "\\|");
          return "| `" + GitLogBlamePure.shortOid(c.oid) + "` | " + GitLogBlamePure.formatDate(c.commit.author.timestamp) + " | " + (c.commit.author.name || "?").replace(/\|/g, "\\|") + " | " + msg + " |";
        }),
      ];
      const doc = Docs.create({ kind: "temp", name: repoNode.name + ".git-log.md", lang: "Markdown", text: lines.join("\n") + "\n", readOnly: true });
      Views.open(doc, Views.focused, true);
      OutputLink.run(doc, "md-preview");
      StatusBar.msg(T("✔ Đã đọc {n} commit gần nhất của “{name}”.", { n: commits.length, name: repoNode.name }), "good");
    } catch (e) {
      StatusBar.msg(T("Không đọc được Git Log: {msg}", { msg: e.message }), "bad");
    }
  }

  async function findRepoAndRel(doc) {
    if (!doc?.handle) return null;
    for (const r of GitStatus.list()) {
      const rel = await r.node.handle.resolve(doc.handle).catch(() => null);
      if (rel?.length) return { repo: r.node, rel: rel.join("/") };
    }
    return null;
  }

  async function blameActive() {
    const doc = Views.activeDoc() && Docs.root(Views.activeDoc());
    if (!doc || !doc.handle || Docs.isList(doc)) { StatusBar.msg(T("Mở 1 file trong repo Git ở Explorer để xem Git Blame."), "warn"); return; }
    const hit = await findRepoAndRel(doc);
    if (!hit) { StatusBar.msg(T("File này không nằm trong repo Git đang mở ở Explorer."), "warn"); return; }
    try {
      await VendorPaths.load("isoGit");
      const fs = GitHandleFs.create(hit.repo.handle);
      if (await GitStatusModel.packBytes(fs) > GitStatusModel.MAX_PACK_BYTES) {
        StatusBar.msg(T("“{name}”: packfile git lớn hơn 300 MB — không đọc blame.", { name: hit.repo.name }), "warn");
        return;
      }
      StatusBar.msg(T("Đang tính Git Blame cho “{name}”…", { name: doc.name }));
      const commits = await git.log({ fs, dir: "/", filepath: hit.rel, depth: MAX_BLAME_DEPTH });
      if (!commits.length) { StatusBar.msg(T("“{name}” chưa có commit nào.", { name: doc.name }), "warn"); return; }
      const snaps = [];
      for (const c of commits) {
        try {
          const { blob } = await git.readBlob({ fs, dir: "/", oid: c.oid, filepath: hit.rel });
          snaps.push({ oid: c.oid, author: c.commit.author.name, time: c.commit.author.timestamp, message: c.commit.message, text: new TextDecoder().decode(blob) });
        } catch { /* deleted or renamed before this commit */ }
      }
      const rows = GitLogBlamePure.blame(snaps, (a, b) => SeqDiff.diff(a, b, 1500));
      const out = rows.map(r => r.short + "  " + r.date + "  " + r.author.padEnd(16).slice(0, 16) + "  " + String(r.line).padStart(4) + " | " + r.text);
      const gi = Views.count > 1 ? Views.other(Views.focused) : Views.focused;
      const d = Docs.create({ kind: "temp", name: doc.name + ".blame.txt", lang: "Plain Text", text: out.join("\n") + "\n", readOnly: true });
      Views.open(d, gi, true);
      StatusBar.msg(T("✔ Git Blame “{name}” ({n} dòng từ {c} commit).", { name: doc.name, n: rows.length, c: snaps.length }), "good");
    } catch (e) {
      StatusBar.msg(T("Không tính được Git Blame: {msg}", { msg: e.message }), "bad");
    }
  }

  return { openLog, blameActive };
})();

// Right side of the Git history tab: a commit (message + changed files), one file's version, or the files between two refs; a file opens old | new side by side, read-only.
const GitHistoryDetail = (() => {
  const SHOW = 500, P = GitLogBlamePure, { mk, button } = PowerUi, ST = { A: "Thêm", M: "Sửa", D: "Xoá" };
  const shallowText = () => T("Hết lịch sử có trên máy (repo clone nông — shallow).");

  async function commit(v, c, tick, live) {
    GitHistoryView.select(v, c.oid);
    const parent = c.parents[0] ? await v.repo.commit(c.parents[0]) : null, head = mk("div", "gh-head"), sha = mk("div", "gh-sha"), box = mk("div", "gh-files");
    if (!live()) return;
    sha.append(mk("code", "", c.oid), button("⧉", async () => { const ok = await Dom.copy(c.oid); StatusBar.msg(ok ? T("✔ Đã chép SHA.") : T("Không chép được — trình duyệt chặn clipboard."), ok ? "good" : "bad"); }, T("Chép SHA đầy đủ")));
    head.append(sha, mk("div", "gh-date", c.author + " · " + P.formatDate(c.when)), mk("pre", "gh-body-msg", c.message.trim()));
    if (c.parents.length > 1) head.append(mk("div", "rp-none", T("Merge commit: file đổi so với parent đầu tiên {sha}.", { sha: P.shortOid(c.parents[0]) })));
    if (c.parents[0] && !parent) head.append(mk("div", "rp-none", shallowText() + " " + T("Không có bản trước để so, mọi file hiện là mới.")));
    v.ui.side.replaceChildren(head, box);
    if (v.rec.rel) { await oneFile(v, c, parent, box, live); return; }
    box.append(mk("div", "rp-none", T("Đang so 2 cây thư mục…")));
    const files = await v.repo.changes(parent, c, tick);
    if (live()) list(v, box, files, parent ? P.shortOid(parent.oid) : "", P.shortOid(c.oid));
  }

  // This version of the file against the one before it, or against the file on disk / in its tab.
  async function oneFile(v, c, parent, box, live) {
    const rel = v.rec.rel, name = rel.split("/").pop(), short = P.shortOid(c.oid), b = await v.repo.file(c, rel), a = parent && await v.repo.file(parent, rel);
    if (!live()) return;
    const now = button(T("≠ So với bản đang mở"), async () => {
      const r = GitStatus.list().find(x => x.node.path === v.rec.path), same = !!r && await r.node.handle.isSameEntry(v.repo.node.handle);
      if (!same) { StatusBar.msg(T("Folder “{name}” chưa mở trong Explorer — mở lại folder để đọc lịch sử.", { name: v.rec.path }), "warn"); return; }
      const t = await textOf(v, b, name);
      const doc = t === null ? null : await GitPanel.openFile(r, { path: rel, name });
      if (doc) { ReadOnlyCompare.open(doc, name + " @ " + short, t); PhoneLayout.show(Views.where(doc.id) + 1); }
    });
    now.disabled = !b;
    const acts = mk("div", "sql-actions");
    acts.append(button(T("≠ So với bản trước"), () => diff(v, { path: rel, a, b }, parent ? P.shortOid(parent.oid) : "", short)), now);
    box.append(mk("div", "rp-none", !a ? T("Commit này tạo ra file.") : !b ? T("Commit này xoá file.") : T("Commit này sửa file.")), acts);
  }

  // Files from ref a to ref b.
  async function compare(v, a, b, tick, live) {
    const A = await v.repo.resolve(a), B = await v.repo.resolve(b), head = mk("div", "gh-head"), box = mk("div", "gh-files");
    if (!live()) return;
    GitHistoryView.select(v, "");
    head.append(mk("b", "", a + " → " + b), mk("div", "gh-date", P.shortOid(A.oid) + " → " + P.shortOid(B.oid)));
    box.append(mk("div", "rp-none", T("Đang so 2 cây thư mục…")));
    v.ui.side.replaceChildren(head, box);
    const files = await v.repo.changes(A, B, tick);
    if (live()) list(v, box, files, P.shortOid(A.oid), P.shortOid(B.oid));
  }

  function list(v, box, files, from, to) {
    const q = mk("input", "gh-q", null, { type: "text", spellcheck: false, placeholder: T("lọc file…") }), rows = mk("div"), n = I18n.num, count = k => n(files.filter(f => f.st === k).length);
    q.setAttribute("aria-label", q.placeholder);
    const draw = max => {
      const hit = files.filter(f => f.path.toLowerCase().includes(q.value.toLowerCase()));
      rows.replaceChildren(...hit.slice(0, max).map(f => {
        const b = button("", () => diff(v, f, from, to)), s = mk("span", "gh-st gh-st" + f.st, f.st);
        b.className = "gh-file"; b.disabled = f.sub; s.title = T(ST[f.st]);
        b.append(s, mk("span", "gh-path", f.path + (f.sub ? " (submodule)" : "")));
        return b;
      }));
      if (hit.length > max) { const m = button(T("Hiện hết {n} file", { n: n(hit.length) }), () => draw(Infinity)); m.className = "gh-more"; rows.append(m); }
    };
    q.oninput = Dom.debounce(() => draw(SHOW), 150);
    box.replaceChildren(mk("div", "gh-sum", files.length ? T("{n} file: {a} thêm · {m} sửa · {d} xoá — bấm file để so 2 bản", { n: n(files.length), a: count("A"), m: count("M"), d: count("D") }) : T("Không có file nào khác.")), ...(files.length > 12 ? [q] : []), rows);
    draw(SHOW);
  }

  // Blob text ("" without a blob), or null after telling why it cannot be shown.
  async function textOf(v, oid, name) {
    if (!oid) return "";
    const r = await v.repo.blob(oid);
    if (r.text !== undefined) return r.text;
    StatusBar.msg(r.big ? T("“{name}” lớn hơn 5 MB — không so sánh.", { name }) : T("“{name}” là file nhị phân — không so sánh.", { name }), "warn");
    return null;
  }

  // Old version left, new version right; the pair opened before is replaced.
  async function diff(v, f, from, to) {
    const name = f.path.split("/").pop(), a = await textOf(v, f.a, name), b = a === null ? null : await textOf(v, f.b, name);
    if (b === null) return;
    Docs.list().filter(d => d.ghPair).forEach(d => Views.close(d.id, true));
    const lang = LangDetect.detect(name, b || a).id;
    Views.focus(0);
    if (!f.a || !f.b) {
      ReadOnlyCompare.alone(name + " @ " + (f.b ? to : from), lang, f.b ? b : a).ghPair = true;
      PhoneLayout.show(1);
      StatusBar.msg(f.b ? T("“{name}” là file mới — chỉ có 1 bản.", { name }) : T("“{name}” bị xoá — đây là bản trước khi xoá.", { name }));
      return;
    }
    const old = ReadOnlyCompare.alone(name + " @ " + from, lang, a);
    old.ghPair = true;
    ReadOnlyCompare.open(old, name + " @ " + to, b, { ghPair: true });
  }

  return { commit, compare };
})();

// Git history tab view: commit list (50 per page, ref picker, filter over the loaded ones) beside the picked commit; one-file mode lists the commits that change it. Commit / compare details: GitHistoryDetail.
const GitHistoryView = (() => {
  const FULL = { branch: "refs/heads/", remote: "refs/remotes/", tag: "refs/tags/" }, PAGE = 50, views = new Map(), P = GitLogBlamePure, { mk, button } = PowerUi;

  function build(doc) {
    const v = { doc, rec: GitHistoryTab.rec(doc.id), repo: null, refs: [], commits: [], walk: null, done: false, sel: "", jobs: {} };
    const ref = mk("select"), q = mk("input", "gh-q", null, { type: "text", spellcheck: false }), refsBar = GitCompareRefs.bar(v, (a, b) => { if (v.repo) work(v, "side", (tick, live) => GitHistoryDetail.compare(v, a, b, tick, live)); });
    const again = button("↻", () => start(v)), stop = button("", () => { for (const j of Object.values(v.jobs)) if (j) j.stop = true; });
    const cmp = button("", () => { refsBar.root.hidden = !refsBar.root.hidden; if (!refsBar.root.hidden) refsBar.focus(); });
    const root = mk("div", "fi gh"), bar = mk("div", "fi-bar gh-bar"), body = mk("div", "gh-body"), list = mk("div", "gh-list"), side = mk("div", "gh-side"), title = mk("b", "tr-title"), info = mk("span", "fi-count");
    v.ui = { root, ref, q, again, cmp, stop, list, side, title, info, refsBar };
    stop.hidden = refsBar.root.hidden = true;
    ref.onchange = () => load(v, true);
    q.oninput = Dom.debounce(() => paint(v), 200);
    bar.append(title, ref, q, again, cmp, stop, info);
    body.append(list, side);
    root.append(bar, refsBar.root, body);
    views.set(doc.id, v);
    labels(v);
    start(v);
    return v;
  }

  function labels(v) {
    const u = v.ui, rel = v.rec.rel;
    u.title.textContent = "⎇ " + (rel || v.rec.path.split("/").pop());
    u.title.title = rel ? v.rec.path + "/" + rel : v.rec.path;
    u.ref.title = T("Nhánh / tag để xem lịch sử");
    u.q.placeholder = T("lọc message, tác giả, SHA…"); u.q.setAttribute("aria-label", u.q.placeholder);
    u.again.title = T("Đọc lại lịch sử từ .git");
    u.cmp.textContent = T("⇄ So 2 nhánh"); u.cmp.title = T("Chọn 2 nhánh / tag / SHA để xem file khác nhau");
    u.cmp.hidden = !!rel;
    u.stop.textContent = T("■ Dừng"); u.stop.title = T("Dừng đọc lịch sử Git");
    u.refsBar.labels();
  }

  // One job per side ("list": paging, "side": details), so opening a commit does not break off a page being read. A newer job, a closed tab or ■ ends the older one at its next tick.
  async function work(v, slot, fn) {
    const job = { stop: false, dead: false };
    if (v.jobs[slot]) v.jobs[slot].dead = true;
    v.jobs[slot] = job;
    v.ui.stop.hidden = false;
    let last = performance.now();
    const tick = async n => {
      if (performance.now() - last > 40) { if (n && !job.dead) v.ui.info.textContent = T("đã xem {n} commit…", { n: I18n.num(n) }); await new Promise(r => setTimeout(r)); last = performance.now(); }
      if (job.dead) throw Object.assign(new Error("dead"), { dead: true });
      if (job.stop) throw Object.assign(new Error(T("Đã dừng.")), { stopped: true });
    };
    const live = () => !job.dead && views.get(v.doc.id) === v;
    try { return await fn(tick, live); }
    catch (e) {
      if (!live() || e.dead) return;
      v.ui.info.textContent = e.stopped ? e.message : "✖ " + e.message;
      StatusBar.msg(e.message, e.stopped || e.code ? "warn" : "bad");
    } finally { if (v.jobs[slot] === job) v.jobs[slot] = null; v.ui.stop.hidden = !v.jobs.list && !v.jobs.side; }
  }

  const note = (v, text, cls = "rp-none") => v.ui.list.replaceChildren(mk("div", cls, text));

  const kill = v => { for (const j of Object.values(v.jobs)) if (j) j.dead = true; };

  // (Re)reads the repo; after F5 the folder may not be open yet.
  function start(v) {
    const r = GitStatus.list().find(x => x.node.path === v.rec.path), u = v.ui;
    kill(v);
    Object.assign(v, { repo: null, walk: null, commits: [], sel: "", waiting: !r });
    u.side.replaceChildren();
    u.info.textContent = "";
    if (!r) { note(v, T("Folder “{name}” chưa mở trong Explorer — mở lại folder để đọc lịch sử.", { name: v.rec.path })); return; }
    v.rec.handle = r.node.handle;
    note(v, T("Đang đọc lịch sử Git…"));
    return work(v, "list", async (tick, live) => {
      let repo, refs, branch;
      try { repo = await GitHistory.open(r.node); refs = await repo.refs(); branch = await repo.branch(); }
      catch (e) { if (live()) note(v, e.message, "rp-none rx-bad"); throw e; }
      if (!live()) return;
      Object.assign(v, { repo, refs });
      const keep = u.ref.value, group = (label, kind) => { const g = mk("optgroup"); g.label = label; g.append(...refs.filter(x => x.kind === kind).map(x => new Option(x.name, FULL[kind] + x.name))); return g.children.length ? [g] : []; };
      u.ref.replaceChildren(new Option("HEAD" + (branch ? " (" + branch + ")" : ""), "HEAD"), ...group(T("Nhánh"), "branch"), ...group("Remote", "remote"), ...group("Tag", "tag"));
      u.ref.value = keep || "HEAD";
      if (!u.ref.value) u.ref.value = "HEAD";
      u.refsBar.fill(refs, branch);
      await page(v, true, tick, live);
      if (refs.cut) StatusBar.msg(T("Repo có quá nhiều nhánh / tag — bỏ {n} mục cuối, vẫn gõ tên ở “So 2 nhánh” được.", { n: I18n.num(refs.cut) }), "warn");
    });
  }
  const load = (v, fresh) => v.repo && work(v, "list", (tick, live) => page(v, fresh, tick, live));

  async function page(v, fresh, tick, live) {
    if (fresh) {
      if (v.jobs.side) v.jobs.side.dead = true;
      Object.assign(v, { commits: [], walk: null, done: false, shallow: false, sel: "" });
      v.ui.side.replaceChildren();
      let head;
      try { head = await v.repo.resolve(v.ui.ref.value); }
      catch (e) { if (live()) note(v, e.code === "ENOREF" && v.ui.ref.value === "HEAD" ? T("Repo chưa có commit nào.") : e.message); if (e.code === "ENOREF") return; throw e; }
      v.walk = await P.walker(v.repo, head.oid, v.rec.rel);
    }
    let r;
    try { r = await v.walk.next(PAGE, tick); } catch (e) { if (live()) { v.halted = true; paint(v); } throw e; }
    if (!live()) return;
    v.commits.push(...r.commits);
    Object.assign(v, { done: r.done, shallow: r.shallow, halted: false });
    paint(v);
    if (fresh && v.rec.rel && v.commits.length) work(v, "side", (tick, live) => GitHistoryDetail.commit(v, v.commits[0], tick, live));
  }

  function paint(v) {
    if (!v.walk) return;
    const words = v.ui.q.value.toLowerCase().split(/\s+/).filter(Boolean), at = new Map(), n = I18n.num;
    v.refs.forEach(r => at.set(r.oid, [...(at.get(r.oid) || []), r]));
    const rows = v.commits.filter(c => { const s = (c.author + " " + c.message).toLowerCase(); return words.every(w => s.includes(w) || c.oid.startsWith(w)); });
    v.ui.list.replaceChildren(...rows.map(c => {
      const b = mk("button", "gh-row" + (c.oid === v.sel ? " on" : ""), null, { type: "button" }), top = mk("span", "gh-top");
      b.dataset.oid = c.oid;
      top.append(mk("code", "", P.shortOid(c.oid)), mk("span", "", P.formatDate(c.when)), mk("span", "gh-who", c.author), ...(at.get(c.oid) || []).slice(0, 6).map(r => mk("span", "gh-ref gh-" + r.kind, r.name)));
      b.append(mk("span", "gh-msg", c.message.split("\n")[0] || "—"), top);
      b.onclick = () => work(v, "side", (tick, live) => GitHistoryDetail.commit(v, c, tick, live));
      return b;
    }));
    if (!rows.length) v.ui.list.append(mk("div", "rp-none", v.halted ? T("Đã dừng — bấm “Tải thêm” để đọc tiếp.") : v.commits.length ? T("Không có commit nào khớp trong số đã tải.") : T("Không có commit nào đụng file này.")));
    if (!v.done) { const m = button(T("Tải thêm {n} commit", { n: PAGE }), () => load(v, false)); m.className = "gh-more"; v.ui.list.append(m); }
    else if (v.shallow) v.ui.list.append(mk("div", "rp-none", T("Hết lịch sử có trên máy (repo clone nông — shallow).")));
    v.ui.info.textContent = words.length ? T("{n} khớp / {all} commit đã tải", { n: n(rows.length), all: n(v.commits.length) }) : T("{n} commit", { n: n(v.commits.length) + (v.done ? "" : "+") });
  }

  function select(v, oid) {
    v.sel = oid;
    v.ui.list.querySelectorAll(".gh-row").forEach(b => b.classList.toggle("on", b.dataset.oid === oid));
  }

  function mount(g) {
    const doc = Docs.get(g.active);
    for (const [id, x] of views) if (id !== g.active && x.ui.root.parentNode === g.el) x.ui.root.hidden = true;
    if (g.ghPh) g.ghPh.hidden = true;
    if (doc?.kind !== "githist" || !GitHistoryTab.rec(doc.id)) return;
    const v = views.get(doc.id) || build(doc);
    g.el.classList.add("is-folder");
    if (v.ui.root.parentNode !== g.el) g.el.append(v.ui.root);
    v.ui.root.hidden = false;
  }

  Docs.on((type, doc) => { const v = type === "remove" && views.get(doc.id); if (v) { kill(v); v.ui.root.remove(); views.delete(doc.id); } });
  GitStatus.onChange(() => { for (const v of views.values()) if (v.waiting) start(v); });
  I18n.onChange(() => { for (const v of views.values()) { labels(v); start(v); } });
  return { mount, select, restart: id => { const v = views.get(id); if (v) start(v); } };
})();

// My operations: the list in IndexedDB meta "myOps", each one registered as a ▶ operation and a Palette command. Code runs only in the sandbox (MyOpsRunner, extras), never here.
const MyOps = (() => {
  const GROUP = "Phép của tôi", KEY = "myOps", heard = new Set();
  let list = [], ready = null, channel = null;
  const label = o => "ƒ " + o.name, get = id => list.find(o => o.id === id) || null;

  function show(next) {
    const before = JSON.stringify(list.map(o => [o.id, o.name, o.ok])), gone = list.filter(o => !next.some(x => x.id === o.id)), had = new Set(list.map(o => o.id));
    list = next;
    for (const o of gone) { OutputOps.unregister(o.id); Commands.remove("op-" + o.id); }
    for (const o of list) {
      OutputOps.register(o.id, { label: label(o), group: GROUP, lang: c => c.outLang || get(o.id)?.lang || c.lang, live: true, run: (t, c) => run(o.id, t, c) });
      if (!had.has(o.id)) Commands.add("op-" + o.id, () => T(GROUP) + ": " + (get(o.id)?.name || ""), null, () => { const d = Views.activeDoc(); RunOp.pick(d, o.id); Toolbar.sync(); OutputLink.run(d, o.id); }, () => !!Views.activeDoc());
    }
    if (before !== JSON.stringify(list.map(o => [o.id, o.name, o.ok]))) Toolbar.fill();
    heard.forEach(f => f());
  }

  const read = async () => MyOpsPure.clean(await NotesDb.getMeta(KEY), true);
  const refresh = async () => { const next = await read(); if (JSON.stringify(next) !== JSON.stringify(list)) show(next); };
  const quietly = p => p.catch(e => console.warn("One Editor my operations:", e));
  function load() {
    return ready ??= (async () => {
      try { channel = new BroadcastChannel("web_tool.one-editor.my-ops"); channel.onmessage = () => quietly(refresh()); } catch { /* the check on return is enough */ }
      document.addEventListener("visibilitychange", () => { if (!document.hidden) quietly(refresh()); });
      await quietly(refresh());
    })();
  }

  // fn(stored list) → next list, in one transaction, so two windows never lose each other's operation.
  async function update(fn) {
    await load();
    const next = await NotesDb.updateMeta(KEY, v => MyOpsPure.clean(fn(MyOpsPure.clean(v, true)), true));
    if (!next) throw new Error(T("trình duyệt chặn IndexedDB"));
    show(next);
    channel?.postMessage(1);
    return next;
  }
  const save = rec => update(all => {
    const at = all.findIndex(o => o.id === rec.id);
    if (all.some(o => o.id !== rec.id && o.name === rec.name)) throw new Error(T("Đã có phép khác tên “{name}”, đổi @name trước.", { name: rec.name }));
    if (at < 0 && all.length >= MyOpsPure.MAX) throw new Error(T("Đã đủ {n} phép, xoá bớt trước.", { n: MyOpsPure.MAX }));
    return at < 0 ? [...all, rec] : all.with(at, rec);
  });
  const drop = id => update(all => all.filter(o => o.id !== id));
  const approve = o => update(all => all.map(x => x.id === o.id && x.code === o.code ? { ...x, ok: true } : x));

  async function run(id, text, c) {
    await PowerTools.load();
    return MyOpsUse.run(id, text, c);
  }
  return { GROUP, load, list: () => list, get, label, update, save, drop, approve, onChange: f => { heard.add(f); return () => heard.delete(f); } };
})();

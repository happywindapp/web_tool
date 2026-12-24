// Named settings without data, kept in IndexedDB meta: { v, name, cfg }; one written by a newer version is refused, not guessed at.
const SavedConfigs = (() => {
  function create(meta, version, max = 50) {
    const all = async () => { const v = await NotesDb.getMeta(meta); return (Array.isArray(v) ? v : []).filter(x => x && typeof x.name === "string"); };
    const put = async list => { if (!(await NotesDb.putMeta(meta, list))) throw new Error(T("trình duyệt chặn IndexedDB")); };
    async function store(name, cfg) {
      const list = await all(), i = list.findIndex(x => x.name === name), x = { v: version, name, cfg };
      if (list[i]?.v > version) throw new Error(T("Cấu hình “{name}” do bản One Editor mới hơn lưu — đặt tên khác để không ghi đè.", { name }));
      if (i >= 0) list[i] = x; else if (list.length >= max) throw new Error(T("Đã đủ {n} cấu hình — xoá bớt trước.", { n: max })); else list.push(x);
      await put(list);
    }
    const drop = async name => put((await all()).filter(x => x.name !== name));
    async function get(name) {
      const x = (await all()).find(y => y.name === name);
      if (x && x.v !== version) throw new Error(T("Cấu hình “{name}” do bản One Editor mới hơn lưu — không áp được.", { name }));
      return x?.cfg || null;
    }
    return { all, store, drop, get };
  }
  return { create };
})();

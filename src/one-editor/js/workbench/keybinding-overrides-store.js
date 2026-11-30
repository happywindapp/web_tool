// Shortcut overrides in IndexedDB meta "keybindings" (backed up with the profile, R1); loaded after the editor is typeable, edited in ⚙ Settings ▸ Keyboard shortcuts (KeyEditor, extras).
const KeyStore = (() => {
  async function load() {
    const o = KeyBindings.clean(await NotesDb.getMeta("keybindings"));
    if (Object.keys(o).length) Commands.setOverrides(o);
  }

  // Applies at once; → "" when stored, else why not (blocked storage, quota…): the keys then work this session only.
  async function save(over) {
    Commands.setOverrides(over);
    try { return (await NotesDb.putMeta("keybindings", over)) ? "" : NotesDb.error || T("trình duyệt chặn IndexedDB"); }
    catch (e) { console.warn("One Editor: keybindings not saved", e); return e?.message || String(e); }
  }

  return { load, save };
})();

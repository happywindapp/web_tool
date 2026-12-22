// Compose drafts per tab + type (FinStore), share payload {type, values, off, head, nak, echo} with optional masking, hand-off of a composed message to the Read box.
const FinComposeShare = (() => {
  // ⚙ member BIC of the tab (03b FinMember, local only) as the BIC8 of the header slot; none ⇒ "" and the placeholder VSDDEMXX stays.
  const memberBic = tab => { const b = FinMember.get(tab).slice(0, 8); return FinComposeForm.bicOk(b) ? b : ""; };

  const lastType = tab => FinStore.get(`compose.${tab}`, "");
  const echoType = tab => FinStore.get(`compose.${tab}.echo`, "");
  const load = (tab, typeId) => clean(FinCatalog.type(typeId), FinStore.get(`compose.${tab}.${typeId}`, null));
  function save(tab, typeId, state) {
    FinStore.set(`compose.${tab}`, typeId);
    if (!FinCatalog.type(typeId).ack) FinStore.set(`compose.${tab}.echo`, typeId);
    return FinStore.set(`compose.${tab}.${typeId}`, state);
  }

  // Nothing typed (defaults only) ⇒ resetting or overwriting it loses nothing.
  const blank = s => !Object.keys(s.values || {}).length && !(s.off || []).length && !Object.keys(s.head || {}).length && !s.nak && !s.echo && (s.echoFrom || "last") === "last";

  // Untrusted state (link, old draft) ⇒ only known keys and shapes; indexes outside the form are dropped.
  function clean(t, s) {
    if (!t || !s || typeof s !== "object") return { values: {}, off: [] };
    const list = FinComposeForm.fields(t, !!(t.ack && s.nak)), idx = k => /^\d+$/.test(k) && +k < list.length;
    const optional = new Set(list.filter(f => !f.required).map(f => f.i));
    const values = {}, head = {};
    for (const [k, v] of Object.entries(s.values || {})) if (idx(k) && typeof v === "string") values[k] = v;
    for (const p of FinComposeForm.header(t)) if (typeof s.head?.[p.id] === "string") head[p.id] = s.head[p.id];
    const off = Array.isArray(s.off) ? [...new Set(s.off.filter(i => optional.has(i)))] : [];
    const out = { values, off, head, nak: !!(t.ack && s.nak) };
    if (t.ack && typeof s.echo === "string") out.echo = s.echo;
    if (t.ack && ["last", "paste", "none"].includes(s.echoFrom)) out.echoFrom = s.echoFrom;
    return out;
  }

  // Masked values: compose with every field present, mask the text, read the values back by field order (fails closed to the defaults).
  function maskValues(t, state) {
    const list = FinComposeForm.fields(t, state.nak);
    if (t.ack || !Object.keys(state.values).length) return { ...state.values };
    const text = FinCompose.compose(t.id, { values: state.values, nak: state.nak });
    const m = FinBlocks.parse(FinMask.mask(text).text).messages[0], items = m ? FinIdentify.view(m).items : [];
    if (items.length !== list.length) throw new Error(T("không che được giá trị đã nhập — bỏ tick “Che dữ liệu” hoặc sửa dòng bắt đầu bằng “:”"));
    return Object.fromEntries(Object.keys(state.values).map(k => [k, items[k].value]));
  }

  // echo: the original resolved by the mode (pasted or the last composed message); the member BIC never leaves the machine.
  function payload(t, state, masked, echo) {
    const bic = memberBic(t.profile), un = v => FinComposeForm.unmember(v, bic);
    const out = { type: t.id, values: masked ? maskValues(t, state) : { ...state.values } };
    if (state.off.length) out.off = state.off;
    if (Object.keys(state.head || {}).length) out.head = state.head;
    if (t.ack) {
      out.nak = !!state.nak;
      if (echo) out.echo = un(masked ? FinMask.mask(echo).text : echo);
    }
    for (const k of Object.keys(out.values)) out.values[k] = un(out.values[k]);
    return out;
  }

  // Link payload ⇒ {type, state} for this tab, or null when the type is not one of its types.
  function fromPayload(p, tab) {
    const t = p && FinCatalog.type(p.type);
    if (!t || t.profile !== tab) return null;
    const state = clean(t, p);
    if (t.ack && state.echo) state.echoFrom = "paste";
    return { type: t.id, state };
  }

  // Append to the Read box of the tab (after a "// file name" divider, keeping what is there) and select the new message.
  function toRead(text, name) {
    const tab = FinApp.state().tab, eol = text.includes("\r\n") ? "\r\n" : "\n";
    const base = FinTabs.draft(tab) === null ? "" : FinApp.state().text;
    const sep = base && !/\n$/.test(base) ? eol : "";
    const all = base + sep + "// " + name.replace(/[{}\r\n]/g, "_") + eol + text;
    if (!FinTabs.saveDraft(tab, all)) return false;
    const n = FinBlocks.parse(text).messages.length;
    FinApp.setMode("read");
    FinTabs.go(tab);
    FinApp.select(Math.max(0, FinApp.state().result.messages.length - n));
    return true;
  }

  return { memberBic, lastType, echoType, load, save, blank, clean, payload, fromPayload, toRead };
})();

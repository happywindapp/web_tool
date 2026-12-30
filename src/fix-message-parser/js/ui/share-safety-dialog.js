const ShareSafety = (() => {
  const unavailable = () => T("Không có Web Crypto. Hãy mở bằng HTTPS hoặc localhost để dùng link có mật khẩu.");
  const scan = payload => ShareScan.scan(payload, { sensitiveTags: Settings.sensitiveTags() });
  const messages = items => items.map(it => ({ fields: it.delim ? FixCodec.split(it.raw, it.delim) : [] }));

  function masked(payload, result, live, saving = false) {
    const copy = ShareScan.maskPayload(payload, result, saving);
    if (!Object.keys(copy.notes).length) return copy;
    const original = Notes.all();
    try {
      Notes.load(copy.notes);
      Notes.bind(messages(result.items));
      const list = Notes.byIndex();
      Notes.load({});
      Notes.bind(messages(FixLog.extract(copy.text).items));
      Notes.setByIndex(list);
      copy.notes = Notes.all();
      return copy;
    } finally {
      Notes.load(original);
      Notes.bind(live);
    }
  }

  function choose(result, notes, saving = false) {
    const dlg = $("safeDlg"), button = value => dlg.querySelector('button[value="' + value + '"]');
    $("safeTitle").textContent = saving ? T("Lưu phân tích") : T("Chia sẻ an toàn");
    $("safeCounts").textContent = saving ? T("Dữ liệu còn mật khẩu chưa che (554 hoặc 925).")
      : T("Dữ liệu này còn {n} giá trị đăng nhập / mật khẩu và {m} số tài khoản chưa che.", { n: result.login, m: result.account })
        + (result.other ? " " + T("Còn {n} giá trị nhạy cảm theo từ điển riêng.", { n: result.other }) : "");
    $("safeNotes").textContent = !saving && notes ? T("Link kèm {k} ghi chú, hãy tự xem lại nội dung.", { k: notes }) : "";
    button("mask").textContent = saving ? T("Che mật khẩu rồi lưu") : T("Che rồi chép link");
    button("plain").textContent = saving ? T("Vẫn lưu") : T("Vẫn chép link");
    button("encrypt").hidden = saving || !globalThis.crypto?.subtle;
    $("safeCrypto").textContent = !saving && !globalThis.crypto?.subtle ? unavailable() : "";
    return new Promise(resolve => {
      dlg.returnValue = "";
      dlg.onclose = () => {
        dlg.onclose = null;
        resolve(dlg.returnValue);
      };
      dlg.showModal();
    });
  }

  const exposed = payload => !DataMasking.on() && !DEMOS.isSample(payload.text) && scan(payload).values.size > 0;

  async function encode(payload, live) {
    if (!DataMasking.on() || DEMOS.isSample(payload.text)) return ShareCodec.encode(payload);
    const result = scan(payload);
    if (!result.values.size) return ShareCodec.encode(payload);
    const choice = await choose(result, Object.keys(payload.notes).length);
    if (choice === "plain") return ShareCodec.encode(payload);
    if (choice === "mask") return ShareCodec.encode(masked(payload, result, live()));
    if (choice !== "encrypt" || !globalThis.crypto?.subtle) return null;
    const pw = await Crypt.ask({ title: T("Link có mật khẩu"), confirm: true });
    return pw ? Crypt.encodeLink(payload, pw) : null;
  }

  async function unlock(raw) {
    if (!globalThis.crypto?.subtle) {
      LinkIO.note(unavailable(), "bad");
      return null;
    }
    let title = T("Mở link có mật khẩu");
    while (true) {
      const pw = await Crypt.ask({ title });
      if (!pw) return null;
      try { return await Crypt.decodeLink(raw, pw); }
      catch { title = Crypt.bad().message; }
    }
  }

  function initSaved(options, live) {
    const { saveBtn, snapshot } = options;
    let pending;
    const saved = SavedSessions({ ...options, snapshot: () => pending });
    const save = saveBtn.onclick;
    saveBtn.onclick = async () => {
      const payload = snapshot(), result = scan(payload);
      const choice = DataMasking.on() && result.passwords.size ? await choose(result, 0, true) : "plain";
      if (choice !== "mask" && choice !== "plain") return;
      pending = choice === "mask" ? masked(payload, result, live(), true) : payload;
      try { save(); } finally { pending = null; }
    };
    return saved;
  }

  return { encode, exposed, unlock, initSaved, masked };
})();

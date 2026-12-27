// Run from the repo root with puppeteer-core on NODE_PATH.
const pp = require("puppeteer-core");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const url = name => require("node:url").pathToFileURL("tools/" + name + ".html").href;
const errors = [], network = [];

async function page(browser, width, height) {
  const ctx = await browser.createBrowserContext(), p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.on("pageerror", e => errors.push(e.message));
  p.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await p.setRequestInterception(true);
  p.on("request", r => {
    if (!/^https?:/.test(r.url())) return r.continue();
    network.push(new URL(r.url()).host);
    return r.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  const mobile = width === 390 || height === 390;
  await p.setViewport({ width, height, isMobile: mobile, hasTouch: mobile });
  return p;
}

async function check(browser, width, height) {
  const p = await page(browser, width, height);
  const read = () => p.evaluate(() => [document.querySelector("#src").value,
    ...Array.from(document.querySelectorAll("#grid td[data-col=source]"), n => n.textContent)]);
  const click = id => p.evaluate(id => document.getElementById(id).click(), id);
  await p.emulateCPUThrottling(4);
  await p.goto(url("fix-message-parser") + "?demo=two-logs");
  await p.waitForSelector("#grid th[data-col=source]");
  console.log(width, "4x ms", await p.evaluate(() => Math.round(performance.getEntriesByType("navigation")[0].domInteractive)));
  await p.emulateCPUThrottling(1);
  const original = await read();
  for (const lang of ["vi", "en"]) for (const theme of ["light", "dark"]) {
    await p.evaluate((lang, theme) => {
      I18n.set(lang);
      const t = document.querySelector("#theme");
      t.value = theme;
      t.dispatchEvent(new Event("change"));
    }, lang, theme);
    await click("mergeTime");
    const info = await p.evaluate(() => {
      const d = document.querySelector("#dlg"), r = d.getBoundingClientRect(), q = s => document.querySelector(s);
      return [r.width <= innerWidth && r.height <= innerHeight, d.scrollWidth <= d.clientWidth + 1,
        q("#grid th[data-col=source]").textContent, document.querySelectorAll("#grid .log-copy").length,
        q("#grid .log-copy td").title, getComputedStyle(q("#grid .log-copy")).opacity];
    });
    assert.deepEqual(info, [true, true, lang === "vi" ? "Nguồn⇅" : "Source⇅", 3,
      lang === "vi" ? "Lặp lại message #3" : "Copy of message #3", "0.6"]);
    await p.click("#dlg button[type=submit]");
    const merged = await read();
    assert.notDeepEqual(merged, original);
    assert.equal(merged[0].split("\n").length, 13);
    await click("undo");
    assert.deepEqual(await read(), original);
  }
  if (width === 1440) await roundtrip(p, read, click);
  await p.browserContext().close();
}

async function roundtrip(p, read, click) {
  p.on("dialog", d => d.accept("test06"));
  await click("mergeTime");
  await p.evaluate(() => {
    document.querySelector("#dlg input").value = "7.25";
    document.querySelector("#dlg form").requestSubmit();
  });
  const merged = await read();
  assert.match(merged[0], /TZ S1 = \+7.25/);
  await click("saveBtn");
  await p.waitForSelector("#saved option:nth-child(2)");
  await p.evaluate(() => {
    const s = document.querySelector("#saved");
    document.querySelector("#src").value = "";
    s.selectedIndex = 1;
    s.dispatchEvent(new Event("change"));
  });
  assert.deepEqual(await read(), merged);
  const hash = await p.evaluate(() => ShareCodec.encode({ text: document.querySelector("#src").value, opts: {}, notes: {} }));
  await p.goto(url("fix-message-parser") + "#" + hash);
  await p.waitForFunction(() => document.querySelector("#src").value.includes("TZ S1"));
  assert.deepEqual(await read(), merged);
  await p.reload();
  await p.waitForSelector("#grid th[data-col=source]");
  assert.deepEqual(await read(), merged);
  await p.evaluate(() => document.querySelector("#grid [data-sort=source]").click());
  assert.deepEqual((await read()).slice(1), merged.slice(1).sort());
  const csv = await p.evaluate(() => {
    const msgs = FixLog.extract(document.querySelector("#src").value).items.map(it => FixCheck.analyse(it, FixDict.get("fix44")));
    LogSources.attach(document.querySelector("#src").value, msgs);
    const ctx = { multiSource: true, dict: FixDict.get("fix44"), cols: [], tz: "utc", inbound: () => false };
    ColView.set({ filters: [{ col: "source", op: "eq", v: "oms.log" }] });
    return Timeline.csv(msgs, Timeline.visible(msgs, { q: "" }, ctx), ctx);
  });
  assert.match(csv, /Source/);
  assert.equal(csv.split("\r\n").length, 6);
  assert.doesNotMatch(csv, /gateway\.log/);
  await p.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File([DEMOS.text("order")], "sample.log"));
    const f = document.querySelector("#file");
    f.files = dt.files;
    f.dispatchEvent(new Event("change"));
  });
  await p.waitForFunction(() => document.querySelector("#src").value === DEMOS.text("order"));
  assert.equal((await read()).length, 1);
  await p.reload();
  assert.ok(await p.evaluate(() => document.querySelector("#src").value === DEMOS.text("bcgd")));
  await filePicker(p, read);
  await storageLimits(p, read);
}

async function filePicker(p, read) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fix-picker-"));
  try {
    const files = ["a.log", "b.log"].map((name, i) => {
      const file = path.join(dir, name);
      fs.writeFileSync(file, "8=FIX.4.4|35=D|34=" + (i + 1) + "|49=A|56=B|");
      return file;
    });
    const input = await p.$("#file"), note = () => p.$eval("#note", n => [n.className, n.textContent]);
    await input.uploadFile(...files);
    await p.waitForFunction(() => document.querySelector("#src").value.includes("[S2] 8=FIX"));
    assert.deepEqual((await read()).slice(1), ["a.log", "b.log"]);
    assert.equal((await note())[0], "good");
    await input.uploadFile(files[0]);
    await p.waitForFunction(() => document.querySelector("#src").value.startsWith("8=FIX"));
    const [cls, text] = await note();
    assert.equal(cls, "good");
    assert.match(text, /a\.log/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function storageLimits(p, read) {
  const parser = url("fix-message-parser");
  await p.goto(parser + "?demo=two-logs");
  const original = await read();
  await p.evaluate(() => document.querySelector("#clear").click());
  await p.reload();
  assert.equal((await read()).length, 1);
  await p.goto(parser + "?demo=two-logs");
  await p.goto(parser + "?demo=invalid");
  await p.reload();
  assert.equal((await read()).length, 1);
  await p.goto(parser + "?demo=two-logs");
  await p.evaluate(() => {
    const src = document.querySelector("#src");
    src.value += "\n[S2] last edit";
    src.dispatchEvent(new Event("input"));
  });
  await p.reload();
  assert.equal((await read())[0], original[0] + "\n[S2] last edit");
  await p.evaluate(() => {
    const src = document.querySelector("#src");
    src.value += "\n[S2] " + "x".repeat(6 * 1024 * 1024);
    src.dispatchEvent(new Event("input"));
  });
  await p.waitForSelector("#logStorageWarning:not([hidden])");
  assert.ok((await read())[0].length > 6000000);
  await p.reload();
  assert.equal((await read()).length, 1);
  await p.evaluateOnNewDocument(() => {
    Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("blocked", "SecurityError"); } });
  });
  await p.goto(parser + "?demo=two-logs");
  await p.waitForSelector("#logStorageWarning:not([hidden])");
  assert.deepEqual(await read(), original);
}

async function editor(browser) {
  const p = await page(browser, 1440, 900);
  await p.goto(url("one-editor") + "?demo=fix-hover");
  await p.waitForFunction(() => Views.tabsOf(0).some(id => Docs.get(id)?.name === "orders.fix"));
  await p.evaluate(async () => {
    await DataOps.load();
    await OutputLink.run(Docs.get(Views.tabsOf(0).find(id => Docs.get(id)?.name === "orders.fix")), "fix-detail");
  });
  await p.waitForSelector(".pv-fix th[data-col]");
  assert.equal(await p.$$eval(".pv-fix th[data-col]", els => els.length), 15);
  assert.equal(await p.$$eval(".pv-fix [data-col=source], .pv-fix .log-copy", els => els.length), 0);
}

(async () => {
  const browser = await pp.launch({ channel: "chrome", headless: true, args: ["--allow-file-access-from-files"] });
  try {
    for (const size of [[1440, 900], [1024, 768], [800, 700], [390, 844], [844, 390]]) await check(browser, ...size);
    await editor(browser);
    assert.deepEqual(errors, []);
    assert.deepEqual(network.filter(host => !host.endsWith(".goatcounter.com")), []);
    console.log("OK, blocked GoatCounter requests", network.length);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

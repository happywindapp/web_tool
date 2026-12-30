// Run with puppeteer-core on NODE_PATH and Chrome installed.
const pp = require("puppeteer-core");
const assert = require("node:assert/strict");
const url = require("node:url").pathToFileURL("tools/fix-message-parser.html").href;
const password = "Fake-Example-123";

async function check(browser, width, height) {
  const context = await browser.createBrowserContext(), p = await context.newPage();
  const errors = [], network = [], mobile = width === 390 || height === 390;
  p.setDefaultTimeout(10000);
  p.on("pageerror", e => errors.push(e.message));
  p.on("console", e => { if (e.type() === "error") errors.push(e.text()); });
  await p.setRequestInterception(true);
  p.on("request", r => {
    if (!/^https?:/.test(r.url())) return r.continue();
    network.push(new URL(r.url()).hostname);
    return r.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  await p.setViewport({ width, height, isMobile: mobile, hasTouch: mobile });
  await p.evaluateOnNewDocument(() => {
    localStorage.setItem("web-tool.data-masking", "on");
    window.copies = [];
    Object.defineProperty(navigator.clipboard, "writeText", { value: async text => copies.push(text) });
  });
  await p.emulateCPUThrottling(4);
  await p.goto(url);
  await p.waitForSelector("#grid tr[data-i]");
  console.log(width, "4x ms", await p.evaluate(() => Math.round(performance.getEntriesByType("navigation")[0].domInteractive)));
  await p.emulateCPUThrottling(1);
  const click = async id => {
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await p.evaluate(id => document.getElementById(id).click(), id);
  };
  const key = k => p.keyboard.press(k);
  const count = () => p.evaluate(() => copies.length);
  const closed = () => p.waitForFunction(() => !document.querySelector("dialog[open]"));
  const choose = v => p.click('#safeDlg button[value="' + v + '"]');
  const waitCopy = n => p.waitForFunction(n => copies.length === n, {}, n);
  const ask = () => p.waitForSelector("#pwDlg[open]");
  const type = async (a, b) => {
    await ask();
    await p.type("#pwInput", a);
    if (b) await p.type("#pwInput2", b);
    await key("Enter");
  };
  await click("share"); await waitCopy(1);
  assert.ok(await p.evaluate(() => copies[0].includes("#pako:")));
  await p.evaluate(() => { $("src").value += "\n"; $("src").dispatchEvent(new Event("input")); });
  for (const lang of ["vi", "en"]) for (const theme of ["light", "dark"]) {
    await p.evaluate((lang, theme) => {
      I18n.set(lang); $("theme").value = theme; $("theme").dispatchEvent(new Event("change"));
    }, lang, theme);
    if (!await p.$eval("#share", e => !!e.offsetWidth)) await p.click(".more-toggle");
    await p.click("#share");
    await p.waitForSelector("#safeDlg[open]");
    const info = await p.evaluate(() => {
      const d = $("safeDlg");
      return [document.activeElement.value, d.scrollWidth <= d.clientWidth, innerWidth, document.documentElement.dataset.theme,
        d.querySelector(".main").innerText, $("safeCounts").innerText, d.getBoundingClientRect().bottom <= innerHeight + 1];
    });
    assert.deepEqual(info, ["mask", true, width, theme, lang === "vi" ? "Che rồi chép link" : "Mask and copy link", info[5], true]);
    assert.match(info[5], /2 .*20 /);
    if (process.env.FIX_SHOTS && lang === "en" && theme === "dark") {
      await p.screenshot({ path: process.env.FIX_SHOTS + "/fix-safe-" + width + ".png", captureBeyondViewport: false });
    }
    await key("Tab"); await key("Enter"); await ask();
    await key("Escape"); await closed();
    assert.equal(await count(), 1);
  }
  if (width === 390) {
    await click("share"); await choose("cancel");
    await click("share"); await key("Escape");
    await click("share"); await choose("encrypt"); await type("short", "short");
    assert.match(await p.$eval("#pwMsg", e => e.textContent), /at least 8/);
    await type("longer", "different");
    assert.match(await p.$eval("#pwMsg", e => e.textContent), /do not match/);
    await p.click('#pwDlg button[value="cancel"]'); await closed();
    assert.equal(await count(), 1);
    const state = () => p.evaluate(() => JSON.stringify([$("src").value, $("q").value, ColView.get(), Notes.all(), Notes.byIndex()]));
    await p.evaluate(() => {
      const id = "001C000101";
      $("q").value = "1=" + id;
      ColView.set({ filters: [{ col: "1", op: "has", v: id, v2: id }] });
      Notes.set(3, "Verify " + id);
    });
    const before = await state();
    await click("share");
    assert.match(await p.$eval("#safeNotes", e => e.innerText), /Notes included in this link \(1\)/);
    await key("Enter"); await waitCopy(2);
    assert.equal(await state(), before);
    const masked = await p.evaluate(async () => ShareCodec.decode(new URL(copies[1]).hash.slice(1)));
    assert.doesNotMatch(JSON.stringify(masked), /001C000101|Secret#2026|firm001\.trader/);
    await click("share"); await choose("plain"); await waitCopy(3);
    assert.equal(await p.evaluate(async () => (await ShareCodec.decode(new URL(copies[2]).hash.slice(1))).text === $("src").value), true);
    await click("share"); await choose("encrypt"); await type(password, password); await waitCopy(4);
    const enc = await p.evaluate(() => new URL(copies[3]).hash);
    assert.match(enc, /^#enc:/);
    await p.evaluate(hash => { location.hash = hash; }, enc);
    await type("Wrong-Password");
    await p.waitForFunction(() => $("pwDlg").open && $("pwTitle").textContent === "Wrong password or damaged data.");
    await key("Escape"); await closed();
    assert.equal(await state(), before);
    await click("saveBtn"); await choose("cancel");
    assert.equal(await count(), 4);
    for (const action of ["mask", "plain"]) {
      p.once("dialog", d => d.accept(action));
      await click("saveBtn"); await choose(action);
      await p.waitForFunction(action => Store.get("analyses", [])[0]?.name === action, {}, action);
      assert.equal(await p.evaluate(() => Store.get("analyses")[0].payload.text.includes("Secret#2026")), action === "plain");
      assert.equal(await state(), before);
    }
    const old = await p.evaluate(() => copies[1]);
    await p.goto(old.replace("#", "?legacy=1#"));
    await p.waitForFunction(() => Notes.get(3).startsWith("Verify "));
    await click("share"); await waitCopy(1);
    await p.goto(url + "?legacy=2#pako:eJyrVipJrShRslIyNrV1qTG09c9JcUvMTq1R0lHKyy9JLVayqlYyULJS8klNT0yuVKqtBQB9hg93");
    await p.waitForFunction(() => Notes.get(0) === "Legacy" && $("src").value === "35=D|1=OldFake|");
    await p.goto(url + "?mode=orders" + enc); await type("Wrong-Password");
    await p.waitForFunction(() => $("pwDlg").open && $("pwTitle").textContent === "Wrong password or damaged data.");
    await type(password);
    await p.waitForFunction(() => FixModes.current() === "orders" && $("src").value.includes("Secret#2026"));
    await p.goto(url + "?cancel=1" + enc); await ask(); await key("Escape");
    await p.waitForFunction(() => DEMOS.isSample($("src").value));
    assert.equal(await count(), 0);
    await p.evaluate(() => { Object.defineProperty(window, "crypto", { value: undefined }); $("src").value += "\n"; });
    await click("share");
    assert.ok(await p.evaluate(() => $("safeCrypto").textContent.includes("Web Crypto") && !$("safeDlg").querySelector('[value="encrypt"]').offsetWidth));
    await key("Escape");
    await p.evaluate(hash => { location.hash = hash; }, enc);
    await p.waitForFunction(() => $("note").textContent.includes("Web Crypto"));
    assert.equal(await count(), 0);
  }
  assert.deepEqual(errors, []);
  assert.ok(network.every(h => h === "quan111.goatcounter.com"));
  console.log(width, "pass, GoatCounter intercepted", network.length);
  await context.close();
}

(async () => {
  const browser = await pp.launch({ headless: true, executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  try {
    console.log(await browser.version());
    for (const size of [[390, 844], [1440, 900], [1024, 768], [800, 700], [844, 390]]) await check(browser, ...size);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });


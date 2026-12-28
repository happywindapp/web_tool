// Run from the repository root with puppeteer-core on NODE_PATH.
const assert = require("node:assert/strict");
const pp = require("puppeteer-core");
const url = require("node:url").pathToFileURL("tools/vn-securities-calculator.html").href;

async function check(browser, lang, mobile) {
  const context = await browser.createBrowserContext(), p = await context.newPage();
  const errors = [], network = [];
  p.on("pageerror", e => errors.push(e.message));
  p.on("console", e => { if (e.type() === "error") errors.push(e.text()); });
  await p.setRequestInterception(true);
  p.on("request", req => {
    if (!/^https?:/.test(req.url())) return req.continue();
    network.push(new URL(req.url()).hostname);
    return req.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  await p.setViewport({ width: mobile ? 390 : 1366, height: mobile ? 844 : 768, isMobile: mobile, hasTouch: mobile });
  await p.emulateCPUThrottling(4);
  await p.goto(url + "?calc=bond-price-from-yield");
  await p.waitForSelector("#f_yieldRate", { timeout: 8000 });
  const ms = await p.evaluate(() => Math.round(performance.getEntriesByType("navigation")[0].domInteractive));
  await p.emulateCPUThrottling(1);
  await p.evaluate(l => I18n.set(l), lang);
  const click = sel => p.evaluate(s => document.querySelector(s).click(), sel);
  const fit = async () => assert.ok(await p.evaluate(() => {
    const dlg = document.querySelector("dialog[open]");
    return document.documentElement.scrollWidth <= innerWidth && (!dlg || dlg.scrollWidth <= dlg.clientWidth + 1);
  }), "horizontal overflow");
  const close = () => p.evaluate(() => document.querySelector("#toolDlg").close());
  const type = (sel, value) => p.evaluate((s, v) => {
    const input = document.querySelector(s);
    input.value = v;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, sel, value);
  await fit();
  await click("#pinCmp");
  await type("#f_yieldRate", "6");
  await p.waitForSelector(".cmp-diff", { timeout: 4000 });
  const diff = await p.$eval(".cmp-diff", e => e.textContent);
  assert.ok(!diff.includes("yieldRate") && diff.includes("6%"), diff);
  await click("#calBtn");
  assert.ok(await p.evaluate(() => Number(document.querySelector("#toolDlg select").value) === SecUtil.expiryYear()));
  await fit();
  await close();
  await click("#batchBtn");
  await type(".batch-ta", "Price;Qty;Symbol;Side;Market;Date;Desk\n35,000 VND;2;KLB;BUY;HOSE;6/15/2026;A");
  await p.waitForFunction(() => document.querySelector(".batch-out").textContent.includes("Desk"));
  const result = await p.$eval(".batch-out", el => el.textContent);
  for (const label of ["KLB", "17/06/2026", lang === "en" ? "Trade value" : "GTGD"]) assert.ok(result.includes(label), result);
  await fit();
  const ready = () => p.waitForSelector("#toolDlg .dlg-acts button:first-child:enabled", { timeout: 4000 });
  for (const theme of ["light", "dark"]) {
    await p.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
    await p.select("#toolDlg select", "equity");
    await type(".batch-ta", "AAA;SELL;HOSE;1000;38000;;;57001;38000;37905000\nBBB;SELL;HOSE;1000;38000;;;38000\nCCC;BUY;HOSE;1;38123.45");
    await ready();
    await fit();
    const grid = await p.$eval(".batch-out .tbl-wrap", wrap => {
      const rows = [...wrap.querySelectorAll("tbody tr:not(.tot-row)")];
      const left = () => [...rows[0].cells].slice(0, 2).map(c => c.getBoundingClientRect().left);
      const before = left();
      wrap.scrollLeft = wrap.scrollWidth;
      return { before, after: left(), states: rows.map(r => r.cells[1].className), text: wrap.textContent };
    });
    assert.deepEqual(grid.before, grid.after);
    assert.deepEqual(grid.states, ["match", "different", "missing"]);
    assert.ok(grid.text.includes(lang === "vi" ? "38.123,45" : "38,123.45"), grid.text);
    await click(".batch-controls input[type=checkbox]");
    await ready();
    assert.equal(await p.$$eval(".batch-out tbody tr", es => es.length), 1);
    await type(".batch-controls input[type=number]", "0");
    await ready();
    assert.equal(await p.$$eval(".batch-out tbody tr", es => es.length), 2);
    await click(".batch-controls input[type=checkbox]");
    await type(".batch-controls input[type=number]", "1");
    await p.select("#toolDlg select", "bond");
    await type(".batch-ta", "tprl;SELL;10;100000000;9,5;2;15/09/2028;19/06/2026;100500000;3;2506944");
    await ready();
    await fit();
    const exports = await p.evaluate(async () => {
      const values = [], { download, copy } = Dom;
      Dom.download = Dom.copy = value => { values.push(value); return true; };
      try {
        const buttons = document.querySelectorAll("#toolDlg .dlg-acts button");
        buttons[0].click(); buttons[1].click();
      } finally { Object.assign(Dom, { download, copy }); }
      return values;
    });
    assert.equal(exports.length, 2);
    for (const value of exports) {
      assert.ok(value.includes("8314") && value.includes("2506944"));
      assert.equal((value.match(/basis [024] /g) || []).length, 3);
      assert.ok(value.includes(lang === "vi" ? "Có thể do" : "Possibly due to"));
    }
    assert.ok(await p.evaluate(() => !JSON.stringify([SecApp.snapshot(), localStorage, sessionStorage, location.href]).includes("2506944")));
  }
  await type(".batch-ta", "AAA;BUY;HOSE;1;1,250tr");
  await p.waitForSelector(".batch-out .errs");
  assert.equal(await p.$(".batch-out table"), null);
  await close();
  await click("#savedBtn");
  await click("#toolDlg .dlg-prof-row button");
  assert.equal(await p.$$eval(".saved-row", es => es.length), 1);
  await type(".dlg-prof-row input", "Blocked");
  await p.evaluate(() => { Storage.prototype.setItem = () => { throw new Error("full"); }; });
  await click("#toolDlg .dlg-prof-row button");
  await p.waitForSelector("#toolDlg .errs:not([hidden])", { visible: true });
  assert.equal(await p.$$eval(".saved-row", es => es.length), 1);
  await fit();
  assert.deepEqual(errors, []);
  assert.deepEqual(network.filter(h => !h.endsWith(".goatcounter.com")), []);
  console.log(lang, mobile ? "phone" : "desktop", "OK, CPU 4x ms", ms);
  await context.close();
}

(async () => {
  const browser = await pp.launch({ channel: "chrome", headless: true });
  try {
    for (const mobile of [false, true]) for (const lang of ["vi", "en"]) await check(browser, lang, mobile);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

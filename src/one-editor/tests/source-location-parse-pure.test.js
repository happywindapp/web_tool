// Run: node --test src/one-editor/tests/source-location-parse-pure.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { SourceLoc: S } = require(path.join(__dirname, "../js/core/source-location-parse-pure.js"));
const { SymbolExtract } = new Function(require("node:fs").readFileSync(path.join(__dirname, "../js/core/symbol-extract-by-language-pure.js"), "utf8") + "\nreturn { SymbolExtract };")();

const one = (line, prev) => { const r = S.spots(line, prev); assert.equal(r.length, 1, line + " → " + JSON.stringify(r)); return [r[0].path, r[0].line, r[0].col, r[0].fn]; };
const none = line => assert.deepEqual(S.spots(line), [], line);

test(".NET", () => {
  assert.deepEqual(one("   at Shop.OrderService.Place(Order o) in C:\\src\\Shop\\OrderService.cs:line 42"), ["C:/src/Shop/OrderService.cs", 42, 0, "Place"]);
  assert.deepEqual(one("   at Shop.OrderService.<PlaceAsync>d__5.MoveNext() in /src/My Shop/OrderService.cs:line 7"), ["/src/My Shop/OrderService.cs", 7, 0, "PlaceAsync"]);
  assert.deepEqual(one("at Shop.A.<>c__DisplayClass5_0.<Run>b__0() in D:\\a\\1\\s\\A.cs:line 3")[3], "Run");
  assert.deepEqual(one("at Shop.A..ctor(String s) in D:\\s\\A.cs:line 3")[3], "");
  none("   at Shop.OrderService.Place(Order o)"); none("parse error in header:line 42");
});

test("Java", () => {
  assert.deepEqual(one("\tat com.acme.OrderService.place(OrderService.java:42)"), ["com/acme/OrderService.java", 42, 0, "place"]);
  assert.deepEqual(one("\tat app//com.acme.Outer$Inner.lambda$run$0(Outer.java:5)"), ["com/acme/Outer.java", 5, 0, "run"]);
  assert.deepEqual(one("\tat com.acme.A.<init>(A.java:9)")[3], "");
  none("\tat java.lang.reflect.Method.invoke(Native Method)"); none("\tat com.acme.A.run(Unknown Source)");
});

test("Go", () => {
  assert.deepEqual(one("\t/app/internal/order/service.go:42 +0x1d", "main.(*Service).Place(0xc000, {0x1, 0x2})"), ["/app/internal/order/service.go", 42, 0, "Place"]);
  assert.deepEqual(one("\t/app/main.go:9 +0x1d", "created by github.com/acme/shop/order.Run.func1 in goroutine 7")[3], "Run");
  assert.deepEqual(one('{"level":"error","caller":"order/service.go:42","msg":"x"}'), ["order/service.go", 42, 0, ""]);
  none("service.go: 42 rows"); none("goroutine 42 [running]:");
});

test("Node / TypeScript", () => {
  assert.deepEqual(one("    at place (/app/src/order.ts:42:17)"), ["/app/src/order.ts", 42, 17, "place"]);
  assert.deepEqual(one("    at async OrderService.place (file:///C:/My%20App/src/order.ts:42:17)"), ["C:/My App/src/order.ts", 42, 17, "place"]);
  assert.deepEqual(one("    at Object.<anonymous> (C:\\My Code\\a.js:4:2)"), ["C:/My Code/a.js", 4, 2, ""]);
  assert.deepEqual(one("    at file:///app/src/a.mjs:4:2"), ["/app/src/a.mjs", 4, 2, ""]);
  assert.deepEqual(one("    at new Order (webpack-internal:///./src/order.ts:4:2)"), ["src/order.ts", 4, 2, "Order"]);
  none("    at node:internal/main/run_main_module:23:47"); none("GET http://localhost:5173/src/order.ts:42:17"); none("https://demo.example/app.js:10");
});

test("Python", () => {
  assert.deepEqual(one('  File "/app/order.py", line 42, in place'), ["/app/order.py", 42, 0, "place"]);
  assert.deepEqual(one('  File "C:\\my app\\order.py", line 42, in <module>'), ["C:/my app/order.py", 42, 0, ""]);
  none('  File "<stdin>", line 1, in <module>'); none('File "/app/order.py" not found, line 42');
});

test("any path with a code extension; times, servers and versions are not places", () => {
  assert.deepEqual(one("error: src/đơn hàng/x.rs:7:3 bad"), ["hàng/x.rs", 7, 3, ""]);
  assert.deepEqual(one("see ./lib/a-b/c.d.ts:12."), ["lib/a-b/c.d.ts", 12, 0, ""]);
  assert.deepEqual(S.spots("a.go:1 b.go:2,c.go:3").map(x => x.path + x.line), ["a.go1", "b.go2", "c.go3"]);
  for (const s of ["2026-11-20 10:15:42 INFO", "host:8080 up", "10.0.0.5:1433 refused", "api.demo.sh:443 refused", "https://a.demo.cs:8080/x", "report.pdf:42", "a.js:12:30:45", "x.ts:12ms", "v1.cs:0", ".go:42", "time=10:15:42.js"]) none(s);
});

test("cursor lookup in a very long line; linear on hostile input", () => {
  const line = "x ".repeat(150000) + "at f (/app/a.ts:4:2)" + " y".repeat(150000), at = line.indexOf("a.ts");
  const hit = S.find(line, at);
  assert.equal(line.slice(hit.from, hit.to), "/app/a.ts:4:2");
  assert.equal(S.find(line, at + 30), null);
  const t = performance.now();
  for (const s of ["a/".repeat(10000), "a.js:1 ".repeat(3000), 'File "'.repeat(3000), ":line 1 in ".repeat(1800), "at ".repeat(6000) + "(", "((((".repeat(5000) + "a.go:1", "a".repeat(20000) + ".js:1"]) S.spots(s, s);
  assert.ok(performance.now() - t < 500, performance.now() - t + " ms");
});

test("best match by the longest common end of the path", () => {
  const f = ["proj/src/order/service.go", "proj/src/user/service.go", "proj/old/order/service.go"].map(path => ({ path }));
  assert.deepEqual(S.best("/build/src/order/service.go", f).files.map(x => x.path), [f[0].path]);
  assert.deepEqual(S.best("order/service.go", f).files.length, 2);
  assert.deepEqual([S.best("x/service.go", f).score, S.best("x/service.go", f).files.length], [1, 3]);
  assert.equal(S.best("C:/src/ORDER/Service.go", f).score, 3);
});

test("does the function hold the line", () => {
  const ts = "export function place(o) {\n  const inner = () => 1;\n  function deep() {}\n  return o;\n}\n\nexport function cancel(o) {\n  return o;\n}\n", s = SymbolExtract.extract(ts, "TypeScript");
  assert.deepEqual([S.holds(ts, "place", 4, s), S.holds(ts, "place", 8, s), S.holds(ts, "cancel", 8, s), S.holds(ts, "cancel", 4, s), S.holds(ts, "gone", 4, s), S.holds(ts, "", 4, s)], [true, false, true, false, false, true]);
  const cs = "class A {\n  public int Total { get; set; }\n  public void Place() {\n    Go();\n  }\n}\n", c = SymbolExtract.extract(cs, "C#");
  assert.deepEqual([S.holds(cs, "get_Total", 2, c), S.holds(cs, "Place", 4, c), S.holds(cs, "Place", 2, c)], [true, true, false]);
});

test("review: a colon after the number (compilers, Go log.Lshortfile, grep -n)", () => {
  assert.deepEqual(one("./main.go:7:2: undefined: x").slice(0, 3), ["main.go", 7, 2]);
  assert.deepEqual(one("2026/11/20 10:15:42 main.go:42: order failed").slice(0, 3), ["main.go", 42, 0]);
  assert.deepEqual(one("src/a.go:12:func main() {").slice(0, 3), ["src/a.go", 12, 0]);
  none("a.js:12:30:45");
});

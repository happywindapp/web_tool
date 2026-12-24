// Run: node --test src/one-editor/tests/symbol-extract-by-language-pure.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const S = new Function(fs.readFileSync(path.join(root, "js/core/symbol-extract-by-language-pure.js"), "utf8") + "\nreturn SymbolExtract;")();
const list = (lang, text) => S.extract(text, lang).map(([n, k]) => k + " " + n);

test("JavaScript / TypeScript: functions, classes, methods, types, top-level consts; calls and control flow are not symbols", () => {
  assert.deepEqual(list("TypeScript", `export default async function load(a: string) {}
export const SeqDiff = (() => {
  const LIMIT = 5;
  const go = async (x) => x + 1;
  function* walk(n) { yield n; }
  if (go(1)) { load("x"); }
  items.forEach(x => { go(x); });
  return { walk };
})();
export abstract class Desk<T> extends Base {
  #secret(a) { return a; }
  static async open(name: string, n = 2): Promise<void> {
    while (n--) {
    }
  }
  get size() { return 1; }
  describe("x", function () {
  });
}
interface Order { id: number }
type Side = "B" | "S";
export enum Status { New }
const x = { run: function () {}, }
const el = <div>hi</div>;
`), ["function load", "const SeqDiff", "function go", "function walk", "class Desk", "method #secret", "method open", "method size", "interface Order", "type Side", "enum Status", "const x", "const el"]);
});

test("comments, docstrings and code fences are skipped; glob strings do not open a comment", () => {
  assert.deepEqual(list("JavaScript", "/*\nfunction dead() {}\n*/ function live() {}\nconst glob = 'src/*';\nfunction next() {} /* tail\nfunction dead2() {}\n*/\n/** one line */\nfunction last() {}\n"), ["function live", "const glob", "function next", "function last"]);
  assert.deepEqual(list("Python", 'class Book:\n    """doc\n    def dead(self): pass\n    """\n    def add(self, x):\n        """one line"""\n        pass\nasync def main():\n    pass\nMAX_ROWS = 5\nx == 3\n'), ["class Book", "method add", "function main", "const MAX_ROWS"]);
  assert.deepEqual(list("Markdown", "# Title #\n```sh\n# not a heading\n```\n## Tiếng Việt có dấu\n#tag\n"), ["H1 Title", "H2 Tiếng Việt có dấu"]);
});

test("Go: functions, receiver methods, grouped type / const / var blocks", () => {
  assert.deepEqual(list("Go", `package demo
func New(a int) *Book { return nil }
func (b *Book) Add(o Order) error {
	return nil
}
func Map[T any](x T) T { return x }
type Book struct {
	Orders []Order
}
type (
	Side int
	Store interface {
	}
)
const (
	Buy Side = iota
	Sell
)
var ErrFull = errors.New("full")
`), ["func New", "method Add", "func Map", "struct Book", "type Side", "interface Store", "const Buy", "const Sell", "var ErrFull"]);
});

test("Java and C#: types, methods, constructors, properties, constants; statements are not symbols", () => {
  assert.deepEqual(list("Java", `package demo;
@Service
public final class OrderService implements Api<Order> {
    private static final int MAX = 5;
    private int count = 0;
    public OrderService(Repo repo) { this.repo = repo; }
    @Override
    public Map<String, List<Order>> group(List<Order> in) throws IOException {
        return build(in);
    }
    protected <T> T pick(T a) { foo(a); }
    void local(int a) {
        for (int i = 0; i < 3; i++) { }
        String s = make(a);
        throw new IllegalStateException("x");
    }
}
public record Fill(long id) {}
public @interface Audited {}
`), ["class OrderService", "const MAX", "method OrderService", "method group", "method pick", "method local", "record Fill", "interface Audited"]);
  assert.deepEqual(list("C#", `namespace Demo;
public partial class Desk : IDesk
{
    public const string Name = "x";
    public int Size { get; set; }
    public bool Ready => _n > 0;
    public async Task<int?> LoadAsync(string id)
    {
        var x = await Get(id);
        using (var c = Open()) { }
        return await Run(x);
    }
}
public interface IDesk { }
public record struct Px(decimal V);
enum Side { Buy }
`), ["class Desk", "const Name", "property Size", "property Ready", "method LoadAsync", "interface IDesk", "record Px", "enum Side"]);
});

test("SQL: last part of the name, brackets and quotes removed, any case, position of the name", () => {
  assert.deepEqual(list("SQL", `create table dbo.[Order Details] (id int);
CREATE OR ALTER PROCEDURE [dbo].[usp_Load] AS
CREATE OR REPLACE FUNCTION public.calc(a int)
CREATE TABLE IF NOT EXISTS "app"."fills" (
ALTER PROC dbo.usp_Old AS
ALTER TABLE dbo.t ADD x int;
CREATE TEMP TABLE #tmp (a int)
create view báo_cáo as select 1
-- CREATE TABLE nope (a int)
SELECT * FROM t`), ["table Order Details", "procedure usp_Load", "function calc", "table fills", "procedure usp_Old", "table #tmp", "view báo_cáo"]);
  assert.deepEqual(S.extract("x\n  create table app.app (a int)", "SQL"), [["app", "table", 2, 19]]);
});

test("CSS: classes of selectors only, once per file, with line and column", () => {
  assert.deepEqual(S.extract(`/* .dead {} */
.log-row, .log-row:hover > .cell { background: url(a.png); margin: .5em }
@media (min-width: 1.5em) { .wide{} .log-row{} }
.a::before { content: ".no{"; }

.last
{ }`, "CSS"), [["log-row", "class", 2, 1], ["cell", "class", 2, 28], ["wide", "class", 3, 29], ["a", "class", 4, 1], ["last", "class", 6, 1]]);
});

test("line and column point at the name; CRLF files; max is a hard stop; unknown languages give nothing", () => {
  const text = "// a\r\n\r\nexport function run() {}\r\n", [s] = S.extract(text, "JavaScript");
  assert.deepEqual(s, ["run", "function", 3, 16]);
  assert.equal(S.extract("function a() {}\n".repeat(50), "JavaScript", 7).length, 7);
  assert.equal(S.extract(".a{} .b{} .c{}", "CSS", 2).length, 2);
  assert.deepEqual(S.extract("fn main() {}", "Rust"), []);
  assert.equal(S.supports("constructor"), false);
});

test("runs from its source text, as in the worker", () => {
  const F = new Function("return (" + new Function(fs.readFileSync(path.join(root, "js/core/symbol-extract-by-language-pure.js"), "utf8") + "\nreturn symbolExtractFactory;")() + ")()")();
  assert.equal(F.extract("def a(): pass", "Python").length, 1);
});

test("own sources: every top-level module is found in its file", () => {
  const files = fs.readdirSync(path.join(root, "js"), { recursive: true }).filter(f => f.endsWith(".js")).map(f => path.join(root, "js", f));
  let n = 0;
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8"), names = new Set(S.extract(text, "JavaScript").map(s => s[0]));
    for (const m of text.matchAll(/^const (\w+) = \(/gm)) { n++; assert.ok(names.has(m[1]), f + ": " + m[1]); }
  }
  assert.ok(n > 200, String(n));
});

test("hostile input stays linear (ReDoS)", () => {
  const evil = ["public ".repeat(60) + "x", "a".repeat(5000), "export default ".repeat(30), "(".repeat(3000), "const a = (" + "(".repeat(380), "CREATE " + "TEMP ".repeat(75), "[a].".repeat(99), "." + "a.".repeat(3000), " ".repeat(5000) + "{", "/*".repeat(200), "async ".repeat(66) + "(", "func (" + "a ".repeat(190), "<".repeat(390), "type A" + "<".repeat(390)];
  for (const lang of Object.keys(S.FAMILY)) for (const line of evil) {
    const text = (line + "\n").repeat(200), t = performance.now();
    S.extract(text, lang);
    const ms = performance.now() - t;
    assert.ok(ms < 400, lang + " " + line.slice(0, 20) + " " + ms);
  }
  const t = performance.now();
  S.extract("a, ".repeat(400000), "CSS"); S.extract("/*".repeat(400000), "CSS"); S.extract("'\n".repeat(200000), "CSS"); S.extract(".a{}".repeat(200000), "CSS");
  assert.ok(performance.now() - t < 1500);
});

test("review: a regex with /* inside does not hide the rest of the file", () => {
  assert.deepEqual(list("JavaScript", "function a() {\n  if (/^[/*]/.test(x)) y();\n}\nfunction b() {}\n"), ["function a", "function b"]);
  const self = S.extract(fs.readFileSync(path.join(root, "js/core/symbol-extract-by-language-pure.js"), "utf8"), "JavaScript").map(s => s[0]);
  for (const n of ["js", "go", "jvm", "py", "sql", "md", "css", "visible", "extract"]) assert.ok(self.includes(n), n);
});

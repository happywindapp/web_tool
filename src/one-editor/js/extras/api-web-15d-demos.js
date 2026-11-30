// Phase 15d demo content (labels in core/demo-samples-text-utils-15a.js). All data fake: hosts *.example, tokens / keys are dummies.
Object.assign(PowerDemos, (() => {
  const t = (n, text, l = "") => ({ n, l, t: text });
  const b64 = s => btoa(unescape(encodeURIComponent(s)));
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const H = (name, value) => ({ name, value });
  function har() {
    const at = ms => new Date(Date.UTC(2026, 10, 20, 9, 15, 0, ms)).toISOString();
    const e = (ms, time, method, url, status, mime, opt = {}) => ({ startedDateTime: at(ms), time, _resourceType: opt.rt,
      request: { method, url, httpVersion: "HTTP/2", headers: [H(":authority", new URL(url).host), H("Accept", "*/*"), ...(opt.req || [])], queryString: [...new URL(url).searchParams].map(([k, v]) => H(k, v)), cookies: opt.cookies || [], ...(opt.post ? { postData: opt.post } : {}) },
      response: { status, statusText: { 200: "OK", 201: "Created", 404: "Not Found", 500: "Internal Server Error" }[status] || "", headers: [H("Content-Type", mime), ...(opt.res || [])], cookies: opt.setCookies || [], content: { size: opt.size ?? (opt.text || "").length, mimeType: mime, ...(opt.text != null ? { text: opt.text } : {}), ...(opt.enc ? { encoding: opt.enc } : {}) } },
      timings: { blocked: 2, dns: ms ? 0 : 12, connect: ms ? 0 : 30, send: 1, wait: Math.round(time * 0.7), receive: Math.round(time * 0.2) } });
    const auth = H("Authorization", "Bearer demo-access-token-7f3a9c"), cookie = H("Cookie", "sid=demo-session-42; theme=dark");
    const orders = JSON.stringify({ items: [{ id: "ORD-1001", symbol: "ACME", side: "BUY", qty: 100, status: "open" }, { id: "ORD-1002", symbol: "BOLT", side: "SELL", qty: 50, status: "open" }], next: null });
    return JSON.stringify({ log: { version: "1.2", creator: { name: "Demo Browser DevTools", version: "1.0" }, pages: [{ id: "page_1", title: "Orders", startedDateTime: at(0) }], entries: [
      e(0, 180, "GET", "https://app.demo-broker.example/orders", 200, "text/html; charset=utf-8", { rt: "document", text: "<!doctype html><title>Orders</title><h1>Orders</h1><" + "script src=\"/static/app.js\"></" + "script>" }),
      e(190, 60, "GET", "https://app.demo-broker.example/static/app.js", 200, "application/javascript", { rt: "script", text: "console.log(\"orders app\");\n", size: 24 }),
      e(200, 35, "GET", "https://app.demo-broker.example/static/logo.png", 200, "image/png", { rt: "image", text: PNG, enc: "base64", size: 68 }),
      e(210, 40, "GET", "https://app.demo-broker.example/static/inter.woff2", 200, "font/woff2", { rt: "font", size: 48120 }),
      e(260, 120, "POST", "https://api.demo-broker.example/v1/auth/token", 200, "application/json", { rt: "fetch", req: [H("Content-Type", "application/x-www-form-urlencoded")],
        post: { mimeType: "application/x-www-form-urlencoded", text: "grant_type=password&username=alex&password=demo-password-1" },
        text: JSON.stringify({ access_token: "demo-access-token-7f3a9c", token_type: "Bearer", expires_in: 3600 }), setCookies: [{ name: "sid", value: "demo-session-42", httpOnly: true }], res: [H("Set-Cookie", "sid=demo-session-42; HttpOnly; Secure")] }),
      e(400, 210, "GET", "https://api.demo-broker.example/v1/orders?status=open&api_key=demo-key-1234", 200, "application/json; charset=utf-8", { rt: "fetch", req: [auth, cookie], cookies: [{ name: "sid", value: "demo-session-42" }], text: b64(orders), enc: "base64", size: orders.length }),
      e(640, 150, "POST", "https://api.demo-broker.example/v1/orders", 201, "application/json", { rt: "fetch", req: [auth, H("Content-Type", "application/json"), H("X-Request-Id", "req-0001")],
        post: { mimeType: "application/json", text: JSON.stringify({ symbol: "CRUX", side: "BUY", qty: 300, price: 4.1 }) }, text: JSON.stringify({ id: "ORD-1003", status: "open" }) }),
      e(820, 45, "GET", "https://api.demo-broker.example/v1/orders/ORD-9999", 404, "application/json", { rt: "fetch", req: [auth], text: JSON.stringify({ error: "order not found", id: "ORD-9999" }) }),
      e(900, 1200, "GET", "https://api.demo-broker.example/v1/quotes/stream?symbols=ACME,BOLT", 500, "text/plain", { rt: "fetch", req: [auth, H("x-api-key", "demo-key-1234")], text: "upstream quote feed timeout\n" }),
    ] } }, null, 2) + "\n";
  }

  const SCHEMA = JSON.stringify({ $schema: "https://json-schema.org/draft/2020-12/schema", $id: "https://schemas.demo-broker.example/order.json", title: "Order", type: "object", required: ["id", "account", "side", "lines"], additionalProperties: false,
    properties: { id: { type: "string", pattern: "^ORD-\\d{4}$" }, account: { type: "string", minLength: 6 }, side: { enum: ["BUY", "SELL"] }, placed: { type: "string", format: "date-time" }, email: { type: "string", format: "email" },
      lines: { type: "array", minItems: 1, items: { $ref: "#/$defs/line" } } },
    $defs: { line: { type: "object", required: ["symbol", "qty", "price"], properties: { symbol: { type: "string", maxLength: 6 }, qty: { type: "integer", minimum: 1 }, price: { type: "number", exclusiveMinimum: 0 } } } } }, null, 2) + "\n";
  const ORDER = `{
  "id": "ORD-12",
  "account": "AC-1",
  "side": "HOLD",
  "placed": "2026-11-20 09:15",
  "email": "ops@demo-broker.example",
  "lines": [
    { "symbol": "ACME", "qty": 100, "price": 20.5 },
    { "symbol": "TOOLONGSYM", "qty": 0, "price": 31.2 },
    { "symbol": "CRUX", "qty": 2.5 }
  ],
  "note": "rush"
}
`;

  const V1 = `openapi: 3.0.3
info: { title: Demo Orders API, version: 1.4.0 }
paths:
  /orders:
    get:
      summary: List orders
      parameters:
        - { name: status, in: query, schema: { type: string, enum: [open, filled, cancelled] } }
        - { name: limit, in: query, schema: { type: integer } }
      responses:
        "200": { description: OK, content: { application/json: { schema: { type: array, items: { $ref: "#/components/schemas/Order" } } } } }
    post:
      summary: Place order
      requestBody: { content: { application/json: { schema: { $ref: "#/components/schemas/NewOrder" } } } }
      responses:
        "201": { description: Created, content: { application/json: { schema: { $ref: "#/components/schemas/Order" } } } }
        "422": { description: Rejected }
  /orders/{id}:
    get:
      summary: Get order
      parameters: [ { name: id, in: path, required: true, schema: { type: string } } ]
      responses: { "200": { description: OK, content: { application/json: { schema: { $ref: "#/components/schemas/Order" } } } } }
    delete:
      summary: Cancel order
      parameters: [ { name: id, in: path, required: true, schema: { type: string } } ]
      responses: { "204": { description: Cancelled } }
components:
  schemas:
    NewOrder:
      type: object
      required: [symbol, side, qty]
      properties:
        symbol: { type: string }
        side: { type: string, enum: [BUY, SELL, SHORT] }
        qty: { type: integer }
        price: { type: number }
    Order:
      type: object
      properties:
        id: { type: string }
        symbol: { type: string }
        status: { type: string, enum: [open, filled, cancelled] }
        filledQty: { type: integer }
`;
  const V2 = V1.replace("version: 1.4.0", "version: 2.0.0")
    .replace("        - { name: limit, in: query, schema: { type: integer } }", "        - { name: limit, in: query, schema: { type: string } }\n        - { name: account, in: query, required: true, schema: { type: string } }")
    .replace("      requestBody: { content:", "      requestBody: { required: true, content:")
    .replace("        \"422\": { description: Rejected }\n", "")
    .replace(/    delete:\n(?:      .*\n){3}/, "")
    .replace("      required: [symbol, side, qty]", "      required: [symbol, side, qty, account]")
    .replace("side: { type: string, enum: [BUY, SELL, SHORT] }", "side: { type: string, enum: [BUY, SELL] }\n        account: { type: string }\n        timeInForce: { type: string, enum: [DAY, IOC] }")
    .replace("        filledQty: { type: integer }\n", "        venue: { type: string }\n        createdAt: { type: string, format: date-time }\n")
    .replace("status: { type: string, enum: [open, filled, cancelled] }\n        venue", "status: { type: string, enum: [open, filled, cancelled, expired] }\n        venue")
    .replace("components:", "  /orders/{id}/fills:\n    get:\n      summary: List fills\n      parameters: [ { name: id, in: path, required: true, schema: { type: string } } ]\n      responses: { \"200\": { description: OK } }\ncomponents:");

  function eml() {
    const subj = "Monthly statement – November 2026", csv = "date,symbol,side,qty,price\n2026-11-03,ACME,BUY,100,20.50\n2026-11-12,BOLT,SELL,50,31.20\n";
    const qp = "Hello Alex,=0A=0AYour statement for November is attached. Net cash: =E2=82=AC1,250.00=\n (fake data).=0A=0ADemo Broker Ops";
    return [
      "Return-Path: <statements@demo-broker.example>",
      "From: =?UTF-8?B?" + b64("Demo Broker – Statements") + "?= <statements@demo-broker.example>",
      "To: Alex Carter <alex@customer.example>",
      "Subject: =?UTF-8?B?" + b64(subj) + "?=",
      "Date: Fri, 27 Nov 2026 09:15:00 +0700",
      "Message-ID: <stmt-2026-11@demo-broker.example>",
      "MIME-Version: 1.0",
      "Content-Type: multipart/mixed; boundary=\"mix-01\"",
      "",
      "This is a multi-part message in MIME format.",
      "--mix-01",
      "Content-Type: multipart/related; boundary=\"rel-01\"",
      "",
      "--rel-01",
      "Content-Type: multipart/alternative; boundary=\"alt-01\"",
      "",
      "--alt-01",
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: quoted-printable",
      "",
      qp,
      "--alt-01",
      "Content-Type: text/html; charset=utf-8",
      "",
      "<html><body style=\"font-family:Arial\"><p><img src=\"cid:logo@demo-broker\" alt=\"Demo Broker\" width=\"32\"> <b>Demo Broker</b></p>",
      "<p>Hello Alex,</p><p>Your statement for November is attached. Net cash: <b>&euro;1,250.00</b> (fake data).</p>",
      "<p><a href=\"https://demo-broker.example/portal\" onclick=\"alert(1)\">Open the portal</a></p>",
      "<img src=\"https://tracker.demo-ads.example/open.gif?u=alex\" width=\"1\" height=\"1\"><" + "script>alert('blocked')</" + "script>",
      "</body></html>",
      "--alt-01--",
      "--rel-01",
      "Content-Type: image/png",
      "Content-ID: <logo@demo-broker>",
      "Content-Disposition: inline; filename=\"logo.png\"",
      "Content-Transfer-Encoding: base64",
      "",
      PNG,
      "--rel-01--",
      "--mix-01",
      "Content-Type: text/csv; name=\"trades-2026-11.csv\"",
      "Content-Disposition: attachment; filename=\"trades-2026-11.csv\"",
      "Content-Transfer-Encoding: base64",
      "",
      b64(csv),
      "--mix-01",
      "Content-Type: application/pdf; name=\"statement.pdf\"",
      "Content-Disposition: attachment; filename*=utf-8''statement%E2%80%93nov.pdf",
      "Content-Transfer-Encoding: base64",
      "",
      b64("%PDF-1.4\n% fake pdf for the demo\n"),
      "--mix-01--",
      ""].join("\r\n");
  }

  return {
    "har-viewer": { payload: () => ({ v: 1, views: [[t("orders-session.har", har(), "JSON")], []], run: "har", opts: { q: "", status: "", type: "" } }) },
    "json-schema-validate": { payload: () => ({ v: 1, views: [[t("order.json", ORDER, "JSON"), t("order.schema.json", SCHEMA, "JSON")], []], run: "schema-validate", opts: { schema: "order.schema.json" } }) },
    "openapi-diff": { payload: () => ({ v: 1, views: [[t("orders-v2.yaml", V2, "YAML"), t("orders-v1.yaml", V1, "YAML")], []], run: "openapi-diff", opts: { old: "orders-v1.yaml" } }) },
    "eml-viewer": { payload: () => ({ v: 1, views: [[t("statement-2026-11.eml", eml(), "Plain Text")], []], run: "eml" }) },
  };
})());

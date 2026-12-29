// Broken / realistic sample inputs per tab: starter content of an empty tab, the sample picker and ?demo=.
const DEMOS = {
  format: {
    json: { name: "broken.json", text: `{\n  // settings\n  name: 'Student forum',\n  "version": 1.0,\n  "active": True,\n  "tags": ["json", "xml" "html",],\n  "owner": { "id": 007, "email": "alice@school.example" }\n  "note": "missing closing quote\n}` },
    xml: { name: "broken.xml", text: `<?xml version="1.0" encoding="UTF-8"?>\n<library>\n<book id=1 code="B01">\n<title>Systems Analysis & Design</title>\n<price>120000\n</book>\n<book id="2" in-stock>\n<title>Database Systems</title>\n</author>\n</book>` },
    html: { name: "broken.html", text: `<!DOCTYPE html><html><head><title>Test page</title></head><body><div class=box><h1>Forum<p>Paragraph 1<p>Paragraph 2 <b>bold <i>italic</b></i><ul><li>Item 1<li>Item 2</ul></span><img src="a.png"></img></div></body></html>` },
    log: { name: "gateway.log", text: `2026-12-25 10:00:01 INFO [worker-42] [42] startup ok at java.<init>(App.java)\n2026-12-25 10:00:02 INFO [order-svc] order.created payload={"orderId":1234567890123456789,"side":"BUY","price":27.50} took 12ms\n2026-12-25 10:00:03 INFO [xml-gw] response=<Order id="1001"><Side>BUY</Side><Qty>500</Qty></Order> ok\n2026-12-25 10:00:04 DEBUG [bridge] raw="{\\"event\\":\\"ACK\\",\\"ref\\":1001}"\n2026-12-25 10:00:05 WARN [order-svc] order.detail {\n  "orderId": 1234567890123456790,\n  "reason": "PRICE_LIMIT"\n}` },
    pii: { name: "sensitive-sample.log", text: `2026-12-25 10:00:01 INFO [auth-svc] login email=alice@demo.example ip=10.20.30.40 phone=0912345678\n2026-12-25 10:00:02 INFO [order-svc] req={"accountNo":"DEMO001001","password":"secretPass99","cccd":"079099123456","nested":"{\\"accountNo\\":\\"DEMO001001\\",\\"token\\":\\"tok_demo_12345678\\"}"}\n2026-12-25 10:00:03 INFO [xml-gw] <req accountNo="DEMO001001"><accountNo>DEMO001001</accountNo><password>secretPass99</password></req>\n2026-12-25 10:00:04 INFO [fix-gw] 8=FIX.4.4|35=D|1=DEMO001001|11=ORD987654|55=HPG|\n2026-12-25 10:00:05 WARN [audit] failed auth for DEMO001001 from 10.20.30.40 password secretPass99` },
    nested: { name: "log-payload.json", text: `{"event":"order.created","payload":"{\\"orderId\\":12345678901234567890,\\"items\\":[{\\"sku\\":\\"A01\\",\\"qty\\":2}]}","ts":"2026-10-28T09:00:00Z"}` },
    schema: { name: "order.schema.json", text: `{\n  "$schema": "https://json-schema.org/draft/2020-12/schema",\n  "type": "object",\n  "required": ["orderId", "email", "symbol", "side", "qty", "price", "tradeDate"],\n  "properties": {\n    "orderId": { "type": "string", "format": "uuid" },\n    "email": { "type": "string", "format": "email" },\n    "symbol": { "type": "string", "enum": ["HPG", "VNM", "FPT", "VCB"] },\n    "side": { "type": "string", "enum": ["BUY", "SELL"] },\n    "qty": { "type": "integer", "minimum": 100, "maximum": 5000, "multipleOf": 100 },\n    "price": { "type": "number", "minimum": 10, "maximum": 200 },\n    "tradeDate": { "type": "string", "format": "date" }\n  }\n}` },
  },
  convert: {
    json: { name: "customers.json", text: `{"data":[\n  {"id":12345678901234567890,"code":"C000123","name":"Alice Nguyen","address":{"city":"HCM","district":"1"},"tags":["vip"],"active":true},\n  {"id":2,"code":"C000002","name":"Bob Tran","address":{"city":"HN"},"active":false}\n]}` },
    explode: { name: "orders-fills.json", text: `{\n  "orders": [\n    {\n      "orderId": 1234567890123456789,\n      "symbol": "HPG",\n      "meta.desk": "INST",\n      "fills": [\n        {"fillId": "F01", "qty": 500, "price": 27500},\n        {"fillId": "F02", "qty": 300, "price": 27550},\n        {"fillId": "F03", "qty": 200, "price": 27600}\n      ]\n    },\n    {\n      "orderId": 1234567890123456790,\n      "symbol": "VNM",\n      "meta.desk": "RET",\n      "fills": []\n    }\n  ]\n}` },
    csv: { name: "trades.csv", text: `date;symbol;quantity;price;note\n2026-10-27;HPG;1000;27500;"buy; batch 1"\n2026-10-28;VNM;200;61200;"sell ""take profit"""` },
    xml: { name: "config.xml", text: `<config env="test">\n  <db host="localhost" port="5432">shop_db</db>\n  <feature name="export" enabled="true"/>\n  <feature name="beta" enabled="false"/>\n</config>` },
    yaml: { name: "docker-compose.yml", text: `services:\n  api:\n    image: shop-api:1.4.2\n    ports: ["8080:8080"]\n    environment:\n      DB_HOST: db\n      RETRY: 3\n  db:\n    image: postgres:16` },
    toml: { name: "app.toml", text: `title = "Order Service"\nport = 8080\ndebug = false\n\n[database]\nhost = "127.0.0.1"\nports = [5432, 5433]\n\n[[workers]]\nname = "sync"\nthreads = 4` },
    env: { name: ".env.sample", text: `# App config\nAPP_ENV=staging\nPORT=8080\nENABLE_CACHE=true\nDB_URL="postgres://user:pass@localhost:5432/demo"` },
    jsonl: { name: "events.jsonl", text: `{"id":1,"event":"login","user":"alice","ok":true}\n{"id":2,"event":"order","user":"bob","amount":250000}\n{"id":3,"event":"logout","user":"alice","ok":true}` },
    query: { name: "webhook.qs", text: `?symbol=VNM&side=BUY&qty=1000&price=61200&tags[]=vip&tags[]=margin` },
    sql: { name: "seed-orders.sql", text: `-- Sample SQL INSERT seed\nCREATE TABLE ignored (id INT);\nINSERT INTO "public"."orders" ("id", "symbol", "qty", "price", "active", "note") VALUES\n  (1234567890123456789, 'HPG', 1000, 27.50, TRUE, 'O''Brien order'),\n  (2, 'VNM', 200, 61.20, FALSE, NULL);\nUPDATE orders SET qty = 300 WHERE id = 2;` },
    markdown: { name: "orders.md", text: `| id | symbol | side | note |\n| ---: | --- | --- | --- |\n| 1234567890123456789 | HPG | BUY | batch \\| 1<br>urgent |\n| 2 | VNM | SELL | take profit |` },
  },
  csv: {
    csv: { name: "customers.csv", text: `No,Full name,Customer ID,Balance,Note\n1,Alice Nguyen,C000123,15000000,"VIP customer, priority"\n2,Bob Tran,C000002,250000\n3,Carol "Le",C000003,1200000,ok\n4,Dave Pham,C000004,98000000,"unclosed quote` },
    pivot: { name: "trades-pivot.csv", text: `Date,Symbol,Side,Qty,Amount\n2026-12-25,HPG,BUY,100,"2.750,50"\n2026-12-25,HPG,BUY,200,"5.500,25"\n2026-12-25,HPG,SELL,50,"1.400,00"\n2026-12-26,VNM,BUY,100,"6.120,00"\n2026-12-26,VNM,SELL,10,""\n2026-12-26,VNM,SELL,5,N/A\n2026-12-26,FPT,BUY,20,"2.560,00"` },
  },
  diff: {
    json: {
      left: `{\n  "orderId": 1001,\n  "status": "PENDING",\n  "items": [{"sku": "A01", "qty": 2}, {"sku": "B02", "qty": 1}],\n  "note": "deliver during office hours"\n}`,
      right: `{\n  "status": "FILLED",\n  "orderId": 1001,\n  "items": [{"sku": "A01", "qty": 3}],\n  "note": "deliver during office hours",\n  "filledAt": "2026-10-28T10:15:00Z"\n}`,
    },
    text: {
      left: `server:\n  port: 8080\n  timeout: 30s\nlog:\n  level: info\n  file: /var/log/app.log`,
      right: `server:\n  port: 9090\n  timeout: 30s\nlog:\n  level: debug\n  file: /var/log/app.log\n  rotate: daily`,
    },
    table: {
      left: `id,symbol,qty,price,status\nORD01,HPG,1000,27500,FILLED\nORD02,VNM,200,61200,PENDING\nORD03,FPT,500,128000,FILLED`,
      right: `id,symbol,qty,price,status\nORD01,HPG,1000,27500,FILLED\nORD02,VNM,250,61500,FILLED\nORD04,VCB,300,91000,NEW`,
    },
    tablenorm: {
      left: `ma_lenh;price;qty;trade_date\nORD01;"1.234,50";10;25/12/2026\nORD02;"100,01";5;20261226\nORD03;"100,05";5;05/06/2026`,
      right: `orderId,price,qty,trade_date\nORD01,1234.5,10,2026-12-25\nORD02,100.00,5,2026-12-26\nORD03,100.00,5,2026-06-05`,
    },
  },
  code: {
    css: { name: "style.min.css", text: `/* banner */.btn{color:#fff;background:#0e7490;padding:4px 8px}.btn:hover,.btn:focus{background:#155e75}@media (max-width:600px){.btn{width:100%}}` },
    js: { name: "app.min.js", text: `function sum(a,b){return a+b}const items=[1,2,3].map(x=>x*2).filter(x=>x>2);if(items.length){console.log("ok",sum(1,2))}else{console.warn("empty")}` },
    sql: { name: "orders.sql", text: `select o.id,c.name,sum(i.qty*i.price) as total from orders o inner join customers c on c.id=o.customer_id left join order_items i on i.order_id=o.id where o.status='FILLED' and o.created_at>='2026-10-01' group by o.id,c.name having sum(i.qty*i.price)>100000 order by total desc limit 50;` },
  },
};

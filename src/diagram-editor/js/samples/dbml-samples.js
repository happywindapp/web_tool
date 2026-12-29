const DBML_SAMPLES = {
  shop: ["Cửa hàng online", `Project shop {
  database_type: 'PostgreSQL'
  Note: 'Sample online shop schema'
}

Enum order_status {
  pending
  paid
  shipped
  cancelled
}

Table customers [headercolor: #0e7490] {
  id int [pk, increment]
  email varchar(255) [not null, unique]
  full_name varchar(100) [not null]
  created_at timestamp
}

Table orders [headercolor: #15803d] {
  id int [pk, increment]
  customer_id int [not null, ref: > customers.id]
  status order_status [not null]
  total decimal(12,2)
  created_at timestamp
}

Table order_lines {
  order_id int [ref: > orders.id]
  product_id int [ref: > products.id]
  quantity int [not null]
  unit_price decimal(12,2)

  indexes {
    (order_id, product_id) [pk]
  }
}

Table products {
  id int [pk, increment]
  sku varchar(32) [unique]
  name varchar(200) [not null]
  price decimal(12,2)
}`],
  groups: ["Nhóm bảng & quan hệ 1-1", `Table accounts {
  id int [pk]
  owner_name varchar
}

Table account_settings {
  account_id int [pk]
  locale varchar
}

Table trades {
  id int [pk]
  account_id int
  symbol_id int
  quantity int
}

Table symbols {
  id int [pk]
  code varchar [unique]
}

TableGroup customer_data [color: #0e7490] {
  accounts
  account_settings
}

TableGroup market_data [color: #b45309] {
  trades
  symbols
}

Ref: account_settings.account_id - accounts.id
Ref: trades.account_id > accounts.id
Ref: trades.symbol_id > symbols.id`],
  broken: ["Mã lỗi — thử báo lỗi", `Table users {
  id int [pk]
  name
}

Ref: users.id > teams.id`],
  "schema-diff": ["So sánh schema v1 → v2", `Table users {
  id int [pk, increment]
  email varchar(120) [not null, unique]
  phone varchar(20)
}

Table orders {
  id int [pk, increment]
  user_id int [not null, ref: > users.id]
  total decimal(18,2) [not null]
}

Table shipments {
  id int [pk, increment]
  order_id int [not null, ref: > orders.id]
  carrier varchar(40)
}

Table audit_log {
  id bigint [pk]
  msg text
}`],
  "schema-issues": ["Kiểm tra lỗi & từ điển dữ liệu", `Enum unused_status {
  draft
  archived
}

Table customers {
  id int [pk, increment]
  email varchar(120) [not null, note: 'Email khách | ví dụ: a@example.com']
  full_name varchar(120) [not null, note: 'Họ tên tiếng Việt\\nCó xuống dòng']
}

Table orders {
  id int [pk, increment]
  customer_id bigint [not null, ref: > customers.id, note: '=1+1']
  ref_email varchar(120) [ref: > customers.email, note: '@SUM(A1:A2)']
  total_amount float [note: '+cmd|-1']
  orderCode varchar(32)
  createdAt timestamp
}

Table invoice_lines {
  orders_id int
  quantity int [not null]
}

Table standalone_notes {
  id int [pk]
  body text
}`],
};

const DBML_DIFF_SAMPLE_OLD = `Table users {
  id int [pk, increment]
  email varchar(50) [not null, unique]
  legacy_flag boolean
}

Table orders {
  id int [pk, increment]
  user_id int [not null, ref: > users.id]
  total decimal(12,2) [not null]
}

Table old_sessions {
  id varchar(64) [pk]
  user_id int
}

Table audit_log {
  id bigint [pk]
  msg text
}`;

// Quick-insert snippets per engine (inserted at cursor via execCommand so Ctrl+Z undoes them).
const DIAGRAM_SNIPPETS = {
  mermaid: [
    ["Subgraph (nhóm)", "subgraph GroupName [Group Label]\n    A --> B\nend\n"],
    ["Nhánh điều kiện (Decision)", "D{Condition?}\nD -->|Yes| YesNode[Approve]\nD -->|No| NoNode[Reject]\n"],
    ["Sequence: alt / else", "alt Success\n    Api-->>Web: 200 OK\nelse Failure\n    Api-->>Web: 400 Error\nend\n"],
    ["Sequence: loop", "loop Every 30s\n    Client->>Server: Heartbeat\nend\n"],
    ["Sequence: note", "Note over A,B: Important step\n"],
    ["ClassDef (tô màu node)", "classDef highlight fill:#e0f2fe,stroke:#0284c7,stroke-width:2px;\nclass A,B highlight\n"],
    ["ER: 1-nhiều", "PARENT ||--o{ CHILD : has\n"],
  ],
  plantuml: [
    ["Khung @startuml", "@startuml\nAlice -> Bob : Hello\n@enduml\n"],
    ["alt / else", "alt Valid\n  A -> B : OK\nelse Invalid\n  A -> B : Reject\nend\n"],
    ["Note bên phải", "note right of Alice\n  Additional detail\nend note\n"],
    ["Package / Nhóm", "package \"Service\" {\n  [Component A]\n  [Component B]\n}\n"],
    ["C4 Context header", "!include <C4/C4_Context>\nPerson(user, \"User\", \"Description\")\nSystem(sys, \"System\", \"Description\")\nRel(user, sys, \"Uses\", \"HTTPS\")\n"],
    ["Theme cerulean", "!theme cerulean\n"],
  ],
  dbml: [
    ["Table mới", "Table items {\n  id bigint [pk, increment]\n  name varchar(120) [not null]\n  status varchar(20) [not null, default: 'active']\n  created_at timestamp [default: `now()`]\n}\n"],
    ["Quan hệ (Ref)", "Ref: child_table.parent_id > parent_table.id [delete: cascade]\n"],
    ["Enum", "Enum order_status {\n  pending\n  paid\n  cancelled\n}\n"],
    ["TableGroup", "TableGroup core_domain [color: #0e7490] {\n  users\n  orders\n}\n"],
    ["Indexes", "indexes {\n  (user_id, created_at) [name: 'idx_user_created']\n  email [unique]\n}\n"],
  ],
  d2: [
    ["Container / Nhóm", "cluster: Service Cluster {\n  api: API Server\n  db: Database {\n    shape: cylinder\n  }\n  api -> db: SQL\n}\n"],
    ["Bảng SQL (sql_table)", "users: {\n  shape: sql_table\n  id: bigint {constraint: primary_key}\n  email: varchar {constraint: unique}\n}\n"],
    ["Sequence diagram", "shape: sequence_diagram\nalice -> bob: Request\nbob -> alice: Response\n"],
    ["Style khối", "node.style: {\n  fill: \"#e0f2fe\"\n  stroke: \"#0284c7\"\n  border-radius: 8\n}\n"],
    ["Mũi tên nét đứt", "a -> b: async event {\n  style.stroke-dash: 4\n}\n"],
  ],
  structurizr: [
    ["SoftwareSystem + Container", "sys = softwareSystem \"My System\" \"Description\" {\n  web = container \"Web App\" \"UI\" \"React\"\n  api = container \"API\" \"Backend\" \"Go\"\n  db = container \"Database\" \"Stores data\" \"PostgreSQL\" {\n    tags \"Database\"\n  }\n  web -> api \"Calls\" \"HTTPS\"\n  api -> db \"Reads/writes\" \"SQL\"\n}\n"],
    ["Container View", "container sys \"containers\" \"Container view\" {\n  include *\n  autoLayout lr\n}\n"],
    ["Component View", "component api \"components\" \"Component view\" {\n  include *\n  autoLayout tb\n}\n"],
    ["Style Database", "element \"Database\" {\n  shape Cylinder\n  background #2563eb\n  color #ffffff\n}\n"],
  ],
  graphviz: [
    ["Subgraph cluster", "subgraph cluster_group {\n  label=\"Group\";\n  color=\"#0e7490\";\n  style=\"rounded,dashed\";\n  A -> B;\n}\n"],
    ["Node hình trụ (DB)", "db [shape=cylinder, style=filled, fillcolor=\"#fef3c7\", label=\"PostgreSQL\"];\n"],
    ["Node hình thoi (Decision)", "check [shape=diamond, label=\"Valid?\"];\n"],
    ["Cạnh nét đứt", "A -> B [style=dashed, label=\"async\"];\n"],
    ["Same rank (cùng hàng)", "{ rank=same; A; B; }\n"],
  ],
};

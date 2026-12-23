const GRAPHVIZ_SAMPLES = {
  flow: ["Flow — đồ thị có hướng", `digraph G {
  rankdir=LR;
  node [shape=box, style="rounded,filled", fillcolor="#f8fafc", color="#0e7490", fontname="Arial"];
  edge [color="#475569", fontname="Arial", fontsize=10];

  Client -> Gateway [label="HTTPS"];
  Gateway -> Auth [label="verify"];
  Gateway -> Orders [label="route"];
  Orders -> DB [label="SQL"];
  Orders -> Queue [label="event"];
  Queue -> Notify [style=dashed];
}`],
  state: ["State — máy trạng thái", `digraph OrderState {
  rankdir=LR;
  node [shape=circle, fontname="Arial", fontsize=10];
  start [shape=point, width=0.2];
  Filled [shape=doublecircle, style=filled, fillcolor="#dcfce7"];
  Cancelled [shape=doublecircle, style=filled, fillcolor="#fee2e2"];

  start -> New;
  New -> Pending [label="submit"];
  Pending -> Partial [label="partial fill"];
  Partial -> Filled [label="fill"];
  Pending -> Filled [label="fill"];
  Pending -> Cancelled [label="cancel"];
  Partial -> Cancelled [label="cancel"];
}`],
  cluster: ["Cluster — cụm dịch vụ", `digraph Architecture {
  rankdir=TB;
  compound=true;
  node [shape=box, style="rounded,filled", fillcolor="#ffffff", fontname="Arial"];

  subgraph cluster_fe {
    label="Frontend"; color="#0e7490"; style="rounded,dashed";
    Web [label="Web App"];
    Mobile [label="Mobile App"];
  }
  subgraph cluster_be {
    label="Backend Services"; color="#7c3aed"; style="rounded,dashed";
    API [label="API Gateway"];
    Core [label="Core Service"];
    Worker [label="Async Worker"];
  }
  DB [shape=cylinder, label="PostgreSQL", fillcolor="#fef3c7"];

  Web -> API;
  Mobile -> API;
  API -> Core;
  Core -> DB;
  Core -> Worker [style=dashed, label="queue"];
  Worker -> DB;
}`],
  network: ["Network — đồ thị vô hướng (neato)", `graph Network {
  layout=neato;
  overlap=false;
  node [shape=ellipse, style=filled, fillcolor="#e0f2fe", color="#0284c7", fontname="Arial"];
  Core -- EdgeA -- Client1;
  Core -- EdgeA -- Client2;
  Core -- EdgeB -- Client3;
  Core -- EdgeB -- Client4;
  EdgeA -- EdgeB [style=dashed, label="sync"];
}`],
  broken: ["Mã lỗi — thử báo lỗi", `digraph Broken {
  A -> B
  C -> [invalid syntax
}`],
};

// Phase 30a demo content (labels in demo-samples-phase-30.js): execution plans made by hand, fake tables and values.
Object.assign(PowerDemos, (() => {
  const thread = (n, a) => `<RunTimeCountersPerThread Thread="${n}" ${Object.entries(a).map(([k, v]) => `Actual${k}="${v}"`).join(" ")} />`;
  const cols = (...n) => n.map((c, i) => `<Column Name="[${c}]" ColumnId="${i + 1}" />`).join("");
  const MSSQL = `<?xml version="1.0" encoding="utf-16"?>
<ShowPlanXML xmlns="http://schemas.microsoft.com/sqlserver/2004/07/showplan" Version="1.564" Build="16.0.4135.4">
  <BatchSequence><Batch><Statements>
    <StmtSimple StatementText="SELECT o.OrderNo, o.Price, c.FullName&#xD;&#xA;FROM dbo.Orders o JOIN dbo.Customers c ON c.Id = o.CustomerId&#xD;&#xA;WHERE o.OrderNo = @no AND o.Status = N'FILLED' ORDER BY o.Price DESC" StatementId="1" StatementType="SELECT" StatementSubTreeCost="12.5" StatementEstRows="50" CardinalityEstimationModelVersion="160">
      <QueryPlan DegreeOfParallelism="2" MemoryGrant="1024" CompileTime="12">
        <MissingIndexes><MissingIndexGroup Impact="87.4"><MissingIndex Database="[Demo]" Schema="[dbo]" Table="[Orders]">
          <ColumnGroup Usage="EQUALITY">${cols("Status")}</ColumnGroup><ColumnGroup Usage="INCLUDE">${cols("OrderNo", "Price", "CustomerId")}</ColumnGroup>
        </MissingIndex></MissingIndexGroup></MissingIndexes>
        <Warnings><PlanAffectingConvert ConvertIssue="Seek Plan" Expression="CONVERT_IMPLICIT(nvarchar(20),[o].[OrderNo],0)=[@no]" /></Warnings>
        <QueryTimeStats CpuTime="640" ElapsedTime="820" />
        <RelOp NodeId="0" PhysicalOp="Sort" LogicalOp="Sort" EstimateRows="50" EstimateIO="0.01" EstimateCPU="0.001" AvgRowSize="80" EstimatedTotalSubtreeCost="12.5" Parallel="0" EstimateRebinds="0" EstimateRewinds="0">
          <Warnings><SpillToTempDb SpillLevel="1" SpilledThreadCount="1" /></Warnings>
          <RunTimeInformation>${thread(0, { Rows: 5000, Executions: 1, Elapsedms: 800, CPUms: 620 })}</RunTimeInformation>
          <Sort Distinct="0"><OrderBy><OrderByColumn Ascending="0"><ColumnReference Table="[Orders]" Alias="[o]" Column="Price" /></OrderByColumn></OrderBy>
            <RelOp NodeId="1" PhysicalOp="Nested Loops" LogicalOp="Inner Join" EstimateRows="50" AvgRowSize="80" EstimatedTotalSubtreeCost="11.5" Parallel="0" EstimateRebinds="0" EstimateRewinds="0">
              <RunTimeInformation>${thread(0, { Rows: 5000, Executions: 1, Elapsedms: 500, CPUms: 420 })}</RunTimeInformation>
              <NestedLoops Optimized="0">
                <RelOp NodeId="2" PhysicalOp="Index Scan" LogicalOp="Index Scan" EstimateRows="50" EstimatedRowsRead="100000" AvgRowSize="40" EstimatedTotalSubtreeCost="9" Parallel="1" EstimateRebinds="0" EstimateRewinds="0">
                  <RunTimeInformation>${thread(1, { Rows: 3000, RowsRead: 60000, Executions: 1, Elapsedms: 200, CPUms: 190, LogicalReads: 700 })}${thread(2, { Rows: 2000, RowsRead: 40000, Executions: 1, Elapsedms: 180, CPUms: 170, LogicalReads: 500 })}</RunTimeInformation>
                  <IndexScan Ordered="0" Storage="RowStore"><Object Database="[Demo]" Schema="[dbo]" Table="[Orders]" Index="[IX_Orders_Customer]" Alias="[o]" IndexKind="NonClustered" />
                    <Predicate><ScalarOperator ScalarString="CONVERT_IMPLICIT(nvarchar(20),[o].[OrderNo],0)=[@no]"><Compare CompareOp="EQ" /></ScalarOperator></Predicate></IndexScan>
                </RelOp>
                <RelOp NodeId="4" PhysicalOp="Clustered Index Seek" LogicalOp="Clustered Index Seek" EstimateRows="1" AvgRowSize="40" EstimatedTotalSubtreeCost="2" Parallel="0" EstimateRebinds="49" EstimateRewinds="0">
                  <RunTimeInformation>${thread(0, { Rows: 5000, RowsRead: 5000, Executions: 5000, Elapsedms: 250, CPUms: 60, LogicalReads: 15000 })}</RunTimeInformation>
                  <IndexScan Lookup="1" Ordered="1" ScanDirection="FORWARD" FutureAttribute="kept"><Object Database="[Demo]" Schema="[dbo]" Table="[Orders]" Index="[PK_Orders]" Alias="[o]" IndexKind="Clustered" />
                    <SeekPredicates><SeekPredicateNew><SeekKeys><Prefix ScanType="EQ"><RangeColumns><ColumnReference Column="Id" /></RangeColumns><RangeExpressions><ScalarOperator ScalarString="[o].[Id]"><Identifier /></ScalarOperator></RangeExpressions></Prefix></SeekKeys></SeekPredicateNew></SeekPredicates></IndexScan>
                </RelOp>
              </NestedLoops>
            </RelOp>
          </Sort>
        </RelOp>
        <ParameterList><ColumnReference Column="@no" ParameterDataType="nvarchar(20)" ParameterCompiledValue="N'ORD-0001'" ParameterRuntimeValue="N'ORD-7781'" /></ParameterList>
      </QueryPlan>
    </StmtSimple>
    <StmtSimple StatementText="SELECT COUNT(*) FROM dbo.Customers" StatementId="2" StatementType="SELECT" StatementSubTreeCost="0.4">
      <QueryPlan DegreeOfParallelism="1" CompileTime="1"><QueryTimeStats CpuTime="8" ElapsedTime="9" />
        <RelOp NodeId="0" PhysicalOp="Stream Aggregate" LogicalOp="Aggregate" EstimateRows="1" EstimatedTotalSubtreeCost="0.4" EstimateRebinds="0" EstimateRewinds="0">
          <RunTimeInformation>${thread(0, { Rows: 1, Executions: 1, Elapsedms: 9, CPUms: 8 })}</RunTimeInformation>
          <StreamAggregate><RelOp NodeId="1" PhysicalOp="Clustered Index Scan" LogicalOp="Clustered Index Scan" EstimateRows="2000" EstimatedTotalSubtreeCost="0.3" EstimateRebinds="0" EstimateRewinds="0">
            <RunTimeInformation>${thread(0, { Rows: 2000, RowsRead: 2000, Executions: 1, Elapsedms: 6, CPUms: 5 })}</RunTimeInformation>
            <IndexScan Ordered="0"><Object Schema="[dbo]" Table="[Customers]" Index="[PK_Customers]" /></IndexScan></RelOp></StreamAggregate>
        </RelOp>
      </QueryPlan>
    </StmtSimple>
  </Statements></Batch></BatchSequence>
</ShowPlanXML>
`;
  const PG = `                                       QUERY PLAN
------------------------------------------------------------------------------------------------
 Limit  (cost=2000.10..2000.15 rows=20 width=48) (actual time=250.100..250.120 rows=20 loops=1)
   Buffers: shared hit=1200 read=800, temp read=300 written=302
   CTE recent
     ->  Seq Scan on orders o  (cost=0.00..1500.00 rows=500 width=32) (actual time=0.020..90.000 rows=60000 loops=1)
           Filter: ((trade_date >= '2026-11-01'::date) AND ((account_no)::numeric = '1234567'::numeric))
           Rows Removed by Filter: 940000
   ->  Sort  (cost=500.10..501.00 rows=100 width=48) (actual time=250.090..250.100 rows=20 loops=1)
         Sort Key: r.amount DESC
         Sort Method: external merge  Disk: 5120kB
         ->  Nested Loop  (cost=0.42..480.00 rows=100 width=48) (actual time=0.100..200.000 rows=60000 loops=1)
               ->  CTE Scan on recent r  (cost=0.00..10.00 rows=500 width=32) (actual time=0.030..100.000 rows=60000 loops=1)
               ->  Index Scan using customers_pkey on customers c  (cost=0.42..0.50 rows=1 width=20) (actual time=0.001..0.001 rows=1 loops=60000)
                     Index Cond: (id = r.customer_id)
 Planning Time: 0.500 ms
 Execution Time: 252.000 ms
(15 rows)
`;
  const BROKEN = PG.slice(0, PG.indexOf("               ->  Index Scan"));
  const open = (n, l, t) => ({ payload: () => ({ v: 1, views: [[{ n, l, t }], []], run: "sql-plan" }) });
  return { "sql-plan-mssql": open("slow-orders.sqlplan", "XML", MSSQL), "sql-plan-pg": open("slow-orders-explain.txt", "Plain Text", PG), "sql-plan-broken": open("cut-explain.txt", "Plain Text", BROKEN) };
})());

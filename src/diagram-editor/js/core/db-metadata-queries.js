// Read-only catalog metadata SELECT queries for PostgreSQL (>=10), SQL Server (>=2012), and MySQL (>=8.0).
// All 3 dialects emit the exact same 13 columns so DbMetaToSchema parses them uniformly.
const DbMetaQueries = (() => {
  const COLS = ["total", "kind", "schema_name", "table_name", "ordinal", "item_name", "type_text", "nullable", "default_text", "ref_schema", "ref_table", "ref_item", "extra"];
  const DIALECTS = ["postgres", "mssql", "mysql"];

  function parseSchemas(raw) {
    return [...new Set(String(raw || "").split(/[,;\s]+/).map(s => s.trim()).filter(Boolean))];
  }

  function sqlLiteral(s, dialect) {
    const escaped = dialect === "mysql"
      ? String(s).replace(/\\/g, "\\\\").replace(/'/g, "''")
      : String(s).replace(/'/g, "''");
    return dialect === "mssql" ? `N'${escaped}'` : `'${escaped}'`;
  }

  function schemaInClause(col, schemas, dialect, fallback) {
    const list = parseSchemas(schemas);
    if (!list.length) return fallback;
    return `${col} IN (${list.map(s => sqlLiteral(s, dialect)).join(", ")})`;
  }

  function postgresSql(schemas) {
    const filter = schemaInClause("n.nspname", schemas, "postgres", "n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%'");
    const flat = expr => `regexp_replace(COALESCE(${expr}, ''), '[\\r\\n\\t]+', ' ', 'g')`;
    const action = col => `CASE ${col} WHEN 'c' THEN 'cascade' WHEN 'n' THEN 'set null' WHEN 'd' THEN 'set default' WHEN 'r' THEN 'restrict' ELSE '' END`;
    return `-- PostgreSQL >= 10 (read-only pg_catalog query; returns schema metadata only, no row data)
WITH meta AS (
  SELECT 'table'::text AS kind,
         n.nspname AS schema_name,
         c.relname AS table_name,
         0 AS ordinal,
         ''::text AS item_name,
         ''::text AS type_text,
         ''::text AS nullable,
         ''::text AS default_text,
         ''::text AS ref_schema,
         ''::text AS ref_table,
         ''::text AS ref_item,
         ${flat("obj_description(c.oid, 'pg_class')")} AS extra
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r', 'p') AND ${filter}

  UNION ALL
  SELECT 'column',
         n.nspname,
         c.relname,
         a.attnum,
         a.attname,
         format_type(a.atttypid, a.atttypmod),
         CASE WHEN a.attnotnull THEN '0' ELSE '1' END,
         CASE WHEN COALESCE(to_jsonb(a) ->> 'attgenerated', '') <> '' THEN '' ELSE ${flat("pg_get_expr(ad.adbin, ad.adrelid)")} END,
         CASE WHEN tn.nspname NOT IN ('pg_catalog', n.nspname) AND t.typtype = 'e' THEN tn.nspname ELSE '' END,
         CASE WHEN t.typtype = 'e' THEN t.typname ELSE '' END,
         '',
         CASE WHEN a.attidentity IN ('a', 'd') THEN 'auto=1;' ELSE '' END
           || CASE WHEN COALESCE(to_jsonb(a) ->> 'attgenerated', '') <> '' THEN 'calc=1;' ELSE '' END
           || CASE WHEN col_description(c.oid, a.attnum) IS NOT NULL THEN 'note=' || ${flat("col_description(c.oid, a.attnum)")} ELSE '' END
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_type t ON t.oid = a.atttypid
  JOIN pg_namespace tn ON tn.oid = t.typnamespace
  LEFT JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
  WHERE c.relkind IN ('r', 'p') AND a.attnum > 0 AND NOT a.attisdropped AND ${filter}

  UNION ALL
  SELECT CASE WHEN con.contype = 'p' THEN 'pk' ELSE 'unique' END,
         n.nspname,
         c.relname,
         u.ord::int,
         con.conname,
         a.attname,
         '', '', '', '', '', ''
  FROM pg_constraint con
  JOIN pg_class c ON c.oid = con.conrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS u(attnum, ord)
  JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = u.attnum
  WHERE con.contype IN ('p', 'u') AND c.relkind IN ('r', 'p') AND ${filter}

  UNION ALL
  SELECT 'index',
         n.nspname,
         c.relname,
         u.ord::int,
         ic.relname,
         COALESCE(a.attname, ${flat("pg_get_indexdef(idx.indexrelid, u.ord::int, true)")}),
         '', '', '', '', '',
         CASE WHEN idx.indisunique AND idx.indpred IS NULL THEN 'unique=1;' ELSE '' END || CASE WHEN u.attnum = 0 THEN 'expr=1' ELSE '' END
  FROM pg_index idx
  JOIN pg_class c ON c.oid = idx.indrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_class ic ON ic.oid = idx.indexrelid
  CROSS JOIN LATERAL unnest(idx.indkey) WITH ORDINALITY AS u(attnum, ord)
  LEFT JOIN pg_attribute a ON a.attrelid = idx.indrelid AND a.attnum = u.attnum AND u.attnum > 0
  WHERE c.relkind IN ('r', 'p')
    AND u.ord <= COALESCE((to_jsonb(idx) ->> 'indnkeyatts')::int, idx.indnatts)
    AND NOT idx.indisprimary
    AND NOT EXISTS (SELECT 1 FROM pg_constraint con WHERE con.conindid = idx.indexrelid AND con.contype IN ('p', 'u', 'x'))
    AND ${filter}

  UNION ALL
  SELECT 'fk',
         n.nspname,
         c.relname,
         ck.ord::int,
         con.conname,
         sa.attname,
         '', '',
         rn.nspname,
         rc.relname,
         ra.attname,
         'onDelete=' || ${action("con.confdeltype")} || ';onUpdate=' || ${action("con.confupdtype")}
  FROM pg_constraint con
  JOIN pg_class c ON c.oid = con.conrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_class rc ON rc.oid = con.confrelid
  JOIN pg_namespace rn ON rn.oid = rc.relnamespace
  CROSS JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS ck(attnum, ord)
  JOIN LATERAL unnest(con.confkey) WITH ORDINALITY AS fk(attnum, ord) ON fk.ord = ck.ord
  JOIN pg_attribute sa ON sa.attrelid = con.conrelid AND sa.attnum = ck.attnum
  JOIN pg_attribute ra ON ra.attrelid = con.confrelid AND ra.attnum = fk.attnum
  WHERE con.contype = 'f' AND c.relkind IN ('r', 'p') AND ${filter}

  UNION ALL
  SELECT 'enum',
         n.nspname,
         t.typname,
         row_number() OVER (PARTITION BY t.oid ORDER BY e.enumsortorder)::int,
         e.enumlabel,
         '', '', '', '', '', '', ''
  FROM pg_type t
  JOIN pg_namespace n ON n.oid = t.typnamespace
  JOIN pg_enum e ON e.enumtypid = t.oid
  WHERE t.typtype = 'e' AND ${filter}
)
SELECT COUNT(*) OVER () AS total,
       kind, schema_name, table_name, ordinal, item_name, type_text, nullable, default_text, ref_schema, ref_table, ref_item, extra
FROM meta
ORDER BY kind, schema_name, table_name, ordinal, item_name;`;
  }

  function mssqlSql(schemas) {
    const filter = schemaInClause("s.name", schemas, "mssql", "s.name NOT IN (N'sys', N'INFORMATION_SCHEMA')");
    const flat = expr => `REPLACE(REPLACE(REPLACE(COALESCE(CAST(${expr} AS nvarchar(max)), N''), CHAR(13), N' '), CHAR(10), N' '), CHAR(9), N' ')`;
    const action = col => `CASE ${col} WHEN 'CASCADE' THEN N'cascade' WHEN 'SET_NULL' THEN N'set null' WHEN 'SET_DEFAULT' THEN N'set default' ELSE N'' END`;
    return `-- SQL Server >= 2012 (read-only sys.* query; returns schema metadata only, no row data)
WITH meta AS (
  SELECT N'table' AS kind,
         s.name AS schema_name,
         t.name AS table_name,
         0 AS ordinal,
         N'' AS item_name,
         N'' AS type_text,
         N'' AS nullable,
         N'' AS default_text,
         N'' AS ref_schema,
         N'' AS ref_table,
         N'' AS ref_item,
         ${flat("ep.value")} AS extra
  FROM sys.tables t
  JOIN sys.schemas s ON s.schema_id = t.schema_id
  LEFT JOIN sys.extended_properties ep
    ON ep.class = 1 AND ep.major_id = t.object_id AND ep.minor_id = 0 AND ep.name = N'MS_Description'
  WHERE t.is_ms_shipped = 0 AND ${filter}

  UNION ALL
  SELECT N'column',
         s.name,
         t.name,
         c.column_id,
         c.name,
         tp.name
           + CASE
               WHEN tp.name IN (N'varchar', N'char', N'varbinary', N'binary') THEN
                 N'(' + CASE WHEN c.max_length = -1 THEN N'max' ELSE CAST(c.max_length AS nvarchar(10)) END + N')'
               WHEN tp.name IN (N'nvarchar', N'nchar') THEN
                 N'(' + CASE WHEN c.max_length = -1 THEN N'max' ELSE CAST(c.max_length / 2 AS nvarchar(10)) END + N')'
               WHEN tp.name IN (N'decimal', N'numeric') THEN
                 N'(' + CAST(c.precision AS nvarchar(10)) + N',' + CAST(c.scale AS nvarchar(10)) + N')'
               WHEN tp.name IN (N'datetime2', N'time', N'datetimeoffset') AND c.scale <> 7 THEN
                 N'(' + CAST(c.scale AS nvarchar(10)) + N')'
               ELSE N''
             END,
         CASE WHEN c.is_nullable = 1 THEN N'1' ELSE N'0' END,
         ${flat("dc.definition")},
         N'', N'', N'',
         CASE WHEN c.is_identity = 1 THEN N'auto=1;' ELSE N'' END
           + CASE WHEN c.is_computed = 1 THEN N'calc=1;' ELSE N'' END
           + CASE WHEN ep.value IS NOT NULL THEN N'note=' + ${flat("ep.value")} ELSE N'' END
  FROM sys.columns c
  JOIN sys.tables t ON t.object_id = c.object_id
  JOIN sys.schemas s ON s.schema_id = t.schema_id
  JOIN sys.types tp ON tp.user_type_id = c.user_type_id
  LEFT JOIN sys.default_constraints dc ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
  LEFT JOIN sys.extended_properties ep
    ON ep.class = 1 AND ep.major_id = c.object_id AND ep.minor_id = c.column_id AND ep.name = N'MS_Description'
  WHERE t.is_ms_shipped = 0 AND ${filter}

  UNION ALL
  SELECT CASE WHEN i.is_primary_key = 1 THEN N'pk' WHEN i.is_unique_constraint = 1 THEN N'unique' ELSE N'index' END,
         s.name,
         t.name,
         ic.key_ordinal,
         i.name,
         c.name,
         N'', N'', N'', N'', N'',
         CASE WHEN i.is_unique = 1 AND i.is_primary_key = 0 AND i.is_unique_constraint = 0 AND i.has_filter = 0 THEN N'unique=1' ELSE N'' END
  FROM sys.indexes i
  JOIN sys.tables t ON t.object_id = i.object_id
  JOIN sys.schemas s ON s.schema_id = t.schema_id
  JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id AND ic.key_ordinal > 0
  JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
  WHERE t.is_ms_shipped = 0 AND i.name IS NOT NULL AND ${filter}

  UNION ALL
  SELECT N'fk',
         s.name,
         t.name,
         fkc.constraint_column_id,
         fk.name,
         sc.name,
         N'', N'',
         rs.name,
         rt.name,
         rc.name,
         N'onDelete=' + ${action("fk.delete_referential_action_desc")} + N';onUpdate=' + ${action("fk.update_referential_action_desc")}
  FROM sys.foreign_keys fk
  JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
  JOIN sys.tables t ON t.object_id = fk.parent_object_id
  JOIN sys.schemas s ON s.schema_id = t.schema_id
  JOIN sys.columns sc ON sc.object_id = fkc.parent_object_id AND sc.column_id = fkc.parent_column_id
  JOIN sys.tables rt ON rt.object_id = fk.referenced_object_id
  JOIN sys.schemas rs ON rs.schema_id = rt.schema_id
  JOIN sys.columns rc ON rc.object_id = fkc.referenced_object_id AND rc.column_id = fkc.referenced_column_id
  WHERE t.is_ms_shipped = 0 AND ${filter}
)
SELECT COUNT(*) OVER () AS total,
       kind, schema_name, table_name, ordinal, item_name, type_text, nullable, default_text, ref_schema, ref_table, ref_item, extra
FROM meta
ORDER BY kind, schema_name, table_name, ordinal, item_name;`;
  }

  function mysqlSql(schemas) {
    const filter = schemaInClause("t.TABLE_SCHEMA", schemas, "mysql", "t.TABLE_SCHEMA = DATABASE()");
    const colFilter = schemaInClause("c.TABLE_SCHEMA", schemas, "mysql", "c.TABLE_SCHEMA = DATABASE()");
    const kcuFilter = schemaInClause("kcu.TABLE_SCHEMA", schemas, "mysql", "kcu.TABLE_SCHEMA = DATABASE()");
    const stFilter = schemaInClause("st.TABLE_SCHEMA", schemas, "mysql", "st.TABLE_SCHEMA = DATABASE()");
    const flat = expr => `REPLACE(REPLACE(REPLACE(COALESCE(${expr}, ''), CHAR(13), ' '), CHAR(10), ' '), CHAR(9), ' ')`;
    const action = col => `CASE ${col} WHEN 'CASCADE' THEN 'cascade' WHEN 'SET NULL' THEN 'set null' WHEN 'SET DEFAULT' THEN 'set default' WHEN 'RESTRICT' THEN 'restrict' ELSE '' END`;
    return `-- MySQL >= 8.0 (read-only information_schema query; returns schema metadata only, no row data)
WITH meta AS (
  SELECT 'table' AS kind,
         t.TABLE_SCHEMA AS schema_name,
         t.TABLE_NAME AS table_name,
         0 AS ordinal,
         '' AS item_name,
         '' AS type_text,
         '' AS nullable,
         '' AS default_text,
         '' AS ref_schema,
         '' AS ref_table,
         '' AS ref_item,
         ${flat("t.TABLE_COMMENT")} AS extra
  FROM information_schema.TABLES t
  WHERE t.TABLE_TYPE = 'BASE TABLE' AND ${filter}

  UNION ALL
  SELECT 'column',
         c.TABLE_SCHEMA,
         c.TABLE_NAME,
         c.ORDINAL_POSITION,
         c.COLUMN_NAME,
         c.COLUMN_TYPE,
         CASE WHEN c.IS_NULLABLE = 'YES' THEN '1' ELSE '0' END,
         CASE WHEN c.COLUMN_DEFAULT IS NULL THEN ''
              WHEN c.EXTRA LIKE '%DEFAULT_GENERATED%' OR c.DATA_TYPE IN ('tinyint', 'smallint', 'mediumint', 'int', 'bigint', 'decimal', 'float', 'double', 'bit', 'year') THEN ${flat("c.COLUMN_DEFAULT")}
              ELSE CONCAT('''', REPLACE(${flat("c.COLUMN_DEFAULT")}, '''', ''''''), '''') END,
         '', '', '',
         CONCAT(
           CASE WHEN c.EXTRA LIKE '%auto_increment%' THEN 'auto=1;' ELSE '' END,
           CASE WHEN c.EXTRA LIKE '%STORED GENERATED%' OR c.EXTRA LIKE '%VIRTUAL GENERATED%' THEN 'calc=1;' ELSE '' END,
           CASE WHEN c.COLUMN_COMMENT <> '' THEN CONCAT('note=', ${flat("c.COLUMN_COMMENT")}) ELSE '' END
         )
  FROM information_schema.COLUMNS c
  JOIN information_schema.TABLES t
    ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE'
  WHERE ${colFilter}

  UNION ALL
  SELECT CASE WHEN tc.CONSTRAINT_TYPE = 'PRIMARY KEY' THEN 'pk' ELSE 'unique' END,
         kcu.TABLE_SCHEMA,
         kcu.TABLE_NAME,
         kcu.ORDINAL_POSITION,
         kcu.CONSTRAINT_NAME,
         kcu.COLUMN_NAME,
         '', '', '', '', '', ''
  FROM information_schema.TABLE_CONSTRAINTS tc
  JOIN information_schema.KEY_COLUMN_USAGE kcu
    ON kcu.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA
   AND kcu.TABLE_NAME = tc.TABLE_NAME
   AND kcu.CONSTRAINT_NAME = tc.CONSTRAINT_NAME
  WHERE tc.CONSTRAINT_TYPE IN ('PRIMARY KEY', 'UNIQUE') AND ${kcuFilter}

  UNION ALL
  SELECT 'index',
         st.TABLE_SCHEMA,
         st.TABLE_NAME,
         st.SEQ_IN_INDEX,
         st.INDEX_NAME,
         st.COLUMN_NAME,
         '', '', '', '', '',
         CASE WHEN st.NON_UNIQUE = 0 THEN 'unique=1' ELSE '' END
  FROM information_schema.STATISTICS st
  WHERE st.INDEX_NAME <> 'PRIMARY'
    AND NOT EXISTS (
      SELECT 1 FROM information_schema.TABLE_CONSTRAINTS tc
      WHERE tc.CONSTRAINT_SCHEMA = st.TABLE_SCHEMA
        AND tc.TABLE_NAME = st.TABLE_NAME
        AND tc.CONSTRAINT_NAME = st.INDEX_NAME
        AND tc.CONSTRAINT_TYPE IN ('PRIMARY KEY', 'UNIQUE')
    )
    AND ${stFilter}

  UNION ALL
  SELECT 'fk',
         kcu.TABLE_SCHEMA,
         kcu.TABLE_NAME,
         kcu.ORDINAL_POSITION,
         kcu.CONSTRAINT_NAME,
         kcu.COLUMN_NAME,
         '', '',
         kcu.REFERENCED_TABLE_SCHEMA,
         kcu.REFERENCED_TABLE_NAME,
         kcu.REFERENCED_COLUMN_NAME,
         CONCAT('onDelete=', ${action("rc.DELETE_RULE")}, ';onUpdate=', ${action("rc.UPDATE_RULE")})
  FROM information_schema.KEY_COLUMN_USAGE kcu
  JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
    ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
   AND rc.TABLE_NAME = kcu.TABLE_NAME
   AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
  WHERE kcu.REFERENCED_TABLE_NAME IS NOT NULL AND ${kcuFilter}
)
SELECT COUNT(*) OVER () AS total,
       kind, schema_name, table_name, ordinal, item_name, type_text, nullable, default_text, ref_schema, ref_table, ref_item, extra
FROM meta
ORDER BY kind, schema_name, table_name, ordinal, item_name;`;
  }

  function build(dialect, schemas = "") {
    if (dialect === "mssql") return mssqlSql(schemas);
    if (dialect === "mysql") return mysqlSql(schemas);
    return postgresSql(schemas);
  }

  return { COLS, DIALECTS, build, parseSchemas, sqlLiteral };
})();
if (typeof module !== "undefined") module.exports = { DbMetaQueries };

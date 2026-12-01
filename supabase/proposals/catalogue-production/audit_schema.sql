-- READ ONLY. Names and structural hashes only; no row content, routine bodies,
-- policy expressions, roles' credentials or migration script bodies are returned.
WITH scope AS (
 SELECT oid,nspname FROM pg_namespace
 WHERE nspname='public' OR nspname LIKE 'novlearn_%'
), relations AS (
 SELECT c.*,n.nspname FROM pg_class c JOIN scope n ON n.oid=c.relnamespace
 WHERE relkind IN ('r','p','v','m','S')
), objects AS (
 SELECT 'relation' kind,format('%I.%I',r.nspname,r.relname) identity,
   jsonb_build_array(relkind,relrowsecurity,relforcerowsecurity,relreplident,pg_get_userbyid(relowner),relacl,
    CASE WHEN relkind IN ('v','m') THEN pg_get_viewdef(r.oid) END,
    (SELECT to_jsonb(s)-'seqrelid' FROM pg_sequence s WHERE s.seqrelid=r.oid),
    (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,
       a.attgenerated,a.attacl,pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum)
     FROM pg_attribute a LEFT JOIN pg_attrdef d ON (d.adrelid,d.adnum)=(a.attrelid,a.attnum)
     WHERE a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped)) definition
 FROM relations r
 UNION ALL
 SELECT 'constraint',format('%I.%I.%I',r.nspname,r.relname,c.conname),
   jsonb_build_array(pg_get_constraintdef(c.oid),c.convalidated)
 FROM pg_constraint c JOIN relations r ON r.oid=c.conrelid
 UNION ALL
 SELECT 'index',format('%I.%I',r.nspname,i.relname),jsonb_build_array(pg_get_indexdef(x.indexrelid),x.indisvalid)
 FROM pg_index x JOIN relations r ON r.oid=x.indrelid JOIN pg_class i ON i.oid=x.indexrelid
 UNION ALL
 SELECT 'trigger',format('%I.%I.%I',r.nspname,r.relname,t.tgname),jsonb_build_array(pg_get_triggerdef(t.oid),t.tgenabled)
 FROM pg_trigger t JOIN relations r ON r.oid=t.tgrelid WHERE NOT t.tgisinternal
 UNION ALL
 SELECT 'policy',format('%I.%I.%I',schemaname,tablename,policyname),to_jsonb(p)
 FROM pg_policies p JOIN scope n ON n.nspname=p.schemaname
 UNION ALL
 SELECT 'routine',format('%I.%I(%s)',n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)),
   jsonb_build_array(pg_get_functiondef(p.oid),pg_get_userbyid(p.proowner),p.proacl)
 FROM pg_proc p JOIN scope n ON n.oid=p.pronamespace WHERE p.prokind IN ('f','p')
 UNION ALL
 SELECT 'type',format('%I.%I',n.nspname,t.typname),
   jsonb_build_array(t.typtype,format_type(t.typbasetype,t.typtypmod),t.typnotnull,t.typdefault,t.typacl,
    (SELECT jsonb_agg(enumlabel ORDER BY enumsortorder) FROM pg_enum e WHERE e.enumtypid=t.oid))
 FROM pg_type t JOIN scope n ON n.oid=t.typnamespace WHERE t.typtype IN ('d','e','c','r','m')
 UNION ALL
 SELECT 'schema',n.nspname,jsonb_build_array(pg_get_userbyid(nspowner),nspacl)
 FROM pg_namespace n JOIN scope s ON s.oid=n.oid
 UNION ALL
 SELECT 'default_acl',format('%s:%s:%s',pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype),
   to_jsonb(defaclacl) FROM pg_default_acl d LEFT JOIN scope n ON n.oid=d.defaclnamespace
 WHERE d.defaclnamespace=0 OR n.oid IS NOT NULL
 UNION ALL
 SELECT 'publication',pubname,jsonb_build_array(puballtables,pubinsert,pubupdate,pubdelete,pubtruncate,pubviaroot,
   (SELECT jsonb_agg(to_jsonb(t) ORDER BY schemaname,tablename) FROM pg_publication_tables t WHERE t.pubname=p.pubname))
 FROM pg_publication p
 UNION ALL
 SELECT 'migration',version,jsonb_build_array(name) FROM supabase_migrations.schema_migrations
)
SELECT kind,identity,encode(sha256(convert_to(definition::text,'UTF8')),'hex') fingerprint
FROM objects ORDER BY kind COLLATE "C",identity COLLATE "C";

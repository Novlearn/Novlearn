-- Run only during the approved cutover, after the new readers have passed
-- rehearsal. Keep content and the revoked RPC in place for controlled rollback.
BEGIN;
SET LOCAL lock_timeout='5s';
SELECT pg_advisory_xact_lock(hashtextextended('novlearn-catalogue-sync-v1',0));

DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM novlearn_catalog_sync.runtime WHERE singleton AND environment='production')
    OR NOT EXISTS (SELECT FROM novlearn_admin_private.catalogue_bootstrap_receipts WHERE phase='full')
    OR EXISTS (SELECT FROM public.exercises WHERE admin_archived_at IS NULL AND (catalog_id IS NULL OR active_version_id IS NULL)) THEN
   RAISE EXCEPTION 'Full Production bootstrap required before reader cutover';
 END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public.get_random_exercise(text,text) FROM PUBLIC,anon,authenticated;
REVOKE SELECT ON public.exercises FROM PUBLIC,anon,authenticated;
REVOKE SELECT (content) ON public.exercises FROM PUBLIC,anon,authenticated;
GRANT SELECT (id,created_at,title,chapter,difficulty,competences,app_title,"Is_Flash","Need_Calculator",catalog_id,active_version_id,admin_archived_at)
 ON public.exercises TO anon,authenticated;

DO $$
DECLARE reader text;
BEGIN
 FOREACH reader IN ARRAY ARRAY['anon','authenticated'] LOOP
   IF has_column_privilege(reader,'public.exercises','content','SELECT')
      OR has_function_privilege(reader,'public.get_random_exercise(text,text)','EXECUTE') THEN
     RAISE EXCEPTION 'A legacy reader still has inherited access';
   END IF;
 END LOOP;
END $$;

UPDATE novlearn_catalog_sync.runtime SET enforce_production_sync=true
 WHERE singleton AND environment='production';
COMMIT;

-- Separate post-cutover proposal. Do not execute until older callers, including
-- Admin and rollback releases, are verified retired and legacy RPCs reconciled.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.exercises IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM novlearn_catalog_sync.runtime WHERE singleton AND environment='production')
    OR EXISTS (
      SELECT FROM public.exercises e
      LEFT JOIN public.exercise_versions v ON v.id=e.active_version_id AND v.exercise_id=e.id
      WHERE e.admin_archived_at IS NULL
        AND (e.catalog_id IS NULL OR e.active_version_id IS NULL
          OR v.editorial_status IS DISTINCT FROM 'published'
          OR e.synced_fingerprint_sha256 IS NULL)
    )
    OR to_regprocedure('public.get_random_exercise(text,text)') IS NOT NULL THEN
   RAISE EXCEPTION 'Legacy content retirement preconditions not met';
 END IF;
END $$;
ALTER TABLE public.exercises DROP COLUMN content RESTRICT;
COMMIT;

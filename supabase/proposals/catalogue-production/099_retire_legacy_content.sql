-- Separate post-cutover proposal. Do not execute until older callers, including
-- Admin and rollback releases, are verified retired and legacy RPCs reconciled.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.exercises IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM novlearn_catalog_sync.runtime WHERE singleton AND environment='production' AND enforce_production_sync)
    OR EXISTS (SELECT FROM public.exercises WHERE admin_archived_at IS NULL AND active_version_id IS NULL)
    OR to_regprocedure('public.get_random_exercise(text,text)') IS NOT NULL THEN
   RAISE EXCEPTION 'Legacy content retirement preconditions not met';
 END IF;
END $$;
ALTER TABLE public.exercises DROP COLUMN content RESTRICT;
COMMIT;

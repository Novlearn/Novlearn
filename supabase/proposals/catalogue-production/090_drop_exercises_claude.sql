-- Production-only, separate approval and maintenance window. No dedicated export.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.exercises_claude IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.exercises_claude)<>217 THEN
   RAISE EXCEPTION 'exercises_claude changed since audit; review before dropping';
 END IF;
 IF EXISTS (SELECT FROM pg_proc WHERE prokind IN ('f','p') AND prosrc ILIKE '%exercises_claude%') THEN
   RAISE EXCEPTION 'Stored routine may consume exercises_claude or its sequence';
 END IF;
END $$;
DROP TABLE public.exercises_claude RESTRICT;
-- An unowned legacy sequence survives the table drop; a shared sequence fails
-- RESTRICT and rolls back the whole transaction. An owned sequence may be gone.
DROP SEQUENCE IF EXISTS public.exercises_claude_id_seq RESTRICT;
COMMIT;

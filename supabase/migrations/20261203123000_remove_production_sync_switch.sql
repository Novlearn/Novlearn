-- Production catalogue readers are strict by default; remove the runtime switch.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.novlearn_catalog_reader_allows(
  uuid,
  uuid,
  timestamptz
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE
    WHEN public.novlearn_catalog_is_staging() THEN
      $3 IS NULL
      AND $1 IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.exercises AS exercise
        JOIN public.exercise_versions AS version
          ON version.exercise_id = exercise.id
        WHERE exercise.catalog_id = $1
          AND exercise.admin_archived_at IS NULL
          AND version.editorial_status IN ('ready', 'published')
      )
    ELSE
      $1 IS NOT NULL
      AND $2 IS NOT NULL
      AND $3 IS NULL
      AND EXISTS (
        SELECT 1
        FROM public.exercise_versions AS version
        WHERE version.id = $2
          AND version.editorial_status = 'published'
      )
  END
$$;

CREATE OR REPLACE FUNCTION public.novlearn_catalog_item_reader_allows(
  text,
  timestamptz,
  text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE
    WHEN public.novlearn_catalog_is_staging() THEN true
    ELSE $1 = 'published'
      AND $2 IS NULL
      AND $3 IS NOT NULL
  END
$$;

ALTER TABLE novlearn_catalog_sync.runtime
  DROP COLUMN IF EXISTS enforce_production_sync;

COMMIT;

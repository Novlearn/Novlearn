-- Production catalogue readers are strict by default; remove the runtime switch.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.novlearn_catalog_reader_allows(
  p_catalog_id uuid,
  p_active_version_id uuid,
  p_archived_at timestamptz
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE
    WHEN public.novlearn_catalog_is_staging() THEN
      p_archived_at IS NULL
      AND p_catalog_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.exercises AS exercise
        JOIN public.exercise_versions AS version
          ON version.exercise_id = exercise.id
        WHERE exercise.catalog_id = p_catalog_id
          AND exercise.admin_archived_at IS NULL
          AND version.editorial_status IN ('ready', 'published')
      )
    ELSE
      p_catalog_id IS NOT NULL
      AND p_active_version_id IS NOT NULL
      AND p_archived_at IS NULL
      AND EXISTS (
        SELECT 1
        FROM public.exercise_versions AS version
        WHERE version.id = p_active_version_id
          AND version.editorial_status = 'published'
      )
  END
$$;

CREATE OR REPLACE FUNCTION public.novlearn_catalog_item_reader_allows(
  p_status text,
  p_archived_at timestamptz,
  p_synced_fingerprint text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE
    WHEN public.novlearn_catalog_is_staging() THEN true
    ELSE p_status = 'published'
      AND p_archived_at IS NULL
      AND p_synced_fingerprint IS NOT NULL
  END
$$;

ALTER TABLE novlearn_catalog_sync.runtime
  DROP COLUMN IF EXISTS enforce_production_sync;

COMMIT;

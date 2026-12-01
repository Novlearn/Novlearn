-- Operator-only bootstrap, installed after 006 and the canonical target.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- Preserve the audited original UUID and publication date only on the explicit
-- postgres bootstrap path. The ordinary publication writer stays unchanged.
DO $$
DECLARE body text := pg_get_functiondef('public.manage_exercise_version()'::regprocedure);
        admission text := 'current_user NOT IN (''novlearn_publication_writer'',''novlearn_catalogue_sync_writer'')';
        stamp text := 'NEW.published_at:=clock_timestamp();NEW.updated_at:=clock_timestamp();RETURN NEW;';
BEGIN
 IF strpos(body, admission)=0 OR strpos(body, stamp)=0 THEN
   RAISE EXCEPTION 'Unexpected canonical version trigger; reconcile before bootstrap';
 END IF;
 EXECUTE replace(replace(body, admission,
   '(' || admission || ' AND NOT (current_user=''postgres'' AND current_setting(''novlearn_catalog_sync.bootstrap'',true) IS NOT DISTINCT FROM ''on''))'),
   stamp, 'IF current_user<>''postgres'' THEN NEW.published_at:=clock_timestamp(); END IF; NEW.updated_at:=clock_timestamp();RETURN NEW;');
END $$;

DO $$ BEGIN
 UPDATE novlearn_admin_private.publication_runtime
 SET engine_archive_sha256='3068549e521d1f643ced8564e94ad645dbccace22a9ec173c912530af3766028'
 WHERE singleton AND NOT enabled
   AND engine_archive_sha256='6d1d52f38297d6f91be0eaa4aea57eb63f61973eae4cc83d86fd0aa6651dd85a';
 IF NOT FOUND THEN RAISE EXCEPTION 'Unexpected historical publication runtime'; END IF;
END $$;

CREATE TABLE novlearn_admin_private.catalogue_bootstrap_receipts (
 phase text PRIMARY KEY CHECK (phase IN ('pilot','full')),
 manifest_sha256 text NOT NULL,
 exercises integer NOT NULL,
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE novlearn_admin_private.catalogue_bootstrap_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON novlearn_admin_private.catalogue_bootstrap_receipts FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION novlearn_admin_private.apply_catalogue_bootstrap(
 manifest jsonb, expected_sha256 text, phase text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
 actual_sha256 text := encode(sha256(convert_to(manifest::text,'UTF8')),'hex');
 item jsonb; version jsonb; header jsonb; saved public.exercise_versions; parent public.exercises;
 prior novlearn_admin_private.catalogue_bootstrap_receipts; kind text; relation_name text; updated_count bigint;
 exercise_count integer := 0; exercise_items jsonb; references_count integer; chapter_name text;
BEGIN
 IF current_user<>'postgres' OR phase IS NULL OR phase NOT IN ('pilot','full')
    OR actual_sha256 IS DISTINCT FROM expected_sha256
    OR manifest->>'format' IS DISTINCT FROM 'novlearn-bootstrap-v1'
    OR manifest->>'engineArchive' IS DISTINCT FROM '3068549e521d1f643ced8564e94ad645dbccace22a9ec173c912530af3766028'
    OR jsonb_typeof(manifest->'items') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'Explicit qualified bootstrap manifest required';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('novlearn-catalogue-sync-v1',0));
 IF NOT EXISTS (SELECT FROM novlearn_catalog_sync.runtime WHERE singleton AND environment='production' AND NOT enforce_production_sync) THEN
   RAISE EXCEPTION 'Catalogue bootstrap requires the inactive Production runtime';
 END IF;
 IF EXISTS (SELECT FROM novlearn_admin_private.catalogue_bootstrap_receipts r WHERE r.manifest_sha256<>actual_sha256) THEN
   RAISE EXCEPTION 'Conflicting bootstrap manifest';
 END IF;
 SELECT * INTO prior FROM novlearn_admin_private.catalogue_bootstrap_receipts r WHERE r.phase=apply_catalogue_bootstrap.phase;
 IF FOUND THEN RETURN to_jsonb(prior); END IF;
 IF phase='full' AND NOT EXISTS (SELECT FROM novlearn_admin_private.catalogue_bootstrap_receipts r WHERE r.phase='pilot') THEN
   RAISE EXCEPTION 'Apply and verify the pilot first';
 END IF;

 -- Serialize with catalogue edits while checking all historical anchors.
 LOCK TABLE public.chapters,public.competences,public.flashcards,public.exercises,public.exercise_versions
   IN SHARE ROW EXCLUSIVE MODE;
 SELECT jsonb_agg(x ORDER BY (x->>'productionId')::bigint) INTO exercise_items
 FROM jsonb_array_elements(manifest->'items') x WHERE x->>'kind'='exercise';
 SELECT count(*) INTO references_count FROM jsonb_array_elements(manifest->'items') x WHERE x->>'kind'<>'exercise';
 IF jsonb_array_length(exercise_items) IS DISTINCT FROM (SELECT count(*)::integer FROM public.exercises)
    OR references_count<>(SELECT count(*) FROM public.chapters)+(SELECT count(*) FROM public.competences)+(SELECT count(*) FROM public.flashcards) THEN
   RAISE EXCEPTION 'Manifest does not cover the historical scope';
 END IF;

 -- Retain the canonical binder and its per-row identity/legacy hash checks.
 -- The pilot and full phases share the same manifest. A bound pilot exercise
 -- already has its header refreshed, so check its immutable snapshot below.
 PERFORM novlearn_admin_private.bind_historical_catalogue(jsonb_build_object(
   'approved', true,'reviewer',manifest->>'reviewer','sourceProject',manifest->>'sourceProject',
   'targetProject',manifest->>'targetProject','items',(
     SELECT jsonb_agg(x) FROM jsonb_array_elements(manifest->'items') x
     WHERE (x->>'kind'<>'exercise' OR phase='full' OR x=exercise_items->0)
       AND NOT (phase='full' AND x=exercise_items->0)
   )
 ));

 FOR item IN SELECT value FROM jsonb_array_elements(manifest->'items') WHERE value->>'kind'<>'exercise' LOOP
   kind := item->>'kind';
   relation_name := CASE kind WHEN 'chapter' THEN 'chapters' WHEN 'competence' THEN 'competences' WHEN 'flashcard' THEN 'flashcards' END;
   PERFORM set_config('novlearn_catalog_sync.sync_item',item->>'stagingCatalogId',true);
   EXECUTE format('UPDATE public.%I SET editorial_status=''published'', synced_fingerprint_sha256=$1,
     synced_at=coalesce(synced_at,now()) WHERE id::text=$2 AND catalog_id=$3 AND admin_archived_at IS NULL',relation_name)
     USING item->>'historicalFingerprint',item->>'productionId',(item->>'stagingCatalogId')::uuid;
   GET DIAGNOSTICS updated_count = ROW_COUNT;
   PERFORM set_config('novlearn_catalog_sync.sync_item','',true);
   IF updated_count<>1 THEN RAISE EXCEPTION 'Missing or archived taxonomy row'; END IF;
   IF NOT EXISTS (
     SELECT FROM jsonb_array_elements(manifest->'items') c
     WHERE c->>'kind'='chapter' AND c->>'productionId'=item->>'chapterId'
   ) AND (kind='competence' OR (kind='flashcard' AND item->>'chapterId' IS NOT NULL)) THEN
     RAISE EXCEPTION 'Missing taxonomy chapter dependency';
   END IF;
 END LOOP;

 FOR item IN SELECT value FROM jsonb_array_elements(exercise_items) WHERE phase='full' OR value=exercise_items->0 LOOP
   version := item->'version';
   SELECT * INTO STRICT parent FROM public.exercises WHERE id=(item->>'productionId')::bigint;
   IF parent.catalog_id IS DISTINCT FROM (item->>'stagingCatalogId')::uuid OR parent.admin_archived_at IS NOT NULL
      OR NOT EXISTS (SELECT FROM novlearn_admin_private.historical_exercise_snapshots s
                     WHERE s.exercise_id=parent.id AND s.fingerprint=item->>'historicalFingerprint')
      OR version->>'status' IS DISTINCT FROM 'published'
      OR version->>'engineContract' IS DISTINCT FROM 'schema-5;engine-0.1.0'
      OR version->>'generationVersion' IS DISTINCT FROM 'mulberry32-rejection-v1'
      OR version->>'canonicalizationVersion' IS DISTINCT FROM 'pg-jsonb-text-v1'
      OR version->>'revision' IS DISTINCT FROM '1'
      OR version->'attributionEmpty' IS DISTINCT FROM 'true'::jsonb
      OR version->>'definitionSha256' IS DISTINCT FROM encode(sha256(convert_to((version->'definition')::text,'UTF8')),'hex')
      OR version->>'definitionSha256' IS DISTINCT FROM version->>'legacyDefinitionSha256' THEN
     RAISE EXCEPTION 'Exercise provenance, definition or attribution does not match';
   END IF;
   SELECT c.name INTO chapter_name FROM public.chapters c
   WHERE c.id::text=version->'definition'#>>'{catalogue,chapter}'
      AND c.catalog_id IS NOT NULL AND c.admin_archived_at IS NULL;
   IF chapter_name IS NULL
      OR EXISTS (SELECT FROM jsonb_array_elements_text(version->'definition'#>'{catalogue,skills}') s
                 WHERE NOT EXISTS (SELECT FROM public.competences c WHERE c.id=s AND c.catalog_id IS NOT NULL AND c.admin_archived_at IS NULL)) THEN
     RAISE EXCEPTION 'Missing exercise catalogue dependency';
   END IF;

   SELECT * INTO saved FROM public.exercise_versions WHERE exercise_id=parent.id AND revision=1;
   IF FOUND THEN
     IF saved.id IS DISTINCT FROM (version->>'id')::uuid OR saved.definition_sha256 IS DISTINCT FROM version->>'definitionSha256'
       OR saved.editorial_status<>'published' OR saved.publication_origin<>'transfer'
       OR parent.active_version_id IS DISTINCT FROM saved.id THEN
       RAISE EXCEPTION 'Conflicting version or active pointer';
     END IF;
   ELSE
     IF parent.active_version_id IS NOT NULL OR EXISTS (SELECT FROM public.exercise_versions WHERE exercise_id=parent.id AND revision>0) THEN
       RAISE EXCEPTION 'Unexpected version history';
     END IF;
     PERFORM set_config('novlearn_catalog_sync.bootstrap','on',true);
     INSERT INTO public.exercise_versions(id,exercise_id,revision,definition,engine_contract,generation_version,
       canonicalization_version,definition_sha256,approval_fingerprint_sha256,editorial_status,publication_origin,created_at,published_at)
     VALUES ((version->>'id')::uuid,parent.id,1,version->'definition',version->>'engineContract',
       version->>'generationVersion',version->>'canonicalizationVersion',version->>'definitionSha256',repeat('0',64),
       'published','transfer',(version->>'createdAt')::timestamptz,(version->>'publishedAt')::timestamptz)
     RETURNING * INTO saved;
     PERFORM set_config('novlearn_catalog_sync.bootstrap','off',true);
     -- Resolve the matching chapter ID for the legacy header only. The stored
     -- definition and its hash are never normalized to the chapter name.
     header := novlearn_admin_private.publication_header(
       jsonb_set(saved.definition,'{catalogue,chapter}',to_jsonb(chapter_name)));
     UPDATE public.exercises SET active_version_id=saved.id,title=header->>'title',chapter=header->>'chapter',
       difficulty=header->>'difficulty',competences=ARRAY(SELECT jsonb_array_elements_text(header->'competences')),
       app_title=header->>'app_title',"Is_Flash"=(header->>'Is_Flash')::boolean,
       "Need_Calculator"=(header->>'Need_Calculator')::boolean,
       synced_fingerprint_sha256=saved.definition_sha256,synced_at=now() WHERE id=parent.id;
   END IF;
   exercise_count := exercise_count+1;
 END LOOP;
 INSERT INTO novlearn_admin_private.catalogue_bootstrap_receipts VALUES (phase,actual_sha256,exercise_count)
 RETURNING * INTO prior;
 RETURN to_jsonb(prior);
END $$;
REVOKE ALL ON FUNCTION novlearn_admin_private.apply_catalogue_bootstrap(jsonb,text,text)
 FROM PUBLIC,anon,authenticated,service_role;
COMMIT;

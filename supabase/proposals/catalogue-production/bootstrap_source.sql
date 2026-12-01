-- READ ONLY. Returns private editorial definitions; redirect to a protected file,
-- never run this query in a console with shared output or query-result logging.
WITH active AS (
 SELECT e.id, e.catalog_id, v, v.definition#>'{extensions,legacy,original}' AS original,
        i.original_sha256, i.definition_sha256 AS legacy_definition_sha256
 FROM public.exercises e
 JOIN public.exercise_versions v ON (v.exercise_id,v.id)=(e.id,e.active_version_id)
 LEFT JOIN novlearn_admin_private.engine_legacy_imports i ON i.exercise_id=e.id
   AND i.project_ref='tksvbkvfusrnxulpahky'
 WHERE e.admin_archived_at IS NULL AND v.editorial_status='published'
), items AS (
 SELECT 'exercise' kind, id::text local_id, catalog_id, NULL::uuid chapter_id,
   jsonb_build_object('content',original->'content','title',original->'title','chapter',original->'chapter',
    'difficulty',original->'difficulty','competences',original->'competences','competence_id',original->'competence_id',
    'app_title',original->'app_title','Is_Flash',original->'Is_Flash','Need_Calculator',original->'Need_Calculator') projection,
   jsonb_build_object('id',(v).id,'revision',(v).revision,'definition',(v).definition,'status',(v).editorial_status,
    'createdAt',(v).created_at,'publishedAt',(v).published_at,'definitionSha256',(v).definition_sha256,
    'legacyDefinitionSha256',legacy_definition_sha256,'engineContract',(v).engine_contract,
    'generationVersion',(v).generation_version,'canonicalizationVersion',(v).canonicalization_version,
    'attributionEmpty',((v).created_by IS NULL AND (v).updated_by IS NULL AND (v).approved_by IS NULL
      AND (v).ready_by IS NULL AND (v).approved_at IS NULL AND (v).ready_at IS NULL
      AND (v).approved_fingerprint_sha256 IS NULL AND (v).ready_fingerprint_sha256 IS NULL),
    'originalVerified',(original->>'id'=id::text AND original_sha256=encode(sha256(convert_to(original::text,'UTF8')),'hex'))) version
 FROM active
 UNION ALL
 SELECT 'chapter',id::text,catalog_id,NULL,jsonb_build_object('name',name,'aliases',aliases,'emoji',emoji,'order_index',order_index),NULL
 FROM public.chapters WHERE admin_archived_at IS NULL
 UNION ALL
 SELECT 'competence',id,catalog_id,chapter_id,jsonb_build_object('chapter_id',chapter_id,'name',name,'max_points',max_points),NULL
 FROM public.competences WHERE admin_archived_at IS NULL
 UNION ALL
 SELECT 'flashcard',f.id::text,f.catalog_id,(SELECT c.id FROM public.chapters c WHERE c.name=f.chapter AND c.admin_archived_at IS NULL),
   jsonb_build_object('chapter',f.chapter,'question',f.question,'answer',f.answer),NULL
 FROM public.flashcards f WHERE f.admin_archived_at IS NULL
)
SELECT jsonb_build_object('kind',kind,'productionId',local_id,'originalId',local_id,'stagingCatalogId',catalog_id,
 'chapterId',chapter_id,'historicalFingerprint',encode(sha256(convert_to(projection::text,'UTF8')),'hex'),
 'version',version) AS item
FROM items ORDER BY kind COLLATE "C",local_id COLLATE "C";

-- READ ONLY. Only hashes and catalogue primary keys; no activity or Auth rows.
WITH items AS (
 SELECT 'exercise' kind,id::text local_id,
   jsonb_build_object('content',content,'title',title,'chapter',chapter,'difficulty',difficulty,
   'competences',competences,'competence_id',NULL,'app_title',app_title,'Is_Flash',"Is_Flash",'Need_Calculator',"Need_Calculator") projection
 FROM public.exercises
 UNION ALL
 SELECT 'chapter',id::text,jsonb_build_object('name',name,'aliases',aliases,'emoji',emoji,'order_index',order_index)
 FROM public.chapters
 UNION ALL
 SELECT 'competence',id,jsonb_build_object('chapter_id',chapter_id,'name',name,'max_points',max_points) FROM public.competences
 UNION ALL
 SELECT 'flashcard',id::text,jsonb_build_object('chapter',chapter,'question',question,'answer',answer) FROM public.flashcards
)
SELECT kind,local_id,encode(sha256(convert_to(projection::text,'UTF8')),'hex') fingerprint
FROM items ORDER BY kind COLLATE "C",local_id COLLATE "C";

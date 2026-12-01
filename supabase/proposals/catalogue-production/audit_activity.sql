-- psql, read-only snapshot before traffic reopens. Returns only counts and
-- stable hashes; excludes only the two additive nullable activity references.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL timezone='UTC';
SELECT format(
 'SELECT %L AS relation, count(*) AS rows,
    encode(sha256(convert_to(coalesce(string_agg(h, '''' ORDER BY h), ''''), ''UTF8'')), ''hex'') AS fingerprint
  FROM (SELECT encode(sha256(convert_to((to_jsonb(t)-%L)::text, ''UTF8'')), ''hex'') AS h FROM %I.%I t) r;',
 schema_name||'.'||table_name,ignored_column,schema_name,table_name)
FROM (VALUES
 ('auth','users',''),
 ('public','profiles',''),
 ('public','friends',''),
 ('public','friend_requests',''),
 ('public','friend_codes',''),
 ('public','exercise_attempts','exercise_version_id'),
 ('public','duels',''),
 ('public','duel_attempts','duel_exercise_instance_id'),
 ('public','user_competence_scores',''),
 ('public','user_progress',''),
 ('public','user_stats',''),
 ('public','user_weekly_rewards',''),
 ('public','monthly_scores',''),
 ('public','leaderboard_snapshots',''),
 ('public','ds',''),
 ('public','ds_competence_scores',''),
 ('public','feedbacks',''),
 ('novlearn_admin_api','feedback_review_audit','')
) AS scope(schema_name,table_name,ignored_column)
ORDER BY schema_name,table_name
\gexec
COMMIT;

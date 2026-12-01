import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import pg from 'pg';
import { loadEngine, prepareManifest } from '../../scripts/prepare-production-catalogue.mjs';

const root = new URL('../../', import.meta.url);
const proposals = 'supabase/proposals/catalogue-production/';
const file = path => readFile(new URL(path, root), 'utf8');
async function openTestDatabase() {
  const dsn = process.env.NOVLEARN_BOOTSTRAP_TEST_DSN;
  if (!dsn) return new PGlite({ extensions: { pgcrypto } });
  const url = new URL(dsn);
  if (url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1' ||
      !/^\/novlearn_bootstrap_test_[a-z0-9]+$/.test(url.pathname) || url.search || url.hash) {
    throw new Error('Expected a dedicated loopback PostgreSQL test database');
  }
  const client = new pg.Client({ connectionString: dsn });
  await client.connect();
  const executor = {
    exec: sql => client.query(sql),
    query: (sql, params) => client.query(sql, params),
    close: () => client.end(),
  };
  const { rows } = await client.query(`
    SELECT to_regnamespace('auth') IS NULL AND to_regclass('public.exercises') IS NULL
      AND current_user='postgres' AS eligible`);
  if (!rows[0].eligible) {
    await client.end();
    throw new Error('Expected an empty database owned by the test operator');
  }
  return executor;
}

const db = await openTestDatabase();
const sha = async value => (await db.query(
  "SELECT encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex') digest", [JSON.stringify(value)],
)).rows[0].digest;
const apply = async (manifest, phase, digest) => (await db.query(
  'SELECT novlearn_admin_private.apply_catalogue_bootstrap($1,$2,$3) receipt',
  [manifest, digest ?? await sha(manifest), phase],
)).rows[0].receipt;
const one = async sql => Object.values((await db.query(sql)).rows[0])[0];
const engine = await loadEngine();

try {
  await db.exec(`DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role BYPASSRLS; END IF;
  END $$;`);
  for (const fixture of ['production_historical','production_historical_statistics','production_historical_readers']) {
    await db.exec(await file(`supabase/tests/fixtures/${fixture}.sql`));
  }
  await db.exec(`
    INSERT INTO auth.users VALUES ('10000000-0000-4000-8000-000000000001');
    INSERT INTO profiles(id,email,first_name,birth_date) VALUES
      ('10000000-0000-4000-8000-000000000001','fixture@example.invalid','Fixture','2000-01-01');
    INSERT INTO chapters(name,order_index) SELECT 'Fixture '||i,i FROM generate_series(1,8) i;
    INSERT INTO competences(id,chapter_id,name)
      SELECT 's'||i,(SELECT id FROM chapters WHERE order_index=1),'Skill '||i FROM generate_series(1,28) i;
    INSERT INTO flashcards(chapter,question,answer)
      SELECT CASE WHEN i<=25 THEN 'Fixture 1' ELSE 'Unmatched '||i END,'Question','Answer' FROM generate_series(1,27) i;
    INSERT INTO exercises(title,chapter,difficulty,competences,content) SELECT
      'Legacy','Fixture 1','easy',ARRAY['legacy-unresolved'],'{"elements":[],"variables":[]}'::jsonb
      FROM generate_series(1,111);
    INSERT INTO exercise_attempts(user_id,exercise_id) VALUES
      ('10000000-0000-4000-8000-000000000001',1),('10000000-0000-4000-8000-000000000001',NULL);
    INSERT INTO user_competence_scores(user_id,competence_id) VALUES ('10000000-0000-4000-8000-000000000001','orphan');
    INSERT INTO duels(player1_id,exercise_id) VALUES ('10000000-0000-4000-8000-000000000001',1);
  `);
  const activity = () => one(`SELECT jsonb_build_array(
    (SELECT jsonb_agg(to_jsonb(a)-'exercise_version_id' ORDER BY id) FROM exercise_attempts a),
    (SELECT jsonb_agg(to_jsonb(d) ORDER BY id) FROM duels d),
    (SELECT jsonb_agg(to_jsonb(s) ORDER BY user_id,competence_id) FROM user_competence_scores s))`);
  const before = await activity();
  const baseline = (await db.query(await file(proposals+'bootstrap_target_baseline.sql'))).rows;
  const chapterId = await one('SELECT id FROM chapters WHERE order_index=1');
  const definition = JSON.parse(await file('frontend/__tests__/fixtures/engine-pilot-definition.json'));
  definition.catalogue.chapter = chapterId;
  definition.catalogue.skills = ['s1'];
  const versionHash = await sha(definition);
  const flashcards = new Set((await db.query("SELECT id FROM flashcards WHERE chapter='Fixture 1'")).rows.map(row => row.id));
  const rows = baseline.map(({ kind, local_id, fingerprint }) => ({
    item: {
      kind, productionId: local_id, originalId: local_id, stagingCatalogId: randomUUID(), historicalFingerprint: fingerprint,
      chapterId: kind === 'competence' || flashcards.has(local_id) ? chapterId : null,
      version: kind === 'exercise' ? {
        id: randomUUID(), status: 'published', revision: 1, definition, definitionSha256: versionHash,
        legacyDefinitionSha256: versionHash, originalVerified: true, attributionEmpty: true,
        createdAt: '2026-11-02T00:00:00Z', publishedAt: '2026-11-02T01:00:00Z',
        engineContract: 'schema-5;engine-0.1.0', generationVersion: 'mulberry32-rejection-v1',
        canonicalizationVersion: 'pg-jsonb-text-v1',
      } : null,
    },
  }));
  const manifest = prepareManifest(rows, baseline, 'synthetic review', engine);
  const changedRows = structuredClone(rows);
  changedRows.find(({item}) => item.kind==='exercise').item.version.status='ready';
  assert.throws(() => prepareManifest(changedRows, baseline, 'review', engine), /qualification/);
  assert.throws(() => prepareManifest(rows.slice(1), baseline, 'review', engine), /scope/);
  assert.throws(() => prepareManifest(rows, baseline, 'review', {
    ...engine, instantiateExercise: () => ({ ok: false }),
  }), /instantiation/);

  for (const filename of ['001_prepare.sql','002_bind.sql','003_runtime.sql']) await db.exec(await file(proposals+filename));
  await db.exec(await file('supabase/migrations/20261112123000_catalogue_sync_target.sql'));
  for (const filename of ['004_readers.sql','005_statistics.sql','006_legacy_readers.sql','007_bootstrap.sql']) {
    await db.exec(await file(proposals+filename));
  }
  assert.deepEqual(await one("SELECT get_random_exercise('Fixture 1','easy')::jsonb->'content'"), { elements: [], variables: [] });
  assert.equal(await one('SELECT count(*)::int FROM exercise_versions'),0);
  await assert.rejects(apply(manifest,'full'), /pilot/);
  await assert.rejects(apply(manifest,'pilot','0'.repeat(64)), /qualified/);

  const conflict = structuredClone(manifest);
  const exercises = conflict.items.filter(item => item.kind==='exercise');
  exercises[0].version.definitionSha256 = 'f'.repeat(64);
  await assert.rejects(apply(conflict,'pilot'), /provenance/);
  assert.equal(await one('SELECT count(catalog_id)::int FROM chapters'),0);
  assert.equal(await one('SELECT count(*)::int FROM novlearn_admin_private.catalogue_bootstrap_receipts'),0);

  await db.exec('BEGIN');
  const rolledBack = await apply(manifest,'pilot');
  assert.equal(rolledBack.exercises,1);
  await db.exec('ROLLBACK');
  assert.equal(await one('SELECT count(*)::int FROM exercise_versions'),0);
  assert.equal(await one('SELECT count(catalog_id)::int FROM chapters'),0);

  const pilot = await apply(manifest,'pilot');
  assert.equal(pilot.exercises,1);
  await db.exec("UPDATE exercises SET title='Concurrent edit' WHERE id=2");
  await assert.rejects(apply(manifest,'full'), /historical content changed/);
  assert.equal(await one('SELECT count(*)::int FROM exercise_versions'),1);
  await db.exec("UPDATE exercises SET title='Legacy' WHERE id=2");
  assert.equal((await apply(manifest,'full')).exercises,111);
  assert.deepEqual(await apply(manifest,'pilot'),pilot);
  assert.deepEqual(await apply(manifest,'full'),await apply(manifest,'full'));
  await assert.rejects(apply({...manifest,reviewer:'different'},'full'),/Conflicting/);
  assert.deepEqual(await activity(),before);
  assert.equal(await one("SELECT count(*)::int FROM flashcards WHERE chapter LIKE 'Unmatched %'"),2);
  assert.equal(await one('SELECT count(*)::int FROM exercise_attempts WHERE exercise_version_id IS NOT NULL'),0);
  assert.equal(await one("SELECT count(*)::int FROM exercise_versions WHERE revision=1 AND editorial_status='published'"),111);
  for (const item of manifest.items.filter(item => item.kind==='exercise')) {
    assert.equal((await db.query('SELECT active_version_id FROM exercises WHERE id=$1',[item.productionId])).rows[0].active_version_id,item.version.id);
  }
  await db.exec(await file(proposals+'008_cutover_readers.sql'));
  for (const role of ['anon','authenticated']) {
    await db.exec(`SET ROLE ${role}`);
    for (const name of ['exercise_versions','exercise_attempt_replay_artifacts','engine_exercise_sessions']) {
      await assert.rejects(db.query(`SELECT * FROM public.${name}`), /permission denied/);
    }
    assert.equal(await one('SELECT count(id)::int FROM public.exercises'),111);
    await assert.rejects(db.query('SELECT content FROM public.exercises'), /permission denied/);
    await assert.rejects(db.query("SELECT public.get_random_exercise('Fixture 1','easy')"), /permission denied/);
    await db.exec('RESET ROLE');
  }

  await db.exec(`
    CREATE SEQUENCE exercises_claude_id_seq;
    CREATE TABLE exercises_claude(id bigint DEFAULT nextval('exercises_claude_id_seq'));
    INSERT INTO exercises_claude SELECT i FROM generate_series(1,217) i;
    CREATE TABLE other_consumer(id bigint DEFAULT nextval('exercises_claude_id_seq'));
  `);
  const dropClaude = await file(proposals+'090_drop_exercises_claude.sql');
  await assert.rejects(db.exec(dropClaude), /depend/);
  await db.exec('ROLLBACK');
  assert.equal(await one('SELECT count(*)::int FROM exercises_claude'),217);
  await db.exec('DROP TABLE other_consumer');
  await db.exec(dropClaude);
  assert.equal(await one("SELECT to_regclass('public.exercises_claude_id_seq')"),null);
  await assert.rejects(db.exec(await file(proposals+'099_retire_legacy_content.sql')), /preconditions/);
  await db.exec('ROLLBACK');
  console.log('Production bootstrap: synthetic pilot, full scope, rollback, replay, activity, RLS, cutover and separate cleanup passed.');
} catch (error) {
  // Avoid dumping SQL parameters or definitions into CI logs.
  console.error('Production bootstrap rehearsal failed:', error.generatedMessage ? 'assertion failed' : error.message.split('\n')[0]);
  process.exitCode = 1;
} finally {
  await db.close();
}

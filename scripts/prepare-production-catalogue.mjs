import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

const root = new URL('../', import.meta.url);
const sqlRoot = new URL('supabase/proposals/catalogue-production/', root);
const counts = { exercise: 111, chapter: 8, competence: 28, flashcard: 27 };
const archive = '3068549e521d1f643ced8564e94ad645dbccace22a9ec173c912530af3766028';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sourceProject = 'tksvbkvfusrnxulpahky';
const targetProject = 'abwipnppcrghdhwriyjp';
const seeds = [0, 1, 42, 123, 4294967295];

function qualifyInstance(engine, definition, seed) {
  const official = engine.instantiateExercise(definition, { seed, instanceId: 'bootstrap-qualification' });
  if (!official.ok) {
    return official.diagnostics?.length ? official.diagnostics.map(({ code, path }) => ({ code, path })) : [{ code: 'instantiation-failed' }];
  }
  const projection = engine.projectPublicInstance(official.value);
  if (!projection || /"(?:expected|policy|definition|generation|extensions)"\s*:/.test(JSON.stringify(projection))) {
    return [{ code: 'unsafe-public-projection' }];
  }
  return [];
}

export async function loadEngine() {
  const vendor = new URL('frontend/vendor/', root);
  const release = JSON.parse(await readFile(new URL('engine-release-0.2.3.json', vendor), 'utf8'));
  const installed = new URL('frontend/node_modules/novlearn-exercise-engine/', root);
  if (release.archiveSha256 !== archive || hash(await readFile(new URL(release.archive, vendor))) !== archive) {
    throw new Error('Engine archive fingerprint mismatch');
  }
  for (const [file, digest] of Object.entries(release.files)) {
    if (hash(await readFile(new URL(file, installed))) !== digest) throw new Error('Installed Engine fingerprint mismatch');
  }
  return import(new URL('dist/index.js', installed));
}

async function readOnly(connectionString, file) {
  if (!connectionString) throw new Error('Missing read-only database connection');
  const db = new pg.Client({ connectionString, connectionTimeoutMillis: 10000 });
  await db.connect();
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await db.query("SET LOCAL statement_timeout='30s'; SET LOCAL timezone='UTC'");
    return (await db.query(await readFile(new URL(file, sqlRoot), 'utf8'))).rows;
  } finally {
    await db.end();
  }
}

export function prepareManifest(rows, baseline, reviewer, engine) {
  if (!reviewer?.trim()) throw new Error('A catalogue correspondence reviewer is required');
  const ids = new Set();
  const versionIds = new Set();
  const catalogueIds = new Set();
  const found = Object.fromEntries(Object.keys(counts).map(kind => [kind, 0]));
  const keyOf = (kind, id) => JSON.stringify([kind, id]);
  const target = new Map(baseline.map(row => [keyOf(row.kind, row.local_id), row.fingerprint]));
  const items = rows.map(({ item }) => {
    const { kind, productionId, stagingCatalogId, historicalFingerprint, version } = item;
    const key = keyOf(kind, productionId);
    if (!Object.hasOwn(counts, kind) || ids.has(key) || !stagingCatalogId || catalogueIds.has(stagingCatalogId)
        || historicalFingerprint !== target.get(key)) throw new Error('Catalogue correspondence diverged');
    ids.add(key);
    catalogueIds.add(stagingCatalogId);
    found[kind]++;
    if (kind === 'exercise') {
      if (!version?.originalVerified || !version.attributionEmpty || version.status !== 'published' || version.revision !== 1
          || !version.id || versionIds.has(version.id) || !version.publishedAt || !version.createdAt
          || version.definitionSha256 !== version.legacyDefinitionSha256
          || version.engineContract !== 'schema-5;engine-0.1.0'
          || version.generationVersion !== 'mulberry32-rejection-v1'
          || version.canonicalizationVersion !== 'pg-jsonb-text-v1'
          || !engine.validateDefinition(version.definition).ok) throw new Error('Published revision failed Engine or provenance qualification');
      versionIds.add(version.id);
    }
    return { ...item, approved: true, sourceProvenanceVerified: kind === 'exercise', evidence: 'matching audited legacy fingerprints' };
  });
  if (baseline.length !== items.length || Object.keys(counts).some(kind => counts[kind] !== found[kind])) {
    throw new Error('Catalogue scope diverged from the reviewed baseline');
  }
  const orphanCount = items.filter(item => item.kind === 'flashcard' && !item.chapterId).length;
  if (orphanCount !== 2 || items.some(item => {
    if (item.kind === 'exercise') {
      const catalogue = item.version.definition.catalogue;
      return !ids.has(keyOf('chapter', catalogue.chapter))
        || catalogue.skills.some(id => !ids.has(keyOf('competence', id)));
    }
    if (item.kind === 'competence' || item.chapterId) return !ids.has(keyOf('chapter', item.chapterId));
    return false;
  })) throw new Error('Catalogue dependencies diverged');
  for (const { version } of items.filter(item => item.kind === 'exercise')) {
    for (const seed of seeds) {
      if (qualifyInstance(engine, version.definition, seed).length) throw new Error('Published revision failed Engine instantiation or projection');
    }
  }
  return { format: 'novlearn-bootstrap-v1', engineArchive: archive, reviewer, sourceProject, targetProject, items };
}

async function main() {
  const engine = await loadEngine();
  const [rows, baseline] = await Promise.all([
    readOnly(process.env.NOVLEARN_STAGING_READONLY_DSN, 'bootstrap_source.sql'),
    readOnly(process.env.NOVLEARN_PRODUCTION_READONLY_DSN, 'bootstrap_target_baseline.sql'),
  ]);
  const manifest = prepareManifest(rows, baseline, process.env.NOVLEARN_CATALOGUE_REVIEWER, engine);
  const db = new PGlite();
  let sha256;
  try {
    const result = await db.query(`
      SELECT encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex') digest,
        NOT EXISTS (
          SELECT FROM jsonb_array_elements($1::jsonb->'items') x WHERE x->>'kind'='exercise'
            AND encode(sha256(convert_to((x->'version'->'definition')::text,'UTF8')),'hex')
                IS DISTINCT FROM x->'version'->>'definitionSha256'
        ) definitions_match`, [JSON.stringify(manifest)]);
    if (!result.rows[0].definitions_match) throw new Error('Definition fingerprint changed during serialization');
    sha256 = result.rows[0].digest;
  } finally {
    await db.close();
  }
  const folder = new URL('.local/', root);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  await writeFile(new URL('production-catalogue-bootstrap.private.json', folder),
    JSON.stringify({ sha256, manifest }), { flag: 'wx', mode: 0o600 });
  console.log('Private manifest generated: 111 published exercises, 8 chapters, 28 competences, 27 flashcards.');
}

// Private, diagnostic-only report. It cannot emit an import manifest or
// authorize an exercise even if it passes all five seeds.
async function diagnoseHistoricalCandidates() {
  const engine = await loadEngine();
  const local = new URL('.local/', root);
  const candidates = JSON.parse(await readFile(new URL('catalogue-production-historical-execution-candidates.json', local), 'utf8'));
  const failures = [];
  for (const { source_id, source_revision, source_version_id, definition } of candidates.items) {
    const diagnostics = seeds.flatMap(seed => qualifyInstance(engine, definition, seed).map(result => ({ seed, ...result })));
    if (diagnostics.length) failures.push({ exerciseId: source_id, revision: source_revision, versionId: source_version_id, diagnostics });
  }
  await writeFile(new URL('production-catalogue-engine-diagnostics.private.json', local),
    JSON.stringify({ engineArchive: archive, checked: candidates.items.length, failures }, null, 2),
    { flag: 'wx', mode: 0o600 });
  console.log(`Engine candidates: ${candidates.items.length - failures.length}/${candidates.items.length} qualified for instantiation and public projection; per-version diagnostics kept private.`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const diagnosticMode = args.length === 1 && args[0] === '--diagnose-historical';
  if (args.length && !diagnosticMode) throw new Error('Expected no argument or --diagnose-historical');
  const run = diagnosticMode ? diagnoseHistoricalCandidates : main;
  run().catch(() => {
    // Driver errors and Engine diagnostics may contain content or credentials.
    console.error(diagnosticMode
      ? 'Private report not written: check the local evidence, Engine and destination.'
      : 'Manifest not written: check read-only access, Engine, reviewer and audited scope.');
    process.exitCode = 1;
  });
}

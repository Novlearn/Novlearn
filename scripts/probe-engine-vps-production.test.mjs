import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ENGINE_ARTIFACT_SHA256 } from '../frontend/app/lib/engine/artifact.ts';
import { probeProductionEngine } from './probe-engine-vps-production.mjs';

const env = {
  NOVLEARN_ENGINE_ENABLED: 'true',
  ENGINE_URL: 'http://127.0.0.1:3152/run',
  ENGINE_TOKEN: 'a'.repeat(64),
  EXPECTED_ENGINE_SHA256: ENGINE_ARTIFACT_SHA256,
};

function calculationResponse(options, outcome = {}) {
  const { requestId } = JSON.parse(options.body);
  return Response.json(outcome.body ?? { requestId, ok: true, value: { ok: true } }, {
    status: outcome.status ?? 200,
    headers: { 'x-engine-archive-sha256': outcome.sha256 ?? env.EXPECTED_ENGINE_SHA256 },
  });
}

test('requires production loopback and valid credentials, and skips disabled Engine', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network request'));
  await probeProductionEngine({ NOVLEARN_ENGINE_ENABLED: 'false' });
  for (const [field, value] of Object.entries({
    ENGINE_URL: 'http://127.0.0.1:3151/run',
    ENGINE_TOKEN: '',
    NOVLEARN_ENGINE_ENABLED: 'TRUE',
    EXPECTED_ENGINE_SHA256: '',
  })) {
    await assert.rejects(probeProductionEngine({ ...env, [field]: value }), {
      message: `Invalid production Engine configuration (${field})`,
    });
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('probes health before authenticated arithmetic using the application fingerprint', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert(options.signal instanceof AbortSignal);
    if (String(url).endsWith('/healthz')) {
      assert.equal(String(url), 'http://127.0.0.1:3152/healthz');
      assert.equal(options.headers, undefined);
      return new Response();
    }
    assert.equal(url, env.ENGINE_URL);
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.authorization, `Bearer ${env.ENGINE_TOKEN}`);
    assert.equal(options.headers['x-engine-archive-sha256'], ENGINE_ARTIFACT_SHA256);
    const body = JSON.parse(options.body);
    assert.equal(body.protocolVersion, 1);
    assert.equal(body.operation, 'parseMathInput');
    assert.deepEqual(body.payload, { source: '4/2', profile: 'school-latex-v1', context: {} });
    return calculationResponse(options);
  });
  await probeProductionEngine(env);
  assert.equal(fetch.mock.callCount(), 2);
});

test('aborts before calculation when the health endpoint fails', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(probeProductionEngine(env), {
    message: 'Production Engine health check failed (HTTP 503)',
  });
  assert.equal(fetch.mock.callCount(), 1);
});

for (const [phase, expected] of [
  ['health', 'Engine health endpoint unreachable'],
  ['calculation', 'Authenticated Engine endpoint unreachable'],
]) {
  test(`reports a ${phase} connection failure without the underlying error`, async t => {
    t.mock.method(globalThis, 'fetch', async url => {
      if (phase === 'calculation' && String(url).endsWith('/healthz')) {
        return new Response();
      }
      throw new Error('Untrusted transport diagnostic');
    });
    await assert.rejects(probeProductionEngine(env),
      error => error.message === expected && error.cause === undefined);
  });
}

for (const [label, outcome, expected] of [
  ['authentication rejected', { status: 401 }, /authentication failed/],
  ['archive rejected', { status: 409 }, /archive fingerprint check failed/],
  ['calculation service unavailable', { status: 503, body: { error: 'Do not log this body' } }, {
    message: 'Authenticated production Engine request failed (HTTP 503)',
  }],
  ['different fingerprint', { sha256: 'b'.repeat(64) }, /response fingerprint check failed/],
  ['unrelated result', { body: { requestId: 'other', ok: true, value: { ok: true } } }, /calculation failed/],
]) {
  test(`aborts when Engine returns ${label}`, async t => {
    t.mock.method(globalThis, 'fetch', async (url, options) => String(url).endsWith('/healthz')
      ? new Response() : calculationResponse(options, outcome));
    await assert.rejects(probeProductionEngine(env), expected);
  });
}

test('aborts when the matching calculation is refused', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).endsWith('/healthz')) return new Response();
    const { requestId } = JSON.parse(options.body);
    return calculationResponse(options, { body: { requestId, ok: true, value: { ok: false } } });
  });
  await assert.rejects(probeProductionEngine(env), /calculation failed/);
});

test('SSH stdin entry point exits non-zero without logging configuration on failure', () => {
  const invalidUrl = 'https://private-url.example/run';
  const result = spawnSync(process.execPath, ['--input-type=module'], {
    input: readFileSync(new URL('./probe-engine-vps-production.mjs', import.meta.url)),
    env: { ...process.env, ...env, ENGINE_URL: invalidUrl },
    encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.equal(result.stderr.trim(),
    'Production Engine preflight failed: Invalid production Engine configuration (ENGINE_URL)');
  assert(!result.stderr.includes(invalidUrl));
  assert(!result.stderr.includes(env.ENGINE_TOKEN));
});

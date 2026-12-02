import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const endpoint = 'http://127.0.0.1:3152/run';

// Only errors created here can be printed by the CLI.
class PreflightError extends Error {}

async function request(url, options, failure) {
  try {
    return await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(10000) });
  } catch {
    throw new PreflightError(failure);
  }
}

export async function probeProductionEngine(env) {
  if (env.NOVLEARN_ENGINE_ENABLED === 'false') return;
  if (env.NOVLEARN_ENGINE_ENABLED !== 'true') {
    throw new PreflightError('Invalid production Engine configuration (NOVLEARN_ENGINE_ENABLED)');
  }
  if (env.ENGINE_URL !== endpoint) {
    throw new PreflightError('Invalid production Engine configuration (ENGINE_URL)');
  }
  if (!/^[a-f0-9]{64}$/.test(env.ENGINE_TOKEN ?? '')) {
    throw new PreflightError('Invalid production Engine configuration (ENGINE_TOKEN)');
  }
  if (!/^[a-f0-9]{64}$/.test(env.EXPECTED_ENGINE_SHA256 ?? '')) {
    throw new PreflightError('Invalid production Engine configuration (EXPECTED_ENGINE_SHA256)');
  }

  const health = await request(new URL('/healthz', endpoint), {}, 'Engine health endpoint unreachable');
  if (health.status !== 200) {
    throw new PreflightError(`Production Engine health check failed (HTTP ${health.status})`);
  }

  const requestId = randomUUID();
  const response = await request(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${env.ENGINE_TOKEN}`,
      'x-engine-archive-sha256': env.EXPECTED_ENGINE_SHA256,
    },
    body: JSON.stringify({
      protocolVersion: 1, requestId, operation: 'parseMathInput',
      payload: { source: '4/2', profile: 'school-latex-v1', context: {} },
    }),
  }, 'Authenticated Engine endpoint unreachable');
  if (response.status === 401) {
    throw new PreflightError('Production Engine authentication failed (HTTP 401)');
  }
  if (response.status === 409) {
    throw new PreflightError('Production Engine archive fingerprint check failed (HTTP 409)');
  }
  if (response.status !== 200) {
    throw new PreflightError(`Authenticated production Engine request failed (HTTP ${response.status})`);
  }
  if (response.headers.get('x-engine-archive-sha256') !== env.EXPECTED_ENGINE_SHA256) {
    throw new PreflightError('Production Engine response fingerprint check failed');
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new PreflightError('Production Engine response is not valid JSON');
  }
  if (result?.requestId !== requestId || result.ok !== true || result.value?.ok !== true) {
    throw new PreflightError('Production Engine calculation failed');
  }
}

// Also runs when passed to Node on stdin by the SSH preflight.
if (!process.argv[1] || import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await probeProductionEngine(process.env);
    console.log(process.env.NOVLEARN_ENGINE_ENABLED === 'true'
      ? 'Production Engine preflight passed' : 'Production Engine is disabled');
  } catch (error) {
    // Never log configuration, response bodies, or fetch errors.
    const reason = error instanceof PreflightError ? error.message : 'Unexpected probe error';
    console.error('Production Engine preflight failed: ' + reason);
    process.exitCode = 1;
  }
}

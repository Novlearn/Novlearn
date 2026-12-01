import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const endpoint = 'http://127.0.0.1:3152/run';

export async function probeProductionEngine(env) {
  if (env.NOVLEARN_ENGINE_ENABLED === 'false') return;
  if (env.NOVLEARN_ENGINE_ENABLED !== 'true' || env.ENGINE_URL !== endpoint ||
      !/^[a-f0-9]{64}$/.test(env.ENGINE_TOKEN ?? '') ||
      !/^[a-f0-9]{64}$/.test(env.EXPECTED_ENGINE_SHA256 ?? '')) {
    throw new Error('Invalid production Engine configuration');
  }

  const health = await fetch(new URL('/healthz', endpoint), {
    redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  if (health.status !== 200) throw new Error('Production Engine health check failed');

  const requestId = randomUUID();
  const response = await fetch(endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${env.ENGINE_TOKEN}`,
      'x-engine-archive-sha256': env.EXPECTED_ENGINE_SHA256,
    },
    body: JSON.stringify({
      protocolVersion: 1, requestId, operation: 'parseMathInput',
      payload: { source: '4/2', profile: 'school-latex-v1', context: {} },
    }),
  });
  if (response.status !== 200 ||
      response.headers.get('x-engine-archive-sha256') !== env.EXPECTED_ENGINE_SHA256) {
    throw new Error('Authenticated production Engine request or fingerprint check failed');
  }
  const result = await response.json();
  if (result?.requestId !== requestId || result.ok !== true || result.value?.ok !== true) {
    throw new Error('Production Engine calculation failed');
  }
}

// Also runs when passed to Node on stdin by the SSH preflight.
if (!process.argv[1] || import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await probeProductionEngine(process.env);
    console.log(process.env.NOVLEARN_ENGINE_ENABLED === 'true'
      ? 'Production Engine preflight passed' : 'Production Engine is disabled');
  } catch {
    // Never log configuration, response bodies, or fetch errors.
    console.error('Production Engine preflight failed: check configuration, health, authenticated calculation and archive fingerprint.');
    process.exitCode = 1;
  }
}

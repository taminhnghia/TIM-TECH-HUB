import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'http';
import { createApp } from '../server.ts';
import { createSeedStore } from '../src/seedData.ts';
import { detectPersistenceMode, getStorageRuntimeInfo } from '../storage.ts';
import { getAuthMode, areExternalMutationsAllowed } from '../auth.ts';

async function withServer(app, fn) {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('Master seed contains 44 TIM001-TIM044 profiles, 18 agents, and schema 2.0.0', () => {
  const store = createSeedStore();
  assert.equal(store.meta.schemaVersion, '2.0.0');
  const timProjects = store.projects.filter((p) => /^TIM\d{3}$/.test(p.code));
  assert.equal(timProjects.length, 44);
  assert.equal(store.factoryAgents.length, 18);
  assert.ok(store.devGateways.some((g) => g.id === 'gw-anthropic'));
  assert.ok(store.devGateways.some((g) => g.id === 'gw-openai'));
  assert.ok(store.devGateways.some((g) => g.id === 'gw-gemini'));
  const needsReview = store.projects.filter((p) => p.status === 'NEEDS_REVIEW');
  for (const p of needsReview) {
    assert.equal(p.progress, 0, `${p.code} NEEDS_REVIEW must start at 0% progress`);
  }
});

test('Storage mode detects Vercel ephemeral cleanly without writing to filesystem', () => {
  const prevVercel = process.env.VERCEL;
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.VERCEL = '1';
    assert.equal(detectPersistenceMode(), 'experience_ephemeral');
    assert.equal(getStorageRuntimeInfo().isEphemeral, true);
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

test('Core API endpoints respond JSON cleanly and unknown /api/* returns JSON 404 (not HTML)', async () => {
  const app = createApp();
  await withServer(app, async (base) => {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    const healthJson = await health.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.schemaVersion, '2.0.0');
    assert.equal(healthJson.projectsCount, 44);
    assert.equal(healthJson.agentsCount, 18);

    const projectsRes = await fetch(`${base}/api/projects`);
    assert.equal(projectsRes.status, 200);
    const projectsJson = await projectsRes.json();
    assert.equal(projectsJson.total, 44);

    const servicesRes = await fetch(`${base}/api/services`);
    assert.equal(servicesRes.status, 200);
    const servicesJson = await servicesRes.json();
    assert.ok(servicesJson.total >= 17);

    const missing = await fetch(`${base}/api/does-not-exist`);
    assert.equal(missing.status, 404);
    assert.match(missing.headers.get('content-type') || '', /application\/json/);
    const missingJson = await missing.json();
    assert.equal(missingJson.error, 'API endpoint not found');
  });
});

test('Production mode blocks x-tim-role spoofing and fails closed with HTTP 401 on mutations', async () => {
  const prevAppMode = process.env.APP_MODE;
  const app = createApp();
  try {
    process.env.APP_MODE = 'production';
    assert.equal(getAuthMode(), 'supabase_jwt');
    assert.equal(areExternalMutationsAllowed(), true);

    await withServer(app, async (base) => {
      // Unauthenticated mutation attempting to spoof x-tim-role: owner MUST return 401
      const res = await fetch(`${base}/api/projects`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tim-role': 'owner',
          'x-tim-actor': 'attacker@example.com',
        },
        body: JSON.stringify({ name: 'Spoofed Project' }),
      });
      assert.equal(res.status, 401);
      const body = await res.json();
      assert.equal(body.authMode, 'supabase_jwt');

      // Health remains available
      const health = await fetch(`${base}/api/health`);
      assert.equal(health.status, 200);
    });
  } finally {
    if (prevAppMode === undefined) delete process.env.APP_MODE;
    else process.env.APP_MODE = prevAppMode;
  }
});

test('Store sanitization never leaks passcodeHash or passcodeSalt to client', async () => {
  const app = createApp();
  await withServer(app, async (base) => {
    const res = await fetch(`${base}/api/store`);
    assert.equal(res.status, 200);
    const store = await res.json();
    assert.equal(store.ownerIdentity.passcodeHash, null);
    assert.equal(store.ownerIdentity.passcodeSalt, null);
    assert.equal(typeof store.runtime.persistenceMode, 'string');
    assert.equal(typeof store.runtime.authMode, 'string');
  });
});

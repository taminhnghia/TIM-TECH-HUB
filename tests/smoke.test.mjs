import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'http';
import { createApp } from '../server.ts';
import { createSeedStore } from '../src/seedData.ts';
import { createStorageAdapter, detectPersistenceMode, OptimisticLockError } from '../storage.ts';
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

test('Master seed V2.1.0 contains 44 TIM001-TIM044 profiles, 18 agents, and Anthropic/OpenAI/Gemini gateways', () => {
  const store = createSeedStore();
  assert.equal(store.meta.schemaVersion, '2.1.0');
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

test('Async storage detects Vercel ephemeral mode and enforces optimistic lock conflict', async () => {
  const prevVercel = process.env.VERCEL;
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.VERCEL = '1';
    assert.equal(detectPersistenceMode(), 'experience_ephemeral');
    const adapter = createStorageAdapter();
    const info = adapter.getRuntimeInfo();
    assert.equal(info.isEphemeral, true);
    const seed = createSeedStore();
    const init = await adapter.init();
    const saved = await adapter.save(seed, init.version);
    assert.equal(saved.version, init.version + 1);
    await assert.rejects(
      () => adapter.save(seed, init.version),
      (err) => err instanceof OptimisticLockError
    );
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

test('Core Experience Mode API endpoints, workflow states, AI provider statuses, and JSON 404 work', async () => {
  const app = createApp();
  await withServer(app, async (base) => {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    const healthJson = await health.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.schemaVersion, '2.1.0');
    assert.equal(healthJson.projectsCount, 44);
    assert.equal(healthJson.agentsCount, 18);

    const wfRes = await fetch(`${base}/api/workflow-states`);
    assert.equal(wfRes.status, 200);
    const wfJson = await wfRes.json();
    assert.equal(wfJson.states.length, 16);
    assert.ok(wfJson.states.includes('AWAITING_APPROVAL'));
    assert.ok(wfJson.states.includes('DEPLOYING_PREVIEW'));

    const provRes = await fetch(`${base}/api/factory/providers`);
    assert.equal(provRes.status, 200);
    const provJson = await provRes.json();
    assert.equal(provJson.providers.length, 4);

    const missing = await fetch(`${base}/api/does-not-exist`);
    assert.equal(missing.status, 404);
    assert.match(missing.headers.get('content-type') || '', /application\/json/);
    const missingJson = await missing.json();
    assert.equal(missingJson.error, 'API endpoint not found');
  });
});

test('Production mode blocks unauthenticated reads AND writes and returns minimal /api/health', async () => {
  const prevAppMode = process.env.APP_MODE;
  const app = createApp();
  try {
    process.env.APP_MODE = 'production';
    assert.equal(getAuthMode(), 'supabase_jwt');
    assert.equal(areExternalMutationsAllowed(), true);

    await withServer(app, async (base) => {
      // Unauthenticated GET /api/store, /api/projects, /api/services MUST return 401
      for (const path of ['/api/store', '/api/projects', '/api/services', '/api/runtime', '/api/factory/providers']) {
        const res = await fetch(`${base}${path}`, {
          headers: { 'x-tim-role': 'owner', 'x-tim-actor': 'attacker@example.com' },
        });
        assert.equal(res.status, 401, `Expected 401 for unauthenticated GET ${path}`);
      }

      // Unauthenticated mutation attempting to spoof x-tim-role: owner MUST return 401
      const postRes = await fetch(`${base}/api/projects`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tim-role': 'owner',
          'x-tim-actor': 'attacker@example.com',
        },
        body: JSON.stringify({ name: 'Spoofed Project' }),
      });
      assert.equal(postRes.status, 401);

      // Minimal public health endpoint must NOT expose project counts or runtime flags when unauthenticated
      const health = await fetch(`${base}/api/health`);
      assert.equal(health.status, 200);
      const hJson = await health.json();
      assert.equal(hJson.ok, true);
      assert.equal(hJson.status, 'ok');
      assert.equal(hJson.version, '2.1.0');
      assert.equal(hJson.projectsCount, undefined);
      assert.equal(hJson.persistenceMode, undefined);
    });
  } finally {
    if (prevAppMode === undefined) delete process.env.APP_MODE;
    else process.env.APP_MODE = prevAppMode;
  }
});

test('AI Agent cannot self-approve governance gates', async () => {
  const app = createApp();
  await withServer(app, async (base) => {
    const storeRes = await fetch(`${base}/api/store`);
    const store = await storeRes.json();
    const gate = store.approvalGates[0];
    assert.ok(gate, 'Seed should include at least one approval gate');

    const res = await fetch(`${base}/api/factory/gates/${gate.id}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-tim-role': 'ai_agent',
        'x-tim-actor': 'agt-director',
      },
      body: JSON.stringify({ decision: 'approved', note: 'Attempted self-approval' }),
    });
    assert.equal(res.status, 403);
  });
});

test('Store sanitization never leaks passcodeHash or passcodeSalt to client', async () => {
  const app = createApp();
  await withServer(app, async (base) => {
    const res = await fetch(`${base}/api/store`);
    assert.equal(res.status, 200);
    const store = await res.json();
    assert.equal(store.ownerIdentity.passcodeHash, null);
    assert.equal(store.ownerIdentity.passcodeSalt, null);
    assert.equal(store.runtime.schemaVersion, '2.1.0');
  });
});

test('SMP03-UI navigation defines exactly 8 Level-1 groups with full route coverage and clean labels', async () => {
  const { NAV_GROUPS_8, findGroupByModule } = await import('../src/navigation.ts');
  const { MODULE_META } = await import('../src/i18n.ts');
  assert.equal(NAV_GROUPS_8.length, 8);
  const mappedIds = NAV_GROUPS_8.flatMap((g) => g.items.map((i) => i.id));
  const metaIds = Object.keys(MODULE_META);
  assert.equal(mappedIds.length, metaIds.length);
  for (const id of metaIds) {
    assert.ok(mappedIds.includes(id), `Route ${id} must be mapped in NAV_GROUPS_8`);
    assert.ok(findGroupByModule(id), `findGroupByModule(${id}) must resolve a group`);
    const label = MODULE_META[id].vi;
    assert.doesNotMatch(label, /TH\d{2}/, `Nav label "${label}" must not contain THxx codes`);
    assert.doesNotMatch(label, /\(\d+\)/, `Nav label "${label}" must not hardcode counts`);
  }
});

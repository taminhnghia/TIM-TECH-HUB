import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'http';
import { createApp } from '../server.ts';
import { createSeedStore } from '../src/seedData.ts';
import { createStorageAdapter, detectPersistenceMode, OptimisticLockError } from '../storage.ts';
import { getAuthMode, areExternalMutationsAllowed, filterStoreByProjectScope } from '../auth.ts';
import { listAiProviderStatuses, listAllAdapterStatuses } from '../aiGateway.ts';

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

test('Master seed V2.2.0 contains 44 TIM001-TIM044 profiles, 18 agents, and Anthropic/OpenAI/Gemini gateways', () => {
  const store = createSeedStore();
  assert.equal(store.meta.schemaVersion, '2.2.0');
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

test('Core Experience Mode API endpoints, workflow states, testing matrix, adapters, and JSON 404 work', async () => {
  const app = createApp();
  await withServer(app, async (base) => {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    const healthJson = await health.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.schemaVersion, '2.2.0');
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

    const adpRes = await fetch(`${base}/api/adapters/status`);
    assert.equal(adpRes.status, 200);
    const adpJson = await adpRes.json();
    assert.equal(adpJson.schemaVersion, '2.2.0');
    assert.ok(adpJson.adapters.some((a) => a.id === 'google_ai_studio' && a.state === 'MANUAL_HANDOFF'));

    const matrixRes = await fetch(`${base}/api/testing/matrix`);
    assert.equal(matrixRes.status, 200);
    const matrixJson = await matrixRes.json();
    assert.equal(matrixJson.schemaVersion, '2.2.0');
    assert.ok(matrixJson.checks.some((c) => c.id === 'playwright_e2e' && c.status === 'NOT_RUN'));
    assert.ok(matrixJson.checks.some((c) => c.id === 'live_vercel_preview' && c.status === 'BLOCKED'));

    const missing = await fetch(`${base}/api/does-not-exist`);
    assert.equal(missing.status, 404);
    assert.match(missing.headers.get('content-type') || '', /application\/json/);
    const missingJson = await missing.json();
    assert.equal(missingJson.error, 'API endpoint not found');
  });
});

test('SMP04 6-state adapter honesty never reports CONNECTED purely from API key presence', () => {
  const prevOpenAi = process.env.OPENAI_API_KEY;
  try {
    process.env.OPENAI_API_KEY = 'sk-test-not-real-key-only-for-state-check';
    const providers = listAiProviderStatuses();
    const openai = providers.find((p) => p.id === 'openai');
    assert.ok(openai);
    assert.equal(openai.state, 'CONFIGURED');

    delete process.env.OPENAI_API_KEY;
    const providersMissing = listAiProviderStatuses();
    const openaiMissing = providersMissing.find((p) => p.id === 'openai');
    assert.equal(openaiMissing.state, 'NOT_CONFIGURED');

    const all = listAllAdapterStatuses();
    const studio = all.find((a) => a.id === 'google_ai_studio');
    assert.equal(studio.state, 'MANUAL_HANDOFF');
  } finally {
    if (prevOpenAi === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevOpenAi;
  }
});

test('SMP04 HTTP 409 optimistic lock blocks stale mutation version without overwriting data', async () => {
  const app = createApp();
  await withServer(app, async (base) => {
    const res = await fetch(`${base}/api/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-tim-role': 'owner',
        'x-expected-version': '9999',
      },
      body: JSON.stringify({ name: 'Should Be Rejected By Lock' }),
    });
    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.code, 'VERSION_CONFLICT');
  });
});

test('SMP04 durable workflow blocks advance/resume past unapproved GATE and caps retries at maxRetries', async () => {
  const app = createApp();
  await withServer(app, async (base) => {
    // Create a fresh workflow starting at step 0 (Requirements)
    const createRes = await fetch(`${base}/api/factory/workflows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-tim-role': 'owner' },
      body: JSON.stringify({ title: 'SMP04 Gate Test', projectId: 'prj-unapproved-test' }),
    });
    assert.equal(createRes.status, 201);
    const wf = await createRes.json();

    // Advance from Requirements (0) -> GATE 01 (1) should succeed and enter checkpoint
    const adv1 = await fetch(`${base}/api/factory/workflows/${wf.id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-tim-role': 'owner' },
      body: JSON.stringify({ action: 'advance' }),
    });
    assert.equal(adv1.status, 200);
    const wfAtGate = await adv1.json();
    assert.equal(wfAtGate.status, 'checkpoint');
    assert.equal(wfAtGate.pipeline[wfAtGate.currentStep], 'GATE 01');

    // Attempt to advance past unapproved GATE 01 MUST return 409
    const advBlocked = await fetch(`${base}/api/factory/workflows/${wf.id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-tim-role': 'owner' },
      body: JSON.stringify({ action: 'advance' }),
    });
    assert.equal(advBlocked.status, 409);
    const blockJson = await advBlocked.json();
    assert.equal(blockJson.code, 'GATE_APPROVAL_REQUIRED');

    // Attempt to resume past unapproved GATE 01 MUST return 409
    const resBlocked = await fetch(`${base}/api/factory/workflows/${wf.id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-tim-role': 'owner' },
      body: JSON.stringify({ action: 'resume' }),
    });
    assert.equal(resBlocked.status, 409);

    // Exhaust maxRetries (3) then 4th retry MUST return 409 RETRY_LIMIT_REACHED and mark failed
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`${base}/api/factory/workflows/${wf.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-tim-role': 'owner' },
        body: JSON.stringify({ action: 'retry' }),
      });
      assert.equal(r.status, 200);
    }
    const r4 = await fetch(`${base}/api/factory/workflows/${wf.id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-tim-role': 'owner' },
      body: JSON.stringify({ action: 'retry' }),
    });
    assert.equal(r4.status, 409);
    const r4Json = await r4.json();
    assert.equal(r4Json.code, 'RETRY_LIMIT_REACHED');
    assert.equal(r4Json.workflow.status, 'failed');
  });
});

test('Production mode blocks unauthenticated reads/writes, blocks reset-demo unconditionally, and returns minimal /api/health', async () => {
  const prevAppMode = process.env.APP_MODE;
  const app = createApp();
  try {
    process.env.APP_MODE = 'production';
    assert.equal(getAuthMode(), 'supabase_jwt');
    assert.equal(areExternalMutationsAllowed(), true);

    await withServer(app, async (base) => {
      for (const path of ['/api/store', '/api/projects', '/api/services', '/api/runtime', '/api/factory/providers', '/api/adapters/status', '/api/testing/matrix']) {
        const res = await fetch(`${base}${path}`, {
          headers: { 'x-tim-role': 'owner', 'x-tim-actor': 'attacker@example.com' },
        });
        assert.equal(res.status, 401, `Expected 401 for unauthenticated GET ${path}`);
      }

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

      const resetRes = await fetch(`${base}/api/reset-demo`, {
        method: 'POST',
        headers: {
          'x-tim-role': 'owner',
          'x-tim-actor': 'attacker@example.com',
        },
      });
      assert.ok(resetRes.status === 401 || resetRes.status === 403);

      const health = await fetch(`${base}/api/health`);
      assert.equal(health.status, 200);
      const hJson = await health.json();
      assert.equal(hJson.ok, true);
      assert.equal(hJson.status, 'ok');
      assert.equal(hJson.version, '2.2.0');
      assert.equal(hJson.projectsCount, undefined);
      assert.equal(hJson.persistenceMode, undefined);
    });
  } finally {
    if (prevAppMode === undefined) delete process.env.APP_MODE;
    else process.env.APP_MODE = prevAppMode;
  }
});

test('SMP04 filterStoreByProjectScope enforces default-deny across project-scoped collections in JWT mode', () => {
  const seed = createSeedStore();
  const targetProject = seed.projects[0];
  seed.deployments.push({
    id: 'dep-allowed',
    projectId: targetProject.id,
    vercelProjectId: 'vp-1',
    vercelProjectName: 'allowed',
    repositoryFullName: 'org/allowed',
    deploymentUrl: '',
    environment: 'preview',
    status: 'ready',
    envVarNames: [],
    deployedAt: null,
    source: 'vercel_api',
  });
  seed.deployments.push({
    id: 'dep-denied',
    projectId: 'prj-other-secret',
    vercelProjectId: 'vp-2',
    vercelProjectName: 'secret',
    repositoryFullName: 'org/secret',
    deploymentUrl: '',
    environment: 'preview',
    status: 'ready',
    envVarNames: [],
    deployedAt: null,
    source: 'vercel_api',
  });

  // Non-privileged actor with NO allowedProjects in JWT mode => default-deny (0 items)
  const deniedActor = {
    actor: 'viewer@example.com',
    role: 'viewer',
    authenticated: true,
    authMode: 'supabase_jwt',
    isDemoPreview: false,
    allowedProjects: null,
  };
  const deniedStore = filterStoreByProjectScope(seed, deniedActor);
  assert.equal(deniedStore.projects.length, 0);
  assert.equal(deniedStore.deployments.length, 0);
  assert.equal(deniedStore.prompts.length, 0);
  assert.equal(deniedStore.auditLogs.length, 0);

  // Scoped developer sees ONLY allowed project & linked deployment
  const scopedActor = {
    actor: 'dev@example.com',
    role: 'developer',
    authenticated: true,
    authMode: 'supabase_jwt',
    isDemoPreview: false,
    allowedProjects: [targetProject.id],
  };
  const scopedStore = filterStoreByProjectScope(seed, scopedActor);
  assert.equal(scopedStore.projects.length, 1);
  assert.equal(scopedStore.projects[0].id, targetProject.id);
  assert.equal(scopedStore.deployments.length, 1);
  assert.equal(scopedStore.deployments[0].id, 'dep-allowed');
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
    assert.equal(store.runtime.schemaVersion, '2.2.0');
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

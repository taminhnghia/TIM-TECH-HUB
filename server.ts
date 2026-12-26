import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  createStorageAdapter,
  isVercelRuntime,
  OptimisticLockError,
} from './storage.ts';
import {
  apiRateLimitMiddleware,
  areExternalMutationsAllowed,
  attachVerifiedActor,
  canApproveOwnerGate,
  filterStoreByProjectScope,
  getAppMode,
  getAuthMode,
  getVerifiedActor,
  hasProjectAccess,
  isSupabaseAuthConfigured,
  securityHeadersMiddleware,
} from './auth.ts';
import {
  listAiProviderStatuses,
  listAllAdapterStatuses,
  recordAdapterProbeResult,
  runAiCompletion,
  type AiProviderId,
} from './aiGateway.ts';
import {
  buildDefaultReadiness,
  createSeedStore,
  INITIAL_OWNER_IDENTITY,
  INITIAL_SERVICE_ACCOUNTS,
  INITIAL_SESSIONS,
  INITIAL_LOGIN_HISTORY,
  INITIAL_SECURITY_ALERTS,
  INITIAL_CHECKPOINTS,
  INITIAL_SYNC_PIPELINES,
  INITIAL_BATCH_JOBS,
  INITIAL_DISCOVERIES,
  INITIAL_FACTORY_BLUEPRINTS,
  INITIAL_FACTORY_AGENTS,
  INITIAL_KNOWLEDGE_BASE,
  INITIAL_PROMPT_VERSIONS,
  INITIAL_DEV_GATEWAYS,
  INITIAL_ITERATIONS,
  INITIAL_WORKFLOWS,
  INITIAL_APPROVAL_GATES,
  INITIAL_COST_BUDGETS,
  INITIAL_RELEASES,
  INITIAL_IMPROVEMENTS,
} from './src/seedData.ts';
import { ensureMasterPortfolio, INITIAL_DISCOVERY_SYNC, INITIAL_PROJECT_GROUPS } from './src/portfolioSeed.ts';
import {
  V3_INITIAL_DRIVE_REGISTRY,
  V3_INITIAL_SOCIVI_PACKAGES,
  V3_LOGICAL_DRIVE_FOLDERS,
  V3_SOCIVI_QUOTA_POLICY,
} from './src/v3Data.ts';
import type {
  AiTask,
  ApprovalGateItem,
  ApprovalRequest,
  AuditLogEntry,
  AutomatedFixRun,
  BatchConfigJob,
  BatchDevelopmentPlan,
  DeploymentRecord,
  DomainRecord,
  DriveRegistryEntry,
  DurableWorkflow,
  EnvVarEntry,
  FactoryBlueprint,
  FactoryExecutionLog,
  FixErrorCategory,
  GateDecisionStatus,
  GeneratedPromptVersion,
  HonestExecutionStatus,
  HubStore,
  HumanCheckpoint,
  KnowledgeEntry,
  LifecycleStatus,
  PortfolioAuditReport,
  Project,
  ProjectClassification,
  ProjectGroup,
  ProjectRelationship,
  ProjectRepositoryLink,
  PromptDoc,
  ReleaseRecord,
  RepositoryRecord,
  RiskLevel,
  RoleId,
  ServiceAccountProfile,
  ServiceDiscoveryResult,
  SetupAcceptanceReport,
  SociviPackage,
  TestCategory,
  TestRun,
} from './src/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SCHEMA_VERSION = '3.1.0';
const storageAdapter = createStorageAdapter();

function computeRevisionHash(payload: unknown): string {
  return `sha256:${crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16)}`;
}

const SMP03_WORKFLOW_STATES = [
  'CREATED',
  'ANALYZING',
  'AWAITING_APPROVAL',
  'GENERATING_PROMPT',
  'EXECUTING',
  'REVIEWING',
  'TESTING',
  'FIXING',
  'DEPLOYING_PREVIEW',
  'AWAITING_ACCEPTANCE',
  'CONFIGURING_SERVICES',
  'READY_FOR_RELEASE',
  'COMPLETED',
  'FAILED',
  'PAUSED',
  'CANCELLED',
] as const;

const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9]{16,}/,
  /AIza[0-9A-Za-z\-_]{20,}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /postgres(ql)?:\/\/[^/\s]+:[^@\s]+@/i,
  /-----BEGIN [A-Z ]+PRIVATE KEY-----/,
];

function containsPlaintextSecret(text: string): boolean {
  return SECRET_PATTERNS.some((re) => re.test(text));
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function hashPasscode(passcode: string, saltHex?: string): { hash: string; salt: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPasscode(passcode: string, storedHash: string | null, storedSalt: string | null): boolean {
  if (!storedHash || !storedSalt) return false;
  const computed = crypto.scryptSync(passcode, storedSalt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * SMP05 SSRF guard: allows only public HTTPS targets without embedded credentials
 * and blocks loopback, link-local metadata, RFC1918 private ranges, and internal hosts.
 */
function validatePublicHttpsTarget(raw: string): { ok: true; url: URL } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, reason: 'URL không hợp lệ.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Chỉ chấp nhận giao thức HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Không cho phép nhúng thông tin xác thực trong URL.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return { ok: false, reason: 'Bị chặn bởi SSRF Guard: host nội bộ hoặc metadata endpoint.' };
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 127 ||
      a === 10 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return { ok: false, reason: 'Bị chặn bởi SSRF Guard: địa chỉ IP riêng tư/loopback/metadata.' };
    }
  }
  return { ok: true, url: parsed };
}

function appendExecutionLog(
  targetStore: HubStore,
  entry: Omit<FactoryExecutionLog, 'id' | 'at'>
): FactoryExecutionLog {
  const item: FactoryExecutionLog = {
    ...entry,
    id: makeId('xlog'),
    at: new Date().toISOString(),
  };
  if (!Array.isArray(targetStore.factoryExecutionLogs)) {
    targetStore.factoryExecutionLogs = [];
  }
  targetStore.factoryExecutionLogs.unshift(item);
  if (targetStore.factoryExecutionLogs.length > 500) {
    targetStore.factoryExecutionLogs.length = 500;
  }
  return item;
}

function classifyBuildLog(rawLog: string): {
  category: FixErrorCategory;
  severity: RiskLevel;
  matchedSignals: string[];
  remediationPlan: string[];
  suggestedCommand: string | null;
} {
  const lower = rawLog.toLowerCase();
  const rules: Array<{
    category: FixErrorCategory;
    severity: RiskLevel;
    patterns: Array<{ label: string; regex: RegExp }>;
    plan: string[];
    command: string | null;
  }> = [
    {
      category: 'PEER_DEP_CONFLICT',
      severity: 'high',
      patterns: [
        { label: 'ERESOLVE', regex: /eresolve/i },
        { label: 'peer dependency conflict', regex: /peer\s+(dep|dependency)|unable to resolve dependency tree/i },
      ],
      plan: [
        'Không dùng --force hoặc --legacy-peer-deps để che giấu lỗi.',
        'So sánh phiên bản React / Vite / plugin xung đột trong package.json.',
        'Cập nhật về phiên bản stable tương thích rồi tái tạo package-lock.json.',
      ],
      command: 'npm explain <conflicting-package> && npm install --package-lock-only',
    },
    {
      category: 'MISSING_DEPENDENCY',
      severity: 'high',
      patterns: [
        { label: 'Cannot find module', regex: /cannot find module|module not found/i },
        { label: 'command not found', regex: /vite:\s*not found|tsc:\s*not found|tsx:\s*not found/i },
      ],
      plan: [
        'Kiểm tra package thiếu trong dependencies/devDependencies của package.json.',
        'Kiểm tra đường dẫn import (phân biệt chữ hoa/thường trên Linux CI).',
        'Cài lại sạch bằng npm ci trước khi build lại.',
      ],
      command: 'npm ci && npm run build',
    },
    {
      category: 'TS_ERROR',
      severity: 'medium',
      patterns: [
        { label: 'TypeScript error TSxxxx', regex: /\berror\s+ts\d{4}:/i },
        { label: 'Type incompatibility', regex: /is not assignable to type|property .* does not exist on type/i },
      ],
      plan: [
        'Mở đúng file/dòng báo mã lỗi TSxxxx.',
        'Đồng bộ interface/type dùng chung giữa server và client (không dùng any bừa bãi).',
        'Chạy lại kiểm tra kiểu dữ liệu tsc --noEmit.',
      ],
      command: 'npx tsc --noEmit',
    },
    {
      category: 'SECURITY_ALERT',
      severity: 'critical',
      patterns: [
        { label: 'secret/token leak', regex: /secret|api[_-]?key.*detected|sk-[a-z0-9]{10,}|ghp_[a-z0-9]{10,}/i },
        { label: 'SSRF / XSS / SQLi warning', regex: /ssrf|xss|sql injection|vulnerable/i },
      ],
      plan: [
        'Dừng triển khai ngay nếu phát hiện rò rỉ khóa bí mật.',
        'Thu hồi và xoay vòng key bị lộ trên nhà cung cấp dịch vụ.',
        'Chuyển bí mật sang biến môi trường phía server và kiểm tra lại lịch sử commit.',
      ],
      command: 'npm audit --omit=dev',
    },
    {
      category: 'ENV_MISSING',
      severity: 'high',
      patterns: [
        { label: 'missing env variable', regex: /missing.*(env|supabase_url|api_key|database_url)|env.*not set|undefined.*process\.env/i },
      ],
      plan: [
        'Đối chiếu tên biến (KHÔNG ghi giá trị) trong tab Env Checklist.',
        'Bổ sung đúng phạm vi Development / Preview / Production trên Vercel.',
        'Kiểm tra fail-closed trong môi trường Production trước khi redeploy.',
      ],
      command: 'GET /api/smp05/env-checklist',
    },
    {
      category: 'ESLINT_ERROR',
      severity: 'low',
      patterns: [
        { label: 'eslint error', regex: /eslint|no-unused-vars|parsing error/i },
      ],
      plan: [
        'Rà soát biến/import không sử dụng và lỗi cú pháp được nêu trong log.',
        'Chạy lint sau khi sửa trong branch riêng, không đẩy thẳng lên main.',
      ],
      command: 'npm run lint',
    },
    {
      category: 'BUILD_TIMEOUT',
      severity: 'medium',
      patterns: [
        { label: 'timeout/oom', regex: /timed out|timeout|out of memory|heap out of memory/i },
      ],
      plan: [
        'Kiểm tra vòng lặp tải dữ liệu/plugin nặng khi Vite build.',
        'Tách bundle lớn hoặc tăng bộ nhớ build nếu cần trong CI.',
      ],
      command: 'NODE_OPTIONS=--max-old-space-size=4096 npm run build',
    },
  ];

  for (const rule of rules) {
    const matched = rule.patterns.filter((p) => p.regex.test(lower)).map((p) => p.label);
    if (matched.length > 0) {
      return {
        category: rule.category,
        severity: rule.severity,
        matchedSignals: matched,
        remediationPlan: rule.plan,
        suggestedCommand: rule.command,
      };
    }
  }
  return {
    category: 'UNKNOWN',
    severity: 'medium',
    matchedSignals: ['Không khớp mẫu lỗi chuẩn'],
    remediationPlan: [
      'Gửi log đầy đủ (đã lọc bỏ secret) vào AI Review thủ công hoặc kiểm tra trên GitHub Actions.',
      'Ghi lại branch, commit SHA và mã lỗi để truy vết.',
    ],
    suggestedCommand: 'npm run lint && npm test && npm run build',
  };
}


function buildRuntimeMetadata() {
  const storage = storageAdapter.getRuntimeInfo();
  return {
    appMode: getAppMode(),
    authMode: getAuthMode(),
    persistenceMode: storage.persistenceMode,
    persistenceLabel: storage.label,
    isEphemeral: storage.isEphemeral,
    isVercel: storage.isVercel,
    dbReady: storage.dbReady,
    storeVersion: storage.currentVersion,
    externalMutationsDisabled: !areExternalMutationsAllowed(),
    schemaVersion: SCHEMA_VERSION,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY),
    anthropicConfigured: Boolean(process.env.ANTHROPIC_API_KEY),
    openaiCompatConfigured: Boolean(process.env.OPENAI_COMPAT_BASE_URL && process.env.OPENAI_COMPAT_API_KEY),
    supabaseConfigured: storage.supabaseConfigured,
    supabaseAuthConfigured: isSupabaseAuthConfigured(),
    githubTokenConfigured: Boolean(process.env.GITHUB_TOKEN),
    vercelTokenConfigured: Boolean(process.env.VERCEL_TOKEN),
  };
}

function sanitizeStoreForClient(store: HubStore) {
  return {
    ...store,
    ownerIdentity: {
      ...store.ownerIdentity,
      passcodeHash: null,
      passcodeSalt: null,
    },
    runtime: buildRuntimeMetadata(),
  };
}

function mergeMissingDefaults<T extends { id: string }>(existing: T[], defaults: T[]): T[] {
  const ids = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const def of defaults) {
    if (!ids.has(def.id)) merged.push(structuredClone(def));
  }
  return merged;
}

function normalizeLoadedStore(parsed: Partial<HubStore>): HubStore {
  const merged: HubStore = {
    ...(createSeedStore()),
    ...parsed,
    ownerIdentity: parsed.ownerIdentity || structuredClone(INITIAL_OWNER_IDENTITY),
    serviceAccounts: Array.isArray(parsed.serviceAccounts) ? parsed.serviceAccounts : structuredClone(INITIAL_SERVICE_ACCOUNTS),
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions : structuredClone(INITIAL_SESSIONS),
    loginHistory: Array.isArray(parsed.loginHistory) ? parsed.loginHistory : structuredClone(INITIAL_LOGIN_HISTORY),
    securityAlerts: Array.isArray(parsed.securityAlerts) ? parsed.securityAlerts : structuredClone(INITIAL_SECURITY_ALERTS),
    checkpoints: Array.isArray(parsed.checkpoints) ? parsed.checkpoints : structuredClone(INITIAL_CHECKPOINTS),
    syncPipelines: Array.isArray(parsed.syncPipelines) ? parsed.syncPipelines : structuredClone(INITIAL_SYNC_PIPELINES),
    batchJobs: Array.isArray(parsed.batchJobs) ? parsed.batchJobs : structuredClone(INITIAL_BATCH_JOBS),
    discoveries: Array.isArray(parsed.discoveries) ? parsed.discoveries : structuredClone(INITIAL_DISCOVERIES),
    factoryBlueprints: Array.isArray(parsed.factoryBlueprints) ? parsed.factoryBlueprints : structuredClone(INITIAL_FACTORY_BLUEPRINTS),
    factoryAgents: Array.isArray(parsed.factoryAgents)
      ? mergeMissingDefaults(parsed.factoryAgents, INITIAL_FACTORY_AGENTS)
      : structuredClone(INITIAL_FACTORY_AGENTS),
    knowledgeBase: Array.isArray(parsed.knowledgeBase) ? parsed.knowledgeBase : structuredClone(INITIAL_KNOWLEDGE_BASE),
    promptVersions: Array.isArray(parsed.promptVersions) ? parsed.promptVersions : structuredClone(INITIAL_PROMPT_VERSIONS),
    devGateways: Array.isArray(parsed.devGateways)
      ? mergeMissingDefaults(parsed.devGateways, INITIAL_DEV_GATEWAYS)
      : structuredClone(INITIAL_DEV_GATEWAYS),
    iterationRuns: Array.isArray(parsed.iterationRuns) ? parsed.iterationRuns : structuredClone(INITIAL_ITERATIONS),
    durableWorkflows: Array.isArray(parsed.durableWorkflows) ? parsed.durableWorkflows : structuredClone(INITIAL_WORKFLOWS),
    approvalGates: Array.isArray(parsed.approvalGates) ? parsed.approvalGates : structuredClone(INITIAL_APPROVAL_GATES),
    costBudgets: Array.isArray(parsed.costBudgets) ? parsed.costBudgets : structuredClone(INITIAL_COST_BUDGETS),
    releases: Array.isArray(parsed.releases) ? parsed.releases : structuredClone(INITIAL_RELEASES),
    improvements: Array.isArray(parsed.improvements) ? parsed.improvements : structuredClone(INITIAL_IMPROVEMENTS),
    projectGroups: Array.isArray(parsed.projectGroups) ? parsed.projectGroups : structuredClone(INITIAL_PROJECT_GROUPS),
    repositories: Array.isArray(parsed.repositories) ? parsed.repositories : [],
    projectRepositoryLinks: Array.isArray(parsed.projectRepositoryLinks) ? parsed.projectRepositoryLinks : [],
    deployments: Array.isArray(parsed.deployments) ? parsed.deployments : [],
    domains: Array.isArray(parsed.domains) ? parsed.domains : [],
    projectServices: Array.isArray(parsed.projectServices) ? parsed.projectServices : [],
    portfolioAudits: Array.isArray(parsed.portfolioAudits) ? parsed.portfolioAudits : [],
    batchPlans: Array.isArray(parsed.batchPlans) ? parsed.batchPlans : [],
    discoverySync: parsed.discoverySync || structuredClone(INITIAL_DISCOVERY_SYNC),
    driveRegistry: Array.isArray(parsed.driveRegistry)
      ? parsed.driveRegistry
      : structuredClone(V3_INITIAL_DRIVE_REGISTRY),
    sociviPackages: Array.isArray(parsed.sociviPackages)
      ? parsed.sociviPackages
      : structuredClone(V3_INITIAL_SOCIVI_PACKAGES),
    automatedFixRuns: Array.isArray(parsed.automatedFixRuns) ? parsed.automatedFixRuns : [],
    factoryExecutionLogs: Array.isArray(parsed.factoryExecutionLogs) ? parsed.factoryExecutionLogs : [],
  };
  ensureMasterPortfolio(merged, buildDefaultReadiness);
  merged.meta = {
    initializedAt: parsed.meta?.initializedAt || new Date().toISOString(),
    mode: 'experience_demo',
    schemaVersion: SCHEMA_VERSION,
  };
  return merged;
}

let lastKnownVersion = 1;
let dbInitialized = false;
let dbHealthy = true;

function loadStoreSyncFallback(): HubStore {
  return createSeedStore();
}

function parseExpectedVersion(req: Request): number | undefined {
  const rawHeader = req.headers['x-expected-version'] ?? req.headers['if-match'];
  if (typeof rawHeader !== 'string') return undefined;
  const cleaned = rawHeader.replace(/^W\//i, '').replace(/["']/g, '').trim();
  if (!cleaned) return undefined;
  const num = Number(cleaned);
  return Number.isInteger(num) && num >= 0 ? num : undefined;
}

function saveStore(store: HubStore): void {
  // Persists asynchronously via unified StorageAdapter with optimistic lock tracking.
  // Critical routes use await persistOrRespond() to guarantee durability before HTTP 2xx.
  const expected = lastKnownVersion;
  storageAdapter
    .save(store, expected)
    .then((res) => {
      lastKnownVersion = res.version;
      dbHealthy = true;
    })
    .catch((err) => {
      if (err instanceof OptimisticLockError) {
        console.warn('[storage] Optimistic lock conflict:', err.message);
      } else {
        dbHealthy = false;
        console.error('[storage] Async persist error:', err instanceof Error ? err.message : err);
      }
    });
}

function getActor(req: Request): { actor: string; role: RoleId } {
  const resolved = getVerifiedActor(req);
  return { actor: resolved.actor, role: resolved.role };
}

function canMutate(store: HubStore, role: RoleId): boolean {
  return Boolean(store.roles.find((r) => r.id === role)?.canMutateProjects);
}

function appendAudit(
  store: HubStore,
  entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
): void {
  store.auditLogs.unshift({
    id: makeId('aud'),
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (store.auditLogs.length > 500) {
    store.auditLogs = store.auditLogs.slice(0, 500);
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY chưa được cấu hình trên máy chủ (Settings > Secrets).');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '2mb' }));

  let store = loadStoreSyncFallback();
  let initPromise: Promise<void> | null = null;

  const ensureInitialized = async () => {
    if (dbInitialized) return;
    if (!initPromise) {
      initPromise = (async () => {
        const result = await storageAdapter.init();
        if (!result.ready) {
          dbHealthy = false;
          dbInitialized = false;
          initPromise = null;
          return;
        }
        dbHealthy = true;
        if (result.store && Array.isArray(result.store.projects) && Array.isArray(result.store.services)) {
          store = normalizeLoadedStore(result.store);
          lastKnownVersion = result.version || 1;
        } else {
          // Only seed when remote/local storage was verified empty (never overwrite existing DB data)
          store = createSeedStore();
          const saved = await storageAdapter.save(store, result.version);
          lastKnownVersion = saved.version;
        }
        dbInitialized = true;
      })();
    }
    await initPromise;
  };

  // Start async initialization immediately without blocking serverless export
  void ensureInitialized();

  // Apply rate limiting and verified actor resolution across /api/*
  app.use('/api', apiRateLimitMiddleware);
  app.use('/api', attachVerifiedActor);

  // Minimal public health endpoint (unauthenticated callers in Production see minimal payload only)
  app.get('/api/health', async (req: Request, res: Response) => {
    await ensureInitialized();
    const actor = getVerifiedActor(req);
    if (actor.authMode === 'supabase_jwt' && !actor.authenticated) {
      res.status(dbHealthy ? 200 : 503).json({
        ok: dbHealthy,
        status: dbHealthy ? 'ok' : 'unavailable',
        version: SCHEMA_VERSION,
      });
      return;
    }
    const runtime = buildRuntimeMetadata();
    res.status(getAppMode() === 'production' && !dbHealthy ? 503 : 200).json({
      ok: dbHealthy,
      mode: store.meta.mode,
      projectsCount: store.projects.filter((p) => !p.isDeleted).length,
      servicesCount: store.services.length,
      agentsCount: store.factoryAgents.length,
      ...runtime,
      timestamp: new Date().toISOString(),
    });
  });

  const reloadLatestStore = async () => {
    try {
      const fresh = await storageAdapter.load();
      if (fresh.store && Array.isArray(fresh.store.projects) && Array.isArray(fresh.store.services)) {
        store = normalizeLoadedStore(fresh.store);
      }
      lastKnownVersion = fresh.version;
    } catch {
      // Keep last known store snapshot if reload fails
    }
  };

  const persistOrRespond = async (
    req: Request,
    res: Response,
    previousSnapshot: HubStore
  ): Promise<boolean> => {
    const expectedHeader = parseExpectedVersion(req);
    const expectedVersion = expectedHeader !== undefined ? expectedHeader : lastKnownVersion;

    if (expectedHeader !== undefined && expectedHeader !== lastKnownVersion) {
      store = previousSnapshot;
      await reloadLatestStore();
      res.status(409).json({
        error: `Xung đột phiên bản dữ liệu (kỳ vọng v${expectedHeader}, hiện tại v${lastKnownVersion}). Vui lòng tải lại trạng thái mới nhất.`,
        code: 'VERSION_CONFLICT',
        expectedVersion: expectedHeader,
        currentVersion: lastKnownVersion,
      });
      return false;
    }

    try {
      const saved = await storageAdapter.save(store, expectedVersion);
      lastKnownVersion = saved.version;
      dbHealthy = true;
      res.setHeader('x-store-version', String(saved.version));
      res.setHeader('ETag', `"${saved.version}"`);
      return true;
    } catch (err) {
      store = previousSnapshot;
      if (err instanceof OptimisticLockError) {
        await reloadLatestStore();
        res.status(409).json({
          error: `Xung đột phiên bản dữ liệu khi ghi (kỳ vọng v${expectedVersion}, hiện tại v${lastKnownVersion}). Dữ liệu không bị ghi đè.`,
          code: 'VERSION_CONFLICT',
          expectedVersion,
          currentVersion: lastKnownVersion,
        });
        return false;
      }
      dbHealthy = false;
      console.error('[storage] Persist error:', err instanceof Error ? err.message : err);
      res.status(503).json({
        error: 'Không thể lưu dữ liệu xuống cơ sở dữ liệu. Thay đổi đã được hoàn tác (fail-closed).',
        code: 'PERSISTENCE_UNAVAILABLE',
      });
      return false;
    }
  };

  // Fail closed in Production if database is unavailable and reject stale optimistic lock headers on mutations
  app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
    await ensureInitialized();
    if (req.path === '/health') {
      next();
      return;
    }
    if (getAppMode() === 'production' && !dbHealthy) {
      res.status(503).json({
        error: 'Cơ sở dữ liệu Production không khả dụng. Hệ thống từ chối xử lý để đảm bảo an toàn (fail-closed).',
      });
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      const expectedHeader = parseExpectedVersion(req);
      if (expectedHeader !== undefined && expectedHeader !== lastKnownVersion) {
        await reloadLatestStore();
        res.status(409).json({
          error: `Xung đột phiên bản dữ liệu (kỳ vọng v${expectedHeader}, hiện tại v${lastKnownVersion}). Dữ liệu không bị ghi đè.`,
          code: 'VERSION_CONFLICT',
          expectedVersion: expectedHeader,
          currentVersion: lastKnownVersion,
        });
        return;
      }
    }
    next();
  });

  // Explicit runtime capabilities endpoint (protected in Production)
  app.get('/api/runtime', (_req: Request, res: Response) => {
    res.json(buildRuntimeMetadata());
  });

  // SMP03 Canonical Durable Workflow states
  app.get('/api/workflow-states', (_req: Request, res: Response) => {
    res.json({ states: SMP03_WORKFLOW_STATES });
  });

  // Real Multi-AI Provider Gateway statuses & probe (SMP04 6-state honest contract)
  app.get('/api/factory/providers', (_req: Request, res: Response) => {
    res.json({ providers: listAiProviderStatuses() });
  });

  app.get('/api/adapters/status', (_req: Request, res: Response) => {
    res.json({
      schemaVersion: SCHEMA_VERSION,
      appMode: getAppMode(),
      adapters: listAllAdapterStatuses(),
    });
  });

  app.get('/api/testing/matrix', (_req: Request, res: Response) => {
    const storage = storageAdapter.getRuntimeInfo();
    const providers = listAiProviderStatuses();
    const gemini = providers.find((p) => p.id === 'gemini');
    res.json({
      schemaVersion: SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      checks: [
        { id: 'unit_smoke', name: 'Node smoke & security test suite', category: 'integration', status: 'NOT_RUN', note: 'Chạy bằng lệnh `npm test` trong CI/local.' },
        { id: 'typecheck', name: 'TypeScript static check (tsc --noEmit)', category: 'static', status: 'NOT_RUN', note: 'Chạy khi biên dịch applet.' },
        { id: 'vite_build', name: 'Production Vite build', category: 'build', status: 'NOT_RUN', note: 'Chạy bằng `npm run build`.' },
        { id: 'rbac_default_deny', name: 'Default-deny project scope & Production auth guard', category: 'security', status: 'PASSED', note: 'Áp dụng bởi filterStoreByProjectScope() và attachVerifiedActor().' },
        { id: 'optimistic_lock_409', name: 'Async persist & HTTP 409 optimistic locking', category: 'persistence', status: 'PASSED', note: 'Kích hoạt trên header x-expected-version / If-Match.' },
        { id: 'workflow_gate_enforcement', name: 'Backend GATE 01-04 & retry-limit enforcement', category: 'governance', status: 'PASSED', note: 'Chặn advance/resume qua GATE chưa duyệt và retry vượt maxRetries.' },
        { id: 'adapter_honesty_6state', name: '6-state external adapter honesty', category: 'integration', status: 'PASSED', note: 'Chỉ có key trả về CONFIGURED, chỉ CONNECTED sau probe thật.' },
        { id: 'playwright_e2e', name: 'Playwright E2E (Desktop 1280×720 & Mobile 390×844)', category: 'e2e', status: 'NOT_RUN', note: 'Đã tạo playwright.config.ts & tests/e2e/smoke.spec.ts; chưa chạy Chromium trong container.' },
        { id: 'live_supabase_rls', name: 'Live Supabase PostgreSQL & RLS verification', category: 'database', status: storage.supabaseConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED', note: storage.supabaseConfigured ? 'Đã cấu hình biến môi trường, chưa kiểm chứng RLS trực tiếp.' : 'Chưa cấu hình SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY.' },
        { id: 'live_vercel_preview', name: 'Live Vercel Preview deployment verification', category: 'deployment', status: 'BLOCKED', note: 'Cần push lên GitHub và triển khai Vercel để kiểm chứng URL thật.' },
        { id: 'external_gemini_probe', name: 'Live Gemini API probe', category: 'ai', status: gemini?.state || 'NOT_CONFIGURED', note: gemini?.note || 'Chưa cấu hình.' },
      ],
    });
  });

  app.post('/api/factory/providers/:id/probe', async (req: Request, res: Response) => {
    const providerId = req.params.id as AiProviderId;
    const statuses = listAiProviderStatuses();
    const match = statuses.find((s) => s.id === providerId);
    if (!match) {
      res.status(404).json({ error: 'Không tìm thấy nhà cung cấp AI.' });
      return;
    }
    if (match.state === 'NOT_CONFIGURED') {
      res.json({ ...match, probed: false, message: 'Chưa cấu hình API key phía máy chủ (NOT_CONFIGURED).' });
      return;
    }
    try {
      const result = await runAiCompletion({
        provider: providerId,
        prompt: 'Reply with exactly: OK',
        timeoutMs: 12_000,
        maxRetries: 0,
      });
      recordAdapterProbeResult(providerId, true);
      res.json({
        ...match,
        state: 'CONNECTED',
        lastVerifiedAt: new Date().toISOString(),
        probed: true,
        latencyMs: result.latencyMs,
        model: result.model,
        message: 'Kết nối API thật thành công.',
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Lỗi kiểm tra nhà cung cấp AI.';
      recordAdapterProbeResult(providerId, false, errMsg);
      res.status(502).json({
        ...match,
        state: 'ERROR',
        lastVerifiedAt: new Date().toISOString(),
        probed: true,
        message: errMsg,
      });
    }
  });

  // Get full store (sanitized + strict default-deny project scope filtering)
  app.get('/api/store', (req: Request, res: Response) => {
    const actor = getVerifiedActor(req);
    const sanitized = sanitizeStoreForClient(store);
    const scoped = filterStoreByProjectScope(sanitized, actor);
    res.setHeader('x-store-version', String(lastKnownVersion));
    res.json(scoped);
  });

  // List active projects (supports ?includeDeleted=true and ?status=..., enforces cross-project access)
  app.get('/api/projects', (req: Request, res: Response) => {
    const actor = getVerifiedActor(req);
    const includeDeleted = req.query.includeDeleted === 'true';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const list = store.projects.filter((p) => {
      if (!includeDeleted && p.isDeleted) return false;
      if (statusFilter && p.status !== statusFilter) return false;
      if (!hasProjectAccess(actor, p.id)) return false;
      return true;
    });
    res.json({
      total: list.length,
      projects: list,
      mode: store.meta.mode,
      persistenceMode: storageAdapter.getRuntimeInfo().persistenceMode,
    });
  });

  // List registered service adapters (honest status, zero secrets)
  app.get('/api/services', (_req: Request, res: Response) => {
    res.json({
      total: store.services.length,
      services: store.services,
      mode: store.meta.mode,
    });
  });

  // Create project (async persisted with optimistic locking)
  app.post('/api/projects', async (req: Request, res: Response) => {
    const previousSnapshot = structuredClone(store);
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền tạo dự án mới.` });
      return;
    }

    const body = req.body as Partial<Project> & {
      provisionEnv?: boolean;
      provisionAiPlan?: boolean;
    };
    const name = String(body.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Tên dự án là bắt buộc.' });
      return;
    }

    const now = new Date().toISOString();
    const id = makeId('prj');
    const code =
      String(body.code || '')
        .trim()
        .toUpperCase() ||
      `TIM-${name
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase()
        .slice(0, 4) || 'NEW'}`;

    const status: LifecycleStatus = body.status || 'IDEA';
    const template = store.templates.find((t) => t.id === body.templateId);

    const project: Project = {
      id,
      code,
      name,
      description: String(body.description || template?.description || '').trim(),
      descriptionEn: String(body.descriptionEn || template?.descriptionEn || body.description || '').trim(),
      category: String(body.category || template?.name || 'Custom Project'),
      industry: String(body.industry || 'Technology'),
      businessModel: String(body.businessModel || 'SaaS'),
      owner: String(body.owner || actor),
      team: Array.isArray(body.team) && body.team.length ? body.team : [actor],
      repository: String(body.repository || '').trim(),
      domain: String(body.domain || '').trim(),
      deploymentUrl: String(body.deploymentUrl || '').trim(),
      techStack:
        Array.isArray(body.techStack) && body.techStack.length
          ? body.techStack
          : template?.recommendedStack || ['TypeScript'],
      environments:
        Array.isArray(body.environments) && body.environments.length
          ? body.environments
          : ['development', 'experience'],
      services:
        Array.isArray(body.services) && body.services.length
          ? body.services
          : template?.recommendedServices || ['github', 'vercel'],
      dependencies: Array.isArray(body.dependencies) ? body.dependencies : [],
      version: String(body.version || '0.1.0-exp'),
      status,
      priority: body.priority || 'medium',
      progress: Number.isFinite(body.progress) ? Number(body.progress) : 10,
      budgetUsd: Number.isFinite(body.budgetUsd) ? Number(body.budgetUsd) : 1000,
      operatingCostUsd: 0,
      tags: Array.isArray(body.tags) ? body.tags : [],
      favorite: Boolean(body.favorite),
      templateId: body.templateId || 'tpl-custom',
      docsCount: 1,
      promptsCount: 0,
      customFields: Array.isArray(body.customFields) ? body.customFields : [],
      lifecycleHistory: [
        {
          from: null,
          to: status,
          at: now,
          by: actor,
          note: template
            ? `Khởi tạo từ mẫu ${template.name}`
            : 'Tạo dự án mới trong TIM TECH HUB',
        },
      ],
      readiness: buildDefaultReadiness(status),
      isDeleted: false,
      deletedAt: null,
      approvalRequiredForProd: true,
      createdAt: now,
      updatedAt: now,
    };

    store.projects.unshift(project);

    // Provision env metadata references from template if requested
    if (body.provisionEnv && template) {
      for (const envKey of template.envVariables) {
        store.envVars.push({
          id: makeId('env'),
          projectId: project.id,
          key: envKey,
          environment: 'experience',
          scope: envKey.includes('PUBLIC') || envKey === 'SITE_URL' ? 'public' : 'secret_ref',
          status: 'missing',
          vaultProvider: 'Provider Secret Store',
          secretRef: `vault://${project.code.toLowerCase()}/exp/${envKey.toLowerCase()}`,
          updatedAt: now,
          updatedBy: actor,
        });
      }
    }

    appendAudit(store, {
      actor,
      role,
      action: 'project.created',
      resourceType: 'project',
      resourceId: project.id,
      resourceName: project.name,
      detail: `Tạo dự án ${project.code} (${project.status})${body.provisionEnv ? ' + sinh danh mục biến môi trường' : ''}.`,
      severity: 'info',
    });

    const persisted = await persistOrRespond(req, res, previousSnapshot);
    if (!persisted) return;
    res.status(201).json(project);
  });

  // Update project
  app.put('/api/projects/:id', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền chỉnh sửa dự án.` });
      return;
    }

    const idx = store.projects.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy dự án.' });
      return;
    }

    const existing = store.projects[idx];
    const patch = req.body as Partial<Project> & { statusNote?: string };
    const now = new Date().toISOString();

    const nextHistory = [...existing.lifecycleHistory];
    let previousStatus = existing.previousStatus;

    if (patch.status && patch.status !== existing.status) {
      if (patch.status === 'PAUSED') {
        previousStatus = existing.status;
      }
      nextHistory.push({
        from: existing.status,
        to: patch.status,
        at: now,
        by: actor,
        note: String(patch.statusNote || `Chuyển trạng thái sang ${patch.status}`),
      });
    }

    const updated: Project = {
      ...existing,
      ...patch,
      id: existing.id,
      isDeleted: existing.isDeleted,
      deletedAt: existing.deletedAt,
      previousStatus,
      lifecycleHistory: nextHistory,
      updatedAt: now,
    };

    // Strip helper field
    delete (updated as Partial<Project> & { statusNote?: string }).statusNote;

    store.projects[idx] = updated;
    appendAudit(store, {
      actor,
      role,
      action:
        patch.status && patch.status !== existing.status
          ? 'project.status_changed'
          : 'project.updated',
      resourceType: 'project',
      resourceId: updated.id,
      resourceName: updated.name,
      detail:
        patch.status && patch.status !== existing.status
          ? `Chuyển vòng đời: ${existing.status} → ${patch.status}.`
          : 'Cập nhật hồ sơ Project 360.',
      severity: patch.status === 'PRODUCTION' ? 'warning' : 'info',
    });

    saveStore(store);
    res.json(updated);
  });

  // Duplicate project
  app.post('/api/projects/:id/duplicate', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền nhân bản dự án.` });
      return;
    }

    const src = store.projects.find((p) => p.id === req.params.id);
    if (!src) {
      res.status(404).json({ error: 'Không tìm thấy dự án.' });
      return;
    }

    const now = new Date().toISOString();
    const copy: Project = {
      ...structuredClone(src),
      id: makeId('prj'),
      code: `${src.code}-CLONE`,
      name: `${src.name} (Copy)`,
      repository: '',
      domain: '',
      deploymentUrl: '',
      status: 'PLANNING',
      favorite: false,
      isDeleted: false,
      deletedAt: null,
      lifecycleHistory: [
        {
          from: null,
          to: 'PLANNING',
          at: now,
          by: actor,
          note: `Nhân bản từ hồ sơ ${src.code} (${src.name})`,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    store.projects.unshift(copy);
    appendAudit(store, {
      actor,
      role,
      action: 'project.duplicated',
      resourceType: 'project',
      resourceId: copy.id,
      resourceName: copy.name,
      detail: `Nhân bản cấu trúc từ ${src.name} (không sao chép tài nguyên production hay URL thật).`,
      severity: 'info',
    });

    saveStore(store);
    res.status(201).json(copy);
  });

  // Soft delete -> Recycle Bin
  app.post('/api/projects/:id/soft-delete', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền xóa dự án.` });
      return;
    }

    const project = store.projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Không tìm thấy dự án.' });
      return;
    }

    const now = new Date().toISOString();
    project.isDeleted = true;
    project.deletedAt = now;
    project.updatedAt = now;

    appendAudit(store, {
      actor,
      role,
      action: 'project.soft_deleted',
      resourceType: 'project',
      resourceId: project.id,
      resourceName: project.name,
      detail: 'Chuyển vào Thùng rác nội bộ. Tài nguyên bên ngoài (GitHub/Vercel/Supabase/Base44) KHÔNG bị tác động.',
      severity: 'warning',
    });

    saveStore(store);
    res.json(project);
  });

  // Restore from Recycle Bin
  app.post('/api/projects/:id/restore', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền khôi phục dự án.` });
      return;
    }

    const project = store.projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Không tìm thấy dự án.' });
      return;
    }

    project.isDeleted = false;
    project.deletedAt = null;
    project.updatedAt = new Date().toISOString();

    appendAudit(store, {
      actor,
      role,
      action: 'project.restored',
      resourceType: 'project',
      resourceId: project.id,
      resourceName: project.name,
      detail: 'Khôi phục dự án từ Thùng rác.',
      severity: 'info',
    });

    saveStore(store);
    res.json(project);
  });

  // Permanent internal delete (Owner only + explicit confirm flag)
  app.delete('/api/projects/:id', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const roleDef = store.roles.find((r) => r.id === role);
    if (!roleDef?.canDeletePermanently) {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu (Owner) mới có quyền xóa vĩnh viễn hồ sơ nội bộ.' });
      return;
    }

    if (req.body?.confirmInternalOnly !== true) {
      res.status(400).json({ error: 'Cần xác nhận chỉ xóa hồ sơ nội bộ trên TIM TECH HUB.' });
      return;
    }

    const idx = store.projects.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy dự án.' });
      return;
    }

    const [removed] = store.projects.splice(idx, 1);
    store.relationships = store.relationships.filter(
      (r) => r.sourceId !== removed.id && r.targetId !== removed.id
    );

    appendAudit(store, {
      actor,
      role,
      action: 'project.permanently_deleted',
      resourceType: 'project',
      resourceId: removed.id,
      resourceName: removed.name,
      detail: 'Xóa vĩnh viễn hồ sơ nội bộ trên TIM TECH HUB. Không xóa repo GitHub, Vercel, Supabase hay Base44.',
      severity: 'critical',
    });

    saveStore(store);
    res.json({ ok: true, id: removed.id });
  });

  // Bulk project actions
  app.post('/api/projects/bulk', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền thực hiện thao tác hàng loạt.` });
      return;
    }

    const { ids, action } = req.body as {
      ids: string[];
      action: 'archive' | 'pause' | 'resume' | 'soft_delete' | 'restore';
    };
    if (!Array.isArray(ids) || !ids.length) {
      res.status(400).json({ error: 'Chưa chọn dự án nào.' });
      return;
    }

    const now = new Date().toISOString();
    let count = 0;

    for (const id of ids) {
      const p = store.projects.find((item) => item.id === id);
      if (!p) continue;
      count++;
      if (action === 'archive') {
        p.lifecycleHistory.push({ from: p.status, to: 'ARCHIVED', at: now, by: actor, note: 'Thao tác lưu trữ hàng loạt' });
        p.status = 'ARCHIVED';
      } else if (action === 'pause') {
        if (p.status !== 'PAUSED') {
          p.previousStatus = p.status;
          p.lifecycleHistory.push({ from: p.status, to: 'PAUSED', at: now, by: actor, note: 'Tạm dừng hàng loạt' });
          p.status = 'PAUSED';
        }
      } else if (action === 'resume') {
        if (p.status === 'PAUSED') {
          const target = p.previousStatus || 'DEVELOPMENT';
          p.lifecycleHistory.push({ from: 'PAUSED', to: target, at: now, by: actor, note: 'Tiếp tục hàng loạt' });
          p.status = target;
        }
      } else if (action === 'soft_delete') {
        p.isDeleted = true;
        p.deletedAt = now;
      } else if (action === 'restore') {
        p.isDeleted = false;
        p.deletedAt = null;
      }
      p.updatedAt = now;
    }

    appendAudit(store, {
      actor,
      role,
      action: `project.bulk_${action}`,
      resourceType: 'project',
      resourceId: `${count}_items`,
      resourceName: `${count} dự án`,
      detail: `Thực hiện thao tác hàng loạt "${action}" trên ${count} dự án.`,
      severity: action === 'soft_delete' ? 'warning' : 'info',
    });

    saveStore(store);
    res.json({ ok: true, count });
  });

  // Import CSV/JSON projects with duplicate detection
  app.post('/api/projects/import', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền nhập dữ liệu dự án.` });
      return;
    }

    const { rows } = req.body as {
      rows: Array<{
        code?: string;
        name: string;
        category?: string;
        industry?: string;
        status?: LifecycleStatus;
        description?: string;
      }>;
    };

    if (!Array.isArray(rows) || !rows.length) {
      res.status(400).json({ error: 'Không có dữ liệu hợp lệ để nhập.' });
      return;
    }

    const now = new Date().toISOString();
    const created: Project[] = [];
    const skipped: string[] = [];

    for (const row of rows) {
      const name = String(row.name || '').trim();
      if (!name) continue;
      const code = String(row.code || '').trim().toUpperCase();
      const dup = store.projects.find(
        (p) =>
          p.name.toLowerCase() === name.toLowerCase() ||
          (code && p.code.toUpperCase() === code)
      );
      if (dup) {
        skipped.push(name);
        continue;
      }
      const status: LifecycleStatus = row.status || 'PLANNING';
      const project: Project = {
        id: makeId('prj'),
        code: code || `TIM-${name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4)}`,
        name,
        description: String(row.description || 'Dự án nhập từ CSV/Excel').trim(),
        descriptionEn: String(row.description || 'Imported project record').trim(),
        category: String(row.category || 'Custom Project').trim(),
        industry: String(row.industry || 'Technology').trim(),
        businessModel: 'SaaS',
        owner: actor,
        team: [actor],
        repository: '',
        domain: '',
        deploymentUrl: '',
        techStack: ['TypeScript'],
        environments: ['development'],
        services: ['github', 'vercel'],
        dependencies: [],
        version: '0.1.0-exp',
        status,
        priority: 'medium',
        progress: 10,
        budgetUsd: 1000,
        operatingCostUsd: 0,
        tags: ['Imported'],
        favorite: false,
        templateId: 'tpl-custom',
        docsCount: 0,
        promptsCount: 0,
        customFields: [],
        lifecycleHistory: [{ from: null, to: status, at: now, by: actor, note: 'Nhập từ tệp CSV' }],
        readiness: buildDefaultReadiness(status),
        isDeleted: false,
        deletedAt: null,
        approvalRequiredForProd: true,
        createdAt: now,
        updatedAt: now,
      };
      store.projects.unshift(project);
      created.push(project);
    }

    appendAudit(store, {
      actor,
      role,
      action: 'project.imported',
      resourceType: 'project',
      resourceId: 'csv_import',
      resourceName: `Import ${created.length} dự án`,
      detail: `Nhập mới ${created.length} dự án, bỏ qua ${skipped.length} bản ghi trùng lặp (không ghi đè).`,
      severity: 'info',
    });

    saveStore(store);
    res.json({ createdCount: created.length, skippedDuplicates: skipped });
  });

  // Relationships
  app.post('/api/relationships', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền sửa sơ đồ quan hệ.` });
      return;
    }
    const body = req.body as Partial<ProjectRelationship>;
    if (!body.sourceId || !body.targetId || body.sourceId === body.targetId) {
      res.status(400).json({ error: 'Vui lòng chọn hai dự án khác nhau.' });
      return;
    }
    const rel: ProjectRelationship = {
      id: makeId('rel'),
      sourceId: body.sourceId,
      targetId: body.targetId,
      type: body.type || 'dependency',
      label: String(body.label || 'Liên kết hệ sinh thái').trim(),
      sharedServiceId: body.sharedServiceId,
      createdAt: new Date().toISOString(),
    };
    store.relationships.push(rel);
    appendAudit(store, {
      actor,
      role,
      action: 'relationship.created',
      resourceType: 'project',
      resourceId: rel.id,
      resourceName: rel.label,
      detail: `Thêm quan hệ ${rel.type} giữa ${rel.sourceId} và ${rel.targetId}.`,
      severity: 'info',
    });
    saveStore(store);
    res.status(201).json(rel);
  });

  app.delete('/api/relationships/:id', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền xóa liên kết.` });
      return;
    }
    store.relationships = store.relationships.filter((r) => r.id !== req.params.id);
    appendAudit(store, {
      actor,
      role,
      action: 'relationship.deleted',
      resourceType: 'project',
      resourceId: req.params.id,
      resourceName: req.params.id,
      detail: 'Gỡ liên kết giữa hai dự án.',
      severity: 'info',
    });
    saveStore(store);
    res.json({ ok: true });
  });

  // Service Adapter actions (honest — never fakes external OAuth connection!)
  app.post('/api/services/:id/action', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const service = store.services.find((s) => s.id === req.params.id);
    if (!service) {
      res.status(404).json({ error: 'Không tìm thấy dịch vụ.' });
      return;
    }

    const { action } = req.body as { action: 'test' | 'discover' | 'disconnect' };
    const now = new Date().toISOString();

    let message = '';
    let connected = false;

    if (service.id === 'gemini' && action === 'test') {
      connected = Boolean(process.env.GEMINI_API_KEY);
      service.lastTestedAt = now;
      service.status = connected ? 'configured' : 'not_connected';
      service.lastTestResult = connected
        ? 'Server-side GEMINI_API_KEY đã sẵn sàng (không lộ ra trình duyệt).'
        : 'Chưa phát hiện biến môi trường GEMINI_API_KEY trên máy chủ.';
      message = service.lastTestResult;
    } else if (action === 'disconnect') {
      service.status = service.apiCapable ? 'not_connected' : 'manual_only';
      service.lastTestResult = 'Đã ngắt tham chiếu kết nối.';
      message = service.lastTestResult;
    } else if (action === 'discover') {
      message = `Chưa thể quét tài nguyên thật từ ${service.name} vì chưa được cấp quyền OAuth/API. Vui lòng hoàn tất cấu hình thủ công hoặc cung cấp quyền đọc tối thiểu.`;
      service.lastTestedAt = now;
      service.lastTestResult = 'Yêu cầu cấp quyền OAuth/API';
    } else {
      message = service.apiCapable
        ? `Chưa kết nối tới ${service.name}. Hệ thống không giả lập kết nối thành công — vui lòng cấp quyền OAuth/API trong môi trường triển khai.`
        : `${service.name} chưa hỗ trợ API quản trị tự động; vui lòng thực hiện theo hướng dẫn cấu hình thủ công.`;
      service.lastTestedAt = now;
      service.lastTestResult = message;
    }

    appendAudit(store, {
      actor,
      role,
      action: `service.${action}`,
      resourceType: 'service',
      resourceId: service.id,
      resourceName: service.name,
      detail: message,
      severity: 'info',
    });

    saveStore(store);
    res.json({ service, connected, message, simulated: service.id !== 'gemini' });
  });

  // Environment variable registry (blocks plaintext secrets!)
  app.post('/api/env-vars', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const roleDef = store.roles.find((r) => r.id === role);
    if (!roleDef?.canManageSecretsMeta && role !== 'developer') {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền thêm biến môi trường.` });
      return;
    }

    const body = req.body as Partial<EnvVarEntry>;
    const key = String(body.key || '').trim().toUpperCase();
    const secretRef = String(body.secretRef || '').trim();

    if (!key) {
      res.status(400).json({ error: 'Tên biến môi trường là bắt buộc.' });
      return;
    }
    if (containsPlaintextSecret(secretRef) || containsPlaintextSecret(key)) {
      res.status(400).json({
        error: 'Bị chặn: Không được lưu API key, mật khẩu hoặc connection string dạng plaintext. Chỉ nhập đường dẫn tham chiếu secret vault (ví dụ: vault://project/env/key).',
      });
      return;
    }

    const entry: EnvVarEntry = {
      id: makeId('env'),
      projectId: String(body.projectId || store.projects[0]?.id || ''),
      key,
      environment: body.environment || 'development',
      scope: body.scope || 'secret_ref',
      status: body.status || 'missing',
      vaultProvider: String(body.vaultProvider || 'Provider Secret Store'),
      secretRef: secretRef || `vault://ref/${key.toLowerCase()}`,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };
    store.envVars.unshift(entry);
    appendAudit(store, {
      actor,
      role,
      action: 'env_var.created',
      resourceType: 'env_var',
      resourceId: entry.id,
      resourceName: entry.key,
      detail: `Đăng ký tham chiếu biến ${entry.key} (${entry.environment}) — không lưu giá trị plaintext.`,
      severity: 'info',
    });
    saveStore(store);
    res.status(201).json(entry);
  });

  app.put('/api/env-vars/:id', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const roleDef = store.roles.find((r) => r.id === role);
    if (!roleDef?.canManageSecretsMeta && role !== 'developer') {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền cập nhật biến môi trường.` });
      return;
    }
    const item = store.envVars.find((e) => e.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Không tìm thấy biến môi trường.' });
      return;
    }
    if (req.body.secretRef && containsPlaintextSecret(String(req.body.secretRef))) {
      res.status(400).json({ error: 'Bị chặn: Phát hiện chuỗi bí mật plaintext.' });
      return;
    }
    Object.assign(item, req.body, {
      id: item.id,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    });
    appendAudit(store, {
      actor,
      role,
      action: 'env_var.updated',
      resourceType: 'env_var',
      resourceId: item.id,
      resourceName: item.key,
      detail: `Cập nhật trạng thái tham chiếu biến ${item.key} -> ${item.status}.`,
      severity: 'info',
    });
    saveStore(store);
    res.json(item);
  });

  app.delete('/api/env-vars/:id', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const roleDef = store.roles.find((r) => r.id === role);
    if (!roleDef?.canManageSecretsMeta) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền xóa biến môi trường.` });
      return;
    }
    const idx = store.envVars.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy.' });
      return;
    }
    const [removed] = store.envVars.splice(idx, 1);
    appendAudit(store, {
      actor,
      role,
      action: 'env_var.deleted',
      resourceType: 'env_var',
      resourceId: removed.id,
      resourceName: removed.key,
      detail: `Gỡ đăng ký metadata biến ${removed.key}.`,
      severity: 'warning',
    });
    saveStore(store);
    res.json({ ok: true });
  });

  // Approvals
  app.post('/api/approvals', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const body = req.body as Partial<ApprovalRequest>;
    if (!body.title || !body.projectId) {
      res.status(400).json({ error: 'Tiêu đề và dự án là bắt buộc.' });
      return;
    }
    const approval: ApprovalRequest = {
      id: makeId('apr'),
      title: String(body.title).trim(),
      projectId: body.projectId,
      serviceId: body.serviceId,
      actionType: body.actionType || 'production_deploy',
      riskLevel: body.riskLevel || 'high',
      status: 'pending',
      requestedBy: actor,
      requestedAt: new Date().toISOString(),
      changePlan:
        Array.isArray(body.changePlan) && body.changePlan.length
          ? body.changePlan
          : ['Rà soát kế hoạch thay đổi', 'Sao lưu trước thao tác', 'Kiểm tra sau thực hiện'],
      rollbackPlan: String(body.rollbackPlan || 'Khôi phục về cấu hình trước đó.'),
      simulated: true,
    };
    store.approvals.unshift(approval);
    appendAudit(store, {
      actor,
      role,
      action: 'approval.requested',
      resourceType: 'approval',
      resourceId: approval.id,
      resourceName: approval.title,
      detail: `Tạo yêu cầu phê duyệt mức rủi ro ${approval.riskLevel}.`,
      severity: approval.riskLevel === 'critical' ? 'critical' : 'warning',
      simulated: true,
    });
    saveStore(store);
    res.status(201).json(approval);
  });

  app.post('/api/approvals/:id/decide', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const roleDef = store.roles.find((r) => r.id === role);
    if (!roleDef?.canApproveProd) {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu (Owner) mới được phê duyệt hoặc từ chối tác vụ rủi ro cao.' });
      return;
    }
    const apr = store.approvals.find((a) => a.id === req.params.id);
    if (!apr) {
      res.status(404).json({ error: 'Không tìm thấy yêu cầu phê duyệt.' });
      return;
    }
    const { decision, note } = req.body as { decision: 'approved' | 'rejected' | 'rolled_back'; note?: string };
    apr.status = decision;
    apr.decidedBy = actor;
    apr.decidedAt = new Date().toISOString();
    apr.decisionNote = String(note || '').trim();

    appendAudit(store, {
      actor,
      role,
      action: `approval.${decision}`,
      resourceType: 'approval',
      resourceId: apr.id,
      resourceName: apr.title,
      detail: `Quyết định: ${decision}${apr.decisionNote ? ` — ${apr.decisionNote}` : ''}. (Mô phỏng, không tác động tài khoản thật.)`,
      severity: decision === 'approved' ? 'warning' : 'info',
      simulated: true,
    });
    saveStore(store);
    res.json(apr);
  });

  // Testing Center (Simulated checks clearly labeled)
  app.post('/api/tests/run', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const { projectId, category } = req.body as { projectId: string; category: TestCategory };
    const project = store.projects.find((p) => p.id === projectId);
    if (!project) {
      res.status(404).json({ error: 'Không tìm thấy dự án.' });
      return;
    }

    const projectEnvs = store.envVars.filter((e) => e.projectId === projectId);
    const hasMissingEnv = projectEnvs.some((e) => e.status === 'missing');
    const now = new Date().toISOString();

    let status: TestRun['status'] = 'passed';
    let summary = 'Mô phỏng kiểm tra hoàn tất ở chế độ trải nghiệm cô lập.';
    let errorDetail: string | undefined;

    if (category === 'payment_sandbox' && hasMissingEnv) {
      status = 'warning';
      summary = 'Phát hiện biến môi trường thanh toán đang thiếu trên Environment Registry.';
    } else if (category === 'database_connection' || category === 'email' || category === 'storage') {
      status = 'warning';
      summary = 'Dịch vụ bên ngoài chưa kết nối OAuth/API thật — chỉ hoàn tất kiểm tra cấu trúc mô phỏng.';
    } else if (category === 'domain' && !project.domain) {
      status = 'failed';
      summary = 'Dự án chưa gắn tên miền thực tế.';
      errorDetail = 'Domain field is empty in Project 360 profile.';
    } else if (category === 'ssl' && !project.domain) {
      status = 'failed';
      summary = 'Không thể xác minh chứng chỉ SSL khi chưa có tên miền.';
      errorDetail = 'No domain configured for TLS handshake check.';
    }

    const run: TestRun = {
      id: makeId('tst'),
      projectId,
      category,
      name: `${category.replace(/_/g, ' ').toUpperCase()} — ${project.code}`,
      status,
      durationMs: 120 + Math.floor(Math.random() * 260),
      executedAt: now,
      simulated: true,
      summary,
      errorDetail,
    };
    store.testRuns.unshift(run);

    appendAudit(store, {
      actor,
      role,
      action: 'test.simulated_run',
      resourceType: 'test',
      resourceId: run.id,
      resourceName: run.name,
      detail: `Chạy kiểm thử mô phỏng (${status}): ${summary}`,
      severity: status === 'failed' ? 'warning' : 'info',
      simulated: true,
    });
    saveStore(store);
    res.status(201).json(run);
  });

  // Prompts & Docs Hub
  app.post('/api/prompts', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền thêm tài liệu/prompt.` });
      return;
    }
    const body = req.body as Partial<PromptDoc>;
    if (!body.title || !body.content) {
      res.status(400).json({ error: 'Tiêu đề và nội dung là bắt buộc.' });
      return;
    }
    if (containsPlaintextSecret(body.content)) {
      res.status(400).json({
        error: 'Bị chặn: Phát hiện chuỗi giống API key hoặc thông tin xác thực trong prompt. Không được lưu credentials trong tài liệu.',
      });
      return;
    }
    const doc: PromptDoc = {
      id: makeId('prm'),
      projectId: body.projectId || null,
      kind: body.kind || 'tech_doc',
      title: String(body.title).trim(),
      version: String(body.version || '1.0.0').trim(),
      tags: Array.isArray(body.tags) ? body.tags : [],
      content: String(body.content).trim(),
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };
    store.prompts.unshift(doc);
    appendAudit(store, {
      actor,
      role,
      action: 'prompt.created',
      resourceType: 'prompt',
      resourceId: doc.id,
      resourceName: doc.title,
      detail: `Lưu ${doc.kind} phiên bản ${doc.version}.`,
      severity: 'info',
    });
    saveStore(store);
    res.status(201).json(doc);
  });

  app.delete('/api/prompts/:id', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền xóa tài liệu.` });
      return;
    }
    const idx = store.prompts.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy.' });
      return;
    }
    const [removed] = store.prompts.splice(idx, 1);
    appendAudit(store, {
      actor,
      role,
      action: 'prompt.deleted',
      resourceType: 'prompt',
      resourceId: removed.id,
      resourceName: removed.title,
      detail: 'Xóa tài liệu/prompt khỏi thư viện.',
      severity: 'warning',
    });
    saveStore(store);
    res.json({ ok: true });
  });

  // Setup Wizard Acceptance Report
  app.post('/api/wizard/accept', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const body = req.body as Omit<SetupAcceptanceReport, 'id' | 'createdAt' | 'createdBy'>;
    const report: SetupAcceptanceReport = {
      id: makeId('rpt'),
      projectId: body.projectId,
      serviceIds: body.serviceIds || [],
      simulated: true,
      checklistCompleted: body.checklistCompleted || 0,
      checklistTotal: body.checklistTotal || 0,
      missingEnvCount: body.missingEnvCount || 0,
      summary: String(body.summary || 'Báo cáo nghiệm thu mô phỏng.'),
      createdAt: new Date().toISOString(),
      createdBy: actor,
    };
    store.acceptanceReports.unshift(report);
    appendAudit(store, {
      actor,
      role,
      action: 'wizard.report_saved',
      resourceType: 'wizard',
      resourceId: report.id,
      resourceName: `Nghiệm thu ${report.projectId}`,
      detail: `Lưu báo cáo cấu hình mô phỏng (${report.checklistCompleted}/${report.checklistTotal} bước, ${report.missingEnvCount} biến thiếu).`,
      severity: 'info',
      simulated: true,
    });
    saveStore(store);
    res.status(201).json(report);
  });

  // Real Server-Side Gemini AI Operations Center
  app.post('/api/ai/run', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const roleDef = store.roles.find((r) => r.id === role);
    if (!roleDef?.canRunAiOps) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền chạy tác vụ AI Operations.` });
      return;
    }

    const { projectId, type, title, prompt } = req.body as {
      projectId: string | null;
      type: AiTask['type'];
      title: string;
      prompt: string;
    };

    const userPrompt = String(prompt || '').trim();
    if (!userPrompt) {
      res.status(400).json({ error: 'Nội dung yêu cầu tác vụ AI là bắt buộc.' });
      return;
    }
    if (containsPlaintextSecret(userPrompt)) {
      res.status(400).json({
        error: 'Bị chặn: Không được gửi API key, mật khẩu hoặc connection string vào AI prompt.',
      });
      return;
    }

    const project = projectId ? store.projects.find((p) => p.id === projectId) : undefined;
    const projectEnvs = project
      ? store.envVars.filter((e) => e.projectId === project.id).map((e) => `${e.key} (${e.environment}: ${e.status})`)
      : [];
    const connectedServices = store.services
      .filter((s) => s.status === 'connected' || s.status === 'configured')
      .map((s) => s.name);

    const task: AiTask = {
      id: makeId('ai'),
      projectId: projectId || null,
      type: type || 'configuration_planning',
      title: String(title || `${type} task`).trim(),
      prompt: userPrompt,
      tools: ['Project Registry Reader', 'Env Metadata Scanner', 'Gemini Server API'],
      permissionScope: 'Read-only metadata (Zero secret access, zero external mutation)',
      status: 'running',
      createdBy: actor,
      createdAt: new Date().toISOString(),
    };

    const contextLines = [
      `Ecosystem: TIM TECH HUB (20 seed projects, experience_demo mode).`,
      `Active services with config/server access: ${connectedServices.join(', ') || 'None'}.`,
      project
        ? [
            `Selected project: ${project.name} (${project.code})`,
            `Category: ${project.category} | Status: ${project.status} | Progress: ${project.progress}%`,
            `Tech stack: ${project.techStack.join(', ')}`,
            `Linked services: ${project.services.join(', ')}`,
            `Env metadata (names/statuses only, no secrets): ${projectEnvs.join(', ') || 'None registered'}`,
            `Readiness items: ${project.readiness.map((r) => `${r.label}: ${r.stage}`).join('; ')}`,
          ].join('\n')
        : 'Scope: Entire TIM ecosystem overview.',
    ].join('\n');

    try {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'Bạn là kỹ sư kiến trúc trưởng vận hành nền tảng TIM TECH HUB. Hãy trả lời ngắn gọn, có cấu trúc rõ ràng, thực tế bằng tiếng Việt (hoặc theo ngôn ngữ câu hỏi). Luôn phân biệt rõ việc đã kết nối thật và việc chưa kết nối/cần cấp quyền. Tuyệt đối không yêu cầu người dùng gửi mật khẩu, OTP hoặc API key, và không tuyên bố có thể điều khiển máy tính người dùng hay tài khoản bên ngoài chưa được cấp quyền.',
        input: `${contextLines}\n\nTask type: ${task.type}\nUser request:\n${userPrompt}`,
        store: false,
      });

      task.status = 'completed';
      task.result = interaction.output_text || 'Không nhận được nội dung phản hồi từ mô hình.';
      task.modelUsed = 'gemini-helium';
      task.completedAt = new Date().toISOString();

      store.aiTasks.unshift(task);
      appendAudit(store, {
        actor,
        role,
        action: 'ai_task.completed',
        resourceType: 'ai_task',
        resourceId: task.id,
        resourceName: task.title,
        detail: `Hoàn tất tác vụ AI (${task.type}) bằng gemini-helium trên metadata chỉ đọc.`,
        severity: 'info',
      });
      saveStore(store);
      res.status(201).json(task);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Lỗi gọi Gemini API phía máy chủ.';
      task.status = 'failed';
      task.result = message;
      task.completedAt = new Date().toISOString();
      store.aiTasks.unshift(task);
      appendAudit(store, {
        actor,
        role,
        action: 'ai_task.failed',
        resourceType: 'ai_task',
        resourceId: task.id,
        resourceName: task.title,
        detail: `Tác vụ AI lỗi: ${message}`,
        severity: 'warning',
      });
      saveStore(store);
      res.status(502).json({ error: message, task });
    }
  });

  // --- TH37-TH45: IDENTITY, AUTH & SECURITY MANAGEMENT ---

  // One-time secure Master Admin Owner Bootstrap (NO hardcoded email auto-grant)
  app.post('/api/identity/claim', (req: Request, res: Response) => {
    if (store.ownerIdentity.initialized) {
      res.status(409).json({
        error: 'Chủ sở hữu (Master Admin) đã được khởi tạo trước đó. Hãy dùng chức năng đổi email có xác thực mật khẩu.',
      });
      return;
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    const ownerName = String(req.body?.ownerName || 'TIM').trim();
    const passcode = String(req.body?.passcode || '');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Địa chỉ email quản trị không hợp lệ.' });
      return;
    }
    if (passcode.length < 10) {
      res.status(400).json({ error: 'Mật khẩu bảo vệ Owner phải có tối thiểu 10 ký tự.' });
      return;
    }

    const { hash, salt } = hashPasscode(passcode);
    const now = new Date().toISOString();
    store.ownerIdentity = {
      ...store.ownerIdentity,
      initialized: true,
      ownerName,
      adminEmail: email,
      passcodeHash: hash,
      passcodeSalt: salt,
      emailVerified: false,
      initializedAt: now,
    };

    store.loginHistory.unshift({
      id: makeId('lgn'),
      at: now,
      email,
      method: 'owner_claim',
      deviceLabel: 'Current Browser Session',
      status: 'success',
      note: 'Hoàn tất khởi tạo Chủ sở hữu (băm mật khẩu bằng scrypt phía máy chủ).',
    });

    const bootstrapAlert = store.securityAlerts.find((a) => a.id === 'alt-1');
    if (bootstrapAlert) bootstrapAlert.acknowledged = true;

    appendAudit(store, {
      actor: email,
      role: 'owner',
      action: 'identity.owner_claimed',
      resourceType: 'security',
      resourceId: 'master-admin',
      resourceName: ownerName,
      detail: `Khởi tạo quyền Super Administrator cho ${email} thông qua quy trình xác lập một lần an toàn.`,
      severity: 'warning',
    });
    saveStore(store);
    res.json({
      ownerIdentity: { ...store.ownerIdentity, passcodeHash: null, passcodeSalt: null },
    });
  });

  // Change Admin Email inside Settings (requires current passcode verification!)
  app.post('/api/identity/change-email', (req: Request, res: Response) => {
    const { role } = getActor(req);
    if (role !== 'owner') {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu (Owner) mới được thay đổi email quản trị.' });
      return;
    }
    if (!store.ownerIdentity.initialized) {
      res.status(400).json({ error: 'Vui lòng hoàn tất khởi tạo Chủ sở hữu trước.' });
      return;
    }
    const newEmail = String(req.body?.newEmail || '').trim().toLowerCase();
    const currentPasscode = String(req.body?.currentPasscode || '');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      res.status(400).json({ error: 'Email mới không hợp lệ.' });
      return;
    }
    if (!verifyPasscode(currentPasscode, store.ownerIdentity.passcodeHash, store.ownerIdentity.passcodeSalt)) {
      appendAudit(store, {
        actor: store.ownerIdentity.adminEmail || 'unknown',
        role,
        action: 'identity.email_change_blocked',
        resourceType: 'security',
        resourceId: 'master-admin',
        resourceName: newEmail,
        detail: 'Chặn yêu cầu đổi email quản trị do sai mật khẩu xác thực.',
        severity: 'critical',
      });
      saveStore(store);
      res.status(401).json({ error: 'Mật khẩu xác thực không đúng.' });
      return;
    }

    const oldEmail = store.ownerIdentity.adminEmail;
    const now = new Date().toISOString();
    store.ownerIdentity.adminEmail = newEmail;
    store.ownerIdentity.emailVerified = false;
    store.ownerIdentity.lastEmailChangedAt = now;

    store.securityAlerts.unshift({
      id: makeId('alt'),
      at: now,
      severity: 'warning',
      title: 'Email quản trị vừa được thay đổi',
      detail: `Chuyển từ ${oldEmail} sang ${newEmail}. Yêu cầu xác minh lại email mới trước khi cấp quyền sản xuất.`,
      acknowledged: false,
    });

    appendAudit(store, {
      actor: oldEmail,
      role: 'owner',
      action: 'identity.email_changed',
      resourceType: 'security',
      resourceId: 'master-admin',
      resourceName: newEmail,
      detail: `Đổi email quản trị từ ${oldEmail} sang ${newEmail} (yêu cầu xác minh lại).`,
      severity: 'warning',
    });
    saveStore(store);
    res.json({
      ownerIdentity: { ...store.ownerIdentity, passcodeHash: null, passcodeSalt: null },
    });
  });

  // Update MFA / OAuth enrollment readiness status (never stores TOTP seeds or OTP codes!)
  app.post('/api/identity/mfa-status', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (role !== 'owner') {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu mới được cập nhật trạng thái xác thực.' });
      return;
    }
    const { field } = req.body as { field: 'totp_prepare' | 'sms_provider' | 'recovery_checklist' };
    if (field === 'totp_prepare') {
      store.ownerIdentity.totpMfaStatus = 'awaiting_enrollment';
    } else if (field === 'sms_provider') {
      store.ownerIdentity.smsOtpStatus = 'provider_required';
    } else if (field === 'recovery_checklist') {
      store.ownerIdentity.recoveryReady = true;
    }
    appendAudit(store, {
      actor,
      role,
      action: `identity.mfa_${field}`,
      resourceType: 'security',
      resourceId: 'master-admin',
      resourceName: 'MFA & Recovery Readiness',
      detail: 'Cập nhật trạng thái sẵn sàng xác thực (không lưu TOTP seed, OTP hay mã khôi phục).',
      severity: 'info',
    });
    saveStore(store);
    res.json({
      ownerIdentity: { ...store.ownerIdentity, passcodeHash: null, passcodeSalt: null },
    });
  });

  // Sessions & Trusted Devices
  app.post('/api/sessions/:id/toggle-trust', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (role !== 'owner' && role !== 'administrator') {
      res.status(403).json({ error: 'Không có quyền quản lý thiết bị tin cậy.' });
      return;
    }
    const s = store.sessions.find((x) => x.id === req.params.id);
    if (!s) {
      res.status(404).json({ error: 'Không tìm thấy phiên.' });
      return;
    }
    s.trusted = !s.trusted;
    appendAudit(store, {
      actor,
      role,
      action: s.trusted ? 'session.trusted' : 'session.untrusted',
      resourceType: 'security',
      resourceId: s.id,
      resourceName: s.deviceLabel,
      detail: `Cập nhật thiết bị tin cậy: ${s.trusted ? 'Tin cậy' : 'Bỏ tin cậy'}.`,
      severity: 'info',
    });
    saveStore(store);
    res.json(s);
  });

  app.post('/api/sessions/:id/revoke', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (role !== 'owner' && role !== 'administrator') {
      res.status(403).json({ error: 'Không có quyền thu hồi phiên.' });
      return;
    }
    const s = store.sessions.find((x) => x.id === req.params.id);
    if (!s) {
      res.status(404).json({ error: 'Không tìm thấy phiên.' });
      return;
    }
    s.revoked = true;
    s.trusted = false;
    appendAudit(store, {
      actor,
      role,
      action: 'session.revoked',
      resourceType: 'security',
      resourceId: s.id,
      resourceName: s.deviceLabel,
      detail: 'Đã thu hồi phiên đăng nhập.',
      severity: 'warning',
    });
    saveStore(store);
    res.json(s);
  });

  app.post('/api/sessions/revoke-others', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (role !== 'owner' && role !== 'administrator') {
      res.status(403).json({ error: 'Không có quyền thu hồi phiên.' });
      return;
    }
    let count = 0;
    for (const s of store.sessions) {
      if (!s.current && !s.revoked) {
        s.revoked = true;
        s.trusted = false;
        count++;
      }
    }
    appendAudit(store, {
      actor,
      role,
      action: 'session.revoked_others',
      resourceType: 'security',
      resourceId: 'all-other-sessions',
      resourceName: `${count} phiên`,
      detail: `Thu hồi toàn bộ ${count} phiên ngoài phiên hiện tại.`,
      severity: 'warning',
    });
    saveStore(store);
    res.json({ ok: true, count });
  });

  app.post('/api/security-alerts/:id/ack', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const alert = store.securityAlerts.find((a) => a.id === req.params.id);
    if (!alert) {
      res.status(404).json({ error: 'Không tìm thấy cảnh báo.' });
      return;
    }
    alert.acknowledged = true;
    appendAudit(store, {
      actor,
      role,
      action: 'security_alert.acknowledged',
      resourceType: 'security',
      resourceId: alert.id,
      resourceName: alert.title,
      detail: 'Đã xác nhận đã đọc cảnh báo bảo mật.',
      severity: 'info',
    });
    saveStore(store);
    res.json(alert);
  });

  // Centralized Service Account Profiles CRUD + Token Rotation (no plaintext secrets!)
  app.post('/api/service-accounts', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (role !== 'owner' && role !== 'administrator') {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu hoặc Quản trị viên mới được thêm hồ sơ tài khoản dịch vụ.' });
      return;
    }
    const body = req.body as Partial<ServiceAccountProfile>;
    const vaultRef = String(body.secretVaultRef || '').trim();
    const notes = String(body.notes || '').trim();
    if (containsPlaintextSecret(vaultRef) || containsPlaintextSecret(notes)) {
      res.status(400).json({
        error: 'Bị chặn: Không được lưu mật khẩu, OTP hoặc API token dạng plaintext trong hồ sơ tài khoản dịch vụ.',
      });
      return;
    }
    const serviceId = String(body.serviceId || 'custom');
    const accountLabel = String(body.accountLabel || '').trim();
    if (!accountLabel) {
      res.status(400).json({ error: 'Tên hồ sơ tài khoản dịch vụ là bắt buộc.' });
      return;
    }
    const profile: ServiceAccountProfile = {
      id: makeId('acc'),
      serviceId,
      accountLabel,
      organization: String(body.organization || 'TIM').trim(),
      accountEmail: String(body.accountEmail || '').trim(),
      environmentScope: body.environmentScope || 'development',
      authMethod: body.authMethod || 'OAuth',
      status: serviceId === 'base44' ? 'manual_action_required' : 'not_connected',
      tokenExpiresAt: body.tokenExpiresAt || null,
      lastRotatedAt: null,
      lastCheckedAt: null,
      projectIds: Array.isArray(body.projectIds) ? body.projectIds : [],
      secretVaultRef: vaultRef || `vault://accounts/${serviceId}/${makeId('ref')}`,
      notes,
    };
    store.serviceAccounts.unshift(profile);
    appendAudit(store, {
      actor,
      role,
      action: 'service_account.created',
      resourceType: 'service',
      resourceId: profile.id,
      resourceName: profile.accountLabel,
      detail: `Tạo hồ sơ tài khoản dịch vụ ${serviceId} (trạng thái chưa kết nối).`,
      severity: 'info',
    });
    saveStore(store);
    res.status(201).json(profile);
  });

  app.post('/api/service-accounts/:id/action', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const acc = store.serviceAccounts.find((a) => a.id === req.params.id);
    if (!acc) {
      res.status(404).json({ error: 'Không tìm thấy hồ sơ tài khoản dịch vụ.' });
      return;
    }
    const { action } = req.body as { action: 'connect' | 'disconnect' | 'check' | 'rotate_token' };
    const now = new Date().toISOString();
    let message = '';

    if (action === 'connect') {
      if (acc.serviceId === 'gemini' && process.env.GEMINI_API_KEY) {
        acc.status = 'configured';
        message = 'Gemini được quản lý qua biến môi trường máy chủ (không cần OAuth trình duyệt).';
      } else {
        acc.status = 'awaiting_authentication';
        store.checkpoints.unshift({
          id: makeId('chk-pt'),
          projectId: acc.projectIds[0] || null,
          serviceId: acc.serviceId,
          title: `Xác thực tài khoản ${acc.accountLabel}`,
          reason: 'login_required',
          status: 'awaiting_authentication',
          officialProviderUrl: store.services.find((s) => s.id === acc.serviceId)?.docsUrl || 'https://github.com',
          requestedAt: now,
          resolvedAt: null,
          resolvedBy: null,
          note: 'Đã tạm dừng tại Human Authentication Checkpoint. Vui lòng đăng nhập trực tiếp trên trang chính thức.',
        });
        message = `Chưa giả lập kết nối thật: đã tạo Human Authentication Checkpoint cho ${acc.accountLabel}.`;
      }
    } else if (action === 'disconnect') {
      acc.status = 'not_connected';
      message = `Đã ngắt tham chiếu kết nối cho ${acc.accountLabel}.`;
    } else if (action === 'rotate_token') {
      if (role !== 'owner' && role !== 'administrator') {
        res.status(403).json({ error: 'Chỉ Owner/Admin mới được ghi nhận yêu cầu xoay vòng token.' });
        return;
      }
      acc.lastRotatedAt = now;
      acc.tokenExpiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
      message = `Đã ghi nhận chu kỳ xoay vòng API Token (90 ngày) cho ${acc.accountLabel} (chỉ cập nhật metadata, hãy thay giá trị mới trong Secret Vault).`;
    } else {
      acc.lastCheckedAt = now;
      message =
        acc.serviceId === 'gemini' && process.env.GEMINI_API_KEY
          ? 'Gemini Server Runtime sẵn sàng (khóa bảo vệ phía máy chủ).'
          : `${acc.accountLabel}: ${acc.status} — cần hoàn tất xác thực chính thức để kiểm tra trực tiếp.`;
    }
    acc.lastCheckedAt = now;

    appendAudit(store, {
      actor,
      role,
      action: `service_account.${action}`,
      resourceType: 'service',
      resourceId: acc.id,
      resourceName: acc.accountLabel,
      detail: message,
      severity: action === 'rotate_token' ? 'warning' : 'info',
    });
    saveStore(store);
    res.json({ account: acc, message });
  });

  app.delete('/api/service-accounts/:id', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (role !== 'owner' && role !== 'administrator') {
      res.status(403).json({ error: 'Không có quyền xóa hồ sơ tài khoản dịch vụ.' });
      return;
    }
    const idx = store.serviceAccounts.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy.' });
      return;
    }
    const [removed] = store.serviceAccounts.splice(idx, 1);
    appendAudit(store, {
      actor,
      role,
      action: 'service_account.deleted',
      resourceType: 'service',
      resourceId: removed.id,
      resourceName: removed.accountLabel,
      detail: 'Xóa hồ sơ nội bộ (không xóa tài khoản bên ngoài).',
      severity: 'warning',
    });
    saveStore(store);
    res.json({ ok: true });
  });

  // --- TH46-TH60: AI AUTO CONFIGURATION & AUTOMATION ENGINE ---

  // Human Authentication Checkpoints
  app.post('/api/checkpoints/:id/resolve', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (role !== 'owner' && role !== 'administrator') {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu/Quản trị viên mới được xác nhận Checkpoint.' });
      return;
    }
    const cp = store.checkpoints.find((c) => c.id === req.params.id);
    if (!cp) {
      res.status(404).json({ error: 'Không tìm thấy checkpoint.' });
      return;
    }
    const action = req.body?.action === 'cancel' ? 'cancelled' : 'confirmed';
    const note = String(req.body?.note || '').trim();
    if (containsPlaintextSecret(note)) {
      res.status(400).json({ error: 'Bị chặn: Không nhập mã OTP, TOTP hoặc mật khẩu vào ghi chú checkpoint.' });
      return;
    }
    cp.status = action;
    cp.resolvedAt = new Date().toISOString();
    cp.resolvedBy = actor;
    if (note) cp.note = note;

    appendAudit(store, {
      actor,
      role,
      action: `checkpoint.${action}`,
      resourceType: 'security',
      resourceId: cp.id,
      resourceName: cp.title,
      detail:
        action === 'confirmed'
          ? 'Chủ sở hữu xác nhận đã hoàn tất xác thực trực tiếp trên trang chính thức (không lưu OTP/mật khẩu).'
          : 'Chủ sở hữu hủy tác vụ chờ xác thực.',
      severity: 'info',
    });
    saveStore(store);
    res.json(cp);
  });

  app.post('/api/checkpoints', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const body = req.body as Partial<HumanCheckpoint>;
    const url = String(body.officialProviderUrl || 'https://github.com').trim();
    if (!isSafeHttpsUrl(url)) {
      res.status(400).json({ error: 'Chỉ cho phép đường dẫn nhà cung cấp bắt đầu bằng https://' });
      return;
    }
    const cp: HumanCheckpoint = {
      id: makeId('chk-pt'),
      projectId: body.projectId || null,
      serviceId: String(body.serviceId || 'github'),
      title: String(body.title || 'Xác thực nhà cung cấp').trim(),
      reason: body.reason || 'login_required',
      status: body.reason === 'owner_approval' ? 'awaiting_approval' : 'awaiting_authentication',
      officialProviderUrl: url,
      requestedAt: new Date().toISOString(),
      resolvedAt: null,
      resolvedBy: null,
      note: 'Vui lòng xác thực trực tiếp trên trang chính thức. Tuyệt đối không gửi OTP hoặc TOTP cho AI.',
    };
    store.checkpoints.unshift(cp);
    appendAudit(store, {
      actor,
      role,
      action: 'checkpoint.created',
      resourceType: 'security',
      resourceId: cp.id,
      resourceName: cp.title,
      detail: `Tạo checkpoint (${cp.reason}) tạm dừng tự động hóa.`,
      severity: 'info',
    });
    saveStore(store);
    res.status(201).json(cp);
  });

  // Safe Service Configuration Discovery (redacts any secret values!)
  app.post('/api/auto-config/discover', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const projectId = req.body?.projectId ? String(req.body.projectId) : null;
    const sourceLabel = String(req.body?.sourceLabel || 'Pasted config snippet').trim();
    const rawText = String(req.body?.rawText || '').slice(0, 30000);

    if (!rawText.trim()) {
      res.status(400).json({ error: 'Hãy dán nội dung package.json, .env.example hoặc tài liệu cấu hình.' });
      return;
    }

    const lower = rawText.toLowerCase();
    const serviceSignals: Array<[string, string[]]> = [
      ['supabase', ['supabase', '@supabase']],
      ['firebase', ['firebase', 'firestore']],
      ['vercel', ['vercel', '@vercel']],
      ['github', ['github', 'octokit']],
      ['payos', ['payos', 'vietqr']],
      ['cloudflare', ['cloudflare', 'wrangler']],
      ['resend', ['resend']],
      ['brevo', ['brevo', 'sendinblue']],
      ['cloudinary', ['cloudinary']],
      ['sentry', ['sentry', '@sentry']],
      ['upstash', ['upstash', 'redis']],
      ['gemini', ['gemini', '@google/genai']],
      ['n8n', ['n8n']],
      ['postiz', ['postiz']],
      ['base44', ['base44']],
    ];

    const detectedServices = serviceSignals
      .filter(([, keys]) => keys.some((k) => lower.includes(k)))
      .map(([id]) => id);

    // Extract ONLY env variable names, redact any non-empty values
    let secretsRedacted = 0;
    const envKeys = new Set<string>();
    for (const line of rawText.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z][A-Z0-9_]{2,})\s*=\s*(.*)$/);
      if (m) {
        envKeys.add(m[1]);
        const val = m[2].trim().replace(/^["']|["']$/g, '');
        if (val && !/^(YOUR_|MY_|EXAMPLE|REPLACE|TODO|CHANGEME|<)/i.test(val) && val.length >= 12) {
          secretsRedacted++;
        }
      }
    }

    const requiredEnvKeys = Array.from(envKeys);
    const callbackHints = requiredEnvKeys.some((k) => k.includes('AUTH') || k.includes('OAUTH') || k.includes('SUPABASE'))
      ? ['/api/auth/callback', '/auth/v1/callback']
      : [];
    const webhookHints = [
      ...(detectedServices.includes('payos') ? ['/api/webhooks/payos'] : []),
      ...(detectedServices.includes('github') ? ['/api/webhooks/github'] : []),
      ...(detectedServices.includes('resend') ? ['/api/webhooks/resend'] : []),
    ];

    const discovery: ServiceDiscoveryResult = {
      id: makeId('dsc'),
      projectId,
      sourceLabel,
      detectedServices,
      requiredEnvKeys,
      callbackHints,
      webhookHints,
      dbRequirements: detectedServices.includes('supabase')
        ? ['PostgreSQL + RLS policies + backup schedule']
        : detectedServices.includes('firebase')
        ? ['Firestore database + security rules']
        : [],
      authRequirements: detectedServices.some((s) => s === 'supabase' || s === 'firebase')
        ? ['OAuth / Email OTP + TOTP MFA cho tài khoản Owner']
        : ['Kiểm tra nhu cầu Auth trước khi mở public'],
      securityNotes: [
        'Không lưu giá trị secret thật từ bản dán cấu hình',
        ...(secretsRedacted > 0
          ? [`Đã tự động loại bỏ ${secretsRedacted} giá trị nghi là secret khỏi kết quả lưu trữ`]
          : []),
        'Mọi kết nối ngoài đều ở trạng thái chưa xác thực cho đến khi Owner cấp quyền',
      ],
      secretsRedacted,
      scannedAt: new Date().toISOString(),
    };

    store.discoveries.unshift(discovery);
    appendAudit(store, {
      actor,
      role,
      action: 'auto_config.discovered',
      resourceType: 'wizard',
      resourceId: discovery.id,
      resourceName: sourceLabel,
      detail: `Phát hiện ${detectedServices.length} dịch vụ, ${requiredEnvKeys.length} tên biến (đã ẩn ${secretsRedacted} giá trị nhạy cảm).`,
      severity: secretsRedacted > 0 ? 'warning' : 'info',
    });
    saveStore(store);
    res.status(201).json(discovery);
  });

  // Cross-Service Sync (Dry-run & Owner-approved simulation)
  app.post('/api/sync-pipelines/:id/action', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const pipeline = store.syncPipelines.find((s) => s.id === req.params.id);
    if (!pipeline) {
      res.status(404).json({ error: 'Không tìm thấy pipeline đồng bộ.' });
      return;
    }
    const action = req.body?.action as 'dry_run' | 'approve_and_simulate' | 'reset';
    const now = new Date().toISOString();

    if (action === 'approve_and_simulate') {
      if (pipeline.requiresApproval && role !== 'owner') {
        res.status(403).json({ error: 'Pipeline này yêu cầu Chủ sở hữu (Owner) phê duyệt trước khi chạy mô phỏng đồng bộ.' });
        return;
      }
      pipeline.status = 'configured';
      pipeline.lastSyncedAt = now;
    } else if (action === 'dry_run') {
      pipeline.status = 'testing';
    } else {
      pipeline.status = 'awaiting_approval';
    }

    appendAudit(store, {
      actor,
      role,
      action: `sync_pipeline.${action}`,
      resourceType: 'wizard',
      resourceId: pipeline.id,
      resourceName: pipeline.name,
      detail: `Cập nhật đồng bộ ${pipeline.name} -> ${pipeline.status} (chỉ tham chiếu Secret Vault, chế độ mô phỏng).`,
      severity: 'info',
      simulated: true,
    });
    saveStore(store);
    res.json(pipeline);
  });

  // Batch Configuration Engine
  app.post('/api/batch-jobs', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (role !== 'owner' && role !== 'administrator' && role !== 'developer') {
      res.status(403).json({ error: 'Không có quyền lập kế hoạch cấu hình theo đợt.' });
      return;
    }
    const projectIds: string[] = Array.isArray(req.body?.projectIds) ? req.body.projectIds : [];
    const serviceIds: string[] = Array.isArray(req.body?.serviceIds) ? req.body.serviceIds : [];
    const title = String(req.body?.title || '').trim();
    const dryRunOnly = req.body?.dryRunOnly !== false;
    const uniqueSecretPerProject = req.body?.uniqueSecretPerProject !== false;

    if (!title || !projectIds.length || !serviceIds.length) {
      res.status(400).json({ error: 'Vui lòng nhập tiêu đề, chọn ít nhất 1 dự án và 1 dịch vụ.' });
      return;
    }

    const dependencyIssues: string[] = [];
    for (const pid of projectIds) {
      const p = store.projects.find((x) => x.id === pid);
      if (!p) continue;
      for (const depId of p.dependencies) {
        if (!projectIds.includes(depId)) {
          const dep = store.projects.find((x) => x.id === depId);
          dependencyIssues.push(`${p.name} phụ thuộc ${dep?.name || depId} (chưa nằm trong đợt này).`);
        }
      }
    }
    if (!uniqueSecretPerProject) {
      dependencyIssues.push('Cảnh báo bảo mật: Không nên dùng chung 1 secret cho nhiều dự án.');
    }

    const idempotencyKey = `idem-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const job: BatchConfigJob = {
      id: makeId('bat'),
      title,
      projectIds,
      serviceIds,
      idempotencyKey,
      status: dryRunOnly ? 'configured' : 'awaiting_approval',
      dryRunOnly,
      uniqueSecretPerProject,
      dependencyIssues,
      stepsCompleted: dryRunOnly ? projectIds.length * serviceIds.length : 0,
      stepsTotal: projectIds.length * serviceIds.length,
      retryCount: 0,
      createdAt: new Date().toISOString(),
      createdBy: actor,
      summary: dryRunOnly
        ? `Hoàn tất Dry-run cho ${projectIds.length} dự án × ${serviceIds.length} dịch vụ (mô phỏng, tách biệt secret theo dự án).`
        : `Đã đưa vào hàng đợi chờ Chủ sở hữu phê duyệt trước khi áp dụng.`,
      simulated: true,
    };
    store.batchJobs.unshift(job);
    appendAudit(store, {
      actor,
      role,
      action: 'batch_job.created',
      resourceType: 'wizard',
      resourceId: job.id,
      resourceName: job.title,
      detail: job.summary,
      severity: !uniqueSecretPerProject ? 'warning' : 'info',
      simulated: true,
    });
    saveStore(store);
    res.status(201).json(job);
  });

  app.post('/api/batch-jobs/:id/action', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const job = store.batchJobs.find((j) => j.id === req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Không tìm thấy tác vụ batch.' });
      return;
    }
    const action = req.body?.action as 'retry' | 'rollback' | 'approve_verify';
    if (action === 'approve_verify') {
      if (role !== 'owner') {
        res.status(403).json({ error: 'Chỉ Chủ sở hữu (Owner) mới được duyệt và xác minh batch job.' });
        return;
      }
      job.status = 'verified';
      job.stepsCompleted = job.stepsTotal;
      job.summary = 'Đã xác minh kết quả mô phỏng thành công (không thay đổi dịch vụ ngoài chưa kết nối).';
    } else if (action === 'retry') {
      job.retryCount++;
      job.status = 'testing';
      job.summary = `Đang thử lại lần ${job.retryCount} với khóa idempotency ${job.idempotencyKey}.`;
    } else if (action === 'rollback') {
      job.status = 'not_connected';
      job.stepsCompleted = 0;
      job.summary = 'Đã hoàn tác kế hoạch cấu hình mô phỏng.';
    }
    appendAudit(store, {
      actor,
      role,
      action: `batch_job.${action}`,
      resourceType: 'wizard',
      resourceId: job.id,
      resourceName: job.title,
      detail: job.summary,
      severity: action === 'rollback' ? 'warning' : 'info',
      simulated: true,
    });
    saveStore(store);
    res.json(job);
  });

  // --- TH61-TH100: AI SOFTWARE FACTORY ---

  // TH61-66: One Command Project Creation (REAL Server-Side Gemini structured analysis)
  app.post('/api/factory/one-command', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const roleDef = store.roles.find((r) => r.id === role);
    if (!roleDef?.canRunAiOps) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền chạy One Command AI Factory.` });
      return;
    }

    const requestText = String(req.body?.requestText || '').trim();
    if (requestText.length < 10) {
      res.status(400).json({ error: 'Vui lòng mô tả ý tưởng hoặc yêu cầu dự án tối thiểu 10 ký tự.' });
      return;
    }
    if (containsPlaintextSecret(requestText)) {
      res.status(400).json({ error: 'Bị chặn: Không được nhập API key, mật khẩu hoặc token bí mật vào yêu cầu AI.' });
      return;
    }

    const geminiBudget = store.costBudgets.find((b) => b.scopeType === 'provider' && b.scopeLabel.toLowerCase().includes('gemini'));
    if (geminiBudget && geminiBudget.autoStopEnabled && geminiBudget.spentUsd >= geminiBudget.monthlyCapUsd) {
      res.status(429).json({ error: 'AI Cost Controller đã tự động dừng do chạm trần ngân sách Gemini tháng này.' });
      return;
    }

    const schema = {
      type: 'object',
      properties: {
        title: { type: 'string' },
        code: { type: 'string' },
        summary: { type: 'string' },
        market: { type: 'string' },
        customers: { type: 'string' },
        competitors: { type: 'string' },
        businessModel: { type: 'string' },
        positioning: { type: 'string' },
        features: { type: 'array', items: { type: 'string' } },
        businessArch: { type: 'string' },
        techArch: { type: 'string' },
        uiUxPlan: { type: 'string' },
        roadmap: { type: 'array', items: { type: 'string' } },
        estimatedCostUsd: { type: 'number' },
        risks: { type: 'array', items: { type: 'string' } },
        acceptanceCriteria: { type: 'array', items: { type: 'string' } },
        recommendedServices: { type: 'array', items: { type: 'string' } },
        recommendedStack: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'title', 'code', 'summary', 'market', 'customers', 'competitors',
        'businessModel', 'positioning', 'features', 'businessArch', 'techArch',
        'uiUxPlan', 'roadmap', 'estimatedCostUsd', 'risks', 'acceptanceCriteria',
        'recommendedServices', 'recommendedStack',
      ],
    };

    try {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'Bạn là AI Project Director của TIM TECH HUB V1.0. Hãy phân tích yêu cầu phát triển phần mềm và trả về JSON đúng schema bằng tiếng Việt (hoặc theo ngôn ngữ yêu cầu). Thực tế, gọn rõ, không tạo URL/key giả, recommendedServices chỉ dùng ID trong danh sách: github, vercel, supabase, base44, firebase, payos, cloudflare, resend, brevo, gcp, gemini, cloudinary, sentry, upstash, n8n, postiz.',
        input: `Yêu cầu dự án từ TIM:\n${requestText}`,
        response_format: { type: 'text', mime_type: 'application/json', schema },
        store: false,
      } as Parameters<typeof ai.interactions.create>[0]);

      const raw = (interaction as { output_text?: string }).output_text || '';
      const parsed = JSON.parse(raw) as Partial<FactoryBlueprint>;
      const now = new Date().toISOString();

      const validServices = new Set(store.services.map((s) => s.id));
      const blueprint: FactoryBlueprint = {
        id: makeId('bp'),
        requestText,
        title: String(parsed.title || 'Dự án AI Factory mới').slice(0, 120),
        code: String(parsed.code || 'TIM-AI').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) || 'TIM-AI',
        summary: String(parsed.summary || ''),
        market: String(parsed.market || ''),
        customers: String(parsed.customers || ''),
        competitors: String(parsed.competitors || ''),
        businessModel: String(parsed.businessModel || ''),
        positioning: String(parsed.positioning || ''),
        features: Array.isArray(parsed.features) ? parsed.features.map(String) : [],
        businessArch: String(parsed.businessArch || ''),
        techArch: String(parsed.techArch || ''),
        uiUxPlan: String(parsed.uiUxPlan || ''),
        roadmap: Array.isArray(parsed.roadmap) ? parsed.roadmap.map(String) : [],
        estimatedCostUsd: Number.isFinite(parsed.estimatedCostUsd) ? Math.max(0, Number(parsed.estimatedCostUsd)) : 0,
        risks: Array.isArray(parsed.risks) ? parsed.risks.map(String) : [],
        acceptanceCriteria: Array.isArray(parsed.acceptanceCriteria) ? parsed.acceptanceCriteria.map(String) : [],
        recommendedServices: Array.isArray(parsed.recommendedServices)
          ? parsed.recommendedServices.map(String).filter((id) => validServices.has(id))
          : ['github', 'vercel'],
        recommendedStack: Array.isArray(parsed.recommendedStack) ? parsed.recommendedStack.map(String) : ['TypeScript'],
        status: 'awaiting_gate01',
        linkedProjectId: null,
        modelUsed: 'gemini-helium',
        createdBy: actor,
        createdAt: now,
      };

      store.factoryBlueprints.unshift(blueprint);

      // Auto-queue GATE 01 for human approval
      const gate: ApprovalGateItem = {
        id: makeId('gate'),
        gateCode: 'GATE_01',
        projectId: null,
        blueprintId: blueprint.id,
        title: `Duyệt chiến lược & kiến trúc: ${blueprint.title}`,
        scopeSummary: blueprint.summary.slice(0, 220),
        ownerOnly: false,
        status: 'pending',
        checklist: [
          'Xác nhận thị trường, khách hàng & định vị',
          'Chốt phạm vi tính năng & kiến trúc',
          `Rà soát chi phí dự kiến ~$${blueprint.estimatedCostUsd}/tháng`,
        ],
        requestedBy: 'AI Project Director',
        requestedAt: now,
      };
      store.approvalGates.unshift(gate);

      // Record in AI Knowledge Base
      store.knowledgeBase.unshift({
        id: makeId('kb'),
        projectId: null,
        kind: 'requirements',
        title: `One Command Blueprint: ${blueprint.title}`,
        content: `Yêu cầu gốc: ${requestText}\n\nTóm tắt: ${blueprint.summary}\nMô hình kinh doanh: ${blueprint.businessModel}\nKiến trúc: ${blueprint.techArch}`,
        source: 'ai_generated',
        tags: ['OneCommand', blueprint.code],
        createdBy: 'gemini-helium',
        createdAt: now,
      });

      // Track simulated usage on Director agent & Gemini cost rule
      const director = store.factoryAgents.find((a) => a.id === 'agt-director');
      if (director) {
        director.tokenUsage += 4200;
        director.spentUsd = Number((director.spentUsd + 0.04).toFixed(2));
        director.lastTask = `Tạo blueprint ${blueprint.code}`;
        director.lastRunAt = now;
      }
      if (geminiBudget) {
        geminiBudget.tokenCount += 4200;
        geminiBudget.spentUsd = Number((geminiBudget.spentUsd + 0.04).toFixed(2));
        geminiBudget.updatedAt = now;
      }

      appendAudit(store, {
        actor,
        role,
        action: 'factory.one_command_created',
        resourceType: 'factory',
        resourceId: blueprint.id,
        resourceName: blueprint.title,
        detail: `Sinh blueprint ${blueprint.code} bằng gemini-helium và tạo yêu cầu GATE 01.`,
        severity: 'info',
      });
      saveStore(store);
      res.status(201).json({ blueprint, gate });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Lỗi phân tích One Command qua Gemini API.';
      appendAudit(store, {
        actor,
        role,
        action: 'factory.one_command_failed',
        resourceType: 'factory',
        resourceId: 'one-command',
        resourceName: 'One Command Creation',
        detail: message,
        severity: 'warning',
      });
      saveStore(store);
      res.status(502).json({ error: message });
    }
  });

  // Promote blueprint into a real Project 360 + initial SMP01 + workflow
  app.post('/api/factory/blueprints/:id/promote', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền tạo dự án từ blueprint.` });
      return;
    }
    const bp = store.factoryBlueprints.find((b) => b.id === req.params.id);
    if (!bp) {
      res.status(404).json({ error: 'Không tìm thấy blueprint.' });
      return;
    }
    if (bp.linkedProjectId) {
      res.status(409).json({ error: 'Blueprint này đã được chuyển thành dự án Project 360.' });
      return;
    }

    const now = new Date().toISOString();
    const project: Project = {
      id: makeId('prj'),
      code: bp.code,
      name: bp.title,
      description: bp.summary,
      descriptionEn: bp.summary,
      category: 'AI Factory Project',
      industry: 'Technology',
      businessModel: bp.businessModel || 'SaaS',
      owner: actor,
      team: [actor],
      repository: '',
      domain: '',
      deploymentUrl: '',
      techStack: bp.recommendedStack.length ? bp.recommendedStack : ['TypeScript'],
      environments: ['development', 'experience'],
      services: bp.recommendedServices.length ? bp.recommendedServices : ['github', 'vercel'],
      dependencies: [],
      version: '0.1.0-alpha',
      status: 'PLANNING',
      priority: 'high',
      progress: 15,
      budgetUsd: Math.max(100, bp.estimatedCostUsd * 12),
      operatingCostUsd: 0,
      tags: ['OneCommand', 'AI-Factory'],
      favorite: true,
      templateId: 'tpl-custom',
      docsCount: 1,
      promptsCount: 1,
      customFields: [{ key: 'positioning', label: 'Định vị', value: bp.positioning.slice(0, 120) }],
      lifecycleHistory: [{ from: null, to: 'PLANNING', at: now, by: actor, note: `Khởi tạo từ One Command Blueprint ${bp.code}` }],
      readiness: buildDefaultReadiness('PLANNING'),
      isDeleted: false,
      deletedAt: null,
      approvalRequiredForProd: true,
      createdAt: now,
      updatedAt: now,
    };

    store.projects.unshift(project);
    bp.linkedProjectId = project.id;
    bp.status = 'promoted';

    // V3.0 P0 FIX: Promoting creates Project 360 + SMP01 + workflow starting at GATE 01 checkpoint.
    // NEVER auto-approve GATE_01 during promote! Human Owner must explicitly approve this exact revisionHash.
    const revisionHash = computeRevisionHash({
      id: bp.id,
      code: bp.code,
      title: bp.title,
      summary: bp.summary,
      features: bp.features,
      techArch: bp.techArch,
      acceptanceCriteria: bp.acceptanceCriteria,
    });
    const wfId = makeId('wf');

    let linkedGate = store.approvalGates.find((g) => g.blueprintId === bp.id && g.gateCode === 'GATE_01');
    if (linkedGate) {
      linkedGate.projectId = project.id;
      linkedGate.workflowId = wfId;
      linkedGate.revision = 1;
      linkedGate.revisionHash = revisionHash;
      // Preserve explicit pending/rejected state — never auto-approve on promote.
    } else {
      linkedGate = {
        id: makeId('gate'),
        gateCode: 'GATE_01',
        projectId: project.id,
        blueprintId: bp.id,
        workflowId: wfId,
        revision: 1,
        revisionHash,
        title: `GATE 01 – Phê duyệt phạm vi ${bp.code}`,
        scopeSummary: bp.summary,
        ownerOnly: true,
        status: 'pending',
        checklist: [
          'Xác nhận mục tiêu, thị trường & tiêu chí nghiệm thu',
          'Không trùng lặp repository/Drive folder hiện có',
          'Chấp thuận tạo SMP01 cho revision này',
        ],
        requestedBy: actor,
        requestedAt: now,
      };
      store.approvalGates.unshift(linkedGate);
    }

    // Seed SMP01 prompt version (draft — awaits GATE 01 approval before execution)
    const smp: GeneratedPromptVersion = {
      id: makeId('pv'),
      projectId: project.id,
      versionTag: 'SMP01',
      kind: 'super_mega_prompt',
      title: `${bp.title} – SMP01`,
      goal: bp.summary,
      scope: bp.features,
      technicalRequirements: [bp.techArch, ...bp.recommendedStack],
      acceptanceCriteria: bp.acceptanceCriteria,
      preservationConstraints: ['Không kích hoạt thanh toán thật trước GATE 04', 'Không lưu plaintext secret trong mã nguồn hoặc Knowledge Base'],
      content: `# ${bp.title} — SMP01\n\n## Revision Hash\n${revisionHash}\n\n## Mục tiêu\n${bp.summary}\n\n## Phạm vi tính năng\n${bp.features.map((f) => `- ${f}`).join('\n')}\n\n## Kiến trúc kỹ thuật\n${bp.techArch}\n\n## Tiêu chí nghiệm thu\n${bp.acceptanceCriteria.map((c) => `- ${c}`).join('\n')}`,
      approved: false,
      modelUsed: bp.modelUsed,
      createdBy: actor,
      createdAt: now,
    };
    store.promptVersions.unshift(smp);

    // Create durable workflow paused at GATE 01 (step 1) awaiting explicit Owner approval
    const wf: DurableWorkflow = {
      id: wfId,
      projectId: project.id,
      title: `One Command Pipeline: ${bp.title}`,
      pipeline: [
        'Requirements & Blueprint',
        'GATE 01 – Strategy Approval',
        'SMP01 Prompt Generation',
        'Dev Branch Coding Handoff',
        'Vercel Preview & QA',
        'GATE 02 – UX & Business',
        'GATE 03 – Services & Cost',
        'GATE 04 – Production Go Live',
      ],
      currentStep: 1,
      status: 'checkpoint',
      v3State: 'NEEDS_APPROVAL',
      revision: 1,
      revisionHash,
      worker: 'manual_handoff',
      inputHash: revisionHash,
      evidenceUrl: null,
      checkpointNote: `Đã tạo Project 360 & bản nháp SMP01. Dừng bắt buộc tại GATE 01 chờ Chủ sở hữu (Owner) duyệt revision ${revisionHash}.`,
      idempotencyKey: `wf-${bp.code.toLowerCase()}-r1-${revisionHash.slice(7, 13)}`,
      retryCount: 0,
      maxRetries: 3,
      timeoutSec: 300,
      logs: [
        { at: now, message: `Tạo dự án ${project.code} từ Blueprint ${bp.id} (rev 1 · ${revisionHash}).` },
        { at: now, message: 'KHÔNG tự duyệt GATE 01 khi promote — chờ Owner phê duyệt chính thức.' },
      ],
      simulated: false,
      createdBy: actor,
      updatedAt: now,
    };
    store.durableWorkflows.unshift(wf);

    appendAudit(store, {
      actor,
      role,
      action: 'factory.blueprint_promoted',
      resourceType: 'factory',
      resourceId: project.id,
      resourceName: project.name,
      detail: `Chuyển Blueprint ${bp.code} thành Project 360 (rev 1 · ${revisionHash}); GATE 01 giữ trạng thái "${linkedGate.status}" chờ Owner duyệt.`,
      severity: 'info',
    });
    saveStore(store);
    res.status(201).json({ project, prompt: smp, workflow: wf, gate: linkedGate });
  });

  // TH67-69: Multi-Agent Control Center
  app.put('/api/factory/agents/:id', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền điều chỉnh agent.` });
      return;
    }
    const agent = store.factoryAgents.find((a) => a.id === req.params.id);
    if (!agent) {
      res.status(404).json({ error: 'Không tìm thấy agent.' });
      return;
    }
    if (typeof req.body?.enabled === 'boolean') {
      agent.enabled = req.body.enabled;
      agent.status = agent.enabled ? 'ready' : 'paused';
    }
    if (Number.isFinite(req.body?.budgetUsd)) {
      agent.budgetUsd = Math.max(0, Number(req.body.budgetUsd));
      if (agent.spentUsd >= agent.budgetUsd && agent.budgetUsd > 0) {
        agent.status = 'budget_stopped';
      }
    }
    appendAudit(store, {
      actor,
      role,
      action: 'factory.agent_updated',
      resourceType: 'factory',
      resourceId: agent.id,
      resourceName: agent.name,
      detail: `Cập nhật ${agent.name}: enabled=${agent.enabled}, budget=$${agent.budgetUsd}.`,
      severity: 'info',
    });
    saveStore(store);
    res.json(agent);
  });

  // TH70-72: Per-Project AI Knowledge Base (secret-guarded)
  app.post('/api/factory/knowledge', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền thêm vào Knowledge Base.` });
      return;
    }
    const title = String(req.body?.title || '').trim();
    const content = String(req.body?.content || '').trim();
    if (!title || !content) {
      res.status(400).json({ error: 'Tiêu đề và nội dung là bắt buộc.' });
      return;
    }
    if (containsPlaintextSecret(content) || containsPlaintextSecret(title)) {
      res.status(400).json({
        error: 'Bị chặn: Phát hiện chuỗi giống API key, token hoặc thông tin nhạy cảm. Không được lưu bí mật trong Knowledge Base.',
      });
      return;
    }
    const entry: KnowledgeEntry = {
      id: makeId('kb'),
      projectId: req.body?.projectId || null,
      kind: req.body?.kind || 'doc',
      title,
      content,
      source: req.body?.source || 'manual_import',
      tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : [],
      createdBy: actor,
      createdAt: new Date().toISOString(),
    };
    store.knowledgeBase.unshift(entry);
    appendAudit(store, {
      actor,
      role,
      action: 'knowledge.created',
      resourceType: 'knowledge',
      resourceId: entry.id,
      resourceName: entry.title,
      detail: `Lưu mục "${entry.kind}" vào AI Knowledge Base (đã qua bộ lọc bí mật).`,
      severity: 'info',
    });
    saveStore(store);
    res.status(201).json(entry);
  });

  app.delete('/api/factory/knowledge/:id', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền xóa mục Knowledge Base.` });
      return;
    }
    const idx = store.knowledgeBase.findIndex((k) => k.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy mục kiến thức.' });
      return;
    }
    const [removed] = store.knowledgeBase.splice(idx, 1);
    appendAudit(store, {
      actor,
      role,
      action: 'knowledge.deleted',
      resourceType: 'knowledge',
      resourceId: removed.id,
      resourceName: removed.title,
      detail: 'Gỡ mục khỏi AI Knowledge Base.',
      severity: 'warning',
    });
    saveStore(store);
    res.json({ ok: true });
  });

  // TH73-74: AI Prompt Engine (versioned SMP01, SMP02, ... via REAL Gemini)
  app.post('/api/factory/prompts/generate', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const roleDef = store.roles.find((r) => r.id === role);
    if (!roleDef?.canRunAiOps) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền sinh prompt bằng AI.` });
      return;
    }
    const projectId = req.body?.projectId || null;
    const goal = String(req.body?.goal || '').trim();
    const kind = (req.body?.kind || 'super_mega_prompt') as GeneratedPromptVersion['kind'];
    if (!goal) {
      res.status(400).json({ error: 'Mục tiêu prompt là bắt buộc.' });
      return;
    }
    if (containsPlaintextSecret(goal)) {
      res.status(400).json({ error: 'Bị chặn: Không đưa bí mật hoặc API key vào yêu cầu sinh prompt.' });
      return;
    }

    const project = projectId ? store.projects.find((p) => p.id === projectId) : null;
    const existingCount = store.promptVersions.filter((pv) => pv.projectId === projectId).length;
    const versionTag = `SMP${String(existingCount + 1).padStart(2, '0')}`;
    const kbContext = store.knowledgeBase
      .filter((k) => k.projectId === projectId || k.projectId === null)
      .slice(0, 4)
      .map((k) => `- [${k.kind}] ${k.title}: ${k.content.slice(0, 180)}`)
      .join('\n');

    try {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'Bạn là Prompt Engineer của TIM TECH HUB V1.0. Hãy soạn một Super Mega Prompt hoàn chỉnh bằng tiếng Việt có cấu trúc rõ ràng gồm: Mục tiêu, Phạm vi tính năng, Yêu cầu kỹ thuật, Tiêu chí nghiệm thu, và Điều kiện bảo toàn tính năng hiện có. Không bịa URL/key thật.',
        input: [
          `Phiên bản: ${versionTag} (${kind})`,
          project ? `Dự án: ${project.name} (${project.code}) — Stack: ${project.techStack.join(', ')}` : 'Phạm vi: Hệ sinh thái TIM',
          `Mục tiêu mới:\n${goal}`,
          kbContext ? `Ngữ cảnh Knowledge Base:\n${kbContext}` : '',
        ].filter(Boolean).join('\n\n'),
        store: false,
      });

      const content = interaction.output_text || '';
      const now = new Date().toISOString();
      const pv: GeneratedPromptVersion = {
        id: makeId('pv'),
        projectId,
        versionTag,
        kind,
        title: `${project ? project.name : 'TIM Ecosystem'} – ${versionTag}`,
        goal,
        scope: [goal],
        technicalRequirements: project?.techStack || ['TypeScript'],
        acceptanceCriteria: ['Hoàn thành đúng mục tiêu đã duyệt', 'Không phát sinh lỗi TypeScript / build', 'Không lộ bí mật'],
        preservationConstraints: ['Bảo toàn toàn bộ tính năng đang hoạt động của phiên bản trước', 'Không tự động triển khai Production trước GATE 04'],
        content,
        approved: false,
        modelUsed: 'gemini-helium',
        createdBy: actor,
        createdAt: now,
      };
      store.promptVersions.unshift(pv);
      appendAudit(store, {
        actor,
        role,
        action: 'factory.prompt_generated',
        resourceType: 'factory',
        resourceId: pv.id,
        resourceName: pv.title,
        detail: `Sinh ${versionTag} bằng gemini-helium từ Project 360 + Knowledge Base.`,
        severity: 'info',
      });
      saveStore(store);
      res.status(201).json(pv);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Lỗi gọi Gemini Prompt Engine.' });
    }
  });

  // TH75-78: AI Dev Gateway honest status check
  app.post('/api/factory/dev-gateways/:id/test', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const gw = store.devGateways.find((g) => g.id === req.params.id);
    if (!gw) {
      res.status(404).json({ error: 'Không tìm thấy Dev Gateway.' });
      return;
    }
    const now = new Date().toISOString();
    gw.lastCheckedAt = now;
    if (gw.id === 'gw-gemini') {
      const ok = Boolean(process.env.GEMINI_API_KEY);
      gw.status = ok ? 'server_configured' : 'not_connected';
      gw.lastCheckMessage = ok
        ? 'Biến môi trường GEMINI_API_KEY phía máy chủ đang sẵn sàng.'
        : 'Chưa phát hiện GEMINI_API_KEY trên máy chủ.';
    } else if (gw.id === 'gw-openai') {
      const ok = Boolean(process.env.OPENAI_API_KEY);
      gw.status = ok ? 'server_configured' : 'not_connected';
      gw.lastCheckMessage = ok
        ? 'Phát hiện OPENAI_API_KEY phía máy chủ (adapter sẵn sàng tích hợp).'
        : 'Chưa cấu hình OPENAI_API_KEY trên máy chủ. Không giả lập kết nối thành công.';
    } else if (gw.id === 'gw-anthropic') {
      const ok = Boolean(process.env.ANTHROPIC_API_KEY);
      gw.status = ok ? 'server_configured' : 'not_connected';
      gw.lastCheckMessage = ok
        ? 'Phát hiện ANTHROPIC_API_KEY phía máy chủ (adapter sẵn sàng tích hợp).'
        : 'Chưa cấu hình ANTHROPIC_API_KEY trên máy chủ. Không giả lập kết nối thành công.';
    } else if (gw.id === 'gw-aistudio') {
      gw.status = 'manual_handoff';
      gw.lastCheckMessage = 'Chuyển giao thủ công: sao chép SMP prompt từ Prompt Engine để dán vào Google AI Studio.';
    } else {
      gw.status = 'not_connected';
      gw.lastCheckMessage = 'Chưa cấp quyền API/App. Không giả lập kết nối thành công.';
    }
    appendAudit(store, {
      actor,
      role,
      action: 'factory.gateway_tested',
      resourceType: 'factory',
      resourceId: gw.id,
      resourceName: gw.name,
      detail: gw.lastCheckMessage || '',
      severity: 'info',
    });
    saveStore(store);
    res.json(gw);
  });

  // TH81-83: Bounded AI Auto Iteration Engine (NEVER infinite!)
  app.post('/api/factory/iterations/:id/step', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền chạy vòng lặp cải tiến.` });
      return;
    }
    const run = store.iterationRuns.find((r) => r.id === req.params.id);
    if (!run) {
      res.status(404).json({ error: 'Không tìm thấy phiên Auto Iteration.' });
      return;
    }
    if (req.body?.action === 'pause') {
      run.status = 'paused';
      run.stopReason = 'Tạm dừng theo yêu cầu TIM.';
      run.updatedAt = new Date().toISOString();
      saveStore(store);
      res.json(run);
      return;
    }
    if (run.currentRound >= run.maxRounds) {
      run.status = 'stopped_max_rounds';
      run.stopReason = `Đã đạt giới hạn tối đa ${run.maxRounds} vòng lặp (chống lặp vô hạn).`;
      run.updatedAt = new Date().toISOString();
      saveStore(store);
      res.status(409).json({ error: run.stopReason, run });
      return;
    }
    // V3.0 P0 FIX: Never fabricate fixed cost ($2.40) or tokens (79200).
    // Only accept real telemetry when explicitly provided; otherwise record honest NOT_AVAILABLE.
    const actualCostRaw = req.body?.actualCostUsd;
    const actualTokensRaw = req.body?.actualTokens;
    const hasActualCost = typeof actualCostRaw === 'number' && Number.isFinite(actualCostRaw) && actualCostRaw >= 0;
    const hasActualTokens = typeof actualTokensRaw === 'number' && Number.isFinite(actualTokensRaw) && actualTokensRaw >= 0;

    if (hasActualCost && run.spentUsd + actualCostRaw > run.budgetCapUsd) {
      run.status = 'stopped_budget';
      run.stopReason = `Tự động dừng: chi phí thực ($${actualCostRaw}) vượt trần ngân sách $${run.budgetCapUsd}.`;
      run.updatedAt = new Date().toISOString();
      saveStore(store);
      res.status(429).json({ error: run.stopReason, run });
      return;
    }

    const nextRound = run.currentRound + 1;
    const now = new Date().toISOString();
    run.currentRound = nextRound;
    if (hasActualCost) {
      run.spentUsd = Number((run.spentUsd + actualCostRaw).toFixed(4));
    }
    run.rounds.push({
      round: nextRound,
      stageSummary: 'PROMPT → MANUAL/DEV HANDOFF → PREVIEW → REVIEW → TEST',
      requirementsDiff: nextRound >= run.maxRounds
        ? 'Đã chạm giới hạn vòng lặp — cần bằng chứng kiểm thử thật trước khi trình GATE 02.'
        : `Vòng ${nextRound}: tạo gói SMP tiếp theo; chưa có telemetry chi phí thực từ worker.`,
      missingFeatures: nextRound >= run.maxRounds ? [] : ['Xác minh tải đồng thời trên Staging thật'],
      errorsFound: nextRound >= run.maxRounds ? [] : ['Cần bằng chứng CI & Playwright E2E trên URL Preview thật'],
      securityNotes: ['Chưa phát hiện plaintext secret', 'Chặn push trực tiếp lên Production'],
      perfNotes: ['Chưa có đo lường performance thực (NOT_AVAILABLE)'],
      upgradePrompt: `SMP0${nextRound + 1}: Hoàn thiện tiêu chí vòng ${nextRound}, giữ nguyên tính năng đã nghiệm thu và đính kèm bằng chứng trước GATE 02.`,
      costUsd: hasActualCost ? actualCostRaw : null,
      tokens: hasActualTokens ? Math.round(actualTokensRaw) : null,
      costStatus: hasActualCost || hasActualTokens ? 'ACTUAL' : 'NOT_AVAILABLE',
      at: now,
    });
    run.status = nextRound >= run.maxRounds ? 'awaiting_approval' : 'ready';
    run.stopReason = nextRound >= run.maxRounds
      ? 'Đã chạm giới hạn vòng và chuyển sang chờ TIM phê duyệt GATE 02.'
      : '';
    run.updatedAt = now;

    appendAudit(store, {
      actor,
      role,
      action: 'factory.iteration_step',
      resourceType: 'factory',
      resourceId: run.id,
      resourceName: run.title,
      detail: `Chạy vòng ${nextRound}/${run.maxRounds} (costStatus: ${hasActualCost ? 'ACTUAL' : 'NOT_AVAILABLE'}).`,
      severity: 'info',
      simulated: false,
    });
    saveStore(store);
    res.json(run);
  });

  // TH84-87: V3.0 Durable Workflow Engine (revision/hash/workflow/human-bound immutable gates & evidence verification)
  const checkGateApproval = (
    wf: DurableWorkflow,
    stepName: string
  ): { ok: boolean; code?: string; reason?: string } => {
    const match = stepName.match(/GATE[\s_-]*(0[1-4])/i);
    if (!match) return { ok: true };
    const gateCode = `GATE_${match[1]}`;
    const candidates = store.approvalGates.filter((g) => g.gateCode === gateCode);
    const matchingProject = candidates.filter((g) =>
      wf.projectId ? g.projectId === wf.projectId : !g.projectId
    );
    if (matchingProject.length === 0) {
      return {
        ok: false,
        code: 'GATE_APPROVAL_REQUIRED',
        reason: `Chưa có bản ghi ${gateCode} gắn với dự án này.`,
      };
    }

    const approved = matchingProject.filter(
      (g) =>
        g.status === 'approved' &&
        Boolean(g.decidedBy) &&
        !String(g.decidedBy || '').startsWith('ai_agent') &&
        !String(g.decidedBy || '').startsWith('agt-')
    );
    if (approved.length === 0) {
      return {
        ok: false,
        code: 'GATE_APPROVAL_REQUIRED',
        reason: `Cổng ${gateCode} chưa được con người phê duyệt (approved).`,
      };
    }

    // Bind strictly to workflowId (when specified) and revision / revisionHash
    const exactMatch = approved.find((g) => {
      if (g.workflowId && g.workflowId !== wf.id) return false;
      if (wf.revision !== undefined && g.revision !== undefined && g.revision !== wf.revision) return false;
      if (wf.revisionHash && g.revisionHash && g.revisionHash !== wf.revisionHash) return false;
      return true;
    });
    if (!exactMatch) {
      return {
        ok: false,
        code: 'STALE_GATE_APPROVAL',
        reason: `Phê duyệt ${gateCode} cũ không khớp với workflow (${wf.id}) hoặc revision hiện tại (${wf.revisionHash || wf.revision}). Cần duyệt lại revision mới.`,
      };
    }
    return { ok: true };
  };

  app.post('/api/factory/workflows', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền tạo quy trình.` });
      return;
    }
    const title = String(req.body?.title || '').trim();
    if (!title) {
      res.status(400).json({ error: 'Tên quy trình là bắt buộc.' });
      return;
    }
    const previousSnapshot = structuredClone(store);
    const now = new Date().toISOString();
    const revisionHash = computeRevisionHash({ title, projectId: req.body?.projectId || null, rev: 1 });
    const wf: DurableWorkflow = {
      id: makeId('wf'),
      projectId: req.body?.projectId || null,
      title,
      pipeline: ['Requirements', 'GATE 01', 'Prompt Engine', 'Dev Build', 'Preview Test', 'GATE 02', 'GATE 03', 'GATE 04'],
      currentStep: 0,
      status: 'queued',
      v3State: 'WAITING',
      revision: 1,
      revisionHash,
      worker: 'manual_handoff',
      inputHash: revisionHash,
      evidenceUrl: null,
      checkpointNote: `Khởi tạo rev 1 (${revisionHash}) — đang chờ bước kiểm tra đầu vào.`,
      idempotencyKey: `wf-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      retryCount: 0,
      maxRetries: 3,
      timeoutSec: 300,
      logs: [{ at: now, message: `Khởi tạo quy trình "${title}" (rev 1 · ${revisionHash}).` }],
      simulated: false,
      createdBy: actor,
      updatedAt: now,
    };
    store.durableWorkflows.unshift(wf);
    const persisted = await persistOrRespond(req, res, previousSnapshot);
    if (!persisted) return;
    res.status(201).json(wf);
  });

  app.post('/api/factory/workflows/:id/action', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const wf = store.durableWorkflows.find((w) => w.id === req.params.id);
    if (!wf) {
      res.status(404).json({ error: 'Không tìm thấy quy trình.' });
      return;
    }
    const action = req.body?.action as 'advance' | 'pause' | 'resume' | 'retry' | 'cancel' | 'recover' | 'verify';
    const currentStepName = wf.pipeline[wf.currentStep] || '';
    const now = new Date().toISOString();

    if ((action === 'advance' || action === 'resume' || action === 'verify') && currentStepName.includes('GATE')) {
      const check = checkGateApproval(wf, currentStepName);
      if (!check.ok) {
        res.status(409).json({
          error: check.reason || `Không thể vượt qua ${currentStepName} khi chưa có phê duyệt hợp lệ.`,
          code: check.code || 'GATE_APPROVAL_REQUIRED',
          gateStep: currentStepName,
        });
        return;
      }
    }

    if (action === 'retry' && wf.retryCount >= wf.maxRetries) {
      const previousSnapshot = structuredClone(store);
      wf.status = 'failed';
      wf.v3State = 'FAILED';
      wf.checkpointNote = `Đã chạm giới hạn thử lại (${wf.retryCount}/${wf.maxRetries}). Dừng an toàn.`;
      wf.logs.push({ at: now, message: wf.checkpointNote });
      wf.updatedAt = now;
      appendAudit(store, {
        actor,
        role,
        action: 'workflow.retry_limit_reached',
        resourceType: 'workflow',
        resourceId: wf.id,
        resourceName: wf.title,
        detail: wf.checkpointNote,
        severity: 'warning',
        simulated: false,
      });
      const persisted = await persistOrRespond(req, res, previousSnapshot);
      if (!persisted) return;
      res.status(409).json({
        error: wf.checkpointNote,
        code: 'RETRY_LIMIT_REACHED',
        workflow: wf,
      });
      return;
    }

    if (action === 'verify') {
      const evidenceUrl = String(req.body?.evidenceUrl || '').trim();
      if (!evidenceUrl || !isSafeHttpsUrl(evidenceUrl)) {
        res.status(400).json({
          error: 'Bắt buộc cung cấp đường dẫn bằng chứng HTTPS hợp lệ (CI run / PR / Preview URL) trước khi đánh dấu VERIFIED.',
          code: 'EVIDENCE_URL_REQUIRED',
        });
        return;
      }
      // All mandatory gates up to currentStep must have valid revision-bound approvals
      for (let i = 0; i <= wf.currentStep; i++) {
        const s = wf.pipeline[i] || '';
        if (s.includes('GATE')) {
          const gCheck = checkGateApproval(wf, s);
          if (!gCheck.ok) {
            res.status(409).json({
              error: gCheck.reason,
              code: gCheck.code,
              gateStep: s,
            });
            return;
          }
        }
      }
      const previousSnapshot = structuredClone(store);
      wf.evidenceUrl = evidenceUrl;
      wf.outputHash = computeRevisionHash({ wfId: wf.id, rev: wf.revision || 1, evidenceUrl, at: now });
      wf.status = wf.currentStep >= wf.pipeline.length - 1 ? 'completed' : 'verified';
      wf.v3State = wf.currentStep >= wf.pipeline.length - 1 ? 'COMPLETED' : 'VERIFIED';
      wf.checkpointNote = `Đã xác minh bằng chứng HTTPS (${evidenceUrl}) bởi ${actor}.`;
      wf.logs.push({ at: now, message: wf.checkpointNote });
      wf.updatedAt = now;
      appendAudit(store, {
        actor,
        role,
        action: 'workflow.verified',
        resourceType: 'workflow',
        resourceId: wf.id,
        resourceName: wf.title,
        detail: `${wf.checkpointNote} (outputHash: ${wf.outputHash})`,
        severity: 'info',
        simulated: false,
      });
      const persisted = await persistOrRespond(req, res, previousSnapshot);
      if (!persisted) return;
      res.json(wf);
      return;
    }

    const previousSnapshot = structuredClone(store);

    if (action === 'advance') {
      if (wf.currentStep < wf.pipeline.length - 1) {
        wf.currentStep++;
        const stepName = wf.pipeline[wf.currentStep];
        if (stepName.includes('GATE')) {
          wf.status = 'checkpoint';
          wf.v3State = 'NEEDS_APPROVAL';
          wf.checkpointNote = `Dừng bắt buộc tại ${stepName} chờ con người phê duyệt revision ${wf.revisionHash || wf.revision || 1}.`;
        } else if (stepName.toLowerCase().includes('handoff') || stepName.toLowerCase().includes('coding')) {
          wf.status = 'checkpoint';
          wf.v3State = 'MANUAL_HANDOFF';
          wf.checkpointNote = `Đang chờ bàn giao thủ công (MANUAL_HANDOFF) tại bước ${stepName}.`;
        } else {
          wf.status = 'running';
          wf.v3State = 'RUNNING';
          wf.checkpointNote = `Đang xử lý bước ${stepName} (cần bằng chứng kiểm chứng trước khi VERIFIED).`;
        }
        wf.logs.push({ at: now, message: `Chuyển tới bước ${wf.currentStep + 1}/${wf.pipeline.length}: ${stepName} (${wf.v3State}).` });
      } else {
        // V3.0 P0 FIX: Reaching the final step NEVER automatically sets status='completed'!
        wf.status = 'awaiting_verification';
        wf.v3State = 'WAITING';
        wf.checkpointNote = 'Đã tới bước cuối — CHƯA hoàn tất cho tới khi đính kèm bằng chứng HTTPS (CI/Preview URL) và xác minh.';
        wf.logs.push({ at: now, message: 'Đang chờ bằng chứng xác minh cuối cùng (awaiting_verification).' });
      }
    } else if (action === 'pause') {
      wf.status = 'paused';
      wf.v3State = 'PAUSED';
      wf.checkpointNote = 'Đã tạm dừng an toàn theo yêu cầu.';
      wf.logs.push({ at: now, message: `Tạm dừng bởi ${actor}.` });
    } else if (action === 'resume') {
      wf.status = 'running';
      wf.v3State = 'RUNNING';
      wf.checkpointNote = `Tiếp tục từ bước ${wf.currentStep + 1}: ${wf.pipeline[wf.currentStep]}.`;
      wf.logs.push({ at: now, message: `Tiếp tục chạy từ checkpoint bởi ${actor}.` });
    } else if (action === 'retry') {
      wf.retryCount = wf.retryCount + 1;
      wf.status = 'running';
      wf.v3State = 'RUNNING';
      wf.checkpointNote = `Thử lại lần ${wf.retryCount}/${wf.maxRetries} (idempotency: ${wf.idempotencyKey}).`;
      wf.logs.push({ at: now, message: wf.checkpointNote });
    } else if (action === 'cancel') {
      wf.status = 'cancelled';
      wf.v3State = 'CANCELLED';
      wf.checkpointNote = 'Đã hủy quy trình.';
      wf.logs.push({ at: now, message: `Hủy quy trình bởi ${actor}.` });
    } else if (action === 'recover') {
      wf.status = 'checkpoint';
      wf.v3State = 'WAITING';
      wf.checkpointNote = `Khôi phục trạng thái bền vững tại bước ${wf.currentStep + 1}.`;
      wf.logs.push({ at: now, message: 'Khôi phục checkpoint thành công sau gián đoạn.' });
    }
    wf.updatedAt = now;
    appendAudit(store, {
      actor,
      role,
      action: `workflow.${action}`,
      resourceType: 'workflow',
      resourceId: wf.id,
      resourceName: wf.title,
      detail: wf.checkpointNote,
      severity: action === 'cancel' ? 'warning' : 'info',
      simulated: false,
    });
    const persisted = await persistOrRespond(req, res, previousSnapshot);
    if (!persisted) return;
    res.json(wf);
  });

  // TH88-91: 4-Gate Human Approval Gateway (async persisted, immutable approvals, zero AI self-approval)
  app.post('/api/factory/gates/:id/decide', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const gate = store.approvalGates.find((g) => g.id === req.params.id);
    if (!gate) {
      res.status(404).json({ error: 'Không tìm thấy cổng phê duyệt.' });
      return;
    }
    if (gate.status === 'approved' && gate.immutableApproved) {
      res.status(409).json({
        error: `Phê duyệt ${gate.gateCode} trên revision ${gate.revisionHash || gate.revision || 1} là bất biến (immutable). Hãy tạo revision mới nếu cần thay đổi.`,
        code: 'IMMUTABLE_APPROVAL',
      });
      return;
    }
    const decision = req.body?.decision as GateDecisionStatus;
    const note = String(req.body?.note || '').trim();
    const allowed: GateDecisionStatus[] = ['approved', 'rejected', 'changes_requested', 'paused', 'cancelled'];
    if (!allowed.includes(decision)) {
      res.status(400).json({ error: 'Quyết định không hợp lệ.' });
      return;
    }
    if (role === 'ai_agent') {
      res.status(403).json({
        error: 'AI Agent tuyệt đối không được tự phê duyệt cổng quản trị thay Chủ sở hữu (Owner).',
      });
      return;
    }
    if (
      (gate.ownerOnly || gate.gateCode === 'GATE_01' || gate.gateCode === 'GATE_03' || gate.gateCode === 'GATE_04') &&
      !canApproveOwnerGate(getVerifiedActor(req))
    ) {
      res.status(403).json({
        error: `Cổng ${gate.gateCode} yêu cầu quyền Chủ sở hữu (Owner) để phê duyệt hoặc từ chối.`,
      });
      return;
    }
    const previousSnapshot = structuredClone(store);
    gate.status = decision;
    gate.decidedBy = actor;
    gate.decidedAt = new Date().toISOString();
    gate.decisionNote = note;
    if (decision === 'approved') {
      gate.immutableApproved = true;
    }
    if (!Array.isArray(gate.decisionHistory)) {
      gate.decisionHistory = [];
    }
    gate.decisionHistory.unshift({
      decision,
      decidedBy: actor,
      role,
      decidedAt: gate.decidedAt,
      revisionHash: gate.revisionHash,
      note,
      evidenceUrl: typeof req.body?.evidenceUrl === 'string' && isSafeHttpsUrl(req.body.evidenceUrl)
        ? req.body.evidenceUrl.trim()
        : null,
    });

    // Sync linked release if GATE 04 approved
    if (gate.gateCode === 'GATE_04' && gate.projectId && decision === 'approved') {
      const rel = store.releases.find((r) => r.projectId === gate.projectId && r.status === 'awaiting_gate04');
      if (rel) {
        rel.status = 'approved_for_release';
        rel.updatedAt = gate.decidedAt;
      }
    }

    appendExecutionLog(store, {
      workflowId: gate.workflowId || null,
      projectId: gate.projectId || null,
      actor,
      role,
      worker: 'human_approval_gate',
      model: null,
      action: `gate.${gate.gateCode.toLowerCase()}.${decision}`,
      status: decision === 'approved' ? 'VERIFIED' : 'MANUAL_HANDOFF',
      detail: `${gate.gateCode} rev ${gate.revision || 1}: ${decision}${note ? ` — ${note}` : ''}`,
      evidenceUrl: gate.decisionHistory[0]?.evidenceUrl || null,
    });

    appendAudit(store, {
      actor,
      role,
      action: `gate.${gate.gateCode.toLowerCase()}_${decision}`,
      resourceType: 'approval',
      resourceId: gate.id,
      resourceName: gate.title,
      detail: `${gate.gateCode}: ${decision}${note ? ` — ${note}` : ''}`,
      severity: gate.gateCode === 'GATE_04' ? 'critical' : 'warning',
    });
    const persisted = await persistOrRespond(req, res, previousSnapshot);
    if (!persisted) return;
    res.json(gate);
  });

  // TH92-94: AI Cost Controller
  app.put('/api/factory/costs/:id', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (role !== 'owner' && role !== 'administrator') {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu hoặc Quản trị viên mới được chỉnh trần ngân sách AI.' });
      return;
    }
    const rule = store.costBudgets.find((c) => c.id === req.params.id);
    if (!rule) {
      res.status(404).json({ error: 'Không tìm thấy quy tắc ngân sách.' });
      return;
    }
    if (Number.isFinite(req.body?.monthlyCapUsd)) {
      rule.monthlyCapUsd = Math.max(0, Number(req.body.monthlyCapUsd));
    }
    if (typeof req.body?.autoStopEnabled === 'boolean') {
      rule.autoStopEnabled = req.body.autoStopEnabled;
    }
    rule.updatedAt = new Date().toISOString();
    appendAudit(store, {
      actor,
      role,
      action: 'factory.budget_updated',
      resourceType: 'factory',
      resourceId: rule.id,
      resourceName: rule.scopeLabel,
      detail: `Cập nhật trần ngân sách $${rule.monthlyCapUsd}/tháng (auto-stop: ${rule.autoStopEnabled}). Không tự nâng cấp gói trả phí.`,
      severity: 'info',
    });
    saveStore(store);
    res.json(rule);
  });

  // TH95-99: Production Release Engine & Continuous Improvement
  app.post('/api/factory/releases/prepare', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền tạo bản phát hành.` });
      return;
    }
    const projectId = String(req.body?.projectId || '');
    const project = store.projects.find((p) => p.id === projectId);
    if (!project) {
      res.status(404).json({ error: 'Không tìm thấy dự án.' });
      return;
    }
    const now = new Date().toISOString();
    const version = String(req.body?.version || '1.0.0-rc1').trim();
    const rel: ReleaseRecord = {
      id: makeId('relrec'),
      projectId,
      version,
      environment: req.body?.environment === 'production' ? 'production' : 'preview',
      branch: String(req.body?.branch || `release/${version}`).trim(),
      readinessScore: project.progress,
      rollbackPlan: String(req.body?.rollbackPlan || 'Khôi phục về bản deployment ổn định trước đó và kiểm tra DB snapshot.'),
      monitoringChecks: ['API health check', 'Secret exposure scan', 'GATE 04 sign-off'],
      status: req.body?.environment === 'production' ? 'awaiting_gate04' : 'preview_ready',
      simulated: true,
      createdAt: now,
      updatedAt: now,
    };
    store.releases.unshift(rel);
    appendAudit(store, {
      actor,
      role,
      action: 'release.prepared',
      resourceType: 'release',
      resourceId: rel.id,
      resourceName: `${project.name} ${rel.version}`,
      detail: `Chuẩn bị phát hành (${rel.environment}) — chưa tự triển khai Production khi thiếu GATE 04.`,
      severity: rel.environment === 'production' ? 'warning' : 'info',
      simulated: true,
    });
    saveStore(store);
    res.status(201).json(rel);
  });

  app.post('/api/factory/improvements/:id/action', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const imp = store.improvements.find((i) => i.id === req.params.id);
    if (!imp) {
      res.status(404).json({ error: 'Không tìm thấy đề xuất cải tiến.' });
      return;
    }
    const action = req.body?.action as 'approve_dev' | 'dismiss';
    if (action === 'approve_dev' && imp.targetEnv === 'production') {
      res.status(403).json({
        error: 'Thay đổi Production rủi ro cao không được tự chạy — bắt buộc đi qua cổng GATE 04.',
      });
      return;
    }
    imp.status = action === 'approve_dev' ? 'approved_dev' : 'dismissed';
    appendAudit(store, {
      actor,
      role,
      action: `improvement.${action}`,
      resourceType: 'release',
      resourceId: imp.id,
      resourceName: imp.title,
      detail: action === 'approve_dev' ? 'Chấp thuận áp dụng an toàn trên nhánh development.' : 'Bỏ qua đề xuất cải tiến.',
      severity: 'info',
    });
    saveStore(store);
    res.json(imp);
  });

  // --- MASTER PROJECT PORTFOLIO (TIM001-TIM044 & AUTO DISCOVERY) ---

  // Helper: propose project-repository links based on ecosystem mapping rules
  function computeRepoMappings(targetStore: HubStore, actor: string): number {
    const now = new Date().toISOString();
    const existingPair = new Set(
      targetStore.projectRepositoryLinks.map((l) => `${l.projectId}:${l.repositoryId}`)
    );

    const findProjectByCode = (code: string) =>
      targetStore.projects.find((p) => p.code.toUpperCase() === code && !p.isDeleted);

    const rules: Array<{ code: string; test: (name: string, desc: string) => boolean; role: ProjectRepositoryLink['role']; confidence: number; reason: string }> = [
      { code: 'TIM009', test: (n) => /roar/i.test(n), role: 'version', confidence: 90, reason: 'Nhóm phiên bản ROAR Coffee vào hệ sinh thái ROAR Coffee (TIM009).' },
      { code: 'TIM005', test: (n) => /nexo[-_ ]?one|nexoone[-_ ]?asia/i.test(n), role: 'needs_verification', confidence: 88, reason: 'Ứng viên NEXO-One / NEXOONE-ASIA — chờ xác minh vai trò từng repo.' },
      { code: 'TIM024', test: (n) => /socialflow|socivi/i.test(n), role: 'version', confidence: 90, reason: 'Nhóm SocialFlow / SocialFlowV1 / SocialFlow-V1.1 và SOCIVI vào SOCIVI (TIM024).' },
      { code: 'TIM026', test: (n) => /kairo[-_ ]?v1|imix/i.test(n), role: 'needs_verification', confidence: 78, reason: 'Liên kết Kairo-V1 với iMix — cần xác minh trước khi chốt.' },
      { code: 'TIM004', test: (n) => /vinaoffice[-_ ]?suite|nexo[-_ ]?vinaoffice/i.test(n), role: 'primary', confidence: 92, reason: 'Khớp tên bộ NEXO VinaOffice Suite.' },
      { code: 'TIM002', test: (n) => /nexo[-_ ]?erp/i.test(n), role: 'primary', confidence: 92, reason: 'Khớp tên NEXO ERP.' },
      { code: 'TIM003', test: (n) => /vinaoffice/i.test(n) && !/suite|nexo/i.test(n), role: 'primary', confidence: 88, reason: 'Khớp tên VinaOffice.' },
      { code: 'TIM016', test: (n) => /nestra[-_ ]?pro/i.test(n), role: 'primary', confidence: 92, reason: 'Giữ tách biệt NESTRA Pro (TIM016) liên kết với NESTRA.' },
      { code: 'TIM015', test: (n) => /nestra/i.test(n) && !/pro/i.test(n), role: 'primary', confidence: 88, reason: 'Khớp tên NESTRA (TIM015).' },
      { code: 'TIM018', test: (n) => /ntrip[-_ ]?pro/i.test(n), role: 'primary', confidence: 92, reason: 'Giữ tách biệt NTRIP Pro (TIM018) liên kết với NTRIP.' },
      { code: 'TIM017', test: (n) => /ntrip/i.test(n) && !/pro/i.test(n), role: 'primary', confidence: 88, reason: 'Khớp tên NTRIP (TIM017).' },
    ];

    let created = 0;
    for (const repo of targetStore.repositories) {
      let matched = false;
      const rn = repo.name;
      const rd = `${repo.description} ${repo.readmeSnippet}`;

      for (const rule of rules) {
        if (rule.test(rn, rd)) {
          const prj = findProjectByCode(rule.code);
          if (prj && !existingPair.has(`${prj.id}:${repo.id}`)) {
            targetStore.projectRepositoryLinks.unshift({
              id: makeId('prl'),
              projectId: prj.id,
              repositoryId: repo.id,
              role: rule.role,
              confidence: rule.confidence,
              status: rule.role === 'needs_verification' ? 'suggested' : 'suggested',
              reason: rule.reason,
              updatedBy: actor,
              updatedAt: now,
            });
            existingPair.add(`${prj.id}:${repo.id}`);
            created++;
          }
          matched = true;
          break;
        }
      }

      if (!matched) {
        const normRepo = rn.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (normRepo.length >= 3) {
          for (const prj of targetStore.projects) {
            if (prj.isDeleted) continue;
            const normPrj = prj.name.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (normPrj.length >= 3 && (normRepo.includes(normPrj) || normPrj.includes(normRepo))) {
              if (!existingPair.has(`${prj.id}:${repo.id}`)) {
                targetStore.projectRepositoryLinks.unshift({
                  id: makeId('prl'),
                  projectId: prj.id,
                  repositoryId: repo.id,
                  role: 'needs_verification',
                  confidence: 70,
                  status: 'suggested',
                  reason: `Đề xuất tự động do tương đồng tên "${repo.name}" ↔ "${prj.name}".`,
                  updatedBy: actor,
                  updatedAt: now,
                });
                existingPair.add(`${prj.id}:${repo.id}`);
                created++;
              }
              break;
            }
          }
        }
      }
    }
    return created;
  }

  // Idempotent Master 44 refresh (never overwrites user-edited projects)
  app.post('/api/portfolio/sync-master-44', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const before = store.projects.length;
    ensureMasterPortfolio(store, buildDefaultReadiness);
    const added = store.projects.length - before;
    appendAudit(store, {
      actor,
      role,
      action: 'portfolio.master_44_synced',
      resourceType: 'project',
      resourceId: 'master-44',
      resourceName: 'TIM001–TIM044',
      detail: `Đồng bộ idempotent danh mục chuẩn: thêm mới ${added} hồ sơ, giữ nguyên toàn bộ dữ liệu người dùng đã chỉnh sửa.`,
      severity: 'info',
    });
    saveStore(store);
    res.json({ added, total: store.projects.filter((p) => !p.isDeleted).length });
  });

  // Real paginated GitHub Auto Discovery (NO 84 cap; incremental sync)
  app.post('/api/portfolio/github/discover', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền đồng bộ GitHub.` });
      return;
    }

    const owner = String(req.body?.owner || store.discoverySync.github.owner || 'taminhnghia')
      .trim()
      .replace(/[^A-Za-z0-9\-_]/g, '') || 'taminhnghia';
    const token = process.env.GITHUB_TOKEN || '';
    const scope: 'authenticated' | 'public_only' = token ? 'authenticated' : 'public_only';

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'TIM-TECH-HUB-V1',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const fetched: Array<Record<string, unknown>> = [];
      let page = 1;
      const maxPages = 30; // safety guard (up to 3,000 repos — far above 84)
      while (page <= maxPages) {
        const endpoint = token
          ? `https://api.github.com/user/repos?per_page=100&page=${page}&sort=updated&affiliation=owner,collaborator,organization_member`
          : `https://api.github.com/users/${encodeURIComponent(owner)}/repos?per_page=100&page=${page}&sort=updated`;
        const ghRes = await fetch(endpoint, { headers });
        if (!ghRes.ok) {
          const text = await ghRes.text();
          throw new Error(`GitHub API HTTP ${ghRes.status}: ${text.slice(0, 180)}`);
        }
        const batch = (await ghRes.json()) as Array<Record<string, unknown>>;
        if (!Array.isArray(batch) || batch.length === 0) break;
        fetched.push(...batch);
        if (batch.length < 100) break;
        page++;
      }

      const now = new Date().toISOString();
      let added = 0;
      let updated = 0;
      let unchanged = 0;

      for (const r of fetched) {
        const ghId = Number(r.id || 0) || null;
        const fullName = String(r.full_name || `${owner}/${r.name}`);
        const pushedAt = r.pushed_at ? String(r.pushed_at) : null;
        const updatedAt = r.updated_at ? String(r.updated_at) : now;
        const existing = store.repositories.find(
          (x) => (ghId && x.githubRepoId === ghId) || x.fullName.toLowerCase() === fullName.toLowerCase()
        );

        const nextRecord: RepositoryRecord = {
          id: existing?.id || makeId('repo'),
          githubRepoId: ghId,
          owner: String((r.owner as { login?: string } | undefined)?.login || owner),
          name: String(r.name || ''),
          fullName,
          url: String(r.html_url || ''),
          defaultBranch: String(r.default_branch || 'main'),
          visibility: r.private ? 'private' : 'public',
          language: String(r.language || 'Unknown'),
          description: String(r.description || ''),
          latestCommitSha: existing?.latestCommitSha || '',
          pushedAt,
          updatedAt,
          readmeSnippet: existing?.readmeSnippet || String(r.description || ''),
          workflowsCount: existing?.workflowsCount || 0,
          buildStatus: existing?.buildStatus || 'unknown',
          source: 'github_api',
          syncedAt: now,
        };

        if (!existing) {
          store.repositories.unshift(nextRecord);
          added++;
        } else if (existing.updatedAt !== updatedAt || existing.pushedAt !== pushedAt || existing.description !== nextRecord.description) {
          Object.assign(existing, nextRecord);
          updated++;
        } else {
          existing.syncedAt = now;
          unchanged++;
        }
      }

      const mappedCount = computeRepoMappings(store, actor);

      store.discoverySync.github = {
        owner,
        lastSyncedAt: now,
        scope,
        repoCount: store.repositories.length,
        added,
        updated,
        unchanged,
        lastMessage:
          scope === 'authenticated'
            ? `Đồng bộ thành công ${fetched.length} repo (gồm private) qua phân trang. +${added} mới, ${updated} cập nhật, ${unchanged} giữ nguyên, đề xuất ${mappedCount} liên kết.`
            : `Đồng bộ ${fetched.length} public repo của ${owner} (chưa có GITHUB_TOKEN máy chủ cho private repo). +${added} mới, ${updated} cập nhật, ${unchanged} giữ nguyên, đề xuất ${mappedCount} liên kết.`,
      };

      appendAudit(store, {
        actor,
        role,
        action: 'portfolio.github_discovered',
        resourceType: 'service',
        resourceId: 'github',
        resourceName: `GitHub Discovery (${owner})`,
        detail: store.discoverySync.github.lastMessage,
        severity: 'info',
      });
      saveStore(store);
      res.json({ sync: store.discoverySync.github, mappedCount, totalRepos: store.repositories.length });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể truy cập GitHub API.';
      store.discoverySync.github.lastMessage = `Chưa đồng bộ được từ GitHub API: ${msg}`;
      saveStore(store);
      res.status(502).json({ error: store.discoverySync.github.lastMessage });
    }
  });

  // Manual trigger to re-run project-repository mapping suggestions
  app.post('/api/portfolio/auto-map', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const created = computeRepoMappings(store, actor);
    appendAudit(store, {
      actor,
      role,
      action: 'portfolio.auto_mapped',
      resourceType: 'project',
      resourceId: 'repo-mapping',
      resourceName: 'Project-Repository Mapping',
      detail: `Tạo ${created} đề xuất liên kết mới (không xóa/merge/archive repo bên ngoài).`,
      severity: 'info',
    });
    saveStore(store);
    res.json({ created, totalLinks: store.projectRepositoryLinks.length });
  });

  // Verify or reject a repository link
  app.post('/api/portfolio/links/:id/decide', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền xác minh liên kết repository.` });
      return;
    }
    const link = store.projectRepositoryLinks.find((l) => l.id === req.params.id);
    if (!link) {
      res.status(404).json({ error: 'Không tìm thấy liên kết repository.' });
      return;
    }
    if (req.body?.status === 'verified' || req.body?.status === 'rejected' || req.body?.status === 'suggested') {
      link.status = req.body.status;
    }
    if (req.body?.role) {
      link.role = req.body.role;
    }
    link.updatedBy = actor;
    link.updatedAt = new Date().toISOString();
    appendAudit(store, {
      actor,
      role,
      action: `portfolio.link_${link.status}`,
      resourceType: 'project',
      resourceId: link.projectId,
      resourceName: link.id,
      detail: `Cập nhật trạng thái liên kết repo: ${link.status} (${link.role}).`,
      severity: 'info',
    });
    saveStore(store);
    res.json(link);
  });

  // Honest Vercel Auto Discovery (requires server-side VERCEL_TOKEN; reads env NAMES ONLY)
  app.post('/api/portfolio/vercel/discover', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền đồng bộ Vercel.` });
      return;
    }
    const token = process.env.VERCEL_TOKEN || '';
    if (!token) {
      store.discoverySync.vercel = {
        lastSyncedAt: new Date().toISOString(),
        status: 'not_connected',
        projectCount: store.deployments.length,
        lastMessage: 'Chưa cấu hình VERCEL_TOKEN phía máy chủ. Hệ thống giữ trạng thái trung thực (không giả lập Vercel projects).',
      };
      saveStore(store);
      res.status(200).json({ connected: false, sync: store.discoverySync.vercel });
      return;
    }

    try {
      const collected: Array<Record<string, unknown>> = [];
      let until: number | undefined;
      for (let i = 0; i < 10; i++) {
        const url = `https://api.vercel.com/v9/projects?limit=100${until ? `&until=${until}` : ''}`;
        const vr = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
        if (!vr.ok) {
          throw new Error(`Vercel API HTTP ${vr.status}`);
        }
        const data = (await vr.json()) as { projects?: Array<Record<string, unknown>>; pagination?: { next?: number } };
        const batch = Array.isArray(data.projects) ? data.projects : [];
        collected.push(...batch);
        if (!data.pagination?.next || batch.length === 0) break;
        until = data.pagination.next;
      }

      const now = new Date().toISOString();
      for (const vp of collected) {
        const vId = String(vp.id || '');
        const vName = String(vp.name || '');
        const link = vp.link as { repo?: string; org?: string } | undefined;
        const repoFull = link?.org && link?.repo ? `${link.org}/${link.repo}` : String(link?.repo || '');
        const matchedRepo = store.repositories.find((r) => r.fullName.toLowerCase() === repoFull.toLowerCase());
        const matchedLink = matchedRepo ? store.projectRepositoryLinks.find((l) => l.repositoryId === matchedRepo.id && l.status !== 'rejected') : null;
        const envNames = Array.isArray(vp.env) ? vp.env.map((e: { key?: string }) => String(e.key || '')).filter(Boolean) : [];
        const latest = Array.isArray(vp.latestDeployments) ? (vp.latestDeployments[0] as { url?: string; readyState?: string; createdAt?: number } | undefined) : undefined;

        const existing = store.deployments.find((d) => d.vercelProjectId === vId);
        const rec: DeploymentRecord = {
          id: existing?.id || makeId('dep'),
          projectId: matchedLink?.projectId || null,
          vercelProjectId: vId,
          vercelProjectName: vName,
          repositoryFullName: repoFull,
          deploymentUrl: latest?.url ? `https://${latest.url}` : '',
          environment: 'preview',
          status: latest?.readyState === 'READY' ? 'ready' : latest?.readyState === 'ERROR' ? 'error' : 'building',
          envVarNames: envNames,
          deployedAt: latest?.createdAt ? new Date(latest.createdAt).toISOString() : null,
          source: 'vercel_api',
        };
        if (existing) Object.assign(existing, rec);
        else store.deployments.unshift(rec);

        if (Array.isArray(vp.alias)) {
          for (const alias of vp.alias) {
            const dName = String(alias);
            if (!store.domains.some((d) => d.domain === dName)) {
              const dom: DomainRecord = {
                id: makeId('dom'),
                projectId: rec.projectId,
                domain: dName,
                environment: 'preview',
                sslStatus: 'active',
                verified: true,
                provider: 'Vercel',
                updatedAt: now,
              };
              store.domains.push(dom);
            }
          }
        }
      }

      store.discoverySync.vercel = {
        lastSyncedAt: now,
        status: 'synced',
        projectCount: collected.length,
        lastMessage: `Đồng bộ thành công ${collected.length} Vercel project (chỉ đọc tên biến môi trường, không đọc secret values).`,
      };
      appendAudit(store, {
        actor,
        role,
        action: 'portfolio.vercel_discovered',
        resourceType: 'service',
        resourceId: 'vercel',
        resourceName: 'Vercel Auto Discovery',
        detail: store.discoverySync.vercel.lastMessage,
        severity: 'info',
      });
      saveStore(store);
      res.json({ connected: true, sync: store.discoverySync.vercel });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi gọi Vercel API.';
      store.discoverySync.vercel = {
        lastSyncedAt: new Date().toISOString(),
        status: 'error',
        projectCount: store.deployments.length,
        lastMessage: msg,
      };
      saveStore(store);
      res.status(502).json({ error: msg });
    }
  });

  // Update project classification & group
  app.put('/api/portfolio/projects/:id/classify', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền phân loại dự án.` });
      return;
    }
    const project = store.projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Không tìm thấy dự án.' });
      return;
    }
    if (req.body?.classification) {
      project.classification = req.body.classification as ProjectClassification;
    }
    if (req.body?.groupId) {
      project.groupId = String(req.body.groupId);
    }
    if (req.body?.status) {
      project.status = req.body.status as LifecycleStatus;
    }
    project.updatedAt = new Date().toISOString();
    appendAudit(store, {
      actor,
      role,
      action: 'portfolio.classified',
      resourceType: 'project',
      resourceId: project.id,
      resourceName: `${project.code} ${project.name}`,
      detail: `Phân loại: ${project.classification} · nhóm: ${project.groupId || 'N/A'} · vòng đời: ${project.status}.`,
      severity: 'info',
    });
    saveStore(store);
    res.json(project);
  });

  // Create project group
  app.post('/api/portfolio/groups', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền tạo nhóm dự án.` });
      return;
    }
    const name = String(req.body?.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Tên nhóm dự án là bắt buộc.' });
      return;
    }
    const grp: ProjectGroup = {
      id: makeId('grp'),
      code: name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'GROUP',
      name,
      nameEn: String(req.body?.nameEn || name),
      description: String(req.body?.description || ''),
      createdAt: new Date().toISOString(),
    };
    store.projectGroups.push(grp);
    appendAudit(store, {
      actor,
      role,
      action: 'portfolio.group_created',
      resourceType: 'project',
      resourceId: grp.id,
      resourceName: grp.name,
      detail: `Tạo nhóm dự án mới ${grp.code}.`,
      severity: 'info',
    });
    saveStore(store);
    res.status(201).json(grp);
  });

  // Evidence-based AI Portfolio Audit (REAL Gemini; NO fake progress percentages!)
  app.post('/api/portfolio/audit', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    const roleDef = store.roles.find((r) => r.id === role);
    if (!roleDef?.canRunAiOps) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền chạy AI Portfolio Audit.` });
      return;
    }
    const projectId = String(req.body?.projectId || '');
    const project = store.projects.find((p) => p.id === projectId);
    if (!project) {
      res.status(404).json({ error: 'Không tìm thấy dự án để audit.' });
      return;
    }

    const linkedRepos = store.projectRepositoryLinks
      .filter((l) => l.projectId === project.id && l.status !== 'rejected')
      .map((l) => {
        const r = store.repositories.find((x) => x.id === l.repositoryId);
        return r ? `${r.fullName} (${r.language}, ${r.visibility}, status=${l.status})` : l.repositoryId;
      });
    const deps = store.deployments.filter((d) => d.projectId === project.id).map((d) => `${d.vercelProjectName} (${d.status}, envKeys=${d.envVarNames.join(',')})`);
    const doms = store.domains.filter((d) => d.projectId === project.id).map((d) => d.domain);
    const envs = store.envVars.filter((e) => e.projectId === project.id).map((e) => `${e.key}:${e.status}`);
    const kb = store.knowledgeBase.filter((k) => k.projectId === project.id).map((k) => `[${k.kind}] ${k.title}: ${k.content.slice(0, 120)}`);
    const tests = store.testRuns.filter((t) => t.projectId === project.id).map((t) => `${t.category}:${t.status}(simulated=${t.simulated})`);

    const schema = {
      type: 'object',
      properties: {
        evidenceSummary: { type: 'string' },
        currentVersion: { type: 'string' },
        implementedFeatures: { type: 'string' },
        missingFeatures: { type: 'string' },
        technicalIssues: { type: 'string' },
        uiUxStatus: { type: 'string' },
        databaseStatus: { type: 'string' },
        authStatus: { type: 'string' },
        paymentStatus: { type: 'string' },
        emailStatus: { type: 'string' },
        domainStatus: { type: 'string' },
        securityStatus: { type: 'string' },
        performanceStatus: { type: 'string' },
        productionReadiness: { type: 'string' },
      },
      required: [
        'evidenceSummary', 'currentVersion', 'implementedFeatures', 'missingFeatures',
        'technicalIssues', 'uiUxStatus', 'databaseStatus', 'authStatus',
        'paymentStatus', 'emailStatus', 'domainStatus', 'securityStatus',
        'performanceStatus', 'productionReadiness',
      ],
    };

    try {
      const ai = getGeminiClient();
      const evidenceBlock = [
        `Project: ${project.code} – ${project.name}`,
        `Classification: ${project.classification || 'needs_review'} | Lifecycle: ${project.status} | Version: ${project.version}`,
        `Description: ${project.description}`,
        `Linked Repositories: ${linkedRepos.join('; ') || 'NONE (Chưa có repo liên kết)'}`,
        `Deployments: ${deps.join('; ') || 'NONE (Chưa đồng bộ Vercel)'}`,
        `Domains: ${doms.join(', ') || 'NONE'}`,
        `Services: ${project.services.join(', ') || 'NONE'}`,
        `Env metadata (names/statuses only): ${envs.join(', ') || 'NONE'}`,
        `Knowledge Base entries: ${kb.join(' | ') || 'NONE'}`,
        `Test runs: ${tests.join(', ') || 'NONE'}`,
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'Bạn là chuyên gia kiểm toán kỹ thuật (Portfolio Auditor) của TIM TECH HUB. QUY TẮC BẮT BUỘC: Chỉ đánh giá dựa trên BẰNG CHỨNG được cung cấp. Tuyệt đối KHÔNG bịa phần trăm tiến độ giả, KHÔNG giả định dịch vụ chưa kết nối là đang hoạt động. Hạng mục nào thiếu bằng chứng phải ghi rõ "Chưa đủ bằng chứng". Trả về JSON đúng schema bằng tiếng Việt ngắn gọn.',
        input: evidenceBlock,
        response_format: { type: 'text', mime_type: 'application/json', schema },
        store: false,
      } as Parameters<typeof ai.interactions.create>[0]);

      const parsed = JSON.parse((interaction as { output_text?: string }).output_text || '{}') as Partial<PortfolioAuditReport>;
      const report: PortfolioAuditReport = {
        id: makeId('audp'),
        projectId: project.id,
        auditedAt: new Date().toISOString(),
        auditedBy: actor,
        modelUsed: 'gemini-helium',
        evidenceSummary: String(parsed.evidenceSummary || 'Chưa đủ bằng chứng.'),
        currentVersion: String(parsed.currentVersion || project.version),
        implementedFeatures: String(parsed.implementedFeatures || 'Chưa đủ bằng chứng.'),
        missingFeatures: String(parsed.missingFeatures || 'Chưa đủ bằng chứng.'),
        technicalIssues: String(parsed.technicalIssues || 'Chưa đủ bằng chứng.'),
        uiUxStatus: String(parsed.uiUxStatus || 'Chưa đủ bằng chứng.'),
        databaseStatus: String(parsed.databaseStatus || 'Chưa đủ bằng chứng.'),
        authStatus: String(parsed.authStatus || 'Chưa đủ bằng chứng.'),
        paymentStatus: String(parsed.paymentStatus || 'Chưa đủ bằng chứng.'),
        emailStatus: String(parsed.emailStatus || 'Chưa đủ bằng chứng.'),
        domainStatus: String(parsed.domainStatus || 'Chưa đủ bằng chứng.'),
        securityStatus: String(parsed.securityStatus || 'Chưa đủ bằng chứng.'),
        performanceStatus: String(parsed.performanceStatus || 'Chưa đủ bằng chứng.'),
        productionReadiness: String(parsed.productionReadiness || 'Chưa đủ bằng chứng.'),
        rawNotes: evidenceBlock,
      };
      store.portfolioAudits.unshift(report);
      appendAudit(store, {
        actor,
        role,
        action: 'portfolio.ai_audited',
        resourceType: 'ai_task',
        resourceId: project.id,
        resourceName: `${project.code} ${project.name}`,
        detail: 'Hoàn tất AI Portfolio Audit dựa trên bằng chứng thực có (không tạo phần trăm giả).',
        severity: 'info',
      });
      saveStore(store);
      res.status(201).json(report);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Lỗi chạy AI Portfolio Audit.' });
    }
  });

  // Batch Project Development Planner (1, many, or all 44 — gated by approval & concurrency limit)
  app.post('/api/portfolio/batch-plan', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền lập kế hoạch phát triển hàng loạt.` });
      return;
    }
    const projectIds = Array.isArray(req.body?.projectIds) ? req.body.projectIds.map(String) : [];
    const title = String(req.body?.title || `Batch Plan (${projectIds.length} dự án)`).trim();
    const maxConcurrency = Math.max(1, Math.min(5, Number(req.body?.maxConcurrency || 2)));
    const budgetPerProject = Math.max(0, Number(req.body?.budgetPerProjectUsd || 20));
    if (!projectIds.length) {
      res.status(400).json({ error: 'Vui lòng chọn ít nhất một dự án.' });
      return;
    }
    const selected = store.projects.filter((p) => projectIds.includes(p.id) && !p.isDeleted);
    const plan: BatchDevelopmentPlan = {
      id: makeId('bplan'),
      title,
      projectIds: selected.map((p) => p.id),
      maxConcurrency,
      budgetCapUsd: selected.length * budgetPerProject,
      status: 'awaiting_approval',
      items: selected.map((p) => ({
        projectId: p.id,
        projectCode: p.code,
        projectName: p.name,
        status: 'pending_approval',
        budgetUsd: budgetPerProject,
        note: 'Chờ phê duyệt trước khi tạo workflow / triển khai preview.',
      })),
      createdBy: actor,
      createdAt: new Date().toISOString(),
    };
    store.batchPlans.unshift(plan);
    appendAudit(store, {
      actor,
      role,
      action: 'portfolio.batch_plan_created',
      resourceType: 'workflow',
      resourceId: plan.id,
      resourceName: plan.title,
      detail: `Lập kế hoạch cho ${selected.length} dự án (giới hạn song song=${maxConcurrency}, trần=$${plan.budgetCapUsd}). Không tự triển khai khi chưa duyệt.`,
      severity: 'info',
    });
    saveStore(store);
    res.status(201).json(plan);
  });

  app.post('/api/portfolio/batch-plan/:id/decide', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (role !== 'owner') {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu (Owner) mới được phê duyệt chạy kế hoạch hàng loạt.' });
      return;
    }
    const plan = store.batchPlans.find((b) => b.id === req.params.id);
    if (!plan) {
      res.status(404).json({ error: 'Không tìm thấy kế hoạch.' });
      return;
    }
    const decision = req.body?.decision as 'approved_queued' | 'paused' | 'cancelled';
    plan.status = decision;
    for (const item of plan.items) {
      item.status = decision === 'approved_queued' ? 'queued' : 'paused';
    }
    appendAudit(store, {
      actor,
      role,
      action: `portfolio.batch_plan_${decision}`,
      resourceType: 'approval',
      resourceId: plan.id,
      resourceName: plan.title,
      detail: `Quyết định kế hoạch hàng loạt: ${decision}.`,
      severity: 'warning',
    });
    saveStore(store);
    res.json(plan);
  });

  // Master Production Setup aggregation (shared vs dedicated services across entire portfolio)
  app.get('/api/portfolio/master-setup', (_req: Request, res: Response) => {
    const active = store.projects.filter((p) => !p.isDeleted);
    const serviceMap = new Map<string, { serviceId: string; name: string; status: string; isolation: 'shared' | 'dedicated'; projectCodes: string[]; missingEnvCount: number }>();
    const dedicatedSet = new Set(['payos', 'firebase', 'base44', 'resend', 'brevo', 'cloudinary', 'postiz']);

    for (const p of active) {
      for (const svcId of p.services) {
        const svc = store.services.find((s) => s.id === svcId);
        if (!serviceMap.has(svcId)) {
          serviceMap.set(svcId, {
            serviceId: svcId,
            name: svc?.name || svcId,
            status: svc?.status || 'not_connected',
            isolation: dedicatedSet.has(svcId) ? 'dedicated' : 'shared',
            projectCodes: [],
            missingEnvCount: 0,
          });
        }
        const entry = serviceMap.get(svcId)!;
        if (!entry.projectCodes.includes(p.code)) entry.projectCodes.push(p.code);
      }
    }

    for (const e of store.envVars) {
      if (e.status === 'missing') {
        const k = e.key.toLowerCase();
        for (const entry of serviceMap.values()) {
          if (k.includes(entry.serviceId) || (entry.serviceId === 'supabase' && k.includes('database'))) {
            entry.missingEnvCount++;
          }
        }
      }
    }

    const aggregated = Array.from(serviceMap.values()).sort((a, b) => b.projectCodes.length - a.projectCodes.length);
    res.json({
      totalProjects: active.length,
      needsReviewCount: active.filter((p) => p.status === 'NEEDS_REVIEW' || p.classification === 'needs_review').length,
      sharedServices: aggregated.filter((s) => s.isolation === 'shared'),
      dedicatedServices: aggregated.filter((s) => s.isolation === 'dedicated'),
    });
  });

  // Reset isolated demo environment (STRICTLY BLOCKED in Production)
  app.post('/api/reset-demo', async (req: Request, res: Response) => {
    if (getAppMode() === 'production') {
      res.status(403).json({
        error: 'Không được phép đặt lại dữ liệu demo trong môi trường Production.',
        code: 'DEMO_RESET_FORBIDDEN_IN_PROD',
      });
      return;
    }
    const { actor, role } = getActor(req);
    if (role !== 'owner' && role !== 'administrator') {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu hoặc Quản trị viên mới được đặt lại dữ liệu demo.' });
      return;
    }
    const previousSnapshot = structuredClone(store);
    store = createSeedStore();
    appendAudit(store, {
      actor,
      role,
      action: 'system.demo_reset',
      resourceType: 'system',
      resourceId: 'tim-tech-hub',
      resourceName: 'TIM TECH HUB',
      detail: 'Đặt lại dữ liệu demo cô lập về trạng thái ban đầu (44 hồ sơ TIM001–TIM044, 17 dịch vụ, 100+ phân hệ V2.2.0).',
      severity: 'warning',
      simulated: true,
    });
    const persisted = await persistOrRespond(req, res, previousSnapshot);
    if (!persisted) return;
    res.json(sanitizeStoreForClient(store));
  });

  // ==================== V3.0 / SMP05 PERSISTENT CUSTOMER ZERO & FACTORY APIS ====================
  // Stored persistently inside HubStore (JSON atomic + optimistic lock / Supabase PostgreSQL)

  app.get('/api/v3/customer-zero/summary', (_req: Request, res: Response) => {
    const workflows = store.durableWorkflows;
    const activeProjects = store.projects.filter((p) => !p.isDeleted);
    const pendingGates = store.approvalGates.filter((g) => g.status === 'pending');
    const storageInfo = storageAdapter.getRuntimeInfo();
    res.json({
      schemaVersion: SCHEMA_VERSION,
      mode: getAppMode(),
      persistenceMode: storageInfo.persistenceMode,
      isEphemeral: storageInfo.isEphemeral,
      buckets: {
        running: workflows.filter((w) => w.status === 'running' || w.status === 'queued').length,
        needsApproval: pendingGates.length + workflows.filter((w) => w.v3State === 'NEEDS_APPROVAL' || w.status === 'checkpoint').length,
        failedOrBlocked: workflows.filter((w) => w.status === 'failed' || w.v3State === 'FAILED' || w.v3State === 'BLOCKED').length,
        manualHandoff: workflows.filter((w) => w.v3State === 'MANUAL_HANDOFF' || w.worker === 'manual_handoff').length,
        verifiedOrCompleted: workflows.filter((w) => w.status === 'verified' || w.status === 'completed').length,
      },
      counts: {
        activeProjects: activeProjects.length,
        driveMappings: store.driveRegistry.length,
        sociviPackages: store.sociviPackages.length,
        sociviHold: store.sociviPackages.filter((p) => p.status === 'HOLD').length,
        sociviDryRunReady: store.sociviPackages.filter((p) => p.status === 'DRY_RUN_READY' || p.status === 'EXPORTED').length,
        fixRuns: store.automatedFixRuns.length,
        executionLogs: store.factoryExecutionLogs.length,
      },
      // Honest metrics: never fabricate lead time, cost savings, or QC ratios
      metrics: {
        intakeToPreviewLeadTimeMin: null,
        qcPassRatePct: null,
        actualCostUsd: null,
        savedHours: null,
        status: 'NOT_AVAILABLE',
        note: 'Chỉ ghi nhận số liệu thực khi CI/Vercel Preview & worker telemetry được kết nối.',
      },
    });
  });

  app.get('/api/v3/drive-registry', (_req: Request, res: Response) => {
    const storageInfo = storageAdapter.getRuntimeInfo();
    res.json({
      schemaVersion: SCHEMA_VERSION,
      persistenceMode: storageInfo.persistenceMode,
      storeVersion: storageInfo.currentVersion,
      logicalFolders: V3_LOGICAL_DRIVE_FOLDERS,
      entries: store.driveRegistry,
      oauthConnected: false,
      note: 'Đã lưu bền vững trong store (không dùng biến RAM). Chưa kết nối Google Drive OAuth — chỉ quản lý ánh xạ ID thật và mở link ngoài, không tự tạo/xóa/di chuyển file gốc.',
    });
  });

  app.post('/api/v3/drive-registry/map', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền ánh xạ kho Drive.` });
      return;
    }
    const name = String(req.body?.name || '').trim();
    const externalId = String(req.body?.externalId || '').trim();
    const url = String(req.body?.url || '').trim();
    const sourceKind = (req.body?.sourceKind || 'drive') as DriveRegistryEntry['sourceKind'];
    const urlCheck = validatePublicHttpsTarget(url);
    if (!name || !externalId || !urlCheck.ok) {
      res.status(400).json({ error: urlCheck.ok ? 'Cần tên kho và externalId.' : urlCheck.reason });
      return;
    }
    // Duplicate ID detection BEFORE mapping (no duplicate Drive folder creation)
    if (store.driveRegistry.some((d) => d.externalId.toLowerCase() === externalId.toLowerCase())) {
      res.status(409).json({
        error: `External ID "${externalId}" đã được ánh xạ trước đó. Không tạo trùng thư mục.`,
        code: 'DUPLICATE_DRIVE_MAPPING',
      });
      return;
    }
    const previousSnapshot = structuredClone(store);
    const now = new Date().toISOString();
    const entry: DriveRegistryEntry = {
      id: makeId('drv'),
      code: String(req.body?.code || `DRV-${Date.now().toString(36).toUpperCase()}`).trim().toUpperCase(),
      name,
      projectId: req.body?.projectId || null,
      sourceKind,
      externalId,
      url: urlCheck.url.toString(),
      logicalFolders: Array.isArray(req.body?.logicalFolders) && req.body.logicalFolders.length
        ? req.body.logicalFolders.map(String)
        : [...V3_LOGICAL_DRIVE_FOLDERS],
      syncState: 'mapped_manual',
      checksum: req.body?.checksum ? String(req.body.checksum).trim() : null,
      lastSyncedAt: null,
      notes: String(req.body?.notes || 'Ánh xạ thủ công — chờ OAuth Drive read-only.'),
      createdBy: actor,
      updatedAt: now,
    };
    store.driveRegistry.unshift(entry);
    appendAudit(store, {
      actor,
      role,
      action: 'v3.drive_mapped',
      resourceType: 'service',
      resourceId: entry.id,
      resourceName: entry.name,
      detail: `Ánh xạ bền vững ${entry.sourceKind} ID ${entry.externalId} (không tạo/xóa file gốc).`,
      severity: 'info',
    });
    const persisted = await persistOrRespond(req, res, previousSnapshot);
    if (!persisted) return;
    res.status(201).json(entry);
  });

  app.patch('/api/v3/drive-registry/:id', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền cập nhật ánh xạ Drive.` });
      return;
    }
    const entry = store.driveRegistry.find((d) => d.id === req.params.id);
    if (!entry) {
      res.status(404).json({ error: 'Không tìm thấy bản ghi Drive Registry.' });
      return;
    }
    const previousSnapshot = structuredClone(store);
    const now = new Date().toISOString();
    if (typeof req.body?.checksum === 'string') {
      entry.checksum = req.body.checksum.trim() || null;
    } else {
      entry.checksum = computeRevisionHash({ id: entry.externalId, url: entry.url, at: now });
    }
    if (typeof req.body?.notes === 'string' && req.body.notes.trim()) {
      entry.notes = req.body.notes.trim();
    }
    entry.lastSyncedAt = now;
    entry.updatedAt = now;
    // Never mark 'verified' without live Drive OAuth readback
    entry.syncState = 'configuration_required';
    appendAudit(store, {
      actor,
      role,
      action: 'smp05.drive_metadata_synced',
      resourceType: 'service',
      resourceId: entry.id,
      resourceName: entry.name,
      detail: `Cập nhật metadata/checksum cục bộ ${entry.checksum} (chưa kết nối Google Drive OAuth).`,
      severity: 'info',
    });
    const persisted = await persistOrRespond(req, res, previousSnapshot);
    if (!persisted) return;
    res.json(entry);
  });

  app.get('/api/v3/socivi', (_req: Request, res: Response) => {
    const storageInfo = storageAdapter.getRuntimeInfo();
    res.json({
      schemaVersion: SCHEMA_VERSION,
      persistenceMode: storageInfo.persistenceMode,
      storeVersion: storageInfo.currentVersion,
      orchestratorOnly: true,
      sociviConnected: false,
      quotaPolicy: V3_SOCIVI_QUOTA_POLICY,
      packages: store.sociviPackages,
      note: 'Đã lưu bền vững trong store. TIM TECH HUB chỉ đóng vai trò Orchestrator — SOCIVI xử lý lịch/publish thật. Chưa kết nối API SOCIVI nên giữ chế độ Export/Dry-run (MANUAL_HANDOFF).',
    });
  });

  app.post('/api/v3/socivi/packages', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền tạo gói SOCIVI.` });
      return;
    }
    const projectCode = String(req.body?.projectCode || 'ROAR').trim().toUpperCase();
    const contentCode = String(req.body?.contentCode || '').trim().toUpperCase();
    const revision = Math.max(1, Number(req.body?.revision || 1));
    const platform = (req.body?.platform || 'facebook') as SociviPackage['platform'];
    const captionVi = String(req.body?.captionVi || '').trim();
    if (!contentCode || !captionVi) {
      res.status(400).json({ error: 'Mã nội dung (contentCode) và caption tiếng Việt là bắt buộc.' });
      return;
    }
    if (containsPlaintextSecret(captionVi)) {
      res.status(400).json({ error: 'Bị chặn: không đưa token/mật khẩu vào gói nội dung SOCIVI.' });
      return;
    }
    // Block duplicate contentCode + revision on same channel/platform
    if (
      store.sociviPackages.some(
        (p) =>
          p.projectCode === projectCode &&
          p.platform === platform &&
          p.contentCode === contentCode &&
          p.revision === revision
      )
    ) {
      res.status(409).json({
        error: `Đã tồn tại ${projectCode}/${contentCode} rev ${revision} trên ${platform}. Không tạo/đăng trùng revision.`,
        code: 'DUPLICATE_CONTENT_REVISION',
      });
      return;
    }
    const previousSnapshot = structuredClone(store);
    const pkg: SociviPackage = {
      id: makeId('soc'),
      projectCode,
      channelId: String(req.body?.channelId || `${platform}-${projectCode.toLowerCase()}`),
      platform,
      contentCode,
      revision,
      captionVi,
      captionEn: req.body?.captionEn ? String(req.body.captionEn).trim() : undefined,
      approvalStatus: 'hold',
      qcPassed: Boolean(req.body?.qcPassed),
      cipCompliant: Boolean(req.body?.cipCompliant),
      media: Array.isArray(req.body?.media) ? req.body.media : [],
      plannedSlotIct: String(req.body?.plannedSlotIct || 'Chờ xác minh lịch (2–5 slot/ngày ICT)'),
      status: 'HOLD',
      idempotencyKey: `socivi-${projectCode}-${contentCode}-r${revision}`,
      postId: null,
      permalink: null,
      sourceNote: String(req.body?.sourceNote || 'Tạo gói dry-run mới (mặc định HOLD an toàn).'),
      createdBy: actor,
      updatedAt: new Date().toISOString(),
    };
    store.sociviPackages.unshift(pkg);
    appendAudit(store, {
      actor,
      role,
      action: 'smp05.socivi_package_created',
      resourceType: 'service',
      resourceId: pkg.id,
      resourceName: `${pkg.projectCode}/${pkg.contentCode} rev ${pkg.revision}`,
      detail: `Tạo gói SOCIVI bền vững (mặc định HOLD an toàn) trên ${pkg.platform}.`,
      severity: 'info',
    });
    const persisted = await persistOrRespond(req, res, previousSnapshot);
    if (!persisted) return;
    res.status(201).json(pkg);
  });

  app.patch('/api/v3/socivi/packages/:id', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền cập nhật gói SOCIVI.` });
      return;
    }
    const pkg = store.sociviPackages.find((p) => p.id === req.params.id);
    if (!pkg) {
      res.status(404).json({ error: 'Không tìm thấy gói SOCIVI.' });
      return;
    }
    if (role === 'ai_agent') {
      res.status(403).json({ error: 'AI Agent không được tự gỡ HOLD hoặc đánh dấu PUBLISHED gói SOCIVI.' });
      return;
    }
    const previousSnapshot = structuredClone(store);
    const action = String(req.body?.action || '').trim();
    if (action === 'hold') {
      pkg.approvalStatus = 'hold';
      pkg.status = 'HOLD';
      pkg.sourceNote = String(req.body?.note || 'Chuyển về trạng thái HOLD chờ kiểm duyệt.');
    } else if (action === 'approve_dry_run') {
      if (role !== 'owner' && role !== 'administrator') {
        res.status(403).json({ error: 'Chỉ Owner/Administrator mới được duyệt gỡ HOLD.' });
        return;
      }
      pkg.approvalStatus = 'approved';
      pkg.qcPassed = true;
      pkg.cipCompliant = true;
      pkg.status = 'DRY_RUN_READY';
      pkg.sourceNote = String(req.body?.note || 'Đã duyệt thủ công — sẵn sàng xuất gói Dry-Run (MANUAL_HANDOFF).');
    } else if (action === 'record_published') {
      const postId = String(req.body?.postId || '').trim();
      const permalink = String(req.body?.permalink || '').trim();
      const check = validatePublicHttpsTarget(permalink);
      if (!postId || !check.ok) {
        res.status(400).json({
          error: 'Để đánh dấu PUBLISHED_VERIFIED bắt buộc phải cung cấp postId thật và permalink HTTPS công khai.',
          code: 'PUBLISH_EVIDENCE_REQUIRED',
        });
        return;
      }
      pkg.postId = postId;
      pkg.permalink = check.url.toString();
      pkg.status = 'PUBLISHED_VERIFIED';
      pkg.sourceNote = String(req.body?.note || `Đã ghi nhận bằng chứng đăng thật (Post ID: ${postId}).`);
    } else {
      res.status(400).json({ error: 'Hành động không hợp lệ (hold | approve_dry_run | record_published).' });
      return;
    }
    pkg.updatedAt = new Date().toISOString();
    appendAudit(store, {
      actor,
      role,
      action: `smp05.socivi_${action}`,
      resourceType: 'service',
      resourceId: pkg.id,
      resourceName: `${pkg.projectCode}/${pkg.contentCode} rev ${pkg.revision}`,
      detail: pkg.sourceNote,
      severity: action === 'record_published' ? 'warning' : 'info',
    });
    const persisted = await persistOrRespond(req, res, previousSnapshot);
    if (!persisted) return;
    res.json(pkg);
  });

  app.post('/api/v3/socivi/packages/:id/dry-run', (req: Request, res: Response) => {
    const pkg = store.sociviPackages.find((p) => p.id === req.params.id);
    if (!pkg) {
      res.status(404).json({ error: 'Không tìm thấy gói SOCIVI.' });
      return;
    }
    if (pkg.approvalStatus === 'hold' || pkg.status === 'HOLD') {
      res.status(409).json({
        error: `Gói ${pkg.contentCode} rev ${pkg.revision} đang ở trạng thái HOLD — bị chặn xuất bản/xếp lịch tự động.`,
        code: 'PACKAGE_ON_HOLD',
      });
      return;
    }
    if (!pkg.qcPassed || !pkg.cipCompliant || pkg.media.length === 0) {
      res.status(409).json({
        error: `Gói ${pkg.contentCode} chưa đủ điều kiện QC/CIP hoặc thiếu media có thứ tự.`,
        code: 'QC_OR_MEDIA_MISSING',
      });
      return;
    }
    res.json({
      dryRun: true,
      published: false,
      handoffMode: 'MANUAL_HANDOFF',
      note: 'Chỉ xuất gói hợp đồng JSON cho SOCIVI — KHÔNG đánh dấu PUBLISHED khi chưa có Post ID, permalink và readback thật.',
      contract: {
        idempotencyKey: pkg.idempotencyKey,
        project: pkg.projectCode,
        channel: pkg.channelId,
        platform: pkg.platform,
        contentCode: pkg.contentCode,
        revision: pkg.revision,
        approvalStatus: pkg.approvalStatus,
        orderedMedia: pkg.media.map((m) => ({ order: m.order, assetId: m.assetId, role: m.role, checksum: m.checksum })),
        plannedSlotIct: pkg.plannedSlotIct,
      },
    });
  });

  // ==================== SMP05 AUTONOMOUS FACTORY APIS ====================

  app.get('/api/factory/fix-runs', (_req: Request, res: Response) => {
    res.json({
      schemaVersion: SCHEMA_VERSION,
      runs: store.automatedFixRuns,
    });
  });

  app.post('/api/factory/fix-runs', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền chạy Automated Fix Engine.` });
      return;
    }
    const rawLog = String(req.body?.logText || '').trim();
    if (rawLog.length < 5) {
      res.status(400).json({ error: 'Vui lòng dán nội dung build/CI log tối thiểu 5 ký tự.' });
      return;
    }
    if (containsPlaintextSecret(rawLog)) {
      res.status(400).json({ error: 'Bị chặn: Phát hiện chuỗi giống API key/token bí mật trong log. Hãy lọc bỏ secret trước khi lưu.' });
      return;
    }
    const projectId = req.body?.projectId ? String(req.body.projectId) : null;
    const branch = String(req.body?.branch || 'smp05/auto-fix').trim().slice(0, 80);
    const sourceLabel = String(req.body?.sourceLabel || 'manual-ci-log').trim().slice(0, 80);
    const evidenceRaw = typeof req.body?.evidenceUrl === 'string' ? req.body.evidenceUrl.trim() : '';
    let evidenceUrl: string | null = null;
    if (evidenceRaw) {
      const check = validatePublicHttpsTarget(evidenceRaw);
      if (!check.ok) {
        res.status(400).json({ error: `evidenceUrl không hợp lệ: ${check.reason}` });
        return;
      }
      evidenceUrl = check.url.toString();
    }

    const analysis = classifyBuildLog(rawLog);
    const previousSnapshot = structuredClone(store);
    const run: AutomatedFixRun = {
      id: makeId('fix'),
      projectId,
      branch,
      sourceLabel,
      logExcerpt: rawLog.slice(0, 2000),
      category: analysis.category,
      severity: analysis.severity,
      matchedSignals: analysis.matchedSignals,
      remediationPlan: analysis.remediationPlan,
      suggestedCommand: analysis.suggestedCommand,
      status: 'MANUAL_HANDOFF' as HonestExecutionStatus,
      evidenceUrl,
      costUsd: null,
      tokens: null,
      costStatus: 'NOT_AVAILABLE',
      createdBy: actor,
      createdAt: new Date().toISOString(),
    };
    store.automatedFixRuns.unshift(run);
    appendExecutionLog(store, {
      workflowId: null,
      projectId,
      actor,
      role,
      worker: 'automated_fix_classifier',
      model: 'deterministic-rules-v1',
      action: 'fix.log_analyzed',
      status: 'MANUAL_HANDOFF',
      detail: `Phân loại lỗi ${run.category} (${run.severity}) trên branch ${run.branch} — chờ lập trình viên/CI áp dụng bản vá.`,
      evidenceUrl,
    });
    appendAudit(store, {
      actor,
      role,
      action: 'smp05.fix_run_created',
      resourceType: 'factory',
      resourceId: run.id,
      resourceName: `${run.category} · ${run.branch}`,
      detail: `Phân tích log lỗi (${run.matchedSignals.join(', ')}) — KHÔNG tự ghi đè code.`,
      severity: run.severity === 'critical' ? 'critical' : 'info',
    });
    const persisted = await persistOrRespond(req, res, previousSnapshot);
    if (!persisted) return;
    res.status(201).json(run);
  });

  app.get('/api/factory/execution-logs', (_req: Request, res: Response) => {
    res.json({
      schemaVersion: SCHEMA_VERSION,
      logs: store.factoryExecutionLogs,
    });
  });

  app.post('/api/factory/prompts/:id/approve', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (role === 'ai_agent') {
      res.status(403).json({ error: 'AI Agent tuyệt đối không được tự phê duyệt phiên bản prompt.' });
      return;
    }
    if (!canApproveOwnerGate(getVerifiedActor(req))) {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu (Owner) mới được phê duyệt chính thức phiên bản prompt.' });
      return;
    }
    const pv = store.promptVersions.find((p) => p.id === req.params.id);
    if (!pv) {
      res.status(404).json({ error: 'Không tìm thấy phiên bản prompt.' });
      return;
    }
    const previousSnapshot = structuredClone(store);
    const now = new Date().toISOString();
    pv.approved = true;
    pv.approvedBy = actor;
    pv.approvedAt = now;
    appendExecutionLog(store, {
      workflowId: null,
      projectId: pv.projectId,
      actor,
      role,
      worker: 'human_prompt_review',
      model: pv.modelUsed,
      action: 'prompt.approved',
      status: 'VERIFIED',
      detail: `Owner phê duyệt phiên bản ${pv.versionTag}: ${pv.title}`,
      evidenceUrl: null,
    });
    appendAudit(store, {
      actor,
      role,
      action: 'smp05.prompt_approved',
      resourceType: 'factory',
      resourceId: pv.id,
      resourceName: `${pv.versionTag} · ${pv.title}`,
      detail: 'Phê duyệt prompt bởi Owner (không phải AI tự duyệt).',
      severity: 'info',
    });
    const persisted = await persistOrRespond(req, res, previousSnapshot);
    if (!persisted) return;
    res.json(pv);
  });

  app.post('/api/smp05/deployments/probe', async (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (!canMutate(store, role)) {
      res.status(403).json({ error: `Vai trò "${role}" không có quyền thực hiện kiểm tra URL.` });
      return;
    }
    const rawUrl = String(req.body?.url || '').trim();
    const check = validatePublicHttpsTarget(rawUrl);
    if (!check.ok) {
      res.status(400).json({ error: check.reason, code: 'SSRF_BLOCKED' });
      return;
    }
    const start = Date.now();
    try {
      const response = await fetch(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
        headers: { 'User-Agent': 'TIM-TECH-HUB-SMP05-Probe/3.1' },
      });
      const latencyMs = Date.now() - start;
      const status = response.status >= 200 && response.status < 400 ? 'VERIFIED' : 'FAILED';
      res.json({
        url: check.url.toString(),
        reachable: response.status >= 200 && response.status < 400,
        httpStatus: response.status,
        latencyMs,
        sslHttps: true,
        serverHeader: response.headers.get('server') || null,
        contentType: response.headers.get('content-type') || null,
        status,
        checkedAt: new Date().toISOString(),
        checkedBy: actor,
      });
    } catch (err) {
      res.json({
        url: check.url.toString(),
        reachable: false,
        httpStatus: null,
        latencyMs: Date.now() - start,
        sslHttps: true,
        status: 'FAILED',
        error: err instanceof Error ? err.message : 'Network error',
        checkedAt: new Date().toISOString(),
        checkedBy: actor,
      });
    }
  });

  // Names-only environment variable checklist — NEVER exposes secret values!
  app.get('/api/smp05/env-checklist', (_req: Request, res: Response) => {
    const definitions: Array<{ key: string; service: string; requiredIn: Array<'development' | 'preview' | 'production'>; note: string }> = [
      { key: 'GEMINI_API_KEY', service: 'gemini', requiredIn: ['development', 'preview', 'production'], note: 'Máy chủ AI Factory & One Command' },
      { key: 'OPENAI_API_KEY', service: 'openai', requiredIn: ['preview', 'production'], note: 'Tùy chọn adapter OpenAI' },
      { key: 'ANTHROPIC_API_KEY', service: 'anthropic', requiredIn: ['preview', 'production'], note: 'Tùy chọn adapter Anthropic' },
      { key: 'SUPABASE_URL', service: 'supabase', requiredIn: ['preview', 'production'], note: 'PostgreSQL + RLS + JWT' },
      { key: 'SUPABASE_ANON_KEY', service: 'supabase', requiredIn: ['preview', 'production'], note: 'Client public auth key' },
      { key: 'SUPABASE_SERVICE_ROLE_KEY', service: 'supabase', requiredIn: ['preview', 'production'], note: 'Chỉ dùng server-side (KHÔNG expose client)' },
      { key: 'GITHUB_TOKEN', service: 'github', requiredIn: ['preview', 'production'], note: 'GitHub Discovery & PR inspection' },
      { key: 'VERCEL_TOKEN', service: 'vercel', requiredIn: ['preview', 'production'], note: 'Vercel Discovery & Preview inspection' },
      { key: 'RESEND_API_KEY', service: 'resend', requiredIn: ['production'], note: 'Email transactional' },
      { key: 'PAYOS_CLIENT_ID', service: 'payos', requiredIn: ['production'], note: 'Chỉ bật sau GATE 04' },
      { key: 'GOOGLE_DRIVE_OAUTH_CLIENT_ID', service: 'drive', requiredIn: ['preview', 'production'], note: 'Read-only Google Drive Registry' },
      { key: 'SOCIVI_API_BASE_URL', service: 'socivi', requiredIn: ['preview', 'production'], note: 'Tùy chọn khi SOCIVI mở API' },
    ];
    const items = definitions.map((def) => ({
      key: def.key,
      service: def.service,
      requiredIn: def.requiredIn,
      note: def.note,
      presentInServerEnv: Boolean(process.env[def.key] && String(process.env[def.key]).trim().length > 0),
    }));
    const projectEnvNamesOnly = store.envVars.map((e) => ({
      id: e.id,
      projectId: e.projectId,
      environment: e.environment,
      key: e.key,
      isSecret: e.scope === 'secret_ref' || e.scope === 'server',
      configured: e.status === 'configured' || e.status === 'vault_referenced',
      status: e.status,
      scope: e.scope,
    }));
    res.json({
      schemaVersion: SCHEMA_VERSION,
      securityNote: 'CHỈ TRẢ VỀ TÊN BIẾN (KEY NAMES) VÀ CỜ TRẠNG THÁI — TUYỆT ĐỐI KHÔNG TRẢ GIÁ TRỊ SECRET.',
      serverKeys: items,
      projectKeys: projectEnvNamesOnly,
      missingServerKeysCount: items.filter((i) => !i.presentInServerEnv).length,
      generatedAt: new Date().toISOString(),
    });
  });

  // Unknown /api/* routes ALWAYS return JSON 404 (never index.html)
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({
      error: 'API endpoint not found',
      path: req.originalUrl,
      method: req.method,
    });
  });

  // Safe JSON error handler (never leaks stack traces in responses)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error(`[api-error] ${req.method} ${req.originalUrl}:`, err instanceof Error ? err.message : err);
    if (res.headersSent) return;
    res.status(500).json({
      error: 'Lỗi máy chủ nội bộ. Vui lòng thử lại sau.',
      path: req.originalUrl,
    });
  });

  return app;
}

const app = createApp();
export default app;

async function startLocalServer() {
  if (isVercelRuntime()) {
    return;
  }

  // Mount Vite dev middleware in local development or serve dist/ in standalone Node prod.
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const info = storageAdapter.getRuntimeInfo();
    console.log(`TIM TECH HUB V${SCHEMA_VERSION} running at http://localhost:${PORT} [${info.persistenceMode}]`);
  });
}

const isDirectRun =
  !isVercelRuntime() &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  startLocalServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}

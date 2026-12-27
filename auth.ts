import type { Request, Response, NextFunction } from 'express';
import type { RoleId } from './src/types.ts';

export type AuthMode = 'supabase_jwt' | 'experience_demo_isolated';
export type AppMode = 'experience' | 'production';

export interface ResolvedActor {
  actor: string;
  role: RoleId;
  authenticated: boolean;
  authMode: AuthMode;
  isDemoPreview: boolean;
  allowedProjects: string[] | null;
}

const ALLOWED_ROLES: RoleId[] = [
  'owner',
  'administrator',
  'developer',
  'operator',
  'viewer',
  'ai_agent',
];

export function getAppMode(): AppMode {
  return process.env.APP_MODE === 'production' ? 'production' : 'experience';
}

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);
}

export function getAuthMode(): AuthMode {
  if (getAppMode() === 'production') {
    return 'supabase_jwt';
  }
  if (isSupabaseAuthConfigured() && process.env.ALLOW_DEMO_ROLE_PREVIEW !== 'true') {
    return 'supabase_jwt';
  }
  return 'experience_demo_isolated';
}

export function areExternalMutationsAllowed(): boolean {
  return getAppMode() === 'production' && getAuthMode() === 'supabase_jwt';
}

const VERIFIED_TOKEN_CACHE = new Map<
  string,
  { actor: string; role: RoleId; allowedProjects: string[] | null; expiresAt: number }
>();

async function verifySupabaseBearerToken(
  token: string
): Promise<{ actor: string; role: RoleId; allowedProjects: string[] | null } | null> {
  const cached = VERIFIED_TOKEN_CACHE.get(token);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      actor: cached.actor,
      role: cached.role,
      allowedProjects: cached.allowedProjects,
    };
  }
  const baseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!baseUrl || !anonKey) return null;

  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const user = (await res.json()) as {
      id?: string;
      email?: string;
      app_metadata?: { role?: string; allowed_projects?: string[] };
    };
    const rawRole = String(user?.app_metadata?.role || 'viewer') as RoleId;
    const role: RoleId = ALLOWED_ROLES.includes(rawRole) ? rawRole : 'viewer';
    const allowedProjects = Array.isArray(user?.app_metadata?.allowed_projects)
      ? user.app_metadata.allowed_projects.map(String)
      : null;
    const actor = String(user?.email || user?.id || 'authenticated-user').slice(0, 120);
    VERIFIED_TOKEN_CACHE.set(token, {
      actor,
      role,
      allowedProjects,
      expiresAt: Date.now() + 60_000,
    });
    if (VERIFIED_TOKEN_CACHE.size > 500) {
      const oldest = VERIFIED_TOKEN_CACHE.keys().next().value;
      if (oldest) VERIFIED_TOKEN_CACHE.delete(oldest);
    }
    return { actor, role, allowedProjects };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Checks whether the resolved actor has access to a given projectId.
 * - Owners and administrators bypass scoped project allowlists.
 * - In Experience Demo Mode (`isDemoPreview === true`), demo browsing is permitted.
 * - In Production/JWT mode (`!isDemoPreview`), non-privileged actors are DEFAULT DENY
 *   unless `projectId` is explicitly listed in `app_metadata.allowed_projects`.
 */
export function hasProjectAccess(actor: ResolvedActor, projectId: string | null | undefined): boolean {
  if (actor.role === 'owner' || actor.role === 'administrator') return true;
  if (actor.isDemoPreview) return true;
  if (!projectId) return false;
  if (!actor.allowedProjects || actor.allowedProjects.length === 0) return false;
  return actor.allowedProjects.includes(projectId);
}

/**
 * Filters ALL project-scoped collections (not only `projects`) so scoped users
 * cannot read repositories, deployments, prompts, workflows, approvals, AI tasks,
 * or audit entries belonging to unauthorized projects.
 */
export function filterStoreByProjectScope<
  T extends {
    projects: Array<{ id: string }>;
    projectRepositoryLinks: Array<{ projectId: string; repositoryId: string }>;
    repositories: Array<{ id: string }>;
    deployments: Array<{ projectId?: string | null }>;
    domains: Array<{ projectId?: string | null }>;
    projectServices: Array<{ projectId: string }>;
    prompts: Array<{ projectId?: string | null }>;
    promptVersions: Array<{ projectId?: string | null }>;
    knowledgeBase: Array<{ projectId?: string | null }>;
    durableWorkflows: Array<{ projectId?: string | null }>;
    approvals: Array<{ projectId?: string | null }>;
    approvalGates: Array<{ projectId?: string | null }>;
    aiTasks: Array<{ projectId?: string | null }>;
    testRuns: Array<{ projectId?: string | null }>;
    envVars: Array<{ projectId?: string | null }>;
    iterationRuns: Array<{ projectId: string }>;
    releases: Array<{ projectId: string }>;
    improvements: Array<{ projectId: string }>;
    factoryBlueprints: Array<{ linkedProjectId?: string | null }>;
    auditLogs: Array<{ resourceType: string; resourceId?: string | null }>;
    driveRegistry?: Array<{ projectId?: string | null }>;
    automatedFixRuns?: Array<{ projectId?: string | null }>;
    factoryExecutionLogs?: Array<{ projectId?: string | null }>;
  }
>(store: T, actor: ResolvedActor): T {
  if (actor.role === 'owner' || actor.role === 'administrator' || actor.isDemoPreview) {
    return store;
  }
  const allowedProjects = store.projects.filter((p) => hasProjectAccess(actor, p.id));
  const allowedProjectIds = new Set(allowedProjects.map((p) => p.id));
  const allowedLinks = store.projectRepositoryLinks.filter((l) => allowedProjectIds.has(l.projectId));
  const allowedRepoIds = new Set(allowedLinks.map((l) => l.repositoryId));

  return {
    ...store,
    projects: allowedProjects,
    projectRepositoryLinks: allowedLinks,
    repositories: store.repositories.filter((r) => allowedRepoIds.has(r.id)),
    deployments: store.deployments.filter((d) => d.projectId && allowedProjectIds.has(d.projectId)),
    domains: store.domains.filter((d) => d.projectId && allowedProjectIds.has(d.projectId)),
    projectServices: store.projectServices.filter((s) => allowedProjectIds.has(s.projectId)),
    prompts: store.prompts.filter((p) => p.projectId && allowedProjectIds.has(p.projectId)),
    promptVersions: store.promptVersions.filter((p) => p.projectId && allowedProjectIds.has(p.projectId)),
    knowledgeBase: store.knowledgeBase.filter((k) => k.projectId && allowedProjectIds.has(k.projectId)),
    durableWorkflows: store.durableWorkflows.filter((w) => w.projectId && allowedProjectIds.has(w.projectId)),
    approvals: store.approvals.filter((a) => a.projectId && allowedProjectIds.has(a.projectId)),
    approvalGates: store.approvalGates.filter((g) => g.projectId && allowedProjectIds.has(g.projectId)),
    aiTasks: store.aiTasks.filter((t) => t.projectId && allowedProjectIds.has(t.projectId)),
    testRuns: store.testRuns.filter((t) => t.projectId && allowedProjectIds.has(t.projectId)),
    envVars: store.envVars.filter((e) => e.projectId && allowedProjectIds.has(e.projectId)),
    iterationRuns: store.iterationRuns.filter((r) => allowedProjectIds.has(r.projectId)),
    releases: store.releases.filter((r) => allowedProjectIds.has(r.projectId)),
    improvements: store.improvements.filter((i) => allowedProjectIds.has(i.projectId)),
    factoryBlueprints: store.factoryBlueprints.filter(
      (b) => b.linkedProjectId && allowedProjectIds.has(b.linkedProjectId)
    ),
    auditLogs: store.auditLogs.filter(
      (a) => a.resourceType === 'project' && a.resourceId && allowedProjectIds.has(a.resourceId)
    ),
    ...(Array.isArray(store.driveRegistry)
      ? { driveRegistry: store.driveRegistry.filter((d) => d.projectId && allowedProjectIds.has(d.projectId)) }
      : {}),
    ...(Array.isArray(store.automatedFixRuns)
      ? { automatedFixRuns: store.automatedFixRuns.filter((f) => f.projectId && allowedProjectIds.has(f.projectId)) }
      : {}),
    ...(Array.isArray(store.factoryExecutionLogs)
      ? { factoryExecutionLogs: store.factoryExecutionLogs.filter((l) => l.projectId && allowedProjectIds.has(l.projectId)) }
      : {}),
  };
}

/**
 * Blocks AI agents from self-approving owner/governance gates.
 */
export function canApproveOwnerGate(actor: ResolvedActor): boolean {
  if (actor.role === 'ai_agent') return false;
  return actor.role === 'owner';
}

/**
 * Security middleware attached before /api routes.
 * - In `supabase_jwt` / production mode:
 *   * ONLY `GET /api/health` is publicly accessible (minimal response handled in server.ts).
 *   * ALL other reads & mutations (/api/store, /api/projects, /api/services,
 *     audit logs, repositories, workflows, knowledge base, etc.) require a
 *     verified Bearer JWT — otherwise fail closed with HTTP 401!
 *   * NEVER trusts client-supplied `x-tim-role` or `x-tim-actor`.
 * - In `experience_demo_isolated` mode:
 *   * Permits full RBAC preview strictly inside the isolated demo dataset.
 */
const sessionCookie = '__Host-tim-session';
const cookieOptions = { secure: true, httpOnly: true, sameSite: 'strict' as const, path: '/' };

async function handleSession(req: Request, res: Response, token?: string) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' || req.get('x-tim-session') !== '1' || !req.is('application/json')) {
    res.sendStatus(403);
    return;
  }
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, '');
  const key = process.env.SUPABASE_ANON_KEY;
  const logout = req.path === '/session/logout';
  if (logout) {
    res.clearCookie(sessionCookie, cookieOptions);
    if (token) VERIFIED_TOKEN_CACHE.delete(token);
  }
  if (!url?.startsWith('https://') || !key) {
    res.status(503).json({ error: 'Cần cấu hình SUPABASE_URL và SUPABASE_ANON_KEY trên máy chủ.' });
    return;
  }
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  const options = { method: 'POST', redirect: 'error' as const, signal: AbortSignal.timeout(9000) };
  try {
    if (logout) {
      if (token) await fetch(url + '/auth/v1/logout?scope=local', {
        ...options, headers: { ...headers, Authorization: 'Bearer ' + token },
      });
      res.json({ ok: true });
      return;
    }
    const { email, password, code, action } = req.body || {};
    const send = action === 'send';
    const verify = action === 'verify';
    let tokenHash: string | null = null;
    if (verify && typeof code === 'string' && code.length <= 4096 && code.startsWith('https://')) {
      const link = new URL(code);
      if (link.origin === new URL(url).origin && link.pathname === '/auth/v1/verify' &&
          link.searchParams.get('type') === 'magiclink') {
        tokenHash = link.searchParams.get('token');
      }
    }
    if (typeof email !== 'string' || !email.includes('@') || email.length > 254 ||
        (!send && (verify ? !tokenHash && (typeof code !== 'string' || !/^\d{6,10}$/.test(code))
          : typeof password !== 'string' || !password || password.length > 1024))) {
      res.status(400).json({ error: 'Kiểm tra email và thông tin đăng nhập.' });
      return;
    }
    const endpoint = send ? 'otp' : verify ? 'verify' : 'token?grant_type=password';
    const body = send ? { email, create_user: false }
      : tokenHash ? { token_hash: tokenHash, type: 'magiclink' }
      : verify ? { email, token: code, type: 'email' } : { email, password };
    const result = await fetch(url + '/auth/v1/' + endpoint, { ...options, headers, body: JSON.stringify(body) });
    if (result.status === 429) {
      res.status(429).json({ error: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.' });
      return;
    }
    if (!result.ok) {
      res.status(400).json({ error: send ? 'Không gửi được mã. Kiểm tra tài khoản và cấu hình email.' : 'Email, mật khẩu hoặc mã xác nhận không hợp lệ.' });
      return;
    }
    if (!send) {
      const data = await result.json() as { access_token?: string; expires_in?: number; user?: { email?: string } };
      if (tokenHash && data.user?.email?.toLowerCase() !== email.toLowerCase()) {
        res.status(400).json({ error: 'Liên kết không khớp với email đăng nhập.' });
        return;
      }
      if (!data.access_token || !(await verifySupabaseBearerToken(data.access_token))) {
        res.status(401).json({ error: 'Không thể xác minh phiên đăng nhập.' });
        return;
      }
      res.cookie(sessionCookie, data.access_token, { ...cookieOptions, maxAge: Math.min(data.expires_in || 3600, 3600) * 1000 });
    }
    res.json({ ok: true });
  } catch {
    res.status(503).json({ error: 'Không thể kết nối dịch vụ xác thực. Vui lòng thử lại.' });
  }
}

export async function attachVerifiedActor(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authMode = getAuthMode();

  if (authMode === 'supabase_jwt') {
    const cookie = req.headers.cookie?.split(/;\s*/).find(v => v.startsWith(sessionCookie + '='))?.slice(sessionCookie.length + 1);
    const bearer = extractBearerToken(req);
    if (req.path === '/session/login' || req.path === '/session/logout') {
      return handleSession(req, res, cookie);
    }
    if (cookie && !bearer && !['GET','HEAD','OPTIONS'].includes(req.method) && req.get('x-tim-session') !== '1') {
      res.sendStatus(403);
      return;
    }
    const token = bearer || cookie;
    const verified = token ? await verifySupabaseBearerToken(token) : null;
    if (verified) {
      res.setHeader('X-Tim-Verified-Role', verified.role);
      res.setHeader('Cache-Control', 'private, no-store');
      (req as Request & { resolvedActor?: ResolvedActor }).resolvedActor = {
        actor: verified.actor,
        role: verified.role,
        authenticated: true,
        authMode,
        isDemoPreview: false,
        allowedProjects: verified.allowedProjects,
      };
      next();
      return;
    }

    // Only minimal health check is public when unauthenticated in production/JWT mode.
    const isPublicHealth = req.method === 'GET' && req.path === '/health';
    if (isPublicHealth) {
      (req as Request & { resolvedActor?: ResolvedActor }).resolvedActor = {
        actor: 'anonymous',
        role: 'viewer',
        authenticated: false,
        authMode,
        isDemoPreview: false,
        allowedProjects: [],
      };
      next();
      return;
    }

    res.status(401).json({
      error: 'Yêu cầu xác thực Bearer JWT hợp lệ để truy cập API trong chế độ Production.',
      authMode,
    });
    return;
  }

  // Isolated Experience Demo Mode — role header only previews RBAC on demo data.
  const rawRole = String(req.headers['x-tim-role'] || 'viewer') as RoleId;
  const role: RoleId = ALLOWED_ROLES.includes(rawRole) ? rawRole : 'viewer';
  const rawActor = String(req.headers['x-tim-actor'] || `${role}@tim.demo`).slice(0, 120);
  const safeActor = rawActor.replace(/[\r\n<>]/g, '');

  (req as Request & { resolvedActor?: ResolvedActor }).resolvedActor = {
    actor: safeActor || `${role}@tim.demo`,
    role,
    authenticated: false,
    authMode,
    isDemoPreview: true,
    allowedProjects: null,
  };
  next();
}

export function getVerifiedActor(req: Request): ResolvedActor {
  const attached = (req as Request & { resolvedActor?: ResolvedActor }).resolvedActor;
  if (attached) return attached;
  return {
    actor: 'anonymous',
    role: 'viewer',
    authenticated: false,
    authMode: getAuthMode(),
    isDemoPreview: getAuthMode() === 'experience_demo_isolated',
    allowedProjects: [],
  };
}

export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  if (process.env.VERCEL_ENV === 'production' || req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  }
  next();
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const RATE_BUCKETS = new Map<string, RateBucket>();

export function apiRateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  const ip =
    String(req.headers['x-forwarded-for'] || '')
      .split(',')[0]
      .trim() ||
    req.socket?.remoteAddress ||
    'unknown';

  const isAiRoute =
    req.path.startsWith('/ai/') ||
    req.path.includes('/one-command') ||
    req.path.includes('/prompts/generate') ||
    req.path.includes('/portfolio/audit');
  const isMutation = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';

  const isLogin = req.path === '/session/login';
  const bucketType = isLogin ? 'login' : isAiRoute ? 'ai' : isMutation ? 'write' : 'read';
  const maxRequests = isLogin ? 10 : isAiRoute ? 25 : isMutation ? 120 : 300;
  const windowMs = 60_000;
  const key = `${bucketType}:${ip}`;
  const now = Date.now();

  let bucket = RATE_BUCKETS.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    RATE_BUCKETS.set(key, bucket);
  }
  bucket.count += 1;

  if (RATE_BUCKETS.size > 5000) {
    for (const [k, v] of RATE_BUCKETS.entries()) {
      if (v.resetAt <= now) RATE_BUCKETS.delete(k);
    }
  }

  res.setHeader('X-RateLimit-Limit', String(maxRequests));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - bucket.count)));

  if (bucket.count > maxRequests) {
    res.status(429).json({
      error: 'Quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít giây.',
      retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000),
    });
    return;
  }
  next();
}

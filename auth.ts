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

const VERIFIED_TOKEN_CACHE = new Map<string, { actor: string; role: RoleId; expiresAt: number }>();

async function verifySupabaseBearerToken(token: string): Promise<{ actor: string; role: RoleId } | null> {
  const cached = VERIFIED_TOKEN_CACHE.get(token);
  if (cached && cached.expiresAt > Date.now()) {
    return { actor: cached.actor, role: cached.role };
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
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const user = (await res.json()) as {
      id?: string;
      email?: string;
      app_metadata?: { role?: string };
    };
    const rawRole = String(user?.app_metadata?.role || 'viewer') as RoleId;
    const role: RoleId = ALLOWED_ROLES.includes(rawRole) ? rawRole : 'viewer';
    const actor = String(user?.email || user?.id || 'authenticated-user').slice(0, 120);
    VERIFIED_TOKEN_CACHE.set(token, {
      actor,
      role,
      expiresAt: Date.now() + 60_000,
    });
    if (VERIFIED_TOKEN_CACHE.size > 500) {
      const oldest = VERIFIED_TOKEN_CACHE.keys().next().value;
      if (oldest) VERIFIED_TOKEN_CACHE.delete(oldest);
    }
    return { actor, role };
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
 * Security middleware attached before /api routes.
 * - In `supabase_jwt` / production mode: NEVER trusts client-supplied `x-tim-role`
 *   or `x-tim-actor`. Unauthenticated callers resolve to anonymous `viewer` on
 *   safe reads, and mutations fail closed with HTTP 401.
 * - In `experience_demo_isolated` mode: permits RBAC preview strictly against the
 *   isolated demo store (`externalMutationsAllowed === false`).
 */
export async function attachVerifiedActor(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authMode = getAuthMode();

  if (authMode === 'supabase_jwt') {
    const token = extractBearerToken(req);
    const verified = token ? await verifySupabaseBearerToken(token) : null;
    if (verified) {
      (req as Request & { resolvedActor?: ResolvedActor }).resolvedActor = {
        actor: verified.actor,
        role: verified.role,
        authenticated: true,
        authMode,
        isDemoPreview: false,
      };
      next();
      return;
    }

    // Fail closed for state-changing requests when unauthenticated in production/JWT mode.
    const isRead = req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS';
    const isHealth = req.path === '/health' || req.path === '/runtime';
    if (!isRead && !isHealth) {
      res.status(401).json({
        error: 'Yêu cầu xác thực hợp lệ (Bearer JWT) để thực hiện thay đổi trong chế độ Production.',
        authMode,
      });
      return;
    }

    (req as Request & { resolvedActor?: ResolvedActor }).resolvedActor = {
      actor: 'anonymous',
      role: 'viewer',
      authenticated: false,
      authMode,
      isDemoPreview: false,
    };
    next();
    return;
  }

  // Isolated Experience Demo Mode — role header only controls in-app demo RBAC preview.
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

  const bucketType = isAiRoute ? 'ai' : isMutation ? 'write' : 'read';
  const maxRequests = isAiRoute ? 25 : isMutation ? 120 : 300;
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

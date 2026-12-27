import type { HubStore, RoleId } from './types.ts';

export interface RuntimeMetadata {
  appMode?: 'experience' | 'production';
  authMode?: 'supabase_jwt' | 'experience_demo_isolated';
  persistenceMode?: 'local_json' | 'experience_ephemeral' | 'supabase_postgres';
  persistenceLabel?: string;
  isEphemeral?: boolean;
  isVercel?: boolean;
  dbReady?: boolean;
  storeVersion?: number;
  externalMutationsDisabled?: boolean;
  schemaVersion?: string;
  geminiConfigured: boolean;
  openaiConfigured?: boolean;
  anthropicConfigured?: boolean;
  openaiCompatConfigured?: boolean;
  supabaseConfigured?: boolean;
  supabaseAuthConfigured?: boolean;
  githubTokenConfigured?: boolean;
  vercelTokenConfigured?: boolean;
}

export interface StoreResponse extends HubStore {
  runtime?: RuntimeMetadata;
}

export type AdapterStatus =
  | 'NOT_CONFIGURED'
  | 'CONFIGURED'
  | 'CONNECTED'
  | 'DISCONNECTED'
  | 'ERROR'
  | 'MANUAL_HANDOFF';

export interface ExternalAdapterStatus {
  id: string;
  name: string;
  kind: 'ai_api' | 'studio_handoff' | 'git_platform' | 'deploy_platform' | 'database';
  state: AdapterStatus;
  keyPresent: boolean;
  lastVerifiedAt: string | null;
  note: string;
}

export interface AdaptersStatusResponse {
  schemaVersion: string;
  appMode: 'experience' | 'production';
  adapters: ExternalAdapterStatus[];
}

export interface ProbeProviderResponse {
  id: string;
  name: string;
  state: AdapterStatus;
  probed: boolean;
  latencyMs?: number;
  model?: string;
  lastVerifiedAt?: string | null;
  message: string;
}

export interface TestingMatrixCheck {
  id: string;
  name: string;
  category: string;
  status: string;
  note: string;
}

export interface TestingMatrixResponse {
  schemaVersion: string;
  generatedAt: string;
  checks: TestingMatrixCheck[];
}

export interface VersionConflictEvent {
  path: string;
  expectedVersion?: number;
  currentVersion?: number;
  message: string;
  at: string;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  data: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, data: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

let currentRole: RoleId = 'owner';
let authBearerToken: string | null = null;
let currentStoreVersion: number | null = null;

type ConflictListener = (event: VersionConflictEvent) => void;
const conflictListeners = new Set<ConflictListener>();

export function setApiRole(role: RoleId) {
  currentRole = role;
}

export function setAuthBearerToken(token: string | null) {
  authBearerToken = token;
}

export function getCurrentStoreVersion(): number | null {
  return currentStoreVersion;
}

export function setCurrentStoreVersion(version: number | null) {
  if (version === null || (Number.isInteger(version) && version >= 0)) {
    currentStoreVersion = version;
  }
}

export function onVersionConflict(listener: ConflictListener): () => void {
  conflictListeners.add(listener);
  return () => {
    conflictListeners.delete(listener);
  };
}

function captureStoreVersion(res: Response) {
  const raw = res.headers.get('x-store-version');
  if (!raw) return;
  const parsed = Number(raw);
  if (Number.isInteger(parsed) && parsed >= 0) {
    currentStoreVersion = parsed;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isMutation = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-tim-session': '1',
    'x-tim-role': currentRole,
    'x-tim-actor': `${currentRole}@tim.demo`,
    ...((options.headers as Record<string, string>) || {}),
  };

  if (
    isMutation &&
    currentStoreVersion !== null &&
    !headers['x-expected-version'] &&
    !headers['If-Match']
  ) {
    headers['x-expected-version'] = String(currentStoreVersion);
  }

  if (authBearerToken) {
    headers.Authorization = `Bearer ${authBearerToken}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (res.status === 401 && !path.startsWith('/api/session/')) {
    window.dispatchEvent(new Event('tim-login-required'));
  }
  if (res.ok && path === '/api/store') {
    const role = res.headers.get('x-tim-verified-role');
    if (role) window.dispatchEvent(new CustomEvent('tim-verified-role', { detail: role }));
  }
  captureStoreVersion(res);

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof data.code === 'string' ? data.code : undefined;
    const message =
      typeof data.error === 'string' && data.error
        ? data.error
        : `Request failed (${res.status})`;

    if (res.status === 409 && code === 'VERSION_CONFLICT') {
      const event: VersionConflictEvent = {
        path,
        expectedVersion:
          typeof data.expectedVersion === 'number' ? data.expectedVersion : undefined,
        currentVersion:
          typeof data.currentVersion === 'number' ? data.currentVersion : undefined,
        message,
        at: new Date().toISOString(),
      };
      if (typeof event.currentVersion === 'number') {
        currentStoreVersion = event.currentVersion;
      }
      conflictListeners.forEach((fn) => fn(event));
    }

    throw new ApiError(message, res.status, code, data);
  }

  return data as T;
}

export async function fetchStore(): Promise<StoreResponse> {
  const data = await apiRequest<StoreResponse>('/api/store');
  if (typeof data.runtime?.storeVersion === 'number') {
    currentStoreVersion = data.runtime.storeVersion;
  }
  return data;
}

export function fetchAdaptersStatus(): Promise<AdaptersStatusResponse> {
  return apiRequest<AdaptersStatusResponse>('/api/adapters/status');
}

export function probeAiProvider(providerId: string): Promise<ProbeProviderResponse> {
  return apiRequest<ProbeProviderResponse>(
    `/api/factory/providers/${encodeURIComponent(providerId)}/probe`,
    { method: 'POST' }
  );
}

export function fetchTestingMatrix(): Promise<TestingMatrixResponse> {
  return apiRequest<TestingMatrixResponse>('/api/testing/matrix');
}

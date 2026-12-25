import type { HubStore, RoleId } from './types.ts';

export interface RuntimeMetadata {
  appMode?: 'experience' | 'production';
  authMode?: 'supabase_jwt' | 'experience_demo_isolated';
  persistenceMode?: 'local_json' | 'experience_ephemeral' | 'supabase_postgres';
  persistenceLabel?: string;
  isEphemeral?: boolean;
  isVercel?: boolean;
  externalMutationsDisabled?: boolean;
  schemaVersion?: string;
  geminiConfigured: boolean;
  openaiConfigured?: boolean;
  anthropicConfigured?: boolean;
  supabaseConfigured?: boolean;
  supabaseAuthConfigured?: boolean;
  githubTokenConfigured?: boolean;
  vercelTokenConfigured?: boolean;
}

export interface StoreResponse extends HubStore {
  runtime?: RuntimeMetadata;
}

let currentRole: RoleId = 'owner';
let authBearerToken: string | null = null;

export function setApiRole(role: RoleId) {
  currentRole = role;
}

export function setAuthBearerToken(token: string | null) {
  authBearerToken = token;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-tim-role': currentRole,
    'x-tim-actor': `${currentRole}@tim.demo`,
    ...((options.headers as Record<string, string>) || {}),
  };

  if (authBearerToken) {
    headers.Authorization = `Bearer ${authBearerToken}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function fetchStore(): Promise<StoreResponse> {
  return apiRequest<StoreResponse>('/api/store');
}

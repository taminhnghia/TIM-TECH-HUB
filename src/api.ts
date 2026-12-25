import type { HubStore, RoleId } from './types.ts';

export interface StoreResponse extends HubStore {
  runtime?: {
    geminiConfigured: boolean;
  };
}

let currentRole: RoleId = 'owner';

export function setApiRole(role: RoleId) {
  currentRole = role;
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

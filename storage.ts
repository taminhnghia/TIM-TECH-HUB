import fs from 'fs';
import path from 'path';
import type { HubStore } from './src/types.ts';

export type PersistenceMode =
  | 'local_json'
  | 'experience_ephemeral'
  | 'supabase_postgres';

export interface StorageRuntimeInfo {
  persistenceMode: PersistenceMode;
  isEphemeral: boolean;
  isVercel: boolean;
  supabaseConfigured: boolean;
  label: string;
}

export interface StorageAdapter {
  readonly mode: PersistenceMode;
  readonly isEphemeral: boolean;
  readonly runtimeInfo: StorageRuntimeInfo;
  load(): HubStore | null;
  save(store: HubStore): void;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'tim-tech-hub.json');

export function isVercelRuntime(): boolean {
  return Boolean(process.env.VERCEL === '1' || process.env.VERCEL === 'true' || process.env.VERCEL_ENV);
}

export function isSupabaseDbConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function detectPersistenceMode(): PersistenceMode {
  if (isSupabaseDbConfigured()) return 'supabase_postgres';
  if (isVercelRuntime()) return 'experience_ephemeral';
  return 'local_json';
}

export function getStorageRuntimeInfo(): StorageRuntimeInfo {
  const mode = detectPersistenceMode();
  const isVercel = isVercelRuntime();
  const supabaseConfigured = isSupabaseDbConfigured();
  if (mode === 'supabase_postgres') {
    return {
      persistenceMode: mode,
      isEphemeral: false,
      isVercel,
      supabaseConfigured,
      label: 'Supabase PostgreSQL (adapter configured)',
    };
  }
  if (mode === 'experience_ephemeral') {
    return {
      persistenceMode: mode,
      isEphemeral: true,
      isVercel,
      supabaseConfigured,
      label: 'Experience Mode (ephemeral serverless memory — resets on cold start)',
    };
  }
  return {
    persistenceMode: mode,
    isEphemeral: false,
    isVercel,
    supabaseConfigured,
    label: 'Local Dev JSON (data/tim-tech-hub.json)',
  };
}

class LocalJsonStorageAdapter implements StorageAdapter {
  readonly mode: PersistenceMode = 'local_json';
  readonly isEphemeral = false;
  readonly runtimeInfo: StorageRuntimeInfo = getStorageRuntimeInfo();

  load(): HubStore | null {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        return JSON.parse(raw) as HubStore;
      }
    } catch (err) {
      console.error('[storage:local_json] Failed to read data file:', err);
    }
    return null;
  }

  save(store: HubStore): void {
    if (isVercelRuntime()) {
      // Defensive guard: never write to Vercel's read-only serverless filesystem.
      return;
    }
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf-8');
    } catch (err) {
      console.error('[storage:local_json] Failed to write data file:', err);
    }
  }
}

let ephemeralSnapshot: HubStore | null = null;

class EphemeralMemoryStorageAdapter implements StorageAdapter {
  readonly mode: PersistenceMode = 'experience_ephemeral';
  readonly isEphemeral = true;
  readonly runtimeInfo: StorageRuntimeInfo = getStorageRuntimeInfo();

  load(): HubStore | null {
    return ephemeralSnapshot;
  }

  save(store: HubStore): void {
    ephemeralSnapshot = store;
  }
}

class SupabasePostgresStorageAdapter implements StorageAdapter {
  readonly mode: PersistenceMode = 'supabase_postgres';
  readonly isEphemeral = false;
  readonly runtimeInfo: StorageRuntimeInfo = getStorageRuntimeInfo();
  private memoryCache: HubStore | null = null;
  private lastSyncWarningLogged = false;

  load(): HubStore | null {
    return this.memoryCache;
  }

  save(store: HubStore): void {
    this.memoryCache = store;
    // Trigger non-blocking upsert into Supabase REST snapshot table when configured.
    // Full relational tables are defined in supabase/migrations/0001_tim_tech_hub_schema.sql.
    void this.persistSnapshotAsync(store);
  }

  async hydrateFromRemote(): Promise<HubStore | null> {
    const baseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!baseUrl || !serviceKey) return null;
    try {
      const url = `${baseUrl.replace(/\/+$/, '')}/rest/v1/tim_hub_snapshots?id=eq.primary&select=payload,version`;
      const res = await fetch(url, {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) {
        if (!this.lastSyncWarningLogged) {
          console.warn(`[storage:supabase] Snapshot hydrate returned HTTP ${res.status}. Run migration 0001_tim_tech_hub_schema.sql.`);
          this.lastSyncWarningLogged = true;
        }
        return null;
      }
      const rows = (await res.json()) as Array<{ payload?: HubStore; version?: number }>;
      if (Array.isArray(rows) && rows[0]?.payload && Array.isArray(rows[0].payload.projects)) {
        this.memoryCache = rows[0].payload;
        return this.memoryCache;
      }
    } catch (err) {
      if (!this.lastSyncWarningLogged) {
        console.warn('[storage:supabase] Remote hydrate failed; falling back to in-memory seed.', err instanceof Error ? err.message : '');
        this.lastSyncWarningLogged = true;
      }
    }
    return null;
  }

  private async persistSnapshotAsync(store: HubStore): Promise<void> {
    const baseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!baseUrl || !serviceKey) return;
    try {
      const url = `${baseUrl.replace(/\/+$/, '')}/rest/v1/tim_hub_snapshots`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          id: 'primary',
          schema_version: store.meta.schemaVersion,
          payload: store,
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok && !this.lastSyncWarningLogged) {
        console.warn(`[storage:supabase] Snapshot persist returned HTTP ${res.status}.`);
        this.lastSyncWarningLogged = true;
      }
    } catch (err) {
      if (!this.lastSyncWarningLogged) {
        console.warn('[storage:supabase] Snapshot persist failed:', err instanceof Error ? err.message : '');
        this.lastSyncWarningLogged = true;
      }
    }
  }
}

export function createStorageAdapter(): StorageAdapter {
  const mode = detectPersistenceMode();
  if (mode === 'supabase_postgres') {
    return new SupabasePostgresStorageAdapter();
  }
  if (mode === 'experience_ephemeral') {
    return new EphemeralMemoryStorageAdapter();
  }
  return new LocalJsonStorageAdapter();
}

export { SupabasePostgresStorageAdapter };

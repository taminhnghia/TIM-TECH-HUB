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
  dbReady: boolean;
  currentVersion: number;
  label: string;
}

export class OptimisticLockError extends Error {
  constructor(expected: number, actual: number) {
    super(`Xung đột phiên bản dữ liệu (expected v${expected}, actual v${actual}). Vui lòng tải lại.`);
    this.name = 'OptimisticLockError';
  }
}

export class DatabaseUnavailableError extends Error {
  constructor(message = 'Cơ sở dữ liệu Production không khả dụng (fail-closed).') {
    super(message);
    this.name = 'DatabaseUnavailableError';
  }
}

export interface StorageAdapter {
  readonly mode: PersistenceMode;
  readonly isEphemeral: boolean;
  init(): Promise<{ store: HubStore | null; version: number; ready: boolean }>;
  load(): Promise<{ store: HubStore | null; version: number }>;
  save(store: HubStore, expectedVersion?: number): Promise<{ version: number }>;
  getRuntimeInfo(): StorageRuntimeInfo;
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

export function getStorageRuntimeInfo(version = 1, dbReady = true): StorageRuntimeInfo {
  const mode = detectPersistenceMode();
  const isVercel = isVercelRuntime();
  const supabaseConfigured = isSupabaseDbConfigured();
  if (mode === 'supabase_postgres') {
    return {
      persistenceMode: mode,
      isEphemeral: false,
      isVercel,
      supabaseConfigured,
      dbReady,
      currentVersion: version,
      label: dbReady
        ? 'Supabase PostgreSQL (async + optimistic lock)'
        : 'Supabase PostgreSQL (unreachable — fail-closed)',
    };
  }
  if (mode === 'experience_ephemeral') {
    return {
      persistenceMode: mode,
      isEphemeral: true,
      isVercel,
      supabaseConfigured,
      dbReady: true,
      currentVersion: version,
      label: 'Experience Mode (ephemeral serverless memory — resets on cold start)',
    };
  }
  return {
    persistenceMode: mode,
    isEphemeral: false,
    isVercel,
    supabaseConfigured,
    dbReady: true,
    currentVersion: version,
    label: 'Local Dev JSON (data/tim-tech-hub.json)',
  };
}

class LocalJsonStorageAdapter implements StorageAdapter {
  readonly mode: PersistenceMode = 'local_json';
  readonly isEphemeral = false;
  private version = 1;

  async init() {
    const result = await this.load();
    return { ...result, ready: true };
  }

  async load(): Promise<{ store: HubStore | null; version: number }> {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as HubStore;
        return { store: parsed, version: this.version };
      }
    } catch (err) {
      console.error('[storage:local_json] Failed to read data file:', err);
    }
    return { store: null, version: this.version };
  }

  async save(store: HubStore, expectedVersion?: number): Promise<{ version: number }> {
    if (expectedVersion !== undefined && expectedVersion !== this.version) {
      throw new OptimisticLockError(expectedVersion, this.version);
    }
    if (isVercelRuntime()) {
      return { version: this.version };
    }
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DATA_FILE);
    this.version += 1;
    return { version: this.version };
  }

  getRuntimeInfo(): StorageRuntimeInfo {
    return getStorageRuntimeInfo(this.version, true);
  }
}

let ephemeralSnapshot: HubStore | null = null;
let ephemeralVersion = 1;

class EphemeralMemoryStorageAdapter implements StorageAdapter {
  readonly mode: PersistenceMode = 'experience_ephemeral';
  readonly isEphemeral = true;

  async init() {
    return { store: ephemeralSnapshot, version: ephemeralVersion, ready: true };
  }

  async load() {
    return { store: ephemeralSnapshot, version: ephemeralVersion };
  }

  async save(store: HubStore, expectedVersion?: number) {
    if (expectedVersion !== undefined && expectedVersion !== ephemeralVersion) {
      throw new OptimisticLockError(expectedVersion, ephemeralVersion);
    }
    ephemeralSnapshot = store;
    ephemeralVersion += 1;
    return { version: ephemeralVersion };
  }

  getRuntimeInfo(): StorageRuntimeInfo {
    return getStorageRuntimeInfo(ephemeralVersion, true);
  }
}

/**
 * Async Supabase PostgreSQL adapter:
 * - Checks remote state BEFORE any seed write (never clobbers existing DB data).
 * - Awaits persistence and enforces optimistic locking via `version` column.
 * - Reports `dbReady: false` when unreachable so production mode fails closed.
 */
class SupabasePostgresStorageAdapter implements StorageAdapter {
  readonly mode: PersistenceMode = 'supabase_postgres';
  readonly isEphemeral = false;
  private version = 1;
  private dbReady = false;
  private memoryCache: HubStore | null = null;

  private getCredentials(): { baseUrl: string; serviceKey: string } {
    const baseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    if (!baseUrl || !serviceKey) {
      throw new DatabaseUnavailableError('Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY.');
    }
    return { baseUrl, serviceKey };
  }

  async init(): Promise<{ store: HubStore | null; version: number; ready: boolean }> {
    try {
      const result = await this.load();
      this.dbReady = true;
      return { ...result, ready: true };
    } catch (err) {
      this.dbReady = false;
      console.error('[storage:supabase] Init failed (fail-closed in production):', err instanceof Error ? err.message : err);
      return { store: null, version: this.version, ready: false };
    }
  }

  async load(): Promise<{ store: HubStore | null; version: number }> {
    const { baseUrl, serviceKey } = this.getCredentials();
    const url = `${baseUrl}/rest/v1/tim_hub_snapshots?id=eq.primary&select=payload,version`;
    const res = await fetch(url, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      throw new DatabaseUnavailableError(`Supabase load HTTP ${res.status}. Kiểm tra migration 0001_tim_tech_hub_schema.sql.`);
    }
    const rows = (await res.json()) as Array<{ payload?: HubStore; version?: number }>;
    this.dbReady = true;
    if (Array.isArray(rows) && rows[0]?.payload && Array.isArray(rows[0].payload.projects)) {
      this.memoryCache = rows[0].payload;
      this.version = typeof rows[0].version === 'number' ? rows[0].version : 1;
      return { store: this.memoryCache, version: this.version };
    }
    return { store: null, version: 0 };
  }

  async save(store: HubStore, expectedVersion?: number): Promise<{ version: number }> {
    const { baseUrl, serviceKey } = this.getCredentials();
    const targetExpected = expectedVersion ?? this.version;

    // First-time insert only when remote row does not yet exist (version === 0)
    if (targetExpected === 0) {
      const insertRes = await fetch(`${baseUrl}/rest/v1/tim_hub_snapshots`, {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          id: 'primary',
          schema_version: store.meta.schemaVersion,
          payload: store,
          version: 1,
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(6000),
      });
      if (!insertRes.ok) {
        throw new DatabaseUnavailableError(`Supabase seed insert HTTP ${insertRes.status}.`);
      }
      this.memoryCache = store;
      this.version = 1;
      this.dbReady = true;
      return { version: this.version };
    }

    // Optimistic locking PATCH matching expected version
    const nextVersion = targetExpected + 1;
    const patchRes = await fetch(
      `${baseUrl}/rest/v1/tim_hub_snapshots?id=eq.primary&version=eq.${targetExpected}`,
      {
        method: 'PATCH',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          schema_version: store.meta.schemaVersion,
          payload: store,
          version: nextVersion,
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!patchRes.ok) {
      this.dbReady = false;
      throw new DatabaseUnavailableError(`Supabase persist HTTP ${patchRes.status}.`);
    }
    const updated = (await patchRes.json()) as Array<{ version?: number }>;
    if (!Array.isArray(updated) || updated.length === 0) {
      throw new OptimisticLockError(targetExpected, this.version);
    }
    this.memoryCache = store;
    this.version = nextVersion;
    this.dbReady = true;
    return { version: this.version };
  }

  getRuntimeInfo(): StorageRuntimeInfo {
    return getStorageRuntimeInfo(this.version, this.dbReady);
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

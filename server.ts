import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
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
} from './src/seedData.ts';
import type {
  AiTask,
  ApprovalRequest,
  AuditLogEntry,
  BatchConfigJob,
  EnvVarEntry,
  HubStore,
  HumanCheckpoint,
  LifecycleStatus,
  Project,
  ProjectRelationship,
  PromptDoc,
  RoleId,
  ServiceAccountProfile,
  ServiceDiscoveryResult,
  SetupAcceptanceReport,
  TestCategory,
  TestRun,
} from './src/types.ts';

dotenv.config();

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'tim-tech-hub.json');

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

function sanitizeStoreForClient(store: HubStore) {
  return {
    ...store,
    ownerIdentity: {
      ...store.ownerIdentity,
      passcodeHash: null,
      passcodeSalt: null,
    },
    runtime: {
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    },
  };
}

function loadStore(): HubStore {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<HubStore>;
      if (parsed && Array.isArray(parsed.projects) && Array.isArray(parsed.services)) {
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
        };
        merged.meta = {
          initializedAt: parsed.meta?.initializedAt || new Date().toISOString(),
          mode: 'experience_demo',
          schemaVersion: '1.2.0',
        };
        return merged;
      }
    }
  } catch (err) {
    console.error('Failed to read persisted store, re-seeding:', err);
  }
  const seeded = createSeedStore();
  saveStore(seeded);
  return seeded;
}

function saveStore(store: HubStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf-8');
}

function getActor(req: Request): { actor: string; role: RoleId } {
  const rawRole = String(req.headers['x-tim-role'] || 'owner') as RoleId;
  const allowed: RoleId[] = ['owner', 'administrator', 'developer', 'operator', 'viewer', 'ai_agent'];
  const role: RoleId = allowed.includes(rawRole) ? rawRole : 'viewer';
  const actor = String(req.headers['x-tim-actor'] || `${role}@tim.demo`).slice(0, 120);
  return { actor, role };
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  let store = loadStore();

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      mode: store.meta.mode,
      projectsCount: store.projects.filter((p) => !p.isDeleted).length,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      timestamp: new Date().toISOString(),
    });
  });

  // Get full store (sanitized — never exposes passcode hashes or salts)
  app.get('/api/store', (_req: Request, res: Response) => {
    res.json(sanitizeStoreForClient(store));
  });

  // Create project
  app.post('/api/projects', (req: Request, res: Response) => {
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

    saveStore(store);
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

  // Reset isolated demo environment
  app.post('/api/reset-demo', (req: Request, res: Response) => {
    const { actor, role } = getActor(req);
    if (role !== 'owner' && role !== 'administrator') {
      res.status(403).json({ error: 'Chỉ Chủ sở hữu hoặc Quản trị viên mới được đặt lại dữ liệu demo.' });
      return;
    }
    store = createSeedStore();
    appendAudit(store, {
      actor,
      role,
      action: 'system.demo_reset',
      resourceType: 'system',
      resourceId: 'tim-tech-hub',
      resourceName: 'TIM TECH HUB',
      detail: 'Đặt lại dữ liệu demo cô lập về trạng thái ban đầu (20 dự án, 17 dịch vụ, 60 phân hệ).',
      severity: 'warning',
      simulated: true,
    });
    saveStore(store);
    res.json(sanitizeStoreForClient(store));
  });

  // Mount Vite dev middleware or static dist
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TIM TECH HUB server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});

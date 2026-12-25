import type { ModuleId } from './types.ts';

export interface CatalogModuleItem {
  code: string;
  nameVi: string;
  nameEn: string;
  group: 'SMP01 Core (TH01–20)' | 'Project Lifecycle (TH21–36)' | 'Identity & Security (TH37–45)' | 'AI Auto Config (TH46–60)';
  route: ModuleId;
  mode: 'live' | 'simulated' | 'hybrid';
}

export const MODULES_CATALOG: CatalogModuleItem[] = [
  // SMP01 Core (TH01-TH20)
  { code: 'TH01', nameVi: 'Executive Command Overview', nameEn: 'Executive Command Overview', group: 'SMP01 Core (TH01–20)', route: 'overview', mode: 'live' },
  { code: 'TH02', nameVi: 'Project 360 Master Registry', nameEn: 'Project 360 Master Registry', group: 'SMP01 Core (TH01–20)', route: 'projects', mode: 'live' },
  { code: 'TH03', nameVi: 'Service Registry (17 nhà cung cấp)', nameEn: 'Service Registry (17 providers)', group: 'SMP01 Core (TH01–20)', route: 'services', mode: 'hybrid' },
  { code: 'TH04', nameVi: 'Service Adapter Contract', nameEn: 'Service Adapter Contract', group: 'SMP01 Core (TH01–20)', route: 'services', mode: 'hybrid' },
  { code: 'TH05', nameVi: 'Production Setup Wizard', nameEn: 'Production Setup Wizard', group: 'SMP01 Core (TH01–20)', route: 'wizard', mode: 'simulated' },
  { code: 'TH06', nameVi: 'GitHub Control Center', nameEn: 'GitHub Control Center', group: 'SMP01 Core (TH01–20)', route: 'github', mode: 'simulated' },
  { code: 'TH07', nameVi: 'Vercel Control Center', nameEn: 'Vercel Control Center', group: 'SMP01 Core (TH01–20)', route: 'vercel', mode: 'simulated' },
  { code: 'TH08', nameVi: 'Database Control Center', nameEn: 'Database Control Center', group: 'SMP01 Core (TH01–20)', route: 'database', mode: 'simulated' },
  { code: 'TH09', nameVi: 'Payment Control Center (PayOS)', nameEn: 'Payment Control Center (PayOS)', group: 'SMP01 Core (TH01–20)', route: 'payments', mode: 'simulated' },
  { code: 'TH10', nameVi: 'Environment Variable Registry', nameEn: 'Environment Variable Registry', group: 'SMP01 Core (TH01–20)', route: 'env_vars', mode: 'live' },
  { code: 'TH11', nameVi: 'Secret Vault Reference Guard', nameEn: 'Secret Vault Reference Guard', group: 'SMP01 Core (TH01–20)', route: 'env_vars', mode: 'live' },
  { code: 'TH12', nameVi: 'AI Operations Center (Gemini)', nameEn: 'AI Operations Center (Gemini)', group: 'SMP01 Core (TH01–20)', route: 'ai_ops', mode: 'live' },
  { code: 'TH13', nameVi: 'Approval & Risk Engine', nameEn: 'Approval & Risk Engine', group: 'SMP01 Core (TH01–20)', route: 'approvals', mode: 'live' },
  { code: 'TH14', nameVi: 'Cost & Quota Management', nameEn: 'Cost & Quota Management', group: 'SMP01 Core (TH01–20)', route: 'costs', mode: 'hybrid' },
  { code: 'TH15', nameVi: 'Testing Center (13 hạng mục)', nameEn: 'Testing Center (13 categories)', group: 'SMP01 Core (TH01–20)', route: 'testing', mode: 'simulated' },
  { code: 'TH16', nameVi: 'Production Readiness Checklist', nameEn: 'Production Readiness Checklist', group: 'SMP01 Core (TH01–20)', route: 'readiness', mode: 'live' },
  { code: 'TH17', nameVi: 'Prompt & Documentation Hub', nameEn: 'Prompt & Documentation Hub', group: 'SMP01 Core (TH01–20)', route: 'docs', mode: 'live' },
  { code: 'TH18', nameVi: 'Security & RBAC (6 vai trò)', nameEn: 'Security & RBAC (6 roles)', group: 'SMP01 Core (TH01–20)', route: 'security', mode: 'live' },
  { code: 'TH19', nameVi: 'Immutable Audit Logging', nameEn: 'Immutable Audit Logging', group: 'SMP01 Core (TH01–20)', route: 'audit', mode: 'live' },
  { code: 'TH20', nameVi: 'Global Command Palette (Ctrl+K)', nameEn: 'Global Command Palette', group: 'SMP01 Core (TH01–20)', route: 'overview', mode: 'live' },

  // Dynamic Project Lifecycle (TH21-TH36)
  { code: 'TH21', nameVi: 'Dynamic Project Database API', nameEn: 'Dynamic Project Database API', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH22', nameVi: 'Full Project CRUD Engine', nameEn: 'Full Project CRUD Engine', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH23', nameVi: 'Lifecycle State Machine (11 trạng thái)', nameEn: 'Lifecycle State Machine', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH24', nameVi: 'Project Template Engine (11 mẫu)', nameEn: 'Project Template Engine', group: 'Project Lifecycle (TH21–36)', route: 'templates', mode: 'live' },
  { code: 'TH25', nameVi: 'Project Provisioning Plan', nameEn: 'Project Provisioning Plan', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'hybrid' },
  { code: 'TH26', nameVi: 'Project Duplicate & Clone', nameEn: 'Project Duplicate & Clone', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH27', nameVi: 'Soft Delete & Recycle Bin', nameEn: 'Soft Delete & Recycle Bin', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH28', nameVi: 'Safe Permanent Internal Delete', nameEn: 'Safe Permanent Internal Delete', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH29', nameVi: 'Bulk Management Actions', nameEn: 'Bulk Management Actions', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH30', nameVi: 'CSV / Excel Import & Dedupe', nameEn: 'CSV Import & Dedupe', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH31', nameVi: 'CSV / Excel Export Engine', nameEn: 'CSV Export Engine', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH32', nameVi: 'Project Relationship Engine', nameEn: 'Project Relationship Engine', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH33', nameVi: 'Interactive Ecosystem Map', nameEn: 'Interactive Ecosystem Map', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH34', nameVi: 'Kanban & Timeline Views', nameEn: 'Kanban & Timeline Views', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH35', nameVi: 'Custom Project Fields', nameEn: 'Custom Project Fields', group: 'Project Lifecycle (TH21–36)', route: 'projects', mode: 'live' },
  { code: 'TH36', nameVi: 'Bilingual VI/EN & Dual Theme', nameEn: 'Bilingual VI/EN & Dual Theme', group: 'Project Lifecycle (TH21–36)', route: 'overview', mode: 'live' },

  // Identity, Auth & Security (TH37-TH45)
  { code: 'TH37', nameVi: 'Master Admin Owner Bootstrap', nameEn: 'Master Admin Owner Bootstrap', group: 'Identity & Security (TH37–45)', route: 'identity', mode: 'live' },
  { code: 'TH38', nameVi: 'Centralized Service Accounts', nameEn: 'Centralized Service Accounts', group: 'Identity & Security (TH37–45)', route: 'service_accounts', mode: 'hybrid' },
  { code: 'TH39', nameVi: 'Auth Methods (OAuth/OTP/TOTP)', nameEn: 'Auth Methods Matrix', group: 'Identity & Security (TH37–45)', route: 'identity', mode: 'hybrid' },
  { code: 'TH40', nameVi: 'Sessions & Trusted Devices', nameEn: 'Sessions & Trusted Devices', group: 'Identity & Security (TH37–45)', route: 'identity', mode: 'live' },
  { code: 'TH41', nameVi: 'Login History & Security Alerts', nameEn: 'Login History & Alerts', group: 'Identity & Security (TH37–45)', route: 'identity', mode: 'live' },
  { code: 'TH42', nameVi: 'API Token Rotation Tracker', nameEn: 'API Token Rotation Tracker', group: 'Identity & Security (TH37–45)', route: 'service_accounts', mode: 'live' },
  { code: 'TH43', nameVi: 'Access Approval & Recovery Flow', nameEn: 'Access Approval & Recovery', group: 'Identity & Security (TH37–45)', route: 'identity', mode: 'hybrid' },
  { code: 'TH44', nameVi: 'AI MFA-Safe Config Protocol', nameEn: 'AI MFA-Safe Config Protocol', group: 'Identity & Security (TH37–45)', route: 'auto_config', mode: 'live' },
  { code: 'TH45', nameVi: 'Rate Limit, Isolation & Secrets Policy', nameEn: 'Policy & Isolation Guard', group: 'Identity & Security (TH37–45)', route: 'security', mode: 'live' },

  // AI Auto Config & Service Automation (TH46-TH60)
  { code: 'TH46', nameVi: 'Service Configuration Discovery', nameEn: 'Service Configuration Discovery', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'live' },
  { code: 'TH47', nameVi: 'Repo & .env.example Safe Scanner', nameEn: 'Repo & Env Safe Scanner', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'live' },
  { code: 'TH48', nameVi: 'Callback / Webhook / Domain Detector', nameEn: 'Endpoint & Domain Detector', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'live' },
  { code: 'TH49', nameVi: 'Smart Form Autofill Engine', nameEn: 'Smart Form Autofill Engine', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'live' },
  { code: 'TH50', nameVi: 'Config Validation Before Save', nameEn: 'Pre-Save Validation Guard', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'live' },
  { code: 'TH51', nameVi: 'API-First Adapter Capability Matrix', nameEn: 'API-First Capability Matrix', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'live' },
  { code: 'TH52', nameVi: 'Browser Automation Governance', nameEn: 'Browser Automation Governance', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'hybrid' },
  { code: 'TH53', nameVi: 'Human Authentication Checkpoints', nameEn: 'Human Auth Checkpoints', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'live' },
  { code: 'TH54', nameVi: 'Secure Cross-Service Sync', nameEn: 'Secure Cross-Service Sync', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'simulated' },
  { code: 'TH55', nameVi: 'Config Diff Approval Preview', nameEn: 'Config Diff Approval Preview', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'live' },
  { code: 'TH56', nameVi: 'Batch Configuration Planner', nameEn: 'Batch Configuration Planner', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'live' },
  { code: 'TH57', nameVi: 'Dry-run, Dependency & Unique Secret', nameEn: 'Dry-run & Dependency Check', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'live' },
  { code: 'TH58', nameVi: 'Execution Queue, Retry & Rollback', nameEn: 'Queue, Retry & Rollback', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'simulated' },
  { code: 'TH59', nameVi: '9-State Automated Testing Matrix', nameEn: '9-State Testing Matrix', group: 'AI Auto Config (TH46–60)', route: 'auto_config', mode: 'simulated' },
  { code: 'TH60', nameVi: '60-Module Architecture Directory', nameEn: '60-Module Directory', group: 'AI Auto Config (TH46–60)', route: 'modules_catalog', mode: 'live' },
];

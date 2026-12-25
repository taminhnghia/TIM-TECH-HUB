export type Lang = 'vi' | 'en';

export type ThemeMode = 'light' | 'dark';

export type RoleId = 'owner' | 'administrator' | 'developer' | 'operator' | 'viewer' | 'ai_agent';

export type LifecycleStatus =
  | 'IDEA'
  | 'PLANNING'
  | 'DEVELOPMENT'
  | 'EXPERIENCE'
  | 'INTEGRATION'
  | 'TESTING'
  | 'PRODUCTION'
  | 'GROWTH'
  | 'MAINTENANCE'
  | 'PAUSED'
  | 'ARCHIVED';

export type ReadinessStage =
  | 'unconfigured'
  | 'configured'
  | 'connected'
  | 'tested'
  | 'accepted';

export type PriorityLevel = 'critical' | 'high' | 'medium' | 'low';

export type ServiceConnectionStatus =
  | 'not_connected'
  | 'manual_only'
  | 'configured'
  | 'connected'
  | 'error';

export type EnvironmentTier = 'development' | 'experience' | 'staging' | 'production';

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'executed' | 'rolled_back';

export type RelationshipType =
  | 'parent_child'
  | 'shared_service'
  | 'dependency'
  | 'integration';

export interface LifecycleHistoryEntry {
  from: LifecycleStatus | null;
  to: LifecycleStatus;
  at: string;
  by: string;
  note: string;
}

export interface CustomField {
  key: string;
  label: string;
  value: string;
}

export interface ReadinessItem {
  id: string;
  category:
    | 'source_code'
    | 'build'
    | 'database'
    | 'auth'
    | 'payment'
    | 'email'
    | 'domain'
    | 'security'
    | 'backup'
    | 'monitoring'
    | 'business';
  label: string;
  labelEn: string;
  stage: ReadinessStage;
  note: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  description: string;
  descriptionEn: string;
  category: string;
  industry: string;
  businessModel: string;
  owner: string;
  team: string[];
  repository: string; // empty if not connected
  domain: string; // empty if not linked
  deploymentUrl: string; // empty if not deployed
  techStack: string[];
  environments: EnvironmentTier[];
  services: string[]; // service IDs
  dependencies: string[]; // project IDs
  version: string;
  status: LifecycleStatus;
  previousStatus?: LifecycleStatus;
  priority: PriorityLevel;
  progress: number; // 0-100
  budgetUsd: number;
  operatingCostUsd: number;
  tags: string[];
  favorite: boolean;
  templateId: string;
  docsCount: number;
  promptsCount: number;
  customFields: CustomField[];
  lifecycleHistory: LifecycleHistoryEntry[];
  readiness: ReadinessItem[];
  isDeleted: boolean;
  deletedAt: string | null;
  approvalRequiredForProd: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectRelationship {
  id: string;
  sourceId: string;
  targetId: string;
  type: RelationshipType;
  label: string;
  sharedServiceId?: string;
  createdAt: string;
}

export type AdapterMethod = 'OAuth' | 'API' | 'MCP' | 'CLI' | 'Webhook';

export interface ServiceItem {
  id: string;
  name: string;
  category: string;
  description: string;
  descriptionEn: string;
  connectionMethods: AdapterMethod[];
  status: ServiceConnectionStatus;
  pricingTier: 'free' | 'paid' | 'hybrid';
  monthlyLimitLabel: string;
  currentUsageLabel: string;
  usagePercent: number;
  monthlyCostUsd: number;
  docsUrl: string;
  manualGuide: string;
  manualGuideEn: string;
  apiCapable: boolean;
  lastTestedAt: string | null;
  lastTestResult: string | null;
  adapterCapabilities: string[];
}

export interface ProjectTemplate {
  id: string;
  name: string;
  nameEn: string;
  category: string;
  description: string;
  descriptionEn: string;
  recommendedServices: string[];
  recommendedStack: string[];
  envVariables: string[];
  checklist: string[];
  deploymentFlow: string;
}

export interface EnvVarEntry {
  id: string;
  projectId: string;
  key: string;
  environment: EnvironmentTier;
  scope: 'public' | 'server' | 'secret_ref';
  status: 'configured' | 'missing' | 'pending_rotation' | 'vault_referenced';
  vaultProvider: string;
  secretRef: string; // NEVER plaintext secret
  updatedAt: string;
  updatedBy: string;
}

export interface ApprovalRequest {
  id: string;
  title: string;
  projectId: string;
  serviceId?: string;
  actionType:
    | 'cost_change'
    | 'production_deploy'
    | 'destructive_data'
    | 'access_change'
    | 'payment_activation'
    | 'schema_migration';
  riskLevel: RiskLevel;
  status: ApprovalStatus;
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  changePlan: string[];
  rollbackPlan: string;
  simulated: boolean;
}

export interface AiTask {
  id: string;
  projectId: string | null;
  type:
    | 'repository_audit'
    | 'code_analysis'
    | 'prompt_generation'
    | 'configuration_planning'
    | 'testing_plan'
    | 'security_review'
    | 'deployment_verification'
    | 'production_readiness';
  title: string;
  prompt: string;
  tools: string[];
  permissionScope: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  result?: string;
  modelUsed?: string;
  createdBy: string;
  createdAt: string;
  completedAt?: string;
}

export type TestCategory =
  | 'api_health'
  | 'authentication'
  | 'database_connection'
  | 'storage'
  | 'payment_sandbox'
  | 'webhook'
  | 'email'
  | 'domain'
  | 'ssl'
  | 'frontend_routes'
  | 'security'
  | 'performance'
  | 'business_e2e';

export interface TestRun {
  id: string;
  projectId: string;
  category: TestCategory;
  name: string;
  status: 'passed' | 'warning' | 'failed' | 'not_run';
  durationMs: number;
  executedAt: string;
  simulated: boolean;
  summary: string;
  errorDetail?: string;
}

export interface PromptDoc {
  id: string;
  projectId: string | null;
  kind: 'super_mega_prompt' | 'ultra_prompt' | 'tech_doc' | 'setup_guide' | 'changelog';
  title: string;
  version: string;
  tags: string[];
  content: string;
  updatedAt: string;
  updatedBy: string;
}

export interface SetupAcceptanceReport {
  id: string;
  projectId: string;
  serviceIds: string[];
  simulated: boolean;
  checklistCompleted: number;
  checklistTotal: number;
  missingEnvCount: number;
  summary: string;
  createdAt: string;
  createdBy: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: RoleId;
  action: string;
  resourceType:
    | 'project'
    | 'service'
    | 'approval'
    | 'env_var'
    | 'ai_task'
    | 'test'
    | 'prompt'
    | 'wizard'
    | 'security'
    | 'system';
  resourceId: string;
  resourceName: string;
  detail: string;
  severity: 'info' | 'warning' | 'critical';
  simulated?: boolean;
}

export interface RoleDefinition {
  id: RoleId;
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  permissions: string[];
  canApproveProd: boolean;
  canDeletePermanently: boolean;
  canManageSecretsMeta: boolean;
  canRunAiOps: boolean;
  canMutateProjects: boolean;
}

export type AutomationLifecycleState =
  | 'not_connected'
  | 'awaiting_authentication'
  | 'awaiting_approval'
  | 'configuring'
  | 'configured'
  | 'testing'
  | 'verified'
  | 'failed'
  | 'manual_action_required';

export interface OwnerIdentityState {
  initialized: boolean;
  ownerName: string;
  adminEmail: string;
  roleTitle: 'Super Administrator';
  passcodeHash: string | null; // scrypt hash only — never plaintext
  passcodeSalt: string | null;
  emailVerified: boolean;
  smsOtpStatus: 'not_configured' | 'provider_required' | 'enabled';
  totpMfaStatus: 'not_enrolled' | 'awaiting_enrollment' | 'enabled';
  googleOAuthLinked: boolean;
  recoveryReady: boolean;
  initializedAt: string | null;
  lastEmailChangedAt: string | null;
}

export interface ServiceAccountProfile {
  id: string;
  serviceId: string;
  accountLabel: string;
  organization: string;
  accountEmail: string;
  environmentScope: EnvironmentTier;
  authMethod: AdapterMethod;
  status: AutomationLifecycleState;
  tokenExpiresAt: string | null;
  lastRotatedAt: string | null;
  lastCheckedAt: string | null;
  projectIds: string[];
  secretVaultRef: string;
  notes: string;
}

export interface AuthSessionEntry {
  id: string;
  deviceLabel: string;
  browser: string;
  locationApprox: string;
  ipMasked: string;
  startedAt: string;
  lastActiveAt: string;
  current: boolean;
  trusted: boolean;
  revoked: boolean;
}

export interface LoginHistoryEntry {
  id: string;
  at: string;
  email: string;
  method: 'owner_claim' | 'passcode' | 'google_oauth' | 'email_otp' | 'totp_mfa';
  deviceLabel: string;
  status: 'success' | 'blocked' | 'checkpoint_required';
  note: string;
}

export interface SecurityAlertEntry {
  id: string;
  at: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
  acknowledged: boolean;
}

export interface HumanCheckpoint {
  id: string;
  projectId: string | null;
  serviceId: string;
  title: string;
  reason: 'login_required' | 'otp_phone' | 'google_authenticator' | 'owner_approval' | 'captcha_manual';
  status: 'awaiting_authentication' | 'awaiting_approval' | 'confirmed' | 'cancelled';
  officialProviderUrl: string;
  requestedAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  note: string;
}

export interface CrossServiceSyncPipeline {
  id: string;
  name: string;
  sourceServiceId: string;
  targetServiceId: string;
  projectId: string;
  envKeysToSync: string[]; // names only — zero values
  currentConfigSummary: string;
  proposedConfigSummary: string;
  status: AutomationLifecycleState;
  lastSyncedAt: string | null;
  requiresApproval: boolean;
  simulated: boolean;
}

export interface BatchConfigJob {
  id: string;
  title: string;
  projectIds: string[];
  serviceIds: string[];
  idempotencyKey: string;
  status: AutomationLifecycleState;
  dryRunOnly: boolean;
  uniqueSecretPerProject: boolean;
  dependencyIssues: string[];
  stepsCompleted: number;
  stepsTotal: number;
  retryCount: number;
  createdAt: string;
  createdBy: string;
  summary: string;
  simulated: boolean;
}

export interface ServiceDiscoveryResult {
  id: string;
  projectId: string | null;
  sourceLabel: string;
  detectedServices: string[];
  requiredEnvKeys: string[];
  callbackHints: string[];
  webhookHints: string[];
  dbRequirements: string[];
  authRequirements: string[];
  securityNotes: string[];
  secretsRedacted: number;
  scannedAt: string;
}

export interface HubStore {
  projects: Project[];
  relationships: ProjectRelationship[];
  services: ServiceItem[];
  templates: ProjectTemplate[];
  envVars: EnvVarEntry[];
  approvals: ApprovalRequest[];
  aiTasks: AiTask[];
  testRuns: TestRun[];
  prompts: PromptDoc[];
  acceptanceReports: SetupAcceptanceReport[];
  auditLogs: AuditLogEntry[];
  roles: RoleDefinition[];
  ownerIdentity: OwnerIdentityState;
  serviceAccounts: ServiceAccountProfile[];
  sessions: AuthSessionEntry[];
  loginHistory: LoginHistoryEntry[];
  securityAlerts: SecurityAlertEntry[];
  checkpoints: HumanCheckpoint[];
  syncPipelines: CrossServiceSyncPipeline[];
  batchJobs: BatchConfigJob[];
  discoveries: ServiceDiscoveryResult[];
  meta: {
    initializedAt: string;
    mode: 'experience_demo';
    schemaVersion: string;
  };
}

export type ModuleId =
  | 'overview'
  | 'projects'
  | 'templates'
  | 'services'
  | 'wizard'
  | 'github'
  | 'vercel'
  | 'database'
  | 'payments'
  | 'env_vars'
  | 'ai_ops'
  | 'approvals'
  | 'costs'
  | 'testing'
  | 'readiness'
  | 'docs'
  | 'security'
  | 'audit'
  | 'identity'
  | 'service_accounts'
  | 'auto_config'
  | 'modules_catalog';

export type ProjectViewMode = 'grid' | 'list' | 'kanban' | 'timeline' | 'ecosystem' | 'recycle';

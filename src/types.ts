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
  | 'ARCHIVED'
  | 'NEEDS_REVIEW';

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
  classification?: ProjectClassification;
  groupId?: string;
  createdAt: string;
  updatedAt: string;
}

export type ProjectClassification =
  | 'active_software'
  | 'business_project'
  | 'brand'
  | 'knowledge_system'
  | 'client_project'
  | 'research_project'
  | 'legacy_project'
  | 'archived_project'
  | 'repository_version'
  | 'shared_component'
  | 'needs_review';

export interface ProjectGroup {
  id: string;
  code: string;
  name: string;
  nameEn: string;
  description: string;
  createdAt: string;
}

export interface RepositoryRecord {
  id: string;
  githubRepoId: number | null;
  owner: string;
  name: string;
  fullName: string;
  url: string;
  defaultBranch: string;
  visibility: 'public' | 'private' | 'unknown';
  language: string;
  description: string;
  latestCommitSha: string;
  pushedAt: string | null;
  updatedAt: string;
  readmeSnippet: string;
  workflowsCount: number;
  buildStatus: 'success' | 'failure' | 'pending' | 'unknown';
  source: 'github_api' | 'manual_inventory';
  syncedAt: string;
}

export interface ProjectRepositoryLink {
  id: string;
  projectId: string;
  repositoryId: string;
  role: 'primary' | 'version' | 'companion' | 'shared_component' | 'needs_verification';
  confidence: number; // 0-100
  status: 'suggested' | 'verified' | 'rejected';
  reason: string;
  updatedBy: string;
  updatedAt: string;
}

export interface DeploymentRecord {
  id: string;
  projectId: string | null;
  vercelProjectId: string;
  vercelProjectName: string;
  repositoryFullName: string;
  deploymentUrl: string;
  environment: 'preview' | 'staging' | 'production';
  status: 'ready' | 'building' | 'error' | 'not_connected';
  envVarNames: string[]; // NAMES ONLY — never values
  deployedAt: string | null;
  source: 'vercel_api' | 'manual';
}

export interface DomainRecord {
  id: string;
  projectId: string | null;
  domain: string;
  environment: 'preview' | 'staging' | 'production';
  sslStatus: 'active' | 'pending' | 'unverified';
  verified: boolean;
  provider: string;
  updatedAt: string;
}

export interface ProjectServiceLink {
  id: string;
  projectId: string;
  serviceId: string;
  isolation: 'shared' | 'dedicated';
  status: 'unconfigured' | 'awaiting_auth' | 'awaiting_approval' | 'configured' | 'verified';
  envKeysRequired: string[];
  updatedAt: string;
}

export interface PortfolioAuditReport {
  id: string;
  projectId: string;
  auditedAt: string;
  auditedBy: string;
  modelUsed: string;
  evidenceSummary: string;
  currentVersion: string;
  implementedFeatures: string;
  missingFeatures: string;
  technicalIssues: string;
  uiUxStatus: string;
  databaseStatus: string;
  authStatus: string;
  paymentStatus: string;
  emailStatus: string;
  domainStatus: string;
  securityStatus: string;
  performanceStatus: string;
  productionReadiness: string;
  rawNotes: string;
}

export interface BatchDevelopmentPlan {
  id: string;
  title: string;
  projectIds: string[];
  maxConcurrency: number;
  budgetCapUsd: number;
  status: 'awaiting_approval' | 'approved_queued' | 'paused' | 'cancelled';
  items: Array<{
    projectId: string;
    projectCode: string;
    projectName: string;
    status: 'pending_approval' | 'queued' | 'paused';
    budgetUsd: number;
    note: string;
  }>;
  createdBy: string;
  createdAt: string;
}

export interface DiscoverySyncSummary {
  github: {
    owner: string;
    lastSyncedAt: string | null;
    scope: 'not_synced' | 'public_only' | 'authenticated';
    repoCount: number;
    added: number;
    updated: number;
    unchanged: number;
    lastMessage: string;
  };
  vercel: {
    lastSyncedAt: string | null;
    status: 'not_connected' | 'synced' | 'error';
    projectCount: number;
    lastMessage: string;
  };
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
  resourceType: AuditResourceType;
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

export type AuditResourceType =
  | 'project'
  | 'service'
  | 'approval'
  | 'env_var'
  | 'ai_task'
  | 'test'
  | 'prompt'
  | 'wizard'
  | 'security'
  | 'system'
  | 'factory'
  | 'knowledge'
  | 'workflow'
  | 'release';

export interface FactoryBlueprint {
  id: string;
  requestText: string;
  title: string;
  code: string;
  summary: string;
  market: string;
  customers: string;
  competitors: string;
  businessModel: string;
  positioning: string;
  features: string[];
  businessArch: string;
  techArch: string;
  uiUxPlan: string;
  roadmap: string[];
  estimatedCostUsd: number;
  risks: string[];
  acceptanceCriteria: string[];
  recommendedServices: string[];
  recommendedStack: string[];
  status: 'draft' | 'awaiting_gate01' | 'approved' | 'promoted' | 'rejected';
  linkedProjectId: string | null;
  modelUsed: string;
  createdBy: string;
  createdAt: string;
  // SMP05 14-point dossier extensions
  modulesCatalog?: string[];
  masterDataSpec?: string[];
  databaseSchemaPlan?: string[];
  securityAnalysis?: string[];
  simulationFlag?: boolean;
}

export interface FactoryAgent {
  id: string;
  name: string;
  nameEn: string;
  specialty:
    | 'director'
    | 'research'
    | 'business'
    | 'architecture'
    | 'ui_ux'
    | 'prompt'
    | 'coding'
    | 'code_review'
    | 'testing'
    | 'security'
    | 'devops'
    | 'database'
    | 'service_config'
    | 'cost_control'
    | 'monitoring'
    | 'documentation'
    | 'release'
    | 'compliance';
  mission: string;
  permissionScope: string;
  inputs: string;
  outputs: string;
  status: 'idle' | 'ready' | 'running' | 'paused' | 'budget_stopped';
  enabled: boolean;
  budgetUsd: number;
  spentUsd: number;
  tokenUsage: number;
  lastTask: string;
  lastRunAt: string | null;
}

export type KnowledgeEntryKind =
  | 'requirements'
  | 'decision'
  | 'doc'
  | 'architecture'
  | 'prompt'
  | 'commit'
  | 'test_result'
  | 'error'
  | 'config'
  | 'acceptance';

export interface KnowledgeEntry {
  id: string;
  projectId: string | null;
  kind: KnowledgeEntryKind;
  title: string;
  content: string;
  source: 'manual_import' | 'system_record' | 'ai_generated';
  tags: string[];
  createdBy: string;
  createdAt: string;
}

export interface GeneratedPromptVersion {
  id: string;
  projectId: string | null;
  versionTag: string; // SMP01, SMP02, ...
  kind: 'super_mega_prompt' | 'ultra_prompt' | 'iteration_upgrade';
  title: string;
  goal: string;
  scope: string[];
  technicalRequirements: string[];
  acceptanceCriteria: string[];
  preservationConstraints: string[];
  content: string;
  approved: boolean;
  approvedBy?: string;
  approvedAt?: string;
  modelUsed: string;
  createdBy: string;
  createdAt: string;
}

export interface DevGatewayProvider {
  id: string;
  name: string;
  kind: 'llm_api' | 'studio_workspace' | 'coding_agent';
  status: 'server_configured' | 'not_connected' | 'manual_handoff';
  apiCapable: boolean;
  endpointNote: string;
  handoffGuide: string;
  lastCheckedAt: string | null;
  lastCheckMessage: string | null;
}

export type CostTelemetryStatus = 'NOT_AVAILABLE' | 'ESTIMATED' | 'ACTUAL';

export interface IterationRound {
  round: number;
  stageSummary: string;
  requirementsDiff: string;
  missingFeatures: string[];
  errorsFound: string[];
  securityNotes: string[];
  perfNotes: string[];
  upgradePrompt: string;
  costUsd: number | null;
  tokens: number | null;
  costStatus?: CostTelemetryStatus;
  at: string;
}

export interface IterationRun {
  id: string;
  projectId: string;
  title: string;
  status: 'ready' | 'running' | 'paused' | 'stopped_budget' | 'stopped_max_rounds' | 'stopped_acceptance' | 'awaiting_approval';
  currentRound: number;
  maxRounds: number;
  budgetCapUsd: number;
  spentUsd: number;
  stopReason: string;
  rounds: IterationRound[];
  simulated: boolean;
  updatedAt: string;
}

export type DurableWorkflowStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'checkpoint'
  | 'awaiting_verification'
  | 'verified'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type V3JobState =
  | 'WAITING'
  | 'RUNNING'
  | 'NEEDS_APPROVAL'
  | 'MANUAL_HANDOFF'
  | 'BLOCKED'
  | 'FAILED'
  | 'VERIFIED'
  | 'COMPLETED'
  | 'PAUSED'
  | 'CANCELLED';

export interface DurableWorkflow {
  id: string;
  projectId: string | null;
  title: string;
  pipeline: string[];
  currentStep: number;
  status: DurableWorkflowStatus;
  v3State?: V3JobState;
  revision?: number;
  revisionHash?: string;
  worker?: string;
  inputHash?: string;
  outputHash?: string;
  evidenceUrl?: string | null;
  checkpointNote: string;
  idempotencyKey: string;
  retryCount: number;
  maxRetries: number;
  timeoutSec: number;
  logs: Array<{ at: string; message: string }>;
  simulated: boolean;
  createdBy: string;
  updatedAt: string;
}

export type GateCode = 'GATE_01' | 'GATE_02' | 'GATE_03' | 'GATE_04';

export type GateDecisionStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'changes_requested'
  | 'paused'
  | 'cancelled';

export interface ApprovalGateItem {
  id: string;
  gateCode: GateCode;
  projectId: string | null;
  blueprintId?: string | null;
  workflowId?: string | null;
  revision?: number;
  revisionHash?: string;
  immutableApproved?: boolean;
  title: string;
  scopeSummary: string;
  ownerOnly: boolean;
  status: GateDecisionStatus;
  checklist: string[];
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  decisionHistory?: ApprovalGateDecisionRecord[];
}

export interface ApprovalGateDecisionRecord {
  decision: GateDecisionStatus;
  decidedBy: string;
  role: RoleId;
  decidedAt: string;
  revisionHash?: string;
  note: string;
  evidenceUrl?: string | null;
}

export type DriveSourceKind = 'drive' | 'sheets' | 'onedrive' | 'local' | 'library';

export interface DriveRegistryEntry {
  id: string;
  code: string;
  name: string;
  projectId: string | null;
  sourceKind: DriveSourceKind;
  externalId: string;
  url: string;
  logicalFolders: string[];
  syncState: 'mapped_manual' | 'configuration_required' | 'verified';
  checksum?: string | null;
  lastSyncedAt?: string | null;
  notes: string;
  createdBy: string;
  updatedAt: string;
}

export type SociviPlatform = 'facebook' | 'youtube' | 'tiktok' | 'instagram';
export type SociviPackageStatus = 'HOLD' | 'DRY_RUN_READY' | 'EXPORTED' | 'PUBLISHED_VERIFIED';

export interface SociviMediaAsset {
  order: number;
  assetId: string;
  role: 'hero_1080x1350' | 'square_1080x1080' | 'video_mp4' | 'thumbnail';
  checksum: string;
  rightsNote: string;
}

export interface SociviPackage {
  id: string;
  projectCode: string;
  channelId: string;
  platform: SociviPlatform;
  contentCode: string;
  revision: number;
  captionVi: string;
  captionEn?: string;
  approvalStatus: 'pending' | 'approved' | 'hold';
  qcPassed: boolean;
  cipCompliant: boolean;
  media: SociviMediaAsset[];
  plannedSlotIct: string;
  status: SociviPackageStatus;
  idempotencyKey: string;
  postId: string | null;
  permalink: string | null;
  sourceNote: string;
  createdBy: string;
  updatedAt: string;
}

export interface CostBudgetRule {
  id: string;
  scopeType: 'project' | 'agent' | 'model' | 'workflow' | 'provider';
  scopeLabel: string;
  monthlyCapUsd: number;
  spentUsd: number;
  tokenCount: number;
  workerMinutes: number;
  autoStopEnabled: boolean;
  updatedAt: string;
}

export interface ReleaseRecord {
  id: string;
  projectId: string;
  version: string;
  environment: 'preview' | 'staging' | 'production';
  branch: string;
  readinessScore: number;
  rollbackPlan: string;
  monitoringChecks: string[];
  status: 'draft' | 'preview_ready' | 'awaiting_gate04' | 'approved_for_release' | 'rolled_back';
  simulated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ImprovementProposal {
  id: string;
  projectId: string;
  title: string;
  category: 'bugfix' | 'security' | 'performance' | 'ux' | 'feature';
  riskLevel: RiskLevel;
  targetEnv: 'development' | 'production';
  summary: string;
  status: 'proposed' | 'approved_dev' | 'awaiting_prod_gate' | 'dismissed';
  createdAt: string;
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
  // TH61-TH100 AI Software Factory collections
  factoryBlueprints: FactoryBlueprint[];
  factoryAgents: FactoryAgent[];
  knowledgeBase: KnowledgeEntry[];
  promptVersions: GeneratedPromptVersion[];
  devGateways: DevGatewayProvider[];
  iterationRuns: IterationRun[];
  durableWorkflows: DurableWorkflow[];
  approvalGates: ApprovalGateItem[];
  costBudgets: CostBudgetRule[];
  releases: ReleaseRecord[];
  improvements: ImprovementProposal[];
  // Master Project Portfolio (TIM001-TIM044 & Discovery)
  projectGroups: ProjectGroup[];
  repositories: RepositoryRecord[];
  projectRepositoryLinks: ProjectRepositoryLink[];
  deployments: DeploymentRecord[];
  domains: DomainRecord[];
  projectServices: ProjectServiceLink[];
  portfolioAudits: PortfolioAuditReport[];
  batchPlans: BatchDevelopmentPlan[];
  discoverySync: DiscoverySyncSummary;
  // SMP05 Persistent Operations (no longer in-memory only)
  driveRegistry: DriveRegistryEntry[];
  sociviPackages: SociviPackage[];
  automatedFixRuns: AutomatedFixRun[];
  factoryExecutionLogs: FactoryExecutionLog[];
  meta: {
    initializedAt: string;
    mode: 'experience_demo';
    schemaVersion: string;
  };
}

export type FixErrorCategory =
  | 'TS_ERROR'
  | 'MISSING_DEPENDENCY'
  | 'PEER_DEP_CONFLICT'
  | 'ESLINT_ERROR'
  | 'ENV_MISSING'
  | 'BUILD_TIMEOUT'
  | 'SECURITY_ALERT'
  | 'UNKNOWN';

export type HonestExecutionStatus =
  | 'SIMULATED'
  | 'CONFIGURED'
  | 'CONNECTED'
  | 'EXECUTED'
  | 'VERIFIED'
  | 'FAILED'
  | 'MANUAL_HANDOFF';

export interface AutomatedFixRun {
  id: string;
  projectId: string | null;
  branch: string;
  sourceLabel: string;
  logExcerpt: string;
  category: FixErrorCategory;
  severity: RiskLevel;
  matchedSignals: string[];
  remediationPlan: string[];
  suggestedCommand: string | null;
  status: HonestExecutionStatus;
  evidenceUrl: string | null;
  costUsd: number | null;
  tokens: number | null;
  costStatus: CostTelemetryStatus;
  createdBy: string;
  createdAt: string;
}

export interface FactoryExecutionLog {
  id: string;
  workflowId: string | null;
  projectId: string | null;
  actor: string;
  role: string;
  worker: string;
  model: string | null;
  action: string;
  status: HonestExecutionStatus;
  detail: string;
  evidenceUrl: string | null;
  at: string;
}

export type ModuleId =
  | 'overview'
  | 'portfolio'
  | 'drive_registry'
  | 'factory'
  | 'knowledge_base'
  | 'workflows'
  | 'release_center'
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
  | 'socivi'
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

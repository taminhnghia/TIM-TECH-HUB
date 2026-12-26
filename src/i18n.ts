import type { Lang, LifecycleStatus, ReadinessStage, RoleId, ModuleId } from './types.ts';

export const LIFECYCLE_ORDER: LifecycleStatus[] = [
  'IDEA',
  'PLANNING',
  'DEVELOPMENT',
  'EXPERIENCE',
  'INTEGRATION',
  'TESTING',
  'PRODUCTION',
  'GROWTH',
  'MAINTENANCE',
  'PAUSED',
  'ARCHIVED',
  'NEEDS_REVIEW',
];

export const LIFECYCLE_LABELS: Record<LifecycleStatus, { vi: string; en: string; tone: string }> = {
  IDEA: { vi: 'Ý tưởng', en: 'Idea', tone: 'text-slate-600 dark:text-slate-400' },
  PLANNING: { vi: 'Lập kế hoạch', en: 'Planning', tone: 'text-indigo-600 dark:text-indigo-400' },
  DEVELOPMENT: { vi: 'Phát triển', en: 'Development', tone: 'text-blue-600 dark:text-blue-400' },
  EXPERIENCE: { vi: 'Trải nghiệm', en: 'Experience', tone: 'text-sky-600 dark:text-sky-400' },
  INTEGRATION: { vi: 'Tích hợp', en: 'Integration', tone: 'text-cyan-700 dark:text-cyan-400' },
  TESTING: { vi: 'Kiểm thử', en: 'Testing', tone: 'text-amber-700 dark:text-amber-400' },
  PRODUCTION: { vi: 'Vận hành', en: 'Production', tone: 'text-emerald-700 dark:text-emerald-400' },
  GROWTH: { vi: 'Tăng trưởng', en: 'Growth', tone: 'text-teal-700 dark:text-teal-400' },
  MAINTENANCE: { vi: 'Bảo trì', en: 'Maintenance', tone: 'text-slate-600 dark:text-slate-300' },
  PAUSED: { vi: 'Tạm dừng', en: 'Paused', tone: 'text-orange-700 dark:text-orange-400' },
  ARCHIVED: { vi: 'Lưu trữ', en: 'Archived', tone: 'text-slate-500 dark:text-slate-500' },
  NEEDS_REVIEW: { vi: 'Cần rà soát', en: 'Needs Review', tone: 'text-amber-700 dark:text-amber-400' },
};

export const CLASSIFICATION_LABELS = {
  active_software: { vi: 'Phần mềm đang hoạt động', en: 'Active Software Project' },
  business_project: { vi: 'Dự án kinh doanh', en: 'Business Project' },
  brand: { vi: 'Thương hiệu', en: 'Brand' },
  knowledge_system: { vi: 'Hệ thống tri thức', en: 'Knowledge System' },
  client_project: { vi: 'Dự án khách hàng', en: 'Client Project' },
  research_project: { vi: 'Nghiên cứu', en: 'Research Project' },
  legacy_project: { vi: 'Hệ thống cũ', en: 'Legacy Project' },
  archived_project: { vi: 'Lưu trữ', en: 'Archived Project' },
  repository_version: { vi: 'Phiên bản Repo', en: 'Repository Version' },
  shared_component: { vi: 'Thành phần dùng chung', en: 'Shared Component' },
  needs_review: { vi: 'Cần rà soát', en: 'Needs Review' },
} as const;

export const READINESS_LABELS: Record<ReadinessStage, { vi: string; en: string; score: number; tone: string }> = {
  unconfigured: { vi: 'Chưa cấu hình', en: 'Unconfigured', score: 0, tone: 'text-slate-500 dark:text-slate-400' },
  configured: { vi: 'Đã cấu hình', en: 'Configured', score: 25, tone: 'text-blue-600 dark:text-blue-400' },
  connected: { vi: 'Đã kết nối', en: 'Connected', score: 55, tone: 'text-sky-600 dark:text-sky-400' },
  tested: { vi: 'Đã kiểm thử', en: 'Tested', score: 80, tone: 'text-amber-600 dark:text-amber-400' },
  accepted: { vi: 'Đã nghiệm thu', en: 'Accepted', score: 100, tone: 'text-emerald-600 dark:text-emerald-400' },
};

export const PRIORITY_LABELS = {
  critical: { vi: 'Nghiêm trọng', en: 'Critical', tone: 'text-rose-700 dark:text-rose-400' },
  high: { vi: 'Cao', en: 'High', tone: 'text-amber-700 dark:text-amber-400' },
  medium: { vi: 'Trung bình', en: 'Medium', tone: 'text-blue-700 dark:text-blue-400' },
  low: { vi: 'Thấp', en: 'Low', tone: 'text-slate-600 dark:text-slate-400' },
};

export const ROLE_LABELS: Record<RoleId, { vi: string; en: string }> = {
  owner: { vi: 'Chủ sở hữu', en: 'Owner' },
  administrator: { vi: 'Quản trị viên', en: 'Administrator' },
  developer: { vi: 'Lập trình viên', en: 'Developer' },
  operator: { vi: 'Vận hành', en: 'Operator' },
  viewer: { vi: 'Chỉ xem', en: 'Viewer' },
  ai_agent: { vi: 'Tác nhân AI', en: 'AI Agent' },
};

export const MODULE_META: Record<
  ModuleId,
  { vi: string; en: string; groupVi: string; groupEn: string }
> = {
  overview: { vi: 'Tổng quan', en: 'Overview', groupVi: 'Tổng quan', groupEn: 'Overview' },
  factory: { vi: 'Xưởng phần mềm AI', en: 'AI Software Factory', groupVi: 'Trung tâm AI', groupEn: 'AI Center' },
  ai_ops: { vi: 'Vận hành AI', en: 'AI Operations', groupVi: 'Trung tâm AI', groupEn: 'AI Center' },
  knowledge_base: { vi: 'Kho tri thức AI', en: 'AI Knowledge Base', groupVi: 'Trung tâm AI', groupEn: 'AI Center' },
  workflows: { vi: 'Quy trình tự động', en: 'Automated Workflows', groupVi: 'Trung tâm AI', groupEn: 'AI Center' },
  docs: { vi: 'Kho tài liệu', en: 'Documentation', groupVi: 'Trung tâm AI', groupEn: 'AI Center' },
  portfolio: { vi: 'Danh mục tổng', en: 'Master Portfolio', groupVi: 'Dự án', groupEn: 'Projects' },
  projects: { vi: 'Quản trị dự án', en: 'Projects', groupVi: 'Dự án', groupEn: 'Projects' },
  drive_registry: { vi: 'Kho tài nguyên Drive', en: 'Drive Registry', groupVi: 'Dự án', groupEn: 'Projects' },
  templates: { vi: 'Mẫu dự án', en: 'Templates', groupVi: 'Dự án', groupEn: 'Projects' },
  github: { vi: 'GitHub', en: 'GitHub', groupVi: 'Phát triển', groupEn: 'Development' },
  vercel: { vi: 'Vercel', en: 'Vercel', groupVi: 'Phát triển', groupEn: 'Development' },
  testing: { vi: 'Kiểm thử', en: 'Testing', groupVi: 'Phát triển', groupEn: 'Development' },
  readiness: { vi: 'Mức độ sẵn sàng', en: 'Readiness', groupVi: 'Phát triển', groupEn: 'Development' },
  services: { vi: 'Danh mục dịch vụ', en: 'Service Registry', groupVi: 'Dịch vụ', groupEn: 'Services' },
  service_accounts: { vi: 'Tài khoản dịch vụ', en: 'Service Accounts', groupVi: 'Dịch vụ', groupEn: 'Services' },
  auto_config: { vi: 'Cấu hình tự động AI', en: 'AI Auto Config', groupVi: 'Dịch vụ', groupEn: 'Services' },
  env_vars: { vi: 'Biến môi trường', en: 'Environment Variables', groupVi: 'Dịch vụ', groupEn: 'Services' },
  database: { vi: 'Cơ sở dữ liệu', en: 'Database', groupVi: 'Dịch vụ', groupEn: 'Services' },
  payments: { vi: 'Thanh toán', en: 'Payments', groupVi: 'Dịch vụ', groupEn: 'Services' },
  wizard: { vi: 'Thiết lập hệ thống', en: 'System Setup', groupVi: 'Dịch vụ', groupEn: 'Services' },
  socivi: { vi: 'Nội dung & Truyền thông', en: 'Content & Social', groupVi: 'Vận hành', groupEn: 'Operations' },
  costs: { vi: 'Chi phí & Hạn mức', en: 'Costs & Quotas', groupVi: 'Vận hành', groupEn: 'Operations' },
  audit: { vi: 'Nhật ký kiểm toán', en: 'Audit Log', groupVi: 'Vận hành', groupEn: 'Operations' },
  approvals: { vi: 'Yêu cầu phê duyệt', en: 'Approval Requests', groupVi: 'Phê duyệt', groupEn: 'Approvals' },
  release_center: { vi: 'Cổng phát hành', en: 'Release Gates', groupVi: 'Phê duyệt', groupEn: 'Approvals' },
  identity: { vi: 'Định danh & Bảo mật', en: 'Identity & MFA', groupVi: 'Cài đặt', groupEn: 'Settings' },
  security: { vi: 'Phân quyền truy cập', en: 'Access & RBAC', groupVi: 'Cài đặt', groupEn: 'Settings' },
  modules_catalog: { vi: 'Danh mục phân hệ', en: 'Module Catalog', groupVi: 'Cài đặt', groupEn: 'Settings' },
};

export const AUTOMATION_STATE_LABELS = {
  not_connected: { vi: 'Chưa kết nối', en: 'Not Connected', tone: 'text-slate-500 dark:text-slate-400' },
  awaiting_authentication: { vi: 'Chờ xác thực', en: 'Awaiting Authentication', tone: 'text-amber-700 dark:text-amber-400' },
  awaiting_approval: { vi: 'Chờ phê duyệt', en: 'Awaiting Approval', tone: 'text-orange-700 dark:text-orange-400' },
  configuring: { vi: 'Đang cấu hình', en: 'Configuring', tone: 'text-blue-600 dark:text-blue-400' },
  configured: { vi: 'Đã cấu hình', en: 'Configured', tone: 'text-sky-700 dark:text-sky-400' },
  testing: { vi: 'Đang kiểm thử', en: 'Testing', tone: 'text-indigo-600 dark:text-indigo-400' },
  verified: { vi: 'Đã xác minh', en: 'Verified', tone: 'text-emerald-700 dark:text-emerald-400' },
  failed: { vi: 'Thất bại', en: 'Failed', tone: 'text-rose-700 dark:text-rose-400' },
  manual_action_required: { vi: 'Cần thao tác thủ công', en: 'Manual Action Required', tone: 'text-amber-700 dark:text-amber-400' },
} as const;

export function tr(lang: Lang, vi: string, en: string): string {
  return lang === 'vi' ? vi : en;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateShort(iso: string, lang: Lang): string {
  try {
    return new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function formatDateTime(iso: string, lang: Lang): string {
  try {
    return new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

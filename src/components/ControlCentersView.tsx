import React, { useMemo, useState } from 'react';
import {
  Unplug,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Play,
  Database,
  CreditCard,
  GitBranch,
  Globe,
} from 'lucide-react';
import type { HubStore, Lang, ModuleId, RoleId, ServiceItem } from '../types.ts';
import { formatDateTime, tr } from '../i18n.ts';
import { apiRequest } from '../api.ts';
import { AdaptersStatusPanel } from './AdaptersStatusPanel.tsx';
import { DeploymentProbeAndEnvPanel } from './Smp05Workbench.tsx';

interface ControlCentersProps {
  mode: 'services' | 'github' | 'vercel' | 'database' | 'payments';
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onNavigate: (module: ModuleId) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export const ControlCentersView: React.FC<ControlCentersProps> = ({
  mode,
  store,
  lang,
  role,
  onRefresh,
  onNavigate,
  onNotify,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedGuide, setSelectedGuide] = useState<ServiceItem | null>(null);
  const [sqlPreview, setSqlPreview] = useState(
    `-- Review migration before applying (NO destructive DROP allowed without backup)\nALTER TABLE projects ADD COLUMN IF NOT EXISTS approval_required_prod boolean DEFAULT true;\nCREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);`
  );
  const [sandboxAmount, setSandboxAmount] = useState(150000);
  const [sandboxLog, setSandboxLog] = useState<string | null>(null);

  const activeProjects = useMemo(
    () => store.projects.filter((p) => !p.isDeleted),
    [store.projects]
  );

  const runAdapter = async (
    serviceId: string,
    action: 'test' | 'discover' | 'disconnect'
  ) => {
    setBusyId(`${serviceId}-${action}`);
    try {
      const res = await apiRequest<{ message: string; connected: boolean }>(
        `/api/services/${serviceId}/action`,
        {
          method: 'POST',
          body: JSON.stringify({ action }),
        }
      );
      await onRefresh();
      onNotify(res.message, res.connected ? 'info' : 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Adapter error', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const requestApproval = async (
    title: string,
    projectId: string,
    serviceId: string,
    actionType: 'production_deploy' | 'schema_migration' | 'payment_activation' | 'destructive_data',
    riskLevel: 'medium' | 'high' | 'critical',
    changePlan: string[]
  ) => {
    try {
      await apiRequest('/api/approvals', {
        method: 'POST',
        body: JSON.stringify({
          title,
          projectId,
          serviceId,
          actionType,
          riskLevel,
          changePlan,
          rollbackPlan: 'Khôi phục cấu hình trước thay đổi và tạm khóa cổng production.',
        }),
      });
      await onRefresh();
      onNotify(
        tr(
          lang,
          'Đã gửi yêu cầu vào Approval Engine (chờ Chủ sở hữu phê duyệt).',
          'Approval request submitted to Owner queue.'
        )
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const statusLabel = (status: ServiceItem['status']) => {
    if (status === 'connected') return { text: tr(lang, 'Đã kết nối', 'Connected'), cls: 'text-emerald-700 dark:text-emerald-400' };
    if (status === 'configured') return { text: tr(lang, 'Cấu hình máy chủ', 'Server Configured'), cls: 'text-blue-700 dark:text-blue-400' };
    if (status === 'manual_only') return { text: tr(lang, 'Thủ công', 'Manual Only'), cls: 'text-amber-700 dark:text-amber-400' };
    if (status === 'error') return { text: tr(lang, 'Lỗi kết nối', 'Error'), cls: 'text-rose-700 dark:text-rose-400' };
    return { text: tr(lang, 'Chưa kết nối', 'Not Connected'), cls: 'text-slate-500 dark:text-slate-400' };
  };

  // --- SERVICE REGISTRY (All 17 Services) ---
  if (mode === 'services') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            {tr(lang, 'Danh mục dịch vụ & Service Adapters', 'Service Registry & Adapters')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              '17 nhà cung cấp tích hợp chuẩn hóa (OAuth · API · MCP · CLI · Webhook). Không giả lập kết nối thành công.',
              '17 standardized providers (OAuth · API · MCP · CLI · Webhook). External connections are never faked.'
            )}
          </p>
        </div>

        <AdaptersStatusPanel lang={lang} onNotify={onNotify} />

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {store.services.map((svc) => {
            const st = statusLabel(svc.status);
            const usedBy = activeProjects.filter((p) => p.services.includes(svc.id)).length;
            return (
              <article
                key={svc.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        {svc.name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {svc.category} · <span className={st.cls}>{st.text}</span>
                      </p>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      {usedBy} {tr(lang, 'dự án', 'proj')}
                    </span>
                  </div>

                  <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {lang === 'vi' ? svc.description : svc.descriptionEn}
                  </p>

                  <div className="mt-3 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <p>{svc.connectionMethods.join(' · ')}</p>
                    <p className="truncate">{svc.monthlyLimitLabel}</p>
                    {svc.lastTestedAt && (
                      <p className="text-[11px] font-mono">
                        {tr(lang, 'Kiểm tra:', 'Tested:')} {formatDateTime(svc.lastTestedAt, lang)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => runAdapter(svc.id, 'test')}
                    disabled={busyId === `${svc.id}-test`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busyId === `${svc.id}-test` ? 'animate-spin' : ''}`} />
                    {tr(lang, 'Test Connection', 'Test Connection')}
                  </button>
                  <button
                    onClick={() => setSelectedGuide(svc)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {tr(lang, 'Hướng dẫn', 'Guide')}
                  </button>
                  {svc.docsUrl && (
                    <a
                      href={svc.docsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-auto text-slate-400 hover:text-blue-600"
                      title="Docs"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {/* Manual Guide & Adapter Contract Modal */}
        {selectedGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
            onClick={() => setSelectedGuide(null)}
          >
            <div
              className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {selectedGuide.name} · {tr(lang, 'Hồ sơ Adapter', 'Adapter Profile')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedGuide.connectionMethods.join(' · ')}
                </p>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {lang === 'vi' ? selectedGuide.manualGuide : selectedGuide.manualGuideEn}
              </p>
              <div className="space-y-1 text-xs">
                <p className="font-medium text-slate-800 dark:text-slate-200">
                  {tr(lang, 'Phương thức adapter hỗ trợ:', 'Supported adapter methods:')}
                </p>
                <p className="text-slate-500 dark:text-slate-400 font-mono">
                  {selectedGuide.adapterCapabilities.join(' · ')}
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => runAdapter(selectedGuide.id, 'discover')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {tr(lang, 'Quét tài nguyên (Discover)', 'Discover Resources')}
                </button>
                <button
                  onClick={() => setSelectedGuide(null)}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-medium cursor-pointer"
                >
                  {tr(lang, 'Đóng', 'Close')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- Shared Honest Disconnected Header for Control Centers ---
  const renderDisconnectedBanner = (serviceId: string, label: string) => {
    const svc = store.services.find((s) => s.id === serviceId);
    return (
      <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Unplug className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-semibold text-amber-900 dark:text-amber-200">
              {label}: {tr(lang, 'Chưa kết nối tài khoản thực tế', 'Not connected to live account')}
            </p>
            <p className="text-amber-800/90 dark:text-amber-300/90 mt-0.5 leading-relaxed">
              {lang === 'vi' ? svc?.manualGuide : svc?.manualGuideEn}
            </p>
          </div>
        </div>
        <button
          onClick={() => runAdapter(serviceId, 'test')}
          className="px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 text-xs font-medium text-amber-900 dark:text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {tr(lang, 'Kiểm tra kết nối', 'Test Connection')}
        </button>
      </div>
    );
  };

  // --- GITHUB CONTROL CENTER ---
  if (mode === 'github') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
            <GitBranch className="w-5 h-5 text-slate-500" />
            {tr(lang, 'GitHub Control Center', 'GitHub Control Center')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              'Khám phá repository, theo dõi branch, PR, release và bảo vệ nhánh production.',
              'Repository discovery, branches, PRs, releases, and branch protection.'
            )}
          </p>
        </div>

        {renderDisconnectedBanner('github', 'GitHub')}

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Ánh xạ Repository theo dự án', 'Project Repository Mapping')}
            </h2>
            <button
              onClick={() => runAdapter('github', 'discover')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {tr(lang, 'Phát hiện repo (Discover)', 'Discover Repositories')}
            </button>
          </div>
          <table className="w-full text-left text-xs min-w-[640px]">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                <th className="py-2.5 px-5">{tr(lang, 'Dự án', 'Project')}</th>
                <th className="py-2.5 px-3">Repository</th>
                <th className="py-2.5 px-3">{tr(lang, 'Phiên bản', 'Version')}</th>
                <th className="py-2.5 px-5 text-right">{tr(lang, 'Trạng thái đồng bộ', 'Sync Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeProjects.slice(0, 10).map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-5 font-medium text-slate-900 dark:text-white">
                    {p.name} <span className="font-mono text-slate-400 ml-1">{p.code}</span>
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-500">
                    {p.repository || tr(lang, 'Chưa liên kết', 'Unlinked')}
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-300">
                    {p.version}
                  </td>
                  <td className="py-3 px-5 text-right text-slate-500">
                    {tr(lang, 'Chờ cấp quyền GitHub OAuth', 'Awaiting GitHub OAuth')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // --- VERCEL CONTROL CENTER ---
  if (mode === 'vercel') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
            <Globe className="w-5 h-5 text-slate-500" />
            {tr(lang, 'Vercel Control Center', 'Vercel Control Center')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              'Quản lý Preview trước, kiểm tra health endpoint và gửi yêu cầu phê duyệt trước khi đẩy Production.',
              'Preview-first deployments, health checks, and gated Production promotions.'
            )}
          </p>
        </div>

        {renderDisconnectedBanner('vercel', 'Vercel')}

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Hàng đợi triển khai (Ưu tiên Vercel Preview)', 'Deployment Readiness (Preview First)')}
            </h2>
          </div>
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                <th className="py-2.5 px-5">{tr(lang, 'Dự án', 'Project')}</th>
                <th className="py-2.5 px-3">Domain</th>
                <th className="py-2.5 px-3">Deployment URL</th>
                <th className="py-2.5 px-5 text-right">{tr(lang, 'Thao tác có kiểm soát', 'Gated Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeProjects.slice(0, 8).map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-5 font-medium text-slate-900 dark:text-white">{p.name}</td>
                  <td className="py-3 px-3 text-slate-500">{p.domain || tr(lang, 'Chưa gắn', 'Unassigned')}</td>
                  <td className="py-3 px-3 text-slate-500">{p.deploymentUrl || tr(lang, 'Chưa triển khai', 'Not deployed')}</td>
                  <td className="py-3 px-5 text-right">
                    <button
                      onClick={() =>
                        requestApproval(
                          `Triển khai Vercel Preview cho ${p.name}`,
                          p.id,
                          'vercel',
                          'production_deploy',
                          'medium',
                          ['Kiểm tra typecheck/build', 'Đẩy bản Preview cô lập', 'Chạy health endpoint check']
                        )
                      }
                      className="text-blue-700 dark:text-blue-400 font-medium hover:underline cursor-pointer"
                    >
                      {tr(lang, 'Gửi duyệt Preview (Mô phỏng)', 'Request Preview (Sim)')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <DeploymentProbeAndEnvPanel lang={lang} role={role} onNotify={onNotify} />
      </div>
    );
  }

  // --- DATABASE CONTROL CENTER (Supabase & Base44) ---
  if (mode === 'database') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
            <Database className="w-5 h-5 text-slate-500" />
            {tr(lang, 'Database Control Center (Supabase & Base44)', 'Database Control Center')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              'Rà soát SQL migration, chính sách RLS và yêu cầu sao lưu trước thao tác thay đổi schema.',
              'SQL migration review, RLS policies, and backup gates prior to schema changes.'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {renderDisconnectedBanner('supabase', 'Supabase PostgreSQL')}
          {renderDisconnectedBanner('base44', 'Base44')}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr(lang, 'Trình rà soát SQL Migration (An toàn)', 'SQL Migration Review Gate')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  lang,
                  'Chế độ chỉ review: không tự chạy thao tác phá hủy dữ liệu khi chưa có sao lưu và phê duyệt.',
                  'Review-only gate: destructive statements require backup confirmation and Owner approval.'
                )}
              </p>
            </div>
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          </div>

          <textarea
            value={sqlPreview}
            onChange={(e) => setSqlPreview(e.target.value)}
            rows={5}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              {/\b(DROP|TRUNCATE|DELETE FROM)\b/i.test(sqlPreview)
                ? tr(lang, 'Cảnh báo: Phát hiện lệnh phá hủy dữ liệu!', 'Warning: Destructive SQL detected!')
                : tr(lang, 'Không phát hiện lệnh DROP/TRUNCATE.', 'No DROP/TRUNCATE statements detected.')}
            </span>
            <button
              onClick={() =>
                requestApproval(
                  'Phê duyệt bản SQL Migration đề xuất',
                  activeProjects[0]?.id || 'prj-nexo-erp',
                  'supabase',
                  /\b(DROP|TRUNCATE)\b/i.test(sqlPreview) ? 'destructive_data' : 'schema_migration',
                  /\b(DROP|TRUNCATE)\b/i.test(sqlPreview) ? 'critical' : 'high',
                  ['Chụp snapshot backup trước khi chạy', 'Thực thi trên staging trước', 'Xác minh RLS policy']
                )
              }
              className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              {tr(lang, 'Gửi Approval Engine xét duyệt', 'Submit for Approval')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- PAYMENT CONTROL CENTER (PayOS) ---
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-slate-500" />
          {tr(lang, 'Payment Control Center (PayOS)', 'Payment Control Center')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tr(
            lang,
            'Không thu tiền thật trong chế độ trải nghiệm. Kích hoạt thanh toán Production bắt buộc qua phê duyệt Chủ sở hữu.',
            'Zero real charges in Experience mode. Production activation strictly requires Owner approval.'
          )}
        </p>
      </div>

      {renderDisconnectedBanner('payos', 'PayOS Merchant')}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {tr(lang, 'Kiểm thử luồng Webhook Sandbox (Mô phỏng)', 'Sandbox Webhook Simulator')}
          </h2>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-400">
              {tr(lang, 'Số tiền kiểm thử VND (chỉ mô phỏng)', 'Test amount VND (simulated)')}
            </span>
            <input
              type="number"
              min={1000}
              value={sandboxAmount}
              onChange={(e) => setSandboxAmount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums"
            />
          </label>
          <button
            onClick={() => {
              const orderCode = `SIM-${Date.now().toString().slice(-6)}`;
              setSandboxLog(
                `[SIMULATED SANDBOX] Order ${orderCode} · ${sandboxAmount.toLocaleString('vi-VN')} VND · Webhook payload generated locally (no real transaction created).`
              );
              onNotify(tr(lang, 'Đã mô phỏng sự kiện webhook sandbox.', 'Simulated sandbox webhook event.'));
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2 text-xs font-medium cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {tr(lang, 'Mô phỏng thanh toán Sandbox', 'Simulate Sandbox Event')}
          </button>
          {sandboxLog && (
            <pre className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
              {sandboxLog}
            </pre>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Cổng kích hoạt Production', 'Production Activation Gate')}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {tr(
                lang,
                'Trạng thái hiện tại: Khóa Production. Để mở nhận thanh toán thật, hãy hoàn tất đăng ký merchant, xác minh webhook chữ ký số và tạo yêu cầu phê duyệt để Chủ sở hữu xét duyệt.',
                'Current state: Production locked. Complete merchant onboarding, webhook checksum verification, and submit an Owner approval request before live billing.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() =>
                requestApproval(
                  'Đề nghị kích hoạt cổng thanh toán PayOS Production',
                  activeProjects.find((p) => p.id === 'prj-bakera')?.id || activeProjects[0]?.id || '',
                  'payos',
                  'payment_activation',
                  'critical',
                  ['Xác nhận merchant KYC', 'Nghiệm thu webhook sandbox', 'Cấu hình khóa trong Secret Vault']
                )
              }
              className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              {tr(lang, 'Gửi yêu cầu kích hoạt Production', 'Request Production Approval')}
            </button>
            <button
              onClick={() => onNavigate('approvals')}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {tr(lang, 'Mở hàng đợi duyệt', 'Open Approvals')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

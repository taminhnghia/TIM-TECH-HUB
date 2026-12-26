import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  Plus,
  Trash2,
  Copy,
  Check,
  Play,
  ShieldCheck,
  Lock,
  Search,
  RotateCcw,
} from 'lucide-react';
import { TestingMatrixPanel } from './TestingMatrixPanel.tsx';
import type {
  EnvironmentTier,
  HubStore,
  Lang,
  Project,
  PromptDoc,
  RoleId,
  TestCategory,
} from '../types.ts';
import {
  READINESS_LABELS,
  ROLE_LABELS,
  formatCurrency,
  formatDateTime,
  tr,
} from '../i18n.ts';
import { apiRequest } from '../api.ts';

// --- TEMPLATES VIEW ---
export const TemplatesView: React.FC<{
  store: HubStore;
  lang: Lang;
  onUseTemplate: (templateId: string) => void;
}> = ({ store, lang, onUseTemplate }) => (
  <div className="space-y-5">
    <div>
      <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
        {tr(lang, 'Project Template Engine', 'Project Template Engine')}
      </h1>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
        {tr(
          lang,
          '11 mẫu kiến trúc chuẩn kèm dịch vụ đề xuất, biến môi trường, checklist và quy trình triển khai.',
          '11 architectural blueprints with recommended services, env vars, checklists, and deployment flows.'
        )}
      </p>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {store.templates.map((t) => (
        <article
          key={t.id}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
        >
          <div className="space-y-2.5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {lang === 'vi' ? t.name : t.nameEn}
              </h2>
              <p className="text-xs text-slate-500">{t.category}</p>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {lang === 'vi' ? t.description : t.descriptionEn}
            </p>
            <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
              <p>
                <span className="font-medium text-slate-700 dark:text-slate-300">Services: </span>
                {t.recommendedServices.join(' · ')}
              </p>
              <p className="font-mono text-[11px] truncate">
                {t.envVariables.join(', ')}
              </p>
              <p className="text-[11px]">{t.deploymentFlow}</p>
            </div>
          </div>
          <button
            onClick={() => onUseTemplate(t.id)}
            className="w-full rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 py-2 text-xs font-medium hover:opacity-90 cursor-pointer"
          >
            {tr(lang, 'Khởi tạo dự án từ mẫu này', 'Create Project from Template')}
          </button>
        </article>
      ))}
    </div>
  </div>
);

// --- ENV & SECRETS REGISTRY ---
export const EnvVarsView: React.FC<{
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}> = ({ store, lang, role, onRefresh, onNotify }) => {
  const activeProjects = useMemo(() => store.projects.filter((p) => !p.isDeleted), [store.projects]);
  const [envFilter, setEnvFilter] = useState<'all' | EnvironmentTier>('all');
  const [projectId, setProjectId] = useState(activeProjects[0]?.id || '');
  const [key, setKey] = useState('');
  const [environment, setEnvironment] = useState<EnvironmentTier>('experience');
  const [scope, setScope] = useState<'public' | 'server' | 'secret_ref'>('secret_ref');
  const [secretRef, setSecretRef] = useState('');

  const filtered = store.envVars.filter((e) => envFilter === 'all' || e.environment === envFilter);
  const canManage =
    Boolean(store.roles.find((r) => r.id === role)?.canManageSecretsMeta) || role === 'developer';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/env-vars', {
        method: 'POST',
        body: JSON.stringify({
          projectId,
          key,
          environment,
          scope,
          status: scope === 'secret_ref' ? 'vault_referenced' : 'configured',
          secretRef,
        }),
      });
      setKey('');
      setSecretRef('');
      await onRefresh();
      onNotify(tr(lang, 'Đã đăng ký tham chiếu biến môi trường.', 'Registered env metadata reference.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/env-vars/${id}`, { method: 'DELETE' });
      await onRefresh();
      onNotify(tr(lang, 'Đã gỡ metadata biến môi trường.', 'Removed env variable entry.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
          <Lock className="w-5 h-5 text-slate-500" />
          {tr(lang, 'Environment & Secret Registry', 'Environment & Secret Registry')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tr(
            lang,
            'Chỉ lưu tên biến, phạm vi và tham chiếu Secret Vault. Hệ thống chặn lưu API key, mật khẩu hoặc connection string dạng plaintext.',
            'Stores variable names, scopes, and vault references only. Plaintext secrets are strictly blocked.'
          )}
        </p>
      </div>

      {/* Add Reference Form */}
      {canManage && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
        >
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Dự án', 'Project')}</span>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs">
              {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Tên biến', 'Variable Key')}</span>
            <input required value={key} onChange={(e) => setKey(e.target.value)} placeholder="RESEND_API_KEY" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-mono uppercase" />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Môi trường', 'Environment')}</span>
            <select value={environment} onChange={(e) => setEnvironment(e.target.value as EnvironmentTier)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs">
              <option value="development">Development</option>
              <option value="experience">Experience</option>
              <option value="staging">Staging</option>
              <option value="production">Production</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Phạm vi', 'Scope')}</span>
            <select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs">
              <option value="secret_ref">Secret Ref</option>
              <option value="server">Server</option>
              <option value="public">Public</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Tham chiếu Vault', 'Vault Reference')}</span>
            <input value={secretRef} onChange={(e) => setSecretRef(e.target.value)} placeholder="vault://proj/exp/key" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-mono" />
          </label>
          <button type="submit" className="rounded-lg bg-blue-700 hover:bg-blue-800 px-3 py-2 text-xs font-medium text-white cursor-pointer">
            {tr(lang, 'Đăng ký biến', 'Register Ref')}
          </button>
        </form>
      )}

      {/* Filter */}
      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 w-fit">
        {(['all', 'development', 'experience', 'staging', 'production'] as const).map((env) => (
          <button
            key={env}
            onClick={() => setEnvFilter(env)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${
              envFilter === env
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {env}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[740px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4">{tr(lang, 'Tên biến', 'Key')}</th>
              <th className="py-3 px-3">{tr(lang, 'Dự án', 'Project')}</th>
              <th className="py-3 px-3">{tr(lang, 'Môi trường', 'Environment')}</th>
              <th className="py-3 px-3">{tr(lang, 'Phạm vi', 'Scope')}</th>
              <th className="py-3 px-3">{tr(lang, 'Tham chiếu Secret Vault', 'Vault Reference')}</th>
              <th className="py-3 px-3">{tr(lang, 'Trạng thái', 'Status')}</th>
              <th className="py-3 px-4 text-right"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((item) => {
              const p = store.projects.find((x) => x.id === item.projectId);
              return (
                <tr key={item.id}>
                  <td className="py-3 px-4 font-mono font-medium text-slate-900 dark:text-white">{item.key}</td>
                  <td className="py-3 px-3 text-slate-700 dark:text-slate-300">{p?.name || item.projectId}</td>
                  <td className="py-3 px-3 capitalize text-slate-600 dark:text-slate-400">{item.environment}</td>
                  <td className="py-3 px-3 font-mono text-slate-500">{item.scope}</td>
                  <td className="py-3 px-3 font-mono text-[11px] text-slate-500">{item.secretRef}</td>
                  <td className={`py-3 px-3 font-medium ${item.status === 'missing' ? 'text-rose-600 dark:text-rose-400' : item.status === 'pending_rotation' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                    {item.status}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {store.roles.find((r) => r.id === role)?.canManageSecretsMeta && (
                      <button onClick={() => handleDelete(item.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- APPROVAL ENGINE ---
export const ApprovalsView: React.FC<{
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}> = ({ store, lang, role, onRefresh, onNotify }) => {
  const canApprove = Boolean(store.roles.find((r) => r.id === role)?.canApproveProd);

  const decide = async (id: string, decision: 'approved' | 'rejected' | 'rolled_back') => {
    try {
      await apiRequest(`/api/approvals/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          note: `Xử lý bởi vai trò ${role} trong chế độ mô phỏng.`,
        }),
      });
      await onRefresh();
      onNotify(tr(lang, `Đã cập nhật trạng thái: ${decision}.`, `Updated approval: ${decision}.`));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
          {tr(lang, 'Approval Engine & Cổng kiểm soát rủi ro', 'Approval Engine & Risk Gates')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tr(
            lang,
            'Các tác vụ production, xóa dữ liệu, chi phí và thanh toán bắt buộc phải được Chủ sở hữu (Owner) phê duyệt.',
            'Production, destructive data, billing, and payment actions strictly require Owner approval.'
          )}
        </p>
      </div>

      <div className="space-y-4">
        {store.approvals.map((apr) => {
          const p = store.projects.find((x) => x.id === apr.projectId);
          return (
            <article
              key={apr.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {apr.title}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {p?.name || apr.projectId} · {apr.actionType} ·{' '}
                    <span className={apr.riskLevel === 'critical' ? 'text-rose-700 dark:text-rose-400 font-medium' : 'text-amber-700 dark:text-amber-400 font-medium'}>
                      {apr.riskLevel}
                    </span>
                    {' · '}
                    {tr(lang, 'Mô phỏng', 'Simulated')}
                  </p>
                </div>
                <span className={`text-xs font-semibold uppercase ${
                  apr.status === 'approved'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : apr.status === 'rejected'
                    ? 'text-rose-700 dark:text-rose-400'
                    : apr.status === 'rolled_back'
                    ? 'text-slate-500'
                    : 'text-amber-700 dark:text-amber-400'
                }`}>
                  {apr.status}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tr(lang, 'Kế hoạch thay đổi:', 'Change Plan:')}
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                    {apr.changePlan.map((step, i) => <li key={i}>{step}</li>)}
                  </ul>
                </div>
                <div>
                  <p className="font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tr(lang, 'Phương án hoàn tác (Rollback):', 'Rollback Plan:')}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">{apr.rollbackPlan}</p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 font-mono">
                  {apr.requestedBy} · {formatDateTime(apr.requestedAt, lang)}
                </span>
                <div className="flex items-center gap-2">
                  {apr.status === 'pending' && (
                    <>
                      <button
                        disabled={!canApprove}
                        onClick={() => decide(apr.id, 'rejected')}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                      >
                        {tr(lang, 'Từ chối', 'Reject')}
                      </button>
                      <button
                        disabled={!canApprove}
                        onClick={() => decide(apr.id, 'approved')}
                        className="px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-medium disabled:opacity-40 cursor-pointer"
                      >
                        {tr(lang, 'Phê duyệt (Owner)', 'Approve (Owner)')}
                      </button>
                    </>
                  )}
                  {apr.status === 'approved' && canApprove && (
                    <button
                      onClick={() => decide(apr.id, 'rolled_back')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Rollback
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};

// --- COST & QUOTA MANAGEMENT ---
export const CostsView: React.FC<{ store: HubStore; lang: Lang }> = ({ store, lang }) => {
  const activeProjects = store.projects.filter((p) => !p.isDeleted);
  const totalBudget = activeProjects.reduce((s, p) => s + p.budgetUsd, 0);
  const totalCost = activeProjects.reduce((s, p) => s + p.operatingCostUsd, 0);

  const chartData = activeProjects.slice(0, 10).map((p) => ({
    name: p.code.replace('TIM-', ''),
    budget: p.budgetUsd,
    cost: p.operatingCostUsd,
  }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
          {tr(lang, 'Quản lý Chi phí & Hạn mức (Cost & Quota)', 'Cost & Quota Management')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tr(
            lang,
            'Ưu tiên gói miễn phí trong giai đoạn trải nghiệm. Không tự động nâng cấp gói trả phí.',
            'Free-tier first during Experience phase. Automatic paid upgrades are strictly disabled.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500">{tr(lang, 'Tổng ngân sách kế hoạch', 'Total Planned Budget')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
            {formatCurrency(totalBudget)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500">{tr(lang, 'Chi phí thực tế (Demo)', 'Actual Operating Cost')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1.5">
            {formatCurrency(totalCost)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500">{tr(lang, 'Dịch vụ ưu tiên Free Tier', 'Free-tier Services')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
            {store.services.filter((s) => s.pricingTier === 'free').length}/{store.services.length}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
          {tr(lang, 'Ngân sách kế hoạch theo dự án (Top 10)', 'Planned Budget by Project')}
        </h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ background: '#0F172A', border: 'none', borderRadius: 8, color: '#fff', fontSize: 12 }} />
              <Bar dataKey="budget" fill="#1D4ED8" radius={[6, 6, 0, 0]} maxBarSize={38} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[640px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4">{tr(lang, 'Nhà cung cấp', 'Provider')}</th>
              <th className="py-3 px-3">{tr(lang, 'Gói', 'Tier')}</th>
              <th className="py-3 px-3">{tr(lang, 'Hạn mức', 'Quota')}</th>
              <th className="py-3 px-4 text-right">{tr(lang, 'Chi phí / tháng', 'Monthly Cost')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {store.services.map((s) => (
              <tr key={s.id}>
                <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{s.name}</td>
                <td className="py-2.5 px-3 capitalize text-slate-600 dark:text-slate-400">{s.pricingTier}</td>
                <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{s.monthlyLimitLabel}</td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatCurrency(s.monthlyCostUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- TESTING CENTER ---
const TEST_CATEGORIES: TestCategory[] = [
  'api_health',
  'authentication',
  'database_connection',
  'storage',
  'payment_sandbox',
  'webhook',
  'email',
  'domain',
  'ssl',
  'frontend_routes',
  'security',
  'performance',
  'business_e2e',
];

export const TestingView: React.FC<{
  store: HubStore;
  lang: Lang;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}> = ({ store, lang, onRefresh, onNotify }) => {
  const activeProjects = store.projects.filter((p) => !p.isDeleted);
  const [projectId, setProjectId] = useState(activeProjects[0]?.id || '');
  const [category, setCategory] = useState<TestCategory>('api_health');
  const [running, setRunning] = useState(false);

  const runTest = async () => {
    setRunning(true);
    try {
      const res = await apiRequest<{ status: string; summary: string }>('/api/tests/run', {
        method: 'POST',
        body: JSON.stringify({ projectId, category }),
      });
      await onRefresh();
      onNotify(`[${res.status.toUpperCase()}] ${res.summary}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Test failed', 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
          {tr(lang, 'Testing Center (13 hạng mục)', 'Testing Center (13 Categories)')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tr(
            lang,
            'Các lần chạy trong chế độ demo được gắn nhãn Mô phỏng và ghi nhận lỗi trung thực nếu thiếu cấu hình.',
            'Demo runs are explicitly labeled Simulated and honestly flag missing prerequisites.'
          )}
        </p>
      </div>

      <TestingMatrixPanel lang={lang} />

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-end gap-3">
        <label className="block space-y-1 text-xs min-w-[200px]">
          <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Dự án', 'Project')}</span>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs">
            {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-xs min-w-[200px]">
          <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Hạng mục kiểm thử', 'Category')}</span>
          <select value={category} onChange={(e) => setCategory(e.target.value as TestCategory)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono">
            {TEST_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <button
          onClick={runTest}
          disabled={running}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-xs font-medium text-white cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? tr(lang, 'Đang chạy...', 'Running...') : tr(lang, 'Chạy kiểm thử (Mô phỏng)', 'Run Test (Simulated)')}
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[740px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4">{tr(lang, 'Bài kiểm thử', 'Test Case')}</th>
              <th className="py-3 px-3">{tr(lang, 'Dự án', 'Project')}</th>
              <th className="py-3 px-3">{tr(lang, 'Trạng thái', 'Status')}</th>
              <th className="py-3 px-3 text-right">ms</th>
              <th className="py-3 px-4">{tr(lang, 'Kết quả', 'Summary')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {store.testRuns.map((t) => {
              const p = store.projects.find((x) => x.id === t.projectId);
              return (
                <tr key={t.id}>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">{t.name}</td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{p?.code || t.projectId}</td>
                  <td className={`py-3 px-3 font-medium ${
                    t.status === 'passed'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : t.status === 'failed'
                      ? 'text-rose-700 dark:text-rose-400'
                      : t.status === 'warning'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-500'
                  }`}>
                    {t.status}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500">{t.durationMs}</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                    {t.summary}
                    <span className="ml-1.5 text-[11px] font-mono text-slate-400">
                      [{tr(lang, 'Mô phỏng', 'Sim')}]
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- PRODUCTION READINESS MATRIX ---
export const ReadinessView: React.FC<{
  store: HubStore;
  lang: Lang;
  onOpenProject: (p: Project) => void;
}> = ({ store, lang, onOpenProject }) => {
  const activeProjects = store.projects.filter((p) => !p.isDeleted);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
          {tr(lang, 'Production Readiness Checklist', 'Production Readiness Checklist')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tr(
            lang,
            'Phân biệt rõ 5 mức: Chưa cấu hình · Đã cấu hình · Đã kết nối · Đã kiểm thử · Đã nghiệm thu.',
            'Tracks 5 strict stages: Unconfigured · Configured · Connected · Tested · Accepted.'
          )}
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[780px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4">{tr(lang, 'Dự án', 'Project')}</th>
              <th className="py-3 px-3 text-right">{tr(lang, 'Điểm sẵn sàng', 'Score')}</th>
              <th className="py-3 px-3">{tr(lang, 'Mã nguồn', 'Source')}</th>
              <th className="py-3 px-3">Build</th>
              <th className="py-3 px-3">Database</th>
              <th className="py-3 px-3">Auth</th>
              <th className="py-3 px-3">{tr(lang, 'Thanh toán', 'Payment')}</th>
              <th className="py-3 px-4">{tr(lang, 'Nghiệm thu', 'E2E')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {activeProjects.map((p) => {
              const score = Math.round(
                p.readiness.reduce((a, r) => a + READINESS_LABELS[r.stage].score, 0) /
                  Math.max(1, p.readiness.length)
              );
              const pick = (cat: string) =>
                p.readiness.find((r) => r.category === cat)?.stage || 'unconfigured';
              return (
                <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <button onClick={() => onOpenProject(p)} className="font-semibold text-slate-900 dark:text-white hover:text-blue-700 cursor-pointer">
                      {p.name}
                    </button>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">{score}%</td>
                  {(['source_code', 'build', 'database', 'auth', 'payment', 'business'] as const).map((cat) => {
                    const st = pick(cat);
                    return (
                      <td key={cat} className={`py-3 px-3 ${READINESS_LABELS[st].tone}`}>
                        {READINESS_LABELS[st][lang]}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- PROMPT & DOCUMENTATION HUB ---
export const DocsView: React.FC<{
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}> = ({ store, lang, role, onRefresh, onNotify }) => {
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<PromptDoc['kind']>('super_mega_prompt');
  const [version, setVersion] = useState('1.0.0');
  const [content, setContent] = useState('');

  const canMutate = Boolean(store.roles.find((r) => r.id === role)?.canMutateProjects);

  const filtered = store.prompts.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return p.title.toLowerCase().includes(q) || p.content.toLowerCase().includes(q) || p.kind.includes(q);
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/prompts', {
        method: 'POST',
        body: JSON.stringify({ title, kind, version, content }),
      });
      setTitle('');
      setContent('');
      setShowNew(false);
      await onRefresh();
      onNotify(tr(lang, 'Đã lưu tài liệu/prompt.', 'Document saved.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const handleCopy = (doc: PromptDoc) => {
    navigator.clipboard.writeText(doc.content).catch(() => {});
    setCopiedId(doc.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            {tr(lang, 'Prompt & Documentation Hub', 'Prompt & Documentation Hub')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              'Quản lý Super Mega Prompt, Ultra Prompt, tài liệu kỹ thuật. Không lưu thông tin xác thực trong prompt.',
              'Central library for prompts, docs, and changelogs. Credentials are strictly blocked.'
            )}
          </p>
        </div>
        {canMutate && (
          <button
            onClick={() => setShowNew((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 px-3.5 py-2 text-xs font-medium text-white shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {tr(lang, 'Thêm tài liệu / Prompt', 'Add Prompt / Doc')}
          </button>
        )}
      </div>

      {showNew && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr(lang, 'Tiêu đề', 'Title')} className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs" />
            <select value={kind} onChange={(e) => setKind(e.target.value as PromptDoc['kind'])} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs">
              <option value="super_mega_prompt">Super Mega Prompt</option>
              <option value="ultra_prompt">Ultra Prompt</option>
              <option value="tech_doc">Tech Doc</option>
              <option value="setup_guide">Setup Guide</option>
              <option value="changelog">Changelog</option>
            </select>
            <input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="1.0.0" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono" />
          </div>
          <textarea required rows={4} value={content} onChange={(e) => setContent(e.target.value)} placeholder={tr(lang, 'Nội dung (không dán secret/API key)...', 'Content (never paste secrets)...')} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNew(false)} className="px-3 py-1.5 text-xs text-slate-600 cursor-pointer">{tr(lang, 'Hủy', 'Cancel')}</button>
            <button type="submit" className="rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-medium text-white cursor-pointer">{tr(lang, 'Lưu', 'Save')}</button>
          </div>
        </form>
      )}

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tr(lang, 'Tìm prompt hoặc tài liệu...', 'Search prompts or docs...')}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
        />
      </div>

      <div className="space-y-3">
        {filtered.map((doc) => (
          <article key={doc.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{doc.title}</h2>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {doc.kind} · v{doc.version} · {formatDateTime(doc.updatedAt, lang)}
                </p>
              </div>
              <button
                onClick={() => handleCopy(doc)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {copiedId === doc.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId === doc.id ? tr(lang, 'Đã chép', 'Copied') : tr(lang, 'Sao chép', 'Copy')}
              </button>
            </div>
            <pre className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 p-3.5 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap font-sans leading-relaxed">
              {doc.content}
            </pre>
          </article>
        ))}
      </div>
    </div>
  );
};

// --- SECURITY & RBAC ---
export const SecurityView: React.FC<{
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onChangeRole: (role: RoleId) => void;
}> = ({ store, lang, role, onChangeRole }) => (
  <div className="space-y-5">
    <div>
      <h1 className="text-xl font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-slate-500" />
        {tr(lang, 'Bảo mật & Phân quyền (RBAC)', 'Security & Access Control')}
      </h1>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
        {tr(
          lang,
          'Chuyển đổi vai trò ngay tại đây để kiểm thử cơ chế chặn quyền thực tế trên backend API.',
          'Switch roles here to verify real server-side RBAC enforcement across actions.'
        )}
      </p>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {store.roles.map((r) => {
        const active = r.id === role;
        return (
          <article
            key={r.id}
            className={`rounded-xl border p-5 space-y-3 bg-white dark:bg-slate-900 ${
              active ? 'border-blue-600 ring-1 ring-blue-600/20' : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {ROLE_LABELS[r.id][lang]}
              </h2>
              <button
                onClick={() => onChangeRole(r.id)}
                className={`text-xs font-medium px-2.5 py-1 rounded-md cursor-pointer ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {active ? tr(lang, 'Đang dùng', 'Active') : tr(lang, 'Chuyển thử', 'Switch')}
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {lang === 'vi' ? r.description : r.descriptionEn}
            </p>
            <p className="text-[11px] font-mono text-slate-500 break-words">
              {r.permissions.join(' · ')}
            </p>
          </article>
        );
      })}
    </div>
  </div>
);

// --- AUDIT LOG ---
export const AuditView: React.FC<{ store: HubStore; lang: Lang }> = ({ store, lang }) => {
  const [search, setSearch] = useState('');
  const filtered = store.auditLogs.filter((l) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      l.action.toLowerCase().includes(q) ||
      l.resourceName.toLowerCase().includes(q) ||
      l.detail.toLowerCase().includes(q) ||
      l.actor.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            {tr(lang, 'Nhật ký kiểm toán (Audit Log)', 'Audit Log')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              'Ghi nhận toàn bộ thao tác dự án, phê duyệt, kiểm thử, AI Operations và kết nối dịch vụ.',
              'Tracks every project mutation, approval decision, simulated test, and AI operation.'
            )}
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr(lang, 'Lọc nhật ký...', 'Filter audit log...')}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[780px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4">{tr(lang, 'Thời gian', 'Timestamp')}</th>
              <th className="py-3 px-3">{tr(lang, 'Tác nhân', 'Actor')}</th>
              <th className="py-3 px-3">{tr(lang, 'Hành động', 'Action')}</th>
              <th className="py-3 px-3">{tr(lang, 'Đối tượng', 'Resource')}</th>
              <th className="py-3 px-4">{tr(lang, 'Chi tiết', 'Detail')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((l) => (
              <tr key={l.id}>
                <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                  {formatDateTime(l.timestamp, lang)}
                </td>
                <td className="py-3 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {l.actor} <span className="text-slate-400">({l.role})</span>
                </td>
                <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-200">{l.action}</td>
                <td className="py-3 px-3 font-medium text-slate-900 dark:text-white">{l.resourceName}</td>
                <td className={`py-3 px-4 ${l.severity === 'critical' ? 'text-rose-700 dark:text-rose-400' : l.severity === 'warning' ? 'text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-slate-400'}`}>
                  {l.detail}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

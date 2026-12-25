import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
} from 'recharts';
import {
  ArrowRight,
  Plus,
  Wand2,
  Bot,
  ShieldAlert,
  FolderKanban,
  Unplug,
} from 'lucide-react';
import type { HubStore, Lang, ModuleId, Project } from '../types.ts';
import {
  LIFECYCLE_LABELS,
  LIFECYCLE_ORDER,
  READINESS_LABELS,
  formatDateTime,
  tr,
} from '../i18n.ts';

interface OverviewViewProps {
  store: HubStore;
  lang: Lang;
  geminiConfigured: boolean;
  onNavigate: (module: ModuleId) => void;
  onOpenProject: (project: Project) => void;
  onNewProject: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  store,
  lang,
  geminiConfigured,
  onNavigate,
  onOpenProject,
  onNewProject,
}) => {
  const activeProjects = useMemo(
    () => store.projects.filter((p) => !p.isDeleted),
    [store.projects]
  );

  const recycleCount = useMemo(
    () => store.projects.filter((p) => p.isDeleted).length,
    [store.projects]
  );

  const pendingApprovals = useMemo(
    () => store.approvals.filter((a) => a.status === 'pending'),
    [store.approvals]
  );

  const unconnectedServices = useMemo(
    () =>
      store.services.filter(
        (s) => s.status === 'not_connected' || s.status === 'manual_only'
      ).length,
    [store.services]
  );

  const missingEnvCount = useMemo(
    () => store.envVars.filter((e) => e.status === 'missing').length,
    [store.envVars]
  );

  const avgReadiness = useMemo(() => {
    if (!activeProjects.length) return 0;
    const total = activeProjects.reduce((acc, p) => {
      const pScore =
        p.readiness.reduce((s, item) => s + READINESS_LABELS[item.stage].score, 0) /
        Math.max(1, p.readiness.length);
      return acc + pScore;
    }, 0);
    return Math.round(total / activeProjects.length);
  }, [activeProjects]);

  const lifecycleChartData = useMemo(() => {
    return LIFECYCLE_ORDER.map((status) => ({
      key: status,
      name: LIFECYCLE_LABELS[status][lang],
      count: activeProjects.filter((p) => p.status === status).length,
    })).filter((d) => d.count > 0);
  }, [activeProjects, lang]);

  const categoryChartData = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of activeProjects) {
      map.set(p.category, (map.get(p.category) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);
  }, [activeProjects]);

  const favoriteProjects = useMemo(
    () => activeProjects.filter((p) => p.favorite).slice(0, 5),
    [activeProjects]
  );

  return (
    <div className="space-y-6">
      {/* Executive Command Banner with Generated Architectural Backdrop */}
      <section className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0B1E3B]">
        <img
          src="/src/assets/images/command_hero_backdrop_1798202585974.jpg"
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0B1E3B]/95 via-[#0B1E3B]/80 to-[#0B1E3B]/45"
        />
        <div className="relative px-6 py-7 sm:px-8 sm:py-8 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-xs font-medium tracking-wide text-blue-200">
              {tr(
                lang,
                'Chế độ trải nghiệm cô lập · Dữ liệu demo cục bộ · Chưa kích hoạt Production',
                'Isolated Experience Mode · Demo Data · Production Locked'
              )}
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
              {tr(
                lang,
                'Trung tâm điều hành công nghệ hệ sinh thái TIM',
                'Centralized Technology Command Center'
              )}
            </h1>
            <p className="text-sm text-slate-200 leading-relaxed max-w-xl">
              {tr(
                lang,
                'Quản lý vòng đời dự án động, danh mục 17 dịch vụ, phê duyệt rủi ro và vận hành AI trên một nền tảng thống nhất. Mọi kết nối ngoài chưa cấp quyền đều được hiển thị trung thực.',
                'Manage dynamic project lifecycles, 17 service adapters, risk approvals, and AI operations in one unified workspace. Unconnected external providers remain honestly marked.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={onNewProject}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {tr(lang, 'Tạo dự án mới', 'New Project')}
            </button>
            <button
              onClick={() => onNavigate('wizard')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Wand2 className="w-4 h-4" />
              {tr(lang, 'Setup Wizard', 'Setup Wizard')}
            </button>
            <button
              onClick={() => onNavigate('ai_ops')}
              className="inline-flex items-center gap-2 rounded-lg border border-blue-300/30 bg-blue-600/85 px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Bot className="w-4 h-4" />
              {tr(lang, 'AI Operations', 'AI Operations')}
            </button>
          </div>
        </div>
      </section>

      {/* Primary KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          onClick={() => onNavigate('projects')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-blue-400/60 dark:hover:border-blue-500/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr(lang, 'Dự án đang quản trị', 'Active Projects')}</span>
            <FolderKanban className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {activeProjects.length}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {recycleCount > 0
              ? tr(lang, `${recycleCount} dự án trong thùng rác`, `${recycleCount} in recycle bin`)
              : tr(lang, 'Không có dự án chờ khôi phục', 'Recycle bin empty')}
          </p>
        </button>

        <button
          onClick={() => onNavigate('services')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-blue-400/60 dark:hover:border-blue-500/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr(lang, 'Dịch vụ chưa kết nối', 'Unconnected Services')}</span>
            <Unplug className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {unconnectedServices}
            <span className="text-base font-normal text-slate-400">/{store.services.length}</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {geminiConfigured
              ? tr(lang, 'Gemini API đã sẵn sàng trên máy chủ', 'Gemini server API ready')
              : tr(lang, 'Chờ cấp quyền OAuth / API', 'Awaiting OAuth / API grants')}
          </p>
        </button>

        <button
          onClick={() => onNavigate('approvals')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-blue-400/60 dark:hover:border-blue-500/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr(lang, 'Yêu cầu chờ phê duyệt', 'Pending Approvals')}</span>
            <ShieldAlert className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {pendingApprovals.length}
          </p>
          <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400 tabular-nums">
            {pendingApprovals.filter((a) => a.riskLevel === 'critical').length > 0
              ? tr(lang, 'Có thao tác rủi ro nghiêm trọng', 'Contains critical risk action')
              : tr(lang, 'Đã kiểm soát cổng rủi ro', 'Risk gates nominal')}
          </p>
        </button>

        <button
          onClick={() => onNavigate('readiness')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-blue-400/60 dark:hover:border-blue-500/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{tr(lang, 'Mức sẵn sàng trung bình', 'Average Readiness')}</span>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {missingEnvCount} env
            </span>
          </div>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {avgReadiness}%
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {tr(
              lang,
              `${missingEnvCount} biến môi trường chưa cấu hình`,
              `${missingEnvCount} missing env references`
            )}
          </p>
        </button>
      </section>

      {/* Analytics Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr(lang, 'Phân bổ vòng đời dự án', 'Project Lifecycle Distribution')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(lang, 'Số lượng dự án theo từng giai đoạn hiện tại', 'Active projects grouped by stage')}
              </p>
            </div>
            <button
              onClick={() => onNavigate('projects')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {tr(lang, 'Xem Kanban', 'Open Kanban')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={lifecycleChartData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(59,130,246,0.06)' }}
                  contentStyle={{
                    borderRadius: 8,
                    border: '1px solid rgba(148,163,184,0.3)',
                    background: '#0F172A',
                    color: '#F8FAFC',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={42}>
                  {lifecycleChartData.map((entry, idx) => (
                    <Cell
                      key={entry.key}
                      fill={idx % 2 === 0 ? '#1D4ED8' : '#0F2E5C'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Cơ cấu theo nhóm giải pháp', 'Projects by Category')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(lang, 'Top danh mục chiếm tỷ trọng cao trong hệ sinh thái', 'Leading product categories')}
            </p>
          </div>
          <div className="space-y-3">
            {categoryChartData.map((item) => {
              const pct = Math.round((item.count / Math.max(1, activeProjects.length)) * 100);
              return (
                <div key={item.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {item.name}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {item.count} · {pct}%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-700 dark:bg-blue-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom Operational Lists */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Priority Projects */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Dự án ưu tiên theo dõi', 'Pinned Priority Projects')}
            </h2>
            <button
              onClick={() => onNavigate('projects')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {tr(lang, 'Tất cả dự án', 'View all')}
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {favoriteProjects.map((project) => (
              <button
                key={project.id}
                onClick={() => onOpenProject(project)}
                className="w-full px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-center justify-between gap-4 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                    <span className="truncate">{project.name}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    <span className="font-mono">{project.code}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{project.category}</span>
                    <span aria-hidden="true"> · </span>
                    <span className={LIFECYCLE_LABELS[project.status].tone}>
                      {LIFECYCLE_LABELS[project.status][lang]}
                    </span>
                  </p>
                </div>
                <span className="font-mono text-xs font-medium tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                  {project.progress}%
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Recent Audit Activity */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Nhật ký hoạt động gần đây', 'Recent Audit Activity')}
            </h2>
            <button
              onClick={() => onNavigate('audit')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {tr(lang, 'Mở nhật ký', 'Full log')}
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {store.auditLogs.slice(0, 5).map((log) => (
              <div key={log.id} className="px-5 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm text-slate-800 dark:text-slate-200 leading-snug">
                    <span className="font-medium">{log.resourceName}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="text-slate-600 dark:text-slate-400">{log.detail}</span>
                  </p>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {formatDateTime(log.timestamp, lang)}
                  <span aria-hidden="true"> · </span>
                  {log.actor}
                  {log.simulated ? ` · ${tr(lang, 'Mô phỏng', 'Simulated')}` : ''}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

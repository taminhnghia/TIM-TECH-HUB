import React, { useEffect, useMemo, useState } from 'react';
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
  Sparkles,
  Activity,
} from 'lucide-react';
import type { HubStore, Lang, ModuleId, Project } from '../types.ts';
import { apiRequest, fetchAdaptersStatus, type ExternalAdapterStatus } from '../api.ts';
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
  const [quickIdea, setQuickIdea] = useState('');
  const [adapters, setAdapters] = useState<ExternalAdapterStatus[]>([]);
  const [v3Summary, setV3Summary] = useState<{
    buckets: {
      running: number;
      needsApproval: number;
      failedOrBlocked: number;
      manualHandoff: number;
      verifiedOrCompleted: number;
    };
    metrics: { status: string; note: string };
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetchAdaptersStatus()
      .then((res) => {
        if (active) setAdapters(res.adapters);
      })
      .catch(() => {
        // Silent fallback on Overview if endpoint temporarily unavailable
      });
    apiRequest<{
      buckets: {
        running: number;
        needsApproval: number;
        failedOrBlocked: number;
        manualHandoff: number;
        verifiedOrCompleted: number;
      };
      metrics: { status: string; note: string };
    }>('/api/v3/customer-zero/summary')
      .then((res) => {
        if (active) setV3Summary(res);
      })
      .catch(() => {
        // Silent fallback
      });
    return () => {
      active = false;
    };
  }, []);

  const adapterSummary = useMemo(() => {
    const counts = { connected: 0, configured: 0, manual: 0, error: 0, missing: 0 };
    for (const a of adapters) {
      if (a.state === 'CONNECTED') counts.connected++;
      else if (a.state === 'CONFIGURED') counts.configured++;
      else if (a.state === 'MANUAL_HANDOFF') counts.manual++;
      else if (a.state === 'ERROR') counts.error++;
      else counts.missing++;
    }
    return counts;
  }, [adapters]);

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
      .slice(0, 5);
  }, [activeProjects]);

  const favoriteProjects = useMemo(
    () => activeProjects.filter((p) => p.favorite).slice(0, 4),
    [activeProjects]
  );

  const handleQuickLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (quickIdea.trim()) {
      try {
        sessionStorage.setItem('tim-factory-draft', quickIdea.trim());
      } catch {
        // ignore
      }
    }
    onNavigate('factory');
  };

  return (
    <div className="space-y-3">
      {/* Compact Executive Command Banner + One Command Quick Launch */}
      <section className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0B1E3B]">
        <img
          src="/src/assets/images/tim_og_thumbnail_1798277168545.jpg"
          alt="TIM TECH HUB thumbnail"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0B1E3B]/95 via-[#0B1E3B]/80 to-[#0B1E3B]/45"
        />
        <div className="relative px-4 py-3.5 sm:px-5 sm:py-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/logo.svg"
                alt="TIM TECH HUB"
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl border border-white/20 shadow-lg shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-blue-200 truncate">
                  {tr(
                    lang,
                    `Chế độ trải nghiệm · ${store.factoryAgents.length} tác nhân AI · 100+ phân hệ · Chưa bật vận hành thật`,
                    `Experience Mode · ${store.factoryAgents.length} AI Agents · 100+ modules · Production Locked`
                  )}
                </p>
                <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-white">
                  {tr(
                    lang,
                    'TIM TECH HUB V3.0 · Customer Zero',
                    'TIM TECH HUB V3.0 · Customer Zero'
                  )}
                </h1>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 overflow-x-auto">
              <button
                onClick={onNewProject}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {tr(lang, 'Dự án mới', 'New Project')}
              </button>
              <button
                onClick={() => onNavigate('drive_registry')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {tr(lang, 'Kho Drive', 'Drive Registry')}
              </button>
              <button
                onClick={() => onNavigate('wizard')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300/30 bg-blue-600/85 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {tr(lang, 'Thiết lập hệ thống', 'System Setup')}
              </button>
            </div>
          </div>

          {/* Inline One Command Prompt Bar */}
          <form onSubmit={handleQuickLaunch} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-blue-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={quickIdea}
                onChange={(e) => setQuickIdea(e.target.value)}
                placeholder={tr(
                  lang,
                  'Bạn muốn xây dựng/vận hành dự án gì? Nhập yêu cầu để tạo Blueprint & trình GATE 01...',
                  'What project do you want to build or operate? Enter a command for Blueprint & GATE 01...'
                )}
                className="w-full rounded-lg border border-white/20 bg-white/10 pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-300 focus:outline-none focus:border-blue-300 focus:bg-white/15"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5" />
              {tr(lang, 'Khởi chạy Factory', 'Launch Factory')}
            </button>
          </form>

          {/* V3.0 Customer Zero 5-Pillar Navigation Strip */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
            {(
              [
                { id: 'overview', vi: 'Tổng quan', en: 'Overview' },
                { id: 'projects', vi: 'Dự án', en: 'Projects' },
                { id: 'workflows', vi: 'Công việc AI', en: 'AI Work' },
                { id: 'socivi', vi: 'Nội dung & truyền thông', en: 'Content & Social' },
                { id: 'security', vi: 'Cấu hình quản trị', en: 'Governance' },
              ] as Array<{ id: ModuleId; vi: string; en: string }>
            ).map((pillar) => (
              <button
                key={pillar.id}
                onClick={() => onNavigate(pillar.id)}
                className="rounded-md border border-white/15 bg-white/10 hover:bg-white/20 px-2.5 py-1 text-white/95 font-medium transition-colors cursor-pointer"
              >
                {tr(lang, pillar.vi, pillar.en)}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* V3.0 Real Computed Workflow Buckets (Zero fabricated KPIs) */}
      {v3Summary && (
        <section className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          <button
            onClick={() => onNavigate('workflows')}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 hover:border-blue-400/60 cursor-pointer"
          >
            <span className="text-[10px] text-slate-500 block">{tr(lang, 'Đang chạy', 'Running')}</span>
            <span className="text-lg font-semibold tabular-nums text-blue-700 dark:text-blue-400">{v3Summary.buckets.running}</span>
          </button>
          <button
            onClick={() => onNavigate('approvals')}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 hover:border-amber-400/60 cursor-pointer"
          >
            <span className="text-[10px] text-slate-500 block">{tr(lang, 'Chờ quyết định', 'Needs Approval')}</span>
            <span className="text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-400">{v3Summary.buckets.needsApproval}</span>
          </button>
          <button
            onClick={() => onNavigate('workflows')}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 hover:border-slate-400/60 cursor-pointer"
          >
            <span className="text-[10px] text-slate-500 block">{tr(lang, 'Bàn giao thủ công', 'Manual Handoff')}</span>
            <span className="text-lg font-semibold tabular-nums text-slate-900 dark:text-white">{v3Summary.buckets.manualHandoff}</span>
          </button>
          <button
            onClick={() => onNavigate('workflows')}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 hover:border-rose-400/60 cursor-pointer"
          >
            <span className="text-[10px] text-slate-500 block">{tr(lang, 'Lỗi / Bị chặn', 'Failed / Blocked')}</span>
            <span className="text-lg font-semibold tabular-nums text-rose-700 dark:text-rose-400">{v3Summary.buckets.failedOrBlocked}</span>
          </button>
          <button
            onClick={() => onNavigate('workflows')}
            className="col-span-2 sm:col-span-1 text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 hover:border-emerald-400/60 cursor-pointer"
          >
            <span className="text-[10px] text-slate-500 block">{tr(lang, 'Đã xác minh', 'Verified')}</span>
            <span className="text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{v3Summary.buckets.verifiedOrCompleted}</span>
          </button>
        </section>
      )}

      {/* Compact Primary KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <button
          onClick={() => onNavigate('projects')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 hover:border-blue-400/60 dark:hover:border-blue-500/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">{tr(lang, 'Dự án quản trị', 'Active Projects')}</span>
            <FolderKanban className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white leading-tight">
            {activeProjects.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
            {recycleCount > 0
              ? tr(lang, `${recycleCount} trong thùng rác`, `${recycleCount} in recycle`)
              : tr(lang, 'Thùng rác trống', 'Recycle empty')}
          </p>
        </button>

        <button
          onClick={() => onNavigate('services')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 hover:border-blue-400/60 dark:hover:border-blue-500/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">{tr(lang, 'Chưa kết nối', 'Unconnected')}</span>
            <Unplug className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white leading-tight">
            {unconnectedServices}
            <span className="text-sm font-normal text-slate-400">/{store.services.length}</span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {geminiConfigured
              ? tr(lang, 'Gemini API sẵn sàng', 'Gemini API ready')
              : tr(lang, 'Chờ OAuth / API', 'Awaiting grants')}
          </p>
        </button>

        <button
          onClick={() => onNavigate('approvals')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 hover:border-blue-400/60 dark:hover:border-blue-500/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">{tr(lang, 'Chờ phê duyệt', 'Pending Approvals')}</span>
            <ShieldAlert className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white leading-tight">
            {pendingApprovals.length}
          </p>
          <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400 tabular-nums truncate">
            {pendingApprovals.filter((a) => a.riskLevel === 'critical').length > 0
              ? tr(lang, 'Có rủi ro cao', 'Critical pending')
              : tr(lang, 'Cổng rủi ro ổn định', 'Gates nominal')}
          </p>
        </button>

        <button
          onClick={() => onNavigate('readiness')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 hover:border-blue-400/60 dark:hover:border-blue-500/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">{tr(lang, 'Sẵn sàng TB', 'Avg Readiness')}</span>
            <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
              {missingEnvCount} env
            </span>
          </div>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white leading-tight">
            {avgReadiness}%
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
            {tr(lang, `${missingEnvCount} biến chưa đặt`, `${missingEnvCount} missing envs`)}
          </p>
        </button>
      </section>

      {/* Honest 6-State Adapter Summary Badge Strip */}
      {adapters.length > 0 && (
        <button
          onClick={() => onNavigate('services')}
          className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:border-blue-400/60 dark:hover:border-blue-500/60 transition-colors cursor-pointer"
        >
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 font-sans font-semibold text-slate-900 dark:text-white mr-1">
              <Activity className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              {tr(lang, 'Adapter thực tế:', 'Live Adapters:')}
            </span>
            <span className="rounded border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300 px-2 py-0.5">
              CONNECTED {adapterSummary.connected}
            </span>
            <span className="rounded border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300 px-2 py-0.5">
              CONFIGURED {adapterSummary.configured}
            </span>
            <span className="rounded border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300 px-2 py-0.5">
              MANUAL_HANDOFF {adapterSummary.manual}
            </span>
            {adapterSummary.error > 0 && (
              <span className="rounded border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300 px-2 py-0.5">
                ERROR {adapterSummary.error}
              </span>
            )}
            <span className="rounded border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 px-2 py-0.5">
              NOT_CONFIGURED {adapterSummary.missing}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 shrink-0">
            {tr(lang, 'Mở & Probe', 'Inspect & Probe')}
            <ArrowRight className="w-3 h-3" />
          </span>
        </button>
      )}

      {/* Compact Analytics Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Phân bổ vòng đời dự án', 'Project Lifecycle Distribution')}
            </h2>
            <button
              onClick={() => onNavigate('projects')}
              className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {tr(lang, 'Xem Kanban', 'Open Kanban')}
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={lifecycleChartData} margin={{ top: 6, right: 6, left: -26, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: '#64748B' }}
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
                    fontSize: 11,
                  }}
                />
                <Bar dataKey="count" radius={[5, 5, 0, 0]} maxBarSize={36}>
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

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <h2 className="text-xs font-semibold text-slate-900 dark:text-white mb-2.5">
            {tr(lang, 'Cơ cấu theo nhóm giải pháp', 'Projects by Category')}
          </h2>
          <div className="space-y-2">
            {categoryChartData.map((item) => {
              const pct = Math.round((item.count / Math.max(1, activeProjects.length)) * 100);
              return (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                      {item.name}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0 ml-2">
                      {item.count} · {pct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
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

      {/* Compact Bottom Operational Lists */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
        {/* Priority Projects */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Dự án ưu tiên', 'Priority Projects')}
            </h2>
            <button
              onClick={() => onNavigate('projects')}
              className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {tr(lang, 'Tất cả', 'View all')}
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {favoriteProjects.map((project) => (
              <button
                key={project.id}
                onClick={() => onOpenProject(project)}
                className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                    {project.name}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    <span className="font-mono">{project.code}</span>
                    <span aria-hidden="true"> · </span>
                    <span className={LIFECYCLE_LABELS[project.status].tone}>
                      {LIFECYCLE_LABELS[project.status][lang]}
                    </span>
                  </p>
                </div>
                <span className="font-mono text-[11px] font-medium tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                  {project.progress}%
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Recent Audit Activity */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Hoạt động gần đây', 'Recent Activity')}
            </h2>
            <button
              onClick={() => onNavigate('audit')}
              className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {tr(lang, 'Nhật ký', 'Full log')}
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {store.auditLogs.slice(0, 4).map((log) => (
              <div key={log.id} className="px-3.5 py-2">
                <p className="text-xs text-slate-800 dark:text-slate-200 truncate">
                  <span className="font-medium">{log.resourceName}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="text-slate-600 dark:text-slate-400">{log.detail}</span>
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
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

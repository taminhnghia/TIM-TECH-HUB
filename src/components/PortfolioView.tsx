import React, { useEffect, useMemo, useState } from 'react';
import {
  FolderGit2,
  GitBranch,
  Globe,
  ScanSearch,
  Layers3,
  SlidersHorizontal,
  RefreshCw,
  Search,
  Check,
  X,
  Loader2,
  Plus,
} from 'lucide-react';
import type {
  HubStore,
  Lang,
  Project,
  ProjectClassification,
  RoleId,
} from '../types.ts';
import { CLASSIFICATION_LABELS, LIFECYCLE_LABELS, formatDateTime, tr } from '../i18n.ts';
import { apiRequest } from '../api.ts';

interface PortfolioViewProps {
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onOpenProject: (project: Project) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

type PortfolioTab = 'master' | 'github' | 'vercel' | 'audit' | 'batch' | 'master_setup';

interface MasterSetupResponse {
  totalProjects: number;
  needsReviewCount: number;
  sharedServices: Array<{ serviceId: string; name: string; status: string; projectCodes: string[]; missingEnvCount: number }>;
  dedicatedServices: Array<{ serviceId: string; name: string; status: string; projectCodes: string[]; missingEnvCount: number }>;
}

export const PortfolioView: React.FC<PortfolioViewProps> = ({
  store,
  lang,
  role,
  onRefresh,
  onOpenProject,
  onNotify,
}) => {
  const [tab, setTab] = useState<PortfolioTab>('master');
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [classFilter, setClassFilter] = useState<'all' | ProjectClassification>('all');
  const [reviewOnly, setReviewOnly] = useState(false);

  // Groups
  const [newGroupName, setNewGroupName] = useState('');

  // GitHub Discovery
  const [ghOwner, setGhOwner] = useState(store.discoverySync.github.owner || 'taminhnghia');
  const [syncingGh, setSyncingGh] = useState(false);
  const [mappingBusy, setMappingBusy] = useState(false);

  // Vercel Discovery
  const [syncingVercel, setSyncingVercel] = useState(false);

  // AI Portfolio Audit
  const activeProjects = useMemo(() => store.projects.filter((p) => !p.isDeleted), [store.projects]);
  const [auditProjectId, setAuditProjectId] = useState(activeProjects[0]?.id || '');
  const [auditing, setAuditing] = useState(false);

  // Batch Development
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchTitle, setBatchTitle] = useState('');
  const [maxConcurrency, setMaxConcurrency] = useState(2);
  const [budgetPerProject, setBudgetPerProject] = useState(20);

  // Master Production Setup
  const [masterSetup, setMasterSetup] = useState<MasterSetupResponse | null>(null);

  useEffect(() => {
    if (tab === 'master_setup') {
      apiRequest<MasterSetupResponse>('/api/portfolio/master-setup')
        .then(setMasterSetup)
        .catch(() => {});
    }
  }, [tab, store.projects.length]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProjects.filter((p) => {
      if (groupFilter !== 'all' && p.groupId !== groupFilter) return false;
      if (classFilter !== 'all' && (p.classification || 'needs_review') !== classFilter) return false;
      if (reviewOnly && p.status !== 'NEEDS_REVIEW' && p.classification !== 'needs_review') return false;
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [activeProjects, groupFilter, classFilter, reviewOnly, search]);

  const needsReviewCount = useMemo(
    () => activeProjects.filter((p) => p.status === 'NEEDS_REVIEW' || p.classification === 'needs_review').length,
    [activeProjects]
  );

  const handleSyncMaster44 = async () => {
    try {
      const res = await apiRequest<{ added: number; total: number }>('/api/portfolio/sync-master-44', {
        method: 'POST',
      });
      await onRefresh();
      onNotify(
        tr(
          lang,
          `Đồng bộ idempotent hoàn tất: +${res.added} hồ sơ mới (tổng ${res.total}). Không ghi đè dữ liệu đã sửa.`,
          `Idempotent sync complete: +${res.added} added (${res.total} total). User edits preserved.`
        )
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Sync failed', 'error');
    }
  };

  const handleClassify = async (projectId: string, patch: { classification?: ProjectClassification; groupId?: string }) => {
    try {
      await apiRequest(`/api/portfolio/projects/${projectId}/classify`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await onRefresh();
      onNotify(tr(lang, 'Đã cập nhật phân loại dự án.', 'Classification updated.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    try {
      await apiRequest('/api/portfolio/groups', {
        method: 'POST',
        body: JSON.stringify({ name: newGroupName.trim() }),
      });
      setNewGroupName('');
      await onRefresh();
      onNotify(tr(lang, 'Đã tạo nhóm dự án mới.', 'Project group created.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Create failed', 'error');
    }
  };

  const handleGithubDiscover = async () => {
    setSyncingGh(true);
    try {
      const res = await apiRequest<{ sync: { lastMessage: string } }>('/api/portfolio/github/discover', {
        method: 'POST',
        body: JSON.stringify({ owner: ghOwner.trim() || 'taminhnghia' }),
      });
      await onRefresh();
      onNotify(res.sync.lastMessage);
    } catch (err) {
      await onRefresh();
      onNotify(err instanceof Error ? err.message : 'GitHub discovery failed', 'error');
    } finally {
      setSyncingGh(false);
    }
  };

  const handleAutoMap = async () => {
    setMappingBusy(true);
    try {
      const res = await apiRequest<{ created: number }>('/api/portfolio/auto-map', { method: 'POST' });
      await onRefresh();
      onNotify(tr(lang, `Đã đề xuất ${res.created} liên kết repository mới.`, `Proposed ${res.created} new repository links.`));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Auto-map failed', 'error');
    } finally {
      setMappingBusy(false);
    }
  };

  const handleLinkDecision = async (linkId: string, status: 'verified' | 'rejected') => {
    try {
      await apiRequest(`/api/portfolio/links/${linkId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      await onRefresh();
      onNotify(status === 'verified' ? tr(lang, 'Đã xác minh liên kết repo.', 'Repository link verified.') : tr(lang, 'Đã từ chối đề xuất liên kết.', 'Link suggestion rejected.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Decision failed', 'error');
    }
  };

  const handleVercelDiscover = async () => {
    setSyncingVercel(true);
    try {
      const res = await apiRequest<{ connected: boolean; sync: { lastMessage: string } }>('/api/portfolio/vercel/discover', {
        method: 'POST',
      });
      await onRefresh();
      onNotify(res.sync.lastMessage, res.connected ? 'info' : 'error');
    } catch (err) {
      await onRefresh();
      onNotify(err instanceof Error ? err.message : 'Vercel discovery failed', 'error');
    } finally {
      setSyncingVercel(false);
    }
  };

  const handleRunAudit = async () => {
    if (!auditProjectId) return;
    setAuditing(true);
    try {
      await apiRequest('/api/portfolio/audit', {
        method: 'POST',
        body: JSON.stringify({ projectId: auditProjectId }),
      });
      await onRefresh();
      onNotify(tr(lang, 'Đã hoàn tất AI Portfolio Audit dựa trên bằng chứng thực tế.', 'Completed evidence-based AI Portfolio Audit.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Audit failed', 'error');
    } finally {
      setAuditing(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreateBatchPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIds.length) {
      onNotify(tr(lang, 'Hãy chọn ít nhất 1 dự án trước khi lập kế hoạch.', 'Select at least 1 project first.'), 'error');
      return;
    }
    try {
      await apiRequest('/api/portfolio/batch-plan', {
        method: 'POST',
        body: JSON.stringify({
          title: batchTitle.trim() || `Kế hoạch Batch (${selectedIds.length} dự án)`,
          projectIds: selectedIds,
          maxConcurrency,
          budgetPerProjectUsd: budgetPerProject,
        }),
      });
      setBatchTitle('');
      setSelectedIds([]);
      await onRefresh();
      onNotify(tr(lang, 'Đã tạo kế hoạch phát triển hàng loạt (chờ Chủ sở hữu phê duyệt).', 'Batch development plan created (awaiting Owner approval).'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const handleBatchDecision = async (planId: string, decision: 'approved_queued' | 'paused' | 'cancelled') => {
    try {
      await apiRequest(`/api/portfolio/batch-plan/${planId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await onRefresh();
      onNotify(tr(lang, `Đã cập nhật kế hoạch batch: ${decision}.`, `Batch plan updated: ${decision}.`));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Blocked', 'error');
    }
  };

  const tabs: Array<{ id: PortfolioTab; labelVi: string; labelEn: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'master', labelVi: `Master 44 (${activeProjects.length})`, labelEn: `Master 44 (${activeProjects.length})`, icon: FolderGit2 },
    { id: 'github', labelVi: `GitHub (${store.repositories.length})`, labelEn: `GitHub (${store.repositories.length})`, icon: GitBranch },
    { id: 'vercel', labelVi: `Vercel (${store.deployments.length})`, labelEn: `Vercel (${store.deployments.length})`, icon: Globe },
    { id: 'audit', labelVi: `AI Audit (${store.portfolioAudits.length})`, labelEn: `AI Audit (${store.portfolioAudits.length})`, icon: ScanSearch },
    { id: 'batch', labelVi: `Batch Plan (${store.batchPlans.length})`, labelEn: `Batch Plan (${store.batchPlans.length})`, icon: Layers3 },
    { id: 'master_setup', labelVi: 'Master Setup', labelEn: 'Master Setup', icon: SlidersHorizontal },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {tr(lang, 'Master Project Portfolio (TIM001–TIM044)', 'Master Project Portfolio (TIM001–TIM044)')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {activeProjects.length} {tr(lang, 'hồ sơ', 'profiles')} · {needsReviewCount} {tr(lang, 'cần rà soát', 'needs review')} · {store.repositories.length} GitHub repos · {store.projectRepositoryLinks.length} {tr(lang, 'liên kết', 'links')} · {store.deployments.length} Vercel deployments
          </p>
        </div>
        <button
          onClick={handleSyncMaster44}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {tr(lang, 'Kiểm tra Idempotent TIM001–044', 'Verify Idempotent TIM001–044')}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-800 w-fit">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {lang === 'vi' ? t.labelVi : t.labelEn}
            </button>
          );
        })}
      </div>

      {/* TAB 1: MASTER 44 */}
      {tab === 'master' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(lang, 'Tìm TIM001–TIM044...', 'Search TIM001–TIM044...')}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            >
              <option value="all">{tr(lang, 'Tất cả nhóm', 'All groups')}</option>
              {store.projectGroups.map((g) => (
                <option key={g.id} value={g.id}>{lang === 'vi' ? g.name : g.nameEn}</option>
              ))}
            </select>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value as 'all' | ProjectClassification)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            >
              <option value="all">{tr(lang, 'Tất cả phân loại (11)', 'All classifications (11)')}</option>
              {(Object.keys(CLASSIFICATION_LABELS) as ProjectClassification[]).map((k) => (
                <option key={k} value={k}>{CLASSIFICATION_LABELS[k][lang]}</option>
              ))}
            </select>
            <button
              onClick={() => setReviewOnly((v) => !v)}
              className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                reviewOnly
                  ? 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              {tr(lang, `Chỉ NEEDS_REVIEW (${needsReviewCount})`, `NEEDS_REVIEW only (${needsReviewCount})`)}
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[880px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4 w-24">{tr(lang, 'Mã', 'Code')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Tên dự án', 'Project')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Phân loại', 'Classification')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Nhóm', 'Group')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Vòng đời', 'Lifecycle')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Repo liên kết', 'Linked Repos')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Chi tiết', 'Open')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProjects.map((p) => {
                  const linkCount = store.projectRepositoryLinks.filter((l) => l.projectId === p.id && l.status !== 'rejected').length;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-white">{p.code}</td>
                      <td className="py-2.5 px-3 max-w-[240px]">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">{p.name}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{p.description}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={p.classification || 'needs_review'}
                          disabled={role === 'viewer'}
                          onChange={(e) => handleClassify(p.id, { classification: e.target.value as ProjectClassification })}
                          className="rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-[11px]"
                        >
                          {(Object.keys(CLASSIFICATION_LABELS) as ProjectClassification[]).map((k) => (
                            <option key={k} value={k} className="text-slate-900 bg-white dark:text-white dark:bg-slate-900">
                              {CLASSIFICATION_LABELS[k][lang]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={p.groupId || ''}
                          disabled={role === 'viewer'}
                          onChange={(e) => handleClassify(p.id, { groupId: e.target.value })}
                          className="rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-[11px] max-w-[160px]"
                        >
                          <option value="" className="text-slate-900 bg-white">—</option>
                          {store.projectGroups.map((g) => (
                            <option key={g.id} value={g.id} className="text-slate-900 bg-white dark:text-white dark:bg-slate-900">
                              {lang === 'vi' ? g.name : g.nameEn}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className={`py-2.5 px-3 font-medium ${LIFECYCLE_LABELS[p.status]?.tone || 'text-slate-600'}`}>
                        {LIFECYCLE_LABELS[p.status]?.[lang] || p.status}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {linkCount}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button onClick={() => onOpenProject(p)} className="text-blue-700 dark:text-blue-400 hover:underline font-medium cursor-pointer">
                          360°
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form onSubmit={handleCreateGroup} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {tr(lang, 'Thêm nhóm dự án (project_groups):', 'Add project group:')}
            </span>
            <input
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder={tr(lang, 'Ví dụ: Gaming & Labs...', 'e.g. Gaming & Labs...')}
              className="flex-1 min-w-[200px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
            <button type="submit" disabled={role === 'viewer'} className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> {tr(lang, 'Tạo nhóm', 'Add Group')}
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: GITHUB AUTO DISCOVERY */}
      {tab === 'github' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr(lang, 'GitHub Auto Discovery & Phân trang không giới hạn', 'GitHub Auto Discovery (Paginated, Uncapped)')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {store.discoverySync.github.lastMessage}
                </p>
                {store.discoverySync.github.lastSyncedAt && (
                  <p className="text-[11px] font-mono text-slate-400 mt-1">
                    {tr(lang, 'Lần đồng bộ cuối:', 'Last sync:')} {formatDateTime(store.discoverySync.github.lastSyncedAt, lang)} · scope: {store.discoverySync.github.scope} · +{store.discoverySync.github.added} / ~{store.discoverySync.github.updated} / ={store.discoverySync.github.unchanged}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <input
                  value={ghOwner}
                  onChange={(e) => setGhOwner(e.target.value)}
                  className="w-36 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-mono"
                />
                <button
                  onClick={handleGithubDiscover}
                  disabled={syncingGh || role === 'viewer'}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
                >
                  {syncingGh ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  {tr(lang, 'Đồng bộ GitHub', 'Discover GitHub')}
                </button>
                <button
                  onClick={handleAutoMap}
                  disabled={mappingBusy || store.repositories.length === 0}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  {tr(lang, 'Đề xuất ánh xạ', 'Run Auto-Map')}
                </button>
              </div>
            </div>
          </div>

          {store.projectRepositoryLinks.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  {tr(lang, 'Đề xuất liên kết Project ↔ Repository (chỉ gắn nhãn, không xóa/merge repo)', 'Suggested Project ↔ Repository Links')}
                </h3>
              </div>
              <table className="w-full text-left text-xs min-w-[760px]">
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {store.projectRepositoryLinks.slice(0, 40).map((l) => {
                    const prj = store.projects.find((p) => p.id === l.projectId);
                    const repo = store.repositories.find((r) => r.id === l.repositoryId);
                    return (
                      <tr key={l.id}>
                        <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-white">{prj?.code} · {prj?.name}</td>
                        <td className="py-2.5 px-3 font-mono text-blue-700 dark:text-blue-400">{repo?.name || l.repositoryId}</td>
                        <td className="py-2.5 px-3 text-slate-500 max-w-xs">{l.reason}</td>
                        <td className="py-2.5 px-3 font-mono">{l.confidence}% · {l.status}</td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {l.status !== 'verified' && (
                            <button onClick={() => handleLinkDecision(l.id, 'verified')} className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 mr-3 hover:underline cursor-pointer">
                              <Check className="w-3.5 h-3.5" /> {tr(lang, 'Xác minh', 'Verify')}
                            </button>
                          )}
                          {l.status !== 'rejected' && (
                            <button onClick={() => handleLinkDecision(l.id, 'rejected')} className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 hover:underline cursor-pointer">
                              <X className="w-3.5 h-3.5" /> {tr(lang, 'Loại', 'Reject')}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[740px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4">Repository</th>
                  <th className="py-3 px-3">{tr(lang, 'Ngôn ngữ', 'Language')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Nhánh', 'Branch')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Phạm vi', 'Visibility')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Cập nhật', 'Updated')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {store.repositories.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                      {tr(lang, 'Chưa tải danh sách repository. Nhấn "Đồng bộ GitHub" để quét từ API thực tế.', 'No repositories synced yet. Click "Discover GitHub" to fetch live from GitHub API.')}
                    </td>
                  </tr>
                ) : (
                  store.repositories.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-4">
                        <a href={r.url} target="_blank" rel="noreferrer" className="font-mono font-medium text-blue-700 dark:text-blue-400 hover:underline">
                          {r.fullName}
                        </a>
                        {r.description && <p className="text-[11px] text-slate-500 truncate max-w-md">{r.description}</p>}
                      </td>
                      <td className="py-2.5 px-3">{r.language}</td>
                      <td className="py-2.5 px-3 font-mono">{r.defaultBranch}</td>
                      <td className="py-2.5 px-3 capitalize">{r.visibility}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                        {formatDateTime(r.updatedAt, lang)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: VERCEL AUTO DISCOVERY */}
      {tab === 'vercel' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr(lang, 'Vercel Auto Discovery (Chỉ đọc tên biến môi trường)', 'Vercel Auto Discovery (Env Names Only)')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{store.discoverySync.vercel.lastMessage}</p>
            </div>
            <button
              onClick={handleVercelDiscover}
              disabled={syncingVercel || role === 'viewer'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shrink-0 disabled:opacity-50 cursor-pointer"
            >
              {syncingVercel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              {tr(lang, 'Đồng bộ Vercel', 'Discover Vercel')}
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[700px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4">Vercel Project</th>
                  <th className="py-3 px-3">GitHub Repo</th>
                  <th className="py-3 px-3">{tr(lang, 'Trạng thái', 'Status')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Tên biến Env', 'Env Names')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {store.deployments.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 px-4 text-center text-slate-500">
                      {tr(lang, 'Chưa kết nối Vercel API (VERCEL_TOKEN chưa cấu hình trên máy chủ). Không giả lập deployment.', 'Vercel API not connected. No fake deployments shown.')}
                    </td>
                  </tr>
                ) : (
                  store.deployments.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2.5 px-4 font-semibold">{d.vercelProjectName}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-500">{d.repositoryFullName || '—'}</td>
                      <td className="py-2.5 px-3 uppercase font-mono">{d.status}</td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">{d.envVarNames.join(', ') || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: EVIDENCE-BASED AI PORTFOLIO AUDIT */}
      {tab === 'audit' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center gap-3">
            <select
              value={auditProjectId}
              onChange={(e) => setAuditProjectId(e.target.value)}
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>{p.code} — {p.name} ({LIFECYCLE_LABELS[p.status]?.[lang] || p.status})</option>
              ))}
            </select>
            <button
              onClick={handleRunAudit}
              disabled={auditing || role === 'viewer'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white shrink-0 disabled:opacity-50 cursor-pointer"
            >
              {auditing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanSearch className="w-3.5 h-3.5" />}
              {tr(lang, 'Chạy AI Audit theo bằng chứng', 'Run Evidence-Based Audit')}
            </button>
          </div>

          <div className="space-y-4">
            {store.portfolioAudits.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
                {tr(lang, 'Chọn một dự án ở trên để Gemini kiểm toán 14 tiêu chí chỉ dựa trên bằng chứng thực tế (không tạo phần trăm tiến độ giả).', 'Select a project above to run a 14-point evidence-only audit (zero fake percentages).')}
              </div>
            ) : (
              store.portfolioAudits.map((rep) => {
                const prj = store.projects.find((p) => p.id === rep.projectId);
                return (
                  <div key={rep.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
                    <div>
                      <p className="font-mono text-[11px] text-blue-700 dark:text-blue-400">
                        {prj?.code} · {rep.modelUsed} · {formatDateTime(rep.auditedAt, lang)}
                      </p>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">{prj?.name || rep.projectId}</h3>
                      <p className="text-slate-600 dark:text-slate-300 mt-1">{rep.evidenceSummary}</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                      {[
                        ['Phiên bản hiện tại', rep.currentVersion],
                        ['Tính năng đã triển khai', rep.implementedFeatures],
                        ['Tính năng còn thiếu', rep.missingFeatures],
                        ['Lỗi kỹ thuật', rep.technicalIssues],
                        ['UI/UX', rep.uiUxStatus],
                        ['Database', rep.databaseStatus],
                        ['Authentication', rep.authStatus],
                        ['Payment', rep.paymentStatus],
                        ['Email', rep.emailStatus],
                        ['Domain', rep.domainStatus],
                        ['Security', rep.securityStatus],
                        ['Performance', rep.performanceStatus],
                        ['Production Readiness', rep.productionReadiness],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5 border border-slate-100 dark:border-slate-800">
                          <p className="font-semibold text-slate-900 dark:text-white">{label}</p>
                          <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">{value}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 5: BATCH PROJECT DEVELOPMENT */}
      {tab === 'batch' && (
        <div className="space-y-5">
          <form onSubmit={handleCreateBatchPlan} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr(lang, `Lập kế hoạch phát triển hàng loạt (${selectedIds.length} đã chọn)`, `Batch Development Planner (${selectedIds.length} selected)`)}
              </h2>
              <div className="flex gap-2">
                <button type="button" onClick={() => setSelectedIds(activeProjects.map((p) => p.id))} className="text-xs text-blue-700 dark:text-blue-400 hover:underline cursor-pointer">
                  {tr(lang, `Chọn cả ${activeProjects.length}`, `Select all ${activeProjects.length}`)}
                </button>
                <button type="button" onClick={() => setSelectedIds([])} className="text-xs text-slate-500 hover:underline cursor-pointer">
                  {tr(lang, 'Bỏ chọn', 'Clear')}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input value={batchTitle} onChange={(e) => setBatchTitle(e.target.value)} placeholder={tr(lang, 'Tên kế hoạch batch...', 'Batch plan title...')} className="md:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs" />
              <input type="number" min={1} max={5} value={maxConcurrency} onChange={(e) => setMaxConcurrency(Number(e.target.value))} title="Max concurrency" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono" />
              <input type="number" min={0} value={budgetPerProject} onChange={(e) => setBudgetPerProject(Number(e.target.value))} title="Budget per project USD" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono" />
            </div>
            <div className="max-h-48 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              {activeProjects.map((p) => {
                const checked = selectedIds.includes(p.id);
                return (
                  <label key={p.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                    <input type="checkbox" checked={checked} onChange={() => toggleSelect(p.id)} />
                    <span className="font-mono text-slate-500">{p.code}</span>
                    <span className="truncate text-slate-800 dark:text-slate-200">{p.name}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500">
                {tr(lang, 'Giới hạn song song (max 5). Không tự động triển khai khi chưa có chữ ký Owner.', 'Concurrency capped at 5. Never deploys automatically without Owner approval.')}
              </p>
              <button type="submit" disabled={role === 'viewer'} className="rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer">
                {tr(lang, 'Tạo kế hoạch chờ duyệt', 'Create Plan')}
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {store.batchPlans.map((plan) => (
              <div key={plan.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-mono text-slate-500">
                    {plan.projectIds.length} projects · maxConcurrency={plan.maxConcurrency} · cap=${plan.budgetCapUsd} · {plan.status}
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{plan.title}</h3>
                </div>
                <div className="flex gap-1.5">
                  <button onClick={() => handleBatchDecision(plan.id, 'approved_queued')} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-medium text-white cursor-pointer">
                    {tr(lang, 'Duyệt xếp hàng', 'Approve Queue')}
                  </button>
                  <button onClick={() => handleBatchDecision(plan.id, 'paused')} className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] cursor-pointer">
                    {tr(lang, 'Tạm dừng', 'Pause')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: MASTER PRODUCTION SETUP */}
      {tab === 'master_setup' && (
        <div className="space-y-5">
          {!masterSetup ? (
            <div className="text-xs text-slate-500">{tr(lang, 'Đang tổng hợp...', 'Aggregating portfolio services...')}</div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr(lang, 'Dịch vụ dùng chung toàn danh mục', 'Shared Services Across Portfolio')}
                </h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {masterSetup.sharedServices.map((s) => (
                    <div key={s.serviceId} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{s.name}</p>
                        <p className="text-[11px] font-mono text-slate-500">{s.projectCodes.slice(0, 8).join(', ')}{s.projectCodes.length > 8 ? ` +${s.projectCodes.length - 8}` : ''}</p>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">{s.status}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr(lang, 'Dịch vụ cần tách riêng từng dự án', 'Dedicated / Isolated Services')}
                </h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {masterSetup.dedicatedServices.map((s) => (
                    <div key={s.serviceId} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{s.name}</p>
                        <p className="text-[11px] font-mono text-slate-500">{s.projectCodes.join(', ')}</p>
                      </div>
                      <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400 shrink-0">
                        {s.missingEnvCount} env missing
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

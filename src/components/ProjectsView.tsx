import React, { useMemo, useRef, useState } from 'react';
import {
  LayoutGrid,
  List,
  Columns3,
  Clock,
  Network,
  Trash2,
  Plus,
  Search,
  Star,
  Download,
  Upload,
  RotateCcw,
  Copy,
  Pause,
  Play,
  Archive,
  AlertTriangle,
} from 'lucide-react';
import type {
  HubStore,
  Lang,
  LifecycleStatus,
  PriorityLevel,
  Project,
  ProjectViewMode,
  RelationshipType,
  RoleId,
} from '../types.ts';
import {
  LIFECYCLE_LABELS,
  LIFECYCLE_ORDER,
  PRIORITY_LABELS,
  formatCurrency,
  formatDateShort,
  tr,
} from '../i18n.ts';
import { apiRequest } from '../api.ts';

interface ProjectsViewProps {
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onOpenProject: (project: Project) => void;
  onNewProject: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

const KANBAN_COLUMNS: LifecycleStatus[] = [
  'IDEA',
  'PLANNING',
  'DEVELOPMENT',
  'EXPERIENCE',
  'INTEGRATION',
  'TESTING',
  'PRODUCTION',
  'PAUSED',
];

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  store,
  lang,
  role,
  onRefresh,
  onOpenProject,
  onNewProject,
  onNotify,
}) => {
  const [view, setView] = useState<ProjectViewMode>('grid');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'name' | 'progress' | 'budget' | 'updated'>('updated');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Ecosystem relationship creator state
  const [relSource, setRelSource] = useState('');
  const [relTarget, setRelTarget] = useState('');
  const [relType, setRelType] = useState<RelationshipType>('dependency');
  const [relLabel, setRelLabel] = useState('');

  // Permanent delete confirm state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const roleDef = store.roles.find((r) => r.id === role);
  const canMutate = Boolean(roleDef?.canMutateProjects);
  const canHardDelete = Boolean(roleDef?.canDeletePermanently);

  const categories = useMemo(() => {
    const set = new Set<string>();
    store.projects.forEach((p) => set.add(p.category));
    return Array.from(set).sort();
  }, [store.projects]);

  const activeProjects = useMemo(
    () => store.projects.filter((p) => !p.isDeleted),
    [store.projects]
  );

  const deletedProjects = useMemo(
    () => store.projects.filter((p) => p.isDeleted),
    [store.projects]
  );

  const filtered = useMemo(() => {
    const base = view === 'recycle' ? deletedProjects : activeProjects;
    const q = search.trim().toLowerCase();
    return base
      .filter((p) => {
        if (q) {
          const hit =
            p.name.toLowerCase().includes(q) ||
            p.code.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.tags.some((t) => t.toLowerCase().includes(q));
          if (!hit) return false;
        }
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
        if (priorityFilter !== 'all' && p.priority !== priorityFilter) return false;
        if (favoritesOnly && !p.favorite) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'progress') return b.progress - a.progress;
        if (sortBy === 'budget') return b.budgetUsd - a.budgetUsd;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [
    view,
    deletedProjects,
    activeProjects,
    search,
    statusFilter,
    categoryFilter,
    priorityFilter,
    favoritesOnly,
    sortBy,
  ]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulk = async (action: 'archive' | 'pause' | 'resume' | 'soft_delete' | 'restore') => {
    if (!selectedIds.length) return;
    try {
      await apiRequest('/api/projects/bulk', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedIds, action }),
      });
      setSelectedIds([]);
      await onRefresh();
      onNotify(tr(lang, 'Đã cập nhật hàng loạt và ghi audit log.', 'Bulk action applied and logged.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  const handleQuickAction = async (
    project: Project,
    action: 'favorite' | 'duplicate' | 'pause_resume' | 'soft_delete' | 'restore'
  ) => {
    try {
      if (action === 'favorite') {
        await apiRequest(`/api/projects/${project.id}`, {
          method: 'PUT',
          body: JSON.stringify({ favorite: !project.favorite }),
        });
      } else if (action === 'duplicate') {
        await apiRequest(`/api/projects/${project.id}/duplicate`, { method: 'POST' });
        onNotify(tr(lang, `Đã nhân bản ${project.name}.`, `Duplicated ${project.name}.`));
      } else if (action === 'pause_resume') {
        const nextStatus: LifecycleStatus =
          project.status === 'PAUSED' ? project.previousStatus || 'DEVELOPMENT' : 'PAUSED';
        await apiRequest(`/api/projects/${project.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            status: nextStatus,
            statusNote:
              nextStatus === 'PAUSED'
                ? 'Tạm dừng từ thao tác nhanh'
                : 'Tiếp tục dự án từ thao tác nhanh',
          }),
        });
      } else if (action === 'soft_delete') {
        await apiRequest(`/api/projects/${project.id}/soft-delete`, { method: 'POST' });
        onNotify(
          tr(
            lang,
            `Đã chuyển ${project.name} vào Thùng rác (tài nguyên bên ngoài không bị ảnh hưởng).`,
            `Moved ${project.name} to Recycle Bin (external resources untouched).`
          )
        );
      } else if (action === 'restore') {
        await apiRequest(`/api/projects/${project.id}/restore`, { method: 'POST' });
        onNotify(tr(lang, `Đã khôi phục ${project.name}.`, `Restored ${project.name}.`));
      }
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  const handleStatusMove = async (project: Project, nextStatus: LifecycleStatus) => {
    if (project.status === nextStatus) return;
    try {
      await apiRequest(`/api/projects/${project.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus, statusNote: 'Cập nhật từ bảng Kanban' }),
      });
      await onRefresh();
      onNotify(
        tr(
          lang,
          `${project.name} → ${LIFECYCLE_LABELS[nextStatus].vi}`,
          `${project.name} → ${LIFECYCLE_LABELS[nextStatus].en}`
        )
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Status update failed', 'error');
    }
  };

  const handlePermanentDelete = async (project: Project) => {
    try {
      await apiRequest(`/api/projects/${project.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirmInternalOnly: true }),
      });
      setConfirmDeleteId(null);
      await onRefresh();
      onNotify(
        tr(
          lang,
          'Đã xóa vĩnh viễn hồ sơ nội bộ trên TIM TECH HUB (không xóa tài nguyên bên ngoài).',
          'Permanently deleted internal record (external resources untouched).'
        )
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleExportCsv = () => {
    const headers = ['code', 'name', 'category', 'industry', 'status', 'priority', 'progress', 'budgetUsd', 'services'];
    const lines = [
      headers.join(','),
      ...activeProjects.map((p) =>
        [
          p.code,
          `"${p.name.replace(/"/g, '""')}"`,
          `"${p.category.replace(/"/g, '""')}"`,
          `"${p.industry.replace(/"/g, '""')}"`,
          p.status,
          p.priority,
          p.progress,
          p.budgetUsd,
          `"${p.services.join(';')}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tim-tech-hub-projects-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(tr(lang, 'Đã xuất danh sách dự án ra tệp CSV.', 'Exported projects to CSV.'));
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) {
        throw new Error(tr(lang, 'Tệp CSV cần ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu.', 'CSV requires header and data rows.'));
      }
      const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));
      const rows = lines.slice(1).map((line) => {
        const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
        const obj: Record<string, string> = {};
        headers.forEach((h, i) => {
          obj[h] = cols[i] || '';
        });
        return {
          code: obj.code || '',
          name: obj.name || '',
          category: obj.category || 'Custom Project',
          industry: obj.industry || 'Technology',
          status: (LIFECYCLE_ORDER.includes(obj.status as LifecycleStatus)
            ? obj.status
            : 'PLANNING') as LifecycleStatus,
          description: obj.description || '',
        };
      });
      const result = await apiRequest<{ createdCount: number; skippedDuplicates: string[] }>(
        '/api/projects/import',
        {
          method: 'POST',
          body: JSON.stringify({ rows }),
        }
      );
      await onRefresh();
      onNotify(
        tr(
          lang,
          `Nhập mới ${result.createdCount} dự án · bỏ qua ${result.skippedDuplicates.length} bản ghi trùng lặp.`,
          `Imported ${result.createdCount} projects · skipped ${result.skippedDuplicates.length} duplicates.`
        )
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Import failed', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddRelationship = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!relSource || !relTarget) return;
    try {
      await apiRequest('/api/relationships', {
        method: 'POST',
        body: JSON.stringify({
          sourceId: relSource,
          targetId: relTarget,
          type: relType,
          label: relLabel || relType,
        }),
      });
      setRelLabel('');
      await onRefresh();
      onNotify(tr(lang, 'Đã thêm liên kết giữa hai dự án.', 'Relationship created.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  // SVG Ecosystem graph node layout (deterministic radial/grid layout)
  const graphNodes = useMemo(() => {
    const list = activeProjects;
    const width = 920;
    const height = 460;
    const cx = width / 2;
    const cy = height / 2;
    const coords = new Map<string, { x: number; y: number; project: Project }>();
    list.forEach((p, idx) => {
      const ring = idx < 6 ? 1 : 2;
      const countInRing = ring === 1 ? Math.min(6, list.length) : Math.max(1, list.length - 6);
      const idxInRing = ring === 1 ? idx : idx - 6;
      const rx = ring === 1 ? 190 : 375;
      const ry = ring === 1 ? 115 : 190;
      const angle = (idxInRing / countInRing) * Math.PI * 2 - Math.PI / 2;
      coords.set(p.id, {
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
        project: p,
      });
    });
    return { coords, width, height };
  }, [activeProjects]);

  const viewTabs: Array<{ id: ProjectViewMode; label: string; icon: React.ReactNode }> = [
    { id: 'grid', label: tr(lang, 'Lưới', 'Grid'), icon: <LayoutGrid className="w-3.5 h-3.5" /> },
    { id: 'list', label: tr(lang, 'Danh sách', 'List'), icon: <List className="w-3.5 h-3.5" /> },
    { id: 'kanban', label: 'Kanban', icon: <Columns3 className="w-3.5 h-3.5" /> },
    { id: 'timeline', label: tr(lang, 'Tiến trình', 'Timeline'), icon: <Clock className="w-3.5 h-3.5" /> },
    { id: 'ecosystem', label: tr(lang, 'Sơ đồ hệ sinh thái', 'Ecosystem Map'), icon: <Network className="w-3.5 h-3.5" /> },
    {
      id: 'recycle',
      label: tr(lang, `Thùng rác (${deletedProjects.length})`, `Recycle Bin (${deletedProjects.length})`),
      icon: <Trash2 className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            {tr(lang, 'Quản trị dự án động', 'Dynamic Project Registry')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              `${activeProjects.length} dự án hoạt động · Lưu trữ qua API backend · Xóa mềm mặc định để bảo vệ tài nguyên`,
              `${activeProjects.length} active projects · Persisted via backend API · Soft delete by default`
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleImportFile}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={!canMutate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {tr(lang, 'Nhập CSV', 'Import CSV')}
          </button>
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {tr(lang, 'Xuất CSV', 'Export CSV')}
          </button>
          <button
            onClick={onNewProject}
            disabled={!canMutate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {tr(lang, 'Thêm dự án', 'New Project')}
          </button>
        </div>
      </div>

      {/* View Switcher & Filters */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 w-fit max-w-full overflow-x-auto">
          {viewTabs.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setView(t.id);
                setSelectedIds([]);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {view !== 'ecosystem' && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[210px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(lang, 'Tìm tên, mã, tag, danh mục...', 'Search name, code, tag...')}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="all">{tr(lang, 'Mọi trạng thái', 'All statuses')}</option>
              {LIFECYCLE_ORDER.map((s) => (
                <option key={s} value={s}>
                  {LIFECYCLE_LABELS[s][lang]}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="all">{tr(lang, 'Mọi danh mục', 'All categories')}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="all">{tr(lang, 'Mọi mức ưu tiên', 'All priorities')}</option>
              {(['critical', 'high', 'medium', 'low'] as PriorityLevel[]).map((pr) => (
                <option key={pr} value={pr}>
                  {PRIORITY_LABELS[pr][lang]}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="updated">{tr(lang, 'Mới cập nhật', 'Recently updated')}</option>
              <option value="name">{tr(lang, 'Tên A–Z', 'Name A–Z')}</option>
              <option value="progress">{tr(lang, 'Tiến độ cao nhất', 'Highest progress')}</option>
              <option value="budget">{tr(lang, 'Ngân sách cao nhất', 'Highest budget')}</option>
            </select>

            <button
              onClick={() => setFavoritesOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                favoritesOnly
                  ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Star className="w-3.5 h-3.5" fill={favoritesOnly ? 'currentColor' : 'none'} />
              {tr(lang, 'Yêu thích', 'Favorites')}
            </button>
          </div>
        )}
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && canMutate && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/35 px-4 py-2.5 text-xs">
          <span className="font-medium text-blue-900 dark:text-blue-200 tabular-nums">
            {tr(lang, `Đã chọn ${selectedIds.length} dự án`, `${selectedIds.length} selected`)}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {view === 'recycle' ? (
              <button
                onClick={() => handleBulk('restore')}
                className="px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                {tr(lang, 'Khôi phục', 'Restore')}
              </button>
            ) : (
              <>
                <button
                  onClick={() => handleBulk('pause')}
                  className="px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  {tr(lang, 'Tạm dừng', 'Pause')}
                </button>
                <button
                  onClick={() => handleBulk('resume')}
                  className="px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  {tr(lang, 'Tiếp tục', 'Resume')}
                </button>
                <button
                  onClick={() => handleBulk('archive')}
                  className="px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  {tr(lang, 'Lưu trữ', 'Archive')}
                </button>
                <button
                  onClick={() => handleBulk('soft_delete')}
                  className="px-2.5 py-1.5 rounded-md bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                >
                  {tr(lang, 'Chuyển vào thùng rác', 'Move to Recycle Bin')}
                </button>
              </>
            )}
            <button
              onClick={() => setSelectedIds([])}
              className="text-slate-600 dark:text-slate-400 underline px-1 cursor-pointer"
            >
              {tr(lang, 'Bỏ chọn', 'Clear')}
            </button>
          </div>
        </div>
      )}

      {/* Recycle Bin Notice */}
      {view === 'recycle' && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/25 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {tr(
              lang,
              'Xóa hồ sơ dự án trên TIM TECH HUB KHÔNG xóa repository GitHub, deployment Vercel, database Supabase, ứng dụng Base44 hay tài khoản dịch vụ bên ngoài.',
              'Deleting a project record in TIM TECH HUB does NOT delete GitHub repositories, Vercel deployments, Supabase databases, Base44 apps, or external service accounts.'
            )}
          </p>
        </div>
      )}

      {/* GRID VIEW */}
      {view === 'grid' && (
        filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {tr(lang, 'Không tìm thấy dự án khớp bộ lọc.', 'No projects match your filters.')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.map((p) => {
              const checked = selectedIds.includes(p.id);
              return (
                <article
                  key={p.id}
                  className={`rounded-xl border bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 transition-colors ${
                    checked
                      ? 'border-blue-500 ring-1 ring-blue-500/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex items-start gap-2.5">
                        {canMutate && (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelect(p.id)}
                            className="mt-1 rounded border-slate-300 accent-blue-700 cursor-pointer"
                            aria-label={`Select ${p.name}`}
                          />
                        )}
                        <div className="min-w-0">
                          <button
                            onClick={() => onOpenProject(p)}
                            className="text-left text-base font-semibold text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400 truncate block w-full cursor-pointer"
                          >
                            {p.name}
                          </button>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            <span className="font-mono">{p.code}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{p.category}</span>
                            <span aria-hidden="true"> · </span>
                            <span className={LIFECYCLE_LABELS[p.status].tone}>
                              {LIFECYCLE_LABELS[p.status][lang]}
                            </span>
                          </p>
                        </div>
                      </div>

                      <button
                        onClick={() => handleQuickAction(p, 'favorite')}
                        aria-label="Favorite"
                        className="text-slate-400 hover:text-amber-500 transition-colors shrink-0 cursor-pointer"
                      >
                        <Star className="w-4 h-4" fill={p.favorite ? '#D97706' : 'none'} />
                      </button>
                    </div>

                    <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                      {lang === 'vi' ? p.description : p.descriptionEn}
                    </p>

                    <div className="mt-3.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {p.techStack.join(' · ')}
                    </div>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400">
                        {PRIORITY_LABELS[p.priority][lang]} · {p.services.length}{' '}
                        {tr(lang, 'dịch vụ', 'services')}
                      </span>
                      <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                        {p.progress}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-700 dark:bg-blue-500"
                        style={{ width: `${p.progress}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <button
                        onClick={() => onOpenProject(p)}
                        className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {tr(lang, 'Mở Project 360', 'Open 360')}
                      </button>
                      {canMutate && (
                        <div className="flex items-center gap-1.5 text-slate-400">
                          <button
                            title={tr(lang, 'Nhân bản', 'Duplicate')}
                            onClick={() => handleQuickAction(p, 'duplicate')}
                            className="p-1 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            title={p.status === 'PAUSED' ? tr(lang, 'Tiếp tục', 'Resume') : tr(lang, 'Tạm dừng', 'Pause')}
                            onClick={() => handleQuickAction(p, 'pause_resume')}
                            className="p-1 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {p.status === 'PAUSED' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            title={tr(lang, 'Chuyển vào thùng rác', 'Soft delete')}
                            onClick={() => handleQuickAction(p, 'soft_delete')}
                            className="p-1 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      )}

      {/* LIST / RECYCLE TABLE VIEW */}
      {(view === 'list' || view === 'recycle') && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {view === 'recycle'
                ? tr(lang, 'Thùng rác đang trống.', 'Recycle Bin is empty.')
                : tr(lang, 'Không có dự án khớp bộ lọc.', 'No matching projects.')}
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 w-10"></th>
                  <th className="py-3 px-3">{tr(lang, 'Dự án', 'Project')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Danh mục', 'Category')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Trạng thái', 'Lifecycle')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Ưu tiên', 'Priority')}</th>
                  <th className="py-3 px-3 text-right">{tr(lang, 'Tiến độ', 'Progress')}</th>
                  <th className="py-3 px-3 text-right">{tr(lang, 'Ngân sách', 'Budget')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Thao tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filtered.map((p) => (
                  <tr
                    key={p.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      {canMutate && (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(p.id)}
                          onChange={() => toggleSelect(p.id)}
                          className="accent-blue-700 cursor-pointer"
                        />
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <button
                        onClick={() => onOpenProject(p)}
                        className="font-semibold text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400 cursor-pointer"
                      >
                        {p.name}
                      </button>
                      <div className="font-mono text-[11px] text-slate-500">{p.code}</div>
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{p.category}</td>
                    <td className={`py-3 px-3 font-medium ${LIFECYCLE_LABELS[p.status].tone}`}>
                      {LIFECYCLE_LABELS[p.status][lang]}
                    </td>
                    <td className={`py-3 px-3 ${PRIORITY_LABELS[p.priority].tone}`}>
                      {PRIORITY_LABELS[p.priority][lang]}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {p.progress}%
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {formatCurrency(p.budgetUsd)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {view === 'recycle' ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => handleQuickAction(p, 'restore')}
                            disabled={!canMutate}
                            className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline disabled:opacity-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {tr(lang, 'Khôi phục', 'Restore')}
                          </button>
                          {canHardDelete && (
                            <button
                              onClick={() => setConfirmDeleteId(p.id)}
                              className="text-rose-600 hover:underline cursor-pointer"
                            >
                              {tr(lang, 'Xóa vĩnh viễn', 'Purge')}
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => onOpenProject(p)}
                            className="text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            360
                          </button>
                          {canMutate && (
                            <button
                              onClick={() => handleQuickAction(p, 'soft_delete')}
                              className="text-slate-500 hover:text-rose-600 cursor-pointer"
                              title={tr(lang, 'Chuyển vào thùng rác', 'Soft delete')}
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* KANBAN VIEW */}
      {view === 'kanban' && (
        <div className="overflow-x-auto pb-2">
          <div className="flex gap-3 min-w-max">
            {KANBAN_COLUMNS.map((col) => {
              const items = filtered.filter((p) => p.status === col);
              return (
                <div
                  key={col}
                  className="w-64 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between px-1">
                    <h3 className={`text-xs font-semibold ${LIFECYCLE_LABELS[col].tone}`}>
                      {LIFECYCLE_LABELS[col][lang]}
                    </h3>
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      {items.length}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {items.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2"
                      >
                        <button
                          onClick={() => onOpenProject(p)}
                          className="text-left text-xs font-semibold text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400 block w-full cursor-pointer"
                        >
                          {p.name}
                        </button>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {p.code} · {p.progress}%
                        </p>
                        {canMutate && (
                          <select
                            value={p.status}
                            onChange={(e) =>
                              handleStatusMove(p, e.target.value as LifecycleStatus)
                            }
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200"
                          >
                            {LIFECYCLE_ORDER.map((s) => (
                              <option key={s} value={s}>
                                {LIFECYCLE_LABELS[s][lang]}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TIMELINE VIEW */}
      {view === 'timeline' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center gap-4"
            >
              <div className="sm:w-52 shrink-0">
                <button
                  onClick={() => onOpenProject(p)}
                  className="text-sm font-semibold text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400 cursor-pointer"
                >
                  {p.name}
                </button>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  {p.code} · {formatDateShort(p.updatedAt, lang)}
                </p>
              </div>
              <div className="flex-1 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className={LIFECYCLE_LABELS[p.status].tone}>
                    {LIFECYCLE_LABELS[p.status][lang]}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {p.progress}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#0B1E3B] to-blue-600"
                    style={{ width: `${p.progress}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ECOSYSTEM RELATIONSHIP MAP */}
      {view === 'ecosystem' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr(lang, 'Sơ đồ quan hệ hệ sinh thái TIM', 'TIM Ecosystem Relationship Map')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr(
                    lang,
                    'Nhấp vào từng dự án để mở Project 360 · Cảnh báo phụ thuộc khi thay đổi dịch vụ dùng chung',
                    'Click any node to inspect Project 360 · Tracks parent/child, shared services, and dependencies'
                  )}
                </p>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-3">
                <span>── Parent / Child</span>
                <span className="text-blue-600 dark:text-blue-400">┄┄ Shared Service</span>
                <span className="text-amber-600 dark:text-amber-400">── Dependency</span>
              </div>
            </div>

            <svg
              viewBox={`0 0 ${graphNodes.width} ${graphNodes.height}`}
              className="w-full min-w-[740px] h-auto"
            >
              {/* Edges */}
              {store.relationships.map((rel) => {
                const s = graphNodes.coords.get(rel.sourceId);
                const t = graphNodes.coords.get(rel.targetId);
                if (!s || !t) return null;
                const stroke =
                  rel.type === 'shared_service'
                    ? '#2563EB'
                    : rel.type === 'dependency'
                    ? '#D97706'
                    : rel.type === 'integration'
                    ? '#0D9488'
                    : '#64748B';
                return (
                  <g key={rel.id}>
                    <line
                      x1={s.x}
                      y1={s.y}
                      x2={t.x}
                      y2={t.y}
                      stroke={stroke}
                      strokeWidth={rel.type === 'parent_child' ? 2 : 1.5}
                      strokeDasharray={rel.type === 'shared_service' ? '5 4' : undefined}
                      opacity={0.7}
                    />
                  </g>
                );
              })}

              {/* Nodes */}
              {Array.from(graphNodes.coords.values()).map(({ x, y, project }) => (
                <g
                  key={project.id}
                  transform={`translate(${x}, ${y})`}
                  onClick={() => onOpenProject(project)}
                  className="cursor-pointer"
                >
                  <rect
                    x={-58}
                    y={-18}
                    width={116}
                    height={36}
                    rx={8}
                    className="fill-white dark:fill-slate-800 stroke-slate-300 dark:stroke-slate-600 hover:stroke-blue-600 transition-colors"
                    strokeWidth={1.25}
                  />
                  <text
                    textAnchor="middle"
                    y={-2}
                    className="fill-slate-900 dark:fill-white text-[10px] font-semibold"
                  >
                    {project.name.length > 15 ? project.name.slice(0, 14) + '…' : project.name}
                  </text>
                  <text
                    textAnchor="middle"
                    y={11}
                    className="fill-slate-500 dark:fill-slate-400 text-[9px] font-mono"
                  >
                    {project.code}
                  </text>
                </g>
              ))}
            </svg>
          </div>

          {canMutate && (
            <form
              onSubmit={handleAddRelationship}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
            >
              <label className="block space-y-1 text-xs">
                <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Dự án nguồn', 'Source')}</span>
                <select
                  value={relSource}
                  onChange={(e) => setRelSource(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
                  required
                >
                  <option value="">—</option>
                  {activeProjects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Dự án đích', 'Target')}</span>
                <select
                  value={relTarget}
                  onChange={(e) => setRelTarget(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
                  required
                >
                  <option value="">—</option>
                  {activeProjects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Loại quan hệ', 'Type')}</span>
                <select
                  value={relType}
                  onChange={(e) => setRelType(e.target.value as RelationshipType)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
                >
                  <option value="parent_child">Parent / Child</option>
                  <option value="shared_service">Shared Service</option>
                  <option value="dependency">Dependency</option>
                  <option value="integration">Integration</option>
                </select>
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Mô tả liên kết', 'Label')}</span>
                <input
                  value={relLabel}
                  onChange={(e) => setRelLabel(e.target.value)}
                  placeholder={tr(lang, 'Ví dụ: Dùng chung SSO', 'e.g. Shared SSO')}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
                />
              </label>
              <button
                type="submit"
                className="rounded-lg bg-blue-700 hover:bg-blue-800 px-3 py-2 text-xs font-medium text-white cursor-pointer"
              >
                {tr(lang, 'Thêm liên kết', 'Add Link')}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Permanent Internal Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 px-4"
          onClick={() => setConfirmDeleteId(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Xác nhận xóa vĩnh viễn hồ sơ nội bộ', 'Confirm Permanent Internal Deletion')}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {tr(
                lang,
                'Hành động này chỉ xóa vĩnh viễn hồ sơ trên TIM TECH HUB và không thể hoàn tác. Tài nguyên bên ngoài (GitHub repository, Vercel deployment, Supabase database, Base44 app) sẽ KHÔNG bị xóa.',
                'This permanently removes only the internal record inside TIM TECH HUB. External GitHub, Vercel, Supabase, and Base44 resources remain completely untouched.'
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {tr(lang, 'Hủy', 'Cancel')}
              </button>
              <button
                onClick={() => {
                  const target = store.projects.find((p) => p.id === confirmDeleteId);
                  if (target) handlePermanentDelete(target);
                }}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-medium text-white cursor-pointer"
              >
                {tr(lang, 'Xóa hồ sơ nội bộ', 'Delete Internal Record')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

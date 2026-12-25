import React, { useEffect, useState } from 'react';
import { X, Plus, Trash2, Wand2, Bot, AlertTriangle } from 'lucide-react';
import type {
  CustomField,
  HubStore,
  Lang,
  LifecycleStatus,
  ModuleId,
  PriorityLevel,
  Project,
  ReadinessStage,
  RoleId,
} from '../types.ts';
import {
  LIFECYCLE_LABELS,
  LIFECYCLE_ORDER,
  PRIORITY_LABELS,
  READINESS_LABELS,
  formatCurrency,
  formatDateTime,
  tr,
} from '../i18n.ts';
import { apiRequest } from '../api.ts';

interface ProjectFormModalProps {
  open: boolean;
  onClose: () => void;
  store: HubStore;
  lang: Lang;
  initialTemplateId?: string;
  onSaved: (project: Project) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export const ProjectFormModal: React.FC<ProjectFormModalProps> = ({
  open,
  onClose,
  store,
  lang,
  initialTemplateId,
  onSaved,
  onNotify,
}) => {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [templateId, setTemplateId] = useState(initialTemplateId || 'tpl-saas');
  const [industry, setIndustry] = useState('Technology');
  const [businessModel, setBusinessModel] = useState('SaaS');
  const [status, setStatus] = useState<LifecycleStatus>('PLANNING');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [budgetUsd, setBudgetUsd] = useState(2000);
  const [provisionEnv, setProvisionEnv] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setTemplateId(initialTemplateId || 'tpl-saas');
      setName('');
      setCode('');
      setDescription('');
    }
  }, [open, initialTemplateId]);

  if (!open) return null;

  const selectedTemplate = store.templates.find((t) => t.id === templateId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const created = await apiRequest<Project>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          code: code.trim() || undefined,
          description: description.trim() || selectedTemplate?.description || '',
          templateId,
          category: selectedTemplate?.name || 'Custom Project',
          industry,
          businessModel,
          status,
          priority,
          budgetUsd: Number(budgetUsd) || 0,
          services: selectedTemplate?.recommendedServices || ['github', 'vercel'],
          techStack: selectedTemplate?.recommendedStack || ['TypeScript'],
          provisionEnv,
        }),
      });
      await onSaved(created);
      onClose();
      onNotify(
        tr(lang, `Đã khởi tạo dự án ${created.name}.`, `Created project ${created.name}.`)
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Create failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Khởi tạo dự án mới (Provisioning Engine)', 'Create New Project')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                lang,
                'Không tự tạo repo/database thật khi chưa cấp quyền OAuth & phê duyệt.',
                'Does not create live external repos or databases without OAuth grants and approval.'
              )}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="sm:col-span-2 block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {tr(lang, 'Tên dự án *', 'Project Name *')}
              </span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. TIM Analytics"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {tr(lang, 'Mã dự án', 'Project Code')}
              </span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="TIM-ANL"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono uppercase text-slate-900 dark:text-white"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {tr(lang, 'Mẫu kiến trúc (Template Engine)', 'Project Template')}
            </span>
            <select
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              {store.templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {lang === 'vi' ? t.name : t.nameEn} — {t.category}
                </option>
              ))}
            </select>
          </label>

          {selectedTemplate && (
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1">
              <p className="text-slate-700 dark:text-slate-200">
                {lang === 'vi' ? selectedTemplate.description : selectedTemplate.descriptionEn}
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                {tr(lang, 'Dịch vụ đề xuất:', 'Recommended services:')}{' '}
                {selectedTemplate.recommendedServices.join(' · ')}
              </p>
            </div>
          )}

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {tr(lang, 'Mô tả ngắn', 'Description')}
            </span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {tr(lang, 'Trạng thái đầu', 'Initial Status')}
              </span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as LifecycleStatus)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
              >
                {LIFECYCLE_ORDER.map((s) => (
                  <option key={s} value={s}>{LIFECYCLE_LABELS[s][lang]}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {tr(lang, 'Ưu tiên', 'Priority')}
              </span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
              >
                {(['critical', 'high', 'medium', 'low'] as PriorityLevel[]).map((p) => (
                  <option key={p} value={p}>{PRIORITY_LABELS[p][lang]}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {tr(lang, 'Ngành', 'Industry')}
              </span>
              <input
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {tr(lang, 'Ngân sách (USD)', 'Budget (USD)')}
              </span>
              <input
                type="number"
                min={0}
                value={budgetUsd}
                onChange={(e) => setBudgetUsd(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-mono tabular-nums"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={provisionEnv}
              onChange={(e) => setProvisionEnv(e.target.checked)}
              className="accent-blue-700"
            />
            {tr(
              lang,
              'Tự động sinh danh mục biến môi trường (chỉ metadata tham chiếu, không tạo secret thật)',
              'Auto-create environment variable metadata references from template'
            )}
          </label>

          <label className="hidden">
            <input value={businessModel} onChange={(e) => setBusinessModel(e.target.value)} />
          </label>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {tr(lang, 'Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white disabled:opacity-60 cursor-pointer"
            >
              {saving ? tr(lang, 'Đang tạo...', 'Creating...') : tr(lang, 'Tạo dự án', 'Create Project')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface Project360DrawerProps {
  project: Project | null;
  onClose: () => void;
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onNavigate: (module: ModuleId, projectId?: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export const Project360Drawer: React.FC<Project360DrawerProps> = ({
  project,
  onClose,
  store,
  lang,
  role,
  onRefresh,
  onNavigate,
  onNotify,
}) => {
  const [customKey, setCustomKey] = useState('');
  const [customVal, setCustomVal] = useState('');
  const [progressDraft, setProgressDraft] = useState(0);

  useEffect(() => {
    if (project) setProgressDraft(project.progress);
  }, [project]);

  if (!project) return null;

  const canMutate = Boolean(store.roles.find((r) => r.id === role)?.canMutateProjects);
  const projectEnvs = store.envVars.filter((e) => e.projectId === project.id);
  const relations = store.relationships.filter(
    (r) => r.sourceId === project.id || r.targetId === project.id
  );

  const patchProject = async (patch: Partial<Project> & { statusNote?: string }) => {
    try {
      await apiRequest(`/api/projects/${project.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleReadinessChange = (itemId: string, stage: ReadinessStage) => {
    const updated = project.readiness.map((item) =>
      item.id === itemId
        ? { ...item, stage, updatedAt: new Date().toISOString() }
        : item
    );
    patchProject({ readiness: updated });
  };

  const handleAddCustomField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customKey.trim() || !customVal.trim()) return;
    const next: CustomField[] = [
      ...project.customFields,
      { key: customKey.trim().toLowerCase().replace(/\s+/g, '_'), label: customKey.trim(), value: customVal.trim() },
    ];
    setCustomKey('');
    setCustomVal('');
    patchProject({ customFields: next });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {project.code} · v{project.version} · {project.category}
            </p>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
              {project.name}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {lang === 'vi' ? project.description : project.descriptionEn}
          </p>

          {/* Quick Jump Buttons */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                onClose();
                onNavigate('wizard', project.id);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              {tr(lang, 'Chạy Setup Wizard', 'Run Setup Wizard')}
            </button>
            <button
              onClick={() => {
                onClose();
                onNavigate('ai_ops', project.id);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5" />
              {tr(lang, 'Phân tích AI Operations', 'Run AI Analysis')}
            </button>
          </div>

          {/* Honest external links warning */}
          {(!project.repository || !project.domain || !project.deploymentUrl) && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3.5 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p>
                {tr(
                  lang,
                  'Chưa có Repository / Domain / Deployment URL thực tế vì dịch vụ ngoài chưa kết nối. Hệ thống không tạo URL giả.',
                  'No live Repository, Domain, or Deployment URL is linked yet. No fake URLs are fabricated.'
                )}
              </p>
            </div>
          )}

          {/* Core Specs Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-100 dark:border-slate-800 text-xs">
            <div>
              <span className="text-slate-500">{tr(lang, 'Ngành', 'Industry')}</span>
              <p className="font-medium text-slate-900 dark:text-white mt-0.5">{project.industry}</p>
            </div>
            <div>
              <span className="text-slate-500">{tr(lang, 'Mô hình', 'Model')}</span>
              <p className="font-medium text-slate-900 dark:text-white mt-0.5">{project.businessModel}</p>
            </div>
            <div>
              <span className="text-slate-500">{tr(lang, 'Ngân sách', 'Budget')}</span>
              <p className="font-mono font-medium tabular-nums text-slate-900 dark:text-white mt-0.5">
                {formatCurrency(project.budgetUsd)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">{tr(lang, 'Chi phí thực tế', 'Operating Cost')}</span>
              <p className="font-mono font-medium tabular-nums text-slate-900 dark:text-white mt-0.5">
                {formatCurrency(project.operatingCostUsd)}
              </p>
            </div>
          </div>

          {/* Lifecycle & Progress Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {tr(lang, 'Trạng thái vòng đời', 'Lifecycle Status')}
              </span>
              <select
                disabled={!canMutate}
                value={project.status}
                onChange={(e) =>
                  patchProject({ status: e.target.value as LifecycleStatus })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
              >
                {LIFECYCLE_ORDER.map((s) => (
                  <option key={s} value={s}>{LIFECYCLE_LABELS[s][lang]}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {tr(lang, 'Tiến độ hoàn thiện', 'Completion Progress')}
                </span>
                <span className="font-mono tabular-nums">{progressDraft}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                disabled={!canMutate}
                value={progressDraft}
                onChange={(e) => setProgressDraft(Number(e.target.value))}
                onMouseUp={() => patchProject({ progress: progressDraft })}
                onTouchEnd={() => patchProject({ progress: progressDraft })}
                className="w-full accent-blue-700"
              />
            </label>
          </div>

          {/* Services & Tech Stack */}
          <div className="space-y-2 text-xs">
            <h3 className="font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Công nghệ & Dịch vụ liên kết', 'Tech Stack & Linked Services')}
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              {project.techStack.join(' · ')}
            </p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
              {project.services.map((sid) => {
                const svc = store.services.find((s) => s.id === sid);
                return (
                  <div key={sid} className="px-3 py-2 flex items-center justify-between">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {svc?.name || sid}
                    </span>
                    <span className="text-slate-500">
                      {svc?.status === 'configured'
                        ? tr(lang, 'Đã cấu hình (Server)', 'Configured (Server)')
                        : svc?.status === 'manual_only'
                        ? tr(lang, 'Thủ công', 'Manual only')
                        : tr(lang, 'Chưa kết nối', 'Not connected')}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Environment Variables Metadata */}
          <div className="space-y-2 text-xs">
            <h3 className="font-semibold text-slate-900 dark:text-white">
              {tr(lang, `Biến môi trường (${projectEnvs.length})`, `Environment Variables (${projectEnvs.length})`)}
            </h3>
            {projectEnvs.length === 0 ? (
              <p className="text-slate-500">
                {tr(lang, 'Chưa đăng ký metadata biến môi trường nào.', 'No environment variable metadata registered.')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {projectEnvs.map((e) => (
                  <div key={e.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-slate-800 dark:text-slate-200">{e.key}</span>
                    <span className="text-slate-500">{e.environment} · {e.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 5-Stage Production Readiness Checklist */}
          <div className="space-y-2 text-xs">
            <h3 className="font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Checklist sẵn sàng vận hành (5 mức)', 'Production Readiness Checklist')}
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
              {project.readiness.map((item) => (
                <div key={item.id} className="px-3 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-800 dark:text-slate-200">
                    {lang === 'vi' ? item.label : item.labelEn}
                  </span>
                  <select
                    disabled={!canMutate}
                    value={item.stage}
                    onChange={(e) => handleReadinessChange(item.id, e.target.value as ReadinessStage)}
                    className={`rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-medium ${READINESS_LABELS[item.stage].tone}`}
                  >
                    {(Object.keys(READINESS_LABELS) as ReadinessStage[]).map((stage) => (
                      <option key={stage} value={stage}>
                        {READINESS_LABELS[stage][lang]}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Custom Fields */}
          <div className="space-y-2 text-xs">
            <h3 className="font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Trường dữ liệu tùy chỉnh', 'Custom Fields')}
            </h3>
            {project.customFields.length > 0 && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {project.customFields.map((f, idx) => (
                  <div key={f.key + idx} className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{f.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-600 dark:text-slate-400">{f.value}</span>
                      {canMutate && (
                        <button
                          onClick={() =>
                            patchProject({
                              customFields: project.customFields.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {canMutate && (
              <form onSubmit={handleAddCustomField} className="flex gap-2">
                <input
                  value={customKey}
                  onChange={(e) => setCustomKey(e.target.value)}
                  placeholder={tr(lang, 'Tên trường', 'Field name')}
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                />
                <input
                  value={customVal}
                  onChange={(e) => setCustomVal(e.target.value)}
                  placeholder={tr(lang, 'Giá trị', 'Value')}
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {tr(lang, 'Thêm', 'Add')}
                </button>
              </form>
            )}
          </div>

          {/* Relationships */}
          {relations.length > 0 && (
            <div className="space-y-2 text-xs">
              <h3 className="font-semibold text-slate-900 dark:text-white">
                {tr(lang, 'Liên kết hệ sinh thái', 'Ecosystem Relationships')}
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {relations.map((r) => {
                  const otherId = r.sourceId === project.id ? r.targetId : r.sourceId;
                  const other = store.projects.find((p) => p.id === otherId);
                  return (
                    <div key={r.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {other?.name || otherId}
                      </span>
                      <span className="text-slate-500">
                        {r.type} · {r.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Lifecycle History */}
          <div className="space-y-2 text-xs">
            <h3 className="font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Lịch sử chuyển trạng thái', 'Lifecycle History')}
            </h3>
            <div className="space-y-2">
              {[...project.lifecycleHistory].reverse().map((h, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2"
                >
                  <p className="font-medium text-slate-800 dark:text-slate-200">
                    {h.from ? `${h.from} → ` : ''}
                    {h.to}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {h.note} · {h.by} · <span className="font-mono">{formatDateTime(h.at, lang)}</span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

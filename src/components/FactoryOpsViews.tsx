import React, { useMemo, useState } from 'react';
import {
  BookMarked,
  Plus,
  Trash2,
  Workflow,
  Play,
  Pause,
  RotateCcw,
  XCircle,
  ShieldCheck,
  ShieldAlert,
  ArrowRight,
  Rocket,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ApprovalGateItem,
  DurableWorkflow,
  GateDecisionStatus,
  HubStore,
  KnowledgeEntryKind,
  Lang,
  ModuleId,
  RoleId,
} from '../types.ts';
import { formatDateTime, tr } from '../i18n.ts';
import { ApiError, apiRequest } from '../api.ts';

interface CommonProps {
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
  onNavigate?: (module: ModuleId) => void;
}

/* ---------------- TH70-72: AI KNOWLEDGE BASE ---------------- */
export const KnowledgeBaseView: React.FC<CommonProps> = ({ store, lang, role, onRefresh, onNotify }) => {
  const [filterProject, setFilterProject] = useState<string>('all');
  const [kind, setKind] = useState<KnowledgeEntryKind>('doc');
  const [projectId, setProjectId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const activeProjects = useMemo(() => store.projects.filter((p) => !p.isDeleted), [store.projects]);
  const entries = useMemo(() => {
    if (filterProject === 'all') return store.knowledgeBase;
    if (filterProject === 'global') return store.knowledgeBase.filter((k) => !k.projectId);
    return store.knowledgeBase.filter((k) => k.projectId === filterProject);
  }, [store.knowledgeBase, filterProject]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest('/api/factory/knowledge', {
        method: 'POST',
        body: JSON.stringify({
          projectId: projectId || null,
          kind,
          title: title.trim(),
          content: content.trim(),
          source: 'manual_import',
        }),
      });
      setTitle('');
      setContent('');
      await onRefresh();
      onNotify(tr(lang, 'Đã lưu vào kho kiến thức AI (đã kiểm tra không lộ bí mật).', 'Saved to Knowledge Base (secret-checked).'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/factory/knowledge/${id}`, { method: 'DELETE' });
      await onRefresh();
      onNotify(tr(lang, 'Đã xóa mục khỏi kho kiến thức.', 'Knowledge entry removed.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {tr(lang, 'Kho kiến thức AI theo dự án (TH70–TH72)', 'Per-Project AI Knowledge Base (TH70–TH72)')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {tr(
            lang,
            'Lưu quyết định đã duyệt, yêu cầu, kiến trúc, prompt và ghi chú nhập thủ công. Không tự truy cập lịch sử ChatGPT cá nhân và tự chặn chuỗi bí mật.',
            'Stores approved decisions, specs, architecture, and manual chat imports. Never claims access to personal ChatGPT history and blocks plaintext secrets.'
          )}
        </p>
      </div>

      <form onSubmit={handleAdd} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={tr(lang, 'Tiêu đề tài liệu / ghi chú...', 'Entry title...')}
            className="sm:col-span-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          />
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="">{tr(lang, 'Chung toàn hệ sinh thái', 'Ecosystem-wide')}</option>
            {activeProjects.map((p) => (
              <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
            ))}
          </select>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as KnowledgeEntryKind)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="requirements">requirements</option>
            <option value="decision">decision</option>
            <option value="doc">doc</option>
            <option value="architecture">architecture</option>
            <option value="prompt">prompt</option>
            <option value="commit">commit</option>
            <option value="test_result">test_result</option>
            <option value="error">error</option>
            <option value="config">config</option>
            <option value="acceptance">acceptance</option>
          </select>
        </div>
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={3}
          placeholder={tr(lang, 'Dán nội dung tài liệu, quyết định họp hoặc lịch sử trao đổi do bạn cung cấp...', 'Paste documentation, meeting decisions, or user-provided notes...')}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || role === 'viewer'}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {tr(lang, 'Nhập vào Knowledge Base', 'Import Entry')}
          </button>
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500">{tr(lang, 'Lọc theo dự án:', 'Filter:')}</span>
        <select
          value={filterProject}
          onChange={(e) => setFilterProject(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
        >
          <option value="all">{tr(lang, `Tất cả (${store.knowledgeBase.length})`, `All (${store.knowledgeBase.length})`)}</option>
          <option value="global">{tr(lang, 'Chung hệ sinh thái', 'Ecosystem-wide')}</option>
          {activeProjects.map((p) => (
            <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
          ))}
        </select>
      </div>

      <div className="space-y-3">
        {entries.map((entry) => {
          const prj = entry.projectId ? store.projects.find((p) => p.id === entry.projectId) : null;
          return (
            <div key={entry.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <BookMarked className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{entry.title}</h3>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {entry.kind} · {prj ? prj.code : 'GLOBAL'} · {entry.source} · {formatDateTime(entry.createdAt, lang)}
                    </p>
                  </div>
                </div>
                {role !== 'viewer' && (
                  <button
                    onClick={() => handleDelete(entry.id)}
                    aria-label="Delete knowledge entry"
                    className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed pl-6">
                {entry.content}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ---------------- TH84-87: DURABLE WORKFLOW ENGINE ---------------- */
export const DurableWorkflowsView: React.FC<CommonProps> = ({
  store,
  lang,
  role,
  onRefresh,
  onNotify,
  onNavigate,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [newProjectId, setNewProjectId] = useState('');
  const [blockingGate, setBlockingGate] = useState<{
    wf: DurableWorkflow;
    gateStep: string;
    message: string;
    gate: ApprovalGateItem | null;
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [deciding, setDeciding] = useState(false);

  const activeProjects = useMemo(() => store.projects.filter((p) => !p.isDeleted), [store.projects]);
  const isOwner = role === 'owner';

  const findMatchingGate = (wf: DurableWorkflow, gateStep: string): ApprovalGateItem | null => {
    const match = gateStep.match(/GATE[\s_-]*(0[1-4])/i);
    if (!match) return null;
    const gateCode = `GATE_${match[1]}`;
    const exact = store.approvalGates.find(
      (g) => g.gateCode === gateCode && wf.projectId && g.projectId === wf.projectId
    );
    if (exact) return exact;
    return store.approvalGates.find((g) => g.gateCode === gateCode) || null;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      await apiRequest('/api/factory/workflows', {
        method: 'POST',
        body: JSON.stringify({ title: newTitle.trim(), projectId: newProjectId || null }),
      });
      setNewTitle('');
      await onRefresh();
      onNotify(tr(lang, 'Đã thêm quy trình bền vững vào hàng đợi.', 'Durable workflow queued.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Create failed', 'error');
    }
  };

  const handleAction = async (id: string, action: 'advance' | 'pause' | 'resume' | 'retry' | 'cancel' | 'recover') => {
    try {
      await apiRequest(`/api/factory/workflows/${id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await onRefresh();
      onNotify(tr(lang, `Đã thực hiện "${action}" và lưu checkpoint.`, `Executed "${action}" with checkpoint saved.`));
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        (err.code === 'GATE_APPROVAL_REQUIRED' || err.code === 'STALE_GATE_APPROVAL')
      ) {
        const wf = store.durableWorkflows.find((w) => w.id === id);
        const gateStep = typeof err.data.gateStep === 'string' ? err.data.gateStep : 'GATE';
        if (wf) {
          setDecisionNote('');
          setBlockingGate({
            wf,
            gateStep,
            message: err.message,
            gate: findMatchingGate(wf, gateStep),
          });
        }
        onNotify(err.message, 'error');
        return;
      }
      if (err instanceof ApiError && err.status === 409 && err.code === 'RETRY_LIMIT_REACHED') {
        await onRefresh();
        onNotify(err.message, 'error');
        return;
      }
      onNotify(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  const handleInlineDecision = async (decision: GateDecisionStatus) => {
    if (!blockingGate?.gate) return;
    setDeciding(true);
    try {
      await apiRequest(`/api/factory/gates/${blockingGate.gate.id}/decide`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          note: decisionNote.trim() || `${decision} from workflow inline drawer`,
        }),
      });
      await onRefresh();
      onNotify(
        tr(
          lang,
          `Đã cập nhật ${blockingGate.gate.gateCode}: ${decision}.`,
          `Updated ${blockingGate.gate.gateCode}: ${decision}.`
        )
      );
      setBlockingGate(null);
      setDecisionNote('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Decision failed', 'error');
    } finally {
      setDeciding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {tr(lang, 'Quy trình bền vững & Checkpoint (TH84–TH87)', 'Durable Workflows & Checkpoints (TH84–TH87)')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {tr(
            lang,
            'Lưu trạng thái độc lập với tab trình duyệt (idempotency, retry, timeout, tạm dừng & khôi phục). Tự dừng tại các cổng GATE 01–04.',
            'Persistent server-side pipeline state independent of browser tabs (idempotency, retry, timeout, pause, recover). Automatically checkpoints at GATE 01–04.'
          )}
        </p>
      </div>

      <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row gap-3">
        <input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder={tr(lang, 'Tên quy trình mới (ví dụ: Triển khai Preview BIZBOX)...', 'New workflow title...')}
          className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        />
        <select
          value={newProjectId}
          onChange={(e) => setNewProjectId(e.target.value)}
          className="sm:w-56 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="">{tr(lang, 'Chọn dự án (tùy chọn)', 'Optional project')}</option>
          {activeProjects.map((p) => (
            <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
          ))}
        </select>
        <button
          type="submit"
          disabled={role === 'viewer'}
          className="rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white whitespace-nowrap disabled:opacity-50 cursor-pointer"
        >
          {tr(lang, 'Thêm vào hàng đợi', 'Queue Workflow')}
        </button>
      </form>

      <div className="space-y-4">
        {store.durableWorkflows.map((wf) => (
          <div key={wf.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
                  <Workflow className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  <span>{wf.idempotencyKey}</span>
                  <span>·</span>
                  <span>rev {wf.revision || 1}{wf.revisionHash ? ` (${wf.revisionHash})` : ''}</span>
                  <span>·</span>
                  <span>retry {wf.retryCount}/{wf.maxRetries}</span>
                  <span>·</span>
                  <span className="font-semibold text-slate-900 dark:text-white uppercase">
                    {wf.v3State || wf.status}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-1">{wf.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{wf.checkpointNote}</p>
              </div>
              <div className="flex flex-wrap gap-1.5 shrink-0">
                <button onClick={() => handleAction(wf.id, 'advance')} disabled={wf.status === 'cancelled' || wf.status === 'completed'} className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-medium text-white disabled:opacity-40 cursor-pointer">
                  <Play className="w-3 h-3" /> {tr(lang, 'Bước tiếp', 'Next')}
                </button>
                <button onClick={() => handleAction(wf.id, 'pause')} disabled={wf.status === 'cancelled'} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-medium cursor-pointer">
                  <Pause className="w-3 h-3" /> {tr(lang, 'Dừng', 'Pause')}
                </button>
                <button onClick={() => handleAction(wf.id, 'resume')} disabled={wf.status === 'cancelled'} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-medium cursor-pointer">
                  {tr(lang, 'Tiếp tục', 'Resume')}
                </button>
                <button onClick={() => handleAction(wf.id, 'retry')} disabled={wf.status === 'cancelled'} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-medium cursor-pointer">
                  <RotateCcw className="w-3 h-3" /> Retry
                </button>
                <button onClick={() => handleAction(wf.id, 'recover')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-medium cursor-pointer">
                  {tr(lang, 'Khôi phục', 'Recover')}
                </button>
                <button onClick={() => handleAction(wf.id, 'cancel')} disabled={wf.status === 'cancelled'} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-400 cursor-pointer">
                  <XCircle className="w-3 h-3" /> {tr(lang, 'Hủy', 'Cancel')}
                </button>
              </div>
            </div>

            {/* Pipeline Stepper */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {wf.pipeline.map((step, idx) => {
                const done = idx < wf.currentStep || wf.status === 'completed';
                const current = idx === wf.currentStep && wf.status !== 'completed';
                return (
                  <div
                    key={step}
                    className={`rounded-lg border px-2.5 py-2 text-[11px] leading-snug ${
                      done
                        ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                        : current
                        ? 'border-blue-400 dark:border-blue-500 bg-blue-50 dark:bg-blue-950/30 text-blue-900 dark:text-blue-200 font-medium'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500'
                    }`}
                  >
                    <span className="font-mono text-[10px] block opacity-75">0{idx + 1}</span>
                    {step}
                  </div>
                );
              })}
            </div>

            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 p-3 space-y-1 max-h-32 overflow-y-auto">
              {wf.logs.slice(-5).map((l, i) => (
                <p key={i} className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                  {formatDateTime(l.at, lang)} · {l.message}
                </p>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Inline Slide-Over Gate Approval Drawer (HTTP 409 GATE_APPROVAL_REQUIRED) */}
      {blockingGate && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[1px]"
          onClick={() => setBlockingGate(null)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={tr(lang, 'Phê duyệt cổng quản trị', 'Gate Approval Drawer')}
            className="w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-amber-700 dark:text-amber-400">
                  <ShieldAlert className="w-4 h-4" />
                  {blockingGate.gateStep} · 409 CHECKPOINT
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mt-1">
                  {blockingGate.wf.title}
                </h2>
              </div>
              <button
                onClick={() => setBlockingGate(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex-1 overflow-y-auto space-y-4 text-xs">
              <div className="rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/30 p-3 text-amber-900 dark:text-amber-200 leading-relaxed">
                {blockingGate.message}
              </div>

              {blockingGate.gate ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {blockingGate.gate.gateCode}
                    </span>
                    <span className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 font-mono text-[10px] uppercase">
                      {blockingGate.gate.status}
                    </span>
                  </div>
                  <p className="font-medium text-slate-800 dark:text-slate-200">
                    {blockingGate.gate.title}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    {blockingGate.gate.scopeSummary}
                  </p>
                  {blockingGate.gate.checklist?.length > 0 && (
                    <ul className="pt-1 space-y-1 text-[11px] text-slate-600 dark:text-slate-400 list-disc pl-4">
                      {blockingGate.gate.checklist.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}
                  {isOwner ? (
                    <div className="pt-3 space-y-2.5 border-t border-slate-200 dark:border-slate-800">
                      <label className="block space-y-1">
                        <span className="text-slate-600 dark:text-slate-400 font-medium">
                          {tr(lang, 'Ghi chú quyết định của Owner', 'Owner Decision Note')}
                        </span>
                        <textarea
                          rows={3}
                          value={decisionNote}
                          onChange={(e) => setDecisionNote(e.target.value)}
                          placeholder={tr(lang, 'Nhập lý do phê duyệt hoặc yêu cầu chỉnh sửa...', 'Optional decision rationale...')}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs focus:outline-none focus:border-blue-500"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => handleInlineDecision('approved')}
                          disabled={deciding}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          {tr(lang, 'Phê duyệt cổng', 'Approve Gate')}
                        </button>
                        <button
                          onClick={() => handleInlineDecision('changes_requested')}
                          disabled={deciding}
                          className="rounded-lg border border-amber-300 dark:border-amber-800 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-300 disabled:opacity-50 cursor-pointer"
                        >
                          {tr(lang, 'Yêu cầu sửa', 'Request Changes')}
                        </button>
                        <button
                          onClick={() => handleInlineDecision('rejected')}
                          disabled={deciding}
                          className="rounded-lg border border-rose-300 dark:border-rose-900 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-400 disabled:opacity-50 cursor-pointer"
                        >
                          {tr(lang, 'Từ chối', 'Reject')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-2 text-[11px] text-slate-600 dark:text-slate-400">
                      {tr(
                        lang,
                        `Vai trò hiện tại "${role}" không có quyền phê duyệt cổng Owner. Chuyển sang vai trò Owner hoặc mở trung tâm Phê duyệt.`,
                        `Current role "${role}" cannot approve Owner gates. Switch to Owner or open Approvals.`
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 text-slate-600 dark:text-slate-400">
                  {tr(
                    lang,
                    `Chưa có bản ghi cổng phê duyệt khớp với ${blockingGate.gateStep} cho dự án này. Hãy tạo/mở cổng trong trung tâm Phê duyệt trước khi chạy tiếp.`,
                    `No approval gate record matches ${blockingGate.gateStep} for this project yet. Open Approvals to create or approve it first.`
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <button
                onClick={() => setBlockingGate(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {tr(lang, 'Đóng', 'Close')}
              </button>
              {onNavigate && (
                <button
                  onClick={() => {
                    setBlockingGate(null);
                    onNavigate('approvals');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  {tr(lang, 'Mở trung tâm Phê duyệt', 'Open Approvals')}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

/* ---------------- TH88-99: 4-GATE APPROVAL + RELEASE + IMPROVEMENT ---------------- */
export const ReleaseCenterView: React.FC<CommonProps> = ({ store, lang, role, onRefresh, onNotify }) => {
  const [relProjectId, setRelProjectId] = useState(store.projects.find((p) => !p.isDeleted)?.id || '');
  const [relVersion, setRelVersion] = useState('1.0.0-rc1');
  const [relEnv, setRelEnv] = useState<'preview' | 'production'>('preview');
  const [relRollback, setRelRollback] = useState('');

  const activeProjects = useMemo(() => store.projects.filter((p) => !p.isDeleted), [store.projects]);

  const handleGate = async (id: string, decision: GateDecisionStatus) => {
    try {
      await apiRequest(`/api/factory/gates/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: `Quyết định từ vai trò ${role}` }),
      });
      await onRefresh();
      onNotify(tr(lang, `Đã cập nhật cổng phê duyệt: ${decision}.`, `Gate updated: ${decision}.`));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Decision blocked', 'error');
    }
  };

  const handlePrepareRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!relProjectId) return;
    try {
      await apiRequest('/api/factory/releases/prepare', {
        method: 'POST',
        body: JSON.stringify({
          projectId: relProjectId,
          version: relVersion.trim(),
          environment: relEnv,
          rollbackPlan: relRollback.trim() || undefined,
        }),
      });
      setRelRollback('');
      await onRefresh();
      onNotify(tr(lang, 'Đã tạo kế hoạch phát hành (Production vẫn chờ GATE 04).', 'Release prepared (Production gated by GATE 04).'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Release failed', 'error');
    }
  };

  const handleImprovement = async (id: string, action: 'approve_dev' | 'dismiss') => {
    try {
      await apiRequest(`/api/factory/improvements/${id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await onRefresh();
      onNotify(tr(lang, 'Đã cập nhật đề xuất cải tiến.', 'Improvement updated.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Blocked', 'error');
    }
  };

  return (
    <div className="space-y-8">
      {/* Section 1: 4-Gate Human Approval Inbox */}
      <section className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            {tr(lang, 'Cổng phê duyệt 4 tầng (GATE 01–04)', '4-Gate Human Approval Gateway')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tr(
              lang,
              'GATE 01 Chiến lược & Kiến trúc · GATE 02 Trải nghiệm & Nghiệp vụ · GATE 03 Dịch vụ & Chi phí (Owner) · GATE 04 Go Live Production (Owner).',
              'GATE 01 Strategy · GATE 02 UX & Business · GATE 03 Services & Cost (Owner) · GATE 04 Production Go Live (Owner).'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {store.approvalGates.map((g) => (
            <div key={g.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-400">
                    {g.gateCode.replace('_', ' ')} {g.ownerOnly ? '· Owner only' : ''} ·{' '}
                    <span className={
                      g.status === 'approved'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : g.status === 'rejected' || g.status === 'cancelled'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }>
                      {g.status}
                    </span>
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">{g.title}</h3>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{g.scopeSummary}</p>
              <ul className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                {g.checklist.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button onClick={() => handleGate(g.id, 'approved')} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-800 cursor-pointer">
                  {tr(lang, 'Phê duyệt', 'Approve')}
                </button>
                <button onClick={() => handleGate(g.id, 'changes_requested')} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-[11px] font-medium cursor-pointer">
                  {tr(lang, 'Yêu cầu chỉnh', 'Request Changes')}
                </button>
                <button onClick={() => handleGate(g.id, 'paused')} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-[11px] font-medium cursor-pointer">
                  {tr(lang, 'Tạm dừng', 'Pause')}
                </button>
                <button onClick={() => handleGate(g.id, 'rejected')} className="rounded-lg border border-rose-200 dark:border-rose-900 px-3 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-400 cursor-pointer">
                  {tr(lang, 'Từ chối', 'Reject')}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Release Engine */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Rocket className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {tr(lang, 'Production Release Engine (TH95–TH97)', 'Production Release Engine (TH95–TH97)')}
          </h2>
        </div>

        <form onSubmit={handlePrepareRelease} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          <select value={relProjectId} onChange={(e) => setRelProjectId(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs">
            {activeProjects.map((p) => (
              <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
            ))}
          </select>
          <input value={relVersion} onChange={(e) => setRelVersion(e.target.value)} placeholder="1.0.0-rc1" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono" />
          <select value={relEnv} onChange={(e) => setRelEnv(e.target.value as 'preview' | 'production')} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs">
            <option value="preview">Preview (Ưu tiên)</option>
            <option value="production">Production (Chờ GATE 04)</option>
          </select>
          <button type="submit" disabled={role === 'viewer'} className="rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer">
            {tr(lang, 'Chuẩn bị phát hành', 'Prepare Release')}
          </button>
          <input
            value={relRollback}
            onChange={(e) => setRelRollback(e.target.value)}
            placeholder={tr(lang, 'Kế hoạch Rollback (tùy chọn)...', 'Rollback plan (optional)...')}
            className="md:col-span-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </form>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-3 px-4">{tr(lang, 'Dự án & Phiên bản', 'Project & Version')}</th>
                <th className="py-3 px-3">{tr(lang, 'Môi trường', 'Environment')}</th>
                <th className="py-3 px-3">{tr(lang, 'Kế hoạch Rollback', 'Rollback Plan')}</th>
                <th className="py-3 px-3">{tr(lang, 'Sẵn sàng', 'Readiness')}</th>
                <th className="py-3 px-4 text-right">{tr(lang, 'Trạng thái', 'Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {store.releases.map((rel) => {
                const prj = store.projects.find((p) => p.id === rel.projectId);
                return (
                  <tr key={rel.id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-white">{prj?.name || rel.projectId} · <span className="font-mono">{rel.version}</span></p>
                      <p className="text-[11px] font-mono text-slate-500">{rel.branch} · {tr(lang, 'Mô phỏng', 'Simulated')}</p>
                    </td>
                    <td className="py-3 px-3 capitalize">{rel.environment}</td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-400 max-w-xs">{rel.rollbackPlan}</td>
                    <td className="py-3 px-3 font-mono tabular-nums">{rel.readinessScore}%</td>
                    <td className="py-3 px-4 text-right font-mono text-[11px] font-medium text-blue-700 dark:text-blue-400">
                      {rel.status}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 3: Continuous Improvement */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Wrench className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {tr(lang, 'Cải tiến liên tục sau Go Live (TH98–TH99)', 'Continuous Improvement (TH98–TH99)')}
          </h2>
        </div>
        <div className="space-y-3">
          {store.improvements.map((imp) => {
            const prj = store.projects.find((p) => p.id === imp.projectId);
            return (
              <div key={imp.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-[11px] font-mono text-slate-500">
                    {prj?.code || imp.projectId} · {imp.category} · risk: {imp.riskLevel} · env: {imp.targetEnv} · {imp.status}
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{imp.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{imp.summary}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {imp.status === 'proposed' && (
                    <button onClick={() => handleImprovement(imp.id, 'approve_dev')} className="rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-medium text-white cursor-pointer">
                      {tr(lang, 'Duyệt sửa nhánh Dev', 'Approve Dev Fix')}
                    </button>
                  )}
                  {imp.status === 'awaiting_prod_gate' && (
                    <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      {tr(lang, 'Bị khóa bởi GATE 04', 'Locked by GATE 04')}
                    </span>
                  )}
                  {imp.status !== 'dismissed' && (
                    <button onClick={() => handleImprovement(imp.id, 'dismiss')} className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                      {tr(lang, 'Bỏ qua', 'Dismiss')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

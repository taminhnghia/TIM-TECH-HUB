import React, { useMemo, useState } from 'react';
import { Bot, Send, ShieldCheck, Loader2 } from 'lucide-react';
import type { AiTask, HubStore, Lang, RoleId } from '../types.ts';
import { formatDateTime, tr } from '../i18n.ts';
import { apiRequest } from '../api.ts';

interface AiOperationsViewProps {
  store: HubStore;
  lang: Lang;
  role: RoleId;
  geminiConfigured: boolean;
  initialProjectId?: string;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

const TASK_TYPES: Array<{ id: AiTask['type']; vi: string; en: string }> = [
  { id: 'production_readiness', vi: 'Đánh giá sẵn sàng vận hành', en: 'Production Readiness' },
  { id: 'configuration_planning', vi: 'Lập kế hoạch cấu hình', en: 'Configuration Planning' },
  { id: 'repository_audit', vi: 'Rà soát kiến trúc & repo', en: 'Repository Audit' },
  { id: 'security_review', vi: 'Rà soát bảo mật & quyền', en: 'Security Review' },
  { id: 'prompt_generation', vi: 'Sinh Prompt chuẩn hóa', en: 'Prompt Generation' },
  { id: 'testing_plan', vi: 'Lập kịch bản kiểm thử', en: 'Testing Plan' },
  { id: 'code_analysis', vi: 'Phân tích mã nguồn', en: 'Code Analysis' },
  { id: 'deployment_verification', vi: 'Xác minh triển khai', en: 'Deployment Verification' },
];

export const AiOperationsView: React.FC<AiOperationsViewProps> = ({
  store,
  lang,
  role,
  geminiConfigured,
  initialProjectId,
  onRefresh,
  onNotify,
}) => {
  const activeProjects = useMemo(
    () => store.projects.filter((p) => !p.isDeleted),
    [store.projects]
  );

  const [projectId, setProjectId] = useState<string>(initialProjectId || activeProjects[0]?.id || '');
  const [taskType, setTaskType] = useState<AiTask['type']>('production_readiness');
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [running, setRunning] = useState(false);

  const canRun = Boolean(store.roles.find((r) => r.id === role)?.canRunAiOps);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setRunning(true);
    try {
      await apiRequest<AiTask>('/api/ai/run', {
        method: 'POST',
        body: JSON.stringify({
          projectId: projectId || null,
          type: taskType,
          title: title.trim() || `${TASK_TYPES.find((t) => t.id === taskType)?.[lang]}`,
          prompt: prompt.trim(),
        }),
      });
      setTitle('');
      setPrompt('');
      await onRefresh();
      onNotify(
        tr(lang, 'Đã hoàn tất tác vụ AI Operations qua máy chủ.', 'AI Operations task completed via server API.')
      );
    } catch (err) {
      await onRefresh();
      onNotify(err instanceof Error ? err.message : 'AI task error', 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
            <Bot className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            {tr(lang, 'AI Operations Center', 'AI Operations Center')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              'Chỉ đọc metadata dự án được cấp quyền · Không truy cập secret · Không tự động thao tác tài khoản thật.',
              'Read-only metadata scope · Zero secret access · Never mutates external accounts autonomously.'
            )}
          </p>
        </div>
        <div className="text-xs font-mono text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          {geminiConfigured
            ? tr(lang, 'Máy chủ AI: Sẵn sàng (gemini-helium)', 'Server AI: Ready (gemini-helium)')
            : tr(lang, 'Máy chủ AI: Chờ cấu hình key', 'Server AI: Key required')}
        </div>
      </div>

      {/* Task Composer */}
      <form
        onSubmit={handleRun}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {tr(lang, 'Phạm vi dự án', 'Project Scope')}
            </span>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
            >
              <option value="">{tr(lang, 'Toàn bộ hệ sinh thái TIM', 'Entire TIM Ecosystem')}</option>
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {tr(lang, 'Loại tác vụ', 'Task Type')}
            </span>
            <select
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as AiTask['type'])}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
            >
              {TASK_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t[lang]}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {tr(lang, 'Tiêu đề tác vụ', 'Task Title')}
            </span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={tr(lang, 'Tùy chọn...', 'Optional...')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {tr(lang, 'Yêu cầu phân tích / kế hoạch (tuyệt đối không dán API key hay mật khẩu)', 'Analysis request (never include secrets or passwords)')}
          </span>
          <textarea
            rows={4}
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={tr(
              lang,
              'Ví dụ: Lập kế hoạch đưa dự án từ Experience lên Staging an toàn, liệt kê biến môi trường cần chuẩn bị và rủi ro bảo mật cần kiểm tra.',
              'Example: Draft a safe rollout plan from Experience to Staging, listing required env refs and security checks.'
            )}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tr(
              lang,
              'Công cụ được cấp: Project Registry Reader · Env Metadata Scanner (read-only)',
              'Tools granted: Project Registry Reader · Env Metadata Scanner (read-only)'
            )}
          </p>
          <button
            type="submit"
            disabled={!canRun || running}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
          >
            {running ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {tr(lang, 'Đang phân tích...', 'Running...')}
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                {tr(lang, 'Chạy tác vụ AI', 'Execute AI Task')}
              </>
            )}
          </button>
        </div>
      </form>

      {/* Task History */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          {tr(lang, `Lịch sử tác vụ AI (${store.aiTasks.length})`, `Task History (${store.aiTasks.length})`)}
        </h2>
        {store.aiTasks.map((task) => {
          const project = task.projectId
            ? store.projects.find((p) => p.id === task.projectId)
            : null;
          return (
            <article
              key={task.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {task.title}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">
                    {project ? `${project.name} (${project.code})` : tr(lang, 'Toàn hệ sinh thái', 'Ecosystem')}
                    {' · '}
                    {task.type}
                    {' · '}
                    {task.modelUsed || 'server'}
                    {' · '}
                    {formatDateTime(task.createdAt, lang)}
                  </p>
                </div>
                <span
                  className={`text-xs font-medium ${
                    task.status === 'completed'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : task.status === 'failed'
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-blue-700 dark:text-blue-400'
                  }`}
                >
                  {task.status}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 italic">
                {task.prompt}
              </p>
              {task.result && (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 p-4 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {task.result}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
};

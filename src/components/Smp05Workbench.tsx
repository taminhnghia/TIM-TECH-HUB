import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Wrench,
  GitCompare,
  ShieldCheck,
  Activity,
  Globe,
  Download,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import type { AutomatedFixRun, GeneratedPromptVersion, HubStore, Lang, RoleId } from '../types.ts';
import { apiRequest } from '../api.ts';
import { formatDateTime, tr } from '../i18n.ts';

/* -------------------------------------------------------------------------- */
/* 1. Prompt Version Diff & Owner Approval                                    */
/* -------------------------------------------------------------------------- */
export const PromptDiffPanel: React.FC<{
  prompts: GeneratedPromptVersion[];
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}> = ({ prompts, lang, role, onRefresh, onNotify }) => {
  const [leftId, setLeftId] = useState(prompts[1]?.id || prompts[0]?.id || '');
  const [rightId, setRightId] = useState(prompts[0]?.id || '');
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const left = prompts.find((p) => p.id === leftId);
  const right = prompts.find((p) => p.id === rightId);

  const diffRows = useMemo(() => {
    if (!left || !right) return [];
    const aLines = left.content.split('\n');
    const bLines = right.content.split('\n');
    const maxLen = Math.max(aLines.length, bLines.length);
    const rows: Array<{ line: number; kind: 'same' | 'added' | 'removed' | 'changed'; leftText: string; rightText: string }> = [];
    for (let i = 0; i < maxLen; i += 1) {
      const l = aLines[i] ?? '';
      const r = bLines[i] ?? '';
      if (l === r) rows.push({ line: i + 1, kind: 'same', leftText: l, rightText: r });
      else if (i >= aLines.length) rows.push({ line: i + 1, kind: 'added', leftText: '', rightText: r });
      else if (i >= bLines.length) rows.push({ line: i + 1, kind: 'removed', leftText: l, rightText: '' });
      else rows.push({ line: i + 1, kind: 'changed', leftText: l, rightText: r });
    }
    return rows;
  }, [left, right]);

  const changedCount = diffRows.filter((d) => d.kind !== 'same').length;

  const handleApprovePrompt = async (pv: GeneratedPromptVersion) => {
    setApprovingId(pv.id);
    try {
      await apiRequest(`/api/factory/prompts/${pv.id}/approve`, { method: 'POST' });
      await onRefresh();
      onNotify(tr(lang, `Owner đã phê duyệt ${pv.versionTag}.`, `Owner approved ${pv.versionTag}.`));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Approval failed', 'error');
    } finally {
      setApprovingId(null);
    }
  };

  if (prompts.length === 0) return null;

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <GitCompare className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          {tr(lang, 'So sánh phiên bản Prompt (Diff) & Phê duyệt Owner', 'Prompt Version Diff & Owner Approval')}
        </div>
        <span className="text-[11px] font-mono text-slate-500">
          {changedCount} {tr(lang, 'dòng khác biệt', 'diff lines')}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <select
          value={leftId}
          onChange={(e) => setLeftId(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
        >
          {prompts.map((p) => (
            <option key={p.id} value={p.id}>
              A: {p.versionTag} — {p.title}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <select
            value={rightId}
            onChange={(e) => setRightId(e.target.value)}
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
          >
            {prompts.map((p) => (
              <option key={p.id} value={p.id}>
                B: {p.versionTag} — {p.title}
              </option>
            ))}
          </select>
          {right && !right.approved && (
            <button
              onClick={() => handleApprovePrompt(right)}
              disabled={approvingId === right.id || role !== 'owner'}
              title={role !== 'owner' ? tr(lang, 'Chỉ Owner được phê duyệt', 'Owner only') : undefined}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {approvingId === right.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
              {tr(lang, 'Duyệt B', 'Approve B')}
            </button>
          )}
        </div>
      </div>

      {right?.approved && (
        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {tr(lang, `${right.versionTag} đã được phê duyệt`, `${right.versionTag} approved`)}
          {right.approvedBy ? ` (${right.approvedBy})` : ''}
        </p>
      )}

      <div className="max-h-72 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-[11px] font-mono">
        {diffRows.slice(0, 120).map((row) => (
          <div
            key={row.line}
            className={`grid grid-cols-1 md:grid-cols-2 border-b border-slate-800/70 ${
              row.kind === 'added'
                ? 'bg-emerald-950/50 text-emerald-300'
                : row.kind === 'removed'
                  ? 'bg-rose-950/50 text-rose-300'
                  : row.kind === 'changed'
                    ? 'bg-amber-950/40 text-amber-200'
                    : 'text-slate-400'
            }`}
          >
            <div className="px-2.5 py-1 border-r border-slate-800/70 truncate">
              <span className="inline-block w-7 text-slate-600 select-none">{row.line}</span>
              {row.leftText || ' '}
            </div>
            <div className="px-2.5 py-1 truncate">{row.rightText || ' '}</div>
          </div>
        ))}
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Automated Fix Engine & Honest Execution Logs                            */
/* -------------------------------------------------------------------------- */
export const AutomatedFixEnginePanel: React.FC<{
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}> = ({ store, lang, role, onRefresh, onNotify }) => {
  const [logText, setLogText] = useState('');
  const [branch, setBranch] = useState('smp05/auto-fix');
  const [projectId, setProjectId] = useState(store.projects.find((p) => !p.isDeleted)?.id || '');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (logText.trim().length < 5) {
      onNotify(tr(lang, 'Vui lòng dán log build/CI tối thiểu 5 ký tự.', 'Paste build/CI log (min 5 chars).'), 'error');
      return;
    }
    setSubmitting(true);
    try {
      const created = await apiRequest<AutomatedFixRun>('/api/factory/fix-runs', {
        method: 'POST',
        body: JSON.stringify({
          projectId: projectId || null,
          branch: branch.trim() || 'smp05/auto-fix',
          logText: logText.trim(),
          evidenceUrl: evidenceUrl.trim() || undefined,
        }),
      });
      setLogText('');
      setEvidenceUrl('');
      await onRefresh();
      onNotify(
        tr(
          lang,
          `Đã phân loại lỗi ${created.category} (MANUAL_HANDOFF — không tự ghi đè code).`,
          `Classified ${created.category} (MANUAL_HANDOFF — never auto-overwrites code).`
        )
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Analysis failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleAnalyze}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Wrench className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          {tr(lang, 'Automated Fix Engine (Phân tích Build / CI Log)', 'Automated Fix Engine (Build / CI Log Classifier)')}
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {tr(
            lang,
            'Phân loại lỗi thực từ log đã lọc secret và tạo phương án sửa an toàn. Ghi trạng thái MANUAL_HANDOFF (không tự tuyên bố đã sửa code khi chưa có PR/CI).',
            'Classifies real secret-free logs and creates safe remediation plans. Recorded as MANUAL_HANDOFF until a PR/CI verifies the fix.'
          )}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            {store.projects.filter((p) => !p.isDeleted).map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </select>
          <input
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="smp05/auto-fix"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
          />
          <input
            value={evidenceUrl}
            onChange={(e) => setEvidenceUrl(e.target.value)}
            placeholder="https://github.com/.../actions/runs/..."
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </div>
        <textarea
          rows={4}
          value={logText}
          onChange={(e) => setLogText(e.target.value)}
          placeholder={tr(lang, 'Dán log lỗi npm ci / tsc / vite build / eslint tại đây (KHÔNG dán secret)...', 'Paste npm ci / tsc / vite build / eslint error log here (NO secrets)...')}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
        />
        <button
          type="submit"
          disabled={submitting || role === 'viewer'}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
        >
          {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}
          {tr(lang, 'Phân loại & Lưu kế hoạch sửa', 'Classify & Save Fix Plan')}
        </button>
      </form>

      {/* Persisted Fix Runs */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
          {tr(lang, `Lịch sử phân tích lỗi đã lưu (${store.automatedFixRuns.length})`, `Persisted Fix Runs (${store.automatedFixRuns.length})`)}
        </h3>
        {store.automatedFixRuns.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs text-slate-500">
            {tr(lang, 'Chưa có vòng phân tích lỗi nào. Hãy dán một log lỗi build/CI ở trên để thử nghiệm.', 'No fix runs yet. Paste a build/CI error log above to analyze.')}
          </div>
        ) : (
          store.automatedFixRuns.map((run) => (
            <article key={run.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-mono">
                  <span className="font-semibold text-slate-900 dark:text-white">{run.category}</span>
                  <span className="rounded border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300 px-1.5 py-0.5 text-[10px]">
                    {run.status}
                  </span>
                  <span className="text-slate-500">{run.branch}</span>
                  <span className="text-slate-500">cost: {run.costStatus}</span>
                </div>
                <span className="text-[11px] text-slate-500">{formatDateTime(run.createdAt, lang)}</span>
              </div>
              <ul className="list-disc pl-5 text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
                {run.remediationPlan.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
              {run.suggestedCommand && (
                <code className="block rounded bg-slate-950 text-emerald-300 px-3 py-1.5 text-[11px] font-mono">
                  $ {run.suggestedCommand}
                </code>
              )}
            </article>
          ))
        )}
      </section>

      {/* Honest Execution Logs */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
          <Activity className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          {tr(lang, `Nhật ký thực thi AI Factory (${store.factoryExecutionLogs.length})`, `Factory Execution Logs (${store.factoryExecutionLogs.length})`)}
        </div>
        {store.factoryExecutionLogs.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            {tr(lang, 'Chưa có bản ghi thực thi mới. Các thao tác duyệt prompt, duyệt gate và phân tích lỗi sẽ được ghi bền vững tại đây.', 'No execution logs yet. Prompt approvals, gate decisions, and fix analyses are persisted here.')}
          </p>
        ) : (
          <div className="max-h-60 overflow-auto divide-y divide-slate-100 dark:divide-slate-800">
            {store.factoryExecutionLogs.slice(0, 30).map((log) => (
              <div key={log.id} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px]">
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-blue-700 dark:text-blue-400 mr-2">[{log.status}]</span>
                  <span className="font-medium text-slate-900 dark:text-white mr-2">{log.action}</span>
                  <span className="text-slate-600 dark:text-slate-400">{log.detail}</span>
                </div>
                <span className="text-slate-500 shrink-0">{log.actor} · {formatDateTime(log.at, lang)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. SSRF-Safe Deployment Probe & Names-Only Env Checklist                   */
/* -------------------------------------------------------------------------- */
interface EnvChecklistResponse {
  schemaVersion: string;
  securityNote: string;
  serverKeys: Array<{ key: string; service: string; requiredIn: string[]; note: string; presentInServerEnv: boolean }>;
  missingServerKeysCount: number;
  generatedAt: string;
}

export const DeploymentProbeAndEnvPanel: React.FC<{
  lang: Lang;
  role: RoleId;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}> = ({ lang, role, onNotify }) => {
  const [targetUrl, setTargetUrl] = useState('https://tim-tech-hub.vercel.app/');
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    url: string;
    reachable: boolean;
    httpStatus: number | null;
    latencyMs: number;
    status: string;
    error?: string;
    checkedAt: string;
  } | null>(null);
  const [checklist, setChecklist] = useState<EnvChecklistResponse | null>(null);
  const [loadingEnv, setLoadingEnv] = useState(false);

  const loadChecklist = useCallback(async () => {
    setLoadingEnv(true);
    try {
      const res = await apiRequest<EnvChecklistResponse>('/api/smp05/env-checklist');
      setChecklist(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Load env checklist failed', 'error');
    } finally {
      setLoadingEnv(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadChecklist();
  }, [loadChecklist]);

  const handleProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    setProbing(true);
    setProbeResult(null);
    try {
      const res = await apiRequest<typeof probeResult>('/api/smp05/deployments/probe', {
        method: 'POST',
        body: JSON.stringify({ url: targetUrl.trim() }),
      });
      setProbeResult(res);
      onNotify(
        res?.reachable
          ? tr(lang, `URL phản hồi HTTP ${res.httpStatus} (${res.latencyMs}ms).`, `URL responded HTTP ${res.httpStatus} (${res.latencyMs}ms).`)
          : tr(lang, `Kiểm tra thất bại: ${res?.error || res?.httpStatus}`, `Probe failed: ${res?.error || res?.httpStatus}`),
        res?.reachable ? 'info' : 'error'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SSRF / probe blocked', 'error');
    } finally {
      setProbing(false);
    }
  };

  const exportMarkdown = () => {
    if (!checklist) return;
    const lines = [
      `# TIM TECH HUB — Environment Key Checklist (${checklist.schemaVersion})`,
      '',
      `> ${checklist.securityNote}`,
      '',
      '| Key Name | Service | Environments | Server Present | Note |',
      '| --- | --- | --- | --- | --- |',
      ...checklist.serverKeys.map(
        (k) => `| \`${k.key}\` | ${k.service} | ${k.requiredIn.join(', ')} | ${k.presentInServerEnv ? 'PRESENT' : 'MISSING'} | ${k.note} |`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tim-tech-hub-env-checklist.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleProbe}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Globe className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          {tr(lang, 'Kiểm tra HTTPS Deployment thực tế (SSRF-Protected)', 'Live HTTPS Deployment Probe (SSRF-Protected)')}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
            placeholder="https://your-preview.vercel.app/"
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
          />
          <button
            type="submit"
            disabled={probing || role === 'viewer'}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer shrink-0"
          >
            {probing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
            {tr(lang, 'Probe HTTPS', 'Probe HTTPS')}
          </button>
        </div>
        {probeResult && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-[11px] font-mono flex flex-wrap items-center gap-3">
            <span className={probeResult.reachable ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-700 dark:text-rose-400 font-semibold'}>
              {probeResult.status}
            </span>
            <span>HTTP: {probeResult.httpStatus ?? 'N/A'}</span>
            <span>Latency: {probeResult.latencyMs}ms</span>
            {probeResult.error && <span className="text-rose-600">{probeResult.error}</span>}
          </div>
        )}
      </form>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              {tr(lang, 'Env Checklist (Chỉ hiển thị TÊN BIẾN)', 'Env Checklist (Key Names Only)')}
            </h3>
            <p className="text-[11px] text-slate-500">{checklist?.securityNote}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={loadChecklist}
              disabled={loadingEnv}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-medium cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loadingEnv ? 'animate-spin' : ''}`} />
              {tr(lang, 'Tải lại', 'Reload')}
            </button>
            <button
              onClick={exportMarkdown}
              disabled={!checklist}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white cursor-pointer"
            >
              <Download className="w-3 h-3" />
              {tr(lang, 'Xuất Checklist .md', 'Export .md')}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                <th className="py-1.5 pr-3">Key Name</th>
                <th className="py-1.5 pr-3">Environments</th>
                <th className="py-1.5 pr-3">Status</th>
                <th className="py-1.5">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(checklist?.serverKeys || []).map((item) => (
                <tr key={item.key}>
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-900 dark:text-white">{item.key}</td>
                  <td className="py-2 pr-3 text-[11px] text-slate-500">{item.requiredIn.join(', ')}</td>
                  <td className="py-2 pr-3">
                    {item.presentInServerEnv ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" /> PRESENT
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="w-3 h-3" /> MISSING
                      </span>
                    )}
                  </td>
                  <td className="py-2 text-[11px] text-slate-500">{item.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

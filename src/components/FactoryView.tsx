import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  Bot,
  FileCode2,
  Cpu,
  Repeat,
  Wallet,
  Copy,
  Check,
  ArrowRight,
  Loader2,
  Pause,
  Play,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import type { HubStore, Lang, ModuleId, RoleId } from '../types.ts';
import { formatDateTime, tr } from '../i18n.ts';
import { apiRequest } from '../api.ts';
import { AutomatedFixEnginePanel, PromptDiffPanel } from './Smp05Workbench.tsx';

interface FactoryViewProps {
  store: HubStore;
  lang: Lang;
  role: RoleId;
  geminiConfigured: boolean;
  onRefresh: () => Promise<void>;
  onNavigate: (m: ModuleId, projectId?: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

type FactoryTab = 'one_command' | 'agents' | 'prompts' | 'fix_engine' | 'gateways' | 'iterations' | 'costs';

export const FactoryView: React.FC<FactoryViewProps> = ({
  store,
  lang,
  role,
  geminiConfigured,
  onRefresh,
  onNavigate,
  onNotify,
}) => {
  const [tab, setTab] = useState<FactoryTab>('one_command');

  // One Command state
  const [ideaText, setIdeaText] = useState(() => {
    try {
      const draft = sessionStorage.getItem('tim-factory-draft') || '';
      if (draft) sessionStorage.removeItem('tim-factory-draft');
      return draft;
    } catch {
      return '';
    }
  });
  const [runningOneCmd, setRunningOneCmd] = useState(false);
  const [promotingId, setPromotingId] = useState<string | null>(null);

  // Prompt Engine state
  const [promptProjectId, setPromptProjectId] = useState<string>(store.projects.find((p) => !p.isDeleted)?.id || '');
  const [promptKind, setPromptKind] = useState<'super_mega_prompt' | 'ultra_prompt' | 'iteration_upgrade'>('super_mega_prompt');
  const [promptGoal, setPromptGoal] = useState('');
  const [generatingPrompt, setGeneratingPrompt] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Gateway & Iteration & Costs state
  const [testingGwId, setTestingGwId] = useState<string | null>(null);
  const [steppingIterId, setSteppingIterId] = useState<string | null>(null);

  const activeProjects = useMemo(() => store.projects.filter((p) => !p.isDeleted), [store.projects]);
  const totalAgentSpent = useMemo(
    () => store.factoryAgents.reduce((s, a) => s + a.spentUsd, 0),
    [store.factoryAgents]
  );
  const totalAgentBudget = useMemo(
    () => store.factoryAgents.reduce((s, a) => s + a.budgetUsd, 0),
    [store.factoryAgents]
  );
  const costChartData = useMemo(
    () =>
      store.costBudgets.map((c) => ({
        name: c.scopeLabel.length > 18 ? `${c.scopeLabel.slice(0, 16)}…` : c.scopeLabel,
        spent: c.spentUsd,
        cap: c.monthlyCapUsd,
      })),
    [store.costBudgets]
  );

  const handleOneCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ideaText.trim().length < 10) {
      onNotify(tr(lang, 'Vui lòng mô tả ý tưởng tối thiểu 10 ký tự.', 'Please describe your idea (min 10 chars).'), 'error');
      return;
    }
    setRunningOneCmd(true);
    try {
      await apiRequest('/api/factory/one-command', {
        method: 'POST',
        body: JSON.stringify({ requestText: ideaText.trim() }),
      });
      setIdeaText('');
      await onRefresh();
      onNotify(tr(lang, 'Đã phân tích One Command bằng Gemini và tạo cổng GATE 01.', 'Blueprint created via Gemini and queued at GATE 01.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'One Command failed', 'error');
    } finally {
      setRunningOneCmd(false);
    }
  };

  const handlePromote = async (bpId: string) => {
    setPromotingId(bpId);
    try {
      await apiRequest(`/api/factory/blueprints/${bpId}/promote`, { method: 'POST' });
      await onRefresh();
      onNotify(
        tr(
          lang,
          'Đã tạo Project 360, bản nháp SMP01 và Durable Workflow dừng chờ Owner duyệt GATE 01.',
          'Created Project 360, draft SMP01, and workflow paused at GATE 01 awaiting Owner approval.'
        )
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Promote failed', 'error');
    } finally {
      setPromotingId(null);
    }
  };

  const handleToggleAgent = async (agentId: string, enabled: boolean) => {
    try {
      await apiRequest(`/api/factory/agents/${agentId}`, {
        method: 'PUT',
        body: JSON.stringify({ enabled }),
      });
      await onRefresh();
      onNotify(tr(lang, enabled ? 'Đã kích hoạt agent.' : 'Đã tạm dừng agent.', enabled ? 'Agent enabled.' : 'Agent paused.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleUpdateAgentBudget = async (agentId: string, budgetUsd: number) => {
    try {
      await apiRequest(`/api/factory/agents/${agentId}`, {
        method: 'PUT',
        body: JSON.stringify({ budgetUsd }),
      });
      await onRefresh();
      onNotify(tr(lang, 'Đã cập nhật trần ngân sách agent.', 'Agent budget cap updated.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleGeneratePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptGoal.trim()) return;
    setGeneratingPrompt(true);
    try {
      await apiRequest('/api/factory/prompts/generate', {
        method: 'POST',
        body: JSON.stringify({
          projectId: promptProjectId || null,
          kind: promptKind,
          goal: promptGoal.trim(),
        }),
      });
      setPromptGoal('');
      await onRefresh();
      onNotify(tr(lang, 'Đã sinh phiên bản prompt mới bằng Gemini.', 'New versioned prompt generated via Gemini.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Prompt generation failed', 'error');
    } finally {
      setGeneratingPrompt(false);
    }
  };

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
  };

  const handleTestGateway = async (gwId: string) => {
    setTestingGwId(gwId);
    try {
      const res = await apiRequest<{ lastCheckMessage: string }>(`/api/factory/dev-gateways/${gwId}/test`, {
        method: 'POST',
      });
      await onRefresh();
      onNotify(res.lastCheckMessage || 'Checked');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Test failed', 'error');
    } finally {
      setTestingGwId(null);
    }
  };

  const handleIterationStep = async (iterId: string, action: 'step' | 'pause' = 'step') => {
    setSteppingIterId(iterId);
    try {
      await apiRequest(`/api/factory/iterations/${iterId}/step`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await onRefresh();
      onNotify(
        action === 'pause'
          ? tr(lang, 'Đã tạm dừng vòng lặp cải tiến.', 'Iteration loop paused.')
          : tr(lang, 'Đã hoàn tất 1 vòng lặp mô phỏng có kiểm soát.', 'Completed 1 bounded simulated round.')
      );
    } catch (err) {
      await onRefresh();
      onNotify(err instanceof Error ? err.message : 'Stopped', 'error');
    } finally {
      setSteppingIterId(null);
    }
  };

  const handleToggleCostAutoStop = async (id: string, autoStopEnabled: boolean) => {
    try {
      await apiRequest(`/api/factory/costs/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ autoStopEnabled }),
      });
      await onRefresh();
      onNotify(tr(lang, 'Đã cập nhật cơ chế tự dừng ngân sách.', 'Budget auto-stop rule updated.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleUpdateCostCap = async (id: string, monthlyCapUsd: number) => {
    try {
      await apiRequest(`/api/factory/costs/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ monthlyCapUsd }),
      });
      await onRefresh();
      onNotify(tr(lang, 'Đã cập nhật trần ngân sách tháng.', 'Monthly budget cap updated.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const tabs: Array<{ id: FactoryTab; labelVi: string; labelEn: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'one_command', labelVi: 'One Command', labelEn: 'One Command', icon: Sparkles },
    { id: 'agents', labelVi: `Đội ngũ Agent (${store.factoryAgents.length})`, labelEn: `Multi-Agent (${store.factoryAgents.length})`, icon: Bot },
    { id: 'prompts', labelVi: 'Prompt Engine & Diff', labelEn: 'Prompt Engine & Diff', icon: FileCode2 },
    { id: 'fix_engine', labelVi: 'Fix Engine & Logs', labelEn: 'Fix Engine & Logs', icon: Wrench },
    { id: 'gateways', labelVi: 'Dev Gateway', labelEn: 'Dev Gateway', icon: Cpu },
    { id: 'iterations', labelVi: 'Auto Iteration', labelEn: 'Auto Iteration', icon: Repeat },
    { id: 'costs', labelVi: 'AI Cost Control', labelEn: 'AI Cost Control', icon: Wallet },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {tr(lang, 'AI Software Factory · SMP05 (V3.1.0)', 'AI Software Factory · SMP05 (V3.1.0)')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tr(
              lang,
              'Từ một yêu cầu ngôn ngữ tự nhiên đến kế hoạch dự án, đội ngũ 16 Agent, Prompt Engine có phiên bản và vòng lặp có trần chi phí · Gemini Server: ',
              'From one natural-language command to blueprint, 16 agents, versioned prompts, and bounded iteration · Gemini Server: '
            )}
            <span className={geminiConfigured ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-amber-700 dark:text-amber-400 font-medium'}>
              {geminiConfigured ? tr(lang, 'Sẵn sàng (Live)', 'Configured (Live)') : tr(lang, 'Chưa cấu hình', 'Not configured')}
            </span>
          </p>
        </div>
        <button
          onClick={() => onNavigate('release_center')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          {tr(lang, 'Mở cổng phê duyệt GATE 01–04', 'Open GATE 01–04 Center')}
        </button>
      </div>

      {/* Horizontal Tab Bar */}
      <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-800 w-fit">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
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

      {/* TAB 1: ONE COMMAND */}
      {tab === 'one_command' && (
        <div className="space-y-5">
          <form onSubmit={handleOneCommand} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr(lang, 'Khởi tạo dự án bằng một lệnh (Live Gemini API)', 'One Command Project Creation (Live Gemini API)')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(
                    lang,
                    'Nhập ý tưởng bằng tiếng Việt hoặc tiếng Anh. AI phân tích 14 hạng mục chiến lược, kiến trúc, chi phí và tự đưa vào cổng GATE 01 chờ duyệt.',
                    'Describe your idea in VI or EN. AI analyzes market, customers, competitors, architecture, costs, and risks, then queues GATE 01.'
                  )}
                </p>
              </div>
              <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 shrink-0">
                gemini-helium · Live
              </span>
            </div>
            <textarea
              value={ideaText}
              onChange={(e) => setIdeaText(e.target.value)}
              rows={3}
              placeholder={tr(
                lang,
                'Ví dụ: Xây dựng nền tảng đặt lịch khám nha khoa thông minh cho chuỗi phòng khám DENHUB có nhắc lịch Zalo/Email và quản lý hồ sơ khách hàng...',
                'Example: Build a smart booking and loyalty platform for dental clinics with email reminders and staff scheduling...'
              )}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr(
                  lang,
                  'Không nhập mật khẩu, OTP hoặc API key vào ô này. Mọi thay đổi Production đều bị khóa trước GATE 04.',
                  'Never enter passwords, OTPs, or API keys. Production remains locked until GATE 04.'
                )}
              </p>
              <button
                type="submit"
                disabled={runningOneCmd || role === 'viewer'}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                {runningOneCmd ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {tr(lang, 'Phân tích & Tạo Blueprint', 'Analyze & Create Blueprint')}
              </button>
            </div>
          </form>

          <div className="space-y-4">
            {store.factoryBlueprints.map((bp) => (
              <div key={bp.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {bp.code} · {bp.modelUsed} · {formatDateTime(bp.createdAt, lang)} ·{' '}
                      <span className={bp.status === 'promoted' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-amber-700 dark:text-amber-400 font-medium'}>
                        {bp.status === 'promoted'
                          ? tr(lang, 'Đã chuyển thành Project 360', 'Promoted to Project 360')
                          : tr(lang, 'Chờ duyệt GATE 01', 'Awaiting GATE 01')}
                      </span>
                    </p>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-1">{bp.title}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{bp.summary}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!bp.linkedProjectId ? (
                      <button
                        onClick={() => handlePromote(bp.id)}
                        disabled={promotingId === bp.id || role === 'viewer'}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        {promotingId === bp.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRight className="w-3.5 h-3.5" />}
                        {tr(lang, 'Duyệt & Tạo Project 360', 'Approve & Create Project')}
                      </button>
                    ) : (
                      <button
                        onClick={() => onNavigate('projects')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {tr(lang, 'Mở Project 360', 'Open Project 360')}
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white mb-1">{tr(lang, 'Thị trường & Khách hàng', 'Market & Customers')}</p>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{bp.market} {bp.customers}</p>
                  </div>
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white mb-1">{tr(lang, 'Đối thủ & Định vị', 'Competitors & Positioning')}</p>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{bp.competitors} {bp.positioning}</p>
                  </div>
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white mb-1">{tr(lang, 'Mô hình kinh doanh & Chi phí', 'Business Model & Est. Cost')}</p>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      {bp.businessModel} · <span className="font-mono font-semibold text-slate-900 dark:text-white">~${bp.estimatedCostUsd}/mo</span>
                    </p>
                  </div>
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white mb-1">{tr(lang, 'Kiến trúc nghiệp vụ & kỹ thuật', 'Business & Tech Architecture')}</p>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{bp.businessArch} — {bp.techArch}</p>
                  </div>
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white mb-1">{tr(lang, 'Phạm vi tính năng & UI/UX', 'Feature Scope & UI/UX')}</p>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{bp.features.join(' · ')}. {bp.uiUxPlan}</p>
                  </div>
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white mb-1">{tr(lang, 'Rủi ro & Tiêu chí nghiệm thu', 'Risks & Acceptance')}</p>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{bp.risks.join(' · ')} / {bp.acceptanceCriteria.join(' · ')}</p>
                  </div>
                </div>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                  Stack: {bp.recommendedStack.join(', ')} · Services: {bp.recommendedServices.join(', ')} · Roadmap: {bp.roadmap.join(' → ')}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: MULTI-AGENT ORCHESTRATION */}
      {tab === 'agents' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Agent đang bật', 'Enabled Agents')}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {store.factoryAgents.filter((a) => a.enabled).length}/{store.factoryAgents.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Chi phí ước tính đã dùng', 'Estimated Spend')}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                ${totalAgentSpent.toFixed(2)} <span className="text-sm font-normal text-slate-400">/ ${totalAgentBudget}</span>
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Nguyên tắc an toàn', 'Safety Policy')}</p>
              <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300 leading-relaxed">
                {tr(lang, 'Least-privilege · Không tự push Production · Chặn lộ bí mật', 'Least-privilege · No auto prod push · Zero secret access')}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[820px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4">{tr(lang, 'Agent & Nhiệm vụ', 'Agent & Mission')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Phạm vi quyền', 'Permission Scope')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Token / Chi phí', 'Tokens / Spend')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Trần ngân sách', 'Budget Cap')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Trạng thái', 'Status')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Điều khiển', 'Control')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {store.factoryAgents.map((agent) => (
                  <tr key={agent.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 max-w-xs">
                      <p className="font-semibold text-slate-900 dark:text-white">{agent.name}</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">{agent.mission}</p>
                      <p className="text-[11px] font-mono text-slate-400 mt-0.5">{agent.lastTask}</p>
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-300 max-w-[190px]">{agent.permissionScope}</td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {agent.tokenUsage.toLocaleString()} tok<br />
                      <span className="text-slate-500">${agent.spentUsd.toFixed(2)}</span>
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="number"
                        min={0}
                        defaultValue={agent.budgetUsd}
                        onBlur={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val) && val !== agent.budgetUsd) {
                            handleUpdateAgentBudget(agent.id, val);
                          }
                        }}
                        disabled={role === 'viewer'}
                        className="w-20 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 font-mono tabular-nums text-xs"
                      />
                    </td>
                    <td className={`py-3 px-3 font-medium ${
                      agent.status === 'budget_stopped'
                        ? 'text-rose-700 dark:text-rose-400'
                        : agent.enabled
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500'
                    }`}>
                      {agent.status === 'budget_stopped'
                        ? tr(lang, 'Dừng do ngân sách', 'Budget stopped')
                        : agent.enabled
                        ? tr(lang, 'Sẵn sàng', 'Ready')
                        : tr(lang, 'Tạm dừng', 'Paused')}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => handleToggleAgent(agent.id, !agent.enabled)}
                        disabled={role === 'viewer'}
                        className="text-blue-700 dark:text-blue-400 hover:underline font-medium disabled:opacity-40 cursor-pointer"
                      >
                        {agent.enabled ? tr(lang, 'Tạm dừng', 'Pause') : tr(lang, 'Bật lại', 'Enable')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: PROMPT ENGINE */}
      {tab === 'prompts' && (
        <div className="space-y-5">
          <form onSubmit={handleGeneratePrompt} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">{tr(lang, 'Dự án liên kết', 'Project')}</label>
                <select
                  value={promptProjectId}
                  onChange={(e) => setPromptProjectId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">{tr(lang, 'Toàn hệ sinh thái TIM', 'Entire TIM ecosystem')}</option>
                  {activeProjects.map((p) => (
                    <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">{tr(lang, 'Loại Prompt', 'Prompt Kind')}</label>
                <select
                  value={promptKind}
                  onChange={(e) => setPromptKind(e.target.value as typeof promptKind)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="super_mega_prompt">Super Mega Prompt (SMP)</option>
                  <option value="ultra_prompt">Ultra Prompt</option>
                  <option value="iteration_upgrade">Iteration Upgrade Prompt</option>
                </select>
              </div>
            </div>
            <textarea
              value={promptGoal}
              onChange={(e) => setPromptGoal(e.target.value)}
              rows={2}
              placeholder={tr(lang, 'Mục tiêu phiên bản mới (tự kế thừa Knowledge Base & điều kiện bảo toàn tính năng cũ)...', 'Goal for next version (inherits Knowledge Base and preservation rules)...')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={generatingPrompt || role === 'viewer'}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
              >
                {generatingPrompt ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileCode2 className="w-3.5 h-3.5" />}
                {tr(lang, 'Sinh phiên bản SMP mới (Live Gemini)', 'Generate Next SMP Version')}
              </button>
            </div>
          </form>

          <div className="space-y-4">
            {store.promptVersions.map((pv) => (
              <div key={pv.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono text-blue-700 dark:text-blue-400">
                      {pv.versionTag} · {pv.kind} · {pv.modelUsed} · {formatDateTime(pv.createdAt, lang)}
                    </p>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">{pv.title}</h3>
                  </div>
                  <button
                    onClick={() => copyText(pv.id, pv.content)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {copiedId === pv.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === pv.id ? tr(lang, 'Đã sao chép', 'Copied') : tr(lang, 'Sao chép', 'Copy')}
                  </button>
                </div>
                <pre className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3.5 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap font-mono leading-relaxed max-h-64 overflow-y-auto">
                  {pv.content}
                </pre>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tr(lang, 'Điều kiện bảo toàn: ', 'Preservation rules: ')}
                  {pv.preservationConstraints.join(' · ')}
                </p>
              </div>
            ))}
          </div>
          <PromptDiffPanel
            prompts={store.promptVersions}
            lang={lang}
            role={role}
            onRefresh={onRefresh}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB 3B: SMP05 AUTOMATED FIX ENGINE & EXECUTION LOGS */}
      {tab === 'fix_engine' && (
        <AutomatedFixEnginePanel
          store={store}
          lang={lang}
          role={role}
          onRefresh={onRefresh}
          onNotify={onNotify}
        />
      )}

      {/* TAB 4: DEV GATEWAY */}
      {tab === 'gateways' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {store.devGateways.map((gw) => (
            <div key={gw.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{gw.name}</h3>
                  <span className={`text-xs font-medium ${
                    gw.status === 'server_configured'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : gw.status === 'manual_handoff'
                      ? 'text-blue-700 dark:text-blue-400'
                      : 'text-slate-500'
                  }`}>
                    {gw.status === 'server_configured'
                      ? tr(lang, 'Sẵn sàng phía máy chủ', 'Server Configured')
                      : gw.status === 'manual_handoff'
                      ? tr(lang, 'Chuyển giao thủ công', 'Manual Handoff')
                      : tr(lang, 'Chưa kết nối', 'Not Connected')}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{gw.endpointNote}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {gw.handoffGuide}
                </p>
                {gw.lastCheckMessage && (
                  <p className="text-[11px] font-mono text-slate-500">{gw.lastCheckMessage}</p>
                )}
              </div>
              <div className="flex justify-end">
                <button
                  onClick={() => handleTestGateway(gw.id)}
                  disabled={testingGwId === gw.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {testingGwId === gw.id ? tr(lang, 'Đang kiểm tra...', 'Checking...') : tr(lang, 'Kiểm tra trung thực', 'Test Honestly')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 5: AUTO ITERATION ENGINE */}
      {tab === 'iterations' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
            {tr(
              lang,
              'Chế độ mô phỏng có giới hạn (Bounded Loop): không bao giờ chạy vô hạn. Hệ thống tự dừng khi đạt số vòng tối đa, chạm trần ngân sách, gặp lỗi chặn hoặc chờ quyết định GATE 02.',
              'Bounded simulated loop: never runs infinitely. Auto-stops on max rounds, budget cap, blocking error, or GATE 02 decision.'
            )}
          </div>
          {store.iterationRuns.map((run) => (
            <div key={run.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-mono text-slate-500 tabular-nums">
                    {tr(lang, 'Vòng', 'Round')} {run.currentRound}/{run.maxRounds} · ${run.spentUsd.toFixed(2)}/${run.budgetCapUsd} · {tr(lang, 'Mô phỏng', 'Simulated')}
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">{run.title}</h3>
                  {run.stopReason && (
                    <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">{run.stopReason}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleIterationStep(run.id, 'pause')}
                    disabled={steppingIterId === run.id || role === 'viewer'}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    {tr(lang, 'Tạm dừng', 'Pause')}
                  </button>
                  <button
                    onClick={() => handleIterationStep(run.id, 'step')}
                    disabled={steppingIterId === run.id || role === 'viewer'}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {tr(lang, 'Chạy thêm 1 vòng', 'Run 1 Round')}
                  </button>
                </div>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                {run.rounds.map((r) => (
                  <div key={r.round} className="py-3 text-xs space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-white font-mono">
                      Round #{r.round} · {r.stageSummary} ·{' '}
                      {r.costUsd !== null ? `$${r.costUsd.toFixed(2)}` : 'cost: NOT_AVAILABLE'} ·{' '}
                      {r.tokens !== null ? `${r.tokens.toLocaleString()} tok` : 'tokens: NOT_AVAILABLE'}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">{r.requirementsDiff}</p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {tr(lang, 'Bảo mật:', 'Security:')} {r.securityNotes.join(' · ')}
                      {r.errorsFound.length > 0 ? ` · ${tr(lang, 'Lỗi:', 'Errors:')} ${r.errorsFound.join('; ')}` : ''}
                    </p>
                    <p className="text-blue-700 dark:text-blue-400 font-mono">{r.upgradePrompt}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 6: AI COST CONTROLLER */}
      {tab === 'costs' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Phân bổ chi phí & trần ngân sách AI (USD/tháng)', 'AI Spend vs Monthly Cap (USD)')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
              {tr(
                lang,
                'Số liệu demo/ước tính nội bộ. Hệ thống tuyệt đối không tự mua thêm quota hoặc nâng cấp gói trả phí.',
                'Estimated/demo metrics. System never auto-purchases quota or upgrades paid tiers.'
              )}
            </p>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={costChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 8,
                      border: '1px solid rgba(148,163,184,0.3)',
                      background: '#0F172A',
                      color: '#F8FAFC',
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="spent" name="Spent ($)" fill="#1D4ED8" radius={[4, 4, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="cap" name="Cap ($)" fill="#CBD5E1" radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4">{tr(lang, 'Phạm vi', 'Scope')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Loại', 'Type')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Đã dùng', 'Spent')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Token / Worker', 'Tokens / Worker')}</th>
                  <th className="py-3 px-3">{tr(lang, 'Trần tháng ($)', 'Monthly Cap ($)')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Tự dừng', 'Auto-Stop')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {store.costBudgets.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">{c.scopeLabel}</td>
                    <td className="py-3 px-3 capitalize text-slate-500">{c.scopeType}</td>
                    <td className="py-3 px-3 font-mono tabular-nums">${c.spentUsd.toFixed(2)}</td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-500">
                      {c.tokenCount.toLocaleString()} tok · {c.workerMinutes}m
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="number"
                        min={0}
                        defaultValue={c.monthlyCapUsd}
                        disabled={role !== 'owner' && role !== 'administrator'}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v !== c.monthlyCapUsd) {
                            handleUpdateCostCap(c.id, v);
                          }
                        }}
                        className="w-20 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 font-mono tabular-nums text-xs"
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => handleToggleCostAutoStop(c.id, !c.autoStopEnabled)}
                        disabled={role !== 'owner' && role !== 'administrator'}
                        className={`font-medium cursor-pointer disabled:opacity-40 ${
                          c.autoStopEnabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {c.autoStopEnabled ? tr(lang, 'Đang bật', 'Enabled') : tr(lang, 'Đã tắt', 'Disabled')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

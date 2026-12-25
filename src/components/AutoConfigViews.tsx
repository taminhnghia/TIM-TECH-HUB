import React, { useMemo, useState } from 'react';
import {
  Radar,
  Wand2,
  UserCheck,
  ArrowLeftRight,
  Layers,
  ExternalLink,
  RotateCcw,
  Check,
  Search,
  AlertTriangle,
} from 'lucide-react';
import type {
  AutomationLifecycleState,
  HubStore,
  Lang,
  ModuleId,
  RoleId,
} from '../types.ts';
import { AUTOMATION_STATE_LABELS, formatDateTime, tr } from '../i18n.ts';
import { apiRequest } from '../api.ts';
import { MODULES_CATALOG } from '../modulesCatalog.ts';

type AutoTab = 'discovery' | 'autofill' | 'checkpoints' | 'sync' | 'batch' | 'adapters';

export const AutoConfigView: React.FC<{
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}> = ({ store, lang, role, onRefresh, onNotify }) => {
  const activeProjects = useMemo(
    () => store.projects.filter((p) => !p.isDeleted),
    [store.projects]
  );

  const [tab, setTab] = useState<AutoTab>('discovery');

  // Discovery state
  const [scanProjectId, setScanProjectId] = useState(activeProjects[0]?.id || '');
  const [sourceLabel, setSourceLabel] = useState('.env.example + package.json');
  const [rawText, setRawText] = useState(
    `dependencies: { "@supabase/supabase-js": "^2", "@google/genai": "^2", "resend": "^4" }\nNEXT_PUBLIC_SUPABASE_URL=YOUR_PROJECT_URL\nRESEND_API_KEY=YOUR_RESEND_KEY\nPAYOS_CLIENT_ID=YOUR_SANDBOX_ID`
  );
  const [scanning, setScanning] = useState(false);

  // Smart Form Autofill state
  const [autofillProjectId, setAutofillProjectId] = useState(activeProjects[0]?.id || '');
  const autofillProject = activeProjects.find((p) => p.id === autofillProjectId) || activeProjects[0];
  const slug = (autofillProject?.code || 'tim-app').toLowerCase();
  const baseDomain = autofillProject?.domain || '';
  const autofillPreview = {
    organizationName: store.ownerIdentity.ownerName || 'TIM',
    adminEmail: store.ownerIdentity.adminEmail || tr(lang, '(Chưa khởi tạo ở TH37)', '(Not yet claimed in TH37)'),
    projectName: autofillProject?.name || '',
    applicationName: `${autofillProject?.name || ''} (${slug})`,
    domain: baseDomain || tr(lang, 'Chưa gắn tên miền thật', 'Unassigned'),
    siteUrl: baseDomain ? `https://${baseDomain}` : tr(lang, 'Chờ cấu hình Vercel Preview URL', 'Pending Vercel Preview URL'),
    redirectUrl: baseDomain ? `https://${baseDomain}/auth/callback` : '/auth/callback',
    callbackUrl: baseDomain ? `https://${baseDomain}/api/auth/callback` : '/api/auth/callback',
    webhookUrl: baseDomain ? `https://${baseDomain}/api/webhooks/payos` : '/api/webhooks/payos',
  };

  // Batch Configuration state
  const [batchTitle, setBatchTitle] = useState('');
  const [batchProjectIds, setBatchProjectIds] = useState<string[]>(
    activeProjects.slice(0, 2).map((p) => p.id)
  );
  const [batchServiceIds, setBatchServiceIds] = useState<string[]>(['github', 'vercel']);
  const [dryRunOnly, setDryRunOnly] = useState(true);
  const [uniqueSecretPerProject, setUniqueSecretPerProject] = useState(true);

  const isOwner = role === 'owner';
  const canPlan = role === 'owner' || role === 'administrator' || role === 'developer';

  const handleDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    setScanning(true);
    try {
      const res = await apiRequest<{ detectedServices: string[]; secretsRedacted: number }>(
        '/api/auto-config/discover',
        {
          method: 'POST',
          body: JSON.stringify({
            projectId: scanProjectId || null,
            sourceLabel,
            rawText,
          }),
        }
      );
      await onRefresh();
      onNotify(
        tr(
          lang,
          `Phát hiện ${res.detectedServices.length} dịch vụ (đã ẩn ${res.secretsRedacted} giá trị nghi là secret).`,
          `Detected ${res.detectedServices.length} services (${res.secretsRedacted} potential secrets redacted).`
        )
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Scan failed', 'error');
    } finally {
      setScanning(false);
    }
  };

  const resolveCheckpoint = async (id: string, action: 'confirm' | 'cancel') => {
    try {
      await apiRequest(`/api/checkpoints/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await onRefresh();
      onNotify(
        action === 'confirm'
          ? tr(lang, 'Đã ghi nhận xác thực trực tiếp trên trang chính thức.', 'Recorded official provider authentication.')
          : tr(lang, 'Đã hủy checkpoint.', 'Checkpoint cancelled.')
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const syncAction = async (id: string, action: 'dry_run' | 'approve_and_simulate' | 'reset') => {
    try {
      await apiRequest(`/api/sync-pipelines/${id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await onRefresh();
      onNotify(tr(lang, 'Đã cập nhật trạng thái đồng bộ mô phỏng.', 'Updated simulated sync pipeline.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const createBatchJob = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/batch-jobs', {
        method: 'POST',
        body: JSON.stringify({
          title: batchTitle.trim() || `Batch config (${batchProjectIds.length} projects)`,
          projectIds: batchProjectIds,
          serviceIds: batchServiceIds,
          dryRunOnly,
          uniqueSecretPerProject,
        }),
      });
      setBatchTitle('');
      await onRefresh();
      onNotify(tr(lang, 'Đã tạo kế hoạch cấu hình theo đợt.', 'Batch configuration plan created.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const batchAction = async (id: string, action: 'retry' | 'rollback' | 'approve_verify') => {
    try {
      await apiRequest(`/api/batch-jobs/${id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await onRefresh();
      onNotify(tr(lang, `Đã thực hiện ${action} cho tác vụ batch.`, `Batch job action: ${action}.`));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const pendingCheckpoints = store.checkpoints.filter(
    (c) => c.status === 'awaiting_authentication' || c.status === 'awaiting_approval'
  ).length;

  const tabs: Array<{ id: AutoTab; label: string; icon: React.ReactNode }> = [
    { id: 'discovery', label: tr(lang, 'Discovery (TH46–48)', 'Discovery'), icon: <Radar className="w-3.5 h-3.5" /> },
    { id: 'autofill', label: tr(lang, 'Smart Autofill (TH49–50)', 'Smart Autofill'), icon: <Wand2 className="w-3.5 h-3.5" /> },
    { id: 'checkpoints', label: tr(lang, `Checkpoints (${pendingCheckpoints})`, `Checkpoints (${pendingCheckpoints})`), icon: <UserCheck className="w-3.5 h-3.5" /> },
    { id: 'sync', label: tr(lang, 'Cross-Service Sync', 'Cross-Service Sync'), icon: <ArrowLeftRight className="w-3.5 h-3.5" /> },
    { id: 'batch', label: tr(lang, 'Batch Engine (TH56–58)', 'Batch Engine'), icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'adapters', label: tr(lang, 'Adapters & 9 States', 'Adapters & 9 States'), icon: <Check className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
          {tr(lang, 'AI Auto Configuration & Service Automation (TH46–TH60)', 'AI Auto Configuration Engine (TH46–TH60)')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tr(
            lang,
            'Tự động phát hiện cấu hình, chuẩn bị biểu mẫu thông minh, tạm dừng tại Human Authentication Checkpoint và đồng bộ an toàn qua Secret Vault.',
            'Automates discovery, smart form prep, safe dry-runs, and cross-service sync with strict human checkpoints.'
          )}
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 w-fit max-w-full overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              tab === t.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: DISCOVERY */}
      {tab === 'discovery' && (
        <div className="space-y-4">
          <form onSubmit={handleDiscover} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">{tr(lang, 'Dự án mục tiêu', 'Target Project')}</span>
                <select value={scanProjectId} onChange={(e) => setScanProjectId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs">
                  {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
                </select>
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">{tr(lang, 'Nguồn quét', 'Source Label')}</span>
                <input value={sourceLabel} onChange={(e) => setSourceLabel(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs" />
              </label>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {tr(lang, 'Dán nội dung package.json / .env.example / tài liệu kỹ thuật (giá trị secret sẽ bị ẩn tự động)', 'Paste package.json / .env.example (secret values are auto-redacted)')}
              </span>
              <textarea rows={5} value={rawText} onChange={(e) => setRawText(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs" />
            </label>
            <div className="flex justify-end">
              <button type="submit" disabled={scanning} className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-xs font-medium text-white cursor-pointer">
                {scanning ? tr(lang, 'Đang quét...', 'Scanning...') : tr(lang, 'Quét & phát hiện cấu hình', 'Run Safe Discovery')}
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {store.discoveries.map((d) => (
              <article key={d.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-900 dark:text-white">{d.sourceLabel}</h3>
                  <span className="font-mono text-[11px] text-slate-500">{formatDateTime(d.scannedAt, lang)}</span>
                </div>
                <p><span className="font-medium text-slate-700 dark:text-slate-300">{tr(lang, 'Dịch vụ phát hiện:', 'Detected services:')} </span>{d.detectedServices.join(' · ') || '—'}</p>
                <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400">ENV: {d.requiredEnvKeys.join(', ') || '—'}</p>
                {(d.callbackHints.length > 0 || d.webhookHints.length > 0) && (
                  <p className="text-slate-600 dark:text-slate-400">
                    Callbacks/Webhooks: {[...d.callbackHints, ...d.webhookHints].join(' · ')}
                  </p>
                )}
                <p className="text-amber-700 dark:text-amber-400">
                  {d.securityNotes.join(' · ')}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: SMART FORM AUTOFILL */}
      {tab === 'autofill' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr(lang, 'Smart Form Autofill (từ Project 360 & Master Admin)', 'Smart Form Autofill Preview')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(lang, 'Tự chuẩn bị trường cấu hình không chứa secret; kiểm tra tính hợp lệ trước khi điền.', 'Pre-fills non-secret metadata only; validates URLs before submission.')}
              </p>
            </div>
            <select value={autofillProjectId} onChange={(e) => setAutofillProjectId(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs">
              {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {Object.entries(autofillPreview).map(([k, val]) => (
              <div key={k} className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-1">
                <p className="font-mono text-[11px] text-slate-500">{k}</p>
                <p className="font-medium text-slate-900 dark:text-white break-all">{val}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: HUMAN AUTH CHECKPOINTS */}
      {tab === 'checkpoints' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <p>
              {tr(
                lang,
                'Khi cần đăng nhập, OTP điện thoại, Google Authenticator hoặc xử lý CAPTCHA, tác vụ tự động dừng lại tại đây. Tuyệt đối không chuyển mã OTP/TOTP cho AI.',
                'Tasks pause here whenever login, SMS OTP, Google Authenticator, or CAPTCHA is required. Never share OTP or TOTP codes with AI.'
              )}
            </p>
          </div>

          <div className="space-y-3">
            {store.checkpoints.map((cp) => (
              <article key={cp.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{cp.title}</h3>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
                      {cp.serviceId} · {cp.reason} · {formatDateTime(cp.requestedAt, lang)}
                    </p>
                  </div>
                  <span className={`text-xs font-medium ${
                    cp.status === 'confirmed'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : cp.status === 'cancelled'
                      ? 'text-slate-500'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}>
                    {cp.status}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{cp.note}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <a href={cp.officialProviderUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline">
                    {tr(lang, 'Mở trang chính thức nhà cung cấp', 'Open official provider page')}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  {(cp.status === 'awaiting_authentication' || cp.status === 'awaiting_approval') && (role === 'owner' || role === 'administrator') && (
                    <div className="flex items-center gap-2">
                      <button onClick={() => resolveCheckpoint(cp.id, 'cancel')} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer">
                        {tr(lang, 'Hủy tác vụ', 'Cancel')}
                      </button>
                      <button onClick={() => resolveCheckpoint(cp.id, 'confirm')} className="px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-medium cursor-pointer">
                        {tr(lang, 'Xác nhận đã hoàn tất trên trang chính thức', 'Confirm Official Auth Done')}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: CROSS-SERVICE SYNC & DIFF APPROVAL */}
      {tab === 'sync' && (
        <div className="space-y-3">
          {store.syncPipelines.map((syn) => {
            const st = AUTOMATION_STATE_LABELS[syn.status];
            return (
              <article key={syn.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{syn.name}</h3>
                    <p className="text-xs font-mono text-slate-500 mt-0.5">
                      Keys: {syn.envKeysToSync.join(' · ')}
                    </p>
                  </div>
                  <span className={`text-xs font-medium ${st.tone}`}>{st[lang]}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 p-3">
                    <p className="font-medium text-slate-500 mb-1">{tr(lang, 'Cấu hình hiện tại', 'Current Config')}</p>
                    <p className="text-slate-700 dark:text-slate-300">{syn.currentConfigSummary}</p>
                  </div>
                  <div className="rounded-lg bg-blue-50/50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/50 p-3">
                    <p className="font-medium text-blue-700 dark:text-blue-400 mb-1">{tr(lang, 'Cấu hình đề xuất', 'Proposed Config')}</p>
                    <p className="text-slate-800 dark:text-slate-200">{syn.proposedConfigSummary}</p>
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2 pt-1 text-xs">
                  <button onClick={() => syncAction(syn.id, 'dry_run')} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer">
                    {tr(lang, 'Chạy Dry-run', 'Dry Run')}
                  </button>
                  <button
                    disabled={syn.requiresApproval && !isOwner}
                    onClick={() => syncAction(syn.id, 'approve_and_simulate')}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-medium disabled:opacity-40 cursor-pointer"
                  >
                    {tr(lang, 'Phê duyệt & đồng bộ mô phỏng', 'Approve & Simulate Sync')}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* TAB 5: BATCH CONFIGURATION ENGINE */}
      {tab === 'batch' && (
        <div className="space-y-4">
          {canPlan && (
            <form onSubmit={createBatchJob} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr(lang, 'Lập kế hoạch cấu hình theo đợt (Batch Engine)', 'Create Batch Configuration Plan')}
              </h2>
              <input
                value={batchTitle}
                onChange={(e) => setBatchTitle(e.target.value)}
                placeholder={tr(lang, 'Tên đợt cấu hình (VD: Chuẩn hóa Preview cụm thương mại)...', 'Batch plan title...')}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="font-medium text-slate-700 dark:text-slate-300 mb-2">{tr(lang, 'Chọn dự án:', 'Select projects:')}</p>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {activeProjects.map((p) => {
                      const sel = batchProjectIds.includes(p.id);
                      return (
                        <button
                          type="button"
                          key={p.id}
                          onClick={() => setBatchProjectIds((prev) => sel ? prev.filter((i) => i !== p.id) : [...prev, p.id])}
                          className={`px-2.5 py-1 rounded-md border text-[11px] cursor-pointer ${sel ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'}`}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <p className="font-medium text-slate-700 dark:text-slate-300 mb-2">{tr(lang, 'Chọn dịch vụ:', 'Select services:')}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {store.services.slice(0, 12).map((s) => {
                      const sel = batchServiceIds.includes(s.id);
                      return (
                        <button
                          type="button"
                          key={s.id}
                          onClick={() => setBatchServiceIds((prev) => sel ? prev.filter((i) => i !== s.id) : [...prev, s.id])}
                          className={`px-2.5 py-1 rounded-md border text-[11px] cursor-pointer ${sel ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'}`}
                        >
                          {s.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={dryRunOnly} onChange={(e) => setDryRunOnly(e.target.checked)} className="accent-blue-700" />
                    Dry-run only
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={uniqueSecretPerProject} onChange={(e) => setUniqueSecretPerProject(e.target.checked)} className="accent-blue-700" />
                    {tr(lang, 'Tách biệt secret theo từng dự án', 'Unique secret per project')}
                  </label>
                </div>
                <button type="submit" className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 font-medium text-white cursor-pointer">
                  {tr(lang, 'Tạo kế hoạch Batch', 'Create Batch Plan')}
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3">
            {store.batchJobs.map((job) => {
              const st = AUTOMATION_STATE_LABELS[job.status];
              return (
                <article key={job.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{job.title}</h3>
                      <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                        {job.idempotencyKey} · {job.stepsCompleted}/{job.stepsTotal} steps · retries: {job.retryCount}
                      </p>
                    </div>
                    <span className={`font-medium ${st.tone}`}>{st[lang]}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{job.summary}</p>
                  {job.dependencyIssues.length > 0 && (
                    <p className="text-amber-700 dark:text-amber-400">{job.dependencyIssues.join(' · ')}</p>
                  )}
                  <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button onClick={() => batchAction(job.id, 'retry')} className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 cursor-pointer">Retry</button>
                    <button onClick={() => batchAction(job.id, 'rollback')} className="inline-flex items-center gap-1 px-3 py-1 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"><RotateCcw className="w-3 h-3" />Rollback</button>
                    <button disabled={!isOwner} onClick={() => batchAction(job.id, 'approve_verify')} className="px-3.5 py-1 rounded bg-blue-700 text-white font-medium disabled:opacity-40 cursor-pointer">{tr(lang, 'Duyệt & Xác minh (Sim)', 'Approve & Verify (Sim)')}</button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 6: ADAPTER MATRIX & 9 STATES */}
      {tab === 'adapters' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5 text-xs">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, '9 trạng thái tự động hóa bắt buộc (TH59)', '9-State Verification Lifecycle (TH59)')}
            </h2>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {(Object.keys(AUTOMATION_STATE_LABELS) as AutomationLifecycleState[]).map((key) => (
                <span key={key} className={`font-medium ${AUTOMATION_STATE_LABELS[key].tone}`}>
                  {AUTOMATION_STATE_LABELS[key][lang]}
                </span>
              ))}
            </div>
            <p className="text-slate-500 pt-1">
              {tr(
                lang,
                'Browser Automation Policy (TH52): Chỉ dùng khi API không hỗ trợ và được chủ sở hữu cấp quyền. Không vượt CAPTCHA/MFA, không lưu cookie phiên hay mật khẩu.',
                'Browser Automation Policy (TH52): Used only when API is unavailable with explicit permission. Never bypasses CAPTCHA/MFA or stores session cookies/passwords.'
              )}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[720px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4">{tr(lang, 'Nhà cung cấp', 'Provider')}</th>
                  <th className="py-3 px-3">API</th>
                  <th className="py-3 px-3">{tr(lang, 'Phương thức', 'Methods')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Năng lực đọc/ghi/kiểm thử', 'Capabilities')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {store.services.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">{s.name}</td>
                    <td className="py-2.5 px-3">{s.apiCapable ? tr(lang, 'Có', 'Yes') : tr(lang, 'Hạn chế / Thủ công', 'Manual')}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">{s.connectionMethods.join(' · ')}</td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{s.adapterCapabilities.join(' · ')}</td>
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

// --- TH60: 60-MODULE ARCHITECTURE DIRECTORY ---
export const ModulesCatalogView: React.FC<{
  lang: Lang;
  onNavigate: (module: ModuleId) => void;
}> = ({ lang, onNavigate }) => {
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');

  const groups = [
    'SMP01 Core (TH01–20)',
    'Project Lifecycle (TH21–36)',
    'Identity & Security (TH37–45)',
    'AI Auto Config (TH46–60)',
  ];

  const filtered = MODULES_CATALOG.filter((m) => {
    if (groupFilter !== 'all' && m.group !== groupFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.code.toLowerCase().includes(q) ||
      m.nameVi.toLowerCase().includes(q) ||
      m.nameEn.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            {tr(lang, 'Danh mục 100 phân hệ mục tiêu (TH01–TH100)', '100-Module Directory (TH01–TH100)')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              'Phân tách minh bạch giữa tính năng chạy thật (Live), mô phỏng an toàn (Simulated) và kết hợp (Hybrid). Nhấp từng dòng để mở trực tiếp phân hệ.',
              'Transparently distinguishes Live, Simulated, and Hybrid modules. Click any row to jump directly.'
            )}
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr(lang, 'Tìm TH01–TH100...', 'Search TH01–TH100...')}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 w-fit">
        <button onClick={() => setGroupFilter('all')} className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${groupFilter === 'all' ? 'bg-white dark:bg-slate-900 shadow-xs text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}>
          {tr(lang, `Tất cả (${MODULES_CATALOG.length})`, `All (${MODULES_CATALOG.length})`)}
        </button>
        {groups.map((g) => (
          <button key={g} onClick={() => setGroupFilter(g)} className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${groupFilter === g ? 'bg-white dark:bg-slate-900 shadow-xs text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}>
            {g}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[680px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-2.5 px-4 w-20">{tr(lang, 'Mã', 'Code')}</th>
              <th className="py-2.5 px-3">{tr(lang, 'Tên phân hệ', 'Module Name')}</th>
              <th className="py-2.5 px-3">{tr(lang, 'Nhóm', 'Group')}</th>
              <th className="py-2.5 px-3">{tr(lang, 'Chế độ', 'Mode')}</th>
              <th className="py-2.5 px-4 text-right">{tr(lang, 'Truy cập', 'Open')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((m) => (
              <tr key={m.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-white">{m.code}</td>
                <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">{lang === 'vi' ? m.nameVi : m.nameEn}</td>
                <td className="py-2.5 px-3 text-slate-500">{m.group}</td>
                <td className={`py-2.5 px-3 font-medium capitalize ${
                  m.mode === 'live'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : m.mode === 'simulated'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-blue-700 dark:text-blue-400'
                }`}>
                  {m.mode}
                </td>
                <td className="py-2.5 px-4 text-right">
                  <button onClick={() => onNavigate(m.route)} className="text-blue-700 dark:text-blue-400 hover:underline cursor-pointer">
                    {tr(lang, 'Mở', 'Open')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

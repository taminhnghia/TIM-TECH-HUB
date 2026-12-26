import React, { useCallback, useEffect, useState } from 'react';
import {
  Share2,
  RefreshCw,
  ShieldAlert,
  Play,
  Plus,
  Clock,
  Film,
  Image as ImageIcon,
} from 'lucide-react';
import type { Lang, RoleId, SociviPackage, SociviPlatform } from '../types.ts';
import { ApiError, apiRequest } from '../api.ts';
import { tr } from '../i18n.ts';

interface SociviResponse {
  schemaVersion: string;
  persistenceMode?: string;
  storeVersion?: number;
  orchestratorOnly: boolean;
  sociviConnected: boolean;
  quotaPolicy: {
    slotsPerDayMin: number;
    slotsPerDayMax: number;
    timezone: string;
    dotRenderDailyLimit: number;
    timReservedDailyLimit: number;
    dotRenderNote: string;
    platformRolloutOrder: string[];
  };
  packages: SociviPackage[];
  note: string;
}

export const SociviOrchestratorView: React.FC<{
  lang: Lang;
  role: RoleId;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}> = ({ lang, role, onNotify }) => {
  const [data, setData] = useState<SociviResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [contentCode, setContentCode] = useState('');
  const [platform, setPlatform] = useState<SociviPlatform>('facebook');
  const [captionVi, setCaptionVi] = useState('');
  const [contractPreview, setContractPreview] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<SociviResponse>('/api/v3/socivi');
      setData(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Load failed', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDryRun = async (pkg: SociviPackage) => {
    try {
      const res = await apiRequest<{ contract: unknown; note: string }>(
        `/api/v3/socivi/packages/${pkg.id}/dry-run`,
        { method: 'POST' }
      );
      setContractPreview(JSON.stringify(res.contract, null, 2));
      onNotify(res.note);
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify(`${err.code || 'BLOCKED'}: ${err.message}`, 'error');
      } else {
        onNotify(err instanceof Error ? err.message : 'Dry-run blocked', 'error');
      }
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contentCode.trim() || !captionVi.trim()) return;
    try {
      await apiRequest('/api/v3/socivi/packages', {
        method: 'POST',
        body: JSON.stringify({
          projectCode: 'ROAR',
          platform,
          contentCode: contentCode.trim().toUpperCase(),
          revision: 1,
          captionVi: captionVi.trim(),
        }),
      });
      setContentCode('');
      setCaptionVi('');
      await load();
      onNotify(tr(lang, 'Đã tạo gói nội dung dry-run mới (mặc định HOLD an toàn).', 'Created new dry-run package (HOLD by default).'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Create failed', 'error');
    }
  };

  const handlePackageAction = async (pkg: SociviPackage, action: 'hold' | 'approve_dry_run') => {
    try {
      await apiRequest(`/api/v3/socivi/packages/${pkg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      await load();
      onNotify(
        action === 'hold'
          ? tr(lang, `Đã đưa ${pkg.contentCode} về HOLD.`, `Moved ${pkg.contentCode} back to HOLD.`)
          : tr(lang, `Owner đã duyệt ${pkg.contentCode} sẵn sàng Dry-Run (MANUAL_HANDOFF).`, `Owner approved ${pkg.contentCode} for Dry-Run (MANUAL_HANDOFF).`)
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Share2 className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            {tr(lang, 'Nội dung & Truyền thông · SOCIVI Orchestrator', 'Content & Social · SOCIVI Orchestrator')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {data?.note || tr(lang, 'Đang tải...', 'Loading...')}
          </p>
          {data?.persistenceMode && (
            <p className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 mt-1">
              PERSISTED · {data.persistenceMode} · v{data.storeVersion ?? 1} · MANUAL_HANDOFF
            </p>
          )}
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {tr(lang, 'Làm mới', 'Refresh')}
        </button>
      </div>

      {/* Policy & Quota Strip */}
      {data && (
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <Clock className="w-3.5 h-3.5" />
              {tr(lang, 'Nhịp đăng mỗi kênh', 'Channel Cadence')}
            </div>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
              {data.quotaPolicy.slotsPerDayMin}–{data.quotaPolicy.slotsPerDayMax} {tr(lang, 'bài/ngày', 'posts/day')}
            </p>
            <p className="text-[11px] text-slate-500">{data.quotaPolicy.timezone}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <ShieldAlert className="w-3.5 h-3.5" />
              {tr(lang, 'Hạn mức Dot / TIM mỗi ngày', 'Daily Render Quota')}
            </div>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
              Dot {data.quotaPolicy.dotRenderDailyLimit} · TIM {data.quotaPolicy.timReservedDailyLimit}
            </p>
            <p className="text-[11px] text-slate-500 truncate">{tr(lang, 'Gồm cả lỗi/retry · không tự mua credit', 'Includes retries · no auto-billing')}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <div className="text-[11px] text-slate-500">
              {tr(lang, 'Thứ tự mở rộng nền tảng', 'Platform Rollout Order')}
            </div>
            <p className="mt-1 text-xs font-mono font-semibold text-slate-900 dark:text-white uppercase leading-relaxed">
              {data.quotaPolicy.platformRolloutOrder.join(' → ')}
            </p>
            <p className="text-[11px] text-amber-700 dark:text-amber-400">
              {tr(lang, 'SOCIVI API: CONFIGURATION_REQUIRED', 'SOCIVI API: CONFIGURATION_REQUIRED')}
            </p>
          </div>
        </section>
      )}

      {/* Package cards */}
      <div className="space-y-3">
        {(data?.packages || []).map((pkg) => (
          <article
            key={pkg.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {pkg.projectCode} · {pkg.contentCode} (rev {pkg.revision})
                  </span>
                  <span className="rounded border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 uppercase text-[10px]">
                    {pkg.platform}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                      pkg.status === 'HOLD'
                        ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                    }`}
                  >
                    {pkg.status}
                  </span>
                  <span className="text-slate-500">
                    QC: {pkg.qcPassed ? 'PASS' : 'PENDING'} · CIP: {pkg.cipCompliant ? 'OK' : 'MISSING'}
                  </span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  {pkg.captionVi}
                </p>
                <p className="text-[11px] text-slate-500">{pkg.sourceNote}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-start">
                {(role === 'owner' || role === 'administrator') && pkg.status === 'HOLD' && (
                  <button
                    onClick={() => handlePackageAction(pkg, 'approve_dry_run')}
                    className="rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300 px-2.5 py-1.5 text-[11px] font-medium cursor-pointer"
                  >
                    {tr(lang, 'Duyệt Dry-Run', 'Approve Dry-Run')}
                  </button>
                )}
                {role !== 'viewer' && pkg.status === 'DRY_RUN_READY' && (
                  <button
                    onClick={() => handlePackageAction(pkg, 'hold')}
                    className="rounded-lg border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300 px-2.5 py-1.5 text-[11px] font-medium cursor-pointer"
                  >
                    {tr(lang, 'Đưa về HOLD', 'Hold')}
                  </button>
                )}
                <button
                  onClick={() => handleDryRun(pkg)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-3 py-1.5 text-[11px] font-medium text-white cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  {tr(lang, 'Kiểm tra Dry-Run', 'Test Dry-Run')}
                </button>
              </div>
            </div>

            {pkg.media.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {pkg.media.map((m) => (
                  <div
                    key={m.assetId}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-[10px] font-mono text-slate-700 dark:text-slate-300"
                  >
                    {m.role === 'video_mp4' ? (
                      <Film className="w-3 h-3 text-blue-600" />
                    ) : (
                      <ImageIcon className="w-3 h-3 text-emerald-600" />
                    )}
                    #{m.order} {m.role} · {m.assetId}
                  </div>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>

      {contractPreview && (
        <pre className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-emerald-300 p-4 text-[11px] font-mono overflow-x-auto">
          {contractPreview}
        </pre>
      )}

      {/* New package form */}
      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5"
      >
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Plus className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          {tr(lang, 'Tạo gói nội dung mới (chặn trùng contentCode + revision)', 'New Content Package (blocks duplicate contentCode + revision)')}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            value={contentCode}
            onChange={(e) => setContentCode(e.target.value)}
            placeholder="RWA003 / RWM013"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
          />
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value as SociviPlatform)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="facebook">Facebook</option>
            <option value="youtube">YouTube</option>
            <option value="tiktok">TikTok</option>
            <option value="instagram">Instagram</option>
          </select>
          <input
            value={captionVi}
            onChange={(e) => setCaptionVi(e.target.value)}
            placeholder={tr(lang, 'Caption tiếng Việt...', 'Vietnamese caption...')}
            className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </div>
        <button
          type="submit"
          disabled={role === 'viewer'}
          className="rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
        >
          {tr(lang, 'Tạo gói (mặc định HOLD)', 'Create Package (HOLD default)')}
        </button>
      </form>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  PlugZap,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Hand,
  CircleSlash,
  XCircle,
  Activity,
} from 'lucide-react';
import type { Lang } from '../types.ts';
import {
  fetchAdaptersStatus,
  probeAiProvider,
  type AdapterStatus,
  type ExternalAdapterStatus,
} from '../api.ts';
import { formatDateTime, tr } from '../i18n.ts';

interface AdaptersStatusPanelProps {
  lang: Lang;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export function getAdapterBadgeMeta(state: AdapterStatus, lang: Lang) {
  switch (state) {
    case 'CONNECTED':
      return {
        label: tr(lang, 'CONNECTED · Đã xác minh', 'CONNECTED · Verified'),
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
        dot: 'bg-emerald-500',
        Icon: CheckCircle2,
      };
    case 'CONFIGURED':
      return {
        label: tr(lang, 'CONFIGURED · Chưa probe', 'CONFIGURED · Unprobed'),
        cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900',
        dot: 'bg-blue-500',
        Icon: KeyRound,
      };
    case 'MANUAL_HANDOFF':
      return {
        label: tr(lang, 'MANUAL_HANDOFF · Thủ công', 'MANUAL_HANDOFF'),
        cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
        dot: 'bg-amber-500',
        Icon: Hand,
      };
    case 'ERROR':
      return {
        label: tr(lang, 'ERROR · Lỗi xác minh', 'ERROR · Probe failed'),
        cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
        dot: 'bg-rose-500',
        Icon: XCircle,
      };
    case 'DISCONNECTED':
      return {
        label: tr(lang, 'DISCONNECTED · Đã ngắt', 'DISCONNECTED'),
        cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        dot: 'bg-slate-400',
        Icon: CircleSlash,
      };
    default:
      return {
        label: tr(lang, 'NOT_CONFIGURED · Thiếu cấu hình', 'NOT_CONFIGURED'),
        cls: 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-800',
        dot: 'bg-slate-300 dark:bg-slate-600',
        Icon: AlertTriangle,
      };
  }
}

export const AdaptersStatusPanel: React.FC<AdaptersStatusPanelProps> = ({ lang, onNotify }) => {
  const [adapters, setAdapters] = useState<ExternalAdapterStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [probingId, setProbingId] = useState<string | null>(null);
  const [latencies, setLatencies] = useState<Record<string, { ms: number; model?: string }>>({});
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdaptersStatus();
      setAdapters(res.adapters);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load adapter statuses');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const map = {
      CONNECTED: 0,
      CONFIGURED: 0,
      MANUAL_HANDOFF: 0,
      ERROR: 0,
      NOT_CONFIGURED: 0,
      DISCONNECTED: 0,
    };
    for (const a of adapters) {
      map[a.state] = (map[a.state] || 0) + 1;
    }
    return map;
  }, [adapters]);

  const handleProbe = async (adapter: ExternalAdapterStatus) => {
    setProbingId(adapter.id);
    try {
      const res = await probeAiProvider(adapter.id);
      if (typeof res.latencyMs === 'number') {
        setLatencies((prev) => ({
          ...prev,
          [adapter.id]: { ms: res.latencyMs as number, model: res.model },
        }));
      }
      await load();
      onNotify(
        `${adapter.name}: ${res.state}${typeof res.latencyMs === 'number' ? ` (${res.latencyMs}ms)` : ''} — ${res.message}`
      );
    } catch (err) {
      await load();
      onNotify(err instanceof Error ? err.message : 'Probe failed', 'error');
    } finally {
      setProbingId(null);
    }
  };

  const canProbe = (a: ExternalAdapterStatus) =>
    a.kind === 'ai_api' && a.state !== 'NOT_CONFIGURED';

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(
                lang,
                'Trạng thái Adapter thực tế (6 trạng thái trung thực)',
                'Live External Adapter Status (6-State Honesty)'
              )}
            </h2>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              'Phát hiện API key chỉ hiển thị CONFIGURED. Chỉ chuyển sang CONNECTED sau khi probe API thật thành công.',
              'API key presence alone reports CONFIGURED. CONNECTED requires a verified live probe.'
            )}
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 shrink-0 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {tr(lang, 'Làm mới', 'Refresh')}
        </button>
      </div>

      {/* Compact status summary strip */}
      <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-950/50 border-b border-slate-100 dark:border-slate-800 flex flex-wrap gap-2 text-[11px] font-mono tabular-nums">
        <span className="text-emerald-700 dark:text-emerald-400">CONNECTED: {counts.CONNECTED}</span>
        <span className="text-slate-300 dark:text-slate-700">·</span>
        <span className="text-blue-700 dark:text-blue-400">CONFIGURED: {counts.CONFIGURED}</span>
        <span className="text-slate-300 dark:text-slate-700">·</span>
        <span className="text-amber-700 dark:text-amber-400">MANUAL_HANDOFF: {counts.MANUAL_HANDOFF}</span>
        <span className="text-slate-300 dark:text-slate-700">·</span>
        <span className="text-rose-700 dark:text-rose-400">ERROR: {counts.ERROR}</span>
        <span className="text-slate-300 dark:text-slate-700">·</span>
        <span className="text-slate-500 dark:text-slate-400">NOT_CONFIGURED: {counts.NOT_CONFIGURED}</span>
      </div>

      {error ? (
        <div className="p-4 text-xs text-rose-700 dark:text-rose-300">{error}</div>
      ) : loading && adapters.length === 0 ? (
        <div className="p-4 text-xs text-slate-500">{tr(lang, 'Đang tải trạng thái...', 'Loading statuses...')}</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 divide-y md:divide-y-0 md:gap-px bg-slate-100 dark:bg-slate-800">
          {adapters.map((adapter) => {
            const meta = getAdapterBadgeMeta(adapter.state, lang);
            const StatusIcon = meta.Icon;
            const latency = latencies[adapter.id];
            return (
              <div
                key={adapter.id}
                className="bg-white dark:bg-slate-900 p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                      {adapter.name}
                    </h3>
                    <StatusIcon className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  </div>
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px] font-mono font-medium ${meta.cls}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                    {meta.label}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {adapter.note}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {adapter.lastVerifiedAt
                      ? formatDateTime(adapter.lastVerifiedAt, lang)
                      : latency
                      ? `${latency.ms}ms`
                      : adapter.keyPresent
                      ? tr(lang, 'Có key máy chủ', 'Key present')
                      : tr(lang, 'Chưa cấu hình', 'Not set')}
                  </div>
                  {canProbe(adapter) && (
                    <button
                      onClick={() => handleProbe(adapter)}
                      disabled={probingId === adapter.id}
                      className="inline-flex items-center gap-1 rounded-md bg-[#0B1E3B] dark:bg-blue-600 hover:opacity-90 px-2 py-1 text-[10px] font-medium text-white disabled:opacity-50 shrink-0 cursor-pointer"
                    >
                      <PlugZap
                        className={`w-3 h-3 ${probingId === adapter.id ? 'animate-pulse' : ''}`}
                      />
                      {probingId === adapter.id
                        ? tr(lang, 'Đang probe...', 'Probing...')
                        : tr(lang, 'Probe thật', 'Live Probe')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

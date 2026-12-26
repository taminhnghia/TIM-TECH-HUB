import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Ban,
  KeyRound,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import type { Lang } from '../types.ts';
import { fetchTestingMatrix, type TestingMatrixCheck } from '../api.ts';
import { formatDateTime, tr } from '../i18n.ts';

interface TestingMatrixPanelProps {
  lang: Lang;
}

function getMatrixBadge(status: string) {
  switch (status) {
    case 'PASSED':
    case 'CONNECTED':
      return {
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
        Icon: CheckCircle2,
      };
    case 'CONFIGURED':
      return {
        cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900',
        Icon: KeyRound,
      };
    case 'BLOCKED':
      return {
        cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
        Icon: Ban,
      };
    case 'ERROR':
    case 'FAILED':
      return {
        cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
        Icon: XCircle,
      };
    case 'NOT_CONFIGURED':
      return {
        cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        Icon: AlertTriangle,
      };
    default:
      return {
        cls: 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700',
        Icon: Clock,
      };
  }
}

export const TestingMatrixPanel: React.FC<TestingMatrixPanelProps> = ({ lang }) => {
  const [checks, setChecks] = useState<TestingMatrixCheck[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchTestingMatrix();
      setChecks(res.checks);
      setGeneratedAt(res.generatedAt);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load testing matrix');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {
      PASSED: 0,
      CONFIGURED: 0,
      NOT_RUN: 0,
      BLOCKED: 0,
      NOT_CONFIGURED: 0,
      ERROR: 0,
    };
    for (const c of checks) {
      map[c.status] = (map[c.status] || 0) + 1;
    }
    return map;
  }, [checks]);

  const filtered = useMemo(
    () => (filter === 'ALL' ? checks : checks.filter((c) => c.status === filter)),
    [checks, filter]
  );

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(
                lang,
                'Ma trận kiểm thử trực tiếp (Trạng thái trung thực)',
                'Live Testing Matrix (Honest Statuses)'
              )}
            </h2>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              'Chỉ hiển thị PASSED cho kiểm tra đã xác thực. Hạng mục chưa chạy (Playwright) hay chờ deploy (Vercel) được gắn nhãn rõ ràng.',
              'Only verified checks show PASSED. Unrun suites (Playwright) and pending deploys (Vercel) remain clearly labeled.'
            )}
            {generatedAt ? ` · ${formatDateTime(generatedAt, lang)}` : ''}
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 shrink-0 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {tr(lang, 'Cập nhật ma trận', 'Refresh Matrix')}
        </button>
      </div>

      {/* Filter counters */}
      <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-950/50 border-b border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
        {['ALL', 'PASSED', 'CONFIGURED', 'NOT_RUN', 'BLOCKED', 'NOT_CONFIGURED'].map((st) => {
          const active = filter === st;
          const count = st === 'ALL' ? checks.length : counts[st] || 0;
          return (
            <button
              key={st}
              onClick={() => setFilter(st)}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-mono tabular-nums transition-colors cursor-pointer ${
                active
                  ? 'border-[#0B1E3B] bg-[#0B1E3B] text-white dark:border-blue-500 dark:bg-blue-600'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {st}: {count}
            </button>
          );
        })}
      </div>

      {error ? (
        <div className="p-4 text-xs text-rose-700 dark:text-rose-300">{error}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2.5 px-4">{tr(lang, 'Kiểm tra', 'Check')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Nhóm', 'Category')}</th>
                <th className="py-2.5 px-3">{tr(lang, 'Trạng thái', 'Status')}</th>
                <th className="py-2.5 px-4">{tr(lang, 'Ghi chú thực tế', 'Honest Note')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((item) => {
                const { cls, Icon } = getMatrixBadge(item.status);
                return (
                  <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">
                      {item.name}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                      {item.category}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-mono font-medium ${cls}`}
                      >
                        <Icon className="w-3 h-3" />
                        {item.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                      {item.note}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && !loading && (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-500">
                    {tr(lang, 'Không có hạng mục ở trạng thái này.', 'No checks in this status.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

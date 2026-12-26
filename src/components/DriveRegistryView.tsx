import React, { useCallback, useEffect, useState } from 'react';
import {
  HardDrive,
  ExternalLink,
  Plus,
  RefreshCw,
  FolderTree,
  AlertTriangle,
  FileSpreadsheet,
} from 'lucide-react';
import type { DriveRegistryEntry, DriveSourceKind, Lang, RoleId } from '../types.ts';
import { apiRequest } from '../api.ts';
import { tr } from '../i18n.ts';

interface DriveRegistryResponse {
  schemaVersion: string;
  persistenceMode?: string;
  storeVersion?: number;
  logicalFolders: string[];
  entries: DriveRegistryEntry[];
  oauthConnected: boolean;
  note: string;
}

export const DriveRegistryView: React.FC<{
  lang: Lang;
  role: RoleId;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}> = ({ lang, role, onNotify }) => {
  const [data, setData] = useState<DriveRegistryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [externalId, setExternalId] = useState('');
  const [url, setUrl] = useState('');
  const [sourceKind, setSourceKind] = useState<DriveSourceKind>('drive');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<DriveRegistryResponse>('/api/v3/drive-registry');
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

  const handleMap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !externalId.trim() || !url.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest('/api/v3/drive-registry/map', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          externalId: externalId.trim(),
          url: url.trim(),
          sourceKind,
        }),
      });
      setName('');
      setExternalId('');
      setUrl('');
      await load();
      onNotify(tr(lang, 'Đã ánh xạ nguồn tài nguyên thật (chống trùng ID).', 'Mapped external resource (duplicate-ID safe).'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Mapping failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncMetadata = async (entry: DriveRegistryEntry) => {
    try {
      await apiRequest(`/api/v3/drive-registry/${entry.id}`, {
        method: 'PATCH',
        body: JSON.stringify({}),
      });
      await load();
      onNotify(
        tr(
          lang,
          `Đã lưu checksum cục bộ cho ${entry.code} (chờ Google Drive OAuth read-only).`,
          `Persisted local checksum metadata for ${entry.code} (awaiting Drive OAuth).`
        )
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Sync failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            {tr(lang, 'Kho tài nguyên dự án (Project Drive Registry)', 'Project Drive Registry')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {data?.note || tr(lang, 'Đang tải trạng thái kho...', 'Loading registry...')}
          </p>
          {data?.persistenceMode && (
            <p className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 mt-1">
              PERSISTED · {data.persistenceMode} · v{data.storeVersion ?? 1}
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

      {/* Logical folder map strip */}
      {data && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
            <FolderTree className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            {tr(lang, 'Cấu trúc thư mục logic chuẩn (ánh xạ thư mục cũ, không tái tạo trùng)', 'Standard Logical Folder Structure (map existing folders, never duplicate)')}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {data.logicalFolders.map((folder) => (
              <div
                key={folder}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-[11px] font-mono text-slate-700 dark:text-slate-300"
              >
                {folder}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Registry Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(data?.entries || []).map((entry) => (
          <article
            key={entry.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-mono font-semibold text-blue-700 dark:text-blue-400">
                    {entry.code} · {entry.sourceKind.toUpperCase()}
                  </span>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug mt-0.5">
                    {entry.name}
                  </h2>
                </div>
                {entry.sourceKind === 'sheets' ? (
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <HardDrive className="w-4 h-4 text-blue-600 shrink-0" />
                )}
              </div>

              <div className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300 px-2 py-0.5 text-[10px] font-mono">
                <AlertTriangle className="w-3 h-3" />
                {entry.syncState.toUpperCase()}
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                {entry.notes}
              </p>
              <p className="text-[10px] font-mono text-slate-500 truncate">
                ID: {entry.externalId}
              </p>
              {entry.checksum && (
                <p className="text-[10px] font-mono text-slate-500 truncate">
                  Checksum: {entry.checksum}
                </p>
              )}
            </div>

            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleSyncMetadata(entry)}
                disabled={role === 'viewer'}
                className="text-[10px] font-medium text-blue-700 dark:text-blue-400 hover:underline disabled:opacity-50 cursor-pointer"
              >
                {tr(lang, 'Cập nhật checksum', 'Sync checksum')}
              </button>
              <a
                href={entry.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-3 py-1.5 text-[11px] font-medium text-white hover:opacity-90"
              >
                {tr(lang, 'Mở nguồn thật', 'Open Source')}
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </article>
        ))}
      </div>

      {/* Add safe mapping form */}
      <form
        onSubmit={handleMap}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
      >
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Plus className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          {tr(lang, 'Ánh xạ thêm kho tài nguyên hiện có (không tạo trùng ID)', 'Map Existing Resource (duplicate-ID check)')}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tr(lang, 'Tên kho/thư mục...', 'Resource name...')}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          />
          <input
            value={externalId}
            onChange={(e) => setExternalId(e.target.value)}
            placeholder="External Drive / Sheet ID"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
          />
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://drive.google.com/..."
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          />
          <div className="flex gap-2">
            <select
              value={sourceKind}
              onChange={(e) => setSourceKind(e.target.value as DriveSourceKind)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
            >
              <option value="drive">Drive</option>
              <option value="sheets">Sheets</option>
              <option value="onedrive">OneDrive</option>
              <option value="local">Local</option>
              <option value="library">Library</option>
            </select>
            <button
              type="submit"
              disabled={submitting || role === 'viewer'}
              className="flex-1 rounded-lg bg-[#0B1E3B] dark:bg-blue-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
            >
              {tr(lang, 'Ánh xạ', 'Map')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

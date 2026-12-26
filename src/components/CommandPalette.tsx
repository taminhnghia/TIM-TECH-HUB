import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, ArrowRight, Plus, Moon, Sun, Globe, Sparkles } from 'lucide-react';
import type { HubStore, Lang, ModuleId, Project } from '../types.ts';
import { MODULE_META, LIFECYCLE_LABELS, tr } from '../i18n.ts';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  store: HubStore;
  lang: Lang;
  onNavigate: (module: ModuleId) => void;
  onOpenProject: (project: Project) => void;
  onNewProject: () => void;
  onToggleTheme: () => void;
  onToggleLang: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  store,
  lang,
  onNavigate,
  onOpenProject,
  onNewProject,
  onToggleTheme,
  onToggleLang,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const modules = (Object.keys(MODULE_META) as ModuleId[]).filter((id) => {
      if (!q) return true;
      const m = MODULE_META[id];
      return (
        m.vi.toLowerCase().includes(q) ||
        m.en.toLowerCase().includes(q) ||
        m.groupVi.toLowerCase().includes(q) ||
        m.groupEn.toLowerCase().includes(q) ||
        id.includes(q)
      );
    });
    const projects = store.projects
      .filter((p) => !p.isDeleted)
      .filter((p) => {
        if (!q) return p.favorite;
        return (
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .slice(0, 8);
    return { modules: modules.slice(0, 8), projects };
  }, [query, store.projects]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 backdrop-blur-xs pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr(
              lang,
              'Tìm dự án, mã dự án, phân hệ hoặc lệnh nhanh...',
              'Search projects, codes, modules, or quick actions...'
            )}
            className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            onClick={onClose}
            className="text-xs font-mono text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            Esc
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3">
          {/* Quick Actions */}
          <div>
            <p className="px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              {tr(lang, 'Thao tác nhanh', 'Quick Actions')}
            </p>
            <button
              onClick={() => {
                onClose();
                onNavigate('factory');
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                One Command
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            </button>
            <button
              onClick={() => {
                onClose();
                onNewProject();
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                <Plus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                {tr(lang, 'Tạo dự án mới', 'Create new project')}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            </button>
            <button
              onClick={() => {
                onToggleTheme();
                onClose();
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                <Sun className="w-4 h-4 hidden dark:block text-amber-400" />
                <Moon className="w-4 h-4 dark:hidden text-slate-600" />
                {tr(lang, 'Chuyển chế độ Sáng / Tối', 'Toggle Light / Dark theme')}
              </span>
            </button>
            <button
              onClick={() => {
                onToggleLang();
                onClose();
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                <Globe className="w-4 h-4 text-slate-500" />
                {tr(lang, 'Chuyển ngôn ngữ (VI / EN)', 'Switch language (VI / EN)')}
              </span>
            </button>
          </div>

          {/* Projects */}
          {results.projects.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                {tr(lang, 'Dự án', 'Projects')}
              </p>
              {results.projects.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    onOpenProject(p);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-left"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-900 dark:text-white">{p.name}</span>
                    <span className="ml-2 text-xs font-mono text-slate-500">{p.code}</span>
                  </div>
                  <span className={`text-xs shrink-0 ${LIFECYCLE_LABELS[p.status].tone}`}>
                    {LIFECYCLE_LABELS[p.status][lang]}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Modules */}
          <div>
            <p className="px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              {tr(lang, 'Phân hệ', 'Modules')}
            </p>
            {results.modules.map((id) => (
              <button
                key={id}
                onClick={() => {
                  onNavigate(id);
                  onClose();
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <span>{MODULE_META[id][lang]}</span>
                <span className="text-xs text-slate-400">
                  {lang === 'vi' ? MODULE_META[id].groupVi : MODULE_META[id].groupEn}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  Layers,
  Blocks,
  Wand2,
  GitBranch,
  Globe,
  Database,
  CreditCard,
  KeyRound,
  Bot,
  ShieldAlert,
  Wallet,
  FlaskConical,
  ClipboardCheck,
  BookOpen,
  ShieldCheck,
  ScrollText,
  Search,
  Moon,
  Sun,
  Menu,
  X,
  RotateCcw,
  UserCheck,
  UserCog,
  Sparkles,
  Grid2x2,
  Factory,
  BookMarked,
  Workflow,
  Rocket,
  FolderGit2,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import type { Lang, ModuleId, Project, RoleId, ThemeMode } from './types.ts';
import { MODULE_META, ROLE_LABELS, tr } from './i18n.ts';
import { apiRequest, fetchStore, setApiRole, type StoreResponse } from './api.ts';
import { OverviewView } from './components/OverviewView.tsx';
import { ProjectsView } from './components/ProjectsView.tsx';
import { Project360Drawer, ProjectFormModal } from './components/ProjectModals.tsx';
import { ControlCentersView } from './components/ControlCentersView.tsx';
import { SetupWizardView } from './components/SetupWizardView.tsx';
import { AiOperationsView } from './components/AiOperationsView.tsx';
import {
  ApprovalsView,
  AuditView,
  CostsView,
  DocsView,
  EnvVarsView,
  ReadinessView,
  SecurityView,
  TemplatesView,
  TestingView,
} from './components/GovernanceViews.tsx';
import { CommandPalette } from './components/CommandPalette.tsx';
import { IdentitySecurityView, ServiceAccountsView } from './components/IdentityViews.tsx';
import { AutoConfigView, ModulesCatalogView } from './components/AutoConfigViews.tsx';
import { FactoryView } from './components/FactoryView.tsx';
import { DurableWorkflowsView, KnowledgeBaseView, ReleaseCenterView } from './components/FactoryOpsViews.tsx';
import { PortfolioView } from './components/PortfolioView.tsx';

interface NavGroup {
  labelVi: string;
  labelEn: string;
  items: Array<{ id: ModuleId; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelVi: 'Điều hành',
    labelEn: 'Command',
    items: [
      { id: 'overview', icon: LayoutDashboard },
      { id: 'ai_ops', icon: Bot },
    ],
  },
  {
    labelVi: 'AI Software Factory',
    labelEn: 'AI Software Factory',
    items: [
      { id: 'factory', icon: Factory },
      { id: 'knowledge_base', icon: BookMarked },
      { id: 'workflows', icon: Workflow },
      { id: 'release_center', icon: Rocket },
    ],
  },
  {
    labelVi: 'Định danh & Tự động hóa',
    labelEn: 'Identity & Automation',
    items: [
      { id: 'identity', icon: UserCheck },
      { id: 'service_accounts', icon: UserCog },
      { id: 'auto_config', icon: Sparkles },
    ],
  },
  {
    labelVi: 'Hệ sinh thái',
    labelEn: 'Ecosystem',
    items: [
      { id: 'portfolio', icon: FolderGit2 },
      { id: 'projects', icon: FolderKanban },
      { id: 'templates', icon: Layers },
      { id: 'modules_catalog', icon: Grid2x2 },
    ],
  },
  {
    labelVi: 'Tích hợp & Control Centers',
    labelEn: 'Integrations & Control',
    items: [
      { id: 'services', icon: Blocks },
      { id: 'wizard', icon: Wand2 },
      { id: 'github', icon: GitBranch },
      { id: 'vercel', icon: Globe },
      { id: 'database', icon: Database },
      { id: 'payments', icon: CreditCard },
    ],
  },
  {
    labelVi: 'Hạ tầng & Chất lượng',
    labelEn: 'Infra & Quality',
    items: [
      { id: 'env_vars', icon: KeyRound },
      { id: 'testing', icon: FlaskConical },
      { id: 'readiness', icon: ClipboardCheck },
      { id: 'docs', icon: BookOpen },
    ],
  },
  {
    labelVi: 'Quản trị',
    labelEn: 'Governance',
    items: [
      { id: 'approvals', icon: ShieldAlert },
      { id: 'costs', icon: Wallet },
      { id: 'security', icon: ShieldCheck },
      { id: 'audit', icon: ScrollText },
    ],
  },
];

export default function App() {
  const [store, setStore] = useState<StoreResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [module, setModule] = useState<ModuleId>('overview');
  const [moduleProjectId, setModuleProjectId] = useState<string | undefined>(undefined);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectTemplateId, setNewProjectTemplateId] = useState<string | undefined>(undefined);

  const [lang, setLang] = useState<Lang>('vi');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return (localStorage.getItem('tim-theme') as ThemeMode) || 'light';
    } catch {
      return 'light';
    }
  });
  const [role, setRole] = useState<RoleId>('owner');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tim-sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' } | null>(null);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('tim-sidebar-collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const notify = useCallback((msg: string, tone: 'info' | 'error' = 'info') => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3600);
  }, []);

  const loadStore = useCallback(async () => {
    try {
      const data = await fetchStore();
      setStore(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach API server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setApiRole(role);
  }, [role]);

  useEffect(() => {
    loadStore();
  }, [loadStore]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('tim-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigate = (target: ModuleId, projectId?: string) => {
    setModule(target);
    setModuleProjectId(projectId);
    setMobileNavOpen(false);
  };

  const openProject = (p: Project) => {
    setActiveProjectId(p.id);
  };

  const activeProject = store?.projects.find((p) => p.id === activeProjectId) || null;
  const pendingApprovalsCount = store?.approvals.filter((a) => a.status === 'pending').length || 0;
  const pendingGatesCount = store?.approvalGates.filter((g) => g.status === 'pending').length || 0;

  const handleResetDemo = async () => {
    try {
      const data = await apiRequest<StoreResponse>('/api/reset-demo', { method: 'POST' });
      setStore(data);
      notify(tr(lang, 'Đã đặt lại dữ liệu demo cô lập về ban đầu.', 'Demo dataset reset to initial seed.'));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reset failed', 'error');
    }
  };

  const renderSidebar = (collapsed = false) => (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      {/* Brand Wordmark */}
      <div
        className={`h-12 border-b border-slate-100 dark:border-slate-800 flex items-center shrink-0 ${
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <button
          onClick={() => navigate('overview')}
          title="TIM TECH HUB"
          className="inline-flex items-center gap-2 text-left cursor-pointer whitespace-nowrap shrink-0"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect width="24" height="24" rx="6" fill="#0B1E3B" />
            <path d="M6.5 8.5H17.5M12 8.5V16.5" stroke="#60A5FA" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="16.5" cy="15.5" r="1.7" fill="#FFFFFF" />
          </svg>
          {!collapsed && (
            <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              TIM TECH HUB
            </span>
          )}
        </button>
        {!collapsed && (
          <button
            onClick={() => setMobileNavOpen(false)}
            aria-label={tr(lang, 'Đóng menu', 'Close menu')}
            className="lg:hidden p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav className={`flex-1 overflow-y-auto py-2.5 ${collapsed ? 'px-2 space-y-2' : 'px-2.5 space-y-3.5'}`}>
        {NAV_GROUPS.map((group) => (
          <div key={group.labelEn} className="space-y-0.5">
            {!collapsed && (
              <p className="px-2 text-[10px] font-medium text-slate-400 dark:text-slate-500 mb-1">
                {lang === 'vi' ? group.labelVi : group.labelEn}
              </p>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = module === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigate(item.id)}
                  title={MODULE_META[item.id][lang]}
                  className={`w-full flex items-center rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    collapsed ? 'justify-center p-2' : 'justify-between px-2 py-1.5'
                  } ${
                    active
                      ? 'bg-[#0B1E3B] text-white dark:bg-blue-600'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    {!collapsed && <span className="truncate">{MODULE_META[item.id][lang]}</span>}
                  </span>
                  {!collapsed && item.id === 'approvals' && pendingApprovalsCount > 0 && (
                    <span
                      className={`font-mono text-[11px] tabular-nums shrink-0 ${
                        active ? 'text-blue-200' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {pendingApprovalsCount}
                    </span>
                  )}
                  {!collapsed && item.id === 'release_center' && pendingGatesCount > 0 && (
                    <span
                      className={`font-mono text-[11px] tabular-nums shrink-0 ${
                        active ? 'text-blue-200' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {pendingGatesCount}
                    </span>
                  )}
                  {!collapsed &&
                    item.id === 'auto_config' &&
                    (store?.checkpoints.filter(
                      (c) => c.status === 'awaiting_authentication' || c.status === 'awaiting_approval'
                    ).length || 0) > 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums shrink-0 ${
                          active ? 'text-blue-200' : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {
                          store?.checkpoints.filter(
                            (c) => c.status === 'awaiting_authentication' || c.status === 'awaiting_approval'
                          ).length
                        }
                      </span>
                    )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom Profile & Controls */}
      <div className={`border-t border-slate-100 dark:border-slate-800 shrink-0 ${collapsed ? 'p-2 flex flex-col items-center gap-2' : 'p-2.5 space-y-2'}`}>
        <div className={`flex items-center gap-2 ${collapsed ? 'justify-center' : 'px-1'}`}>
          <img
            src="/src/assets/images/owner_avatar_1798202585121.jpg"
            alt="Account Owner"
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
          />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-slate-900 dark:text-white truncate">
                {store?.ownerIdentity.initialized
                  ? store.ownerIdentity.adminEmail
                  : tr(lang, 'Chưa khởi tạo Chủ sở hữu', 'Owner not claimed')}
              </p>
              <select
                aria-label={tr(lang, 'Xem thử vai trò (Experience Demo)', 'Demo Role Preview')}
                title={
                  store?.runtime?.authMode === 'experience_demo_isolated'
                    ? tr(lang, 'Chế độ xem thử RBAC cô lập trên dữ liệu demo', 'Isolated RBAC preview on demo data')
                    : tr(lang, 'Vai trò phiên hiện tại', 'Current session role')
                }
                value={role}
                onChange={(e) => {
                  const next = e.target.value as RoleId;
                  setRole(next);
                  setApiRole(next);
                  notify(
                    tr(
                      lang,
                      `Đã chuyển vai trò kiểm thử (Demo): ${ROLE_LABELS[next].vi}`,
                      `Switched demo preview role: ${ROLE_LABELS[next].en}`
                    )
                  );
                }}
                className="text-[11px] text-blue-700 dark:text-blue-400 bg-transparent font-medium focus:outline-none cursor-pointer"
              >
                {(Object.keys(ROLE_LABELS) as RoleId[]).map((r) => (
                  <option key={r} value={r} className="text-slate-900 bg-white dark:text-white dark:bg-slate-900">
                    {ROLE_LABELS[r][lang]}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {collapsed ? (
          <button
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            aria-label="Toggle theme"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setLang((l) => (l === 'vi' ? 'en' : 'vi'))}
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {lang === 'vi' ? 'VI / EN' : 'EN / VI'}
            </button>
            <button
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              aria-label="Toggle theme"
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              {theme === 'light' ? tr(lang, 'Tối', 'Dark') : tr(lang, 'Sáng', 'Light')}
            </button>
            {(role === 'owner' || role === 'administrator') && (
              <button
                onClick={handleResetDemo}
                title={tr(lang, 'Đặt lại dữ liệu demo', 'Reset demo data')}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 overflow-x-hidden">
      {/* Collapsible Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[64px]' : 'w-60'
        }`}
      >
        {renderSidebar(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-950/50 backdrop-blur-xs"
          onClick={() => setMobileNavOpen(false)}
        >
          <div className="w-72 max-w-[85vw] h-full" onClick={(e) => e.stopPropagation()}>
            {renderSidebar(false)}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-12 px-3 sm:px-5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              aria-label={tr(lang, 'Mở menu', 'Open menu')}
              className="lg:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              onClick={toggleSidebarCollapsed}
              aria-label={tr(lang, 'Thu gọn thanh bên', 'Toggle sidebar')}
              title={tr(lang, 'Thu gọn / mở rộng thanh bên', 'Collapse / expand sidebar')}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
            <div className="flex items-center gap-1.5 text-xs sm:text-sm min-w-0 truncate">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                {lang === 'vi' ? MODULE_META[module].groupVi : MODULE_META[module].groupEn}
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {MODULE_META[module][lang]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:inline text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {store?.runtime?.appMode === 'production' ? 'PRODUCTION' : 'DEMO · V2.1.0'}
            </span>
            <button
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tr(lang, 'Tìm nhanh', 'Search')}</span>
              <span className="hidden md:inline font-mono text-[10px] text-slate-400">Ctrl K</span>
            </button>
          </div>
        </header>

        {/* Compact Single-Viewport Body */}
        <main className="flex-1 px-3 sm:px-4 lg:px-5 py-3 pb-20 lg:pb-3.5 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="h-36 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-24 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
                ))}
              </div>
            </div>
          ) : error || !store ? (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-6 text-sm text-rose-800 dark:text-rose-200 space-y-3">
              <p>{error || tr(lang, 'Không thể tải dữ liệu từ máy chủ.', 'Failed to load data.')}</p>
              <button
                onClick={loadStore}
                className="rounded-lg bg-rose-700 text-white px-4 py-2 text-xs font-medium cursor-pointer"
              >
                {tr(lang, 'Thử lại', 'Retry')}
              </button>
            </div>
          ) : (
            <>
              {store.runtime?.isEphemeral && (
                <div className="mb-5 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                  {tr(
                    lang,
                    'Đang chạy Experience Mode trên Vercel serverless (bộ nhớ tạm thời, sẽ đặt lại khi cold start). Kết nối Supabase PostgreSQL để lưu dữ liệu bền vững.',
                    'Running Experience Mode on Vercel serverless (ephemeral memory, resets on cold start). Connect Supabase PostgreSQL for persistent storage.'
                  )}
                </div>
              )}
              {module === 'overview' && (
                <OverviewView
                  store={store}
                  lang={lang}
                  geminiConfigured={Boolean(store.runtime?.geminiConfigured)}
                  onNavigate={(m) => navigate(m)}
                  onOpenProject={openProject}
                  onNewProject={() => {
                    setNewProjectTemplateId(undefined);
                    setNewProjectOpen(true);
                  }}
                />
              )}
              {module === 'projects' && (
                <ProjectsView
                  store={store}
                  lang={lang}
                  role={role}
                  onRefresh={loadStore}
                  onOpenProject={openProject}
                  onNewProject={() => {
                    setNewProjectTemplateId(undefined);
                    setNewProjectOpen(true);
                  }}
                  onNotify={notify}
                />
              )}
              {module === 'templates' && (
                <TemplatesView
                  store={store}
                  lang={lang}
                  onUseTemplate={(tplId) => {
                    setNewProjectTemplateId(tplId);
                    setNewProjectOpen(true);
                  }}
                />
              )}
              {(module === 'services' ||
                module === 'github' ||
                module === 'vercel' ||
                module === 'database' ||
                module === 'payments') && (
                <ControlCentersView
                  mode={module}
                  store={store}
                  lang={lang}
                  onRefresh={loadStore}
                  onNavigate={(m) => navigate(m)}
                  onNotify={notify}
                />
              )}
              {module === 'wizard' && (
                <SetupWizardView
                  store={store}
                  lang={lang}
                  initialProjectId={moduleProjectId}
                  onRefresh={loadStore}
                  onNotify={notify}
                />
              )}
              {module === 'ai_ops' && (
                <AiOperationsView
                  store={store}
                  lang={lang}
                  role={role}
                  geminiConfigured={Boolean(store.runtime?.geminiConfigured)}
                  initialProjectId={moduleProjectId}
                  onRefresh={loadStore}
                  onNotify={notify}
                />
              )}
              {module === 'env_vars' && (
                <EnvVarsView store={store} lang={lang} role={role} onRefresh={loadStore} onNotify={notify} />
              )}
              {module === 'approvals' && (
                <ApprovalsView store={store} lang={lang} role={role} onRefresh={loadStore} onNotify={notify} />
              )}
              {module === 'costs' && <CostsView store={store} lang={lang} />}
              {module === 'testing' && (
                <TestingView store={store} lang={lang} onRefresh={loadStore} onNotify={notify} />
              )}
              {module === 'readiness' && (
                <ReadinessView store={store} lang={lang} onOpenProject={openProject} />
              )}
              {module === 'docs' && (
                <DocsView store={store} lang={lang} role={role} onRefresh={loadStore} onNotify={notify} />
              )}
              {module === 'security' && (
                <SecurityView store={store} lang={lang} role={role} onChangeRole={(next) => { setRole(next); setApiRole(next); }} />
              )}
              {module === 'audit' && <AuditView store={store} lang={lang} />}
              {module === 'identity' && (
                <IdentitySecurityView store={store} lang={lang} role={role} onRefresh={loadStore} onNotify={notify} />
              )}
              {module === 'service_accounts' && (
                <ServiceAccountsView store={store} lang={lang} role={role} onRefresh={loadStore} onNotify={notify} />
              )}
              {module === 'auto_config' && (
                <AutoConfigView store={store} lang={lang} role={role} onRefresh={loadStore} onNotify={notify} />
              )}
              {module === 'portfolio' && (
                <PortfolioView
                  store={store}
                  lang={lang}
                  role={role}
                  onRefresh={loadStore}
                  onOpenProject={openProject}
                  onNotify={notify}
                />
              )}
              {module === 'factory' && (
                <FactoryView
                  store={store}
                  lang={lang}
                  role={role}
                  geminiConfigured={Boolean(store.runtime?.geminiConfigured)}
                  onRefresh={loadStore}
                  onNavigate={navigate}
                  onNotify={notify}
                />
              )}
              {module === 'knowledge_base' && (
                <KnowledgeBaseView store={store} lang={lang} role={role} onRefresh={loadStore} onNotify={notify} />
              )}
              {module === 'workflows' && (
                <DurableWorkflowsView store={store} lang={lang} role={role} onRefresh={loadStore} onNotify={notify} />
              )}
              {module === 'release_center' && (
                <ReleaseCenterView store={store} lang={lang} role={role} onRefresh={loadStore} onNotify={notify} />
              )}
              {module === 'modules_catalog' && (
                <ModulesCatalogView lang={lang} onNavigate={(m) => navigate(m)} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Overlays */}
      {store && (
        <>
          <ProjectFormModal
            open={newProjectOpen}
            onClose={() => setNewProjectOpen(false)}
            store={store}
            lang={lang}
            initialTemplateId={newProjectTemplateId}
            onSaved={async () => {
              await loadStore();
            }}
            onNotify={notify}
          />
          <Project360Drawer
            project={activeProject}
            onClose={() => setActiveProjectId(null)}
            store={store}
            lang={lang}
            role={role}
            onRefresh={loadStore}
            onNavigate={navigate}
            onNotify={notify}
          />
          <CommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            store={store}
            lang={lang}
            onNavigate={(m) => navigate(m)}
            onOpenProject={openProject}
            onNewProject={() => setNewProjectOpen(true)}
            onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            onToggleLang={() => setLang((l) => (l === 'vi' ? 'en' : 'vi'))}
          />
        </>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label={tr(lang, 'Điều hướng di động', 'Mobile navigation')}
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16 items-center px-1">
          {[
            { id: 'overview' as ModuleId, icon: LayoutDashboard, labelVi: 'Tổng quan', labelEn: 'Home' },
            { id: 'projects' as ModuleId, icon: FolderKanban, labelVi: 'Dự án', labelEn: 'Projects' },
            { id: 'factory' as ModuleId, icon: Factory, labelVi: 'Factory', labelEn: 'Factory', primary: true },
            {
              id: 'approvals' as ModuleId,
              icon: ShieldAlert,
              labelVi: 'Duyệt',
              labelEn: 'Approvals',
              badge: pendingApprovalsCount,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = module === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-medium cursor-pointer transition-colors ${
                  item.primary
                    ? 'text-[#0B1E3B] dark:text-blue-400'
                    : active
                    ? 'text-[#0B1E3B] dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <span
                  className={`flex items-center justify-center rounded-xl transition-colors ${
                    item.primary
                      ? active
                        ? 'w-10 h-7 bg-[#0B1E3B] dark:bg-blue-600 text-white'
                        : 'w-10 h-7 bg-[#0B1E3B]/10 dark:bg-blue-600/20 text-[#0B1E3B] dark:text-blue-300'
                      : 'w-7 h-6'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <span className="truncate max-w-[64px]">{lang === 'vi' ? item.labelVi : item.labelEn}</span>
                {item.badge && item.badge > 0 ? (
                  <span className="absolute top-1.5 right-3 min-w-[16px] h-4 px-1 rounded-full bg-amber-600 text-white text-[9px] font-mono leading-4 text-center tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
          <button
            onClick={() => setMobileNavOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-medium text-slate-500 dark:text-slate-400 cursor-pointer"
          >
            <span className="flex items-center justify-center w-7 h-6">
              <Menu className="w-4 h-4" />
            </span>
            <span>{tr(lang, 'Thêm', 'More')}</span>
          </button>
        </div>
      </nav>

      {/* Toast Notification (clears mobile bottom bar cleanly) */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 lg:bottom-5 right-4 lg:right-5 z-[60] max-w-sm rounded-lg border px-4 py-2.5 text-xs font-medium shadow-lg ${
            toast.tone === 'error'
              ? 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100'
              : 'border-slate-200 bg-slate-900 text-white dark:border-slate-700 dark:bg-white dark:text-slate-900'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Moon,
  Sun,
  Menu,
  X,
  RotateCcw,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  ChevronRight,
  Bell,
  Sparkles,
  User,
  Shield,
  Globe,
  Settings,
  LogOut,
  Check,
  LayoutDashboard,
  FolderKanban,
  ShieldAlert,
} from 'lucide-react';
import type { Lang, ModuleId, Project, RoleId, ThemeMode } from './types.ts';
import { MODULE_META, ROLE_LABELS, tr } from './i18n.ts';
import {
  NAV_GROUPS_8,
  findGroupByModule,
  isValidModuleId,
  type NavGroupId,
} from './navigation.ts';
import {
  apiRequest,
  fetchStore,
  onVersionConflict,
  setApiRole,
  type StoreResponse,
  type VersionConflictEvent,
} from './api.ts';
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
import {
  DurableWorkflowsView,
  KnowledgeBaseView,
  ReleaseCenterView,
} from './components/FactoryOpsViews.tsx';
import { DriveRegistryView } from './components/DriveRegistryView.tsx';
import { SociviOrchestratorView } from './components/SociviOrchestratorView.tsx';
import { PortfolioView } from './components/PortfolioView.tsx';

function getInitialModuleFromHash(): ModuleId {
  try {
    const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0].trim();
    if (isValidModuleId(hash)) return hash;
  } catch {
    // ignore
  }
  return 'overview';
}

export default function App() {
  const [store, setStore] = useState<StoreResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [module, setModule] = useState<ModuleId>(() => getInitialModuleFromHash());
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
  const [openGroupId, setOpenGroupId] = useState<NavGroupId>(() => {
    try {
      const fromModule = findGroupByModule(getInitialModuleFromHash()).id;
      if (fromModule !== 'overview') return fromModule;
      const saved = localStorage.getItem('tim-open-group') as NavGroupId | null;
      if (saved && NAV_GROUPS_8.some((g) => g.id === saved)) return saved;
    } catch {
      // ignore
    }
    return 'ai';
  });

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' } | null>(null);
  const [versionConflict, setVersionConflict] = useState<VersionConflictEvent | null>(null);

  const accountRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const notify = useCallback((msg: string, tone: 'info' | 'error' = 'info') => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3600);
  }, []);

  const [loginRequired, setLoginRequired] = useState(false);
  const [verified, setVerified] = useState(false);
  useEffect(() => {
    const requireLogin = () => { setStore(null); setLoginRequired(true); };
    const applyRole = (event: Event) => {
      const next = (event as CustomEvent<RoleId>).detail;
      setRole(next);
      setVerified(true);
    };
    window.addEventListener('tim-login-required', requireLogin);
    window.addEventListener('tim-verified-role', applyRole);
    return () => {
      window.removeEventListener('tim-login-required', requireLogin);
      window.removeEventListener('tim-verified-role', applyRole);
    };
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
    return onVersionConflict((event) => {
      setVersionConflict(event);
    });
  }, []);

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

  // Keep openGroupId synced when route changes externally or via hash
  useEffect(() => {
    const onHashChange = () => {
      const target = getInitialModuleFromHash();
      setModule(target);
      const grp = findGroupByModule(target);
      if (grp.items.length > 1) {
        setOpenGroupId(grp.id);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Global keyboard shortcuts (Ctrl+K / Cmd+K / Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        setAccountMenuOpen(false);
        setNotifMenuOpen(false);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setAccountMenuOpen(false);
        setNotifMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close popovers on outside click
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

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

  const navigate = useCallback((target: ModuleId, projectId?: string) => {
    setModule(target);
    setModuleProjectId(projectId);
    setMobileNavOpen(false);
    setAccountMenuOpen(false);
    setNotifMenuOpen(false);
    const grp = findGroupByModule(target);
    if (grp.items.length > 1) {
      setOpenGroupId(grp.id);
      try {
        localStorage.setItem('tim-open-group', grp.id);
      } catch {
        // ignore
      }
    }
    try {
      const nextHash = `#/${target}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleGroupClick = (groupId: NavGroupId) => {
    const grp = NAV_GROUPS_8.find((g) => g.id === groupId);
    if (!grp) return;
    if (grp.items.length === 1) {
      navigate(grp.items[0].id);
      return;
    }
    const willOpen = openGroupId !== groupId;
    setOpenGroupId(willOpen ? groupId : ('' as NavGroupId));
    if (willOpen) {
      try {
        localStorage.setItem('tim-open-group', groupId);
      } catch {
        // ignore
      }
    }
  };

  const openProject = (p: Project) => {
    setActiveProjectId(p.id);
  };

  const activeGroup = useMemo(() => findGroupByModule(module), [module]);
  const activeProject = store?.projects.find((p) => p.id === activeProjectId) || null;
  const activeProjectsCount = useMemo(
    () => store?.projects.filter((p) => !p.isDeleted).length || 0,
    [store?.projects]
  );
  const pendingApprovals = useMemo(
    () => store?.approvals.filter((a) => a.status === 'pending') || [],
    [store?.approvals]
  );
  const pendingGates = useMemo(
    () => store?.approvalGates.filter((g) => g.status === 'pending') || [],
    [store?.approvalGates]
  );
  const pendingCheckpoints = useMemo(
    () =>
      store?.checkpoints.filter(
        (c) => c.status === 'awaiting_authentication' || c.status === 'awaiting_approval'
      ) || [],
    [store?.checkpoints]
  );
  const totalApprovalPending = pendingApprovals.length + pendingGates.length;
  const totalNotifications = totalApprovalPending + pendingCheckpoints.length;

  const handleResetDemo = async () => {
    setAccountMenuOpen(false);
    try {
      const data = await apiRequest<StoreResponse>('/api/reset-demo', { method: 'POST' });
      setStore(data);
      notify(
        tr(lang, 'Đã đặt lại dữ liệu trải nghiệm về ban đầu.', 'Demo dataset reset to initial seed.')
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reset failed', 'error');
    }
  };

  const handleSwitchRole = (next: RoleId) => {
    if (verified) return;
    setRole(next);
    setApiRole(next);
    notify(
      tr(
        lang,
        `Đã chuyển vai trò kiểm thử: ${ROLE_LABELS[next].vi}`,
        `Switched demo preview role: ${ROLE_LABELS[next].en}`
      )
    );
  };

  const shortOwnerName = verified ? tr(lang, 'Tài khoản', 'Account') : store?.ownerIdentity.initialized
    ? store.ownerIdentity.adminEmail.split('@')[0]
    : tr(lang, 'Chủ sở hữu', 'Owner');

  const getGroupBadge = (groupId: NavGroupId): number => {
    if (groupId === 'approvals') return totalApprovalPending;
    if (groupId === 'projects') return activeProjectsCount;
    if (groupId === 'services') return pendingCheckpoints.length;
    return 0;
  };

  const getItemBadge = (id: ModuleId): number => {
    if (id === 'approvals') return pendingApprovals.length;
    if (id === 'release_center') return pendingGates.length;
    if (id === 'auto_config') return pendingCheckpoints.length;
    if (id === 'portfolio') return activeProjectsCount;
    return 0;
  };

  const renderAccountPopoverContent = () => (
    <div className="w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 text-[13px] z-50">
      <div className="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2.5">
        <img
          src="/src/assets/images/tim_owner_avatar_1798277165204.jpg"
          alt={shortOwnerName}
          referrerPolicy="no-referrer"
          className="w-9 h-9 rounded-full object-cover object-top border border-slate-200 dark:border-slate-700 shrink-0"
        />
        <div className="min-w-0">
          <p className="font-semibold text-slate-900 dark:text-white truncate">{shortOwnerName}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {ROLE_LABELS[role][lang]}
            {store?.runtime?.authMode === 'experience_demo_isolated'
              ? ` · ${tr(lang, 'Trải nghiệm', 'Demo')}`
              : ''}
          </p>
        </div>
      </div>

      <div className="py-1">
        <button
          onClick={() => navigate('identity')}
          className="w-full px-3 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-left"
        >
          <User className="w-4 h-4 text-slate-400 shrink-0" />
          {tr(lang, 'Hồ sơ cá nhân', 'Profile')}
        </button>
        <button
          onClick={() => navigate('security')}
          className="w-full px-3 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-left"
        >
          <Shield className="w-4 h-4 text-slate-400 shrink-0" />
          {tr(lang, 'Định danh và bảo mật', 'Identity & Security')}
        </button>
        <button
          onClick={() => navigate('modules_catalog')}
          className="w-full px-3 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-left"
        >
          <Settings className="w-4 h-4 text-slate-400 shrink-0" />
          {tr(lang, 'Cài đặt', 'Settings')}
        </button>
      </div>

      <div className="py-1 border-t border-slate-100 dark:border-slate-800">
        <button
          onClick={() => setLang((l) => (l === 'vi' ? 'en' : 'vi'))}
          className="w-full px-3 py-2 flex items-center justify-between text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5">
            <Globe className="w-4 h-4 text-slate-400 shrink-0" />
            {tr(lang, 'Ngôn ngữ', 'Language')}
          </span>
          <span className="text-[11px] font-mono text-slate-500">
            {lang === 'vi' ? 'Tiếng Việt' : 'English'}
          </span>
        </button>
        <button
          onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          className="w-full px-3 py-2 flex items-center justify-between text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5">
            {theme === 'light' ? (
              <Moon className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            {tr(lang, 'Giao diện', 'Appearance')}
          </span>
          <span className="text-[11px] text-slate-500">
            {theme === 'light' ? tr(lang, 'Sáng', 'Light') : tr(lang, 'Tối', 'Dark')}
          </span>
        </button>
      </div>

      {!verified && (<div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800">
        <label className="block text-[10px] font-medium text-slate-400 mb-1">
          {tr(lang, 'Xem thử vai trò', 'Role Preview')}
        </label>
        <select
          aria-label={tr(lang, 'Xem thử vai trò', 'Role Preview')}
          value={role}
          onChange={(e) => handleSwitchRole(e.target.value as RoleId)}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
        >
          {(Object.keys(ROLE_LABELS) as RoleId[]).map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r][lang]}
            </option>
          ))}
        </select>
      </div>)}

      <div className="py-1 border-t border-slate-100 dark:border-slate-800">
        {!verified && (role === 'owner' || role === 'administrator') && (
          <button
            onClick={handleResetDemo}
            className="w-full px-3 py-2 flex items-center gap-2.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-left"
          >
            <RotateCcw className="w-4 h-4 text-slate-400 shrink-0" />
            {tr(lang, 'Đặt lại dữ liệu mẫu', 'Reset demo data')}
          </button>
        )}
        <button
          onClick={() => {
            setAccountMenuOpen(false);
            if (verified) {
              apiRequest('/api/session/logout', { method: 'POST', body: '{}' })
                .then(() => window.location.reload())
                .catch(() => notify('Chưa xác nhận được đăng xuất. Hãy tải lại trang.', 'error'));
              return;
            }
            handleSwitchRole('viewer');
            notify(
              tr(
                lang,
                'Đã chuyển về chế độ Chỉ xem an toàn.',
                'Switched to safe read-only Viewer mode.'
              )
            );
          }}
          className="w-full px-3 py-2 flex items-center gap-2.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer text-left"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {tr(lang, 'Đăng xuất', 'Sign out')}
        </button>
      </div>
    </div>
  );

  const renderSidebar = (collapsed: boolean, isMobileDrawer = false) => (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      {/* Brand Wordmark */}
      <div
        className={`h-12 border-b border-slate-100 dark:border-slate-800 flex items-center shrink-0 ${
          collapsed ? 'justify-center px-2' : 'justify-between px-3.5'
        }`}
      >
        <button
          onClick={() => navigate('overview')}
          title="TIM TECH HUB"
          className="inline-flex items-center gap-2 text-left cursor-pointer whitespace-nowrap shrink-0"
        >
          <img
            src="/logo.svg"
            alt="TIM TECH HUB"
            referrerPolicy="no-referrer"
            className="w-6 h-6 rounded-md shrink-0 shadow-sm"
          />
          {!collapsed && (
            <span className="text-[13px] font-bold tracking-tight text-slate-900 dark:text-white">
              TIM TECH HUB
            </span>
          )}
        </button>
        {isMobileDrawer && (
          <button
            onClick={() => setMobileNavOpen(false)}
            aria-label={tr(lang, 'Đóng menu', 'Close menu')}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Prominent One Command Primary Action */}
      <div className={`pt-2.5 pb-1.5 shrink-0 ${collapsed ? 'px-2' : 'px-2.5'}`}>
        <button
          onClick={() => navigate('factory')}
          title="One Command"
          className={`w-full h-9 rounded-lg bg-[#0B1E3B] hover:bg-[#14305c] dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-[13px] font-semibold flex items-center transition-colors cursor-pointer ${
            collapsed ? 'justify-center px-0' : 'justify-center gap-2 px-3'
          }`}
        >
          <Sparkles className="w-[18px] h-[18px] shrink-0" />
          {!collapsed && <span>One Command</span>}
        </button>
      </div>

      {/* Exactly 8 Accordion Navigation Groups */}
      <nav
        aria-label={tr(lang, 'Điều hướng chính', 'Main navigation')}
        className={`flex-1 overflow-y-auto py-1.5 space-y-0.5 ${collapsed ? 'px-2' : 'px-2.5'}`}
      >
        {NAV_GROUPS_8.map((group) => {
          const GroupIcon = group.icon;
          const isSingle = group.items.length === 1;
          const isActiveGroup = activeGroup.id === group.id;
          const isExpanded = !collapsed && !isSingle && openGroupId === group.id;
          const groupBadge = getGroupBadge(group.id);
          const groupLabel = lang === 'vi' ? group.labelVi : group.labelEn;

          return (
            <div key={group.id} className="space-y-0.5">
              <button
                onClick={() =>
                  collapsed ? navigate(group.defaultModule) : handleGroupClick(group.id)
                }
                title={groupLabel}
                className={`w-full h-9 rounded-lg text-[13px] font-medium flex items-center transition-colors cursor-pointer whitespace-nowrap ${
                  collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
                } ${
                  isActiveGroup && (isSingle || collapsed || !isExpanded)
                    ? 'bg-slate-100 text-[#0B1E3B] dark:bg-slate-800 dark:text-white font-semibold'
                    : isActiveGroup
                    ? 'text-[#0B1E3B] dark:text-blue-400 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <GroupIcon className="w-[18px] h-[18px] shrink-0" />
                  {!collapsed && <span className="truncate">{groupLabel}</span>}
                </span>

                {!collapsed && (
                  <span className="inline-flex items-center gap-1.5 shrink-0">
                    {groupBadge > 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          group.id === 'approvals' || group.id === 'services'
                            ? 'text-amber-600 dark:text-amber-400 font-semibold'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {groupBadge}
                      </span>
                    )}
                    {!isSingle &&
                      (isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      ))}
                  </span>
                )}
              </button>

              {/* Level-2 Submenu Items */}
              {isExpanded && (
                <div className="pl-7 pr-1 py-0.5 space-y-0.5">
                  {group.items.map((item) => {
                    const active = module === item.id;
                    const badge = getItemBadge(item.id);
                    return (
                      <button
                        key={item.id}
                        onClick={() => navigate(item.id)}
                        className={`w-full h-8 px-2.5 rounded-lg text-[13px] flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#0B1E3B] text-white dark:bg-blue-600 font-medium'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <span className="truncate">{MODULE_META[item.id][lang]}</span>
                        {badge > 0 && (
                          <span
                            className={`font-mono text-[11px] tabular-nums shrink-0 ${
                              active
                                ? 'text-blue-200'
                                : item.id === 'approvals' ||
                                  item.id === 'release_center' ||
                                  item.id === 'auto_config'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Compact Account Trigger at Bottom of Sidebar */}
      <div
        className={`relative border-t border-slate-100 dark:border-slate-800 shrink-0 ${
          collapsed ? 'p-2 flex justify-center' : 'p-2.5'
        }`}
      >
        <button
          onClick={() => {
            if (isMobileDrawer) {
              setMobileNavOpen(false);
            }
            setAccountMenuOpen((v) => !v);
          }}
          title={shortOwnerName}
          className={`w-full rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center transition-colors cursor-pointer ${
            collapsed ? 'justify-center p-1' : 'gap-2.5 px-2 py-1.5 text-left'
          }`}
        >
          <img
            src="/src/assets/images/tim_owner_avatar_1798277165204.jpg"
            alt={shortOwnerName}
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
          />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-slate-900 dark:text-white truncate leading-tight">
                {shortOwnerName}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate leading-tight">
                {ROLE_LABELS[role][lang]}
              </p>
            </div>
          )}
        </button>
      </div>
    </div>
  );

  if (loginRequired) return <HubLogin />;

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 overflow-x-hidden">
      {/* Desktop Sidebar (240px expanded / 64px collapsed) */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[64px]' : 'w-[240px]'
        }`}
      >
        {renderSidebar(sidebarCollapsed, false)}
      </aside>

      {/* Tablet Icon Rail Sidebar (64px) */}
      <aside className="hidden md:block lg:hidden w-[64px] shrink-0 sticky top-0 h-screen">
        {renderSidebar(true, false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-slate-950/50 backdrop-blur-xs"
          onClick={() => setMobileNavOpen(false)}
        >
          <div className="w-[240px] max-w-[82vw] h-full" onClick={(e) => e.stopPropagation()}>
            {renderSidebar(false, true)}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Enterprise Header */}
        <header className="sticky top-0 z-30 h-12 px-3 sm:px-5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-sm flex items-center justify-between gap-2.5">
          {/* Left: Sidebar Toggle + Breadcrumb */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              aria-label={tr(lang, 'Mở menu', 'Open menu')}
              className="md:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-[18px] h-[18px]" />
            </button>
            <button
              onClick={toggleSidebarCollapsed}
              aria-label={tr(lang, 'Thu gọn thanh bên', 'Toggle sidebar')}
              title={tr(lang, 'Thu gọn / mở rộng thanh bên', 'Collapse / expand sidebar')}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-[18px] h-[18px]" />
              ) : (
                <PanelLeftClose className="w-[18px] h-[18px]" />
              )}
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px] min-w-0 truncate">
              {activeGroup.id !== 'overview' && (
                <>
                  <button
                    onClick={() => navigate(activeGroup.defaultModule)}
                    className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hidden sm:inline whitespace-nowrap cursor-pointer"
                  >
                    {lang === 'vi' ? activeGroup.labelVi : activeGroup.labelEn}
                  </button>
                  <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
                </>
              )}
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {MODULE_META[module][lang]}
              </span>
            </nav>
          </div>

          {/* Right: Global Search / Command Palette / Notifications / Account */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              onClick={() => setPaletteOpen(true)}
              title={tr(lang, 'Tìm kiếm nhanh (Ctrl+K)', 'Global Search (Ctrl+K)')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {tr(lang, 'Tìm dự án, phân hệ...', 'Search...')}
              </span>
              <span className="hidden md:inline font-mono text-[10px] text-slate-400">
                Ctrl+K
              </span>
            </button>

            {/* Notifications Popover */}
            <div ref={notifRef} className="relative">
              <button
                onClick={() => {
                  setNotifMenuOpen((v) => !v);
                  setAccountMenuOpen(false);
                }}
                aria-label={tr(lang, 'Thông báo', 'Notifications')}
                className="relative p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Bell className="w-[18px] h-[18px]" />
                {totalNotifications > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-600 text-white text-[9px] font-mono leading-4 text-center tabular-nums">
                    {totalNotifications}
                  </span>
                )}
              </button>

              {notifMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-80 max-w-[90vw] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-2 z-50">
                  <div className="px-3.5 pb-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {tr(lang, 'Thông báo chờ xử lý', 'Pending Notifications')}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {totalNotifications}
                    </span>
                  </div>
                  {totalNotifications === 0 ? (
                    <div className="px-3.5 py-6 text-center text-xs text-slate-500 dark:text-slate-400 inline-flex flex-col items-center gap-1.5 w-full">
                      <Check className="w-4 h-4 text-emerald-500" />
                      {tr(lang, 'Không có mục chờ xử lý.', 'All caught up.')}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                      {pendingApprovals.slice(0, 3).map((item) => (
                        <button
                          key={item.id}
                          onClick={() => navigate('approvals')}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                        >
                          <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-amber-700 dark:text-amber-400">
                            {tr(lang, 'Yêu cầu phê duyệt', 'Approval required')}
                          </p>
                        </button>
                      ))}
                      {pendingGates.slice(0, 3).map((g) => (
                        <button
                          key={g.id}
                          onClick={() => navigate('release_center')}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                        >
                          <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                            {g.title}
                          </p>
                          <p className="text-[11px] text-blue-700 dark:text-blue-400">
                            {tr(lang, 'Cổng phát hành chờ duyệt', 'Release gate pending')}
                          </p>
                        </button>
                      ))}
                      {pendingCheckpoints.slice(0, 3).map((c) => (
                        <button
                          key={c.id}
                          onClick={() => navigate('auto_config')}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                        >
                          <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                            {c.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tr(lang, 'Điểm xác thực thủ công', 'Manual auth checkpoint')}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Header Account Popover Trigger */}
            <div ref={accountRef} className="relative">
              <button
                onClick={() => {
                  setAccountMenuOpen((v) => !v);
                  setNotifMenuOpen(false);
                }}
                aria-label={tr(lang, 'Tài khoản', 'Account menu')}
                className="flex items-center gap-2 rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <img
                  src="/src/assets/images/tim_owner_avatar_1798277165204.jpg"
                  alt={shortOwnerName}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                />
              </button>
              {accountMenuOpen && (
                <div className="absolute right-0 mt-1.5 z-50">{renderAccountPopoverContent()}</div>
              )}
            </div>
          </div>
        </header>

        {/* Internal Workspace Tab Bar (shown inside grouped workspaces for fast switching) */}
        {activeGroup.items.length > 1 && (
          <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 px-3 sm:px-5 overflow-x-auto">
            <div className="flex items-center gap-1 h-10 min-w-max">
              {activeGroup.items.map((item) => {
                const active = module === item.id;
                const badge = getItemBadge(item.id);
                return (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.id)}
                    className={`h-8 px-3 rounded-lg text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0B1E3B]/10 text-[#0B1E3B] dark:bg-blue-600/20 dark:text-blue-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>{MODULE_META[item.id][lang]}</span>
                    {badge > 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          item.id === 'approvals' ||
                          item.id === 'release_center' ||
                          item.id === 'auto_config'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Main Compact Workspace Container */}
        <main className="flex-1 px-3 sm:px-4 lg:px-5 py-3 pb-20 md:pb-4 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-3">
              <div className="h-28 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-20 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : error || !store ? (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-5 text-sm text-rose-800 dark:text-rose-200 space-y-3">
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
              {versionConflict && (
                <div
                  role="alert"
                  className="mb-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-rose-900 dark:text-rose-200"
                >
                  <div className="min-w-0">
                    <span className="font-semibold">
                      {tr(lang, 'Xung đột phiên bản dữ liệu (HTTP 409): ', 'Version conflict detected (HTTP 409): ')}
                    </span>
                    <span>
                      {versionConflict.expectedVersion !== undefined &&
                      versionConflict.currentVersion !== undefined
                        ? tr(
                            lang,
                            `Bạn đang sửa v${versionConflict.expectedVersion}, máy chủ đã lên v${versionConflict.currentVersion}. Dữ liệu không bị ghi đè.`,
                            `You edited v${versionConflict.expectedVersion}, server is now at v${versionConflict.currentVersion}. Changes were not overwritten.`
                          )
                        : versionConflict.message}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={async () => {
                        await loadStore();
                        setVersionConflict(null);
                        notify(tr(lang, 'Đã tải lại trạng thái mới nhất từ máy chủ.', 'Reloaded latest state from server.'));
                      }}
                      className="rounded-md bg-rose-700 hover:bg-rose-800 px-3 py-1 text-[11px] font-medium text-white cursor-pointer"
                    >
                      {tr(lang, 'Tải lại mới nhất', 'Reload Latest')}
                    </button>
                    <button
                      onClick={() => setVersionConflict(null)}
                      className="rounded-md border border-rose-300 dark:border-rose-700 px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                    >
                      {tr(lang, 'Ẩn', 'Dismiss')}
                    </button>
                  </div>
                </div>
              )}
              {store.runtime?.isEphemeral && (
                <div className="mb-3 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200">
                  {tr(
                    lang,
                    'Chế độ trải nghiệm trên Vercel đang dùng bộ nhớ tạm thời. Kết nối Supabase PostgreSQL để lưu dữ liệu bền vững.',
                    'Running Experience Mode on Vercel with ephemeral memory. Connect Supabase PostgreSQL for persistent storage.'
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
                  role={role}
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
                <EnvVarsView
                  store={store}
                  lang={lang}
                  role={role}
                  onRefresh={loadStore}
                  onNotify={notify}
                />
              )}
              {module === 'approvals' && (
                <ApprovalsView
                  store={store}
                  lang={lang}
                  role={role}
                  onRefresh={loadStore}
                  onNotify={notify}
                />
              )}
              {module === 'costs' && <CostsView store={store} lang={lang} />}
              {module === 'testing' && (
                <TestingView
                  store={store}
                  lang={lang}
                  onRefresh={loadStore}
                  onNotify={notify}
                />
              )}
              {module === 'readiness' && (
                <ReadinessView store={store} lang={lang} onOpenProject={openProject} />
              )}
              {module === 'docs' && (
                <DocsView
                  store={store}
                  lang={lang}
                  role={role}
                  onRefresh={loadStore}
                  onNotify={notify}
                />
              )}
              {module === 'security' && (
                <SecurityView
                  store={store}
                  lang={lang}
                  role={role}
                  onChangeRole={handleSwitchRole}
                />
              )}
              {module === 'audit' && <AuditView store={store} lang={lang} />}
              {module === 'identity' && (
                <IdentitySecurityView
                  store={store}
                  lang={lang}
                  role={role}
                  onRefresh={loadStore}
                  onNotify={notify}
                />
              )}
              {module === 'service_accounts' && (
                <ServiceAccountsView
                  store={store}
                  lang={lang}
                  role={role}
                  onRefresh={loadStore}
                  onNotify={notify}
                />
              )}
              {module === 'auto_config' && (
                <AutoConfigView
                  store={store}
                  lang={lang}
                  role={role}
                  onRefresh={loadStore}
                  onNotify={notify}
                />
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
                <KnowledgeBaseView
                  store={store}
                  lang={lang}
                  role={role}
                  onRefresh={loadStore}
                  onNotify={notify}
                />
              )}
              {module === 'workflows' && (
                <DurableWorkflowsView
                  store={store}
                  lang={lang}
                  role={role}
                  onRefresh={loadStore}
                  onNotify={notify}
                  onNavigate={navigate}
                />
              )}
              {module === 'drive_registry' && (
                <DriveRegistryView lang={lang} role={role} onNotify={notify} />
              )}
              {module === 'socivi' && (
                <SociviOrchestratorView lang={lang} role={role} onNotify={notify} />
              )}
              {module === 'release_center' && (
                <ReleaseCenterView
                  store={store}
                  lang={lang}
                  role={role}
                  onRefresh={loadStore}
                  onNotify={notify}
                />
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

      {/* Mobile Bottom Navigation Bar (< md) */}
      <nav
        aria-label={tr(lang, 'Điều hướng di động', 'Mobile navigation')}
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16 items-center px-1">
          {[
            { id: 'overview' as ModuleId, group: 'overview' as NavGroupId, icon: LayoutDashboard, labelVi: 'Tổng quan', labelEn: 'Home' },
            { id: 'portfolio' as ModuleId, group: 'projects' as NavGroupId, icon: FolderKanban, labelVi: 'Dự án', labelEn: 'Projects' },
            { id: 'factory' as ModuleId, group: 'ai' as NavGroupId, icon: Sparkles, labelVi: 'One Command', labelEn: 'AI Hub', primary: true },
            { id: 'approvals' as ModuleId, group: 'approvals' as NavGroupId, icon: ShieldAlert, labelVi: 'Phê duyệt', labelEn: 'Approvals', badge: totalApprovalPending },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeGroup.id === item.group;
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-medium cursor-pointer transition-colors ${
                  active ? 'text-[#0B1E3B] dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <span
                  className={`flex items-center justify-center rounded-lg transition-colors ${
                    item.primary
                      ? active
                        ? 'w-10 h-7 bg-[#0B1E3B] dark:bg-blue-600 text-white'
                        : 'w-10 h-7 bg-[#0B1E3B]/10 dark:bg-blue-600/20 text-[#0B1E3B] dark:text-blue-300'
                      : 'w-7 h-6'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                </span>
                <span className="truncate max-w-[68px]">
                  {lang === 'vi' ? item.labelVi : item.labelEn}
                </span>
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
              <Menu className="w-[18px] h-[18px]" />
            </span>
            <span>{tr(lang, 'Thêm', 'More')}</span>
          </button>
        </div>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 md:bottom-5 right-4 md:right-5 z-[60] max-w-sm rounded-lg border px-4 py-2.5 text-xs font-medium shadow-lg ${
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

function HubLogin() {
  const [action, setAction] = useState<'password' | 'send' | 'verify'>('password');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage('');
    const values = new FormData(event.currentTarget);
    try {
      await apiRequest('/api/session/login', {
        method: 'POST',
        body: JSON.stringify({ action, email: String(values.get('email')).trim(),
          password: values.get('password'), code: String(values.get('code') || '').trim() }),
      });
      if (action === 'send') {
        setAction('verify');
        setMessage('Nhấn giữ hoặc nhấp chuột phải vào “Sign in” trong email, chọn sao chép liên kết và dán bên dưới. Nếu nhận mã số, hãy nhập mã đó.');
      } else {
        window.location.reload();
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Không thể đăng nhập.');
    } finally {
      setBusy(false);
    }
  }
  const field = 'mt-1.5 w-full rounded-lg border border-slate-300 p-3 focus:border-blue-600';
  return (
    <main className="min-h-dvh grid place-items-center bg-slate-50 p-4 text-slate-900">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm text-sm">
        <div className="flex items-center gap-2 font-bold"><img alt="" src="/logo.svg" className="size-7" />TIM TECH HUB</div>
        <h1 className="text-2xl font-bold">Đăng nhập</h1>
        <label className="block font-medium">Email
          <input type="email" autoComplete="username" name="email" className={field} required />
        </label>
        {action === 'password' && <label className="block font-medium">Mật khẩu
          <input type="password" autoComplete="current-password" name="password" className={field} required />
        </label>}
        {action === 'verify' && <label className="block font-medium">Liên kết hoặc mã xác nhận
          <input name="code" type="password" autoComplete="one-time-code" maxLength={4096} className={field} required />
        </label>}
        {action === 'send' && <button type="button" disabled={busy} className="text-blue-700 cursor-pointer"
          onClick={() => {setAction('verify'); setMessage('Dán liên kết từ nút “Sign in” trong email mới nhất.');}}>
          Tôi đã có liên kết hoặc mã
        </button>}
        {message && <p role="status"  className="text-sm text-slate-700">{message}</p>}
        <button disabled={busy} className="w-full bg-[#0B1E3B] text-white rounded-lg py-3 font-semibold disabled:opacity-60 cursor-pointer">
          {busy ? 'Đang xử lý…' : action === 'send' ? 'Gửi email đăng nhập' : 'Đăng nhập'}
        </button>
        <button type="button" disabled={busy} className="w-full text-blue-700 font-medium cursor-pointer"
          onClick={() => { setAction(action === 'password' ? 'send' : 'password'); setMessage(''); }}>
          {action === 'password' ? 'Đăng nhập qua email' : 'Dùng mật khẩu'}
        </button>
      </form>
    </main>
  );
}

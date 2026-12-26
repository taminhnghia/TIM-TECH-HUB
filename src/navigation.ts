import type React from 'react';
import {
  LayoutDashboard,
  Sparkles,
  FolderKanban,
  Code2,
  Blocks,
  Activity,
  ShieldCheck,
  Settings,
  Factory,
  Bot,
  BookMarked,
  Workflow,
  BookOpen,
  FolderGit2,
  Layers,
  GitBranch,
  Globe,
  FlaskConical,
  ClipboardCheck,
  UserCog,
  Wand2,
  KeyRound,
  Database,
  CreditCard,
  Wallet,
  ScrollText,
  ShieldAlert,
  Rocket,
  UserCheck,
  Lock,
  Grid2x2,
  HardDrive,
  Share2,
} from 'lucide-react';
import type { ModuleId } from './types.ts';

export type NavGroupId =
  | 'overview'
  | 'ai'
  | 'projects'
  | 'dev'
  | 'services'
  | 'ops'
  | 'approvals'
  | 'settings';

export interface NavItemDef {
  id: ModuleId;
  icon: React.ComponentType<{ className?: string }>;
}

export interface NavGroupDef {
  id: NavGroupId;
  labelVi: string;
  labelEn: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultModule: ModuleId;
  items: NavItemDef[];
}

/**
 * SMP03-UI: Exactly 8 Level-1 menu groups organizing all 27 workspace routes
 * (covering all 100+ modules) with zero hardcoded counts and no TH01–TH100 codes.
 */
export const NAV_GROUPS_8: NavGroupDef[] = [
  {
    id: 'overview',
    labelVi: 'Tổng quan',
    labelEn: 'Overview',
    icon: LayoutDashboard,
    defaultModule: 'overview',
    items: [{ id: 'overview', icon: LayoutDashboard }],
  },
  {
    id: 'ai',
    labelVi: 'Trung tâm AI',
    labelEn: 'AI Center',
    icon: Sparkles,
    defaultModule: 'factory',
    items: [
      { id: 'factory', icon: Factory },
      { id: 'ai_ops', icon: Bot },
      { id: 'knowledge_base', icon: BookMarked },
      { id: 'workflows', icon: Workflow },
      { id: 'docs', icon: BookOpen },
    ],
  },
  {
    id: 'projects',
    labelVi: 'Dự án',
    labelEn: 'Projects',
    icon: FolderKanban,
    defaultModule: 'portfolio',
    items: [
      { id: 'portfolio', icon: FolderGit2 },
      { id: 'projects', icon: FolderKanban },
      { id: 'drive_registry', icon: HardDrive },
      { id: 'templates', icon: Layers },
    ],
  },
  {
    id: 'dev',
    labelVi: 'Phát triển',
    labelEn: 'Development',
    icon: Code2,
    defaultModule: 'github',
    items: [
      { id: 'github', icon: GitBranch },
      { id: 'vercel', icon: Globe },
      { id: 'testing', icon: FlaskConical },
      { id: 'readiness', icon: ClipboardCheck },
    ],
  },
  {
    id: 'services',
    labelVi: 'Dịch vụ',
    labelEn: 'Services',
    icon: Blocks,
    defaultModule: 'services',
    items: [
      { id: 'services', icon: Blocks },
      { id: 'service_accounts', icon: UserCog },
      { id: 'auto_config', icon: Sparkles },
      { id: 'env_vars', icon: KeyRound },
      { id: 'database', icon: Database },
      { id: 'payments', icon: CreditCard },
      { id: 'wizard', icon: Wand2 },
    ],
  },
  {
    id: 'ops',
    labelVi: 'Vận hành',
    labelEn: 'Operations',
    icon: Activity,
    defaultModule: 'costs',
    items: [
      { id: 'socivi', icon: Share2 },
      { id: 'costs', icon: Wallet },
      { id: 'audit', icon: ScrollText },
    ],
  },
  {
    id: 'approvals',
    labelVi: 'Phê duyệt',
    labelEn: 'Approvals',
    icon: ShieldCheck,
    defaultModule: 'approvals',
    items: [
      { id: 'approvals', icon: ShieldAlert },
      { id: 'release_center', icon: Rocket },
    ],
  },
  {
    id: 'settings',
    labelVi: 'Cài đặt',
    labelEn: 'Settings',
    icon: Settings,
    defaultModule: 'identity',
    items: [
      { id: 'identity', icon: UserCheck },
      { id: 'security', icon: Lock },
      { id: 'modules_catalog', icon: Grid2x2 },
    ],
  },
];

const ALL_MODULE_IDS = new Set<string>(
  NAV_GROUPS_8.flatMap((g) => g.items.map((i) => i.id))
);

export function findGroupByModule(moduleId: ModuleId): NavGroupDef {
  return (
    NAV_GROUPS_8.find((g) => g.items.some((i) => i.id === moduleId)) ||
    NAV_GROUPS_8[0]
  );
}

export function isValidModuleId(raw: string): raw is ModuleId {
  return ALL_MODULE_IDS.has(raw);
}

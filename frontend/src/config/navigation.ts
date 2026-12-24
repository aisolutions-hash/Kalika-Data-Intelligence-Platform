import {
  Activity,
  BarChart3,
  Boxes,
  BrainCircuit,
  Download,
  FileBarChart2,
  FolderSearch,
  GitBranch,
  History,
  LayoutDashboard,
  Lightbulb,
  Network,
  Shield,
  Sparkles,
  UploadCloud,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { UserRole } from '@/types';

export type NavGroup =
  | 'data-management'
  | 'graph-intelligence'
  | 'reinforcement-learning'
  | 'reports'
  | 'administration';

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  description: string;
  group?: NavGroup;
  minRole?: UserRole;
  hidden?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  {
    label: 'Overview',
    path: '/',
    icon: LayoutDashboard,
    description: 'Unified workspace for your data intelligence metrics.',
  },
  // Data Management
  {
    label: 'Data Explorer',
    path: '/data-explorer',
    icon: FolderSearch,
    description: 'Browse folders and files in the kalika_enterprises bucket.',
    group: 'data-management',
  },
  {
    label: 'Upload Manager',
    path: '/upload-manager',
    icon: UploadCloud,
    description: 'Create folders and upload files into a selected GCS destination.',
    group: 'data-management',
    minRole: 'admin',
  },
  {
    label: 'Processing History',
    path: '/processing-history',
    icon: History,
    description: 'Review extraction results, processing metrics and retries.',
    group: 'data-management',
  },
  // Graph Intelligence
  {
    label: 'Temporal Graph Explorer',
    path: '/temporal-graph-explorer',
    icon: Network,
    description: 'Explore the actual entity network with timeline and filters.',
    group: 'graph-intelligence',
  },
  {
    label: 'Entity Explorer',
    path: '/entity-explorer',
    icon: Boxes,
    description: 'Inspect entities, connections, sources and merge suggestions.',
    group: 'graph-intelligence',
  },
  {
    label: 'Relationship Analytics',
    path: '/relationship-analytics',
    icon: GitBranch,
    description: 'Computed network metrics, growth, centrality and communities.',
    group: 'graph-intelligence',
  },
  // Reinforcement Learning
  {
    label: 'RL Engine',
    path: '/rl-engine',
    icon: BrainCircuit,
    description: 'Training status, episode rewards, action distribution and model versions.',
    group: 'reinforcement-learning',
  },
  {
    label: 'Recommendations',
    path: '/rl-recommendations',
    icon: Sparkles,
    description: 'Advisory graph exploration and processing priorities.',
    group: 'reinforcement-learning',
  },
  {
    label: 'Explainability (XAI)',
    path: '/xai',
    icon: Lightbulb,
    description: 'Feature importance, PPO policy sensitivity, prediction factors and KPI traceability.',
    group: 'reinforcement-learning',
  },
  // Reports
  {
    label: 'Dashboard Reports',
    path: '/reports/dashboard',
    icon: FileBarChart2,
    description: 'Inventory totals, storage, file formats, upload and processing rates.',
    group: 'reports',
  },
  {
    label: 'Processing Reports',
    path: '/reports/processing',
    icon: BarChart3,
    description: 'Processed files, extracted records, duration and quality indicators.',
    group: 'reports',
  },
  {
    label: 'Graph Reports',
    path: '/reports/graph',
    icon: Network,
    description: 'Entity/relationship distributions, centrality, communities and temporal coverage.',
    group: 'reports',
  },
  {
    label: 'RL Reports',
    path: '/reports/rl',
    icon: BrainCircuit,
    description: 'Training runs, timesteps, mean reward, evaluation and action distribution.',
    group: 'reports',
  },
  {
    label: 'Export Center',
    path: '/reports/export',
    icon: Download,
    description: 'Download CSV, Excel XLSX, PDF and JSON reports with date filters.',
    group: 'reports',
    minRole: 'analyst',
  },
  // Administration
  {
    label: 'User Management',
    path: '/admin/users',
    icon: Users,
    description: 'Create users, assign roles and activate or deactivate accounts.',
    group: 'administration',
    minRole: 'admin',
  },
  {
    label: 'Roles & Permissions',
    path: '/admin/roles',
    icon: Shield,
    description: 'Inspect Admin, Analyst and Viewer permissions and security status.',
    group: 'administration',
  },
  {
    label: 'System Health',
    path: '/admin/health',
    icon: Activity,
    description: 'Live diagnostics for API, GCS, PostgreSQL, Graph, RL and extraction.',
    group: 'administration',
  },
  // Legacy redirects
  {
    label: 'Temporal Graph',
    path: '/temporal-graph',
    icon: Network,
    description: 'Legacy graph route.',
    hidden: true,
  },
  {
    label: 'Reinforcement Learning',
    path: '/reinforcement-learning',
    icon: BrainCircuit,
    description: 'Legacy RL route.',
    hidden: true,
  },
  {
    label: 'Reports',
    path: '/reports',
    icon: FileBarChart2,
    description: 'Reports entry route.',
    hidden: true,
  },
];

export const MAIN_NAV_ITEMS = NAV_ITEMS.filter((item) => !item.group && !item.hidden);
export const VISIBLE_NAV_ITEMS = NAV_ITEMS.filter((item) => !item.hidden);
export const DATA_MANAGEMENT_ITEMS = NAV_ITEMS.filter((item) => item.group === 'data-management');
export const GRAPH_INTELLIGENCE_ITEMS = NAV_ITEMS.filter((item) => item.group === 'graph-intelligence');
export const RL_ITEMS = NAV_ITEMS.filter((item) => item.group === 'reinforcement-learning');
export const REPORT_ITEMS = NAV_ITEMS.filter((item) => item.group === 'reports');
export const ADMIN_ITEMS = NAV_ITEMS.filter((item) => item.group === 'administration');

export const DATE_RANGES = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'qtd', label: 'Quarter to date' },
  { value: 'ytd', label: 'Year to date' },
  { value: 'all', label: 'All dates' },
];

export const COMPARISON_PERIODS = [
  { value: 'none', label: 'No comparison' },
  { value: 'previous', label: 'Previous period' },
  { value: 'last-year', label: 'Same period last year' },
];

export const GRANULARITIES = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];

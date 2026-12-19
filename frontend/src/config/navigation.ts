import {
  Activity,
  Boxes,
  BrainCircuit,
  FileBarChart2,
  FolderSearch,
  GitBranch,
  History,
  LayoutDashboard,
  Network,
  Sparkles,
  UploadCloud,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  description: string;
  /** Navigation group shown as a dropdown in the top bar / drawer section. */
  group?: 'data-management' | 'graph-intelligence';
  /** Legacy route kept working but no longer shown in navigation. */
  hidden?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  {
    label: 'Overview',
    path: '/',
    icon: LayoutDashboard,
    description: 'Unified workspace for your data intelligence metrics.',
  },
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
  },
  {
    label: 'Processing History',
    path: '/processing-history',
    icon: History,
    description: 'Review extraction results, processing metrics and retries.',
    group: 'data-management',
  },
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
  {
    label: 'RL Engine',
    path: '/rl-engine',
    icon: BrainCircuit,
    description: 'Training status, episode rewards, action distribution and model versions.',
    group: 'graph-intelligence',
  },
  {
    label: 'Recommendations',
    path: '/rl-recommendations',
    icon: Sparkles,
    description: 'Advisory graph exploration and processing priorities.',
    group: 'graph-intelligence',
  },
  {
    label: 'Analytics',
    path: '/analytics',
    icon: Activity,
    description: 'Explore analysed trends, quality metrics and distributions.',
  },
  {
    label: 'Temporal Graph',
    path: '/temporal-graph',
    icon: Network,
    description: 'Legacy graph module placeholder (superseded by Graph Intelligence).',
    hidden: true,
  },
  {
    label: 'Reinforcement Learning',
    path: '/reinforcement-learning',
    icon: BrainCircuit,
    description: 'Legacy RL placeholder (superseded by RL Engine).',
    hidden: true,
  },
  {
    label: 'Reports',
    path: '/reports',
    icon: FileBarChart2,
    description: 'Generate and export analytical reports.',
  },
];

export const MAIN_NAV_ITEMS = NAV_ITEMS.filter((item) => !item.group && !item.hidden);
export const VISIBLE_NAV_ITEMS = NAV_ITEMS.filter((item) => !item.hidden);
export const DATA_MANAGEMENT_ITEMS = NAV_ITEMS.filter((item) => item.group === 'data-management');
export const GRAPH_INTELLIGENCE_ITEMS = NAV_ITEMS.filter((item) => item.group === 'graph-intelligence');

export const DATE_RANGES = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'qtd', label: 'Quarter to date' },
  { value: 'ytd', label: 'Year to date' },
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

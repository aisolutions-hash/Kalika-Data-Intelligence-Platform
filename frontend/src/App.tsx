import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ShieldAlert } from 'lucide-react';
import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { TopNav } from '@/components/layout/TopNav';
import { Card } from '@/components/ui/Card';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { Skeleton } from '@/components/ui/Skeleton';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { GcsProvider } from '@/context/GcsContext';
import { GraphProvider } from '@/context/GraphContext';
import { RLProvider } from '@/context/RLContext';
import { LoginPage } from '@/pages/LoginPage';
import { Overview } from '@/pages/Overview';
import type { UserRole } from '@/types';

const DataExplorerPage = lazy(() => import('@/pages/DataExplorerPage').then((m) => ({ default: m.DataExplorerPage })));
const UploadManagerPage = lazy(() => import('@/pages/UploadManagerPage').then((m) => ({ default: m.UploadManagerPage })));
const ProcessingHistoryPage = lazy(() => import('@/pages/ProcessingHistoryPage').then((m) => ({ default: m.ProcessingHistoryPage })));
const TemporalGraphExplorerPage = lazy(() => import('@/pages/TemporalGraphExplorerPage').then((m) => ({ default: m.TemporalGraphExplorerPage })));
const EntityExplorerPage = lazy(() => import('@/pages/EntityExplorerPage').then((m) => ({ default: m.EntityExplorerPage })));
const RelationshipAnalyticsPage = lazy(() => import('@/pages/RelationshipAnalyticsPage').then((m) => ({ default: m.RelationshipAnalyticsPage })));
const RLEnginePage = lazy(() => import('@/pages/RLEnginePage').then((m) => ({ default: m.RLEnginePage })));
const RecommendationsPage = lazy(() => import('@/pages/RecommendationsPage').then((m) => ({ default: m.RecommendationsPage })));
const ExplainabilityPage = lazy(() => import('@/pages/ExplainabilityPage').then((m) => ({ default: m.ExplainabilityPage })));
const ReportViewPage = lazy(() => import('@/pages/ReportViewPage').then((m) => ({ default: m.ReportViewPage })));
const ExportCenterPage = lazy(() => import('@/pages/ExportCenterPage').then((m) => ({ default: m.ExportCenterPage })));
const UserManagementPage = lazy(() => import('@/pages/UserManagementPage').then((m) => ({ default: m.UserManagementPage })));
const RolesPermissionsPage = lazy(() => import('@/pages/RolesPermissionsPage').then((m) => ({ default: m.RolesPermissionsPage })));
const SystemHealthPage = lazy(() => import('@/pages/SystemHealthPage').then((m) => ({ default: m.SystemHealthPage })));

function PageFallback() {
  return (
    <Card>
      <Skeleton className="h-7 w-48" />
      <Skeleton className="mt-4 h-56 w-full" />
    </Card>
  );
}

function ProtectedRoute({ children, minRole }: { children: ReactNode; minRole?: UserRole }) {
  const { loading, authEnabled, authenticated, role, hasMinRole } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PageFallback />;
  }
  if (authEnabled && !authenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  if (minRole && !hasMinRole(minRole)) {
    return (
      <Card>
        <div className="flex items-start gap-3">
          <ShieldAlert size={18} className="mt-0.5 shrink-0 text-negative" />
          <div>
            <h2 className="text-sm font-semibold text-ink">Access restricted</h2>
            <p className="mt-1 text-xs text-ink-muted">
              This page requires <span className="font-semibold capitalize">{minRole}</span> permissions. Your current role is{' '}
              <span className="font-semibold capitalize">{role}</span>.
            </p>
          </div>
        </div>
      </Card>
    );
  }
  return <>{children}</>;
}

function routeEl(Page: ComponentType, minRole?: UserRole) {
  return (
    <ProtectedRoute minRole={minRole}>
      <ErrorBoundary>
        <Suspense fallback={<PageFallback />}>
          <Page />
        </Suspense>
      </ErrorBoundary>
    </ProtectedRoute>
  );
}

function AnimatedRoutes() {
  const location = useLocation();
  const reduced = useReducedMotion();

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={reduced ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
        transition={{ duration: reduced ? 0 : 0.25, ease: [0.22, 1, 0.36, 1] }}
      >
        <Routes location={location}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<ProtectedRoute><ErrorBoundary><Overview /></ErrorBoundary></ProtectedRoute>} />
          <Route path="/data-explorer" element={routeEl(DataExplorerPage)} />
          <Route path="/upload-manager" element={routeEl(UploadManagerPage, 'admin')} />
          <Route path="/processing-history" element={routeEl(ProcessingHistoryPage)} />
          <Route path="/temporal-graph-explorer" element={routeEl(TemporalGraphExplorerPage)} />
          <Route path="/entity-explorer" element={routeEl(EntityExplorerPage)} />
          <Route path="/relationship-analytics" element={routeEl(RelationshipAnalyticsPage)} />
          <Route path="/rl-engine" element={routeEl(RLEnginePage)} />
          <Route path="/rl-recommendations" element={routeEl(RecommendationsPage)} />
          <Route path="/xai" element={routeEl(ExplainabilityPage)} />
          <Route
            path="/reports/dashboard"
            element={
              <ProtectedRoute>
                <ErrorBoundary>
                  <Suspense fallback={<PageFallback />}>
                    <ReportViewPage category="dashboard" />
                  </Suspense>
                </ErrorBoundary>
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports/processing"
            element={
              <ProtectedRoute>
                <ErrorBoundary>
                  <Suspense fallback={<PageFallback />}>
                    <ReportViewPage category="processing" />
                  </Suspense>
                </ErrorBoundary>
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports/graph"
            element={
              <ProtectedRoute>
                <ErrorBoundary>
                  <Suspense fallback={<PageFallback />}>
                    <ReportViewPage category="graph" />
                  </Suspense>
                </ErrorBoundary>
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports/rl"
            element={
              <ProtectedRoute>
                <ErrorBoundary>
                  <Suspense fallback={<PageFallback />}>
                    <ReportViewPage category="rl" />
                  </Suspense>
                </ErrorBoundary>
              </ProtectedRoute>
            }
          />
          <Route path="/reports/export" element={routeEl(ExportCenterPage, 'analyst')} />
          <Route path="/admin/users" element={routeEl(UserManagementPage, 'admin')} />
          <Route path="/admin/roles" element={routeEl(RolesPermissionsPage)} />
          <Route path="/admin/health" element={routeEl(SystemHealthPage)} />
          {/* Legacy compatibility redirects */}
          <Route path="/reports" element={<Navigate to="/reports/dashboard" replace />} />
          <Route path="/temporal-graph" element={<Navigate to="/temporal-graph-explorer" replace />} />
          <Route path="/reinforcement-learning" element={<Navigate to="/rl-engine" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <GcsProvider>
        <GraphProvider>
          <RLProvider>
            <BrowserRouter>
              <div className="min-h-screen bg-canvas">
                <TopNav />
                <main className="mx-auto max-w-[1600px] px-4 pb-14 pt-7 sm:px-6 sm:pt-9 lg:px-10">
                  <AnimatedRoutes />
                </main>
              </div>
            </BrowserRouter>
          </RLProvider>
        </GraphProvider>
      </GcsProvider>
    </AuthProvider>
  );
}

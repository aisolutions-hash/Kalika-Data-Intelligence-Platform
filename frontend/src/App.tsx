import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { ComponentType } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { TopNav } from '@/components/layout/TopNav';
import { GcsProvider } from '@/context/GcsContext';
import { GraphProvider } from '@/context/GraphContext';
import { RLProvider } from '@/context/RLContext';
import { NAV_ITEMS } from '@/config/navigation';
import { EntityExplorerPage } from '@/pages/EntityExplorerPage';
import { RecommendationsPage } from '@/pages/RecommendationsPage';
import { RelationshipAnalyticsPage } from '@/pages/RelationshipAnalyticsPage';
import { RLEnginePage } from '@/pages/RLEnginePage';
import { TemporalGraphExplorerPage } from '@/pages/TemporalGraphExplorerPage';
import { DataExplorerPage } from '@/pages/DataExplorerPage';
import { ModulePage } from '@/pages/ModulePage';
import { Overview } from '@/pages/Overview';
import { ProcessingHistoryPage } from '@/pages/ProcessingHistoryPage';
import { UploadManagerPage } from '@/pages/UploadManagerPage';

const CUSTOM_PAGES: Record<string, ComponentType> = {
  '/data-explorer': DataExplorerPage,
  '/upload-manager': UploadManagerPage,
  '/processing-history': ProcessingHistoryPage,
  '/temporal-graph-explorer': TemporalGraphExplorerPage,
  '/entity-explorer': EntityExplorerPage,
  '/relationship-analytics': RelationshipAnalyticsPage,
  '/rl-engine': RLEnginePage,
  '/rl-recommendations': RecommendationsPage,
};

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
        transition={{ duration: reduced ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        <Routes location={location}>
          <Route path="/" element={<Overview />} />
          {NAV_ITEMS.filter((item) => item.path !== '/').map((item) => {
            const Page = CUSTOM_PAGES[item.path];
            return (
              <Route
                key={item.path}
                path={item.path}
                element={Page ? <Page /> : <ModulePage item={item} />}
              />
            );
          })}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  return (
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
  );
}

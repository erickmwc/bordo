import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, HashRouter, MemoryRouter, Navigate, Route, Routes } from 'react-router';
import { CrashScreen, ErrorBoundary } from './components/feedback/ErrorBoundary';
import { FeedbackHost } from './components/feedback/FeedbackHost';
import { ThemeProvider } from './components/theme/ThemeProvider';
import { ensureLocalDeviceAndProfile } from './db/database';
import { backfillDemoPlacePhotos } from './db/demo';
import { protectLocalData, purgeDeletedFiles } from './db/maintenance';
import { warmRecommendationsCache } from './features/discover/catalog';
import { TripsHomePage } from './features/trips/TripsHomePage';
import { syncEngine } from './sync/engine';

// Cada tela é um arquivo à parte: o app abre lendo só o necessário. O Service Worker guarda todas
// na primeira visita, então elas continuam abrindo sem internet.
const ItineraryPage = lazy(() =>
  import('./features/itinerary/ItineraryPage').then((m) => ({ default: m.ItineraryPage })),
);
const TodayPage = lazy(() =>
  import('./features/today/TodayPage').then((m) => ({ default: m.TodayPage })),
);
const OverviewPage = lazy(() =>
  import('./features/overview/OverviewPage').then((m) => ({ default: m.OverviewPage })),
);
const ReservationsPage = lazy(() =>
  import('./features/reservations/ReservationsPage').then((m) => ({
    default: m.ReservationsPage,
  })),
);
const DocumentsPage = lazy(() =>
  import('./features/documents/DocumentsPage').then((m) => ({ default: m.DocumentsPage })),
);
const ChecklistsPage = lazy(() =>
  import('./features/checklists/ChecklistsPage').then((m) => ({ default: m.ChecklistsPage })),
);
const OfflineMapsPage = lazy(() =>
  import('./features/offline-maps/OfflineMapsPage').then((m) => ({ default: m.OfflineMapsPage })),
);
const DiscoverPage = lazy(() =>
  import('./features/discover/DiscoverPage').then((m) => ({ default: m.DiscoverPage })),
);
const ExpensesPage = lazy(() =>
  import('./features/expenses/ExpensesPage').then((m) => ({ default: m.ExpensesPage })),
);
const SettingsPage = lazy(() =>
  import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const DesignSystemPage = lazy(() =>
  import('./features/design-system/DesignSystemPage').then((m) => ({
    default: m.DesignSystemPage,
  })),
);

function AppRouter({ children }: { children: ReactNode }) {
  const isStandalone =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { __BORDO_STANDALONE__?: boolean }).__BORDO_STANDALONE__ ||
        window.location.protocol === 'file:' ||
        window.location.protocol === 'about:' ||
        window.location.protocol === 'blob:' ||
        window.location.pathname.endsWith('.html'),
    );
  if (isStandalone) {
    return <MemoryRouter initialEntries={['/']}>{children}</MemoryRouter>;
  }
  if (import.meta.env.BASE_URL && import.meta.env.BASE_URL !== '/') {
    return <HashRouter>{children}</HashRouter>;
  }
  return <BrowserRouter>{children}</BrowserRouter>;
}

function LoadingScreen() {
  const { t } = useTranslation();
  return (
    <div className="flex h-screen items-center justify-center bg-paper text-ink">
      <div className="text-center space-y-2">
        <div className="mx-auto h-10 w-10 animate-pulse rounded-2xl bg-terracotta/25" />
        <p className="font-serif text-lg italic text-ink-muted">{t('app.opening')}</p>
      </div>
    </div>
  );
}

/** Tarefas de abertura que não podem impedir o caderno de abrir. */
async function runStartupTasks(texts: {
  notificationTitle: string;
  notificationMessage: string;
}): Promise<void> {
  const { gpsTracker } = await import('./features/capture/gpsTracker');
  const results = await Promise.allSettled([
    backfillDemoPlacePhotos(),
    purgeDeletedFiles(),
    protectLocalData(),
    warmRecommendationsCache(),
    gpsTracker.resume(texts),
  ]);
  for (const result of results) {
    if (result.status === 'rejected') console.warn('[bordo] tarefa de abertura', result.reason);
  }
}

export function App() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<'opening' | 'ready' | 'failed'>('opening');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await ensureLocalDeviceAndProfile();
        await syncEngine.start();
      } catch (err) {
        console.error('[bordo] não foi possível abrir o caderno', err);
        if (active) setStatus('failed');
        return;
      }
      if (!active) return;
      setStatus('ready');
      void runStartupTasks({
        notificationTitle: t('capture.nativeNotificationTitle'),
        notificationMessage: t('capture.nativeNotificationMessage'),
      });
    })();
    return () => {
      active = false;
    };
  }, [t]);

  if (status === 'failed') return <CrashScreen />;
  if (status === 'opening') return <LoadingScreen />;

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AppRouter>
          <Suspense fallback={<LoadingScreen />}>
            <Routes>
              <Route path="/" element={<TripsHomePage />} />
              <Route path="/trips/:tripId" element={<ItineraryPage />} />
              <Route path="/trips/:tripId/today" element={<TodayPage />} />
              <Route path="/trips/:tripId/overview" element={<OverviewPage />} />
              <Route path="/trips/:tripId/reservations" element={<ReservationsPage />} />
              <Route path="/trips/:tripId/documents" element={<DocumentsPage />} />
              <Route path="/trips/:tripId/checklists" element={<ChecklistsPage />} />
              <Route path="/trips/:tripId/offline-maps" element={<OfflineMapsPage />} />
              <Route path="/trips/:tripId/discover" element={<DiscoverPage />} />
              <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
              <Route path="/design" element={<DesignSystemPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
          <FeedbackHost />
        </AppRouter>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

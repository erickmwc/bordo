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
import { SealedTripGate } from './features/surprise/SealedTripGate';
import { refreshSurprise, watchVisibility } from './features/surprise/surpriseStore';
import { syncEngine } from './sync/engine';

// Cada tela é um arquivo à parte: o app abre lendo só o necessário e busca as demais em seguida.
const loadPage = {
  Itinerary: () => import('./features/itinerary/ItineraryPage'),
  Today: () => import('./features/today/TodayPage'),
  Overview: () => import('./features/overview/OverviewPage'),
  Reservations: () => import('./features/reservations/ReservationsPage'),
  Documents: () => import('./features/documents/DocumentsPage'),
  Checklists: () => import('./features/checklists/ChecklistsPage'),
  OfflineMaps: () => import('./features/offline-maps/OfflineMapsPage'),
  Discover: () => import('./features/discover/DiscoverPage'),
  Expenses: () => import('./features/expenses/ExpensesPage'),
  Book: () => import('./features/book/TripBookPage'),
  Surprise: () => import('./features/surprise/SurprisePage'),
  SurpriseInvite: () => import('./features/surprise/JoinPage'),
  Settings: () => import('./features/settings/SettingsPage'),
};

const ItineraryPage = lazy(() => loadPage.Itinerary().then((m) => ({ default: m.ItineraryPage })));
const TodayPage = lazy(() => loadPage.Today().then((m) => ({ default: m.TodayPage })));
const OverviewPage = lazy(() => loadPage.Overview().then((m) => ({ default: m.OverviewPage })));
const ReservationsPage = lazy(() => loadPage.Reservations().then((m) => ({ default: m.ReservationsPage })));
const DocumentsPage = lazy(() => loadPage.Documents().then((m) => ({ default: m.DocumentsPage })));
const ChecklistsPage = lazy(() => loadPage.Checklists().then((m) => ({ default: m.ChecklistsPage })));
const OfflineMapsPage = lazy(() => loadPage.OfflineMaps().then((m) => ({ default: m.OfflineMapsPage })));
const DiscoverPage = lazy(() => loadPage.Discover().then((m) => ({ default: m.DiscoverPage })));
const ExpensesPage = lazy(() => loadPage.Expenses().then((m) => ({ default: m.ExpensesPage })));
const TripBookPage = lazy(() => loadPage.Book().then((m) => ({ default: m.TripBookPage })));
const SurprisePage = lazy(() => loadPage.Surprise().then((m) => ({ default: m.SurprisePage })));
const JoinPage = lazy(() => loadPage.SurpriseInvite().then((m) => ({ default: m.JoinPage })));
const SettingsPage = lazy(() => loadPage.Settings().then((m) => ({ default: m.SettingsPage })));
const DesignSystemPage = lazy(() =>
  import('./features/design-system/DesignSystemPage').then((m) => ({
    default: m.DesignSystemPage,
  })),
);

/**
 * Deixa todas as telas na memória logo após abrir. O Service Worker também as guarda, mas na
 * primeira visita ele demora: sem isto, perder a internet nesse intervalo travaria a navegação.
 */
async function preloadPages(): Promise<void> {
  await Promise.all(Object.values(loadPage).map((load) => load()));
}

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
  const results = await Promise.allSettled([
    preloadPages(),
    backfillDemoPlacePhotos(),
    purgeDeletedFiles(),
    protectLocalData(),
    warmRecommendationsCache(),
    refreshSurprise(),
    import('./features/capture/gpsTracker').then((m) => m.gpsTracker.resume(texts)),
  ]);
  for (const result of results) {
    if (result.status === 'rejected') console.warn('[bordo] tarefa de abertura', result.reason);
  }
}

export function App() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<'opening' | 'ready' | 'failed'>('opening');

  useEffect(() => watchVisibility(), []);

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
              <Route element={<SealedTripGate />}>
                <Route path="/trips/:tripId" element={<ItineraryPage />} />
                <Route path="/trips/:tripId/today" element={<TodayPage />} />
                <Route path="/trips/:tripId/overview" element={<OverviewPage />} />
                <Route path="/trips/:tripId/reservations" element={<ReservationsPage />} />
                <Route path="/trips/:tripId/documents" element={<DocumentsPage />} />
                <Route path="/trips/:tripId/checklists" element={<ChecklistsPage />} />
                <Route path="/trips/:tripId/offline-maps" element={<OfflineMapsPage />} />
                <Route path="/trips/:tripId/discover" element={<DiscoverPage />} />
                <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
                <Route path="/trips/:tripId/book" element={<TripBookPage />} />
              </Route>
              <Route path="/surpresa/convite" element={<JoinPage />} />
              <Route path="/surpresa/:tab?" element={<SurprisePage />} />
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

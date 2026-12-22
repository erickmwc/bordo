import { useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, HashRouter, MemoryRouter, Navigate, Route, Routes } from 'react-router';
import { ThemeProvider } from './components/theme/ThemeProvider';
import { ensureLocalDeviceAndProfile } from './db/database';
import { backfillDemoPlacePhotos } from './db/demo';
import { ChecklistsPage } from './features/checklists/ChecklistsPage';
import { DesignSystemPage } from './features/design-system/DesignSystemPage';
import { DiscoverPage } from './features/discover/DiscoverPage';
import { warmRecommendationsCache } from './features/discover/catalog';
import { DocumentsPage } from './features/documents/DocumentsPage';
import { ExpensesPage } from './features/expenses/ExpensesPage';
import { ItineraryPage } from './features/itinerary/ItineraryPage';
import { OfflineMapsPage } from './features/offline-maps/OfflineMapsPage';
import { OverviewPage } from './features/overview/OverviewPage';
import { ReservationsPage } from './features/reservations/ReservationsPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { TodayPage } from './features/today/TodayPage';
import { TripsHomePage } from './features/trips/TripsHomePage';
import { syncEngine } from './sync/engine';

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

export function App() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      await ensureLocalDeviceAndProfile();
      await backfillDemoPlacePhotos();
      await syncEngine.start();
      void warmRecommendationsCache();
      if (active) setReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-paper text-ink">
        <div className="text-center space-y-2">
          <div className="mx-auto h-10 w-10 animate-pulse rounded-2xl bg-terracotta/25" />
          <p className="font-serif text-lg italic text-ink-muted">Abrindo o caderno…</p>
        </div>
      </div>
    );
  }

  return (
    <ThemeProvider>
      <AppRouter>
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
      </AppRouter>
    </ThemeProvider>
  );
}

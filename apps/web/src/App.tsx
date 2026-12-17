import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.js';
import { ThemeProvider } from './context/ThemeContext.js';
import { AppLayout } from './components/layout/AppLayout.js';
import { LoginPage } from './pages/LoginPage.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { OHTGridPage } from './pages/OHTGridPage.js';
const IpsPage = lazy(() => import('./features/ips/IpsPage.js'));

const IntakePage = lazy(() =>
  import('./features/intake/IntakePage.js').then((m) => ({ default: m.IntakePage }))
);
const WtpPage = lazy(() =>
  import('./features/wtp/WtpPage.js').then((module) => ({ default: module.WtpPage }))
);

const OHTDetailPage = lazy(() =>
  import('./pages/OHTDetailPage.js').then((m) => ({ default: m.OHTDetailPage }))
);
const TrendsPage = lazy(() =>
  import('./pages/TrendsPage.js').then((m) => ({ default: m.TrendsPage }))
);
const AlarmsPage = lazy(() =>
  import('./pages/AlarmsPage.js').then((m) => ({ default: m.AlarmsPage }))
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage.js').then((m) => ({ default: m.HistoryPage }))
);

const RouteLoadingFallback: React.FC<{ message?: string }> = ({
  message = 'Loading SCADA view...',
}) => (
  <div
    role="status"
    aria-live="polite"
    className="min-h-[50dvh] flex items-center justify-center p-6"
  >
    <div className="flex flex-col items-center gap-3">
      <div className="w-8 h-8 border-3 border-scada-primary/30 border-t-scada-primary rounded-full animate-spin" />
      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 font-mono">
        {message}
      </span>
    </div>
  </div>
);

// Route Guard checking server session authentication
const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen min-h-[100dvh] flex items-center justify-center bg-scada-canvas-light dark:bg-scada-canvas-dark"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-scada-primary/30 border-t-scada-primary rounded-full animate-spin" />
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 font-mono">
            Verifying SCADA Session...
          </span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Login Route */}
            <Route path="/login" element={<LoginPage />} />

            {/* Authenticated SCADA Routes */}
            <Route
              path="/"
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="intake" element={
                <Suspense fallback={<RouteLoadingFallback message="Loading intake process..." />}>
                  <IntakePage />
                </Suspense>
              } />
              <Route path="wtp" element={
                <Suspense fallback={<RouteLoadingFallback message="Loading water treatment plant..." />}>
                  <WtpPage />
                </Suspense>
              } />
              <Route path="ips" element={<Navigate to="/ips/IPS-01" replace />} />
              <Route path="ips/:station" element={
                <Suspense fallback={<RouteLoadingFallback message="Loading IPS..." />}>
                  <IpsPage />
                </Suspense>
              } />
              <Route path="oht" element={<OHTGridPage />} />
              <Route
                path="oht/:ohtId"
                element={
                  <Suspense fallback={<RouteLoadingFallback message="Loading OHT process..." />}>
                    <OHTDetailPage />
                  </Suspense>
                }
              />
              <Route
                path="trends"
                element={
                  <Suspense fallback={<RouteLoadingFallback message="Loading trends..." />}>
                    <TrendsPage />
                  </Suspense>
                }
              />
              <Route
                path="alarms"
                element={
                  <Suspense fallback={<RouteLoadingFallback message="Loading alarm console..." />}>
                    <AlarmsPage />
                  </Suspense>
                }
              />
              <Route
                path="history"
                element={
                  <Suspense fallback={<RouteLoadingFallback message="Loading historical records..." />}>
                    <HistoryPage />
                  </Suspense>
                }
              />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
};

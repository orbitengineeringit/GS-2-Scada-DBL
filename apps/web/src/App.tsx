import React, { useEffect } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.js';
import { ThemeProvider } from './context/ThemeContext.js';
import { LoginPage } from './pages/LoginPage.js';
import { ViewBoundary } from './components/layout/ViewBoundary.js';
import {
  AppLayout,
  DashboardPage,
  IntakePage,
  WtpPage,
  IpsPage,
  OHTGridPage,
  OHTDetailPage,
  AlarmsPage,
  HistoryPage,
  pageFor,
} from './lib/views.js';

// Route Guard checking server session authentication
const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();

  const { pathname } = useLocation();
  // Direct links should request the view and the authenticated layout in parallel.
  useEffect(() => {
    if (isAuthenticated) void pageFor(pathname)?.warm();
  }, [isAuthenticated, pathname]);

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
                  <ViewBoundary>
                    <AppLayout />
                  </ViewBoundary>
                </RequireAuth>
              }
            >
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="intake" element={<IntakePage />} />
              <Route path="wtp" element={<WtpPage />} />
              <Route
                path="ips"
                element={<Navigate to="/ips/IPS-01" replace />}
              />
              <Route path="ips/:station" element={<IpsPage />} />
              <Route path="oht" element={<OHTGridPage />} />
              <Route path="oht/:ohtId" element={<OHTDetailPage />} />
              <Route path="alarms" element={<AlarmsPage />} />
              <Route path="history" element={<HistoryPage />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
};

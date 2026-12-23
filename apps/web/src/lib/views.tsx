import { lazy, type ComponentType } from 'react';
import { prepareIntakeArt } from './intakeArt.js';

// Use the same import for navigation and speculative loads. A prepared page
// can render synchronously, without React.lazy flashing a loading indicator.
function view(importPage: () => Promise<{ default: ComponentType }>) {
  let pending: ReturnType<typeof importPage> | undefined;
  let ready: ComponentType | undefined;
  function load() {
    pending ??= importPage().then(
      (module) => {
        ready = module.default;
        return module;
      },
      (error) => {
        pending = undefined;
        throw error;
      },
    );
    return pending;
  }
  // Freeze the component type at first use. Swapping a mounted lazy layout
  // for its resolved component would remount it and reconnect the socket.
  let Component: ComponentType | undefined;
  function Page() {
    Component ??= ready ?? lazy(load);
    return <Component />;
  }
  // An interrupted hint must not produce an unhandled promise rejection.
  return Object.assign(Page, {
    warm: () =>
      load().then(
        () => true,
        () => false,
      ),
  });
}

export const AppLayout = view(() =>
  import('../components/layout/AppLayout.js').then((m) => ({
    default: m.AppLayout,
  })),
);
export const DashboardPage = view(() =>
  import('../pages/DashboardPage.js').then((m) => ({
    default: m.DashboardPage,
  })),
);
export const IntakePage = view(() =>
  import('../features/intake/IntakePage.js').then((m) => ({
    default: m.IntakePage,
  })),
);
export const WtpPage = view(() =>
  import('../features/wtp/WtpPage.js').then((m) => ({ default: m.WtpPage })),
);
export const IpsPage = view(() => import('../features/ips/IpsPage.js'));
export const OHTGridPage = view(() =>
  import('../pages/OHTGridPage.js').then((m) => ({ default: m.OHTGridPage })),
);
export const OHTDetailPage = view(() =>
  import('../pages/OHTDetailPage.js').then((m) => ({
    default: m.OHTDetailPage,
  })),
);
export const AlarmsPage = view(() =>
  import('../pages/AlarmsPage.js').then((m) => ({ default: m.AlarmsPage })),
);
export const HistoryPage = view(() =>
  import('../pages/HistoryPage.js').then((m) => ({ default: m.HistoryPage })),
);

export function pageFor(path: string) {
  const [, section, id] = path.split('/');
  switch (section) {
    case 'intake':
      return IntakePage;
    case 'wtp':
      return WtpPage;
    case 'ips':
      return IpsPage;
    case 'oht':
      return id ? OHTDetailPage : OHTGridPage;
    case 'history':
      return HistoryPage;
    case 'alarms':
      return AlarmsPage;
    case 'dashboard':
    case '':
      return DashboardPage;
  }
}

type Connection = { saveData?: boolean; effectiveType?: string };
export function canWarm(connection: Connection | undefined) {
  return (
    !connection?.saveData &&
    !['slow-2g', '2g'].includes(connection?.effectiveType ?? '')
  );
}

export function allowHints() {
  return (
    !document.hidden &&
    navigator.onLine !== false &&
    canWarm((navigator as Navigator & { connection?: Connection }).connection)
  );
}

export function canPrepareArt() {
  const connection = (navigator as Navigator & { connection?: Connection })
    .connection;
  return allowHints() && connection?.effectiveType === '4g';
}
export function preparingIntake() {
  return (
    canPrepareArt() &&
    ['/login', '/', '/dashboard', '/intake'].includes(location.pathname)
  );
}

// During sign-in fetch public UI code only. The auth guard still controls
// mounting, opening the WebSocket and all requests for station data.
export function prepareDashboard() {
  if (!allowHints()) return;
  void AppLayout.warm();
  void DashboardPage.warm();
  if (canPrepareArt() && location.pathname === '/login') {
    void IntakePage.warm().then((ok) => {
      if (ok) void prepareIntakeArt(preparingIntake);
    });
  }
}

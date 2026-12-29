import {
  LastIps,
  usePlantScope,
} from '../../features/process/usePlantScope.js';
import './mimicFit.css';
import React, { useEffect } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { useBrowserLayoutEffect } from './useMimicFit.js';
import { AppHeader } from './AppHeader.js';
import { AppFooter } from './AppFooter.js';
import { MobileNav } from './MobileNav.js';
import {
  AUTO_REFRESH_DEFER_MS,
  AUTO_REFRESH_INTERVAL_MS,
  RefreshNoticeToast,
  shouldDeferAutoRefresh,
} from './RefreshNoticeToast.js';
import { initLiveWebSocket } from '../../features/live/useLiveTelemetry.js';
import { fetchOhtMetadata } from '../../features/ohts/ohtMetadata.js';
import { ViewBoundary } from './ViewBoundary.js';
import { hintLink, warmPlants } from '../../lib/plantHints.js';
import { releaseIntakeHints } from '../../lib/intakeArt.js';

export const AppLayout: React.FC = () => {
  const location = useLocation();
  const { plant, station } = usePlantScope();
  const [lastStation, setLastStation] = React.useState(station);
  const [noticeVisible, setNoticeVisible] = React.useState(true);
  useEffect(() => {
    if (plant === '/ips') setLastStation(station);
  }, [plant, station]);
  const isIntake = /^\/intake\/?$/.test(location.pathname);
  const isWtp = /^\/wtp\/?$/.test(location.pathname);
  const isIps = location.pathname.startsWith('/ips/');
  const isOhtDetail =
    location.pathname.startsWith('/oht/') &&
    location.pathname.split('/').filter(Boolean).length >= 2;

  const isOhtGrid =
    location.pathname === '/oht' || location.pathname === '/oht/';

  // A long equipment list may leave the next plant's mimic above the viewport.
  // Keep the position for tabs, station changes within a page and browser Back.
  const navigation = useNavigationType();
  const section = isOhtDetail ? 'tank' : location.pathname.split('/')[1];
  useBrowserLayoutEffect(() => {
    if (section && section !== 'intake' && section !== 'dashboard')
      releaseIntakeHints();
  }, [section]);
  const previous = React.useRef(section);
  const scrolled = React.useRef(false);
  useEffect(() => {
    // Reading scrollY from a layout effect can force a just-mounted SVG layout.
    const update = () => {
      scrolled.current = window.scrollY > 0;
    };
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  useBrowserLayoutEffect(() => {
    if (
      previous.current !== section &&
      navigation === 'PUSH' &&
      !location.hash &&
      scrolled.current
    ) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    previous.current = section;
  }, [section, navigation, location.hash]);

  // Connect and manage WebSocket life-cycle + authoritative OHT metadata across application
  useBrowserLayoutEffect(() => {
    const disconnect = initLiveWebSocket({
      onResumeRefresh: () => {
        void fetchOhtMetadata();
      },
    });
    void fetchOhtMetadata();
    return () => {
      disconnect();
    };
  }, []);

  // Periodically refresh the authenticated app every 1 hour without interrupting input/dialogs
  useEffect(() => {
    let timerId: number | null = null;
    const schedule = (delayMs: number) => {
      timerId = window.setTimeout(() => {
        if (shouldDeferAutoRefresh()) {
          schedule(AUTO_REFRESH_DEFER_MS);
          return;
        }
        window.location.reload();
      }, delayMs);
    };
    schedule(AUTO_REFRESH_INTERVAL_MS);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, []);

  useEffect(warmPlants, []);

  return (
    <LastIps.Provider value={lastStation}>
      <div
        onPointerOver={hintLink}
        onPointerDownCapture={hintLink}
        onFocus={hintLink}
        className="min-h-screen min-h-[100dvh] flex flex-col bg-[#f0f4f9] dark:bg-slate-950 font-sans antialiased text-slate-800 dark:text-slate-100 pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:pb-0"
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-scada-primary focus:text-white focus:text-xs focus:font-bold focus:shadow-lg"
        >
          Skip to main content
        </a>
        <AppHeader />
        <main
          id="main-content"
          className={`flex-1 min-w-0 ${
            isIps
              ? 'w-full max-w-[1920px] mx-auto'
              : isWtp
                ? 'w-full px-1 sm:px-2 pt-1 pb-3 mx-auto'
                : isIntake
                  ? 'w-full max-w-[1920px] px-2 sm:px-3 lg:px-4 pt-3 pb-4 mx-auto'
                  : isOhtGrid
                    ? 'w-full max-w-[1440px] px-3 sm:px-6 py-4 mx-auto'
                    : isOhtDetail
                      ? 'w-full max-w-[1440px] px-3 sm:px-5 pt-3 pb-6 mx-auto'
                      : 'w-full max-w-[1400px] px-3 sm:px-4 lg:px-6 pt-3 pb-6 mx-auto'
          }`}
        >
          <ViewBoundary>
            <Outlet />
          </ViewBoundary>
        </main>
        {!isOhtDetail && !isOhtGrid && !isIntake && !isWtp && !isIps && (
          <AppFooter />
        )}
        <MobileNav />
        <RefreshNoticeToast
          visible={noticeVisible}
          onDismiss={() => setNoticeVisible(false)}
        />
      </div>
    </LastIps.Provider>
  );
};

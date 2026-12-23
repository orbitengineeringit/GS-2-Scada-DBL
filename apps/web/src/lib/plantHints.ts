import { OHT_IDS } from '@dbl-scada/contracts';
import {
  allowHints,
  canPrepareArt,
  preparingIntake,
  IntakePage,
  IpsPage,
  OHTDetailPage,
  OHTGridPage,
  pageFor,
  WtpPage,
} from './views.js';
import { prepareIntakeArt } from './intakeArt.js';
import { isFlowMeterSupported } from '../features/ohts/ohtMetadata.js';
import tankFlow from '../assets/tank-flow.webp';
import tankNoFlow from '../assets/tank-no-flow.webp';
import tankPhoto from '../assets/tank-gallery.webp';

// Only public artwork. The browser manages decoded images and expiration.
const hinted = new Set<string>();
function hintImage(url: string) {
  if (hinted.has(url)) return;
  hinted.add(url);
  const image = new Image();
  image.fetchPriority = 'low';
  image.onerror = () => hinted.delete(url);
  image.src = url;
}

// A single reusable light-mode background covers the default tank group.
// Reuse the artwork for all tanks with the same instrument configuration.
export function hintTankFromGrid(id: string) {
  if (!canPrepareArt() || document.documentElement.classList.contains('dark'))
    return;
  hintImage(isFlowMeterSupported(id) ? tankFlow : tankNoFlow);
  hintImage('/assets/mimic_tank_ladder_fg.png?v=20261204');
}

export function hintLink(event: { target: EventTarget }) {
  const link =
    event.target instanceof Element && event.target.closest('a[href]');
  if (
    !(link instanceof HTMLAnchorElement) ||
    link.origin !== location.origin ||
    !allowHints()
  )
    return;
  const page = pageFor(link.pathname);
  if (!page) return;
  void page.warm();
  if (link.pathname === location.pathname) return;
  if (page === IntakePage) {
    const interested = () =>
      allowHints() &&
      (location.pathname === '/intake' || link.matches(':hover, :focus'));
    void prepareIntakeArt(interested);
  }
  if (page === OHTGridPage) {
    hintImage(tankPhoto);
    hintTankFromGrid(OHT_IDS[0]);
  }
  if (
    page === OHTDetailPage &&
    !document.documentElement.classList.contains('dark')
  ) {
    hintImage(
      isFlowMeterSupported(link.pathname.split('/')[2]) ? tankFlow : tankNoFlow,
    );
  }
}

// Prepare one view at a time while signed in. No mounted hidden mimics, extra
// live subscriptions or background requests for reports and historical data.
export function warmPlants() {
  const queue = [IntakePage, WtpPage, IpsPage, OHTGridPage, OHTDetailPage];
  let stopped = false;
  let timer: number | undefined;
  let idle: number | undefined;
  function schedule(timeout = 1600) {
    if (stopped || !allowHints()) return;
    if (window.requestIdleCallback) {
      idle = window.requestIdleCallback(next, { timeout });
    } else {
      timer = window.setTimeout(next, 100);
    }
  }
  function next() {
    if (stopped || !allowHints()) return;
    const page = queue.shift();
    if (page) {
      void page.warm().then(async (ok) => {
        if (ok && page === IntakePage && preparingIntake()) {
          const active = () => !stopped && preparingIntake();
          // Reuse the same WTP import as the queue while the rest of the
          // large Intake images finish. Don't race the first Intake texture.
          await prepareIntakeArt(active, () => void WtpPage.warm());
          // Loading the main surfaces already yielded to the network. Another idle
          // wait can starve the WTP import while Intake animates continuously.
          if (active()) return next();
        }
        if (!ok || stopped || !allowHints()) return;
        // Avoid another long idle wait between the smaller modules while
        // a busy mimic is animating. The current plant still has priority.
        if (
          page === OHTGridPage &&
          canPrepareArt() &&
          !location.pathname.startsWith('/oht')
        )
          hintImage(tankPhoto);
        // Start the shared light artwork once the list code is ready.
        // The detail module doesn't need to block the image request.
        if (
          page === OHTGridPage &&
          /^\/(wtp|ips|oht)(\/|$)/.test(location.pathname) &&
          !location.pathname.startsWith('/oht/')
        )
          hintTankFromGrid(OHT_IDS[0]);
        if (queue.length) schedule(page === IntakePage ? 1600 : 120);
      });
    }
  }
  schedule();
  return () => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
  };
}

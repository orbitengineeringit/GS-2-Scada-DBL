import { liveTelemetryStore } from './liveStore.js';
import { wsManager } from '../live/wsServer.js';

class FreshnessWatchdog {
  private timer: NodeJS.Timeout | null = null;

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick();
    }, 1000);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private tick(): void {
    const changes = liveTelemetryStore.evaluateFreshness();
    if (changes.length > 0) {
      const summary = liveTelemetryStore.getFleetSummary();
      for (const change of changes) {
        wsManager.broadcastDelta(change.state, summary);
      }
    }
  }
}

export const freshnessWatchdog = new FreshnessWatchdog();

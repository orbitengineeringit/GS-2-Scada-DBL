import { lazy, Suspense, useRef, type ReactNode } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { IntakeSignal } from '@dbl-scada/contracts';
import type { ProcessSource } from './ProcessRecords.js';

// The cache belongs to one mounted station. Allocate it when its first
// historical panel opens and retain it while switching back to the mimic.
export function useRecordCache() {
  return useRef<QueryClient | null>(null);
}

// Fetch the provider and the requested panel together, with no extra round trip.
const ProcessReport = lazy(() =>
  Promise.all([import('./ProcessReport.js'), import('./RecordClient.js')]).then(
    ([m, client]) => ({ default: client.withRecordClient(m.ProcessReport) }),
  ),
) as import('./RecordClient.js').RecordPanel;
const ProcessAlarms = lazy(() =>
  Promise.all([
    import('./ProcessRecords.js'),
    import('./RecordClient.js'),
  ]).then(([m, client]) => ({
    default: client.withRecordClient(m.ProcessAlarms),
  })),
) as import('./RecordClient.js').RecordPanel;

// The live mimic and station picker need neither the report editor nor alarm tables.
// Keep the tabs usable even while a first visit downloads one of those panels.
export function RecordTab({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-4">
          Loading records…
        </p>
      }
    >
      {children}
    </Suspense>
  );
}

export function ProcessRecords<Id extends string>({
  panel,
  source,
  state,
  cache,
}: {
  panel: 'history' | 'alarms';
  source: ProcessSource<Id>;
  state: { signals: Record<Id, IntakeSignal>; isDemo: boolean } | null;
  cache: ReturnType<typeof useRecordCache>;
}) {
  const Panel = panel === 'history' ? ProcessReport : ProcessAlarms;
  return (
    <RecordTab>
      <Panel key={source.api} source={source} state={state} cache={cache} />
    </RecordTab>
  );
}

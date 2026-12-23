import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MutableRefObject } from 'react';
import type { ProcessReport } from './ProcessReport.js';

type Props<Id extends string> = Parameters<typeof ProcessReport<Id>>[0] & {
  cache: MutableRefObject<QueryClient | null>;
};

export function withRecordClient(Panel: typeof ProcessReport) {
  return function RecordPanel<Id extends string>({
    cache,
    source,
    state,
  }: Props<Id>) {
    cache.current ??= new QueryClient();
    return (
      <QueryClientProvider client={cache.current}>
        <Panel source={source} state={state} />
      </QueryClientProvider>
    );
  };
}

export type RecordPanel = ReturnType<typeof withRecordClient>;

import { z } from 'zod';
import {
  requireAuthenticatedSession,
  requireRoles,
  getSessionFingerprint,
} from '../auth/session.js';
import { verifyCsrfToken } from '../auth/csrf.js';
import { processWorkbook } from '../exports/processWorkbook.js';
import { sanitizeCsvCell } from '../exports/exportWorker.js';
import {
  formatProcessDisplayValue,
  formatProcessSignalLabel,
  processSignalUnit,
  ipsStationSignals,
} from '@dbl-scada/contracts';
import type { FastifyPluginAsync } from 'fastify';
import { Readable } from 'node:stream';
import {
  intakeHistory,
  wtpHistory,
  wtpQuerySchema,
  ipsHistory,
  ipsQuerySchema,
  intakeQuerySchema,
  resolveIntakeBounds,
} from '../history/intakeHistory.js';
import { intakeStore } from '../telemetry/intakeStore.js';

import { wtpStore } from '../telemetry/wtpStore.js';

import { ipsStations } from '../telemetry/ipsStore.js';

const MAX_CONCURRENT_PROCESS_EXPORTS = 2;
let activeProcessExports = 0;

export function processRoutes(
  process: 'wtp' | 'intake' | keyof typeof ipsStations,
): FastifyPluginAsync {
  const history =
    process === 'wtp'
      ? wtpHistory
      : process === 'intake'
        ? intakeHistory
        : ipsHistory[process];
  const schema =
    process === 'wtp'
      ? wtpQuerySchema
      : process === 'intake'
        ? intakeQuerySchema
        : ipsQuerySchema;
  const store =
    process === 'wtp'
      ? wtpStore
      : process === 'intake'
        ? intakeStore
        : ipsStations[process].store;
  return async (server) => {
    const allowed =
      process === 'intake' || process === 'wtp'
        ? null
        : new Set<string>(ipsStationSignals(process));
    const mapped = () =>
      Object.keys(store.mapping).filter(
        (id) => id.endsWith('_trip') && (!allowed || allowed.has(id)),
      );
    const scope = z
      .object({
        state: z
          .enum(['ACTIVE', 'ACK', 'UNACK', 'CLEARED', 'ALL'])
          .default('ALL'),
        signals: z
          .string()
          .max(5000)
          .transform((s) => s.split(','))
          .pipe(z.array(z.string().min(1).max(96)).min(1).max(128))
          .optional(),
      })
      .strict();
    server.get('/alarm-events', async (request, reply) => {
      const query = scope.safeParse(request.query);
      if (!query.success)
        return reply.code(400).send({ message: 'Invalid equipment filter' });
      const ids = mapped();
      const selected = query.data.signals ?? ids;
      if (selected.some((id) => !ids.includes(id)))
        return reply.code(400).send({ message: 'Equipment unavailable' });
      try {
        await history.drain();
        return await history.trips.read(
          selected,
          store.state.isDemo,
          query.data.state,
        );
      } catch {
        return reply
          .code(503)
          .send({ message: 'Trip event history unavailable' });
      }
    });
    server.post('/alarm-events/ack', async (request, reply) => {
      const session = requireAuthenticatedSession(request, reply);
      if (!session || !requireRoles(session, reply, ['operator', 'admin']))
        return;
      await verifyCsrfToken(request, reply);
      if (reply.sent) return;
      const body = z
        .object({
          ids: z.array(z.string().uuid()).min(1).max(200),
          note: z.string().max(500).optional(),
        })
        .strict()
        .safeParse(request.body);
      if (!body.success)
        return reply.code(400).send({ message: 'Invalid acknowledgement' });
      try {
        const ok = await history.trips.acknowledge(
          [...new Set(body.data.ids)],
          mapped(),
          store.state.isDemo,
          {
            actor: session.username,
            fingerprint: getSessionFingerprint(session.sessionId),
            note: body.data.note ?? '',
          },
        );
        if (!ok)
          return reply
            .code(404)
            .send({ message: 'Event unavailable for this plant' });
        return { success: true };
      } catch {
        return reply
          .code(503)
          .send({ message: 'Unable to record acknowledgement' });
      }
    });
    for (const kind of [
      'history',
      'alarms',
      'export',
      'alarms/export',
    ] as const) {
      server.get('/' + kind, async (request, reply) => {
        const parsed = schema.safeParse(request.query);
        if (!parsed.success)
          return reply
            .code(400)
            .send({ message: 'Invalid ' + process + ' query' });
        let query;
        try {
          query = resolveIntakeBounds(parsed.data);
        } catch {
          return reply
            .code(400)
            .send({
              message: 'Use daily resolution above 31 days (maximum 3660 days)',
            });
        }
        const tripHistory = kind.startsWith('alarms');
        const exporting = kind.endsWith('export');
        const signals: readonly string[] | null =
          process === 'wtp' || process === 'intake'
            ? null
            : ipsStationSignals(process);
        if (
          (query.signals &&
            (query.signal ||
              (tripHistory &&
                query.signals.some((id) => !id.endsWith('_trip'))) ||
              query.signals.some((id) => signals && !signals.includes(id)))) ||
          (query.signal &&
            ((signals && !signals.includes(query.signal)) ||
              (tripHistory && !query.signal.endsWith('_trip'))))
        )
          return reply
            .code(400)
            .send({ message: 'Signal unavailable for this view' });
        const demo = store.state.isDemo;
        try {
          const configured = Object.keys(store.mapping).some(
            (id) =>
              id.endsWith('_trip') &&
              (!query.signal || query.signal === id) &&
              (!query.signals || query.signals.some((s) => s === id)),
          );
          if (tripHistory && !configured && exporting)
            return reply
              .code(409)
              .send({ message: 'Trip feedback unavailable' });
          if (tripHistory && !configured)
            return {
              isDemo: demo,
              configured: false,
              records: [],
              nextCursor: null,
            };
          const filter = {
            ...query,
            summary: exporting ? undefined : query.summary,
            limit: exporting ? 500 : query.limit,
            cursor: exporting ? undefined : query.cursor,
          };
          if (!exporting) {
            const first = await history.read(filter, demo, tripHistory);
            return tripHistory ? { ...first, configured } : first;
          }
          if (activeProcessExports >= MAX_CONCURRENT_PROCESS_EXPORTS) {
            return reply.code(429).send({
              code: 'EXPORT_BUSY',
              message:
                'Too many concurrent process exports in progress; please retry shortly.',
            });
          }
          activeProcessExports++;
          let released = false;
          const releaseExportSlot = () => {
            if (!released) {
              released = true;
              activeProcessExports = Math.max(0, activeProcessExports - 1);
            }
          };
          const rows = history.exportRows(filter, demo, tripHistory);
          try {
            // Fetch before sending headers so storage errors remain HTTP errors.
            const first = await rows.next();
            async function* records() {
              try {
                if (!first.done) yield first.value;
                for await (const row of rows) {
                  if (request.raw.socket.destroyed) break;
                  yield row;
                }
              } finally {
                try {
                  await rows.return(undefined);
                } finally {
                  releaseExportSlot();
                }
              }
            }
            reply.raw.once('close', () => {
              void rows
                .return(undefined)
                .catch(() => {})
                .finally(releaseExportSlot);
            });
            const xlsx = query.format === 'xlsx';
            const filename =
              process +
              (demo ? '-demo' : '') +
              (tripHistory ? '-trips' : '-history');
            if (xlsx) {
              reply.header(
                'Content-Disposition',
                'attachment; filename="' + filename + '.xlsx"',
              );
              const workbookStream = processWorkbook(records(), {
                plant: process.toUpperCase(),
                source: demo ? 'DEMO / SIMULATION' : 'RTU',
                from: filter.from,
                to: filter.to,
                hours:
                  (filter.timeOfDayStart ?? '00:00') +
                  ' – ' +
                  (filter.timeOfDayEnd ?? '23:59'),
                resolution: filter.resolution,
                signals: filter.signal
                  ? formatProcessSignalLabel(process, filter.signal)
                  : filter.signals
                    ? filter.signals
                        .map((s) => formatProcessSignalLabel(process, s))
                        .join(', ')
                    : 'All',
              });
              workbookStream.once('close', releaseExportSlot);
              workbookStream.once('error', releaseExportSlot);
              return reply
                .type(
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                )
                .send(workbookStream);
            }
            async function* csv() {
              yield 'Sample/bucket UTC,Signal,Value,Resolution,Source,Plant,Unit,Sample/bucket IST\r\n';
              for await (const row of records()) {
                const csvValue =
                  typeof row.value === 'boolean' ||
                  row.value === 'ON' ||
                  row.value === 'OFF'
                    ? formatProcessDisplayValue(row.value, '', row.signal)
                    : typeof row.value === 'number' && Number.isFinite(row.value)
                      ? row.value
                      : '';
                yield [
                  sanitizeCsvCell(row.sampledAt),
                  sanitizeCsvCell(formatProcessSignalLabel(process, row.signal)),
                  sanitizeCsvCell(csvValue),
                  sanitizeCsvCell(filter.resolution),
                  demo ? 'DEMO' : 'RTU',
                  sanitizeCsvCell(process.toUpperCase()),
                  sanitizeCsvCell(processSignalUnit(row.signal)),
                  new Date(Date.parse(row.sampledAt) + 19800000)
                    .toISOString()
                    .slice(0, -1),
                ].join(',') + '\r\n';
              }
            }
            reply.header(
              'Content-Disposition',
              'attachment; filename="' +
                process +
                (tripHistory ? '-trips' : '-history') +
                '.csv"',
            );
            const csvStream = Readable.from(csv());
            csvStream.once('close', releaseExportSlot);
            csvStream.once('error', releaseExportSlot);
            return reply
              .type('text/csv; charset=utf-8')
              .send(csvStream);
          } catch (err) {
            await rows.return(undefined).catch(() => {});
            releaseExportSlot();
            throw err;
          }
        } catch {
          return reply.code(503).send({
            code: process.toUpperCase() + '_HISTORY_UNAVAILABLE',
            message: process + ' observation storage unavailable',
          });
        }
      });
    }
  };
}
export const intakeRoutes = processRoutes('intake');
export const wtpRoutes = processRoutes('wtp');

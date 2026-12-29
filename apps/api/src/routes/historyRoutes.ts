import { FastifyPluginAsync } from 'fastify';
import { HistoryQuerySchema } from '@dbl-scada/contracts';
import { historyService } from '../history/historyService.js';
import { requireAuthenticatedSession } from '../auth/session.js';

function parseOhtIdsParam(rawOhtIds: unknown): string[] | undefined | null {
  if (rawOhtIds === undefined) return undefined;
  if (typeof rawOhtIds === 'string') {
    if (rawOhtIds.trim().length === 0) return undefined;
    return rawOhtIds.split(',').map((s) => s.trim());
  }
  if (Array.isArray(rawOhtIds) && rawOhtIds.every((item) => typeof item === 'string')) {
    return rawOhtIds.map((s) => s.trim());
  }
  return null;
}

export const historyRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    const rawQuery =
      request.query && typeof request.query === 'object'
        ? (request.query as Record<string, unknown>)
        : {};

    const ohtIds = parseOhtIdsParam(rawQuery.ohtIds);
    if (ohtIds === null) {
      return reply.status(400).send({
        code: 'INVALID_HISTORY_QUERY',
        message: 'Invalid ohtIds query parameter',
      });
    }

    const parseResult = HistoryQuerySchema.safeParse({
      ...rawQuery,
      ohtIds,
    });

    if (!parseResult.success) {
      return reply.status(400).send({
        code: 'INVALID_HISTORY_QUERY',
        message: 'Invalid history query parameters',
        details: parseResult.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const { preset, from, to } = parseResult.data;
    const MAX_RANGE_MS = (parseResult.data.resolution === '1d' ? 3660 : 366) * 24 * 60 * 60 * 1000;
    if (preset === 'custom') {
      const fromMs = from ? Date.parse(from) : Number.NaN;
      const toMs = to ? Date.parse(to) : Number.NaN;
      if (Number.isNaN(fromMs) || Number.isNaN(toMs) || fromMs > toMs) {
        return reply.status(400).send({
          code: 'INVALID_HISTORY_QUERY',
          message: 'Custom history query requires valid from and to timestamps with from <= to',
        });
      }
      if (toMs - fromMs > MAX_RANGE_MS) {
        return reply.status(400).send({
          code: 'INVALID_HISTORY_QUERY',
          message: 'Use daily resolution above 366 days (maximum 3660 days)',
        });
      }
    } else if (
      (from && Number.isNaN(Date.parse(from))) ||
      (to && Number.isNaN(Date.parse(to)))
    ) {
      return reply.status(400).send({
        code: 'INVALID_HISTORY_QUERY',
        message: 'Invalid timestamp bounds in history query',
      });
    }

    const history = await historyService.getHistory(parseResult.data);
    reply.header('Cache-Control', 'no-store');
    return reply.send(history);
  });
};

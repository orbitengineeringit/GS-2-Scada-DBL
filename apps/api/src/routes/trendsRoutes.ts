import { FastifyPluginAsync } from 'fastify';
import { TrendsQuerySchema } from '@dbl-scada/contracts';
import { historyService } from '../history/historyService.js';
import { requireAuthenticatedSession } from '../auth/session.js';

function parseOhtIdsParam(rawOhtIds: unknown): string[] | null {
  if (typeof rawOhtIds === 'string') {
    if (rawOhtIds.trim().length === 0) return [];
    return rawOhtIds.split(',').map((s) => s.trim());
  }
  if (Array.isArray(rawOhtIds) && rawOhtIds.every((item) => typeof item === 'string')) {
    return rawOhtIds.map((s) => s.trim());
  }
  if (rawOhtIds === undefined) {
    return [];
  }
  return null;
}

export const trendsRoutes: FastifyPluginAsync = async (fastify) => {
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
        code: 'INVALID_TRENDS_QUERY',
        message: 'Invalid ohtIds query parameter',
      });
    }

    const defaultResolution =
      rawQuery.resolution === undefined && rawQuery.range === '7d' && ohtIds.length > 4
        ? '15m'
        : rawQuery.resolution;

    const parseResult = TrendsQuerySchema.safeParse({
      ...rawQuery,
      ohtIds,
      ...(defaultResolution !== undefined ? { resolution: defaultResolution } : {}),
    });

    if (!parseResult.success) {
      return reply.status(400).send({
        code: 'INVALID_TRENDS_QUERY',
        message: 'Invalid trends query parameters',
        details: parseResult.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const { range, from, to } = parseResult.data;
    const MAX_RANGE_MS = 366 * 24 * 60 * 60 * 1000;
    if (range === 'custom') {
      const fromMs = from ? Date.parse(from) : Number.NaN;
      const toMs = to ? Date.parse(to) : Number.NaN;
      if (Number.isNaN(fromMs) || Number.isNaN(toMs) || fromMs > toMs) {
        return reply.status(400).send({
          code: 'INVALID_TRENDS_QUERY',
          message: 'Custom trends query requires valid from and to timestamps with from <= to',
        });
      }
      if (toMs - fromMs > MAX_RANGE_MS) {
        return reply.status(400).send({
          code: 'INVALID_TRENDS_QUERY',
          message: 'Requested trends range exceeds maximum allowed 366-day window',
        });
      }
    } else if (
      (from && Number.isNaN(Date.parse(from))) ||
      (to && Number.isNaN(Date.parse(to)))
    ) {
      return reply.status(400).send({
        code: 'INVALID_TRENDS_QUERY',
        message: 'Invalid timestamp bounds in trends query',
      });
    }

    const trends = await historyService.getTrends(parseResult.data);
    return reply.send(trends);
  });
};

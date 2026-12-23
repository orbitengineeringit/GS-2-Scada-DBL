import { z } from 'zod';
import { HistoryQueryFields, matchesHistoryCursor } from './history.js';

export const ExportFormatSchema = z.enum(['xlsx', 'csv']);
export type ExportFormat = z.infer<typeof ExportFormatSchema>;

export const ExportJobStatusSchema = z.enum([
  'QUEUED',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
]);
export type ExportJobStatus = z.infer<typeof ExportJobStatusSchema>;

export const ExportHistoryQuerySchema = HistoryQueryFields.extend({
  limit: z.coerce.number().int().min(1).max(10000).optional(),
}).refine(matchesHistoryCursor, {
  message: 'Invalid pagination cursor for this order',
  path: ['cursor'],
});
export type ExportHistoryQuery = z.infer<typeof ExportHistoryQuerySchema>;

export const CreateExportRequestSchema = z.object({
  format: ExportFormatSchema.default('xlsx'),
  query: ExportHistoryQuerySchema,
});
export type CreateExportRequest = z.infer<typeof CreateExportRequestSchema>;

export const ExportJobSchema = z.object({
  id: z.string(),
  ownerUsername: z.string().max(128).optional(),
  status: ExportJobStatusSchema,
  format: ExportFormatSchema,
  filename: z.string().min(1).max(255),
  totalRows: z.number().int().nonnegative().nullable(),
  processedRows: z.number().int().nonnegative().default(0),
  progressPercent: z.number().min(0).max(100).default(0),
  downloadUrl: z.string().nullable(),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  errorMessage: z.string().nullable(),
});
export type ExportJob = z.infer<typeof ExportJobSchema>;

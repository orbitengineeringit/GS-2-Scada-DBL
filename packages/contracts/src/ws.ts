import { z } from 'zod';
import { OhtIdSchema, type OhtId } from './oht.js';
import {
  OhtLiveStateSchema,
  FleetSummarySchema,
  type OhtLiveState,
  type FleetSummary,
} from './telemetry.js';
import { AlarmEventSchema, type AlarmEvent } from './alarms.js';

export const WsClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('auth'),
    token: z.string().max(512).optional(),
  }),
  z.object({
    type: z.literal('ping'),
    clientTime: z.string().max(64),
  }),
  z.object({
    type: z.literal('subscribe'),
    ohtId: OhtIdSchema.optional(), // subscribe to specific tank or all
  }),
]);
export type WsClientMessage = z.infer<typeof WsClientMessageSchema>;

export const WsSnapshotMessageSchema = z.object({
  type: z.literal('snapshot'),
  schemaVersion: z.number().int().min(1).max(10).default(1),
  serverSentAt: z.string().max(64),
  ohts: z.record(OhtIdSchema, OhtLiveStateSchema),
  summary: FleetSummarySchema,
  brokerConnected: z.boolean(),
  storageHealthy: z.boolean(),
});
export type WsSnapshotMessage = z.infer<typeof WsSnapshotMessageSchema>;

export const WsDeltaMessageSchema = z.object({
  type: z.literal('telemetry.delta'),
  schemaVersion: z.number().int().min(1).max(10).default(1),
  serverSentAt: z.string().max(64),
  ohtId: OhtIdSchema,
  delta: OhtLiveStateSchema,
  summary: FleetSummarySchema,
});
export type WsDeltaMessage = z.infer<typeof WsDeltaMessageSchema>;

export const WsAlarmMessageSchema = z.object({
  type: z.literal('alarm.event'),
  schemaVersion: z.number().int().min(1).max(10).default(1),
  serverSentAt: z.string().max(64),
  event: AlarmEventSchema,
});
export type WsAlarmMessage = z.infer<typeof WsAlarmMessageSchema>;

export const WsHeartbeatMessageSchema = z.object({
  type: z.literal('heartbeat'),
  serverSentAt: z.string().max(64),
  brokerConnected: z.boolean(),
  storageHealthy: z.boolean(),
  uptimeSeconds: z.number().finite().nonnegative(),
});
export type WsHeartbeatMessage = z.infer<typeof WsHeartbeatMessageSchema>;

export const WsStatusMessageSchema = z.object({
  type: z.literal('connection.status'),
  serverSentAt: z.string().max(64),
  brokerConnected: z.boolean(),
  storageHealthy: z.boolean(),
  message: z.string().max(256).optional(),
});
export type WsStatusMessage = z.infer<typeof WsStatusMessageSchema>;

export const WsServerMessageSchema = z.discriminatedUnion('type', [
  WsSnapshotMessageSchema,
  WsDeltaMessageSchema,
  WsAlarmMessageSchema,
  WsHeartbeatMessageSchema,
  WsStatusMessageSchema,
]);
export type WsServerMessage = z.infer<typeof WsServerMessageSchema>;

import {
  INTAKE_SIGNAL_IDS,
  IntakeHistoryResponseSchema,
  type IntakeLiveState,
  type IntakeSignalId,
} from '@dbl-scada/contracts';
import type { ProcessSource } from '../process/ProcessRecords.js';
import { ProcessRecords, type useRecordCache } from '../process/RecordTabs.js';
import { signalLabel, signalUnit } from './readings.js';

export const intakeSource: ProcessSource<IntakeSignalId> = {
  name: 'Intake',
  api: 'intake',
  signals: INTAKE_SIGNAL_IDS,
  label: signalLabel,
  unit: signalUnit,
  group: (id) => {
    if (id.startsWith('incom1_')) return 'Incomer 1';
    if (id.startsWith('incom2_')) return 'Incomer 2';
    const pumpElec = /^pump([1-4])_/.exec(id);
    if (pumpElec) return 'Pump 0' + pumpElec[1];
    const pump = /^pt?(\d{2})_/.exec(id);
    return pump ? 'Pump ' + pump[1] : 'Inlet & header';
  },
  parse: (data) => IntakeHistoryResponseSchema.parse(data),
};

export function IntakeRecords(props: {
  cache: ReturnType<typeof useRecordCache>;
  panel: 'history' | 'alarms';
  state: IntakeLiveState | null;
}) {
  return <ProcessRecords {...props} source={intakeSource} />;
}

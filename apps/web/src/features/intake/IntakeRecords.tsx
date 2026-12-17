import { INTAKE_SIGNAL_IDS, IntakeHistoryResponseSchema, type IntakeLiveState, type IntakeSignalId } from '@dbl-scada/contracts';
import { ProcessRecords, type ProcessSource } from '../process/ProcessRecords.js';
import { signalLabel, signalUnit } from './readings.js';

export const intakeSource: ProcessSource<IntakeSignalId> = {
  name: 'Intake', api: 'intake', signals: INTAKE_SIGNAL_IDS,
  label: signalLabel, unit: signalUnit, parse: (data) => IntakeHistoryResponseSchema.parse(data),
};

export function IntakeRecords(props: {
  panel: 'trends' | 'history' | 'alarms';
  state: IntakeLiveState | null;
  initialSignal: IntakeSignalId;
}) {
  return <ProcessRecords {...props} source={intakeSource} />;
}

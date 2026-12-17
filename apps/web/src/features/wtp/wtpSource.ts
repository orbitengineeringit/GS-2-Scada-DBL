import {
  WTP_SIGNAL_IDS,
  WtpHistoryResponseSchema,
  type WtpSignalId,
} from '@dbl-scada/contracts';
import type { ProcessSource } from '../process/ProcessRecords.js';
import { signalLabel, signalUnit, signalZone } from './wtpReadings.js';
export const wtpSource: ProcessSource<WtpSignalId> = {
  api: 'wtp',
  name: 'WTP',
  signals: WTP_SIGNAL_IDS,
  label: signalLabel,
  unit: signalUnit,
  group: (id) =>
    id.startsWith('cwr_mfm_')
      ? 'CWR · Electrical meters'
      : id.startsWith('cwr_temp_')
        ? 'CWR · Motor temperature'
        : {
            inlet: 'Inlet & aeration',
            clf: 'Clariflocculators',
            chemical: 'Chemical house',
            filter: 'Filters',
            blower: 'Blowers & wash water',
            cwr: 'Clear water',
            sludge: 'Sludge & recirculation',
          }[signalZone(id)],
  parse: (data) => WtpHistoryResponseSchema.parse(data),
};

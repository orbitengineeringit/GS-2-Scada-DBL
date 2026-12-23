import {
  Droplets,
  Fan,
  Filter,
  FlaskConical,
  RotateCw,
  Truck,
  Waves,
} from 'lucide-react';
import { type WtpSignalId } from '@dbl-scada/contracts';
import { type WtpZone } from './wtpReadings.js';

export const areas = [
  { id: 'inlet', label: 'Inlet', title: 'Inlet & aeration', Icon: Waves },
  {
    id: 'clf',
    label: 'CLF',
    title: 'Clariflocculator',
    Icon: Droplets,
  },
  {
    id: 'chemical',
    label: 'Chemical',
    title: 'Chemical House',
    Icon: FlaskConical,
  },
  { id: 'filter', label: 'Filter', title: 'Filter Section', Icon: Filter },
  { id: 'blower', label: 'Blower', title: 'Blowers & wash water', Icon: Fan },
  { id: 'cwr', label: 'CWR', title: 'Clear Water Tank', Icon: RotateCw },
  {
    id: 'sludge',
    label: 'Sludge pump',
    title: 'Sludge & recirculation pumps',
    Icon: Truck,
  },
] as const;
export type Selection = { zone: WtpZone; signal?: WtpSignalId };

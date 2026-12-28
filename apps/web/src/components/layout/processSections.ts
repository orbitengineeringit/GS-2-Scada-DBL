import { CONFIGURED_OHTS } from '@dbl-scada/contracts';
import { Droplet, Waves, Network, Warehouse } from 'lucide-react';

export const processSections = [
  { to: '/intake', label: 'Intake', title: 'Intake Well', icon: Waves },
  { to: '/wtp', label: 'WTP', title: 'Water Treatment Plant', icon: Droplet },
  { to: '/ips', label: 'IPS', title: 'IPS', icon: Network },
  { to: '/oht', label: 'OHTs', title: `${CONFIGURED_OHTS.length} Overhead Tanks`, icon: Warehouse },
] as const;

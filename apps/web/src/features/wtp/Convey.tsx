import { WaterRoute } from '../process/WaterMotion.js';
import { useDrive, useReading } from './WtpEquipment.js';

type Medium = 'alum' | 'lime' | 'chlorine' | 'air' | 'sludge' | 'return';

// Only direct drive feedback can establish branch activity. A combined group
// may include a mixer or a duty/standby pump shared with another destination.
export function Convey({
  id,
  alternate,
  d,
  medium,
  size = 4,
  direct = false,
}: {
  id: string;
  alternate?: string;
  d: string;
  medium: Medium;
  size?: number;
  direct?: boolean;
}) {
  const primary = useDrive(id);
  const secondary = useDrive(alternate ?? id);
  const signal = useReading(id);
  if (primary !== 'RUN' && secondary !== 'RUN') return null;
  if (direct && (!signal.fresh || signal.r?.value !== true)) return null;
  return (
    <g data-medium={medium} pointerEvents="none">
      <WaterRoute d={d} moving size={size} />
    </g>
  );
}

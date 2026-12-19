import { PlantSources } from '../features/process/PlantSources.js';
import { AlarmPanel } from './AlarmPanel.js';
export const AlarmsPage = () => (
  <PlantSources panel="alarms">
    <AlarmPanel />
  </PlantSources>
);

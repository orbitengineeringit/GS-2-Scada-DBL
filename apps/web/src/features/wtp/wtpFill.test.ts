import { expect, it } from 'vitest';
import { schematicFill } from './WtpEquipment.js';

it('uses live depth only for instrumented tanks and respects zero', () => {
  for (const id of [
    'cwr_level_pct',
    'alum01_level_pct',
    'lime02_level_pct',
    'backwash_level_pct',
    'filter16_inlet_level_pct',
  ]) {
    expect(schematicFill(id, null)).toBeNull();
    expect(schematicFill(id, 0)).toBe(0);
    expect(schematicFill(id, 100)).toBe(100);
  }
  expect(schematicFill('cwr_level_pct', 2.625)).toBe(50);
  expect(schematicFill('filter03_outlet_level_pct', 1)).toBeNull();
});

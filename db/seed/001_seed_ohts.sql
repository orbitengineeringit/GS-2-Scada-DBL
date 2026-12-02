-- Seed file: exactly 12 OHTs for DBL Gandhisagar Package, Dist. Neemuch
INSERT INTO ohts (id, name, site_label, zone, capacity_kl, staged_height_meters, active, display_order)
VALUES 
  ('OHT-01', 'OHT N 25 Hanspur', 'Hanspur', 'Hanspur', 500.0, 4.5, TRUE, 1),
  ('OHT-02', 'OHT-02', 'Jawad Sector A (Industrial Feeder)', 'Jawad Block', 750.0, 20.0, TRUE, 2),
  ('OHT-03', 'OHT-03', 'Manasa Main Reservoir (Zone 1)', 'Manasa Sub-Division', 1000.0, 22.0, TRUE, 3),
  ('OHT-04', 'OHT-04', 'Rampura Highway Junction (Feeder 3)', 'Rampura Sector', 450.0, 16.0, TRUE, 4),
  ('OHT-05', 'OHT-05', 'Singoli Ward 4 Water Tower', 'Singoli Block', 600.0, 18.0, TRUE, 5),
  ('OHT-06', 'OHT-06', 'Gandhisagar Intake & Campus OHT', 'Gandhisagar Headworks', 800.0, 24.0, TRUE, 6),
  ('OHT-07', 'OHT-07', 'Diken Village Distribution Point', 'Jawad Rural', 350.0, 15.0, TRUE, 7),
  ('OHT-08', 'OHT-08', 'Ratanpur Central Headworks OHT', 'Neemuch Central', 700.0, 20.0, TRUE, 8),
  ('OHT-09', 'OHT-09', 'Athana Town Zone B Elevated Tank', 'Jawad South', 500.0, 18.0, TRUE, 9),
  ('OHT-10', 'OHT-10', 'Sarwania Maharaj Elevated Reservoir', 'Manasa Rural', 650.0, 19.0, TRUE, 10),
  ('OHT-11', 'OHT-11', 'Jiran Distribution High Tank', 'Neemuch South', 400.0, 16.0, TRUE, 11),
  ('OHT-12', 'OHT-12', 'Kukreshwar Rural Feeder OHT', 'Manasa East', 550.0, 18.0, TRUE, 12)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  site_label = EXCLUDED.site_label,
  zone = EXCLUDED.zone,
  capacity_kl = EXCLUDED.capacity_kl,
  staged_height_meters = EXCLUDED.staged_height_meters,
  active = EXCLUDED.active,
  display_order = EXCLUDED.display_order,
  updated_at = NOW();

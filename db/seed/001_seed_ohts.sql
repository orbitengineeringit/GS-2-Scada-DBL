-- Seed file: exactly 37 OHTs for DBL Gandhisagar Package, Dist. Neemuch
-- OHT-24 (OHT GLMBR-25 Tilsawra): RTU 00601924123100050382, GPS 24.573347, 75.098884 (Tilsawra, MP 458110, Plus Code H3fx+fp)
-- OHT-25 (OHT N15 Pipliya Singhadiya): RTU 00601924123100040574, GPS 24.408064, 75.327239 (Pipliya Singhadiya, MP 458116, Plus Code C85g+cr9), Excel: N15 | 210 KL | Container 4300 | Over Flow 3800 | CIS
-- OHT-26 (OHT N13 Bharampura): RTU 00601924123100050569, GPS 24.407853, 75.372022 (Bharmpura, MP 458118, Plus Code C94c+xpx), Excel: N13 | 60 KL | Container 3650 | Over Flow 3150 | CIS
-- OHT-27 (OHT N63 Kanakheda): RTU 00601924123100046746, GPS 24.436334, 74.949697 (Kanakheda), topic dbl/oht/n63/kanakheda, capacity pending (not in Excel sheets)
-- OHT-28 (OHT J06 Lasur): RTU 00601924123100033032, GPS 24.57877, 75.065589 (GPS Map Camera stamp: H3h8+76, Kherkheda, Madhya Pradesh 458220), topic dbl/oht/j06/lasur, capacity pending (not in Excel sheets)
-- OHT-29 (OHT N76 Dansiya): Excel ESR row 171 zone OHMBR-4 (survey 24.40492, 74.98638), GPS 24.404887, 74.986453 (GPS Map Camera photo 29/12/2026 11:54 AM IST, Cx3p+fx3, Dansiya, MP 458441), topic dbl/oht/n76/dansiya, capacity pending (not in Capacity Excel Sheet1)
-- OHT-30 (OHT N68 Lolpura): Excel ESR row 166 zone OHMBR-4 (survey 24.50853, 74.91364), GPS 24.508697, 74.913619 (GPS Map Camera photo 29/12/2026 02:29 PM IST, Neemuch - Ratangarh Rd, Lolpura, MP 458441), topic dbl/oht/n68/lolpura, capacity pending (not in Capacity Excel Sheet1)
-- OHT-31 (OHT N40 Khedi): RTU 00601924123100039178, Excel Sheet1 row 4 (OHMBR-1 | Khedi | N40 | 60 | 12 | Full 4331 | Container 3650 | Over Flow 3150), ESR row 42 survey (24.34369, 75.17539), GPS 24.343785, 75.175242 (GPS Map Camera photo 30/12/2026 11:55 AM IST, 85vf+6cm, Khedi, MP 458113), topic dbl/oht/n40/khedi
-- OHT-32 (OHT N44 Ankli): RTU 00601924123100048367, Excel Sheet1 row 16 (OHMBR-1 | Ankli | N44 | 120 | 12 | Full 5825 | Container 4825 | Over Flow 4325), ESR row 46 survey (24.34225, 75.14033), GPS 24.34258, 75.140397 (GPS Map Camera photo 30/12/2026 12:55 PM IST, Ankli, MP 458113), topic dbl/oht/n44/ankli
-- OHT-33 (OHT S29-1 Somya): RTU 00601924123100057997, Excel Sheet1 row 36 (35* | OHMBR-1 | Somya | S29-1 | 160 | 12 | Full 5902 | Container 4735 | Over Flow 4235*), ESR row 53 zone OHMBR-1 survey (24.30112, 75.07458), GPS 24.301016, 75.074341 (GPS Map Camera photo 30/12/2026 02:20 PM IST, 832f+7rw, Somiya, MP 458553), topic dbl/oht/s29-1/somya
-- OHT-34 (OHT S29-2 Harsol): RTU 00601924123100047021, Excel Sheet1 row 29 (28 | OHMBR-1 | Harsol | S29-2 | 150 | 14 | 5642 | 4475 | 3975), ESR row 54 zone OHMBR-1 survey (24.28938, 75.09614), GPS 24.289458, 75.096097 (GPS Map Camera photo 30/12/2026 03:04 PM IST, 73qw+rf8, Harsol, MP 458553), topic dbl/oht/s29-2/harsol
-- OHT-35 (OHT S23 Jharda): RTU 00601924123100082808, Excel Sheet1 row 95 (94 | OHMBR-1 | Jharda | S23 | 320 | 12 | 6317 | 4650 | 4150), ESR row 50 zone OHMBR-1 survey (24.35197, 75.10527), GPS 24.351885, 75.105171 (GPS Map Camera photo 31/12/2026 11:29 AM IST, 9423+hmj, Bordia, MP 458553), topic dbl/oht/s23/jharda
-- OHT-36 (OHT N36 Bhopali): RTU 00601924123100043631, capacity pending (not in OHSR_height.xlsx Sheet1), ESR row 143 zone OHMBR-4 survey (24.43105, 75.17172), GPS 24.430975, 75.171898 (GPS Map Camera photo 01/01/2027 03:07 PM IST, C5jc+8rw, Bhopali, MP 458110), topic dbl/oht/n36/bhopali
-- OHT-37 (OHT N21 Hanumantiya): RTU 00601924123100052262, Excel Sheet1 row 49 (48 | OHMBR-1 | Hanumantiya | N21 | 200 | 12 | 5517 | 4100 | 3600), ESR row 26 zone OHMBR-1 survey (24.46490, 75.26450), GPS 24.461056, 75.266682 (GPS Map Camera photo 01/01/2027 01:02 PM IST, Udakheda, MP 458116), topic dbl/oht/n21/hanumantiya
-- Verified Capacity Excel (Sheet1) backfill applied to OHT-07, OHT-09, OHT-11, OHT-12, OHT-13, OHT-16, OHT-18, OHT-19, OHT-23, OHT-25, OHT-26
INSERT INTO ohts (id, name, site_label, zone, capacity_kl, staged_height_meters, active, display_order)
VALUES 
  ('OHT-01', 'OHT N 25 Hanspur', 'Hanspur', 'Hanspur', 230.0, 4.5, TRUE, 1),
  ('OHT-02', 'OHT N03-01 Khimla', 'Khimla', 'Khimla', 80.0, 20.0, TRUE, 2),
  ('OHT-03', 'OHMBR-01 Besala', 'Besala', 'Besala', 5700.0, 22.0, TRUE, 3),
  ('OHT-04', 'OHT N07 Khetpaliya', 'Khetpaliya', 'Khetpaliya', 50.0, 12.0, TRUE, 4),
  ('OHT-05', 'OHT N08-02 Jodmi', 'Jodmi', 'Jodmi', 150.0, 12.0, TRUE, 5),
  ('OHT-06', 'OHT N14-1 Kundaliya', 'Kundaliya', 'Kundaliya', 80.0, 14.0, TRUE, 6),
  ('OHT-07', 'OHT N18 Amarpura', 'Amarpura', 'Amarpura', 260.0, 12.0, TRUE, 7),
  ('OHT-08', 'OHT N19 Kadikhurd', 'Kadikhurd', 'Kadikhurd', 140.0, 12.0, TRUE, 8),
  ('OHT-09', 'OHT N28 Ratanpura', 'Ratanpura', 'Ratanpura', 130.0, 12.0, TRUE, 9),
  ('OHT-10', 'OHT N07 Pipad Block', 'Pipad Block', 'Pipad Block', 50.0, NULL, TRUE, 10),
  ('OHT-11', 'OHT N10 Banda', 'Banda', 'Banda', 190.0, 12.0, TRUE, 11),
  ('OHT-12', 'OHT N05 Barvadiya', 'Barvadiya', 'Barvadiya', 80.0, 12.0, TRUE, 12),
  ('OHT-13', 'OHT N37 Badkua', 'Badkua', 'Badkua', 130.0, 12.0, TRUE, 13),
  ('OHT-14', 'OHT N117 Mokhampura', 'Mokhampura', 'Mokhampura', 50.0, NULL, TRUE, 14),
  ('OHT-15', 'OHT N03 Besla', 'Besla', 'Besla', 130.0, NULL, TRUE, 15),
  ('OHT-16', 'OHT N12 Basaniya', 'Basaniya', 'Basaniya', 330.0, 12.0, TRUE, 16),
  ('OHT-17', 'OHT N09 Devran', 'Devran', 'Devran', 140.0, NULL, TRUE, 17),
  ('OHT-18', 'OHT N11 Bhagori', 'Bhagori', 'Bhagori', 260.0, 12.0, TRUE, 18),
  ('OHT-19', 'OHT S24 Vishanya', 'Vishanya', 'Vishanya', 240.0, 12.0, TRUE, 19),
  ('OHT-20', 'OHT N62-1 Rewali', 'Rewali', 'Rewali', NULL, NULL, TRUE, 20),
  ('OHT-21', 'OHT N62-2 Piplon', 'Piplon', 'Piplon', NULL, NULL, TRUE, 21),
  ('OHT-22', 'OHT N64 Girdoda', 'Girdoda', 'Girdoda', NULL, NULL, TRUE, 22),
  ('OHT-23', 'OHT N65 Boradiyakala', 'Boradiyakala', 'Boradiyakala', 160.0, 12.0, TRUE, 23),
  ('OHT-24', 'OHT GLMBR-25 Tilsawra', 'Tilsawra', 'Tilsawra', NULL, NULL, TRUE, 24),
  ('OHT-25', 'OHT N15 Pipliya Singhadiya', 'Pipliya Singhadiya', 'Pipliya Singhadiya', 210.0, 12.0, TRUE, 25),
  ('OHT-26', 'OHT N13 Bharampura', 'Bharampura', 'Bharampura', 60.0, 12.0, TRUE, 26),
  ('OHT-27', 'OHT N63 Kanakheda', 'Kanakheda', 'Kanakheda', NULL, NULL, TRUE, 27),
  ('OHT-28', 'OHT J06 Lasur', 'Lasur', 'Lasur', NULL, NULL, TRUE, 28),
  ('OHT-29', 'OHT N76 Dansiya', 'Dansiya', 'Dansiya', NULL, NULL, TRUE, 29),
  ('OHT-30', 'OHT N68 Lolpura', 'Lolpura', 'Lolpura', NULL, NULL, TRUE, 30),
  ('OHT-31', 'OHT N40 Khedi', 'Khedi', 'Khedi', 60.0, 12.0, TRUE, 31),
  ('OHT-32', 'OHT N44 Ankli', 'Ankli', 'Ankli', 120.0, 12.0, TRUE, 32),
  ('OHT-33', 'OHT S29-1 Somya', 'Somya', 'Somya', 160.0, 12.0, TRUE, 33),
  ('OHT-34', 'OHT S29-2 Harsol', 'Harsol', 'Harsol', 150.0, 14.0, TRUE, 34),
  ('OHT-35', 'OHT S23 Jharda', 'Jharda', 'Jharda', 320.0, 12.0, TRUE, 35),
  ('OHT-36', 'OHT N36 Bhopali', 'Bhopali', 'Bhopali', NULL, NULL, TRUE, 36),
  ('OHT-37', 'OHT N21 Hanumantiya', 'Hanumantiya', 'Hanumantiya', 200.0, 12.0, TRUE, 37)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  site_label = EXCLUDED.site_label,
  zone = EXCLUDED.zone,
  capacity_kl = EXCLUDED.capacity_kl,
  staged_height_meters = EXCLUDED.staged_height_meters,
  active = EXCLUDED.active,
  display_order = EXCLUDED.display_order,
  updated_at = NOW();

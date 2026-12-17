-- Read-only Intake observation history. Only approved gateway mappings write here.
CREATE TABLE IF NOT EXISTS intake_observations (
  sampled_at timestamptz NOT NULL,
  signal text NOT NULL,
  value jsonb,
  quality text NOT NULL CHECK (quality IN ('good','bad','uncertain','missing')),
  PRIMARY KEY (sampled_at, signal)
);
CREATE INDEX IF NOT EXISTS intake_signal_time ON intake_observations(signal, sampled_at DESC);
ALTER TABLE intake_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON intake_observations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON intake_observations FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON intake_observations FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT ON intake_observations TO service_role;
    DROP POLICY IF EXISTS intake_gateway ON intake_observations;
    CREATE POLICY intake_gateway ON intake_observations TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

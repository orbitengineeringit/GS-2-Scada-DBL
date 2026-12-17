-- Read-only WTP observation history. Only approved gateway mappings write here.
CREATE TABLE IF NOT EXISTS wtp_observations (
  sampled_at timestamptz NOT NULL,
  signal text NOT NULL,
  value jsonb,
  quality text NOT NULL CHECK (quality IN ('good','bad','uncertain','missing')),
  PRIMARY KEY (sampled_at, signal)
);
CREATE INDEX IF NOT EXISTS wtp_signal_time ON wtp_observations(signal, sampled_at DESC);
ALTER TABLE wtp_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wtp_observations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON wtp_observations FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON wtp_observations FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT ON wtp_observations TO service_role;
    DROP POLICY IF EXISTS wtp_gateway ON wtp_observations;
    CREATE POLICY wtp_gateway ON wtp_observations TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

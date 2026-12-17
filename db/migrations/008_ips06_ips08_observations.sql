-- Read-only IPS06 observation history. Only approved gateway mappings write here.
CREATE TABLE IF NOT EXISTS ips06_observations (
  sampled_at timestamptz NOT NULL,
  signal text NOT NULL,
  value jsonb,
  quality text NOT NULL CHECK (quality IN ('good','bad','uncertain','missing')),
  PRIMARY KEY (sampled_at, signal)
);
CREATE INDEX IF NOT EXISTS ips06_signal_time ON ips06_observations(signal, sampled_at DESC);
ALTER TABLE ips06_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ips06_observations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON ips06_observations FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON ips06_observations FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT ON ips06_observations TO service_role;
    DROP POLICY IF EXISTS ips06_gateway ON ips06_observations;
    CREATE POLICY ips06_gateway ON ips06_observations TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Read-only IPS08 observation history. Only approved gateway mappings write here.
CREATE TABLE IF NOT EXISTS ips08_observations (
  sampled_at timestamptz NOT NULL,
  signal text NOT NULL,
  value jsonb,
  quality text NOT NULL CHECK (quality IN ('good','bad','uncertain','missing')),
  PRIMARY KEY (sampled_at, signal)
);
CREATE INDEX IF NOT EXISTS ips08_signal_time ON ips08_observations(signal, sampled_at DESC);
ALTER TABLE ips08_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ips08_observations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON ips08_observations FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON ips08_observations FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT ON ips08_observations TO service_role;
    DROP POLICY IF EXISTS ips08_gateway ON ips08_observations;
    CREATE POLICY ips08_gateway ON ips08_observations TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Read-only IPS04 observation history. Only approved gateway mappings write here.
CREATE TABLE IF NOT EXISTS ips04_observations (
  sampled_at timestamptz NOT NULL,
  signal text NOT NULL,
  value jsonb,
  quality text NOT NULL CHECK (quality IN ('good','bad','uncertain','missing')),
  PRIMARY KEY (sampled_at, signal)
);
CREATE INDEX IF NOT EXISTS ips04_signal_time ON ips04_observations(signal, sampled_at DESC);
ALTER TABLE ips04_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ips04_observations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON ips04_observations FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON ips04_observations FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT ON ips04_observations TO service_role;
    DROP POLICY IF EXISTS ips04_gateway ON ips04_observations;
    CREATE POLICY ips04_gateway ON ips04_observations TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Read-only IPS071 observation history. Only approved gateway mappings write here.
CREATE TABLE IF NOT EXISTS ips071_observations (
  sampled_at timestamptz NOT NULL,
  signal text NOT NULL,
  value jsonb,
  quality text NOT NULL CHECK (quality IN ('good','bad','uncertain','missing')),
  PRIMARY KEY (sampled_at, signal)
);
CREATE INDEX IF NOT EXISTS ips071_signal_time ON ips071_observations(signal, sampled_at DESC);
ALTER TABLE ips071_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ips071_observations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON ips071_observations FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON ips071_observations FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT ON ips071_observations TO service_role;
    DROP POLICY IF EXISTS ips071_gateway ON ips071_observations;
    CREATE POLICY ips071_gateway ON ips071_observations TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Read-only IPS12 observation history. Only approved gateway mappings write here.
CREATE TABLE IF NOT EXISTS ips12_observations (
  sampled_at timestamptz NOT NULL,
  signal text NOT NULL,
  value jsonb,
  quality text NOT NULL CHECK (quality IN ('good','bad','uncertain','missing')),
  PRIMARY KEY (sampled_at, signal)
);
CREATE INDEX IF NOT EXISTS ips12_signal_time ON ips12_observations(signal, sampled_at DESC);
ALTER TABLE ips12_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ips12_observations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON ips12_observations FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON ips12_observations FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT ON ips12_observations TO service_role;
    DROP POLICY IF EXISTS ips12_gateway ON ips12_observations;
    CREATE POLICY ips12_gateway ON ips12_observations TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Read-only IPS17 observation history. Only approved gateway mappings write here.
CREATE TABLE IF NOT EXISTS ips17_observations (
  sampled_at timestamptz NOT NULL,
  signal text NOT NULL,
  value jsonb,
  quality text NOT NULL CHECK (quality IN ('good','bad','uncertain','missing')),
  PRIMARY KEY (sampled_at, signal)
);
CREATE INDEX IF NOT EXISTS ips17_signal_time ON ips17_observations(signal, sampled_at DESC);
ALTER TABLE ips17_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ips17_observations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON ips17_observations FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON ips17_observations FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT ON ips17_observations TO service_role;
    DROP POLICY IF EXISTS ips17_gateway ON ips17_observations;
    CREATE POLICY ips17_gateway ON ips17_observations TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Read-only IPS18 observation history. Only approved gateway mappings write here.
CREATE TABLE IF NOT EXISTS ips18_observations (
  sampled_at timestamptz NOT NULL,
  signal text NOT NULL,
  value jsonb,
  quality text NOT NULL CHECK (quality IN ('good','bad','uncertain','missing')),
  PRIMARY KEY (sampled_at, signal)
);
CREATE INDEX IF NOT EXISTS ips18_signal_time ON ips18_observations(signal, sampled_at DESC);
ALTER TABLE ips18_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ips18_observations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON ips18_observations FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON ips18_observations FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT ON ips18_observations TO service_role;
    DROP POLICY IF EXISTS ips18_gateway ON ips18_observations;
    CREATE POLICY ips18_gateway ON ips18_observations TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Read-only IPS20 observation history. Only approved gateway mappings write here.
CREATE TABLE IF NOT EXISTS ips20_observations (
  sampled_at timestamptz NOT NULL,
  signal text NOT NULL,
  value jsonb,
  quality text NOT NULL CHECK (quality IN ('good','bad','uncertain','missing')),
  PRIMARY KEY (sampled_at, signal)
);
CREATE INDEX IF NOT EXISTS ips20_signal_time ON ips20_observations(signal, sampled_at DESC);
ALTER TABLE ips20_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ips20_observations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON ips20_observations FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON ips20_observations FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT ON ips20_observations TO service_role;
    DROP POLICY IF EXISTS ips20_gateway ON ips20_observations;
    CREATE POLICY ips20_gateway ON ips20_observations TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;
